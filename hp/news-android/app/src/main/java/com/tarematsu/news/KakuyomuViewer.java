package com.tarematsu.news;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextUtils;
import android.text.style.ForegroundColorSpan;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.animation.LinearInterpolator;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Lightweight Kakuyomu viewer replicating the official app layout
 * (work page / episode page) without notifications or ads.
 *
 * Login happens in an in-app WebView; the session cookie stays in
 * the WebView cookie store on device and is only attached to
 * kakuyomu.jp requests. The login / logout controls live in the
 * app settings screen (reached from the list header gear, like
 * the other tabs); only the logged-in state is shown there,
 * never the cookie itself.
 * 閲覧履歴 / 直近更新 come from the account pages
 * (/my/antenna/reading_histories, /my/antenna/works) fetched
 * with the login cookie; on-device history is fallback only.
 * Episode views are reflected back to the account (cookie GET
 * plus a 1px WebView load running the site's recording).
 * Pages are parsed from the public HTML with the login cookie;
 * when parsing fails the page falls back to a WebView so a site
 * layout change never leaves the tab unusable.
 */
final class KakuyomuViewer {
    static final String SOURCE = "カクヨム";
    private static final String BASE = "https://kakuyomu.jp";
    private static final String RANKING_URL =
            BASE + "/rankings/all/weekly";
    private static final String LOGIN_URL = BASE + "/login";
    // Account (login) pages: 閲覧履歴 and the フォロー作品 antenna.
    // Both lists are account-derived; the on-device history is
    // only a fallback when the account fetch fails.
    private static final String HISTORY_URL =
            BASE + "/my/antenna/reading_histories";
    private static final String ANTENNA_URL =
            BASE + "/my/antenna/works";
    private static final String UA =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";

    private static final int BG = Color.rgb(18, 18, 20);
    private static final int BG2 = Color.rgb(32, 32, 36);
    private static final int INK = Color.rgb(242, 244, 247);
    private static final int GRAY = Color.rgb(154, 163, 175);
    private static final int FAINT = Color.rgb(110, 119, 130);
    private static final int BORDER = Color.rgb(52, 56, 64);
    private static final int BLUE = Color.rgb(66, 165, 245);
    private static final int BLUE_DARK = Color.rgb(33, 120, 200);

    static final class Episode {
        String id = "";
        String title = "";
        String date = "";
    }

    static final class Work {
        String id = "";
        String title = "";
        String author = "";
        String authorId = "";
        String genre = "";
        String stars = "";
        String meta = "";
        String intro = "";
        // Compact list-row fields (official-app style). Kept
        // separate so a row never has to render the raw card
        // text (title + author + activity + unread + status)
        // that list anchors sometimes wrap as one blob.
        String catchphrase = "";
        String activity = "";
        String unread = "";
        String status = "";
        String charCount = "";
        String updatedLabel = "";
        // Work-level dates shown beside the 目次 episode
        // count (per-episode dates are not displayed).
        String startedDate = "";
        String updatedDate = "";
        boolean following;
        long updatedAt;
        // Work tags as listed on the card / work page.
        // tagsKnown distinguishes "card carried a tag list
        // (possibly without any AI tag)" from "no tag list
        // was present, so AI-tag judgement needs the work
        // page or the verdict cache".
        final List<String> tags = new ArrayList<>();
        boolean tagsKnown;
        // Account-side 続きから読む position, when known.
        String continueEpisodeId = "";
        String continueEpisodeTitle = "";
        final List<Episode> episodes = new ArrayList<>();
        // Official episode total (meta / __NEXT_DATA__);
        // the 目次 header must show this, not however many
        // TOC anchors the open chapter tab rendered.
        int totalEpisodes;
    }

    static final class EpisodePage {
        String workId = "";
        String episodeId = "";
        String title = "";
        String body = "";
        String supportCount = "";
        String commentCount = "";
        String prevId = "";
        String prevTitle = "";
        String nextId = "";
        String nextTitle = "";
    }

    private enum Page { LIST, WORK, EPISODE, WEB }

    static final String[] TABS =
            {"検索", "ランキング", "直近更新", "閲覧履歴"};
    // Official genres for the ランキング selector (name, code).
    // 総合 (empty code) uses the overall weekly ranking page;
    // a genre uses search ordered by weekly ranking.
    static final String[][] RANKING_GENRES = {
        {"総合", ""},
        {"異世界ファンタジー", "fantasy"},
        {"現代ファンタジー", "action"},
        {"SF", "sf"},
        {"恋愛", "love_story"},
        {"ラブコメ", "romance"},
        {"現代ドラマ", "drama"},
        {"ホラー", "horror"},
        {"ミステリー", "mystery"},
        {"エッセイ・ノンフィクション", "nonfiction"},
        {"歴史・時代・伝奇", "history"},
        {"創作論・評論", "criticism"},
        {"詩・童話・その他", "others"},
    };

    static String rankingUrl(String genreCode) {
        return genreCode == null || genreCode.isEmpty()
                ? RANKING_URL
                : BASE + "/search?genre_name=" + genreCode
                        + "&order=weekly_ranking";
    }

    static String searchUrl(String query) {
        return BASE + "/search?q=" + Uri.encode(query.trim())
                + "&order=popular";
    }
    // Kakuyomu-only reading settings (persisted in prefs).
    static final int MIN_TEXT_SIZE_SP = 13;
    static final int MAX_TEXT_SIZE_SP = 24;
    static final int DEFAULT_TEXT_SIZE_SP = 17;
    static final float MIN_LINE_SPACING = 1.2f;
    static final float MAX_LINE_SPACING = 2.2f;
    static final float DEFAULT_LINE_SPACING = 1.65f;

    // Fixed text sizes for the list and work screens, matched
    // to the official app (the previous sizes rendered a step
    // larger everywhere: work title 21sp, intro 15sp, episode
    // rows 16sp, list catchphrase 16sp / title 15sp). The Aa
    // reading settings above apply to the episode body only
    // and never reach these screens.
    static final int TAB_TEXT_SP = 14;
    static final int LIST_CATCH_SP = 15;
    static final int LIST_TITLE_SP = 14;
    static final int LIST_AUTHOR_SP = 12;
    static final int LIST_META_SP = 11;
    static final int LIST_READ_SP = 12;
    static final int WORK_TITLE_SP = 18;
    static final int WORK_AUTHOR_SP = 13;
    static final int WORK_STARS_SP = 20;
    static final int WORK_META_SP = 12;
    static final int WORK_INTRO_SP = 14;
    static final int TOC_TAB_SP = 14;
    static final int EPISODE_TITLE_SP = 15;

    /** Swipe destination tab, or null when clamped at an end. */
    static String tabAfterSwipe(String current, int direction) {
        int index = 0;
        for (int i = 0; i < TABS.length; i++) {
            if (TABS[i].equals(current)) index = i;
        }
        int next = index + direction;
        return next < 0 || next >= TABS.length
                ? null : TABS[next];
    }

    // 新規 / 続き distinction for the 読む button. A work whose
    // unread count still covers every episode is new even when
    // the account page links a 続き position (that link then
    // points at the first episode); unread below the total
    // means reading has started. Without counts, fall back to
    // a known continue position, and on 閲覧履歴 to the fact
    // that the work was viewed at all.
    static boolean isStartedReading(String unread, String status,
                                    boolean hasContinue,
                                    boolean inHistory) {
        int unreadCount = firstCount(unread);
        int totalCount = firstCount(status);
        if (unreadCount >= 0 && totalCount > 0) {
            return unreadCount < totalCount;
        }
        if (hasContinue) return true;
        return inHistory;
    }

    /** First number in a label ("未読55話" -> 55), or -1. */
    static int firstCount(String text) {
        if (text == null) return -1;
        Matcher matcher = Pattern.compile("([\\d,]+)")
                .matcher(text);
        if (!matcher.find()) return -1;
        try {
            return Integer.parseInt(
                    matcher.group(1).replace(",", ""));
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    /** List-row read button label: new vs continue. */
    static String listReadLabel(boolean started) {
        return started ? "続きから読む" : "新規で読む";
    }

    /** Work-page read button label: new vs continue. */
    static String workReadLabel(boolean started) {
        return started ? "続きから読む" : "最初から読む";
    }

    /**
     * Whether the work page also shows a subdued
     * 最初から読む button beside 続きから読む: only for a
     * started work whose first episode is known. A new
     * work shows 最初から読む alone as the primary button.
     */
    static boolean showFirstReadButton(boolean started,
                                       boolean hasEpisodes) {
        return started && hasEpisodes;
    }

    /**
     * Furthest しおり position among the given episode ids
     * (account 続き位置 and on-device history), as an index
     * into the episode list, or -1 when none of them is in
     * the list. Kakuyomu's しおり sits on the last episode
     * actually read (続きから読む reopens that episode, and
     * the official 目次 marks it with ●), so episodes up to
     * and including this index count as read.
     */
    static int continueIndex(List<Episode> episodes,
                             String... episodeIds) {
        int furthest = -1;
        for (String episodeId : episodeIds) {
            if (episodeId == null || episodeId.isEmpty()) {
                continue;
            }
            for (int i = 0; i < episodes.size(); i++) {
                if (episodeId.equals(episodes.get(i).id)) {
                    furthest = Math.max(furthest, i);
                    break;
                }
            }
        }
        return furthest;
    }

    /**
     * Index of the しおり episode itself (grey, blue ●), or
     * -1 when no position is known. The しおり episode is
     * the last one read, so it is greyed together with
     * everything before it; a first-episode しおり still
     * greys that episode and carries the dot.
     */
    static int lastReadIndex(int continueIndex) {
        return continueIndex >= 0 ? continueIndex : -1;
    }

    /** TOC title for an episode id, or "". The 目次 row the
     *  user tapped and the opened episode must show the
     *  same title; the episode page heading parse can pick
     *  a neighbouring heading, so the TOC wins. */
    static String tocTitleFor(Work work, String episodeId) {
        if (work == null || episodeId == null) return "";
        for (Episode e : work.episodes) {
            if (episodeId.equals(e.id)) return e.title;
        }
        return "";
    }

    /** Continue target: the on-device mid-page position
     *  wins over the account 続き link, which points at
     *  the next unread episode and made 続きから読む feel
     *  like 次話から読む. Account is only a fallback. */
    static String continueTargetId(String deviceEpisodeId,
                                   String accountEpisodeId) {
        if (deviceEpisodeId != null
                && !deviceEpisodeId.isEmpty()) {
            return deviceEpisodeId;
        }
        return accountEpisodeId == null
                ? "" : accountEpisodeId;
    }

    /**
     * しおり index derived from the account unread count,
     * for when no continue episode id matches the 目次
     * (position known only as 未読○話 from the list row, or
     * the on-device history still holds the first episode
     * seeded by merely opening the work page). Unread
     * episodes are the ones after the しおり, so the last
     * read index is total - 1 - unread. Returns -1 when
     * the counts do not describe a started work.
     */
    static int unreadBookmarkIndex(String unread, String status,
                                   int episodeCount) {
        int unreadCount = firstCount(unread);
        int totalCount = firstCount(status);
        if (totalCount <= 0) totalCount = episodeCount;
        if (unreadCount < 0 || totalCount <= 0
                || unreadCount >= totalCount
                || episodeCount <= 0) {
            return -1;
        }
        int index = totalCount - 1 - unreadCount;
        return Math.min(index, episodeCount - 1);
    }

    /**
     * Whether a work page counts as started reading, for the
     * 続きから読む button. Any of these is enough: the
     * continue position sits past the first 目次 row, a known
     * continue episode (account or on-device) is missing from
     * the 目次 altogether (partial list), or the account
     * unread count is below the episode total. A position on
     * the first row alone is still a new work.
     */
    static boolean workStarted(int continueIdx,
                               String accountEpisodeId,
                               String deviceEpisodeId,
                               String unread, String status) {
        if (continueIdx > 0) return true;
        if (continueIdx < 0
                && ((accountEpisodeId != null
                        && !accountEpisodeId.isEmpty())
                    || (deviceEpisodeId != null
                        && !deviceEpisodeId.isEmpty()))) {
            return true;
        }
        int unreadCount = firstCount(unread);
        int totalCount = firstCount(status);
        return unreadCount >= 0 && totalCount > 0
                && unreadCount < totalCount;
    }

    /**
     * Whether an episode anchor belongs to the 目次 itself
     * (widget-toc-* / WorkTocSection_* classes), as opposed
     * to the 続きから読む card above the 目次 or other
     * episode links scattered over the work page. Those
     * extra links used to win the first-occurrence dedup,
     * pulling the continue episode to the top of the 目次
     * and making it look like the first episode.
     */
    static boolean isTocEpisodeAnchor(String anchorAttrs) {
        if (anchorAttrs == null) return false;
        String attrs = anchorAttrs.toLowerCase(
                java.util.Locale.ROOT);
        return attrs.contains("widget-toc")
                || attrs.contains("worktocsection");
    }

    /**
     * Split a trailing 公開日 off a 目次 row label
     * ("第1話 人類の救世主 2026年12月6日 公開" ->
     * {"第1話 人類の救世主", "2026年12月6日"}), so the row
     * can show the title alone, left-aligned, while the
     * date feeds the 連載開始 / 更新 summary. No trailing
     * date: {title, ""}.
     */
    static String[] splitEpisodeDate(String label) {
        if (label == null) return new String[]{"", ""};
        Matcher matcher = Pattern.compile(
                "^(.*?)\\s+(\\d{4}年\\d{1,2}月\\d{1,2}日"
                        + "|\\d{4}/\\d{1,2}/\\d{1,2})"
                        + "\\s*(?:公開)?\\s*$")
                .matcher(label.trim());
        if (matcher.matches() && !matcher.group(1).isEmpty()) {
            return new String[]{matcher.group(1).trim(),
                    matcher.group(2)};
        }
        return new String[]{label.trim(), ""};
    }

    /** Normalise a date label to 2026年12月6日, or "". */
    static String normalizeDateLabel(String text) {
        if (text == null) return "";
        Matcher matcher = Pattern.compile(
                "(\\d{4})[年/](\\d{1,2})[月/](\\d{1,2})日?")
                .matcher(text);
        if (!matcher.find()) return "";
        int year = Integer.parseInt(matcher.group(1));
        int month = Integer.parseInt(matcher.group(2));
        int day = Integer.parseInt(matcher.group(3));
        if (month < 1 || month > 12 || day < 1 || day > 31) {
            return "";
        }
        return year + "年" + month + "月" + day + "日";
    }

    /**
     * 目次 header line: episode count plus the work-level
     * 連載開始 / 更新 dates, e.g.
     * "38話　連載開始 2026年12月8日　更新 2026年12月19日".
     * Missing dates are omitted rather than guessed.
     */
    static String tocMetaLabel(int episodeCount,
                               String startedDate,
                               String updatedDate) {
        StringBuilder label = new StringBuilder()
                .append(episodeCount).append("話");
        String started = normalizeDateLabel(startedDate);
        String updated = normalizeDateLabel(updatedDate);
        if (!started.isEmpty()) {
            label.append("　連載開始 ").append(started);
        }
        if (!updated.isEmpty()) {
            label.append("　更新 ").append(updated);
        }
        return label.toString();
    }

    /** 話数 for the 目次 header: official total when known. */
    static int displayEpisodeCount(Work work) {
        return Math.max(work.episodes.size(),
                work.totalEpisodes);
    }

    /**
     * Episode title from an episode page. The first h1 is
     * the WORK title (id=workTitle); the episode title is
     * the widget-episodeTitle / h2 heading, else the head
     * of og:title ("話タイトル - 作品名（作者） - カクヨム").
     * Never return the work title as the episode title.
     */
    static String episodeTitleFromHtml(String html) {
        Matcher titled = Pattern.compile(
                "(?is)<[^>]+class=\"[^\"]*episodeTitle[^\"]*\""
                        + "[^>]*>(.*?)</[^>]+>")
                .matcher(html);
        if (titled.find()) {
            String title = stripTags(titled.group(1)).trim();
            if (!title.isEmpty()) return title;
        }
        Matcher h2 = Pattern.compile("(?is)<h2[^>]*>(.*?)</h2>")
                .matcher(html);
        while (h2.find()) {
            String title = stripTags(h2.group(1)).trim();
            if (!title.isEmpty()
                    && !title.contains("目次")
                    && !title.contains("関連")) {
                return title;
            }
        }
        String og = metaContent(html, "og:title")
                .replaceAll("\\s*-\\s*カクヨム$", "").trim();
        int sep = og.indexOf(" - ");
        if (sep > 0) return og.substring(0, sep).trim();
        if (!og.isEmpty()) return og;
        Matcher h1 = Pattern.compile(
                "(?is)<h1(?![^>]*workTitle)[^>]*>(.*?)</h1>")
                .matcher(html);
        return h1.find() ? stripTags(h1.group(1)).trim() : "";
    }

    /**
     * Every episode from the __NEXT_DATA__ Apollo cache.
     * The rendered 目次 only contains the open chapter tab
     * (30話 chunks; 61話+ starts with later tabs closed),
     * so anchor parsing alone truncates long works and
     * the header count follows the truncation. The cache
     * holds Work.tableOfContents with every chapter and
     * Episode (id/title/publishedAt) in published order.
     * Returns empty when the payload shape is unknown;
     * callers fall back to anchor parsing.
     */
    static List<Episode> episodesFromNextData(String html,
                                              String workId,
                                              Work work) {
        List<Episode> out = new ArrayList<>();
        try {
            Matcher script = Pattern.compile(
                    "(?is)<script[^>]+id=\"__NEXT_DATA__\""
                            + "[^>]*>(.*?)</script>")
                    .matcher(html);
            if (!script.find()) return out;
            JSONObject root = new JSONObject(script.group(1));
            JSONObject state = findApolloState(root);
            if (state == null) return out;
            JSONObject workObj = state.optJSONObject(
                    "Work:" + workId);
            if (workObj == null) {
                java.util.Iterator<String> keys = state.keys();
                while (keys.hasNext()) {
                    JSONObject cand =
                            state.optJSONObject(keys.next());
                    if (cand != null
                            && workId.equals(cand.optString("id"))
                            && cand.has("tableOfContents")) {
                        workObj = cand;
                        break;
                    }
                }
            }
            if (workObj == null) return out;
            // Real field is publicEpisodeCount; Apollo may
            // also suffix keys with their arguments.
            java.util.Iterator<String> wkeys = workObj.keys();
            while (wkeys.hasNext()) {
                String key = wkeys.next();
                if (key.startsWith("publicEpisodeCount")
                        || key.startsWith("totalEpisodeCount")
                        || key.equals("episodeCount")
                        || key.equals("totalEpisodes")) {
                    int total = workObj.optInt(key, 0);
                    if (total > 0 && work != null) {
                        work.totalEpisodes = Math.max(
                                work.totalEpisodes, total);
                    }
                }
            }
            Object toc = workObj.opt("tableOfContents");
            if (toc == null) {
                java.util.Iterator<String> tkeys =
                        workObj.keys();
                while (tkeys.hasNext()) {
                    String key = tkeys.next();
                    if (key.startsWith("tableOfContents")) {
                        toc = workObj.opt(key);
                        break;
                    }
                }
            }
            java.util.Set<String> seen =
                    new java.util.HashSet<>();
            collectTocEpisodes(state, toc, out, seen, 0);
        } catch (Exception ignored) {
            return new ArrayList<>();
        }
        return out;
    }

    private static JSONObject findApolloState(Object node) {
        if (node instanceof JSONObject) {
            JSONObject obj = (JSONObject) node;
            JSONObject state = obj.optJSONObject(
                    "__APOLLO_STATE__");
            if (state != null) return state;
            java.util.Iterator<String> keys = obj.keys();
            while (keys.hasNext()) {
                JSONObject found =
                        findApolloState(obj.opt(keys.next()));
                if (found != null) return found;
            }
        } else if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject found =
                        findApolloState(arr.opt(i));
                if (found != null) return found;
            }
        }
        return null;
    }


    /** 目次 still short of the official total (or a full
     *  30話 tab with unknown total): worth one GraphQL
     *  tableOfContents request for every episode. */
    static boolean needsFullToc(Work work) {
        return work != null
                && (work.totalEpisodes > work.episodes.size()
                    || (work.totalEpisodes <= 0
                        && work.episodes.size() >= 30));
    }

    /** Episodes from the GraphQL tableOfContents reply;
     *  also records publicEpisodeCount as the total. */
    static List<Episode> parseGraphqlToc(String json,
                                         Work work) {
        List<Episode> out = new ArrayList<>();
        try {
            JSONObject data = new JSONObject(json)
                    .optJSONObject("data");
            JSONObject w = data == null ? null
                    : data.optJSONObject("work");
            if (w == null) return out;
            int total = w.optInt("publicEpisodeCount", 0);
            if (total > 0 && work != null) {
                work.totalEpisodes = Math.max(
                        work.totalEpisodes, total);
            }
            JSONArray sections =
                    w.optJSONArray("tableOfContents");
            if (sections == null) return out;
            java.util.Set<String> seen =
                    new java.util.HashSet<>();
            for (int i = 0; i < sections.length(); i++) {
                JSONObject section =
                        sections.optJSONObject(i);
                JSONArray unions = section == null ? null
                        : section.optJSONArray(
                                "episodeUnions");
                if (unions == null) continue;
                for (int j = 0; j < unions.length(); j++) {
                    JSONObject ep = unions.optJSONObject(j);
                    if (ep == null) continue;
                    String type = ep.optString("__typename");
                    if (!type.isEmpty()
                            && !"Episode".equals(type)) {
                        continue;
                    }
                    String id = ep.optString("id");
                    String title =
                            ep.optString("title").trim();
                    if (id.isEmpty() || title.isEmpty()
                            || !seen.add(id)) continue;
                    Episode episode = new Episode();
                    episode.id = id;
                    episode.title = title;
                    String published =
                            ep.optString("publishedAt");
                    if (published.length() >= 10) {
                        episode.date = normalizeDateLabel(
                                published.substring(0, 10));
                    }
                    out.add(episode);
                }
            }
        } catch (Exception ignored) {
            return new ArrayList<>();
        }
        return out;
    }

    /** One GraphQL request for the full 目次; replaces the
     *  partial list only when it knows more episodes. */
    private void fillFullToc(Work work) {
        if (!needsFullToc(work)) return;
        try {
            JSONObject variables = new JSONObject();
            variables.put("workId", work.id);
            JSONObject payload = new JSONObject();
            payload.put("operationName", "GetWorkToc");
            payload.put("query",
                    "query GetWorkToc($workId: ID!) {"
                    + " work(id: $workId) {"
                    + " publicEpisodeCount"
                    + " tableOfContents { episodeUnions {"
                    + " __typename"
                    + " ... on Episode { id title"
                    + " publishedAt } } } } }");
            payload.put("variables", variables);
            HttpURLConnection connection =
                    open(BASE + "/graphql");
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty(
                    "Content-Type", "application/json");
            byte[] body = payload.toString()
                    .getBytes(StandardCharsets.UTF_8);
            try (OutputStream out =
                    connection.getOutputStream()) {
                out.write(body);
            }
            if (connection.getResponseCode() >= 400) return;
            List<Episode> full = parseGraphqlToc(
                    readBody(connection), work);
            if (full.size() > work.episodes.size()) {
                java.util.Set<String> have =
                        new java.util.HashSet<>();
                for (Episode e : full) have.add(e.id);
                for (Episode e : work.episodes) {
                    if (have.add(e.id)) full.add(e);
                }
                work.episodes.clear();
                work.episodes.addAll(full);
            }
            work.totalEpisodes = Math.max(
                    work.totalEpisodes, work.episodes.size());
        } catch (Exception ignored) {
            // Partial 目次 stays; next open retries.
        }
    }

    /** Walk tableOfContents (array of chapters, or
     *  {chapters:[...]}; chapter.episodeUnions/episodes
     *  hold Episode refs or inline episodes) in order. */
    private static void collectTocEpisodes(JSONObject state,
            Object node, List<Episode> out,
            java.util.Set<String> seen, int depth) {
        if (node == null || depth > 8) return;
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length(); i++) {
                collectTocEpisodes(state, arr.opt(i),
                        out, seen, depth + 1);
            }
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;
        String ref = obj.optString("__ref");
        if (!ref.isEmpty()) {
            JSONObject target = state.optJSONObject(ref);
            if (target != null) {
                collectTocEpisodes(state, target,
                        out, seen, depth + 1);
            }
            return;
        }
        String type = obj.optString("__typename");
        String id = obj.optString("id");
        String title = obj.optString("title");
        if (("Episode".equals(type)
                || obj.has("publishedAt"))
                && !id.isEmpty() && !title.isEmpty()
                && seen.add(id)) {
            Episode episode = new Episode();
            episode.id = id;
            episode.title = title.trim();
            String published = obj.optString("publishedAt");
            if (published.length() >= 10) {
                episode.date = normalizeDateLabel(
                        published.substring(0, 10));
            }
            out.add(episode);
            return;
        }
        java.util.Iterator<String> keys = obj.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (key.startsWith("chapters")
                    || key.startsWith("episodeUnions")
                    || key.equals("episodes")
                    || key.startsWith("tableOfContents")) {
                collectTocEpisodes(state, obj.opt(key),
                        out, seen, depth + 1);
            }
        }
    }

    // List gesture tuning. Stricter than the ニュース tab (lock
    // 18dp / ratio 1.6 / switch 36dp): on カクヨム the rows are
    // tall tap targets, so a tap or the start of a vertical
    // scroll must not drift into a tab switch.
    static final int SWIPE_LOCK_SLOP_DP = 28;
    static final int SWIPE_SWITCH_DP = 56;
    // Pull distance (offset px in dp) that arms
    // pull-to-refresh; same as the ニュース list.
    static final int PULL_ARM_DP = 52;
    static final int GESTURE_UNDECIDED = 0;
    static final int GESTURE_HORIZONTAL = 1;
    static final int GESTURE_VERTICAL = 2;

    /**
     * Direction lock for a list drag of (dx, dy) px. Vertical
     * wins early (past 12dp unless clearly sideways) so vertical
     * scrolling starts without fighting the tab swipe;
     * horizontal needs a long, clearly sideways move.
     */
    static int gestureDecision(float dx, float dy, float dpPx) {
        float absX = Math.abs(dx);
        float absY = Math.abs(dy);
        if (absY > 12 * dpPx && absY >= absX * 0.6f) {
            return GESTURE_VERTICAL;
        }
        if (absX > SWIPE_LOCK_SLOP_DP * dpPx
                && absX > absY * 2f) {
            return GESTURE_HORIZONTAL;
        }
        return GESTURE_UNDECIDED;
    }

    // Episode overscroll: at the very bottom (次のエピソード
    // panel on screen) a further scroll-down drag (finger
    // up) goes to the next episode; at the very top a
    // scroll-up drag (finger down, the pull gesture) goes
    // to the previous one. Both need a deliberate long
    // drag that started at the edge, so a fast scroll that
    // merely lands on the edge never skips an episode.
    static final int EPISODE_SWIPE_ARM_DP = 64;

    /** Bottom overscroll release that arms 次の話. */
    static boolean episodeSwipeNext(float dx, float dy,
                                    float dpPx) {
        return dy < -EPISODE_SWIPE_ARM_DP * dpPx
                && -dy > Math.abs(dx) * 1.5f;
    }

    /** Top overscroll release that arms 前の話. */
    static boolean episodeSwipePrev(float dx, float dy,
                                    float dpPx) {
        return dy > EPISODE_SWIPE_ARM_DP * dpPx
                && dy > Math.abs(dx) * 1.5f;
    }

    // List loading must always finish: a single-thread executor
    // plus per-read timeouts alone let a slow account page (or
    // the 直近更新 enrichment fetches) keep 読み込み中… up for
    // minutes, and queued stale loads blocked the current tab.
    // Every load gets an overall deadline; queued loads that a
    // newer screen superseded are skipped before fetching, and
    // a UI watchdog swaps in error/retry/login/local fallback.
    static final long LIST_DEADLINE_MS = 25_000;
    static final long LIST_WATCHDOG_MS = 30_000;
    static final long ENRICH_BUDGET_MS = 5_000;
    static final int ENRICH_MAX_WORKS = 10;
    static final int ENRICH_FETCH_THREADS = 6;
    // Foreground opens render the cache and only refetch
    // behind it when the list is older than this (or after
    // reading an episode, which marks the account lists
    // dirty). Refetching on every tab open made 直近更新
    // visibly reload for seconds each time even though a
    // fresh cache was already on screen; pull-to-refresh
    // always forces a fetch.
    static final long FOREGROUND_FRESH_MS = 15 * 60_000L;
    // ランキング is the 週間ランキング (直近1週間の★＋
    // フォロー集計): ranks drift, but a weekly aggregate
    // does not move materially within a day, and the user
    // set 直近更新 to the same daily cadence (閲覧履歴
    // aligned). All three are cache-first with a 24h
    // foreground freshness window and a once-a-day
    // periodic refresh; pull-to-refresh still forces, and
    // reading an episode still dirties the account lists.
    static final long DAILY_FRESH_MS = 24L * 60 * 60_000L;
    // Periodic due age for the daily lists: one 30-min job
    // interval early so the daily refresh lands roughly
    // once a day instead of drifting later each day.
    static final long DAILY_MIN_AGE_MS =
            DAILY_FRESH_MS - 30L * 60_000L;

    /** Cache young enough to skip the foreground refetch. */
    static boolean listCacheFresh(long now, long fetchedAt) {
        return listCacheFresh(now, fetchedAt,
                FOREGROUND_FRESH_MS);
    }

    static boolean listCacheFresh(long now, long fetchedAt,
                                  long freshMs) {
        return fetchedAt > 0 && now >= fetchedAt
                && now - fetchedAt < freshMs;
    }

    /** Foreground freshness window per tab. */
    static long foregroundFreshMs(String tabName) {
        return "検索".equals(tabName)
                ? FOREGROUND_FRESH_MS : DAILY_FRESH_MS;
    }

    /**
     * Periodic due age for ランキング / 直近更新 / 閲覧履歴:
     * the selected sync cycle, but never more often than
     * daily. Sync off (Long.MAX_VALUE) stays off.
     */
    static long dailyMinAgeMs(long cycleMinAgeMs) {
        if (cycleMinAgeMs == Long.MAX_VALUE) {
            return Long.MAX_VALUE;
        }
        return Math.max(cycleMinAgeMs, DAILY_MIN_AGE_MS);
    }

    /**
     * Epoch for a relative 更新 activity ("3時間前更新",
     * "たった今更新", "昨日更新"), 0 for anything else
     * (閲覧 times never count as update times). The antenna
     * cards carry only this relative label, so without it
     * every 直近更新 fetch enriched up to
     * ENRICH_MAX_WORKS work pages just to sort the list.
     */
    static long relativeUpdateEpoch(String activity, long now) {
        if (activity == null || !activity.contains("更新")) {
            return 0;
        }
        if (activity.contains("たった今")) return now;
        if (activity.contains("昨日")) {
            return now - 24 * 60 * 60_000L;
        }
        Matcher matcher = Pattern.compile(
                "(\\d+)\\s*(分|時間|日)前").matcher(activity);
        if (!matcher.find()) return 0;
        long amount;
        try {
            amount = Long.parseLong(matcher.group(1));
        } catch (Exception e) {
            return 0;
        }
        long unitMs = "分".equals(matcher.group(2)) ? 60_000L
                : "時間".equals(matcher.group(2))
                        ? 60 * 60_000L : 24 * 60 * 60_000L;
        return now - amount * unitMs;
    }
    // ランキング AI-tag exclusion: works carrying an
    // AI-related tag (official AI本文利用 / AI本文一部利用 /
    // AI補助利用 and variants) are dropped from ランキング
    // only, ranks closing up. Card tag lists are judged
    // in place; works whose card carried no tag list get
    // one bounded parallel work-page check, and the verdict
    // is cached for a week (tags rarely change; a late
    // AI tag is excluded at most a week late) so the
    // daily ranking refresh does not refetch every work
    // page each cycle.
    static final long AI_TAG_BUDGET_MS = 20_000;
    static final long AI_TAG_VERDICT_TTL_MS =
            7L * 24 * 60 * 60 * 1000;
    static final int AI_TAG_FETCH_THREADS = 6;
    static final int AI_TAG_PAGE_PREFIX_CHARS = 512_000;
    private static final String AI_TAG_VERDICTS_KEY =
            "rankingAiTagVerdicts";

    // Reading position / history / list caches hold work
    // titles and authors, so they are stored AES-GCM
    // encrypted under a Keystore key (KeystoreCrypto, same
    // scheme as the XXX novel viewer, separate alias) as
    // "<key>Enc". Genre choice, text settings and cache
    // timestamps stay plaintext. Pre-encryption plaintext
    // is migrated on first read and at app launch; new
    // writes never fall back to plaintext.
    private static final String KEYSTORE_ALIAS =
            "kurashi-kakuyomu";
    private static final KeystoreCrypto.Encryptor CRYPTO =
            KeystoreCrypto.forAlias(KEYSTORE_ALIAS);

    /** Prefs keys holding reading data (encrypted at rest). */
    private static java.util.List<String> secretKeys() {
        java.util.List<String> keys = new ArrayList<>();
        keys.add("continue");
        keys.add(accountCacheKey("直近更新"));
        keys.add(accountCacheKey("閲覧履歴"));
        for (String[] genre : RANKING_GENRES) {
            keys.add(rankingCacheKey(genre[1]));
        }
        keys.add(AI_TAG_VERDICTS_KEY);
        return keys;
    }

    /**
     * Erase pre-encryption plaintext at app launch, even if
     * the Kakuyomu tab is never opened again. No-op when
     * nothing legacy is stored; a failed encryption leaves
     * the plaintext for the next launch instead of losing
     * the reading position.
     */
    static void migrateLegacyStorage(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(
                "kakuyomu", Context.MODE_PRIVATE);
        for (String key : secretKeys()) {
            if (prefs.contains(key)) {
                KeystoreCrypto.loadSecret(prefs, key, CRYPTO);
            }
        }
    }

    /** Timeout for one fetch stage, capped by the deadline. */
    static int cappedTimeoutMs(long deadlineMs, long nowMs,
                               int capMs) {
        long remaining = deadlineMs - nowMs;
        if (remaining <= 0) return 0;
        return (int) Math.min(capMs, remaining);
    }

    static int clampTextSize(int sizeSp) {
        return Math.max(MIN_TEXT_SIZE_SP,
                Math.min(MAX_TEXT_SIZE_SP, sizeSp));
    }

    static float clampLineSpacing(float spacing) {
        return Math.max(MIN_LINE_SPACING,
                Math.min(MAX_LINE_SPACING, spacing));
    }

    private final Activity activity;
    private final Context context;
    private final Supplier<View> bottomNav;
    private final ExecutorService executor =
            Executors.newSingleThreadExecutor();
    private Page page = Page.LIST;
    private String tab = "ランキング";
    // Bounded LRU: cache keys include every genre and every
    // search query typed, so an unbounded map kept every list
    // ever loaded for the life of the process. Access order
    // keeps the tabs/genres actually revisited; evicted lists
    // are simply re-fetched on next visit.
    static final int LIST_CACHE_MAX = 12;
    private final Map<String, List<Work>> listCache =
            new LinkedHashMap<String, List<Work>>(
                    16, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(
                        Map.Entry<String, List<Work>> eldest) {
                    return size() > LIST_CACHE_MAX;
                }
            };
    // Same cache-first shape for the work / episode
    // screens: a revisit renders the cached page at once
    // while openWork / openEpisode refetch behind it and
    // swap the fresh page in, instead of a 読み込み中…
    // gap on every open. Memory only (the lists above are
    // the persisted ones), bounded LRU like listCache.
    // UI-thread only: every put happens in showWork /
    // showEpisode or a runOnUiThread completion.
    static final int WORK_CACHE_MAX = 20;
    private final Map<String, Work> workCache =
            new LinkedHashMap<String, Work>(
                    16, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(
                        Map.Entry<String, Work> eldest) {
                    return size() > WORK_CACHE_MAX;
                }
            };
    static final int EPISODE_CACHE_MAX = 30;
    private final Map<String, EpisodePage> episodeCache =
            new LinkedHashMap<String, EpisodePage>(
                    16, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(
                        Map.Entry<String, EpisodePage> eldest) {
                    return size() > EPISODE_CACHE_MAX;
                }
            };

    private static String episodeCacheKey(
            String workId, String episodeId) {
        return workId + "/" + episodeId;
    }

    /** Cache a work page for instant display on revisit.
     *  Placeholder works (id only, from a failed metadata
     *  fetch) must never enter: they would render as an
     *  empty work page instead of the loading screen. */
    private void cacheWork(Work work) {
        if (work != null && !work.id.isEmpty()
                && !work.title.isEmpty()
                && !work.episodes.isEmpty()) {
            workCache.put(work.id, work);
        }
    }

    /** Login / logout: cached work pages carry the
     *  previous account's 続き位置 / unread, so drop them
     *  (and the paired episode bodies). currentWork is
     *  stripped in place too, or returning to it would
     *  re-cache the old account's position. */
    private void clearWorkEpisodeCaches() {
        workCache.clear();
        episodeCache.clear();
        if (currentWork != null) {
            currentWork.continueEpisodeId = "";
            currentWork.continueEpisodeTitle = "";
            currentWork.unread = "";
        }
    }

    // 応援 POST in flight: 連打 must not queue duplicate posts
    // (or duplicate Web fallbacks) on the single executor.
    private boolean supportInFlight;
    private long webRendererGoneAt;
    private Work currentWork;
    private EpisodePage currentEpisode;
    private TextView bodyView;
    private WebView webView;
    private WebView reflectionWebView;
    // Last episode reflected to the account in this
    // process. Reopening that same episode (back-and-
    // forth, pull-refresh) used to load the page again
    // in the 1px WebView even though the account
    // position already sits there; skip the duplicate.
    // Any other episode reflection replaces the key, so
    // returning to an earlier episode after reading on
    // still reflects (bookmark moves back as before).
    private String lastReflectedEpisodeKey = "";
    // When each list key was last fetched (foreground or
    // persisted), for the FOREGROUND_FRESH_MS skip above.
    private final Map<String, Long> listFetchedAt =
            new ConcurrentHashMap<>();
    // Account lists dirtied by reading an episode: the
    // next open refetches behind the cache even inside
    // the daily freshness window. (Removing the
    // listFetchedAt entry alone was not enough: the
    // persisted :at stamp was re-read as fresh.)
    private final java.util.Set<String> dirtyAccountTabs =
            ConcurrentHashMap.newKeySet();
    private boolean lastListLoginRequired;
    // History fetched by the daily sync just before the
    // 直近更新 merge, so the merge does not download the
    // same account page a second time in one run.
    private List<Work> preFetchedHistory;
    // True when fetchList fell back to the on-device history:
    // that result must never overwrite the account cache.
    private boolean lastListLocalFallback;
    private String rankingGenre = "";
    private String searchQuery = "";
    // Decrypted continue entries / AI-tag verdicts, held in
    // memory after the first read: list rendering asks per
    // row, and re-decrypting + re-parsing the whole blob
    // per row froze entrance switches for 50-500ms. Writes
    // below replace these copies, so they never go stale
    // within the process.
    private JSONArray continueCache;
    private Map<String, long[]> aiVerdictsCache;
    // When each cached work/episode page was fetched.
    // Inside the TTL a revisit renders the cache only:
    // refetching + rebuilding the whole page (目次 rows /
    // body layout) on every open was the page-move lag.
    // Pull-to-refresh passes force and always refetches.
    static final long PAGE_CACHE_TTL_MS = 30L * 60 * 1000;
    private final Map<String, Long> workFetchedAt =
            new ConcurrentHashMap<>();
    private final Map<String, Long> episodeFetchedAt =
            new ConcurrentHashMap<>();

    static boolean pageCacheFresh(long now, long fetchedAt) {
        return fetchedAt > 0
                && now - fetchedAt < PAGE_CACHE_TTL_MS;
    }
    private volatile int generation;
    // Scroll positions kept per list tab and for the
    // work/episode screens, so returning from a work, an
    // episode or the Web fallback lands where the user
    // left off instead of at the top.
    private final Map<String, Integer> listScrollByKey =
            new LinkedHashMap<>();
    private ScrollView listScrollView;
    private ScrollView workScrollView;
    private ScrollView episodeScrollView;
    private int workScrollY;
    private int episodeScrollY;
    private long lastScrollSaveAt;
    // Where the Web fallback returns to (the page that
    // opened it), instead of always dumping to the list.
    private Page webReturnPage = Page.LIST;
    private String webUrl = "";
    private boolean webLogin;
    // Login opened from the settings screen: finishing (or
    // backing out of) it returns to settings instead of the
    // list, so the ログイン状態 there updates in place.
    private boolean loginFromSettings;
    // Pull-to-refresh on the work page keeps the scroll
    // position across the refetch.
    private boolean restoreWorkScrollOnce;
    private final Handler uiHandler =
            new Handler(Looper.getMainLooper());
    private Runnable listWatchdog;
    // Overall deadline for the fetch running on the executor
    // (single thread, so one value is enough).
    private volatile long fetchDeadlineMs;

    private String cacheKey(String forTab) {
        if ("ランキング".equals(forTab)) {
            return forTab + ":" + rankingGenre;
        }
        if ("検索".equals(forTab)) {
            return forTab + ":" + searchQuery;
        }
        return forTab;
    }

    private void captureScroll() {
        if (page == Page.LIST && listScrollView != null) {
            listScrollByKey.put(cacheKey(tab),
                    listScrollView.getScrollY());
        } else if (page == Page.WORK
                && workScrollView != null) {
            workScrollY = workScrollView.getScrollY();
        } else if (page == Page.EPISODE
                && episodeScrollView != null) {
            episodeScrollY = episodeScrollView.getScrollY();
            persistEpisodeScroll();
        }
    }

    /** Save the mid-page reading position (scroll Y) into
     *  the continue entry, so leaving mid-episode and
     *  pressing 続きから読む returns to the same place in
     *  the same episode, not the next one. */
    private void persistEpisodeScroll() {
        if (currentEpisode == null) return;
        JSONArray entries = continueEntries();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.optJSONObject(i);
            if (entry != null && currentEpisode.workId.equals(
                    entry.optString("workId"))
                    && currentEpisode.episodeId.equals(
                            entry.optString("episodeId"))) {
                try {
                    entry.put("scrollY", episodeScrollY);
                } catch (Exception ignored) { }
                KeystoreCrypto.saveSecret(prefs(), "continue",
                        entries.toString(), CRYPTO);
                return;
            }
        }
    }

    private int savedScrollY(String workId, String episodeId) {
        JSONArray entries = continueEntries();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.optJSONObject(i);
            if (entry != null
                    && workId.equals(entry.optString("workId"))
                    && episodeId.equals(
                            entry.optString("episodeId"))) {
                return Math.max(0, entry.optInt("scrollY", 0));
            }
        }
        return 0;
    }

    private static void restoreScroll(ScrollView scroll, int y) {
        if (scroll != null && y > 0) {
            scroll.post(() -> scroll.scrollTo(0, y));
        }
    }

    /** Saved-instance state for process restart. */
    void saveState(android.os.Bundle out, String prefix) {
        captureScroll();
        out.putString(prefix + "tab", tab);
        out.putString(prefix + "genre", rankingGenre);
        out.putString(prefix + "query", searchQuery);
        out.putString(prefix + "page", page.name());
        out.putString(prefix + "workId",
                currentWork == null ? "" : currentWork.id);
        out.putString(prefix + "episodeWorkId",
                currentEpisode == null
                        ? "" : currentEpisode.workId);
        out.putString(prefix + "episodeId",
                currentEpisode == null
                        ? "" : currentEpisode.episodeId);
        out.putString(prefix + "webUrl", webUrl);
        out.putBoolean(prefix + "webLogin", webLogin);
        out.putString(prefix + "webReturn",
                webReturnPage.name());
        out.putInt(prefix + "listScroll",
                listScrollByKey.getOrDefault(cacheKey(tab), 0));
        out.putInt(prefix + "workScroll", workScrollY);
        out.putInt(prefix + "episodeScroll", episodeScrollY);
    }

    void restoreState(android.os.Bundle in, String prefix) {
        String restoredTab = in.getString(prefix + "tab", tab);
        for (String name : TABS) {
            if (name.equals(restoredTab)) tab = name;
        }
        rankingGenre = in.getString(
                prefix + "genre", rankingGenre);
        searchQuery = in.getString(prefix + "query", "");
        String pageName = in.getString(prefix + "page", "LIST");
        try {
            page = Page.valueOf(pageName);
        } catch (Exception e) {
            page = Page.LIST;
        }
        String workId = in.getString(prefix + "workId", "");
        if (!workId.matches("\\d+")) workId = "";
        if (!workId.isEmpty()) {
            currentWork = new Work();
            currentWork.id = workId;
        }
        String episodeWorkId =
                in.getString(prefix + "episodeWorkId", "");
        String episodeId =
                in.getString(prefix + "episodeId", "");
        if (!episodeWorkId.matches("\\d+")) episodeWorkId = "";
        if (!episodeId.matches("\\d+")) episodeId = "";
        if (!episodeWorkId.isEmpty() && !episodeId.isEmpty()) {
            currentEpisode = new EpisodePage();
            currentEpisode.workId = episodeWorkId;
            currentEpisode.episodeId = episodeId;
        }
        webUrl = in.getString(prefix + "webUrl", "");
        Uri restoredUri = Uri.parse(webUrl);
        if (!"https".equals(restoredUri.getScheme())
                || !"kakuyomu.jp".equals(
                        restoredUri.getHost())) {
            webUrl = "";
        }
        webLogin = in.getBoolean(prefix + "webLogin", false);
        try {
            webReturnPage = Page.valueOf(in.getString(
                    prefix + "webReturn", "LIST"));
        } catch (Exception e) {
            webReturnPage = Page.LIST;
        }
        listScrollByKey.put(cacheKey(tab),
                in.getInt(prefix + "listScroll", 0));
        workScrollY = in.getInt(prefix + "workScroll", 0);
        episodeScrollY =
                in.getInt(prefix + "episodeScroll", 0);
    }

    /** Reopen the restored page after process restart. */
    void showRestored() {
        switch (page) {
            case WORK:
                if (currentWork != null
                        && !currentWork.id.isEmpty()) {
                    openWork(currentWork.id, currentWork);
                    return;
                }
                break;
            case EPISODE:
                if (currentEpisode != null
                        && !currentEpisode.episodeId.isEmpty()) {
                    openEpisode(currentEpisode.workId,
                            currentEpisode.episodeId);
                    return;
                }
                break;
            case WEB:
                if (!webUrl.isEmpty()) {
                    Page origin = webReturnPage;
                    showWeb(webUrl, webLogin);
                    webReturnPage = origin;
                    return;
                }
                break;
            default:
                break;
        }
        page = Page.LIST;
        showList();
    }

    KakuyomuViewer(Activity activity, Supplier<View> bottomNav) {
        this.activity = activity;
        this.context = activity;
        this.bottomNav = bottomNav;
        rankingGenre = prefs().getString("rankingGenre", "");
    }

    /** Headless instance for the background refresh job: only
     *  the account-cache fetch/persist path is used, never UI. */
    private KakuyomuViewer(Context context) {
        this.activity = null;
        this.context = context;
        this.bottomNav = null;
    }

    /** Leaving the tab: pending async completions must not
     *  steal the screen back. */
    void invalidateAsync() {
        generation++;
        cancelListWatchdog();
        // The invisible reflection WebView must not keep
        // running (or hold the session) after leaving.
        destroyReflectionWebView();
    }

    void destroy() {
        generation++;
        cancelListWatchdog();
        executor.shutdownNow();
        destroyWebView();
        destroyReflectionWebView();
    }

    /** Back inside the viewer; false = leave the tab. */
    boolean onBackPressed() {
        switch (page) {
            case EPISODE:
                captureScroll();
                if (currentWork != null) {
                    workScrollY = 0;
                    showWork(currentWork, false);
                } else {
                    showList();
                }
                return true;
            case WORK:
                showList();
                return true;
            case WEB:
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return true;
                }
                returnFromWeb();
                return true;
            default:
                return false;
        }
    }

    // ---------- small view helpers ----------

    private int dp(float value) {
        return Math.round(value
                * activity.getResources().getDisplayMetrics().density);
    }

    private TextView tv(String text, float sizeSp, int color,
                        boolean bold) {
        TextView view = new TextView(activity);
        view.setText(text);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private LinearLayout col() {
        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.HORIZONTAL);
        layout.setGravity(Gravity.CENTER_VERTICAL);
        return layout;
    }

    // ---- light entrance / press animations ----
    // Fade + small rise, staggered by index and capped so
    // a 500話 目次 never animates hundreds of rows.
    private void animateIn(View view, int index) {
        if (view == null || index > 14) return;
        view.setAlpha(0f);
        view.setTranslationY(dp(14));
        view.animate().alpha(1f).translationY(0)
                .setStartDelay(index * 28L)
                .setDuration(240)
                .setInterpolator(
                        new android.view.animation
                                .DecelerateInterpolator())
                .start();
    }

    private void animatePop(View view, int index) {
        if (view == null || index > 14) return;
        view.setAlpha(0f);
        view.setScaleX(0.86f);
        view.setScaleY(0.86f);
        view.animate().alpha(1f).scaleX(1f).scaleY(1f)
                .setStartDelay(index * 45L)
                .setDuration(260)
                .setInterpolator(
                        new android.view.animation
                                .OvershootInterpolator(1.4f))
                .start();
    }

    /** Press feedback without stealing the click/scroll. */
    private void pressScale(View view) {
        view.setOnTouchListener((v, event) -> {
            if (event.getActionMasked()
                    == MotionEvent.ACTION_DOWN) {
                v.animate().scaleX(0.975f).scaleY(0.975f)
                        .setDuration(90).start();
            } else if (event.getActionMasked()
                    == MotionEvent.ACTION_UP
                    || event.getActionMasked()
                            == MotionEvent.ACTION_CANCEL) {
                v.animate().scaleX(1f).scaleY(1f)
                        .setDuration(140).start();
            }
            return false;
        });
    }

    private View divider() {
        View view = new View(activity);
        view.setBackgroundColor(BORDER);
        view.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 1));
        return view;
    }

    private GradientDrawable rounded(int color, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radiusDp));
        return drawable;
    }

    private LinearLayout.LayoutParams fixedRow(int heightDp) {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(heightDp));
    }

    private SwipeScrollView scrollOf(View content) {
        SwipeScrollView scroll = new SwipeScrollView(activity);
        scroll.setBackgroundColor(BG);
        scroll.addView(content, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        return scroll;
    }

    /**
     * Wrap a pull-capable scroll view with the pull-to-refresh
     * indicator overlay (same look as the ニュース list: ↻ +
     * 引っ張って更新 / 離して更新 / 更新中…, revealed above the
     * content as the user drags down from the top).
     */
    private FrameLayout pullWrap(SwipeScrollView scroll) {
        FrameLayout area = new FrameLayout(activity);
        area.setBackgroundColor(BG);
        area.addView(scroll, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        LinearLayout indicator = row();
        indicator.setGravity(Gravity.CENTER);
        indicator.setBackgroundColor(BG2);
        TextView spinner = tv("↻", 20, BLUE, true);
        spinner.setGravity(Gravity.CENTER);
        spinner.setContentDescription("更新アニメーション");
        indicator.addView(spinner,
                new LinearLayout.LayoutParams(dp(28), dp(28)));
        TextView label = tv("引っ張って更新", 13, BLUE, true);
        label.setGravity(Gravity.CENTER);
        indicator.addView(label);
        indicator.setVisibility(View.GONE);
        indicator.setTranslationY(-dp(48));
        FrameLayout.LayoutParams params =
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        params.gravity = Gravity.TOP;
        area.addView(indicator, params);
        scroll.attachPullIndicator(indicator, spinner, label);
        return area;
    }

    private void toast(String message) {
        Toast.makeText(activity, message, Toast.LENGTH_SHORT).show();
    }

    /**
     * List scroll view whose horizontal swipe switches the
     * 検索 / ランキング / 直近更新 / 閲覧履歴 tab (direction locks
     * on the first decisive move, finger-follow with damping,
     * extra damping and no switch at the clamped ends).
     *
     * Vertical scrolling must delegate to ScrollView's own
     * intercept: overriding onInterceptTouchEvent and always
     * returning false (the previous implementation) meant the
     * scroll view never took the gesture over from the
     * clickable rows, so 上下スワイプ did nothing on the list.
     * ScrollView also has to see ACTION_DOWN to track the drag.
     */
    private final class SwipeScrollView extends ScrollView {
        private float startX;
        private float startY;
        private boolean horizontal;
        private boolean vertical;
        // Tab swipe only on the list screen; the work /
        // episode screens use the same view for
        // pull-to-refresh alone.
        boolean tabSwipe;
        Runnable pullRefresh;
        // Episode screen only: pull-down at the top goes to
        // the previous episode instead of refreshing (when
        // there is one), and a scroll-down drag that starts
        // at the very bottom goes to the next episode.
        Runnable pullPrevEpisode;
        boolean pullPrevOnly;
        Runnable overscrollNext;
        private boolean startedAtBottom;
        private boolean bottomPulling;
        private View pullIndicator;
        private TextView pullSpinner;
        private TextView pullLabel;
        private ObjectAnimator pullSpinAnimator;
        private boolean pulling;
        private boolean pullRefreshing;
        private float pullOffset;

        SwipeScrollView(Context context) {
            super(context);
        }

        void attachPullIndicator(View indicator,
                                 TextView spinner,
                                 TextView label) {
            pullIndicator = indicator;
            pullSpinner = spinner;
            pullLabel = label;
        }

        private float density() {
            return activity.getResources()
                    .getDisplayMetrics().density;
        }

        /** Dragging down from the very top arms the pull. */
        private boolean pullCandidate(float dx, float dy) {
            return pullRefresh != null && getScrollY() <= 0
                    && dy > 10 * density()
                    && dy >= Math.abs(dx) * 0.6f;
        }

        private void updatePull(float dy) {
            pulling = true;
            pullOffset = Math.min(dp(96), dy * 0.6f);
            animate().cancel();
            setTranslationY(pullOffset);
            if (pullIndicator == null) return;
            pullIndicator.animate().cancel();
            pullIndicator.setVisibility(View.VISIBLE);
            pullIndicator.setTranslationY(pullOffset - dp(48));
            boolean armed = pullOffset >= dp(PULL_ARM_DP);
            pullLabel.setText(pullPrevEpisode != null
                    ? (armed ? "離して前のエピソード"
                            : "引っ張って前のエピソード")
                    : pullRefreshing ? "更新中…"
                    : armed ? "離して更新" : "引っ張って更新");
            float progress = Math.min(1f,
                    pullOffset / (float) dp(PULL_ARM_DP));
            stopPullSpin();
            pullSpinner.setRotation(progress * 270f);
            float scale = 0.7f + 0.45f * progress;
            pullSpinner.setScaleX(scale);
            pullSpinner.setScaleY(scale);
            pullSpinner.setAlpha(0.45f + 0.55f * progress);
        }

        private void stopPullSpin() {
            if (pullSpinAnimator != null) {
                pullSpinAnimator.cancel();
                pullSpinAnimator = null;
            }
        }

        private void showPullRefreshing() {
            if (pullIndicator != null) {
                pullIndicator.setVisibility(View.VISIBLE);
                pullLabel.setText("更新中…");
                pullIndicator.animate().translationY(0)
                        .setDuration(180).start();
                stopPullSpin();
                pullSpinner.setAlpha(1f);
                pullSpinner.setScaleX(1.15f);
                pullSpinner.setScaleY(1.15f);
                pullSpinAnimator = ObjectAnimator.ofFloat(
                        pullSpinner, "rotation",
                        pullSpinner.getRotation(),
                        pullSpinner.getRotation() + 360f);
                pullSpinAnimator.setDuration(750);
                pullSpinAnimator.setInterpolator(
                        new LinearInterpolator());
                pullSpinAnimator.setRepeatCount(
                        ValueAnimator.INFINITE);
                pullSpinAnimator.start();
            }
            animate().translationY(dp(48))
                    .setDuration(180).start();
        }

        /** Refresh finished (or never armed): slide back. */
        void finishPullRefresh() {
            pullRefreshing = false;
            pulling = false;
            pullOffset = 0;
            stopPullSpin();
            if (pullSpinner != null) {
                pullSpinner.setRotation(0f);
                pullSpinner.setScaleX(1f);
                pullSpinner.setScaleY(1f);
                pullSpinner.setAlpha(1f);
            }
            animate().translationY(0).setDuration(180).start();
            if (pullIndicator != null) {
                pullIndicator.animate()
                        .translationY(-dp(48))
                        .setDuration(180)
                        .withEndAction(() -> {
                            if (!pullRefreshing) {
                                pullIndicator.setVisibility(
                                        View.GONE);
                            }
                        }).start();
            }
        }

        /** Scroll-down drag starting at the very bottom. */
        private boolean bottomCandidate(float dx, float dy) {
            return overscrollNext != null && startedAtBottom
                    && !canScrollVertically(1)
                    && dy < -10 * density()
                    && -dy >= Math.abs(dx) * 0.6f;
        }

        private void updateBottomPull(float dy) {
            bottomPulling = true;
            View content = getChildAt(0);
            if (content == null) return;
            content.animate().cancel();
            content.setTranslationY(
                    Math.max(-dp(96), dy * 0.6f));
        }

        private boolean releaseBottomPull(
                boolean up, float dx, float dy) {
            bottomPulling = false;
            if (up && episodeSwipeNext(dx, dy, density())) {
                // Navigating rebuilds the screen; the
                // translation drops with the old view.
                overscrollNext.run();
            } else {
                View content = getChildAt(0);
                if (content != null) {
                    content.animate().translationY(0)
                            .setDuration(180).start();
                }
            }
            return true;
        }

        private boolean releasePull(boolean up) {
            boolean trigger = up && !pullRefreshing
                    && pullOffset >= dp(PULL_ARM_DP);
            pulling = false;
            if (trigger && pullPrevOnly
                    && pullPrevEpisode == null) {
                // First episode: top pull does nothing,
                // never a page refresh.
                finishPullRefresh();
            } else if (trigger && pullPrevEpisode != null) {
                // Previous episode instead of refresh; the
                // rebuild drops the pull indicator.
                pullPrevEpisode.run();
            } else if (trigger) {
                pullRefreshing = true;
                showPullRefreshing();
                // List refresh reports completion through
                // finishPullRefresh; work / episode refresh
                // rebuilds the screen (loading state), which
                // drops this indicator with the old root.
                pullRefresh.run();
            } else if (!pullRefreshing) {
                finishPullRefresh();
            } else {
                // Already refreshing: keep the spinner up.
                showPullRefreshing();
            }
            return true;
        }

        @Override
        public boolean onInterceptTouchEvent(MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    startX = event.getX();
                    startY = event.getY();
                    horizontal = false;
                    vertical = false;
                    startedAtBottom = !canScrollVertically(1);
                    bottomPulling = false;
                    super.onInterceptTouchEvent(event);
                    return false;
                case MotionEvent.ACTION_POINTER_DOWN:
                    // Second finger: abandon the tab swipe /
                    // pull and leave the gesture to plain
                    // scrolling.
                    if (!horizontal) vertical = true;
                    if (pulling && !pullRefreshing) {
                        finishPullRefresh();
                    }
                    if (bottomPulling) {
                        releaseBottomPull(false, 0, 0);
                    }
                    return super.onInterceptTouchEvent(event);
                case MotionEvent.ACTION_MOVE: {
                    if (horizontal || pulling || bottomPulling) {
                        return true;
                    }
                    if (vertical) {
                        return super.onInterceptTouchEvent(event);
                    }
                    float dx = event.getX() - startX;
                    float dy = event.getY() - startY;
                    if (bottomCandidate(dx, dy)) {
                        vertical = true;
                        updateBottomPull(dy);
                        return true;
                    }
                    // A downward drag at the top is a pull,
                    // even drifting sideways at the start;
                    // it must win over the tab swipe (same
                    // rule as the ニュース list).
                    if (pullCandidate(dx, dy)) {
                        vertical = true;
                        return true;
                    }
                    if (!tabSwipe) {
                        if (gestureDecision(dx, dy, density())
                                == GESTURE_VERTICAL) {
                            vertical = true;
                        }
                        return super.onInterceptTouchEvent(event);
                    }
                    int decision =
                            gestureDecision(dx, dy, density());
                    if (decision == GESTURE_HORIZONTAL) {
                        horizontal = true;
                        return true;
                    }
                    if (decision == GESTURE_VERTICAL) {
                        vertical = true;
                        return super.onInterceptTouchEvent(event);
                    }
                    return false;
                }
                default:
                    return super.onInterceptTouchEvent(event);
            }
        }

        @Override
        public boolean onTouchEvent(MotionEvent event) {
            if (bottomPulling) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_MOVE: {
                        float dy = event.getY() - startY;
                        if (dy >= -dp(8)) {
                            // Dragged back down: cancel.
                            return releaseBottomPull(
                                    false, 0, 0);
                        }
                        updateBottomPull(dy);
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        return releaseBottomPull(
                                event.getActionMasked()
                                        == MotionEvent.ACTION_UP,
                                event.getX() - startX,
                                event.getY() - startY);
                    default:
                        return true;
                }
            }
            if (pulling) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_MOVE: {
                        float dy = event.getY() - startY;
                        if (dy <= dp(8)) {
                            // Dragged back up: cancel the
                            // pull, keep the gesture.
                            pulling = false;
                            if (!pullRefreshing) {
                                finishPullRefresh();
                            }
                            return true;
                        }
                        updatePull(dy);
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        return releasePull(
                                event.getActionMasked()
                                        == MotionEvent.ACTION_UP);
                    default:
                        return true;
                }
            }
            if (!horizontal) {
                // Touches on the empty area below a short list
                // (読み込み中 / error / empty screens, 検索 with
                // no query) never reach a child row, so
                // onInterceptTouchEvent only sees ACTION_DOWN
                // and the swipe decision never ran there --
                // ランキング (full of rows) swiped fine while
                // 直近更新 / 閲覧履歴 did not. Run the same
                // direction lock here. The pull check runs
                // first for the same reason.
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = event.getX();
                        startY = event.getY();
                        vertical = false;
                        startedAtBottom =
                                !canScrollVertically(1);
                        bottomPulling = false;
                        return super.onTouchEvent(event);
                    case MotionEvent.ACTION_MOVE: {
                        float dx = event.getX() - startX;
                        float dy = event.getY() - startY;
                        if (bottomCandidate(dx, dy)) {
                            vertical = true;
                            updateBottomPull(dy);
                            return true;
                        }
                        if (pullCandidate(dx, dy)) {
                            vertical = true;
                            updatePull(dy);
                            return true;
                        }
                        if (vertical) {
                            return super.onTouchEvent(event);
                        }
                        if (!tabSwipe) {
                            if (gestureDecision(
                                    dx, dy, density())
                                    == GESTURE_VERTICAL) {
                                vertical = true;
                            }
                            return super.onTouchEvent(event);
                        }
                        int decision = gestureDecision(
                                dx, dy, density());
                        if (decision == GESTURE_VERTICAL) {
                            vertical = true;
                            return super.onTouchEvent(event);
                        }
                        if (decision != GESTURE_HORIZONTAL) {
                            return true;
                        }
                        horizontal = true;
                        break;
                    }
                    default:
                        return super.onTouchEvent(event);
                }
            }
            View content = getChildAt(0);
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_MOVE: {
                    float dx = event.getX() - startX;
                    boolean atEdge = tabAfterSwipe(
                            tab, dx < 0 ? 1 : -1) == null;
                    float damped = dx * (atEdge ? 0.15f : 0.35f);
                    float shift = Math.max(-dp(96),
                            Math.min(dp(96), damped));
                    if (content != null) {
                        content.animate().cancel();
                        content.setTranslationX(shift);
                    }
                    return true;
                }
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL: {
                    float dx = event.getX() - startX;
                    float dy = event.getY() - startY;
                    horizontal = false;
                    // Switch only on a long, still-sideways
                    // release; a tap that drifted sideways or a
                    // diagonal scroll start falls back instead.
                    String target = event.getActionMasked()
                            == MotionEvent.ACTION_UP
                            && Math.abs(dx) >= dp(SWIPE_SWITCH_DP)
                            && Math.abs(dx) > Math.abs(dy) * 1.5f
                            ? tabAfterSwipe(tab, dx < 0 ? 1 : -1)
                            : null;
                    if (target != null) {
                        // Rebuilding the list drops the swipe
                        // translation with the old view.
                        captureScroll();
                        tab = target;
                        showList();
                    } else if (content != null) {
                        content.animate().translationX(0)
                                .setDuration(180).start();
                    }
                    return true;
                }
                default:
                    return true;
            }
        }
    }

    // ---------- reading settings (文字サイズ / 行間) ----------

    private int textSizeSp() {
        return clampTextSize(prefs().getInt(
                "textSizeSp", DEFAULT_TEXT_SIZE_SP));
    }

    private float lineSpacing() {
        return clampLineSpacing(prefs().getFloat(
                "lineSpacing", DEFAULT_LINE_SPACING));
    }

    /** Top-right "Aa" button opening the reading settings. */
    private TextView textSettingsButton() {
        TextView button = tv("Aa", 16, INK, true);
        button.setGravity(Gravity.CENTER);
        button.setContentDescription("文字サイズ・行間設定");
        button.setOnClickListener(v -> showTextSettings());
        return button;
    }

    private void applyTextSettings() {
        if (bodyView != null) {
            bodyView.setTextSize(textSizeSp());
            bodyView.setLineSpacing(0, lineSpacing());
        }
    }

    private void showTextSettings() {
        LinearLayout box = col();
        box.setPadding(dp(24), dp(20), dp(24), dp(8));
        TextView sizeLabel = tv("", 14, INK, true);
        box.addView(sizeLabel);
        SeekBar sizeBar = new SeekBar(activity);
        sizeBar.setMax(MAX_TEXT_SIZE_SP - MIN_TEXT_SIZE_SP);
        sizeBar.setProgress(textSizeSp() - MIN_TEXT_SIZE_SP);
        box.addView(sizeBar);
        TextView spacingLabel = tv("", 14, INK, true);
        spacingLabel.setPadding(0, dp(16), 0, 0);
        box.addView(spacingLabel);
        SeekBar spacingBar = new SeekBar(activity);
        spacingBar.setMax(Math.round(
                (MAX_LINE_SPACING - MIN_LINE_SPACING) * 10));
        spacingBar.setProgress(Math.round(
                (lineSpacing() - MIN_LINE_SPACING) * 10));
        box.addView(spacingBar);
        TextView preview = tv(
                "『雨宮さん、日本にいる信者の方々と"
                        + "連絡が取れません』\n"
                        + "本文のプレビューです。",
                textSizeSp(), INK, false);
        preview.setLineSpacing(0, lineSpacing());
        preview.setBackground(rounded(BG2, 12));
        preview.setPadding(dp(16), dp(14), dp(16), dp(14));
        LinearLayout.LayoutParams previewParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        previewParams.topMargin = dp(20);
        box.addView(preview, previewParams);

        Runnable refresh = () -> {
            sizeLabel.setText("文字サイズ " + textSizeSp());
            spacingLabel.setText(String.format(
                    java.util.Locale.JAPAN,
                    "行間 %.2f", lineSpacing()));
            preview.setTextSize(textSizeSp());
            preview.setLineSpacing(0, lineSpacing());
        };
        refresh.run();
        SeekBar.OnSeekBarChangeListener listener =
                new SeekBar.OnSeekBarChangeListener() {
                    @Override
                    public void onProgressChanged(
                            SeekBar bar, int progress,
                            boolean fromUser) {
                        if (!fromUser) return;
                        if (bar == sizeBar) {
                            prefs().edit().putInt("textSizeSp",
                                    clampTextSize(MIN_TEXT_SIZE_SP
                                            + progress)).apply();
                        } else {
                            prefs().edit().putFloat("lineSpacing",
                                    clampLineSpacing(
                                            MIN_LINE_SPACING
                                                    + progress
                                                            / 10f))
                                    .apply();
                        }
                        refresh.run();
                        applyTextSettings();
                    }

                    @Override
                    public void onStartTrackingTouch(SeekBar bar) {
                    }

                    @Override
                    public void onStopTrackingTouch(SeekBar bar) {
                    }
                };
        sizeBar.setOnSeekBarChangeListener(listener);
        spacingBar.setOnSeekBarChangeListener(listener);

        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle("文字サイズ・行間")
                .setView(box)
                .setPositiveButton("閉じる", null)
                .create();
        dialog.show();
        if (dialog.getWindow() != null) {
            dialog.getWindow().setBackgroundDrawable(
                    rounded(BG, 16));
        }
        int titleId = activity.getResources().getIdentifier(
                "alertTitle", "id", "android");
        TextView title = dialog.findViewById(titleId);
        if (title != null) title.setTextColor(INK);
    }

    // ---------- list screen ----------

    void showList() {
        captureScroll();
        generation++;
        page = Page.LIST;
        bodyView = null;
        destroyWebView();
        destroyReflectionWebView();
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        // Same header as the other tabs: settings gear
        // top-left, title centered. The login controls that
        // used to sit top-right moved into the settings
        // screen; Aa (reading settings) stays top-right.
        LinearLayout bar = row();
        bar.setPadding(dp(10), dp(8), dp(10), dp(8));
        TextView settings = tv("⚙", 22, GRAY, false);
        settings.setGravity(Gravity.CENTER);
        settings.setContentDescription("設定");
        settings.setOnClickListener(v ->
                ((MainActivity) activity)
                        .showSettingsFromKakuyomu());
        bar.addView(settings, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        TextView title = tv("カクヨム", 19, INK, true);
        title.setTypeface(Typeface.create(
                Typeface.SERIF, Typeface.BOLD));
        title.setGravity(Gravity.CENTER);
        bar.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        // Same width as the gear so the title stays centered.
        bar.addView(textSettingsButton(),
                new LinearLayout.LayoutParams(
                        dp(48),
                        ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(bar, fixedRow(56));

        LinearLayout tabs = row();
        for (String name : TABS) {
            LinearLayout cell = col();
            cell.setGravity(Gravity.CENTER_HORIZONTAL);
            boolean selected = name.equals(tab);
            TextView label = tv(name, TAB_TEXT_SP,
                    selected ? INK : GRAY, selected);
            label.setGravity(Gravity.CENTER);
            label.setPadding(0, dp(10), 0, dp(8));
            cell.addView(label);
            View underline = new View(activity);
            underline.setBackgroundColor(
                    selected ? INK : Color.TRANSPARENT);
            cell.addView(underline, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, dp(2)));
            cell.setOnClickListener(v -> {
                captureScroll();
                tab = name;
                showList();
            });
            tabs.addView(cell, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        root.addView(tabs);
        root.addView(divider());
        if ("ランキング".equals(tab)) {
            root.addView(genreBar());
            root.addView(divider());
        } else if ("検索".equals(tab)) {
            root.addView(searchBar());
            root.addView(divider());
        }

        LinearLayout content = col();
        SwipeScrollView scroll = new SwipeScrollView(activity);
        scroll.tabSwipe = true;
        // Pull-to-refresh on every カクヨム tab (検索 /
        // ランキング / 直近更新 / 閲覧履歴): refetch behind
        // the cache-first list, spinner until it lands.
        scroll.pullRefresh = () -> loadList(
                content, scroll::finishPullRefresh, true);
        listScrollView = scroll;
        // Short content (loading / error / empty) still fills
        // the viewport so the whole area takes the tab swipe.
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(BG);
        scroll.addView(content, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(pullWrap(scroll),
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        0, 1f));
        root.addView(bottomNav.get(), fixedRow(62));
        ((MainActivity) activity).setContentViewWithInsets(root);

        if ((isAccountTab(tab) || "ランキング".equals(tab))
                && !listCache.containsKey(cacheKey(tab))) {
            // Cache-first: the persisted 直近更新 / 閲覧履歴 /
            // ランキング (per genre) renders immediately
            // (even after a process restart) while loadList
            // refreshes behind it, the same shape as the
            // news categories.
            List<Work> persisted = "ランキング".equals(tab)
                    ? loadPersistedListCache(
                            rankingCacheKey(rankingGenre))
                    : loadPersistedAccountCache(tab);
            if (persisted != null) {
                listCache.put(cacheKey(tab), persisted);
            }
        }
        List<Work> cached = listCache.get(cacheKey(tab));
        if (cached != null) {
            renderWorks(content, cached);
            restoreScroll(scroll, listScrollByKey
                    .getOrDefault(cacheKey(tab), 0));
        } else {
            TextView loading = tv("読み込み中…", 14, GRAY, false);
            loading.setGravity(Gravity.CENTER);
            loading.setPadding(dp(24), dp(48), dp(24), dp(24));
            content.addView(loading);
        }
        loadList(content);
    }

    /** Horizontally scrollable genre chips for ランキング. */
    private View genreBar() {
        HorizontalScrollView scroll =
                new HorizontalScrollView(activity);
        scroll.setHorizontalScrollBarEnabled(false);
        LinearLayout row = row();
        row.setPadding(dp(12), dp(8), dp(12), dp(8));
        for (String[] genre : RANKING_GENRES) {
            boolean selected = genre[1].equals(rankingGenre);
            TextView chip = tv(genre[0], 12,
                    selected ? Color.WHITE : GRAY, selected);
            chip.setBackground(rounded(
                    selected ? BLUE_DARK : BG2, 16));
            chip.setPadding(dp(12), dp(6), dp(12), dp(6));
            chip.setMinHeight(dp(48));
            chip.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            params.rightMargin = dp(8);
            chip.setOnClickListener(v -> {
                captureScroll();
                rankingGenre = genre[1];
                prefs().edit()
                        .putString("rankingGenre", rankingGenre)
                        .apply();
                showList();
            });
            row.addView(chip, params);
        }
        scroll.addView(row);
        return scroll;
    }

    /** Keyword search box for the 検索 tab. */
    private View searchBar() {
        LinearLayout bar = row();
        bar.setPadding(dp(16), dp(10), dp(16), dp(10));
        EditText input = new EditText(activity);
        input.setText(searchQuery);
        input.setSelection(input.getText().length());
        input.setHint("キーワードで作品を検索");
        input.setHintTextColor(FAINT);
        input.setTextColor(INK);
        input.setTextSize(14);
        input.setSingleLine(true);
        input.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        input.setBackground(rounded(BG2, 20));
        input.setPadding(dp(16), dp(10), dp(16), dp(10));
        bar.addView(input, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView button = tv("検索", 14, BLUE, true);
        button.setPadding(dp(16), dp(10), dp(4), dp(10));
        button.setMinHeight(dp(48));
        button.setGravity(Gravity.CENTER);
        Runnable run = () -> {
            searchQuery = input.getText().toString().trim();
            InputMethodManager imm = (InputMethodManager)
                    activity.getSystemService(
                            Context.INPUT_METHOD_SERVICE);
            if (imm != null) {
                imm.hideSoftInputFromWindow(
                        input.getWindowToken(), 0);
            }
            showList();
        };
        button.setOnClickListener(v -> run.run());
        input.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_SEARCH) {
                run.run();
                return true;
            }
            return false;
        });
        bar.addView(button);
        return bar;
    }

    private void renderWorks(LinearLayout content, List<Work> works) {
        content.removeAllViews();
        if (works.isEmpty()) {
            boolean accountTab = "閲覧履歴".equals(tab)
                    || "直近更新".equals(tab);
            boolean needLogin = accountTab
                    && (lastListLoginRequired || !hasSession());
            TextView empty = tv(
                    needLogin
                            ? "ログインするとアカウントの"
                                    + tab + "が表示されます。"
                            : "検索".equals(tab)
                                    && searchQuery.isEmpty()
                                    ? "キーワードを入力して検索してください。"
                                    : "作品がありません。",
                    14, GRAY, false);
            empty.setGravity(Gravity.CENTER);
            empty.setPadding(dp(24), dp(48), dp(24), dp(24));
            content.addView(empty);
            if (needLogin) {
                TextView login = tv("ログインする", 15, BLUE, true);
                login.setGravity(Gravity.CENTER);
                login.setPadding(dp(24), dp(12), dp(24), dp(24));
                login.setOnClickListener(v -> showLogin());
                content.addView(login);
            }
            return;
        }
        int rank = 1;
        for (Work work : works) {
            // ランキング only: AI-tagged works do not exist
            // here, ranks close up. This also covers a
            // persisted cache written before the exclusion
            // (or before its tags were known) via the tags
            // stored with the row and the verdict cache.
            if ("ランキング".equals(tab)
                    && isAiTaggedForRanking(work)) {
                continue;
            }
            View rowView = workRow(work,
                    "ランキング".equals(tab) ? rank++ : 0);
            animateIn(rowView, content.getChildCount() / 2);
            content.addView(rowView);
            content.addView(divider());
        }
    }

    // Official-app accent colours for the list colour bar /
    // catchphrase, picked deterministically per work.
    private static final int[] ACCENTS = {
        Color.rgb(66, 165, 245), Color.rgb(102, 187, 106),
        Color.rgb(240, 98, 146), Color.rgb(239, 83, 80),
        Color.rgb(255, 213, 79), Color.rgb(186, 104, 200),
        Color.rgb(77, 208, 225), Color.rgb(242, 244, 247),
    };

    private int accentColor(Work work) {
        return ACCENTS[Math.abs(work.id.hashCode())
                % ACCENTS.length];
    }

    private TextView singleLine(String text, float sizeSp,
                                int color, boolean bold) {
        TextView view = tv(text, sizeSp, color, bold);
        view.setSingleLine(true);
        view.setEllipsize(TextUtils.TruncateAt.END);
        return view;
    }

    /** One meta line, parts joined with ・, duplicates dropped. */
    private TextView metaLine(List<String[]> parts) {
        SpannableStringBuilder builder =
                new SpannableStringBuilder();
        List<String> seen = new ArrayList<>();
        for (String[] part : parts) {
            String text = part[0] == null ? "" : part[0].trim();
            if (text.isEmpty() || seen.contains(text)) continue;
            boolean duplicate = false;
            for (String kept : seen) {
                if (kept.contains(text) || text.contains(kept)) {
                    duplicate = true;
                    break;
                }
            }
            if (duplicate) continue;
            seen.add(text);
            if (builder.length() > 0) builder.append("・");
            int from = builder.length();
            builder.append(text);
            int color = Integer.parseInt(part[1]);
            if (color != GRAY) {
                builder.setSpan(
                        new ForegroundColorSpan(color), from,
                        builder.length(),
                        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
        }
        if (builder.length() == 0) return null;
        TextView view = tv("", LIST_META_SP, GRAY, false);
        view.setText(builder);
        view.setSingleLine(true);
        view.setEllipsize(TextUtils.TruncateAt.END);
        return view;
    }

    private String[] part(String text) {
        return new String[]{text, String.valueOf(GRAY)};
    }

    private String[] part(String text, int color) {
        return new String[]{text, String.valueOf(color)};
    }

    /**
     * Compact official-app style list row. List text sizes are
     * fixed here; the Aa reading settings apply to the episode
     * body only and never inflate rows.
     *
     * 閲覧履歴 / 直近更新: colour bar, title (1 line), author,
     * meta 1 line (activity・unread・status), 読む button.
     * ランキング / 検索: rank badge, catchphrase, title／author,
     * meta 1 line (★・genre・status・chars・updated).
     */
    private View workRow(Work work, int rank) {
        boolean accountTab = "閲覧履歴".equals(tab)
                || "直近更新".equals(tab);
        LinearLayout cell = row();
        cell.setGravity(Gravity.CENTER_VERTICAL);
        cell.setPadding(dp(12), dp(10), dp(12), dp(10));

        if (rank > 0) {
            TextView badge = tv(String.valueOf(rank), 14,
                    Color.rgb(20, 20, 22), true);
            badge.setGravity(Gravity.CENTER);
            badge.setBackground(rounded(
                    Color.rgb(242, 244, 247), 2));
            LinearLayout.LayoutParams badgeParams =
                    new LinearLayout.LayoutParams(dp(30), dp(30));
            badgeParams.rightMargin = dp(12);
            badgeParams.gravity = Gravity.TOP;
            cell.addView(badge, badgeParams);
        } else if (accountTab) {
            View bar = new View(activity);
            bar.setBackgroundColor(accentColor(work));
            LinearLayout.LayoutParams barParams =
                    new LinearLayout.LayoutParams(dp(4), dp(44));
            barParams.rightMargin = dp(12);
            cell.addView(bar, barParams);
        }

        LinearLayout main = col();
        if (!accountTab && !work.catchphrase.isEmpty()
                && !work.catchphrase.equals(work.title)) {
            TextView catchView = tv(work.catchphrase, LIST_CATCH_SP,
                    accentColor(work), true);
            catchView.setMaxLines(2);
            catchView.setEllipsize(TextUtils.TruncateAt.END);
            catchView.setLineSpacing(0, 1.2f);
            main.addView(catchView);
        }
        String titleText = work.title;
        if (!accountTab && !work.author.isEmpty()) {
            titleText = titleText + " ／" + work.author;
        }
        TextView title = singleLine(titleText, LIST_TITLE_SP, INK, true);
        if (main.getChildCount() > 0) {
            title.setPadding(0, dp(4), 0, 0);
        }
        main.addView(title);
        if (accountTab && !work.author.isEmpty()) {
            TextView author = singleLine(work.author, LIST_AUTHOR_SP,
                    GRAY, false);
            author.setPadding(0, dp(2), 0, 0);
            main.addView(author);
        }
        List<String[]> parts = new ArrayList<>();
        if (accountTab) {
            parts.add(part(work.activity));
            parts.add(part(work.unread, BLUE));
            parts.add(part(work.status));
            if (parts.stream().allMatch(
                    p -> p[0] == null || p[0].isEmpty())) {
                parts.add(part(work.meta));
            }
        } else {
            if (!work.stars.isEmpty()) {
                parts.add(part("★" + work.stars));
            }
            parts.add(part(work.genre));
            parts.add(part(work.status));
            parts.add(part(work.charCount));
            parts.add(part(work.updatedLabel));
            if (work.status.isEmpty()
                    && work.updatedLabel.isEmpty()) {
                parts.add(part(work.meta));
            }
        }
        TextView meta = metaLine(parts);
        if (meta != null) {
            meta.setPadding(0, dp(3), 0, 0);
            main.addView(meta);
        }
        cell.addView(main, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        if (accountTab) {
            // 新規で読む vs 続きから読む: a work still unread
            // in full is new even if a continue link exists
            // (it points at the first episode then). The
            // on-device position counts as a continue
            // position when the account page has none.
            String deviceEpisodeId = savedEpisodeId(work.id);
            boolean started = isStartedReading(
                    work.unread, work.status,
                    !work.continueEpisodeId.isEmpty()
                            || !deviceEpisodeId.isEmpty(),
                    "閲覧履歴".equals(tab));
            TextView read = tv(listReadLabel(started),
                    LIST_READ_SP, INK, false);
            read.setGravity(Gravity.CENTER);
            read.setSingleLine(true);
            read.setBackground(rounded(BG2, 4));
            read.setPadding(dp(10), dp(8), dp(10), dp(8));
        read.setMinHeight(dp(48));
            LinearLayout.LayoutParams readParams =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            readParams.leftMargin = dp(10);
            read.setOnClickListener(v -> {
                String target = continueTargetId(
                        deviceEpisodeId,
                        work.continueEpisodeId);
                if (started && !target.isEmpty()) {
                    openEpisode(work.id, target, false, true);
                } else {
                    openWork(work.id, work);
                }
            });
            cell.addView(read, readParams);
        }
        cell.setOnClickListener(v -> openWork(work.id, work));
        pressScale(cell);
        return cell;
    }

    private void cancelListWatchdog() {
        if (listWatchdog != null) {
            uiHandler.removeCallbacks(listWatchdog);
            listWatchdog = null;
        }
    }

    /**
     * Terminal list state for a failed / timed-out load: error
     * notice with 再試行 and ログイン導線, plus the on-device
     * history below it for the account tabs. 読み込み中… must
     * never be the last thing on screen.
     */
    private void renderListError(LinearLayout content,
                                 String requestedTab) {
        content.removeAllViews();
        boolean accountTab = "閲覧履歴".equals(requestedTab)
                || "直近更新".equals(requestedTab);
        TextView error = tv(
                "取得できませんでした。通信状態やログイン状態を"
                        + "確認してください。",
                14, GRAY, false);
        error.setGravity(Gravity.CENTER);
        error.setPadding(dp(24), dp(48), dp(24), dp(12));
        content.addView(error);
        TextView retry = tv("再試行する", 15, BLUE, true);
        retry.setGravity(Gravity.CENTER);
        retry.setPadding(dp(24), dp(12), dp(24), dp(12));
        retry.setOnClickListener(v -> showList());
        content.addView(retry);
        if (accountTab) {
            TextView login = tv("ログインする", 15, BLUE, true);
            login.setGravity(Gravity.CENTER);
            login.setPadding(dp(24), dp(12), dp(24), dp(24));
            login.setOnClickListener(v -> showLogin());
            content.addView(login);
            List<Work> local = localHistoryWorks();
            if (!local.isEmpty()) {
                TextView note = tv("端末内の履歴", 13, FAINT, true);
                note.setPadding(dp(16), dp(16), dp(16), dp(4));
                content.addView(note);
                for (Work work : local) {
                    content.addView(workRow(work, 0));
                    content.addView(divider());
                }
            }
        }
    }

    /** Last fetch time for a list key: in-memory first,
     *  then the persisted cache timestamp (process restart
     *  must not make a minutes-old cache look stale). */
    private long listFetchedAtMs(String forTab, String key,
                                 String genre) {
        Long at = listFetchedAt.get(key);
        if (at != null) return at;
        String persistedKey = isAccountTab(forTab)
                ? accountCacheKey(forTab)
                : "ランキング".equals(forTab)
                        ? rankingCacheKey(genre) : null;
        if (persistedKey == null) return 0;
        long persistedAt = prefs().getLong(
                persistedKey + ":at", 0);
        if (persistedAt > 0) {
            listFetchedAt.put(key, persistedAt);
        }
        return persistedAt;
    }

    private void loadList(LinearLayout content) {
        loadList(content, null, false);
    }

    /** onDone (pull-to-refresh spinner) runs on the UI thread
     *  whichever way the load ends. Without force, a fresh
     *  non-empty cache (直近更新 / 閲覧履歴 / ランキング /
     *  same 検索) is left exactly as rendered: no fetch,
     *  no 読み込み中…, nothing moving behind the list. */
    private void loadList(LinearLayout content, Runnable onDone,
                          boolean force) {
        final String requestedTab = tab;
        final String requestedKey = cacheKey(tab);
        final String requestedGenre = rankingGenre;
        cancelListWatchdog();
        if ("検索".equals(tab) && searchQuery.isEmpty()) {
            renderWorks(content, new ArrayList<>());
            if (onDone != null) onDone.run();
            return;
        }
        if (!force) {
            List<Work> cached = listCache.get(requestedKey);
            if (cached != null && !cached.isEmpty()
                    && !dirtyAccountTabs.contains(requestedTab)
                    && listCacheFresh(
                            System.currentTimeMillis(),
                            listFetchedAtMs(requestedTab,
                                    requestedKey,
                                    requestedGenre),
                            foregroundFreshMs(requestedTab))) {
                if (onDone != null) onDone.run();
                return;
            }
        }
        final int gen = ++generation;
        final boolean hadCache = listCache.containsKey(requestedKey);
        final boolean[] done = {false};
        executor.execute(() -> {
            // A newer screen superseded this load while it sat
            // in the single-thread queue: skip it instead of
            // fetching pages nobody is waiting for (the queued
            // stale loads were what starved 直近更新 / 閲覧履歴
            // behind a slow earlier tab).
            if (gen != generation) return;
            fetchDeadlineMs =
                    System.currentTimeMillis() + LIST_DEADLINE_MS;
            if (!hadCache) {
                // Watchdog: whatever happens on the network, the
                // loading screen ends in error/retry/login/local
                // fallback instead of spinning forever. Armed
                // here, when execution actually starts, not when
                // the load was queued: queue wait behind another
                // tab's fetch must not eat the watchdog budget
                // and error out a load that is still well within
                // its own deadline.
                uiHandler.post(() -> {
                    if (done[0] || gen != generation
                            || page != Page.LIST
                            || !requestedKey.equals(cacheKey(tab))) {
                        return;
                    }
                    cancelListWatchdog();
                    listWatchdog = () -> {
                        if (done[0] || gen != generation
                                || page != Page.LIST
                                || !requestedKey.equals(
                                        cacheKey(tab))) {
                            return;
                        }
                        generation++;
                        renderListError(content, requestedTab);
                        if (onDone != null) onDone.run();
                    };
                    uiHandler.postDelayed(listWatchdog,
                            LIST_WATCHDOG_MS);
                });
            }
            try {
                List<Work> works = fetchList(requestedTab, gen);
                listFetchedAt.put(requestedKey,
                        System.currentTimeMillis());
                if (!lastListLocalFallback
                        && !lastListLoginRequired) {
                    dirtyAccountTabs.remove(requestedTab);
                }
                activity.runOnUiThread(() -> {
                    done[0] = true;
                    if (onDone != null) onDone.run();
                    if (gen != generation || page != Page.LIST
                            || !requestedKey.equals(cacheKey(tab))) {
                        return;
                    }
                    cancelListWatchdog();
                    boolean accountTab = isAccountTab(requestedTab);
                    if (hadCache && works.isEmpty()
                            && (accountTab
                                    || "ランキング".equals(
                                            requestedTab))) {
                        // Login expired / fetch degraded: keep
                        // showing the cache instead of swapping
                        // in an empty list.
                        return;
                    }
                    if (accountTab && hadCache
                            && lastListLocalFallback) {
                        // On-device-only fallback must not
                        // replace the account cache on screen.
                        return;
                    }
                    List<Work> cachedWorks =
                            listCache.get(requestedKey);
                    if (cachedWorks != null) {
                        reconcileTitles(cachedWorks, works);
                    }
                    listCache.put(requestedKey, works);
                    if (accountTab && !works.isEmpty()
                            && !lastListLocalFallback) {
                        persistAccountCache(requestedTab, works);
                    }
                    if ("ランキング".equals(requestedTab)
                            && !works.isEmpty()) {
                        persistListCache(
                                rankingCacheKey(requestedGenre),
                                works);
                    }
                    int keepY = listScrollView == null ? 0
                            : listScrollView.getScrollY();
                    renderWorks(content, works);
                    restoreScroll(listScrollView, keepY > 0
                            ? keepY
                            : listScrollByKey.getOrDefault(
                                    requestedKey, 0));
                });
            } catch (Exception e) {
                // Back off behind a cache instead of refetching
                // (and visibly reloading) on every open; the
                // no-cache error screen keeps its 再試行 path.
                if (hadCache) {
                    listFetchedAt.put(requestedKey,
                            System.currentTimeMillis());
                }
                activity.runOnUiThread(() -> {
                    done[0] = true;
                    if (onDone != null) onDone.run();
                    if (gen != generation || page != Page.LIST
                            || !requestedKey.equals(cacheKey(tab))) {
                        return;
                    }
                    cancelListWatchdog();
                    if (hadCache) return;
                    renderListError(content, requestedTab);
                });
            }
        });
    }

    /** Account page needs a login (redirect or sign-up prompt). */
    private static final class LoginRequired extends Exception {
    }

    private List<Work> fetchList(String requestedTab, int gen)
            throws Exception {
        lastListLoginRequired = false;
        lastListLocalFallback = false;
        if ("ランキング".equals(requestedTab)) {
            return fetchRanking(rankingGenre);
        }
        if ("検索".equals(requestedTab)) {
            if (searchQuery.isEmpty()) return new ArrayList<>();
            return parseWorks(fetchHtml(searchUrl(searchQuery)));
        }
        if ("閲覧履歴".equals(requestedTab)) {
            try {
                return fetchHistory();
            } catch (LoginRequired e) {
                lastListLoginRequired = true;
                return new ArrayList<>();
            } catch (Exception e) {
                // Fallback only: on-device history.
                List<Work> local = localHistoryWorks();
                if (!local.isEmpty()) {
                    lastListLocalFallback = true;
                    return local;
                }
                throw e;
            }
        }
        // 直近更新: account-derived merge of フォロー作品 antenna
        // and 閲覧履歴, newest update first. The two account
        // pages are independent, so fetch them in parallel:
        // serially they (plus the enrichment below) were why
        // this tab took seconds on every open.
        Map<String, Work> merged = new LinkedHashMap<>();
        boolean loginRequired = false;
        boolean fetchedAny = false;
        List<Work> following = null;
        List<Work> history = null;
        Exception[] followingError = new Exception[1];
        Exception[] historyError = new Exception[1];
        List<Work>[] followingBox = new List[1];
        List<Work>[] historyBox = new List[1];
        ExecutorService pair = Executors.newFixedThreadPool(2);
        pair.execute(() -> {
            try {
                followingBox[0] = fetchFollowing();
            } catch (Exception e) {
                followingError[0] = e;
            }
        });
        if (preFetchedHistory != null) {
            historyBox[0] = preFetchedHistory;
            preFetchedHistory = null;
        } else {
            pair.execute(() -> {
                try {
                    historyBox[0] = fetchHistory();
                } catch (Exception e) {
                    historyError[0] = e;
                }
            });
        }
        pair.shutdown();
        try {
            long remaining = fetchDeadlineMs
                    - System.currentTimeMillis();
            if (remaining > 0) {
                pair.awaitTermination(remaining,
                        TimeUnit.MILLISECONDS);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        pair.shutdownNow();
        following = followingBox[0];
        history = historyBox[0];
        if (following != null) {
            for (Work work : following) {
                merged.put(work.id, work);
            }
            fetchedAny = true;
        } else if (followingError[0] instanceof LoginRequired) {
            loginRequired = true;
        }
        if (history != null) {
            for (Work work : history) {
                Work existing = merged.get(work.id);
                if (existing == null) {
                    merged.put(work.id, work);
                } else {
                    mergeWork(existing, work);
                }
            }
            fetchedAny = true;
        } else if (historyError[0] instanceof LoginRequired) {
            loginRequired = true;
        }
        if (!fetchedAny) {
            if (loginRequired) {
                lastListLoginRequired = true;
                return new ArrayList<>();
            }
            List<Work> local = localHistoryWorks();
            if (!local.isEmpty()) {
                lastListLocalFallback = true;
                return local;
            }
            throw new IllegalStateException("no recent works");
        }
        // Seed update times from the persisted cache so a
        // work whose antenna card carried no usable time is
        // not re-enriched on every single fetch.
        List<Work> persisted = loadPersistedAccountCache("直近更新");
        if (persisted != null) {
            Map<String, Work> known = new LinkedHashMap<>();
            for (Work work : persisted) known.put(work.id, work);
            for (Work work : merged.values()) {
                Work old = known.get(work.id);
                if (old != null && work.updatedAt == 0) {
                    work.updatedAt = old.updatedAt;
                }
            }
        }
        // Fill update times still missing (no date label, no
        // relative 更新 activity, not in the cache): bounded
        // parallel prefix reads, never serial full work
        // pages, so enrichment cannot hold the list hostage.
        List<Work> needTime = new ArrayList<>();
        for (Work work : merged.values()) {
            if (work.updatedAt == 0
                    && needTime.size() < ENRICH_MAX_WORKS) {
                needTime.add(work);
            }
        }
        if (!needTime.isEmpty() && gen == generation) {
            long enrichDeadline = Math.min(fetchDeadlineMs,
                    System.currentTimeMillis()
                            + ENRICH_BUDGET_MS);
            ExecutorService pool = Executors.newFixedThreadPool(
                    Math.min(ENRICH_FETCH_THREADS,
                            needTime.size()));
            for (Work work : needTime) {
                pool.execute(() -> {
                    try {
                        Work parsed = parseWork(
                                fetchHtmlPrefix(
                                        workUrl(work.id),
                                        AI_TAG_PAGE_PREFIX_CHARS),
                                work.id);
                        synchronized (work) {
                            mergeWork(work, parsed);
                        }
                    } catch (Exception ignored) {
                    }
                });
            }
            pool.shutdown();
            try {
                long remaining = enrichDeadline
                        - System.currentTimeMillis();
                if (remaining > 0) {
                    pool.awaitTermination(remaining,
                            TimeUnit.MILLISECONDS);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            pool.shutdownNow();
        }
        List<Work> works = new ArrayList<>(merged.values());
        works.sort((a, b) -> Long.compare(b.updatedAt, a.updatedAt));
        return works;
    }

    /**
     * ランキング fetch with AI-tag exclusion. Search /
     * 直近更新 / 閲覧履歴 never pass through here, so they
     * keep showing AI-tagged works.
     */
    private List<Work> fetchRanking(String genreCode)
            throws Exception {
        List<Work> works = parseWorks(
                fetchHtml(rankingUrl(genreCode)));
        return excludeAiTaggedRanking(works);
    }

    /**
     * Drop AI-tagged works from a ranking list. Works whose
     * card carried a tag list are judged from it; the rest
     * consult the verdict cache, and only cache misses get
     * one bounded parallel work-page check (prefix read,
     * shared deadline). A work whose check fails or runs
     * out of budget stays for this cycle and is judged on
     * a later refresh once its verdict is cached.
     */
    private List<Work> excludeAiTaggedRanking(List<Work> works) {
        long now = System.currentTimeMillis();
        Map<String, long[]> verdicts = loadAiTagVerdicts();
        boolean verdictsChanged = false;
        List<Work> unknown = new ArrayList<>();
        for (Work work : works) {
            if (work.tagsKnown) {
                // Rewriting the whole verdict map (JSON +
                // encryption) on every daily ranking fetch
                // just to refresh timestamps was waste: only
                // persist a changed verdict, a new work, or
                // an entry old enough to need its TTL renewed.
                long value = hasAiTag(work.tags) ? 1 : 0;
                long[] existing = verdicts.get(work.id);
                if (existing == null || existing.length < 2
                        || existing[0] != value
                        || now - existing[1]
                                > AI_TAG_VERDICT_TTL_MS / 2) {
                    verdicts.put(work.id,
                            new long[]{value, now});
                    verdictsChanged = true;
                }
            } else if (aiTagVerdict(verdicts, work.id, now)
                    == null) {
                unknown.add(work);
            }
        }
        if (!unknown.isEmpty()
                && !NewsStore.backgroundCancelled) {
            // The ranking page itself already landed; give
            // the tag checks their own bounded budget inside
            // the load instead of the list deadline's tail.
            fetchDeadlineMs = Math.max(fetchDeadlineMs,
                    System.currentTimeMillis()
                            + AI_TAG_BUDGET_MS);
            ExecutorService pool = Executors.newFixedThreadPool(
                    Math.min(AI_TAG_FETCH_THREADS,
                            unknown.size()));
            for (Work work : unknown) {
                pool.execute(() -> {
                    try {
                        String html = fetchHtmlPrefix(
                                workUrl(work.id),
                                AI_TAG_PAGE_PREFIX_CHARS);
                        List<String> tags =
                                extractWorkPageTags(html);
                        synchronized (work) {
                            work.tags.clear();
                            work.tags.addAll(tags);
                            work.tagsKnown = true;
                        }
                    } catch (Exception ignored) {
                        // No verdict this cycle: the work
                        // stays, the next refresh retries.
                    }
                });
            }
            pool.shutdown();
            try {
                long remaining = fetchDeadlineMs
                        - System.currentTimeMillis();
                if (remaining > 0) {
                    pool.awaitTermination(remaining,
                            TimeUnit.MILLISECONDS);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            pool.shutdownNow();
            long checkedAt = System.currentTimeMillis();
            for (Work work : unknown) {
                synchronized (work) {
                    if (work.tagsKnown) {
                        verdicts.put(work.id, new long[]{
                                hasAiTag(work.tags) ? 1 : 0,
                                checkedAt});
                        verdictsChanged = true;
                    }
                }
            }
        }
        if (verdictsChanged) {
            saveAiTagVerdicts(verdicts, now);
        }
        List<Work> kept = new ArrayList<>();
        for (Work work : works) {
            if (!isAiTagged(work, verdicts, now)) {
                kept.add(work);
            }
        }
        return kept;
    }

    /** Ranking render-time check (covers persisted caches). */
    private boolean isAiTaggedForRanking(Work work) {
        if (hasAiTag(work.tags)) return true;
        if (work.tagsKnown) return false;
        Boolean verdict = aiTagVerdict(loadAiTagVerdicts(),
                work.id, System.currentTimeMillis());
        return verdict != null && verdict;
    }

    static boolean isAiTagged(Work work,
                              Map<String, long[]> verdicts,
                              long now) {
        if (hasAiTag(work.tags)) return true;
        if (work.tagsKnown) return false;
        Boolean verdict = aiTagVerdict(verdicts, work.id, now);
        return verdict != null && verdict;
    }

    /** Cached verdict within its TTL, or null when unknown. */
    static Boolean aiTagVerdict(Map<String, long[]> verdicts,
                                String workId, long now) {
        long[] entry = verdicts.get(workId);
        if (entry == null || entry.length < 2
                || now - entry[1] > AI_TAG_VERDICT_TTL_MS
                || entry[1] > now) {
            return null;
        }
        return entry[0] != 0;
    }

    private Map<String, long[]> loadAiTagVerdicts() {
        if (aiVerdictsCache != null) return aiVerdictsCache;
        Map<String, long[]> verdicts = new LinkedHashMap<>();
        try {
            String json = KeystoreCrypto.loadSecret(
                    prefs(), AI_TAG_VERDICTS_KEY, CRYPTO);
            JSONObject stored = new JSONObject(
                    json.isEmpty() ? "{}" : json);
            java.util.Iterator<String> keys = stored.keys();
            while (keys.hasNext()) {
                String id = keys.next();
                JSONArray entry = stored.optJSONArray(id);
                if (entry != null && entry.length() >= 2) {
                    verdicts.put(id, new long[]{
                            entry.optLong(0), entry.optLong(1)});
                }
            }
        } catch (Exception ignored) {
        }
        aiVerdictsCache = verdicts;
        return verdicts;
    }

    private void saveAiTagVerdicts(
            Map<String, long[]> verdicts, long now) {
        try {
            // Prune stale entries and cap the map so rotated
            // ranking works cannot grow it without bound.
            List<Map.Entry<String, long[]>> entries =
                    new ArrayList<>(verdicts.entrySet());
            entries.removeIf(entry ->
                    now - entry.getValue()[1]
                            > 7L * 24 * 60 * 60 * 1000);
            entries.sort((a, b) -> Long.compare(
                    b.getValue()[1], a.getValue()[1]));
            JSONObject stored = new JSONObject();
            for (Map.Entry<String, long[]> entry : entries) {
                if (stored.length() >= 600) break;
                stored.put(entry.getKey(), new JSONArray()
                        .put(entry.getValue()[0])
                        .put(entry.getValue()[1]));
            }
            aiVerdictsCache = verdicts;
            KeystoreCrypto.saveSecret(prefs(),
                    AI_TAG_VERDICTS_KEY, stored.toString(),
                    CRYPTO);
        } catch (Exception ignored) {
        }
    }

    private static void mergeWork(Work into, Work from) {
        // Authoritative title (work page / account list) found
        // in the catchphrase slot means the two were swapped.
        if (!from.title.isEmpty()
                && from.title.equals(into.catchphrase)
                && !from.title.equals(into.title)) {
            into.catchphrase = into.title;
            into.title = from.title;
        }
        if (into.title.isEmpty()) into.title = from.title;
        if (into.author.isEmpty()) into.author = from.author;
        if (into.authorId.isEmpty()) into.authorId = from.authorId;
        if (into.genre.isEmpty()) into.genre = from.genre;
        if (into.stars.isEmpty()) into.stars = from.stars;
        if (into.meta.isEmpty()) into.meta = from.meta;
        if (into.intro.isEmpty()) into.intro = from.intro;
        if (into.catchphrase.isEmpty()) {
            into.catchphrase = from.catchphrase;
        }
        if (into.activity.isEmpty()) into.activity = from.activity;
        if (into.unread.isEmpty()) into.unread = from.unread;
        if (into.status.isEmpty()) into.status = from.status;
        if (into.charCount.isEmpty()) {
            into.charCount = from.charCount;
        }
        if (into.updatedLabel.isEmpty()) {
            into.updatedLabel = from.updatedLabel;
        }
        if (into.startedDate.isEmpty()) {
            into.startedDate = from.startedDate;
        }
        if (into.updatedDate.isEmpty()) {
            into.updatedDate = from.updatedDate;
        }
        if (into.continueEpisodeId.isEmpty()) {
            into.continueEpisodeId = from.continueEpisodeId;
            into.continueEpisodeTitle = from.continueEpisodeTitle;
        }
        if (from.tagsKnown) {
            into.tagsKnown = true;
            for (String tag : from.tags) {
                if (!into.tags.contains(tag)) {
                    into.tags.add(tag);
                }
            }
        }
        into.totalEpisodes = Math.max(into.totalEpisodes,
                from.totalEpisodes);
        if (from.episodes.size() > into.episodes.size()) {
            into.episodes.clear();
            into.episodes.addAll(from.episodes);
        }
        into.updatedAt = Math.max(into.updatedAt, from.updatedAt);
    }

    /** On-device history as Work rows (fallback display only). */
    private List<Work> localHistoryWorks() {
        List<Work> works = new ArrayList<>();
        JSONArray entries = continueEntries();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.optJSONObject(i);
            if (entry == null) continue;
            Work work = new Work();
            work.id = entry.optString("workId");
            work.title = entry.optString("workTitle");
            work.continueEpisodeId = entry.optString("episodeId");
            work.continueEpisodeTitle =
                    entry.optString("episodeTitle");
            work.meta = "端末内の履歴";
            work.updatedAt = entry.optLong("updatedAt");
            if (!work.id.isEmpty()) works.add(work);
        }
        return works;
    }

    /** Account 閲覧履歴 (login cookie), in viewed order. */
    private List<Work> fetchHistory() throws Exception {
        FetchResult result = fetch(HISTORY_URL);
        List<Work> works = parseAntennaWorks(result.html);
        if (works.isEmpty() && isLoginPrompt(result.html)) {
            throw new LoginRequired();
        }
        return works;
    }

    private static boolean isLoginPrompt(String html) {
        return html.contains("ユーザー登録して閲覧履歴を全件チェック")
                || html.contains("新規ユーザー登録（無料）")
                        && html.contains("/login");
    }

    private List<Work> fetchFollowing() throws Exception {
        // Account antenna: followed works with unread counts and
        // 続きから読む positions, newest activity first.
        try {
            FetchResult result = fetch(ANTENNA_URL);
            List<Work> works = parseAntennaWorks(result.html);
            if (!works.isEmpty()) return works;
            if (isLoginPrompt(result.html)) {
                throw new LoginRequired();
            }
        } catch (LoginRequired e) {
            throw e;
        } catch (Exception ignored) {
            // Fall through to the public following page.
        }
        // Fallback: resolve the logged-in user via /my, then read
        // their public following-works page with the cookie.
        FetchResult my = fetch(BASE + "/my");
        String userId = "";
        Matcher matcher = Pattern.compile("/users/([^/?#]+)")
                .matcher(my.finalUrl);
        if (matcher.find()) userId = matcher.group(1);
        if (userId.isEmpty()) {
            throw new LoginRequired();
        }
        return parseWorks(fetchHtml(
                BASE + "/users/" + userId + "/following_works"));
    }

    // ---------- persisted list cache (直近更新 / 閲覧履歴 /
    // ランキング) ----------

    static boolean isAccountTab(String tabName) {
        return "直近更新".equals(tabName)
                || "閲覧履歴".equals(tabName);
    }

    private static String accountCacheKey(String tabName) {
        return "accountCache:" + tabName;
    }

    /** Persisted ランキング cache, one entry per genre. */
    static String rankingCacheKey(String genreCode) {
        return "rankingCache:"
                + (genreCode == null ? "" : genreCode);
    }

    /** Serialise the list-row fields of a work (no episodes). */
    static JSONObject workToJson(Work work) {
        JSONObject o = new JSONObject();
        try {
            o.put("id", work.id);
            o.put("title", work.title);
            o.put("author", work.author);
            o.put("authorId", work.authorId);
            o.put("genre", work.genre);
            o.put("stars", work.stars);
            o.put("meta", work.meta);
            o.put("catchphrase", work.catchphrase);
            o.put("activity", work.activity);
            o.put("unread", work.unread);
            o.put("status", work.status);
            o.put("charCount", work.charCount);
            o.put("updatedLabel", work.updatedLabel);
            o.put("startedDate", work.startedDate);
            o.put("updatedDate", work.updatedDate);
            o.put("following", work.following);
            o.put("updatedAt", work.updatedAt);
            o.put("continueEpisodeId", work.continueEpisodeId);
            o.put("continueEpisodeTitle", work.continueEpisodeTitle);
            o.put("tags", new JSONArray(work.tags));
            o.put("tagsKnown", work.tagsKnown);
            o.put("totalEpisodes", work.totalEpisodes);
        } catch (Exception ignored) {
        }
        return o;
    }

    static Work workFromJson(JSONObject o) {
        Work work = new Work();
        work.id = o.optString("id");
        work.title = o.optString("title");
        work.author = o.optString("author");
        work.authorId = o.optString("authorId");
        work.genre = o.optString("genre");
        work.stars = o.optString("stars");
        work.meta = o.optString("meta");
        work.catchphrase = o.optString("catchphrase");
        work.activity = o.optString("activity");
        work.unread = o.optString("unread");
        work.status = o.optString("status");
        work.charCount = o.optString("charCount");
        work.updatedLabel = o.optString("updatedLabel");
        work.startedDate = o.optString("startedDate");
        work.updatedDate = o.optString("updatedDate");
        work.following = o.optBoolean("following");
        work.updatedAt = o.optLong("updatedAt");
        work.continueEpisodeId = o.optString("continueEpisodeId");
        work.continueEpisodeTitle =
                o.optString("continueEpisodeTitle");
        JSONArray tags = o.optJSONArray("tags");
        if (tags != null) {
            for (int i = 0; i < tags.length(); i++) {
                String tag = tags.optString(i).trim();
                if (!tag.isEmpty() && !work.tags.contains(tag)) {
                    work.tags.add(tag);
                }
            }
        }
        work.totalEpisodes = o.optInt("totalEpisodes");
        work.tagsKnown = o.optBoolean("tagsKnown")
                || !work.tags.isEmpty();
        return work;
    }

    private void persistAccountCache(String tabName,
                                     List<Work> works) {
        persistListCache(accountCacheKey(tabName), works);
    }

    /** Persist a list so the next open (or process restart)
     *  renders it first and refreshes behind it. */
    private void persistListCache(String key, List<Work> works) {
        if (works == null || works.isEmpty()) return;
        try {
            JSONArray array = new JSONArray();
            for (Work work : works) {
                if (array.length() >= 100) break;
                if (work.id == null || work.id.isEmpty()) continue;
                array.put(workToJson(work));
            }
            if (array.length() == 0) return;
            // Encrypted at rest; only stamp freshness when
            // the cache actually persisted (an encryption
            // failure must not mark a stale cache fresh, and
            // never falls back to plaintext).
            if (!KeystoreCrypto.saveSecret(prefs(), key,
                    array.toString(), CRYPTO)) {
                return;
            }
            prefs().edit()
                    .putLong(key + ":at",
                            System.currentTimeMillis())
                    .remove(key + ":errorAt")
                    .apply();
        } catch (Exception ignored) {
        }
    }

    private List<Work> loadPersistedAccountCache(String tabName) {
        return loadPersistedListCache(accountCacheKey(tabName));
    }

    private List<Work> loadPersistedListCache(String key) {
        try {
            String json = KeystoreCrypto.loadSecret(
                    prefs(), key, CRYPTO);
            if (json.isEmpty()) return null;
            JSONArray array = new JSONArray(json);
            List<Work> works = new ArrayList<>();
            for (int i = 0; i < array.length(); i++) {
                JSONObject o = array.optJSONObject(i);
                if (o == null) continue;
                Work work = workFromJson(o);
                if (!work.id.isEmpty()) works.add(work);
            }
            return works.isEmpty() ? null : works;
        } catch (Exception e) {
            return null;
        }
    }

    private void clearPersistedAccountCache() {
        SharedPreferences.Editor editor = prefs().edit();
        for (String tabName : new String[]{"直近更新", "閲覧履歴"}) {
            editor.remove(accountCacheKey(tabName));
            editor.remove(accountCacheKey(tabName) + "Enc");
            editor.remove(accountCacheKey(tabName) + ":at");
            editor.remove(accountCacheKey(tabName) + ":errorAt");
        }
        editor.apply();
    }

    /**
     * Due for the periodic refresh, on the same terms as the
     * news categories: cache at least the selected sync
     * cycle's minimum age old (2.5h at the 3h default), with
     * a 1h backoff after a failure. Never fetched counts as
     * due; 同期リズム off (min age Long.MAX_VALUE) never does.
     */
    static boolean accountCacheDue(long now, long fetchedAt,
                                   long errorAt, long minAgeMs) {
        if (now - fetchedAt < minAgeMs) {
            return false;
        }
        return !(errorAt > fetchedAt
                && now - errorAt
                        < NewsStore.BACKGROUND_FAILURE_BACKOFF_MS);
    }

    static boolean accountCacheDue(long now, long fetchedAt,
                                   long errorAt) {
        return accountCacheDue(now, fetchedAt, errorAt,
                NewsStore.BACKGROUND_MIN_AGE_MS);
    }

    /**
     * Periodic refresh of 直近更新 / 閲覧履歴 / ランキング,
     * called from the same 30-min Wi-Fi job that rotates the
     * news categories (see RefreshJobService), but due only
     * once a day (see dailyMinAgeMs). The account
     * lists need the login cookie; ランキング (the selected
     * genre only, so one fetch per cycle) does not. Without
     * a session, or on any failure, the persisted cache is
     * kept untouched. Returns 1 when anything refreshed, 0
     * when attempted and everything failed, -1 when not due.
     */
    static int refreshStaleAccountCache(Context context) {
        // Daily cadence for all three lists (週間ランキング
        // moves slowly; 直近更新 / 閲覧履歴 aligned by user
        // request), even when the app-wide sync rhythm is
        // shorter. Sync off still disables this entirely.
        long minAgeMs = dailyMinAgeMs(
                NewsStore.backgroundMinAgeMs(context));
        KakuyomuViewer viewer =
                new KakuyomuViewer(context.getApplicationContext());
        long now = System.currentTimeMillis();
        boolean accountDue = false;
        if (viewer.hasSession()) {
            for (String tabName
                    : new String[]{"直近更新", "閲覧履歴"}) {
                long fetchedAt = viewer.prefs().getLong(
                        accountCacheKey(tabName) + ":at", 0);
                long errorAt = viewer.prefs().getLong(
                        accountCacheKey(tabName) + ":errorAt", 0);
                if (accountCacheDue(now, fetchedAt, errorAt,
                        minAgeMs)) {
                    accountDue = true;
                }
            }
        }
        String genre = viewer.prefs()
                .getString("rankingGenre", "");
        String rankingKey = rankingCacheKey(genre);
        boolean rankingDue = accountCacheDue(now,
                viewer.prefs().getLong(rankingKey + ":at", 0),
                viewer.prefs().getLong(
                        rankingKey + ":errorAt", 0), minAgeMs);
        if (!accountDue && !rankingDue) {
            viewer.executor.shutdownNow();
            return -1;
        }
        boolean refreshed = false;
        boolean attempted = false;
        try {
            if (accountDue) {
                attempted = true;
                try {
                    // Both lists in one run: 直近更新 already
                    // merges the history, and the pair shares
                    // the cookie.
                    viewer.fetchDeadlineMs =
                            System.currentTimeMillis()
                                    + LIST_DEADLINE_MS;
                    List<Work> history = viewer.fetchHistory();
                    viewer.preFetchedHistory = history;
                    if (!NewsStore.backgroundCancelled) {
                        viewer.fetchDeadlineMs =
                                System.currentTimeMillis()
                                        + LIST_DEADLINE_MS;
                        List<Work> recent = viewer.fetchList(
                                "直近更新", viewer.generation);
                        if (viewer.lastListLoginRequired
                                || viewer.lastListLocalFallback) {
                            throw new LoginRequired();
                        }
                        viewer.persistAccountCache(
                                "閲覧履歴", history);
                        viewer.persistAccountCache(
                                "直近更新", recent);
                        refreshed = true;
                    }
                } catch (Exception e) {
                    // Keep the cache; back off like a failing
                    // news category instead of retrying every
                    // 30 min.
                    SharedPreferences.Editor editor =
                            viewer.prefs().edit();
                    for (String tabName : new String[]{
                            "直近更新", "閲覧履歴"}) {
                        editor.putLong(
                                accountCacheKey(tabName)
                                        + ":errorAt",
                                System.currentTimeMillis());
                    }
                    editor.apply();
                }
            }
            if (rankingDue
                    && !NewsStore.backgroundCancelled) {
                attempted = true;
                try {
                    viewer.fetchDeadlineMs =
                            System.currentTimeMillis()
                                    + LIST_DEADLINE_MS;
                    List<Work> ranked =
                            viewer.fetchRanking(genre);
                    if (ranked.isEmpty()) {
                        throw new IllegalStateException(
                                "empty ranking");
                    }
                    viewer.persistListCache(rankingKey, ranked);
                    refreshed = true;
                } catch (Exception e) {
                    viewer.prefs().edit()
                            .putLong(rankingKey + ":errorAt",
                                    System.currentTimeMillis())
                            .apply();
                }
            }
        } finally {
            viewer.executor.shutdownNow();
        }
        return refreshed ? 1 : attempted ? 0 : -1;
    }

    // ---------- work screen ----------

    private void openWork(String workId) {
        openWork(workId, null);
    }

    /**
     * Open a work page. The list row that led here may
     * already know the account 続き位置 / unread count
     * (閲覧履歴・直近更新); carry it over so 続きから読む
     * still shows when the work page itself does not
     * expose a recognisable continue link.
     */
    private void openWork(String workId, Work hint) {
        openWork(workId, hint, false);
    }

    private void openWork(String workId, Work hint,
            boolean force) {
        // Coming from the list is a fresh navigation (top
        // of the page); pull-to-refresh / Web return /
        // restored state keep the captured position.
        boolean fromList = page == Page.LIST;
        captureScroll();
        if (fromList) {
            workScrollY = 0;
            // A restore flag left over from an abandoned
            // pull-to-refresh must not resurrect a stale
            // position on this fresh navigation.
            restoreWorkScrollOnce = false;
        }
        Work cached = workCache.get(workId);
        final boolean hadCache = cached != null;
        if (hadCache) {
            // Cache-first: render at once, refetch behind
            // it below. The hint (account 続き位置 / unread
            // from the list row) fills gaps in the cached
            // copy too, so 続きから読む / 目次 greying are
            // already right on the instant display.
            if (hint != null && workId.equals(hint.id)
                    && hint != cached) {
                mergeWork(cached, hint);
            }
            // fresh=false: no history record yet; the
            // refetch completion below records it once.
            // showWork bumps generation, so the fetch gen
            // is only taken after this call.
            showWork(cached, false);
        } else {
            page = Page.WORK;
            LinearLayout root = col();
            root.setBackgroundColor(BG);
            root.addView(backBar(workUrl(workId)));
            TextView loading = tv("読み込み中…", 14, GRAY, false);
            loading.setGravity(Gravity.CENTER);
            loading.setPadding(dp(24), dp(48), dp(24), dp(24));
            root.addView(loading);
            ((MainActivity) activity)
                    .setContentViewWithInsets(root);
        }
        if (hadCache && !force && pageCacheFresh(
                System.currentTimeMillis(),
                workFetchedAt.getOrDefault(workId, 0L))) {
            // Fresh cache: record the view once (the
            // cached display above used fresh=false) and
            // skip the refetch + full re-render.
            recordWorkHistory(cached);
            return;
        }
        final int gen = ++generation;
        executor.execute(() -> {
            if (gen != generation) return;
            fetchDeadlineMs =
                    System.currentTimeMillis() + LIST_DEADLINE_MS;
            try {
                Work work = parseWork(
                        fetchHtml(workUrl(workId)), workId);
                if (hint != null && workId.equals(hint.id)) {
                    mergeWork(work, hint);
                }
                fillFullToc(work);
                if (work.title.isEmpty() || work.episodes.isEmpty()) {
                    throw new IllegalStateException("parse failed");
                }
                activity.runOnUiThread(() -> {
                    if (gen != generation) return;
                    if (cached != null && cached != hint) {
                        // Fallback for fields neither the
                        // fresh page nor the hint carries
                        // (e.g. the 続き位置 an earlier fetch
                        // exposed), so swapping the fresh
                        // page in never loses the しおり the
                        // cached display showed. On the UI
                        // thread: cached is the object on
                        // screen until this swap.
                        mergeWork(work, cached);
                    }
                    if (hadCache) {
                        // Keep wherever the user scrolled to
                        // on the cached page while fetching.
                        captureScroll();
                        restoreWorkScrollOnce = true;
                    }
                    workFetchedAt.put(workId,
                            System.currentTimeMillis());
                    showWork(work, true);
                });
            } catch (Exception e) {
                activity.runOnUiThread(() -> {
                    if (gen != generation) return;
                    if (hadCache) {
                        // The cached page stays on screen;
                        // no Web fallback over readable
                        // content.
                        toast("作品ページを更新できませんでした");
                    } else {
                        toast("作品ページを表示できませんでした");
                        showWeb(workUrl(workId));
                    }
                });
            }
        });
    }

    private String workUrl(String workId) {
        return BASE + "/works/" + workId;
    }

    private String episodeUrl(String workId, String episodeId) {
        return workUrl(workId) + "/episodes/" + episodeId;
    }

    private LinearLayout backBar(String webUrl) {
        return backBar(webUrl, "");
    }

    private LinearLayout backBar(String webUrl, String title) {
        LinearLayout bar = row();
        bar.setPadding(dp(8), dp(6), dp(8), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("戻る");
        back.setOnClickListener(v -> onBackPressed());
        bar.addView(back, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        if (title != null && !title.isEmpty()) {
            // 話タイトル pinned at the top of every
            // screenful: the in-body title scrolls away,
            // this one stays in the fixed bar.
            TextView barTitle = tv(title, 14, INK, true);
            barTitle.setGravity(Gravity.CENTER);
            barTitle.setSingleLine(true);
            barTitle.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            barTitle.setContentDescription("話タイトル: " + title);
            bar.addView(barTitle, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        } else {
            View spacer = new View(activity);
            bar.addView(spacer, new LinearLayout.LayoutParams(
                    0, dp(1), 1f));
        }
        bar.addView(textSettingsButton(),
                new LinearLayout.LayoutParams(
                        dp(44),
                        ViewGroup.LayoutParams.MATCH_PARENT));
        TextView share = tv("↗", 20, INK, false);
        share.setGravity(Gravity.CENTER);
        share.setContentDescription("共有");
        share.setOnClickListener(v -> shareUrl(webUrl));
        bar.addView(share, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        TextView menu = tv("⋮", 20, INK, false);
        menu.setGravity(Gravity.CENTER);
        menu.setContentDescription("Webで開く");
        menu.setOnClickListener(v -> showWeb(webUrl));
        bar.addView(menu, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        return bar;
    }

    private void shareUrl(String url) {
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TEXT, url);
        activity.startActivity(
                Intent.createChooser(intent, "共有"));
    }

    private void showWork(Work work, boolean fresh) {
        generation++;
        page = Page.WORK;
        bodyView = null;
        currentWork = work;
        // Every displayed work page is the cache entry for
        // the next open (fresh fetch, cached redisplay and
        // back-navigation alike; cacheWork drops
        // placeholders).
        cacheWork(work);
        // Capture the on-device position before
        // recordWorkHistory rewrites the history entry.
        String deviceEpisodeId = savedEpisodeId(work.id);
        if (fresh) recordWorkHistory(work);
        // Continue position: furthest of the account 続き位置
        // and the on-device history. That episode is the
        // しおり (last read): it and everything before it
        // are grey in the 目次, with a blue ● on the しおり
        // row. When no episode id matches the 目次 (position
        // known only from the list row's 未読 count, or the
        // device history still holds a seeded first
        // episode), derive the しおり from the unread count
        // so the greying still shows.
        int deviceIdx = continueIndex(work.episodes,
                deviceEpisodeId);
        int continueIdx = deviceIdx >= 0 ? deviceIdx
                : Math.max(
                        continueIndex(work.episodes,
                                work.continueEpisodeId),
                        unreadBookmarkIndex(work.unread,
                                work.status.isEmpty()
                                        ? work.meta : work.status,
                                work.episodes.size()));
        boolean started = workStarted(continueIdx,
                work.continueEpisodeId, deviceEpisodeId,
                work.unread,
                work.status.isEmpty() ? work.meta : work.status);
        destroyWebView();
        destroyReflectionWebView();
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        root.addView(backBar(workUrl(work.id)), fixedRow(52));
        root.addView(divider());

        LinearLayout content = col();
        content.setPadding(dp(16), dp(16), dp(16), dp(24));
        TextView title = tv(work.title, WORK_TITLE_SP, INK, true);
        title.setLineSpacing(0, 1.25f);
        content.addView(title);
        animateIn(title, 0);
        if (!work.author.isEmpty()) {
            TextView author = tv("作者 " + work.author + " ›",
                    WORK_AUTHOR_SP, GRAY, false);
            author.setPadding(0, dp(10), 0, 0);
            author.setMinHeight(dp(48));
            author.setGravity(Gravity.CENTER_VERTICAL);
            if (!work.authorId.isEmpty()) {
                author.setOnClickListener(v -> showWeb(
                        BASE + "/users/" + work.authorId));
            }
            content.addView(author);
        }
        content.addView(spacedDivider());
        LinearLayout stats = row();
        if (!work.stars.isEmpty()) {
            TextView stars = tv("★" + work.stars, WORK_STARS_SP, BLUE, true);
            stats.addView(stars);
        }
        LinearLayout statMeta = col();
        statMeta.setPadding(dp(16), 0, 0, 0);
        if (!work.genre.isEmpty()) {
            statMeta.addView(tv(work.genre, WORK_META_SP, GRAY, false));
        }
        if (!work.meta.isEmpty()) {
            statMeta.addView(tv(work.meta, WORK_META_SP, GRAY, false));
        }
        stats.addView(statMeta);
        content.addView(stats);
        content.addView(spacedDivider());

        if (!work.intro.isEmpty()) {
            TextView intro = tv(work.intro, WORK_INTRO_SP, INK, false);
            intro.setLineSpacing(0, 1.4f);
            intro.setMaxLines(6);
            intro.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            content.addView(intro);
            TextView expand = tv("すべて表示", 13, BLUE, true);
            expand.setGravity(Gravity.END);
            expand.setPadding(0, dp(8), 0, 0);
            expand.setMinHeight(dp(48));
            expand.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
            expand.setOnClickListener(v -> {
                intro.setMaxLines(Integer.MAX_VALUE);
                expand.setVisibility(View.GONE);
            });
            content.addView(expand);
        }

        LinearLayout tabs = row();
        tabs.setPadding(0, dp(20), 0, 0);
        LinearLayout tocCell = col();
        tocCell.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView toc = tv("目次", TOC_TAB_SP, INK, true);
        toc.setGravity(Gravity.CENTER);
        toc.setPadding(0, dp(10), 0, dp(8));
        tocCell.addView(toc);
        View tocLine = new View(activity);
        tocLine.setBackgroundColor(INK);
        tocCell.addView(tocLine, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(2)));
        tabs.addView(tocCell, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        LinearLayout reviewCell = col();
        reviewCell.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView review = tv("レビュー", TOC_TAB_SP, GRAY, false);
        review.setGravity(Gravity.CENTER);
        review.setPadding(0, dp(10), 0, dp(8));
        reviewCell.addView(review);
        View reviewLine = new View(activity);
        reviewLine.setBackgroundColor(Color.TRANSPARENT);
        reviewCell.addView(reviewLine, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(2)));
        reviewCell.setOnClickListener(
                v -> showWeb(workUrl(work.id)));
        tabs.addView(reviewCell, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        content.addView(tabs);
        content.addView(divider());

        TextView count = tv(tocMetaLabel(displayEpisodeCount(work),
                        work.startedDate, work.updatedDate),
                WORK_META_SP, GRAY, false);
        count.setGravity(Gravity.END);
        count.setPadding(0, dp(12), 0, dp(4));
        content.addView(count);
        animateIn(count, 2);
        tocLine.setScaleX(0f);
        tocLine.animate().scaleX(1f).setDuration(320)
                .setStartDelay(120).start();
        int lastReadIdx = lastReadIndex(continueIdx);
        View[] bookmarkCell = new View[1];
        for (int i = 0; i < work.episodes.size(); i++) {
            Episode episode = work.episodes.get(i);
            // Read episodes (up to and including the しおり)
            // are grey like visited links; episodes after it
            // stay in the normal colour. The しおり episode
            // itself gets a blue ● right of its title so how
            // far reading got is visible at a glance.
            boolean readEpisode = lastReadIdx >= 0
                    && i <= lastReadIdx;
            LinearLayout cell = col();
            cell.setPadding(0, dp(12), 0, dp(12));
            // Title only, left-aligned. Per-episode dates
            // stay internal (they feed the 連載開始 / 更新
            // summary beside the episode count above).
            LinearLayout titleRow = row();
            titleRow.setGravity(Gravity.CENTER_VERTICAL);
            TextView episodeTitle = tv(episode.title, EPISODE_TITLE_SP,
                    readEpisode ? FAINT : INK, false);
            episodeTitle.setGravity(
                    Gravity.START | Gravity.CENTER_VERTICAL);
            titleRow.addView(episodeTitle,
                    new LinearLayout.LayoutParams(
                            0,
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            1f));
            if (i == lastReadIdx) {
                View dot = new View(activity);
                dot.setBackground(rounded(BLUE, 5));
                dot.setContentDescription("ここまで読了");
                LinearLayout.LayoutParams dotParams =
                        new LinearLayout.LayoutParams(
                                dp(10), dp(10));
                dotParams.leftMargin = dp(10);
                titleRow.addView(dot, dotParams);
            }
            cell.addView(titleRow);
            if (i == lastReadIdx) bookmarkCell[0] = cell;
            cell.setOnClickListener(
                    v -> openEpisode(work.id, episode.id));
            pressScale(cell);
            animateIn(cell, i);
            content.addView(cell);
            content.addView(divider());
        }

        SwipeScrollView scroll = scrollOf(content);
        // Pull-to-refresh refetches the work page, keeping
        // the scroll position across the reload.
        scroll.pullRefresh = () -> {
            captureScroll();
            restoreWorkScrollOnce = true;
            openWork(work.id, work, true);
        };
        workScrollView = scroll;
        root.addView(pullWrap(scroll),
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        0, 1f));
        if (!fresh || restoreWorkScrollOnce) {
            restoreScroll(scroll, workScrollY);
        }
        restoreWorkScrollOnce = false;
        // Mid-reading work: place the 目次 at the bookmark
        // row instead of the top, unless the user already
        // scrolled somewhere themselves.
        if (workScrollY == 0 && bookmarkCell[0] != null
                && lastReadIdx > 0) {
            View cell = bookmarkCell[0];
            scroll.post(() -> scroll.scrollTo(0,
                    Math.max(0, cell.getTop() - dp(160))));
        }

        LinearLayout actions = row();
        actions.setGravity(Gravity.CENTER_VERTICAL);
        actions.setPadding(dp(16), dp(12), dp(16), dp(16));
        if (showFirstReadButton(started,
                !work.episodes.isEmpty())) {
            // Started work: 続きから読む is the star, so
            // 最初から読む sits beside it small, faint and
            // background-less to stay out of the way.
            TextView first = tv("最初から読む", 13, FAINT,
                    false);
            first.setGravity(Gravity.CENTER);
            first.setPadding(dp(4), dp(12), dp(12), dp(12));
            first.setOnClickListener(v -> openEpisode(
                    work.id, work.episodes.get(0).id));
            actions.addView(first);
        }
        TextView read = tv(workReadLabel(started),
                15, Color.WHITE, true);
        read.setGravity(Gravity.CENTER);
        read.setBackground(rounded(BLUE_DARK, 28));
        read.setPadding(0, dp(16), 0, dp(16));
        read.setOnClickListener(v -> {
            // Started: the furthest continue position (the
            // same one the 目次 greying is based on), or the
            // account position when it is not in the list.
            // New: the first episode.
            String episodeId = "";
            if (started) {
                episodeId = continueTargetId(deviceEpisodeId,
                        continueIdx >= 0
                                ? work.episodes
                                        .get(continueIdx).id
                                : work.continueEpisodeId);
            }
            if (episodeId.isEmpty()
                    && !work.episodes.isEmpty()) {
                episodeId = work.episodes.get(0).id;
            }
            if (!episodeId.isEmpty()) {
                openEpisode(work.id, episodeId, false, true);
            }
        });
        pressScale(read);
        animatePop(read, 1);
        actions.addView(read, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(actions);
        ((MainActivity) activity).setContentViewWithInsets(root);
    }

    private View spacedDivider() {
        LinearLayout wrap = col();
        wrap.setPadding(0, dp(14), 0, dp(14));
        wrap.addView(divider());
        return wrap;
    }

    // ---------- episode screen ----------

    private void openEpisode(String workId, String episodeId) {
        openEpisode(workId, episodeId, false);
    }

    private void openEpisode(String workId, String episodeId,
            boolean force) {
        openEpisode(workId, episodeId, force, false);
    }

    private void openEpisode(String workId, String episodeId,
            boolean force, boolean restoreSaved) {
        captureScroll();
        if (currentEpisode == null
                || !workId.equals(currentEpisode.workId)
                || !episodeId.equals(currentEpisode.episodeId)) {
            episodeScrollY = restoreSaved
                    ? savedScrollY(workId, episodeId) : 0;
        }
        EpisodePage cached = episodeCache.get(
                episodeCacheKey(workId, episodeId));
        final boolean hadCache = cached != null;
        // Work metadata for 続きから読む: the work page we
        // came from if it matches, else the cached work
        // (so saveContinue records the right title on the
        // instant display), else fetched behind the
        // episode below exactly as before.
        final Work knownWork = currentWork != null
                && workId.equals(currentWork.id)
                ? currentWork : workCache.get(workId);
        final boolean workIsCurrent = knownWork != null
                && knownWork == currentWork;
        // currentWork must be this episode's work (or
        // unknown), never the previous work: back
        // navigation and saveContinue read it as such.
        currentWork = knownWork;
        if (hadCache) {
            // Cache-first: render at once (this display is
            // the one that records the view: saveContinue +
            // account reflection), refetch behind it and
            // swap without recording a second time.
            showEpisode(cached, true);
        } else {
            page = Page.EPISODE;
            LinearLayout root = col();
            root.setBackgroundColor(BG);
            root.addView(backBar(episodeUrl(workId, episodeId)));
            TextView loading = tv("読み込み中…", 14, GRAY, false);
            loading.setGravity(Gravity.CENTER);
            loading.setPadding(dp(24), dp(48), dp(24), dp(24));
            root.addView(loading);
            ((MainActivity) activity)
                    .setContentViewWithInsets(root);
        }
        if (hadCache && !force && pageCacheFresh(
                System.currentTimeMillis(),
                episodeFetchedAt.getOrDefault(
                        episodeCacheKey(workId, episodeId),
                        0L))) {
            // Fresh cache already recorded the view in
            // showEpisode above; skip refetch + re-render.
            return;
        }
        final int gen = ++generation;
        executor.execute(() -> {
            if (gen != generation) return;
            fetchDeadlineMs =
                    System.currentTimeMillis() + LIST_DEADLINE_MS;
            try {
                EpisodePage episode = parseEpisode(
                        fetchHtml(episodeUrl(workId, episodeId)),
                        workId, episodeId);
                if (episode.body.isEmpty()) {
                    throw new IllegalStateException("parse failed");
                }
                Work work = knownWork;
                if (!workIsCurrent) {
                    try {
                        work = parseWork(
                                fetchHtml(workUrl(workId)), workId);
                        fillFullToc(work);
                    } catch (Exception ignored) {
                        if (work == null) {
                            work = new Work();
                            work.id = workId;
                        }
                    }
                }
                final Work resolvedWork = work;
                activity.runOnUiThread(() -> {
                    if (gen != generation) return;
                    currentWork = resolvedWork;
                    cacheWork(resolvedWork);
                    episodeFetchedAt.put(episodeCacheKey(
                            workId, episodeId),
                            System.currentTimeMillis());
                    if (hadCache) {
                        // Keep wherever the user scrolled to
                        // in the cached body while fetching,
                        // and do not record the view twice.
                        captureScroll();
                        showEpisode(episode, false);
                    } else {
                        showEpisode(episode, true);
                    }
                });
            } catch (Exception e) {
                activity.runOnUiThread(() -> {
                    if (gen != generation) return;
                    if (hadCache) {
                        // The cached body stays on screen;
                        // no Web fallback over readable
                        // content.
                        toast("エピソードを更新できませんでした");
                    } else {
                        toast("エピソードを表示できませんでした");
                        showWeb(episodeUrl(workId, episodeId));
                    }
                });
            }
        });
    }

    private void showEpisode(EpisodePage episode) {
        showEpisode(episode, true);
    }

    /**
     * @param reflect record this view (saveContinue +
     *     account reflection). False only for the fresh
     *     page swapping in over the cached display of the
     *     same episode, which already recorded it: the
     *     in-flight reflection WebView must also survive
     *     the swap, or the account-side record is lost.
     */
    private void showEpisode(EpisodePage episode,
                             boolean reflect) {
        page = Page.EPISODE;
        currentEpisode = episode;
        // 目次 row title wins so the opened episode title
        // always matches the row that was displayed.
        String tocTitle = tocTitleFor(currentWork,
                episode.episodeId);
        if (!tocTitle.isEmpty()) episode.title = tocTitle;
        if (!episode.body.isEmpty()) {
            episodeCache.put(episodeCacheKey(
                    episode.workId, episode.episodeId), episode);
        }
        destroyWebView();
        if (reflect) {
            destroyReflectionWebView();
            saveContinue(episode);
            // The account cache stays on screen when
            // returning to 閲覧履歴 / 直近更新; mark both
            // dirty so the next open quietly re-fetches
            // behind the cache (inside the daily freshness
            // window it would otherwise skip) this view
            // shows up from the account side without a
            // 読み込み中… gap.
            dirtyAccountTabs.add("直近更新");
            dirtyAccountTabs.add("閲覧履歴");
        }
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        root.addView(backBar(
                episodeUrl(episode.workId, episode.episodeId),
                episode.title),
                fixedRow(52));

        LinearLayout content = col();
        content.setPadding(dp(20), dp(8), dp(20), dp(24));
        if (!episode.prevId.isEmpty()) {
            TextView prev = tv("前のエピソード", 13, FAINT, false);
            prev.setGravity(Gravity.CENTER);
            prev.setPadding(0, dp(4), 0, dp(16));
            prev.setMinHeight(dp(48));
            prev.setOnClickListener(v -> openEpisode(
                    episode.workId, episode.prevId));
            content.addView(prev);
        }
        TextView title = tv(episode.title, 20, INK, true);
        title.setGravity(Gravity.CENTER);
        title.setLineSpacing(0, 1.35f);
        title.setPadding(0, dp(12), 0, dp(28));
        content.addView(title);
        animateIn(title, 0);
        TextView body = tv(
                episode.body, textSizeSp(), INK, false);
        body.setLineSpacing(0, lineSpacing());
        // Not textIsSelectable: a selectable TextView claims
        // the touch (selection handling) and blocks the parent
        // ScrollView from taking over 上下スワイプ.
        bodyView = body;
        content.addView(body);
        animateIn(body, 1);

        LinearLayout actions = row();
        actions.setPadding(0, dp(40), 0, dp(8));
        actions.addView(actionCell("♡", "応援", v -> support(episode)));
        actions.addView(actionCell("✎", "コメント",
                v -> showWeb(episodeUrl(
                        episode.workId, episode.episodeId))));
        actions.addView(actionCell("◇", "ギフト",
                v -> showWeb(episodeUrl(
                        episode.workId, episode.episodeId))));
        actions.addView(actionCell("↗", "共有",
                v -> shareUrl(episodeUrl(
                        episode.workId, episode.episodeId))));
        for (int i = 0; i < actions.getChildCount(); i++) {
            animatePop(actions.getChildAt(i), i);
            pressScale(actions.getChildAt(i));
        }
        content.addView(actions);
        content.addView(divider());
        LinearLayout counts = row();
        counts.setPadding(0, dp(14), 0, dp(14));
        if (!episode.supportCount.isEmpty()) {
            counts.addView(tv(episode.supportCount + " 件の応援",
                    14, GRAY, false));
        }
        if (!episode.commentCount.isEmpty()) {
            TextView comments = tv(
                    episode.commentCount + " 件のコメント",
                    14, GRAY, false);
            comments.setPadding(dp(24), 0, 0, 0);
            counts.addView(comments);
        }
        content.addView(counts);
        if (!episode.nextId.isEmpty()) {
            LinearLayout next = col();
            next.setBackgroundColor(BG2);
            next.setGravity(Gravity.CENTER_HORIZONTAL);
            next.setPadding(dp(16), dp(20), dp(16), dp(20));
            LinearLayout.LayoutParams nextParams =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            nextParams.topMargin = dp(28);
            nextParams.leftMargin = -dp(20);
            nextParams.rightMargin = -dp(20);
            TextView nextLabel = tv("次のエピソード", 14, GRAY, false);
            nextLabel.setGravity(Gravity.CENTER);
            next.addView(nextLabel);
            TextView nextTitle = tv(episode.nextTitle, 16, GRAY, false);
            nextTitle.setGravity(Gravity.CENTER);
            nextTitle.setPadding(0, dp(6), 0, dp(10));
            next.addView(nextTitle);
            TextView arrow = tv("↓", 20, GRAY, false);
            arrow.setGravity(Gravity.CENTER);
            next.addView(arrow);
            arrow.animate().translationY(dp(6))
                    .setDuration(420).setStartDelay(500)
                    .withEndAction(() -> arrow.animate()
                            .translationY(0).setDuration(420)
                            .start())
                    .start();
            pressScale(next);
            next.setOnClickListener(v -> openEpisode(
                    episode.workId, episode.nextId));
            content.addView(next, nextParams);
        }

        SwipeScrollView scroll = scrollOf(content);
        // Pull-to-refresh refetches the episode; openEpisode
        // captures the scroll position and showEpisode
        // restores it for the same episode.
        scroll.pullRefresh = () -> openEpisode(
                episode.workId, episode.episodeId, true);
        // Overscroll navigation: pull down at the top for
        // the previous episode (instead of refresh when
        // there is one), scroll-down drag at the bottom
        // (次のエピソード panel) for the next episode.
        // Prev/next from the episode page links, else
        // from the full 目次 order (link labels vary).
        String prevId = episode.prevId;
        String nextId = episode.nextId;
        if ((prevId.isEmpty() || nextId.isEmpty())
                && currentWork != null
                && episode.workId.equals(currentWork.id)) {
            for (int i = 0;
                    i < currentWork.episodes.size(); i++) {
                if (currentWork.episodes.get(i).id
                        .equals(episode.episodeId)) {
                    if (prevId.isEmpty() && i > 0) {
                        prevId = currentWork.episodes
                                .get(i - 1).id;
                    }
                    if (nextId.isEmpty()
                            && i + 1 < currentWork.episodes
                                    .size()) {
                        nextId = currentWork.episodes
                                .get(i + 1).id;
                    }
                    break;
                }
            }
        }
        final String prevTarget = prevId;
        final String nextTarget = nextId;
        scroll.pullPrevOnly = true;
        scroll.pullPrevEpisode = prevTarget.isEmpty()
                ? null
                : () -> openEpisode(
                        episode.workId, prevTarget);
        scroll.overscrollNext = nextTarget.isEmpty()
                ? null
                : () -> openEpisode(
                        episode.workId, nextTarget);
        episodeScrollView = scroll;
        scroll.setOnScrollChangeListener(
                (v, x, y, ox, oy) -> {
                    episodeScrollY = y;
                    long now = System.currentTimeMillis();
                    if (now - lastScrollSaveAt > 1000) {
                        lastScrollSaveAt = now;
                        persistEpisodeScroll();
                    }
                });
        root.addView(pullWrap(scroll),
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        0, 1f));
        restoreScroll(scroll, episodeScrollY);
        if (reflect) reflectViewToAccount(root, episode);
        ((MainActivity) activity).setContentViewWithInsets(root);
    }

    /**
     * Reflect this episode view into the Kakuyomu account
     * (閲覧履歴 / 続きから読む position). The episode HTML was
     * already fetched with the session cookie; loading the same
     * page once in a 1px WebView (image/CSS/font/media
     * subresources blocked) also runs the
     * site's own recording scripts, exactly like viewing it in
     * a browser, so the account history moves even if the
     * record is made client-side. Destroyed shortly after load
     * or when leaving the episode.
     */
    private void reflectViewToAccount(LinearLayout root,
                                      EpisodePage episode) {
        if (!hasSession()) return;
        String key = episode.workId + "/" + episode.episodeId;
        if (key.equals(lastReflectedEpisodeKey)) return;
        lastReflectedEpisodeKey = key;
        destroyReflectionWebView();
        WebView view = new WebView(activity);
        reflectionWebView = view;
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadsImagesAutomatically(false);
        // Stronger than loadsImagesAutomatically (which
        // still lets CSS backgrounds through): no network
        // image loads at all in the invisible view.
        settings.setBlockNetworkImage(true);
        settings.setUserAgentString(UA);
        hardenWebSettings(settings);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance()
                .setAcceptThirdPartyCookies(view, false);
        view.setAlpha(0f);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(
                    WebView v, WebResourceRequest request) {
                return !isKakuyomuUrl(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView v, WebResourceRequest request) {
                // The 1px view exists only to run the
                // site's recording scripts: HTML, JS and
                // the recording XHR/beacon pass, while
                // images / CSS / fonts / media (the bulk
                // of an episode page's bytes) never leave
                // the device. Empty 200, not an error, so
                // page JS sees a loaded-but-empty resource.
                if (blockReflectionSubresource(
                        request.getUrl().toString(),
                        request.isForMainFrame(),
                        request.getRequestHeaders())) {
                    return new WebResourceResponse(
                            "text/plain", "utf-8",
                            new java.io.ByteArrayInputStream(
                                    new byte[0]));
                }
                return null;
            }

            @Override
            public void onPageStarted(WebView v, String url,
                    android.graphics.Bitmap favicon) {
                if (!"about:blank".equalsIgnoreCase(url)
                        && !isKakuyomuUrl(Uri.parse(url))) {
                    v.stopLoading();
                    v.loadUrl("about:blank");
                }
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                CookieManager.getInstance().flush();
                v.postDelayed(() -> {
                    if (reflectionWebView == v) {
                        destroyReflectionWebView();
                    }
                }, 3000);
            }

            @Override
            public boolean onRenderProcessGone(WebView v,
                    RenderProcessGoneDetail detail) {
                // Without this the dead 1px view stayed in the
                // hierarchy and the default handling killed the
                // whole app process. Reflection is best-effort:
                // drop it, the episode screen is unaffected.
                if (v == reflectionWebView) {
                    destroyReflectionWebView();
                }
                return true;
            }
        });
        root.addView(view, new LinearLayout.LayoutParams(1, 1));
        // Hard lifetime cap: a load that never finishes must
        // not leave an invisible JS view running forever.
        view.postDelayed(() -> {
            if (reflectionWebView == view) {
                destroyReflectionWebView();
            }
        }, 15000);
        view.loadUrl(episodeUrl(
                episode.workId, episode.episodeId));
    }

    /**
     * Whether the reflection WebView should refuse a
     * subresource: images, stylesheets, fonts and media
     * contribute nothing to recording the view, so they
     * are blocked by extension or Accept type. The main
     * frame, scripts, JSON and XHR/fetch/beacon traffic
     * (Accept: * / * or application/json) always pass --
     * the recording itself rides on those.
     */
    static boolean blockReflectionSubresource(String url,
            boolean mainFrame,
            java.util.Map<String, String> headers) {
        if (mainFrame || url == null) return false;
        String path = url.toLowerCase(java.util.Locale.ROOT);
        int query = path.indexOf('?');
        if (query >= 0) path = path.substring(0, query);
        int hash = path.indexOf('#');
        if (hash >= 0) path = path.substring(0, hash);
        for (String ext : new String[]{
                ".png", ".jpg", ".jpeg", ".gif", ".webp",
                ".avif", ".svg", ".ico", ".bmp", ".css",
                ".woff", ".woff2", ".ttf", ".otf", ".eot",
                ".mp4", ".webm", ".mp3", ".wav", ".ogg",
                ".m4a", ".m4v"}) {
            if (path.endsWith(ext)) return true;
        }
        if (headers != null) {
            for (java.util.Map.Entry<String, String> header
                    : headers.entrySet()) {
                if (!"accept".equalsIgnoreCase(
                        header.getKey())
                        || header.getValue() == null) {
                    continue;
                }
                String accept = header.getValue()
                        .toLowerCase(java.util.Locale.ROOT);
                return accept.startsWith("image/")
                        || accept.startsWith("font/")
                        || accept.startsWith("video/")
                        || accept.startsWith("audio/")
                        || accept.startsWith("text/css");
            }
        }
        return false;
    }

    private void destroyReflectionWebView() {
        if (reflectionWebView != null) {
            WebView view = reflectionWebView;
            reflectionWebView = null;
            view.stopLoading();
            if (view.getParent() instanceof ViewGroup) {
                ((ViewGroup) view.getParent()).removeView(view);
            }
            view.destroy();
        }
    }

    private View actionCell(String glyph, String label,
                            View.OnClickListener listener) {
        LinearLayout cell = col();
        cell.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView icon = tv(glyph, 26, INK, false);
        icon.setGravity(Gravity.CENTER);
        cell.addView(icon);
        TextView text = tv(label, 13, INK, false);
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, dp(6), 0, 0);
        cell.addView(text);
        cell.setOnClickListener(listener);
        cell.setLayoutParams(new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        return cell;
    }

    private void support(EpisodePage episode) {
        if (supportInFlight) return;
        if (!hasSession()) {
            showLogin();
            return;
        }
        supportInFlight = true;
        final int gen = generation;
        try {
            executor.execute(() -> {
                fetchDeadlineMs =
                        System.currentTimeMillis()
                                + LIST_DEADLINE_MS;
                boolean ok = postAction(episodeUrl(
                        episode.workId, episode.episodeId),
                        "support");
                activity.runOnUiThread(() -> {
                    // Always release the guard, even when the
                    // user already left the episode, or 応援
                    // stays dead for the rest of the process.
                    supportInFlight = false;
                    if (gen != generation
                            || page != Page.EPISODE) {
                        return;
                    }
                    if (ok) {
                        toast("応援しました");
                    } else {
                        toast("Webページで応援してください");
                        showWeb(episodeUrl(
                                episode.workId,
                                episode.episodeId));
                    }
                });
            });
        } catch (RuntimeException e) {
            // Executor already shut down (destroy): do not
            // leave the guard latched.
            supportInFlight = false;
        }
    }

    // ---------- login / web fallback ----------

    /** Web fallback back: return to the opening page. */
    private void returnFromWeb() {
        if (loginFromSettings) {
            loginFromSettings = false;
            ((MainActivity) activity)
                    .showSettingsFromKakuyomu();
            return;
        }
        switch (webReturnPage) {
            case WORK:
                if (currentWork != null
                        && !currentWork.episodes.isEmpty()) {
                    showWork(currentWork, false);
                    return;
                }
                if (currentWork != null
                        && !currentWork.id.isEmpty()) {
                    openWork(currentWork.id, currentWork);
                    return;
                }
                break;
            case EPISODE:
                if (currentEpisode != null
                        && !currentEpisode.body.isEmpty()) {
                    showEpisode(currentEpisode);
                    return;
                }
                if (currentEpisode != null
                        && !currentEpisode.episodeId.isEmpty()) {
                    openEpisode(currentEpisode.workId,
                            currentEpisode.episodeId);
                    return;
                }
                break;
            default:
                break;
        }
        showList();
    }

    /** Logged-in state for the settings screen (the cookie
     *  itself is never shown anywhere). */
    boolean hasSession() {
        try {
            String cookie =
                    CookieManager.getInstance().getCookie(BASE);
            return cookie != null && cookie.contains("=");
        } catch (Exception e) {
            // Cookie store not initialised (background process
            // before any WebView): treat as no session so the
            // periodic refresh skips instead of crashing.
            return false;
        }
    }

    /** After login: back to the opening page, or the
     *  直近更新 list when login started from the list. */
    private void finishLogin() {
        // A (possibly different) account just logged in: the
        // previous account's cached lists must not render.
        lastReflectedEpisodeKey = "";
        listCache.remove("直近更新");
        listCache.remove("閲覧履歴");
        clearWorkEpisodeCaches();
        clearPersistedAccountCache();
        if (loginFromSettings) {
            loginFromSettings = false;
            ((MainActivity) activity)
                    .showSettingsFromKakuyomu();
            return;
        }
        if (webReturnPage == Page.LIST) {
            tab = "直近更新";
            showList();
        } else {
            returnFromWeb();
        }
    }

    private void showLogin() {
        loginFromSettings = false;
        showWeb(LOGIN_URL, true);
    }

    /** Login from the settings screen; finishing or backing
     *  out returns to settings. */
    void showLoginFromSettings() {
        loginFromSettings = true;
        webReturnPage = Page.LIST;
        showWeb(LOGIN_URL, true);
    }

    /**
     * Log out from the settings screen: expire only the
     * kakuyomu.jp cookies (other tabs' WebView cookies --
     * XXX / manga -- must survive, so removeAllCookies is
     * not an option) and drop the account list caches.
     */
    void logout() {
        try {
            CookieManager cookies = CookieManager.getInstance();
            String header = cookies.getCookie(BASE);
            if (header != null) {
                for (String pair : header.split(";")) {
                    String name = pair.trim()
                            .split("=", 2)[0].trim();
                    if (name.isEmpty()) continue;
                    String expired = name
                            + "=; Expires=Thu, 01 Jan 1970"
                            + " 00:00:00 GMT; Path=/";
                    cookies.setCookie(BASE, expired);
                    cookies.setCookie(BASE, expired
                            + "; Domain=.kakuyomu.jp");
                }
            }
            cookies.flush();
        } catch (Exception ignored) {
        }
        listCache.remove("直近更新");
        listCache.remove("閲覧履歴");
        clearWorkEpisodeCaches();
        clearPersistedAccountCache();
        toast("ログアウトしました");
    }

    private void showWeb(String url) {
        showWeb(url, false);
    }

    private void showWeb(String url, boolean login) {
        captureScroll();
        if (page != Page.WEB) webReturnPage = page;
        webUrl = url;
        webLogin = login;
        generation++;
        page = Page.WEB;
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        LinearLayout bar = row();
        bar.setPadding(dp(8), dp(6), dp(12), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setGravity(Gravity.CENTER);
        back.setOnClickListener(v -> onBackPressed());
        bar.addView(back, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        TextView title = tv(login ? "カクヨム ログイン" : "カクヨム",
                16, INK, true);
        bar.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (login) {
            TextView done = tv("完了", 15, BLUE, true);
            done.setPadding(dp(12), dp(10), dp(12), dp(10));
            done.setOnClickListener(v -> finishLogin());
            bar.addView(done);
        }
        root.addView(bar, fixedRow(52));
        destroyWebView();
        webView = new WebView(activity);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        // Login pages may need captcha images; ordinary fallback
        // pages stay image-light.
        settings.setLoadsImagesAutomatically(login);
        settings.setUserAgentString(UA);
        hardenWebSettings(settings);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance()
                .setAcceptThirdPartyCookies(webView, login);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(
                    WebView view, WebResourceRequest request) {
                return !isKakuyomuUrl(request.getUrl());
            }

            @Override
            public void onPageStarted(WebView view, String url,
                    android.graphics.Bitmap favicon) {
                // POST navigations bypass
                // shouldOverrideUrlLoading; a foreign page
                // under the カクヨム title would be
                // indistinguishable phishing.
                if (!"about:blank".equalsIgnoreCase(url)
                        && !isKakuyomuUrl(Uri.parse(url))) {
                    view.stopLoading();
                    view.loadUrl("about:blank");
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
                if (login && url != null
                        && url.startsWith(BASE)
                        && !url.contains("/login")) {
                    toast("ログインしました");
                    finishLogin();
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view,
                    RenderProcessGoneDetail detail) {
                // Returning true keeps the app alive; the dead
                // view must leave the hierarchy. Re-open the
                // same page once (login included); a crash loop
                // falls back to the page that opened the Web
                // view instead of spinning on a blank screen.
                if (view != webView) return true;
                String retryUrl = webUrl;
                boolean retryLogin = webLogin;
                destroyWebView();
                if (page != Page.WEB
                        || activity.isFinishing()
                        || activity.isDestroyed()) {
                    return true;
                }
                long now = System.currentTimeMillis();
                if (!retryUrl.isEmpty()
                        && now - webRendererGoneAt > 10000) {
                    webRendererGoneAt = now;
                    showWeb(retryUrl, retryLogin);
                } else {
                    toast("ページを表示できませんでした");
                    returnFromWeb();
                }
                return true;
            }
        });
        webView.loadUrl(url);
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        ((MainActivity) activity).setContentViewWithInsets(root);
    }

    private void destroyWebView() {
        if (webView != null) {
            WebView view = webView;
            webView = null;
            view.stopLoading();
            if (view.getParent() instanceof ViewGroup) {
                ((ViewGroup) view.getParent()).removeView(view);
            }
            view.destroy();
        }
    }

    // ---------- continue reading ----------

    private SharedPreferences prefs() {
        return context.getSharedPreferences(
                "kakuyomu", Context.MODE_PRIVATE);
    }

    private JSONArray continueEntries() {
        if (continueCache != null) return continueCache;
        try {
            String json = KeystoreCrypto.loadSecret(
                    prefs(), "continue", CRYPTO);
            continueCache = new JSONArray(
                    json.isEmpty() ? "[]" : json);
        } catch (Exception e) {
            continueCache = new JSONArray();
        }
        return continueCache;
    }

    private String savedEpisodeId(String workId) {
        JSONArray entries = continueEntries();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.optJSONObject(i);
            if (entry != null
                    && workId.equals(entry.optString("workId"))) {
                return entry.optString("episodeId");
            }
        }
        return "";
    }

    /** 閲覧履歴: opening a work page records it (keeping any
     * saved episode position for 続きから読む). */
    private void recordWorkHistory(Work work) {
        JSONArray old = continueEntries();
        JSONArray next = new JSONArray();
        try {
            JSONObject entry = new JSONObject();
            entry.put("workId", work.id);
            entry.put("workTitle", work.title);
            String episodeId = savedEpisodeId(work.id);
            String episodeTitle = "";
            for (int i = 0; i < old.length(); i++) {
                JSONObject candidate = old.optJSONObject(i);
                if (candidate != null && work.id.equals(
                        candidate.optString("workId"))) {
                    episodeTitle =
                            candidate.optString("episodeTitle");
                }
            }
            // No episode seed: merely opening the work page
            // must not fabricate a しおり on the first
            // episode (it would grey it and show 続きから読む
            // for a never-read work). The position stays
            // empty until an episode is actually opened.
            entry.put("episodeId", episodeId);
            entry.put("episodeTitle", episodeTitle);
            entry.put("updatedAt", System.currentTimeMillis());
            next.put(entry);
            for (int i = 0; i < old.length()
                    && next.length() < 50; i++) {
                JSONObject candidate = old.optJSONObject(i);
                if (candidate != null && !work.id.equals(
                        candidate.optString("workId"))) {
                    next.put(candidate);
                }
            }
        } catch (Exception ignored) {
        }
        continueCache = next;
        KeystoreCrypto.saveSecret(prefs(), "continue",
                next.toString(), CRYPTO);
    }

    private void saveContinue(EpisodePage episode) {
        JSONArray old = continueEntries();
        JSONArray next = new JSONArray();
        try {
            JSONObject entry = new JSONObject();
            entry.put("workId", episode.workId);
            // Only the episode's own work may supply the
            // title (a cached episode can render before
            // its work metadata resolves); when it is not
            // known yet, keep the title the existing entry
            // already has instead of blanking it.
            String workTitle = currentWork != null
                    && episode.workId.equals(currentWork.id)
                    ? currentWork.title : "";
            if (workTitle.isEmpty()) {
                for (int i = 0; i < old.length(); i++) {
                    JSONObject candidate = old.optJSONObject(i);
                    if (candidate != null && episode.workId
                            .equals(candidate
                                    .optString("workId"))) {
                        workTitle = candidate
                                .optString("workTitle");
                    }
                }
            }
            entry.put("workTitle", workTitle);
            entry.put("episodeId", episode.episodeId);
            entry.put("episodeTitle", episode.title);
            entry.put("scrollY", savedScrollY(
                    episode.workId, episode.episodeId));
            entry.put("updatedAt", System.currentTimeMillis());
            next.put(entry);
            for (int i = 0; i < old.length()
                    && next.length() < 50; i++) {
                JSONObject candidate = old.optJSONObject(i);
                if (candidate != null && !episode.workId.equals(
                        candidate.optString("workId"))) {
                    next.put(candidate);
                }
            }
        } catch (Exception ignored) {
        }
        continueCache = next;
        KeystoreCrypto.saveSecret(prefs(), "continue",
                next.toString(), CRYPTO);
    }

    // ---------- network ----------

    private static final class FetchResult {
        String html = "";
        String finalUrl = "";
    }

    private static void hardenWebSettings(WebSettings s) {
        s.setSaveFormData(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(
                WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSafeBrowsingEnabled(true);
    }

    static boolean isKakuyomuUrl(Uri uri) {
        return uri != null
                && "https".equalsIgnoreCase(uri.getScheme())
                && "kakuyomu.jp".equals(uri.getHost())
                && (uri.getPort() < 0 || uri.getPort() == 443);
    }

    private String fetchHtml(String url) throws Exception {
        return fetch(url).html;
    }

    /**
     * Bounded prefix read for the AI-tag work-page check:
     * tags sit near the top of the page, so there is no
     * need to download a long 目次 to judge them.
     */
    private String fetchHtmlPrefix(String url, int maxChars)
            throws Exception {
        HttpURLConnection connection = open(url);
        try {
            connection.setRequestMethod("GET");
            int code = connection.getResponseCode();
            if (code >= 400) {
                throw new IllegalStateException("HTTP " + code);
            }
            StringBuilder body = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(
                            connection.getInputStream(),
                            StandardCharsets.UTF_8))) {
                char[] buffer = new char[8192];
                int read;
                while (body.length() < maxChars
                        && (read = reader.read(buffer)) > 0) {
                    if (System.currentTimeMillis()
                            > fetchDeadlineMs) {
                        throw new SocketTimeoutException(
                                "list deadline");
                    }
                    body.append(buffer, 0, Math.min(read,
                            maxChars - body.length()));
                }
            }
            return body.toString();
        } finally {
            connection.disconnect();
        }
    }

    private FetchResult fetch(String url) throws Exception {
        // Redirects are followed manually, same-host https
        // only: the session Cookie is a manual header and
        // would otherwise ride along cross-host.
        for (int hop = 0; hop <= 3; hop++) {
            HttpURLConnection connection = open(url);
            boolean fullyRead = false;
            try {
                connection.setRequestMethod("GET");
                FetchResult result = new FetchResult();
                int code = connection.getResponseCode();
                if (code == 301 || code == 302 || code == 303
                        || code == 307 || code == 308) {
                    String location = connection
                            .getHeaderField("Location");
                    if (location == null || hop == 3) {
                        throw new IllegalStateException(
                                "HTTP " + code);
                    }
                    java.net.URL resolved = new java.net.URL(
                            new java.net.URL(url), location);
                    if (!isKakuyomuUrl(Uri.parse(
                            resolved.toString()))) {
                        throw new IllegalStateException(
                                "redirect off kakuyomu.jp");
                    }
                    url = resolved.toString();
                    continue;
                }
                result.finalUrl = url;
            if (code >= 400) {
                throw new IllegalStateException("HTTP " + code);
            }
                result.html = readBody(connection);
                fullyRead = true;
                if (result.finalUrl.contains("/login")) {
                    throw new LoginRequired();
                }
                return result;
            } finally {
                // Fully-read body: leave the connection in
                // the keep-alive pool instead of paying a
                // fresh TLS handshake for the next fetch.
                // Partial/error reads still disconnect.
                if (!fullyRead) connection.disconnect();
            }
        }
        throw new IllegalStateException("too many redirects");
    }

    private HttpURLConnection open(String url) throws Exception {
        HttpURLConnection connection =
                (HttpURLConnection) new URL(url).openConnection();
        // Per-stage timeouts, capped by the load's overall
        // deadline so a trickling response cannot stretch
        // 読み込み中… past it (read timeout alone resets on
        // every chunk).
        long now = System.currentTimeMillis();
        int connectMs = cappedTimeoutMs(
                fetchDeadlineMs, now, 8000);
        int readMs = cappedTimeoutMs(
                fetchDeadlineMs, now, 12000);
        if (connectMs <= 0 || readMs <= 0) {
            throw new SocketTimeoutException("list deadline");
        }
        connection.setConnectTimeout(connectMs);
        connection.setReadTimeout(readMs);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("User-Agent", UA);
        connection.setRequestProperty("Accept-Language", "ja");
        if (isKakuyomuUrl(Uri.parse(url))) {
            String cookie = CookieManager.getInstance()
                    .getCookie(url);
            if (cookie != null && !cookie.isEmpty()) {
                connection.setRequestProperty("Cookie", cookie);
            }
        }
        return connection;
    }

    private String readBody(HttpURLConnection connection)
            throws Exception {
        StringBuilder body = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(connection.getInputStream(),
                        StandardCharsets.UTF_8))) {
            char[] buffer = new char[8192];
            int read;
            while ((read = reader.read(buffer)) > 0) {
                if (System.currentTimeMillis() > fetchDeadlineMs) {
                    throw new SocketTimeoutException(
                            "list deadline");
                }
                body.append(buffer, 0, read);
                if (body.length() > 4_000_000) {
                    throw new java.io.IOException(
                            "page too large");
                }
            }
        }
        return body.toString();
    }

    /**
     * Best-effort follow/support POST: find a form whose action
     * mentions the verb on the page and submit it with the session
     * cookie and any CSRF token the form carries. Returns false
     * when the site shape is unknown; callers fall back to WebView.
     */
    private boolean postAction(String pageUrl, String verb) {
        try {
            String html = fetchHtml(pageUrl);
            Matcher form = Pattern.compile(
                    "(?is)<form[^>]+action=\"([^\"]*" + verb
                            + "[^\"]*)\"[^>]*>(.*?)</form>")
                    .matcher(html);
            if (!form.find()) return false;
            String action = form.group(1);
            if (action.startsWith("/")) action = BASE + action;
            // CSRF tokens + session cookie must never be
            // posted off kakuyomu.jp.
            if (!isKakuyomuUrl(Uri.parse(action))) return false;
            StringBuilder params = new StringBuilder();
            Matcher inputs = Pattern.compile(
                    "(?is)<input[^>]+name=\"([^\"]+)\""
                            + "(?:[^>]+value=\"([^\"]*)\")?")
                    .matcher(form.group(2));
            while (inputs.find()) {
                if (params.length() > 0) params.append('&');
                params.append(Uri.encode(inputs.group(1)))
                        .append('=')
                        .append(Uri.encode(inputs.group(2) == null
                                ? "" : inputs.group(2)));
            }
            HttpURLConnection connection = open(action);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type",
                    "application/x-www-form-urlencoded");
            connection.setRequestProperty("Referer", pageUrl);
            byte[] payload = params.toString()
                    .getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(payload);
            }
            int code = connection.getResponseCode();
            connection.disconnect();
            return code >= 200 && code < 400;
        } catch (Exception e) {
            return false;
        }
    }

    // ---------- parsing (static for tests) ----------

    private static final String[] GENRES = {
        "異世界ファンタジー", "現代ファンタジー", "SF",
        "恋愛", "ラブコメ", "現代ドラマ", "ホラー",
        "ミステリー", "エッセイ・ノンフィクション",
        "歴史・時代・伝奇", "創作論・評論", "詩・童話・その他",
        "二次創作", "短編",
    };

    /**
     * First meaningful segment of a list anchor's text. Account
     * list anchors wrap the whole card (title, author,
     * activity, unread, status separated by line breaks), so
     * taking the anchor text verbatim rendered every field
     * again as one huge title.
     */
    static String cleanCardTitle(String raw) {
        if (raw == null) return "";
        for (String segment : raw.split("\\n")) {
            String text = segment.trim();
            if (text.length() < 2) continue;
            if (text.matches(".*(分前|時間前|日前)"
                    + "\\s*(閲覧|更新).*")
                    || text.matches("未読\\s*[\\d,]+\\s*話")
                    || text.matches("(連載中|完結済|完結)"
                            + "\\s*[\\d,]+\\s*話")
                    || "読む".equals(text)) {
                continue;
            }
            // Cut any trailing card fields glued on one line.
            text = text.replaceAll(
                    "\\s+\\d+\\s*(分|時間|日)前\\s*(閲覧|更新).*$",
                    "");
            text = text.replaceAll(
                    "\\s+未読\\s*[\\d,]+\\s*話.*$", "");
            return text.trim();
        }
        return "";
    }

    /**
     * Genre named in text: the earliest-occurring genre wins
     * (array order used to let a genre word inside the title
     * or synopsis beat the card's real genre), and ASCII
     * "SF" needs word boundaries so letter sequences inside
     * other words do not count.
     */
    static String genreIn(String text) {
        String best = "";
        int bestAt = Integer.MAX_VALUE;
        for (String genre : GENRES) {
            int at;
            if (genre.equals("SF")) {
                Matcher m = Pattern.compile("\\bSF\\b")
                        .matcher(text);
                at = m.find() ? m.start() : -1;
            } else {
                at = text.indexOf(genre);
            }
            if (at >= 0 && at < bestAt) {
                bestAt = at;
                best = genre;
            }
        }
        return best;
    }

    /** Fill the compact list-row fields from card text. */
    private static void extractListFields(Work work, String text) {
        Matcher stars = Pattern.compile("★\\s*([\\d,]+)")
                .matcher(text);
        if (stars.find() && work.stars.isEmpty()) {
            work.stars = stars.group(1);
        }
        if (work.genre.isEmpty()) {
            work.genre = genreIn(text);
        }
        Matcher status = Pattern.compile(
                "(連載中|完結済|完結)\\s*全?\\s*([\\d,]+)\\s*話")
                .matcher(text);
        if (status.find()) {
            if (work.status.isEmpty()) {
                work.status = status.group(1) + " "
                        + status.group(2) + "話";
            }
            int total = firstCount(status.group(2));
            if (total > 0) {
                work.totalEpisodes = Math.max(
                        work.totalEpisodes, total);
            }
        }
        Matcher chars = Pattern.compile("([\\d,]+)\\s*文字")
                .matcher(text);
        if (chars.find() && work.charCount.isEmpty()) {
            work.charCount = chars.group(1) + "文字";
        }
        Matcher updated = Pattern.compile(
                "(\\d{4}年\\d{1,2}月\\d{1,2}日"
                        + "(?:\\s*\\d{1,2}:\\d{2})?\\s*更新)")
                .matcher(text);
        if (updated.find() && work.updatedLabel.isEmpty()) {
            work.updatedLabel = updated.group(1)
                    .replaceAll("\\s+", " ");
            work.updatedAt = Math.max(work.updatedAt,
                    parseDateEpoch(work.updatedLabel));
        }
        Matcher activity = Pattern.compile(
                "(\\d+\\s*(?:分|時間|日)前\\s*(?:閲覧|更新)"
                        + "|たった今\\s*(?:閲覧|更新)?"
                        + "|昨日\\s*(?:閲覧|更新))")
                .matcher(text);
        if (activity.find() && work.activity.isEmpty()) {
            work.activity = activity.group(1)
                    .replaceAll("\\s+", "");
            work.updatedAt = Math.max(work.updatedAt,
                    relativeUpdateEpoch(work.activity,
                            System.currentTimeMillis()));
        }
        Matcher unread = Pattern.compile(
                "未読\\s*([\\d,]+)\\s*話").matcher(text);
        if (unread.find() && work.unread.isEmpty()) {
            work.unread = "未読" + unread.group(1) + "話";
        }
        // Legacy combined meta (work page / fallbacks), built
        // once from the split fields so nothing repeats.
        if (work.meta.isEmpty()) {
            StringBuilder meta = new StringBuilder();
            if (!work.status.isEmpty()) meta.append(work.status);
            if (!work.updatedLabel.isEmpty()) {
                if (meta.length() > 0) meta.append("  ");
                meta.append(work.updatedLabel);
            }
            work.meta = meta.toString();
        }
    }

    private static void stripAuthorSuffix(Work work) {
        if (work.author.isEmpty()) return;
        for (String sep : new String[]{"／", "/"}) {
            String suffix = sep + work.author;
            if (work.title.endsWith(suffix)) {
                work.title = work.title.substring(0,
                        work.title.length() - suffix.length())
                        .trim();
            }
            String spaced = sep + " " + work.author;
            if (work.title.endsWith(spaced)) {
                work.title = work.title.substring(0,
                        work.title.length() - spaced.length())
                        .trim();
            }
        }
    }

    // Anchor kinds for list cards. A ranking / search card
    // links the same work several times: catchphrase heading
    // (h4.widget-catchphrase-title), title heading
    // (h3.widget-workCard-title > a.widget-workCard-titleLabel),
    // introduction (p.widget-workCard-introduction), plus
    // review links to other works. Classifying by a 200-char
    // lookback let neighbouring markup bleed into the decision
    // (the catchphrase class itself contains "title"), and a
    // later introduction anchor could demote the real title to
    // catchphrase, so the displayed title flipped between
    // fetches depending on card composition. Classification is
    // now structural: only the anchor's own class and its
    // immediate parent tag count, introduction / review
    // anchors never become title or catchphrase, and a work
    // only becomes a list entry through its title or
    // catchphrase anchor when the page uses structured cards.
    private static final int ANCHOR_PLAIN = 0;
    private static final int ANCHOR_CATCH = 1;
    private static final int ANCHOR_TITLE = 2;
    private static final int ANCHOR_IGNORE = 3;

    private static String classAttr(String attrs) {
        Matcher matcher = Pattern.compile(
                "(?is)class\\s*=\\s*\"([^\"]*)\"").matcher(attrs);
        return matcher.find()
                ? matcher.group(1).toLowerCase() : "";
    }

    private static int anchorKind(String attrs, String parentTag,
                                  int rawLength) {
        String own = classAttr(attrs);
        String parent = classAttr(parentTag);
        String classes = own + " " + parent;
        // Catchphrase first: widget-catchphrase-title also
        // contains "title".
        if (classes.contains("catchphrase")
                || classes.contains("catch-phrase")) {
            return ANCHOR_CATCH;
        }
        if (classes.contains("introduction")
                || classes.contains("review")) {
            return ANCHOR_IGNORE;
        }
        if (own.contains("titlelabel")
                || parent.contains("workcard-title")
                || parent.contains("work-title")
                || (parentTag.matches("(?is)<h[234][\\s>].*")
                        && parent.contains("title"))) {
            return ANCHOR_TITLE;
        }
        if (parentTag.matches("(?is)<h3[\\s>].*")) {
            return ANCHOR_TITLE;
        }
        // A long plain anchor is the introduction text, never
        // a title or catchphrase.
        if (rawLength > 240) return ANCHOR_IGNORE;
        return ANCHOR_PLAIN;
    }

    // ---------- AI-tag judgement (ランキング exclusion) ----

    /**
     * Whether one tag is AI-related. Official tags
     * AI本文利用 / AI本文一部利用 / AI補助利用 and variants
     * (AI生成, AI執筆, 生成AI, ChatGPT, ...) count; the
     * Latin token must stand alone so letter sequences
     * inside other words (SAI, Aiko) never match. Title /
     * introduction text is never judged, only tags.
     */
    static boolean isAiTag(String tag) {
        if (tag == null) return false;
        String normalized = normalizeTag(tag);
        if (normalized.isEmpty()) return false;
        if (normalized.contains("chatgpt")
                || normalized.contains("openai")
                || normalized.contains("gemini")
                || normalized.contains("claude")
                || normalized.contains("copilot")
                || normalized.contains("midjourney")
                || normalized.contains("stablediffusion")
                || normalized.contains("人工知能")) {
            return true;
        }
        return Pattern.compile("(?<![a-z])ai(?![a-z])")
                .matcher(normalized).find()
                || Pattern.compile("(?<![a-z])gpt(?![a-z])")
                        .matcher(normalized).find();
    }

    static boolean hasAiTag(List<String> tags) {
        if (tags == null) return false;
        for (String tag : tags) {
            if (isAiTag(tag)) return true;
        }
        return false;
    }

    /** Full-width ASCII, case, spacing and decoration folded. */
    static String normalizeTag(String tag) {
        StringBuilder out = new StringBuilder();
        for (char c : decodeEntities(tag).toCharArray()) {
            if (c >= '！' && c <= '～') {
                c = (char) (c - '！' + '!');
            } else if (c == '　') {
                c = ' ';
            }
            if (c >= 'A' && c <= 'Z') {
                c = (char) (c - 'A' + 'a');
            }
            if (" \t#＃・-_／/【】[]()（）「」『』:：".indexOf(c)
                    >= 0) {
                continue;
            }
            out.append(c);
        }
        return out.toString();
    }

    /**
     * Tag names linked from a card / page fragment
     * (/tags/<tag> anchors, plus tag-class elements).
     * Returns null when the fragment carries no tag list
     * at all, so callers can tell "no AI tag" apart from
     * "tags unknown".
     */
    static List<String> extractTags(String html) {
        List<String> tags = new ArrayList<>();
        Matcher anchors = Pattern.compile(
                "(?is)<a\\b([^>]*)>(.*?)</a>").matcher(html);
        while (anchors.find()) {
            String attrs = anchors.group(1);
            Matcher href = Pattern.compile(
                    "href=\"(?:https://kakuyomu\\.jp)?"
                            + "/tags/([^\"?#]+)\"")
                    .matcher(attrs);
            boolean hasHref = href.find();
            boolean tagClass = Pattern.compile(
                    "(^|[-_ ])tags?($|[-_ ])")
                    .matcher(classAttr(attrs)).find();
            if (!hasHref && !tagClass) continue;
            String text = stripTags(anchors.group(2)).trim();
            if (text.isEmpty() && hasHref) {
                try {
                    text = URLDecoder.decode(href.group(1),
                            StandardCharsets.UTF_8.name());
                } catch (Exception ignored) {
                    text = href.group(1);
                }
            }
            text = text.replaceFirst("^[#＃]\\s*", "").trim();
            if (!text.isEmpty() && text.length() <= 60
                    && !tags.contains(text)) {
                tags.add(text);
            }
        }
        if (!tags.isEmpty()) return tags;
        // Tag list without anchors: a tags container whose
        // text is the space-separated tag names.
        Matcher container = Pattern.compile(
                "(?is)<(?:ul|div|p)[^>]+class=\"[^\"]*"
                        + "(?:workcard-tags|work-tags|tags)"
                        + "[^\"]*\"[^>]*>(.*?)</(?:ul|div|p)>")
                .matcher(html);
        if (container.find()) {
            String text = stripTags(container.group(1)).trim();
            for (String token : text.split("[\\s・]+")) {
                String tag = token.replaceFirst(
                        "^[#＃]\\s*", "").trim();
                if (!tag.isEmpty() && tag.length() <= 60
                        && !tags.contains(tag)) {
                    tags.add(tag);
                }
            }
            if (!tags.isEmpty()) return tags;
        }
        return null;
    }

    /**
     * Tags from a work page, bounded to the work's own
     * header area: related-work cards further down carry
     * their own tags and must never judge this work.
     * A fetched page with no recognisable tag list counts
     * as no AI tag (empty list), not as unknown.
     */
    static List<String> extractWorkPageTags(String html) {
        String head = html;
        for (String marker : new String[]{
                "関連小説", "おすすめレビュー"}) {
            int at = head.indexOf(marker);
            if (at >= 0) head = head.substring(0, at);
        }
        List<String> tags = extractTags(head);
        if (tags != null) return tags;
        // Meta keywords sometimes carry the tag list; only
        // exact known AI tags count there, since keywords
        // can also repeat the title.
        String keywords = metaContent(head, "keywords");
        List<String> found = new ArrayList<>();
        for (String segment : keywords.split("[,、]")) {
            String normalized = normalizeTag(segment);
            if (normalized.equals("ai")
                    || normalized.equals("ai本文利用")
                    || normalized.equals("ai本文一部利用")
                    || normalized.equals("ai補助利用")
                    || normalized.equals("ai生成")
                    || normalized.equals("ai執筆")
                    || normalized.equals("生成ai")
                    || normalized.equals("chatgpt")) {
                found.add(segment.trim());
            }
        }
        return found;
    }

    static List<Work> parseWorks(String html) {
        Pattern anchorPattern = Pattern.compile(
                "(?is)<a([^>]+)>(.*?)</a>");
        Pattern hrefPattern = Pattern.compile(
                "href=\"(?:https://kakuyomu\\.jp)?/works/(\\d+)\"");
        // {id, text, kind, start}
        List<Object[]> anchors = new ArrayList<>();
        boolean structured = false;
        Matcher matcher = anchorPattern.matcher(html);
        while (matcher.find()) {
            Matcher href = hrefPattern.matcher(matcher.group(1));
            if (!href.find()) continue;
            String raw = stripTags(matcher.group(2));
            String text = cleanCardTitle(raw);
            if (text.length() < 2) continue;
            // Immediate parent tag only: the last tag that ends
            // exactly where this anchor starts.
            String before = html.substring(
                    Math.max(0, matcher.start() - 300),
                    matcher.start());
            String parentTag = "";
            int lt = before.lastIndexOf('<');
            if (lt >= 0 && before.substring(lt).trim()
                    .endsWith(">")) {
                parentTag = before.substring(lt).toLowerCase();
            }
            int kind = anchorKind(matcher.group(1), parentTag,
                    raw.length());
            if (kind == ANCHOR_IGNORE) continue;
            if (kind != ANCHOR_PLAIN) structured = true;
            anchors.add(new Object[]{href.group(1), text, kind,
                    matcher.start()});
        }
        // Entry order follows each work's first title /
        // catchphrase anchor; works with only plain anchors
        // (cards without the structured classes) still become
        // entries at their first anchor. Review links point at
        // /works/<id>/reviews/<id> and never match the work
        // href pattern, so they cannot create entries.
        Map<String, Integer> firstEntry = new LinkedHashMap<>();
        for (Object[] anchor : anchors) {
            if ((Integer) anchor[2] != ANCHOR_PLAIN) {
                firstEntry.putIfAbsent((String) anchor[0],
                        (Integer) anchor[3]);
            }
        }
        for (Object[] anchor : anchors) {
            firstEntry.putIfAbsent((String) anchor[0],
                    (Integer) anchor[3]);
        }
        List<String> order = new ArrayList<>(firstEntry.keySet());
        order.sort((a, b) -> Integer.compare(
                firstEntry.get(a), firstEntry.get(b)));
        Map<String, Work> works = new LinkedHashMap<>();
        for (int n = 0; n < order.size() && works.size() < 100;
                n++) {
            String id = order.get(n);
            int from = firstEntry.get(id);
            int to = n + 1 < order.size()
                    ? firstEntry.get(order.get(n + 1))
                    : Math.min(html.length(), from + 8000);
            String chunk = html.substring(from,
                    Math.min(to, from + 8000));
            Work work = new Work();
            work.id = id;
            // Tags sit after the introduction, which can push
            // them past the 8000-char field chunk, so scan
            // the whole card (up to the next work's entry,
            // never into the page footer) for the tag list.
            int tagTo = n + 1 < order.size()
                    ? to
                    : Math.min(html.length(), from + 24000);
            String tagChunk = html.substring(from, tagTo);
            int footerAt = tagChunk.indexOf("人気作から探す");
            if (footerAt >= 0) {
                tagChunk = tagChunk.substring(0, footerAt);
            }
            List<String> cardTags = extractTags(tagChunk);
            if (cardTags != null) {
                work.tags.addAll(cardTags);
                work.tagsKnown = true;
            }
            List<String> plain = new ArrayList<>();
            int titleAt = -1;
            for (Object[] anchor : anchors) {
                if (!id.equals(anchor[0])) continue;
                String text = (String) anchor[1];
                int kind = (Integer) anchor[2];
                if (kind == ANCHOR_TITLE
                        && work.title.isEmpty()) {
                    work.title = text;
                    titleAt = (Integer) anchor[3];
                } else if (kind == ANCHOR_CATCH
                        && work.catchphrase.isEmpty()) {
                    work.catchphrase = text;
                } else if (kind == ANCHOR_PLAIN
                        && !plain.contains(text)) {
                    plain.add(text);
                }
            }
            if (work.title.isEmpty() && !plain.isEmpty()) {
                // No structured title: first plain anchor that
                // is not the catchphrase is the title.
                for (String text : plain) {
                    if (!text.equals(work.catchphrase)) {
                        work.title = text;
                        break;
                    }
                }
            }
            if (work.title.isEmpty()
                    && !work.catchphrase.isEmpty()) {
                work.title = work.catchphrase;
                work.catchphrase = "";
            }
            if (work.catchphrase.isEmpty() && titleAt >= 0) {
                // Plain catchphrase anchor before the structured
                // title (cards without the catchphrase class).
                for (Object[] anchor : anchors) {
                    if (!id.equals(anchor[0])
                            || (Integer) anchor[2]
                                    != ANCHOR_PLAIN
                            || (Integer) anchor[3] >= titleAt) {
                        continue;
                    }
                    String text = (String) anchor[1];
                    if (text.length() >= 4
                            && !text.equals(work.title)) {
                        work.catchphrase = text;
                        break;
                    }
                }
            }
            if (!structured && plain.size() == 2
                    && work.catchphrase.isEmpty()) {
                // Unstructured card with exactly two anchors:
                // catchphrase first, title second (the order
                // ranking / search cards use). With any other
                // count the first anchor stays the title, so a
                // later anchor can never demote it.
                work.catchphrase = plain.get(0);
                work.title = plain.get(1);
            }
            if (work.title.isEmpty()) continue;
            if (work.catchphrase.equals(work.title)) {
                work.catchphrase = "";
            }
            String text = stripTags(chunk);
            // Author-label anchor first: the first /users/
            // link in the chunk can be a reviewer or a
            // related work's author. The label class sits on
            // the anchor itself in real cards.
            Matcher userAnchors = Pattern.compile(
                    "(?is)<a([^>]+)>(.*?)</a>").matcher(chunk);
            String fallbackId = "";
            String fallbackName = "";
            while (userAnchors.find()) {
                Matcher href = Pattern.compile(
                        "href=\"/users/([^/\"]+)\"")
                        .matcher(userAnchors.group(1));
                if (!href.find()) continue;
                String name = cleanCardTitle(
                        stripTags(userAnchors.group(2)));
                if (userAnchors.group(1)
                        .contains("widget-workCard-authorLabel")) {
                    work.authorId = href.group(1);
                    work.author = name;
                    break;
                }
                if (fallbackId.isEmpty()) {
                    fallbackId = href.group(1);
                    fallbackName = name;
                }
            }
            if (work.author.isEmpty() && !fallbackId.isEmpty()) {
                work.authorId = fallbackId;
                work.author = fallbackName;
            }
            stripAuthorSuffix(work);
            extractListFields(work, text);
            works.put(id, work);
        }
        return new ArrayList<>(works.values());
    }

    /**
     * Cache vs fresh fetch: if a fresh parse ever swaps a
     * work's title and catchphrase relative to the cached row,
     * keep the cached assignment so the displayed title never
     * flips between the cached render and the fresh render.
     */
    static void reconcileTitles(List<Work> cached,
                                List<Work> fresh) {
        Map<String, Work> byId = new LinkedHashMap<>();
        for (Work work : cached) byId.put(work.id, work);
        for (Work work : fresh) {
            Work old = byId.get(work.id);
            if (old == null || old.title.isEmpty()
                    || old.catchphrase.isEmpty()) {
                continue;
            }
            if (work.title.equals(old.catchphrase)
                    && work.catchphrase.equals(old.title)) {
                work.title = old.title;
                work.catchphrase = old.catchphrase;
            }
        }
    }

    /**
     * Account antenna / 閲覧履歴 list items
     * (li.widget-antennaList-item): title, author, unread count,
     * update date and the 続きから読む episode link. Falls back
     * to the generic work-list parser when the widget markup is
     * absent, enriching continue positions from episode links
     * that follow each work anchor.
     */
    static List<Work> parseAntennaWorks(String html) {
        List<Work> works = new ArrayList<>();
        String[] chunks = html.split(
                "(?i)(?=<li[^>]+class=\"[^\"]*"
                        + "widget-antennaList-item)");
        for (String chunk : chunks) {
            if (!chunk.contains("widget-antennaList-item")) continue;
            Matcher title = Pattern.compile(
                    "(?is)<a[^>]+href=\"(?:https://kakuyomu\\.jp)?"
                            + "/works/(\\d+)\"[^>]*>(.*?)</a>")
                    .matcher(chunk);
            Work work = null;
            while (title.find()) {
                // The anchor can wrap the whole card; keep only
                // its first segment as the title.
                String text = cleanCardTitle(
                        stripTags(title.group(2)));
                if (text.length() < 2
                        || "読む".equals(text)
                        || text.contains("続き")) {
                    continue;
                }
                work = new Work();
                work.id = title.group(1);
                work.title = text;
                break;
            }
            if (work == null) continue;
            String text = stripTags(chunk);
            Matcher author = Pattern.compile(
                    "(?is)widget-antennaList-author[^>]*>(.*?)</p>")
                    .matcher(chunk);
            if (author.find()) {
                work.author = cleanCardTitle(
                        stripTags(author.group(1)));
            }
            if (work.author.isEmpty()) {
                Matcher user = Pattern.compile(
                        "(?is)<a[^>]+href=\"/users/([^/\"]+)\""
                                + "[^>]*>(.*?)</a>").matcher(chunk);
                if (user.find()) {
                    work.authorId = user.group(1);
                    work.author = cleanCardTitle(
                            stripTags(user.group(2)));
                }
            }
            extractListFields(work, text);
            stripAuthorSuffix(work);
            Matcher cont = Pattern.compile(
                    "(?is)<a[^>]+href=\"(?:https://kakuyomu\\.jp)?"
                            + "/works/" + Pattern.quote(work.id)
                            + "/episodes/(\\d+)\"[^>]*>(.*?)</a>")
                    .matcher(chunk);
            while (cont.find()) {
                String label = stripTags(cont.group(2)).trim();
                work.continueEpisodeId = cont.group(1);
                if (!label.isEmpty()
                        && !"読む".equals(label)
                        && !label.contains("続き")) {
                    work.continueEpisodeTitle = label;
                }
                break;
            }
            works.add(work);
            if (works.size() >= 100) break;
        }
        if (!works.isEmpty()) return works;
        // Generic fallback: enrich continue positions.
        works = parseWorks(html);
        for (Work work : works) {
            Matcher cont = Pattern.compile(
                    "(?is)<a[^>]+href=\"(?:https://kakuyomu\\.jp)?"
                            + "/works/" + Pattern.quote(work.id)
                            + "/episodes/(\\d+)\"[^>]*>(.*?)</a>")
                    .matcher(html);
            int around = -1;
            if (cont.find()) {
                around = cont.start();
                work.continueEpisodeId = cont.group(1);
                String label = stripTags(cont.group(2)).trim();
                if (!label.isEmpty()
                        && !"読む".equals(label)
                        && !label.contains("続き")) {
                    work.continueEpisodeTitle = label;
                }
            }
            if (around >= 0) {
                // Bound the window to this work's own card:
                // from its first work anchor (never the
                // previous card, which a -2000 window mostly
                // covered) to just past the continue link.
                int cardAt = html.indexOf(
                        "/works/" + work.id + "\"");
                int from = cardAt >= 0 && cardAt < around
                        ? cardAt
                        : Math.max(0, around - 600);
                String window = stripTags(html.substring(from,
                        Math.min(html.length(), around + 500)));
                Matcher unread = Pattern.compile(
                        "未読\\s*([\\d,]+)\\s*話")
                        .matcher(window);
                if (unread.find() && work.unread.isEmpty()) {
                    work.unread = "未読" + unread.group(1) + "話";
                }
                extractListFields(work, window);
            }
        }
        return works;
    }

    /** Button/navigation labels that link to an episode. */
    static boolean isEpisodeNavLabel(String title) {
        return title.equals("読む")
                || title.contains("続きから読む")
                || title.contains("新規で読む")
                || title.contains("最初から読む")
                || title.contains("最新話")
                || title.contains("次のエピソード")
                || title.contains("前のエピソード")
                || title.equals("次へ")
                || title.equals("前へ");
    }

    static Work parseWork(String html, String workId) {
        Work work = new Work();
        work.id = workId;
        work.title = metaContent(html, "og:title");
        work.title = work.title.replaceAll("\\s*-\\s*カクヨム$", "")
                .trim();
        if (work.title.isEmpty()) {
            Matcher h1 = Pattern.compile("(?is)<h1[^>]*>(.*?)</h1>")
                    .matcher(html);
            if (h1.find()) {
                work.title = stripTags(h1.group(1)).trim();
            }
        }
        Matcher author = Pattern.compile(
                "(?is)作者\\s*<a[^>]+href=\"/users/([^/\"]+)\"[^>]*>"
                        + "(.*?)</a>").matcher(html);
        boolean authorFound = author.find();
        if (!authorFound) {
            author = Pattern.compile(
                    "(?is)<a[^>]+href=\"/users/([^/\"]+)\"[^>]*>"
                            + "(.*?)</a>").matcher(html);
            authorFound = author.find();
        }
        if (authorFound) {
            work.authorId = author.group(1);
            work.author = stripTags(author.group(2)).trim();
        }
        String text = stripTags(html);
        Matcher stars = Pattern.compile("★\\s*([\\d,]+)").matcher(text);
        if (stars.find()) work.stars = stars.group(1);
        work.genre = genreIn(text);
        Matcher meta = Pattern.compile(
                "(連載中|完結済|完結)\\s*全?\\s*([\\d,]+)\\s*話").matcher(text);
        if (meta.find()) {
            work.meta = meta.group(1) + " " + meta.group(2) + "話";
        }
        work.following = text.contains("フォロー中")
                && !text.contains("フォローする");
        work.tags.addAll(extractWorkPageTags(html));
        work.tagsKnown = true;
        // Every episode anchor on the page, in document
        // order, with its attributes. The 目次 rows carry
        // widget-toc / WorkTocSection classes; the
        // 続きから読む card above the 目次 (continue episode
        // title + relative time) and other episode links do
        // not. Collecting every anchor used to pull that
        // continue episode to the top of the 目次, ahead of
        // 第1話, and its index-0 position then hid the
        // 続きから読む button as well.
        Pattern episodeHref = Pattern.compile(
                "href=\"(?:https://kakuyomu\\.jp)?/works/"
                        + Pattern.quote(workId)
                        + "/episodes/(\\d+)\"");
        Matcher anchors = Pattern.compile(
                "(?is)<a\\b([^>]*)>(.*?)</a>").matcher(html);
        Map<String, Episode> tocEpisodes =
                new LinkedHashMap<>();
        Map<String, Episode> allEpisodes =
                new LinkedHashMap<>();
        while (anchors.find()) {
            String attrs = anchors.group(1);
            Matcher href = episodeHref.matcher(attrs);
            if (!href.find()) continue;
            String episodeId = href.group(1);
            String label = stripTags(anchors.group(2)).trim();
            // Logged-in work pages link 続きから読む straight
            // to the account's saved episode.
            if (work.continueEpisodeId.isEmpty()
                    && (label.contains("続きから読む")
                        || label.contains("続きを読む")
                        || attrs.toLowerCase(
                                java.util.Locale.ROOT)
                                .contains("continuereading"))) {
                work.continueEpisodeId = episodeId;
            }
            // Navigation buttons pointing at an episode are
            // not its title: 続きから読む / 最新話へ etc. used
            // to win by appearing before the 目次 and then
            // block the formal anchor for the same ID.
            if (label.isEmpty() || isEpisodeNavLabel(label)) {
                continue;
            }
            Episode episode = new Episode();
            episode.id = episodeId;
            // The row label carries the 公開日 at its end;
            // split it off so the row shows the title alone
            // (the date is only used for the work-level
            // 連載開始 / 更新 summary).
            String[] titleDate = splitEpisodeDate(label);
            episode.title = titleDate[0];
            episode.date = titleDate[1];
            if (episode.date.isEmpty()) {
                // Date only from this row: stop at the next
                // episode anchor so the next row's date
                // cannot attach to this episode.
                int nextAnchor = html.indexOf(
                        "/works/" + workId + "/episodes/",
                        anchors.end());
                int to = Math.min(html.length(),
                        anchors.end() + 400);
                if (nextAnchor > anchors.end()) {
                    to = Math.min(to, nextAnchor);
                }
                Matcher date = Pattern.compile(
                        "(\\d{4}/\\d{1,2}/\\d{1,2}|"
                                + "\\d{4}年\\d{1,2}月\\d{1,2}日)")
                        .matcher(stripTags(html.substring(
                                anchors.end(), to)));
                if (date.find()) episode.date = date.group(1);
            }
            // First occurrence wins within each set, so the
            // 目次 keeps its published order (第1話 first)
            // and is never re-sorted by reading position.
            // One exception for the no-目次-markup fallback:
            // a dateless early link (the 続き card, relative
            // time only) yields to the dated formal row for
            // the same episode when that row appears.
            Episode earlier = allEpisodes.get(episode.id);
            if (earlier == null) {
                allEpisodes.put(episode.id, episode);
            } else if (earlier.date.isEmpty()
                    && !episode.date.isEmpty()) {
                allEpisodes.remove(episode.id);
                allEpisodes.put(episode.id, episode);
            }
            if (isTocEpisodeAnchor(attrs)) {
                tocEpisodes.putIfAbsent(episode.id, episode);
            }
        }
        work.intro = introduction(html);
        if (work.intro.isEmpty()) {
            work.intro = metaContent(html, "og:description");
        }
        // Prefer the 目次 rows alone; fall back to every
        // episode anchor only when the page carries no
        // recognisable 目次 markup.
        Map<String, Episode> episodes = tocEpisodes.isEmpty()
                ? allEpisodes : tocEpisodes;
        // Full 目次 from __NEXT_DATA__ when it knows more
        // episodes than the rendered (open-tab) anchors;
        // otherwise keep the anchor order/titles.
        List<Episode> embedded =
                episodesFromNextData(html, workId, work);
        if (embedded.size() >= episodes.size()) {
            work.episodes.addAll(embedded);
            java.util.Set<String> have =
                    new java.util.HashSet<>();
            for (Episode e : embedded) have.add(e.id);
            for (Episode e : episodes.values()) {
                if (have.add(e.id)) work.episodes.add(e);
            }
        } else {
            work.episodes.addAll(episodes.values());
        }
        int metaTotal = firstCount(work.meta);
        if (metaTotal > 0) {
            work.totalEpisodes =
                    Math.max(work.totalEpisodes, metaTotal);
        }
        work.totalEpisodes = Math.max(work.totalEpisodes,
                work.episodes.size());
        // Keep the stats line's 話数 on the official total
        // even when the meta regex caught a smaller number.
        if (!work.meta.isEmpty() && work.totalEpisodes > 0) {
            work.meta = work.meta.replaceFirst(
                    "[\\d,]+\\s*話",
                    work.totalEpisodes + "話");
        }
        // Work-level 連載開始 / 更新 dates for the 目次
        // header. Prefer the work page meta (the official
        // "30話 2026/12/06 公開 2026/12/19 更新" line, or
        // explicit 連載開始 / 更新 labels) and fall back to
        // the earliest / latest episode dates, which are
        // kept internal and no longer shown per episode.
        // Only search before 関連小説 so a related work's
        // dates can never be adopted as this work's.
        String metaText = text;
        int related = metaText.indexOf("関連小説");
        if (related >= 0) metaText = metaText.substring(0, related);
        String date = "(\\d{4}[年/]\\d{1,2}[月/]\\d{1,2}日?)";
        Matcher combined = Pattern.compile(
                date + "(?:\\s*\\d{1,2}:\\d{2})?\\s*(?:公開|連載開始)"
                        + "\\s+" + date
                        + "(?:\\s*\\d{1,2}:\\d{2})?\\s*(?:最終)?更新")
                .matcher(metaText);
        if (combined.find()) {
            work.startedDate =
                    normalizeDateLabel(combined.group(1));
            work.updatedDate =
                    normalizeDateLabel(combined.group(2));
        }
        if (work.startedDate.isEmpty()) {
            Matcher started = Pattern.compile(
                    "(?:連載開始(?:日)?|初回公開|公開開始)"
                            + "\\s*[:：]?\\s*" + date)
                    .matcher(metaText);
            if (started.find()) {
                work.startedDate =
                        normalizeDateLabel(started.group(1));
            }
        }
        if (work.updatedDate.isEmpty()) {
            Matcher updated = Pattern.compile(
                    date + "(?:\\s*\\d{1,2}:\\d{2})?"
                            + "\\s*(?:最終)?更新")
                    .matcher(metaText);
            if (updated.find()) {
                work.updatedDate =
                        normalizeDateLabel(updated.group(1));
            }
        }
        long earliest = Long.MAX_VALUE;
        long latest = 0;
        String earliestLabel = "";
        String latestLabel = "";
        for (Episode episode : work.episodes) {
            long at = parseDateEpoch(episode.date);
            if (at <= 0) continue;
            if (at < earliest) {
                earliest = at;
                earliestLabel = episode.date;
            }
            if (at > latest) {
                latest = at;
                latestLabel = episode.date;
            }
        }
        if (work.startedDate.isEmpty()) {
            work.startedDate = normalizeDateLabel(earliestLabel);
        }
        // An explicit 更新 date can be newer than the last
        // episode (edits), but never older than it.
        if (parseDateEpoch(work.updatedDate) < latest) {
            work.updatedDate = normalizeDateLabel(latestLabel);
        }
        // Newest episode / meta update date doubles as the
        // work's update time for 直近更新 ordering.
        work.updatedAt = Math.max(latest,
                parseDateEpoch(work.updatedDate));
        return work;
    }

    private static String introduction(String html) {
        Matcher matcher = Pattern.compile(
                "(?is)(?:introduction|あらすじ)[^>]*>(.*?)</div>")
                .matcher(html);
        if (matcher.find()) {
            String intro = stripTags(matcher.group(1)).trim();
            intro = intro.replaceFirst("^あらすじ\\s*", "");
            if (intro.length() > 20) return intro;
        }
        return "";
    }

    static EpisodePage parseEpisode(String html, String workId,
                                    String episodeId) {
        EpisodePage episode = new EpisodePage();
        episode.workId = workId;
        episode.episodeId = episodeId;
        episode.title = episodeTitleFromHtml(html);
        StringBuilder body = new StringBuilder();
        Matcher paragraphs = Pattern.compile(
                "(?is)<p[^>]+id=\"p\\d+\"[^>]*>(.*?)</p>")
                .matcher(html);
        while (paragraphs.find()) {
            String paragraph = stripTags(paragraphs.group(1));
            if (body.length() > 0) body.append("\n\n");
            body.append(paragraph.trim());
        }
        if (body.length() == 0) {
            Matcher div = Pattern.compile(
                    "(?is)<div[^>]+class=\"[^\"]*episodeBody[^\"]*\""
                            + "[^>]*>(.*?)</div>\\s*</div>")
                    .matcher(html);
            if (div.find()) {
                body.append(stripTags(
                        div.group(1).replaceAll(
                                "(?i)</p>", "\n\n")).trim());
            }
        }
        episode.body = body.toString().trim();
        String text = stripTags(html);
        Matcher support = Pattern.compile("([\\d,]+)\\s*件の応援")
                .matcher(text);
        if (support.find()) episode.supportCount = support.group(1);
        Matcher comments = Pattern.compile("([\\d,]+)\\s*件のコメント")
                .matcher(text);
        if (comments.find()) {
            episode.commentCount = comments.group(1);
        }
        Matcher nav = Pattern.compile(
                "(?is)<a[^>]+href=\"(?:https://kakuyomu\\.jp)?/works/"
                        + Pattern.quote(workId)
                        + "/episodes/(\\d+)\"[^>]*>(.*?)</a>")
                .matcher(html);
        while (nav.find()) {
            String label = stripTags(nav.group(2)).trim();
            // First navigation link wins: a 目次 title later
            // in the page containing 次へ must not replace
            // the real prev/next link.
            if (episode.prevId.isEmpty()
                    && (label.contains("前のエピソード")
                    || label.startsWith("前へ"))) {
                episode.prevId = nav.group(1);
                episode.prevTitle = label
                        .replace("前のエピソード", "").trim();
            } else if (episode.nextId.isEmpty()
                    && (label.contains("次のエピソード")
                    || label.startsWith("次へ"))) {
                episode.nextId = nav.group(1);
                episode.nextTitle = label
                        .replace("次のエピソード", "").trim();
            }
        }
        // Next-episode title often sits in its own element after
        // the link label; fall back to the generic label.
        if (!episode.nextId.isEmpty()
                && episode.nextTitle.isEmpty()) {
            episode.nextTitle = "次の話へ";
        }
        return episode;
    }

    /** Epoch millis for 2026年12月19日 12:00更新 / 2026/12/19. */
    static long parseDateEpoch(String text) {
        if (text == null || text.isEmpty()) return 0;
        Matcher matcher = Pattern.compile(
                "(\\d{4})[年/](\\d{1,2})[月/](\\d{1,2})日?"
                        + "(?:\\s*(\\d{1,2}):(\\d{2}))?")
                .matcher(text);
        if (!matcher.find()) return 0;
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.set(Integer.parseInt(matcher.group(1)),
                Integer.parseInt(matcher.group(2)) - 1,
                Integer.parseInt(matcher.group(3)),
                matcher.group(4) == null
                        ? 0 : Integer.parseInt(matcher.group(4)),
                matcher.group(5) == null
                        ? 0 : Integer.parseInt(matcher.group(5)),
                0);
        cal.set(java.util.Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    static String metaContent(String html, String property) {
        Matcher matcher = Pattern.compile(
                "(?is)<meta[^>]+(?:property|name)=\""
                        + Pattern.quote(property)
                        + "\"[^>]+content=\"([^\"]*)\"")
                .matcher(html);
        if (matcher.find()) return decodeEntities(matcher.group(1));
        matcher = Pattern.compile(
                "(?is)<meta[^>]+content=\"([^\"]*)\"[^>]+"
                        + "(?:property|name)=\""
                        + Pattern.quote(property) + "\"")
                .matcher(html);
        return matcher.find()
                ? decodeEntities(matcher.group(1)) : "";
    }

    static String stripTags(String html) {
        String text = html
                .replaceAll("(?is)<script.*?</script>", " ")
                .replaceAll("(?is)<style.*?</style>", " ")
                .replaceAll("(?i)<br\\s*/?>", "\n")
                .replaceAll("(?s)<[^>]+>", " ");
        return decodeEntities(text)
                .replaceAll("[ \\t\\u3000]+", " ")
                .replaceAll(" *\\n *", "\n")
                .trim();
    }

    static String decodeEntities(String text) {
        return text.replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&apos;", "'")
                .replace("&nbsp;", " ");
    }
}
