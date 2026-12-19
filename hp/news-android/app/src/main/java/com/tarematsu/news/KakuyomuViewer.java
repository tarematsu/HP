package com.tarematsu.news;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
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
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Lightweight Kakuyomu viewer replicating the official app layout
 * (work page / episode page) without notifications or ads.
 *
 * Login happens in an in-app WebView; the session cookie stays in
 * the WebView cookie store on device and is only attached to
 * kakuyomu.jp requests. No login information is shown in settings.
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
        boolean following;
        long updatedAt;
        final List<Episode> episodes = new ArrayList<>();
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
            {"ランキング", "閲覧履歴", "直近更新"};
    // Kakuyomu-only reading settings (persisted in prefs).
    static final int MIN_TEXT_SIZE_SP = 13;
    static final int MAX_TEXT_SIZE_SP = 24;
    static final int DEFAULT_TEXT_SIZE_SP = 17;
    static final float MIN_LINE_SPACING = 1.2f;
    static final float MAX_LINE_SPACING = 2.2f;
    static final float DEFAULT_LINE_SPACING = 1.65f;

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

    static int clampTextSize(int sizeSp) {
        return Math.max(MIN_TEXT_SIZE_SP,
                Math.min(MAX_TEXT_SIZE_SP, sizeSp));
    }

    static float clampLineSpacing(float spacing) {
        return Math.max(MIN_LINE_SPACING,
                Math.min(MAX_LINE_SPACING, spacing));
    }

    private final Activity activity;
    private final Supplier<View> bottomNav;
    private final ExecutorService executor =
            Executors.newSingleThreadExecutor();
    private Page page = Page.LIST;
    private String tab = "ランキング";
    private final Map<String, List<Work>> listCache =
            new LinkedHashMap<>();
    private Work currentWork;
    private EpisodePage currentEpisode;
    private TextView bodyView;
    private WebView webView;
    private int generation;

    KakuyomuViewer(Activity activity, Supplier<View> bottomNav) {
        this.activity = activity;
        this.bottomNav = bottomNav;
    }

    void destroy() {
        executor.shutdownNow();
        destroyWebView();
    }

    /** Back inside the viewer; false = leave the tab. */
    boolean onBackPressed() {
        switch (page) {
            case EPISODE:
                if (currentWork != null) {
                    showWork(currentWork, false);
                } else {
                    showList();
                }
                return true;
            case WORK:
            case WEB:
                showList();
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

    private ScrollView scrollOf(View content) {
        ScrollView scroll = new ScrollView(activity);
        scroll.setBackgroundColor(BG);
        scroll.addView(content, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        return scroll;
    }

    private void toast(String message) {
        Toast.makeText(activity, message, Toast.LENGTH_SHORT).show();
    }

    /**
     * List scroll view whose horizontal swipe switches the
     * ランキング / 閲覧履歴 / 直近更新 tab (same gesture rules as
     * the ニュース tab: direction locks on the first decisive
     * move, finger-follow with damping, extra damping and no
     * switch at the clamped ends). Vertical scrolling and row
     * taps are untouched.
     */
    private final class SwipeScrollView extends ScrollView {
        private float startX;
        private float startY;
        private boolean horizontal;
        private boolean vertical;

        SwipeScrollView(Context context) {
            super(context);
        }

        @Override
        public boolean onInterceptTouchEvent(MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    startX = event.getX();
                    startY = event.getY();
                    horizontal = false;
                    vertical = false;
                    return false;
                case MotionEvent.ACTION_MOVE: {
                    if (horizontal) return true;
                    if (vertical) return false;
                    float dx = event.getX() - startX;
                    float dy = event.getY() - startY;
                    if (MainActivity.isHorizontalSwipe(
                            dx, dy, dp(18))) {
                        horizontal = true;
                        return true;
                    }
                    if (Math.abs(dy) > dp(12)
                            && Math.abs(dy) >= Math.abs(dx)) {
                        vertical = true;
                    }
                    return false;
                }
                default:
                    return false;
            }
        }

        @Override
        public boolean onTouchEvent(MotionEvent event) {
            if (!horizontal) return super.onTouchEvent(event);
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
                    horizontal = false;
                    String target = event.getActionMasked()
                            == MotionEvent.ACTION_UP
                            && Math.abs(dx) >= dp(
                                    MainActivity
                                            .SWIPE_SWITCH_THRESHOLD_DP)
                            ? tabAfterSwipe(tab, dx < 0 ? 1 : -1)
                            : null;
                    if (target != null) {
                        // Rebuilding the list drops the swipe
                        // translation with the old view.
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
        page = Page.LIST;
        bodyView = null;
        destroyWebView();
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        LinearLayout bar = row();
        bar.setPadding(dp(16), dp(8), dp(8), dp(8));
        TextView title = tv("カクヨム", 19, INK, true);
        title.setTypeface(Typeface.create(
                Typeface.SERIF, Typeface.BOLD));
        bar.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        bar.addView(textSettingsButton(),
                new LinearLayout.LayoutParams(
                        dp(44),
                        ViewGroup.LayoutParams.MATCH_PARENT));
        TextView login = tv(hasSession() ? "再ログイン" : "ログイン",
                13, BLUE, true);
        login.setPadding(dp(12), dp(10), dp(12), dp(10));
        login.setOnClickListener(v -> showLogin());
        bar.addView(login);
        root.addView(bar, fixedRow(56));

        LinearLayout tabs = row();
        for (String name : TABS) {
            LinearLayout cell = col();
            cell.setGravity(Gravity.CENTER_HORIZONTAL);
            boolean selected = name.equals(tab);
            TextView label = tv(name, 15,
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
                tab = name;
                showList();
            });
            tabs.addView(cell, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        root.addView(tabs);
        root.addView(divider());

        LinearLayout content = col();
        ScrollView scroll = new SwipeScrollView(activity);
        scroll.setBackgroundColor(BG);
        scroll.addView(content, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(bottomNav.get(), fixedRow(62));
        activity.setContentView(root);

        if ("閲覧履歴".equals(tab)) {
            renderHistory(content);
            return;
        }
        List<Work> cached = listCache.get(tab);
        if (cached != null) {
            renderWorks(content, cached);
        } else {
            TextView loading = tv("読み込み中…", 14, GRAY, false);
            loading.setGravity(Gravity.CENTER);
            loading.setPadding(dp(24), dp(48), dp(24), dp(24));
            content.addView(loading);
        }
        loadList(content);
    }

    private void renderWorks(LinearLayout content, List<Work> works) {
        content.removeAllViews();
        if (works.isEmpty()) {
            TextView empty = tv(
                    "直近更新".equals(tab) && !hasSession()
                            ? "ログインするとフォロー作品の直近更新が表示されます。"
                            : "作品がありません。",
                    14, GRAY, false);
            empty.setGravity(Gravity.CENTER);
            empty.setPadding(dp(24), dp(48), dp(24), dp(24));
            content.addView(empty);
            if ("直近更新".equals(tab) && !hasSession()) {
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
            content.addView(workRow(work,
                    "ランキング".equals(tab) ? rank++ : 0));
            content.addView(divider());
        }
    }

    private View workRow(Work work, int rank) {
        LinearLayout cell = col();
        cell.setPadding(dp(16), dp(14), dp(16), dp(14));
        if (rank > 0) {
            TextView rankView = tv(rank + "位", 12, FAINT, true);
            cell.addView(rankView);
        }
        TextView title = tv(work.title, 16, INK, true);
        title.setLineSpacing(0, 1.25f);
        cell.addView(title);
        if (!work.author.isEmpty()) {
            TextView author = tv(work.author, 13, GRAY, false);
            author.setPadding(0, dp(4), 0, 0);
            cell.addView(author);
        }
        StringBuilder meta = new StringBuilder();
        if (!work.stars.isEmpty()) {
            meta.append("★").append(work.stars);
        }
        if (!work.genre.isEmpty()) {
            if (meta.length() > 0) meta.append("  ");
            meta.append(work.genre);
        }
        if (!work.meta.isEmpty()) {
            if (meta.length() > 0) meta.append("  ");
            meta.append(work.meta);
        }
        if (meta.length() > 0) {
            TextView metaView = tv(meta.toString(), 12, GRAY, false);
            metaView.setPadding(0, dp(6), 0, 0);
            cell.addView(metaView);
        }
        if (!work.intro.isEmpty()) {
            TextView intro = tv(work.intro, 13, GRAY, false);
            intro.setMaxLines(2);
            intro.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            intro.setLineSpacing(0, 1.3f);
            intro.setPadding(0, dp(6), 0, 0);
            cell.addView(intro);
        }
        cell.setOnClickListener(v -> openWork(work.id));
        return cell;
    }

    private void renderHistory(LinearLayout content) {
        content.removeAllViews();
        JSONArray entries = continueEntries();
        if (entries.length() == 0) {
            TextView empty = tv(
                    "閲覧履歴はまだありません。",
                    14, GRAY, false);
            empty.setGravity(Gravity.CENTER);
            empty.setPadding(dp(24), dp(48), dp(24), dp(24));
            content.addView(empty);
            return;
        }
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.optJSONObject(i);
            if (entry == null) continue;
            Work work = new Work();
            work.id = entry.optString("workId");
            work.title = entry.optString("workTitle");
            work.meta = entry.optString("episodeTitle");
            LinearLayout cell = col();
            cell.setPadding(dp(16), dp(14), dp(16), dp(14));
            cell.addView(tv(work.title, 16, INK, true));
            TextView next = tv(work.meta.isEmpty() ? "作品ページへ" : "続き: " + work.meta, 13, BLUE, false);
            next.setPadding(0, dp(6), 0, 0);
            cell.addView(next);
            String episodeId = entry.optString("episodeId");
            cell.setOnClickListener(v -> {
                if (episodeId.isEmpty()) {
                    openWork(work.id);
                } else {
                    openEpisode(work.id, episodeId);
                }
            });
            content.addView(cell);
            content.addView(divider());
        }
    }

    private void loadList(LinearLayout content) {
        final String requestedTab = tab;
        final int gen = ++generation;
        executor.execute(() -> {
            try {
                List<Work> works = fetchList(requestedTab);
                activity.runOnUiThread(() -> {
                    if (gen != generation || page != Page.LIST
                            || !requestedTab.equals(tab)) {
                        return;
                    }
                    listCache.put(requestedTab, works);
                    renderWorks(content, works);
                });
            } catch (Exception e) {
                activity.runOnUiThread(() -> {
                    if (gen != generation || page != Page.LIST) return;
                    if (listCache.containsKey(requestedTab)) return;
                    content.removeAllViews();
                    TextView error = tv(
                            "取得できませんでした。ログイン状態を確認してください。",
                            14, GRAY, false);
                    error.setGravity(Gravity.CENTER);
                    error.setPadding(dp(24), dp(48), dp(24), dp(12));
                    content.addView(error);
                    TextView login = tv("ログインする", 15, BLUE, true);
                    login.setGravity(Gravity.CENTER);
                    login.setPadding(dp(24), dp(12), dp(24), dp(24));
                    login.setOnClickListener(v -> showLogin());
                    content.addView(login);
                });
            }
        });
    }

    private List<Work> fetchList(String requestedTab) throws Exception {
        if ("ランキング".equals(requestedTab)) {
            return parseWorks(fetchHtml(RANKING_URL));
        }
        // 直近更新: merge followed works (login) with viewed works
        // (閲覧履歴), newest update first.
        Map<String, Work> merged = new LinkedHashMap<>();
        try {
            for (Work work : fetchFollowing()) {
                merged.put(work.id, work);
            }
        } catch (Exception ignored) {
            // Not logged in: history alone still works.
        }
        JSONArray entries = continueEntries();
        int fetched = 0;
        for (int i = 0; i < entries.length() && fetched < 20; i++) {
            JSONObject entry = entries.optJSONObject(i);
            if (entry == null) continue;
            String workId = entry.optString("workId");
            if (workId.isEmpty()) continue;
            fetched++;
            try {
                Work viewed = parseWork(
                        fetchHtml(workUrl(workId)), workId);
                Work existing = merged.get(workId);
                if (existing == null) {
                    if (viewed.title.isEmpty()) {
                        viewed.title = entry.optString("workTitle");
                    }
                    merged.put(workId, viewed);
                } else {
                    if (existing.updatedAt == 0) {
                        existing.updatedAt = viewed.updatedAt;
                    }
                    if (existing.meta.isEmpty()) {
                        existing.meta = viewed.meta;
                    }
                    if (existing.intro.isEmpty()) {
                        existing.intro = viewed.intro;
                    }
                }
            } catch (Exception ignored) {
                if (!merged.containsKey(workId)) {
                    Work viewed = new Work();
                    viewed.id = workId;
                    viewed.title = entry.optString("workTitle");
                    viewed.updatedAt = entry.optLong("updatedAt");
                    merged.put(workId, viewed);
                }
            }
        }
        List<Work> works = new ArrayList<>(merged.values());
        works.sort((a, b) -> Long.compare(b.updatedAt, a.updatedAt));
        if (works.isEmpty()) {
            throw new IllegalStateException("no recent works");
        }
        return works;
    }

    private List<Work> fetchFollowing() throws Exception {
        // Resolve the logged-in user via /my, then read their
        // following-works page with the session cookie.
        FetchResult my = fetch(BASE + "/my");
        String userId = "";
        Matcher matcher = Pattern.compile("/users/([^/?#]+)")
                .matcher(my.finalUrl);
        if (matcher.find()) userId = matcher.group(1);
        if (userId.isEmpty()) {
            throw new IllegalStateException("not logged in");
        }
        return parseWorks(fetchHtml(
                BASE + "/users/" + userId + "/following_works"));
    }

    // ---------- work screen ----------

    private void openWork(String workId) {
        page = Page.WORK;
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        root.addView(backBar(workUrl(workId)));
        TextView loading = tv("読み込み中…", 14, GRAY, false);
        loading.setGravity(Gravity.CENTER);
        loading.setPadding(dp(24), dp(48), dp(24), dp(24));
        root.addView(loading);
        activity.setContentView(root);
        final int gen = ++generation;
        executor.execute(() -> {
            try {
                Work work = parseWork(
                        fetchHtml(workUrl(workId)), workId);
                if (work.title.isEmpty() || work.episodes.isEmpty()) {
                    throw new IllegalStateException("parse failed");
                }
                activity.runOnUiThread(() -> {
                    if (gen != generation) return;
                    showWork(work, true);
                });
            } catch (Exception e) {
                activity.runOnUiThread(() -> {
                    if (gen != generation) return;
                    toast("作品ページを表示できませんでした");
                    showWeb(workUrl(workId));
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
        LinearLayout bar = row();
        bar.setPadding(dp(8), dp(6), dp(8), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("戻る");
        back.setOnClickListener(v -> onBackPressed());
        bar.addView(back, new LinearLayout.LayoutParams(
                dp(44), ViewGroup.LayoutParams.MATCH_PARENT));
        View spacer = new View(activity);
        bar.addView(spacer, new LinearLayout.LayoutParams(
                0, dp(1), 1f));
        bar.addView(textSettingsButton(),
                new LinearLayout.LayoutParams(
                        dp(44),
                        ViewGroup.LayoutParams.MATCH_PARENT));
        TextView share = tv("↗", 20, INK, false);
        share.setGravity(Gravity.CENTER);
        share.setContentDescription("共有");
        share.setOnClickListener(v -> shareUrl(webUrl));
        bar.addView(share, new LinearLayout.LayoutParams(
                dp(44), ViewGroup.LayoutParams.MATCH_PARENT));
        TextView menu = tv("⋮", 20, INK, false);
        menu.setGravity(Gravity.CENTER);
        menu.setContentDescription("Webで開く");
        menu.setOnClickListener(v -> showWeb(webUrl));
        bar.addView(menu, new LinearLayout.LayoutParams(
                dp(44), ViewGroup.LayoutParams.MATCH_PARENT));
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
        page = Page.WORK;
        bodyView = null;
        currentWork = work;
        if (fresh) recordWorkHistory(work);
        destroyWebView();
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        root.addView(backBar(workUrl(work.id)), fixedRow(52));
        root.addView(divider());

        LinearLayout content = col();
        content.setPadding(dp(16), dp(16), dp(16), dp(24));
        TextView title = tv(work.title, 21, INK, true);
        title.setLineSpacing(0, 1.3f);
        content.addView(title);
        if (!work.author.isEmpty()) {
            TextView author = tv("作者 " + work.author + " ›",
                    14, GRAY, false);
            author.setPadding(0, dp(10), 0, 0);
            if (!work.authorId.isEmpty()) {
                author.setOnClickListener(v -> showWeb(
                        BASE + "/users/" + work.authorId));
            }
            content.addView(author);
        }
        content.addView(spacedDivider());
        LinearLayout stats = row();
        if (!work.stars.isEmpty()) {
            TextView stars = tv("★" + work.stars, 22, BLUE, true);
            stats.addView(stars);
        }
        LinearLayout statMeta = col();
        statMeta.setPadding(dp(16), 0, 0, 0);
        if (!work.genre.isEmpty()) {
            statMeta.addView(tv(work.genre, 13, GRAY, false));
        }
        if (!work.meta.isEmpty()) {
            statMeta.addView(tv(work.meta, 13, GRAY, false));
        }
        stats.addView(statMeta);
        content.addView(stats);
        content.addView(spacedDivider());

        if (!work.intro.isEmpty()) {
            TextView intro = tv(work.intro, 15, INK, false);
            intro.setLineSpacing(0, 1.45f);
            intro.setMaxLines(6);
            intro.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            content.addView(intro);
            TextView expand = tv("すべて表示", 14, BLUE, true);
            expand.setGravity(Gravity.END);
            expand.setPadding(0, dp(8), 0, 0);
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
        TextView toc = tv("目次", 15, INK, true);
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
        TextView review = tv("レビュー", 15, GRAY, false);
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

        TextView count = tv(work.episodes.size() + "話",
                13, GRAY, false);
        count.setGravity(Gravity.END);
        count.setPadding(0, dp(12), 0, dp(4));
        content.addView(count);
        for (Episode episode : work.episodes) {
            LinearLayout cell = col();
            cell.setPadding(0, dp(14), 0, dp(14));
            cell.addView(tv(episode.title, 16, INK, false));
            if (!episode.date.isEmpty()) {
                TextView date = tv(episode.date, 12, FAINT, false);
                date.setPadding(0, dp(4), 0, 0);
                cell.addView(date);
            }
            cell.setOnClickListener(
                    v -> openEpisode(work.id, episode.id));
            content.addView(cell);
            content.addView(divider());
        }

        ScrollView scroll = scrollOf(content);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout actions = row();
        actions.setPadding(dp(16), dp(12), dp(16), dp(16));
        TextView read = tv("続きから読む", 16, Color.WHITE, true);
        read.setGravity(Gravity.CENTER);
        read.setBackground(rounded(BLUE_DARK, 28));
        read.setPadding(0, dp(16), 0, dp(16));
        read.setOnClickListener(v -> {
            String episodeId = savedEpisodeId(work.id);
            if (episodeId.isEmpty() && !work.episodes.isEmpty()) {
                episodeId = work.episodes.get(0).id;
            }
            if (!episodeId.isEmpty()) {
                openEpisode(work.id, episodeId);
            }
        });
        actions.addView(read, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(actions);
        activity.setContentView(root);
    }

    private View spacedDivider() {
        LinearLayout wrap = col();
        wrap.setPadding(0, dp(14), 0, dp(14));
        wrap.addView(divider());
        return wrap;
    }

    // ---------- episode screen ----------

    private void openEpisode(String workId, String episodeId) {
        page = Page.EPISODE;
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        root.addView(backBar(episodeUrl(workId, episodeId)));
        TextView loading = tv("読み込み中…", 14, GRAY, false);
        loading.setGravity(Gravity.CENTER);
        loading.setPadding(dp(24), dp(48), dp(24), dp(24));
        root.addView(loading);
        activity.setContentView(root);
        final int gen = ++generation;
        executor.execute(() -> {
            try {
                EpisodePage episode = parseEpisode(
                        fetchHtml(episodeUrl(workId, episodeId)),
                        workId, episodeId);
                if (episode.body.isEmpty()) {
                    throw new IllegalStateException("parse failed");
                }
                // Work metadata for 続きから読む.
                Work work = currentWork;
                if (work == null || !work.id.equals(workId)) {
                    try {
                        work = parseWork(
                                fetchHtml(workUrl(workId)), workId);
                    } catch (Exception ignored) {
                        work = new Work();
                        work.id = workId;
                    }
                }
                final Work resolvedWork = work;
                activity.runOnUiThread(() -> {
                    if (gen != generation) return;
                    currentWork = resolvedWork;
                    showEpisode(episode);
                });
            } catch (Exception e) {
                activity.runOnUiThread(() -> {
                    if (gen != generation) return;
                    toast("エピソードを表示できませんでした");
                    showWeb(episodeUrl(workId, episodeId));
                });
            }
        });
    }

    private void showEpisode(EpisodePage episode) {
        page = Page.EPISODE;
        currentEpisode = episode;
        destroyWebView();
        saveContinue(episode);
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        root.addView(backBar(
                episodeUrl(episode.workId, episode.episodeId)),
                fixedRow(52));

        LinearLayout content = col();
        content.setPadding(dp(20), dp(8), dp(20), dp(24));
        if (!episode.prevId.isEmpty()) {
            TextView prev = tv("前のエピソード", 13, FAINT, false);
            prev.setGravity(Gravity.CENTER);
            prev.setPadding(0, dp(4), 0, dp(16));
            prev.setOnClickListener(v -> openEpisode(
                    episode.workId, episode.prevId));
            content.addView(prev);
        }
        TextView title = tv(episode.title, 20, INK, true);
        title.setGravity(Gravity.CENTER);
        title.setLineSpacing(0, 1.35f);
        title.setPadding(0, dp(12), 0, dp(28));
        content.addView(title);
        TextView body = tv(
                episode.body, textSizeSp(), INK, false);
        body.setLineSpacing(0, lineSpacing());
        body.setTextIsSelectable(true);
        bodyView = body;
        content.addView(body);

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
            next.setOnClickListener(v -> openEpisode(
                    episode.workId, episode.nextId));
            content.addView(next, nextParams);
        }

        ScrollView scroll = scrollOf(content);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        activity.setContentView(root);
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
        if (!hasSession()) {
            showLogin();
            return;
        }
        executor.execute(() -> {
            boolean ok = postAction(episodeUrl(
                    episode.workId, episode.episodeId), "support");
            activity.runOnUiThread(() -> {
                if (ok) {
                    toast("応援しました");
                } else {
                    toast("Webページで応援してください");
                    showWeb(episodeUrl(
                            episode.workId, episode.episodeId));
                }
            });
        });
    }

    // ---------- login / web fallback ----------

    private boolean hasSession() {
        String cookie = CookieManager.getInstance().getCookie(BASE);
        return cookie != null && cookie.contains("=");
    }

    private void showLogin() {
        showWeb(LOGIN_URL, true);
    }

    private void showWeb(String url) {
        showWeb(url, false);
    }

    private void showWeb(String url, boolean login) {
        page = Page.WEB;
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        LinearLayout bar = row();
        bar.setPadding(dp(8), dp(6), dp(12), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setGravity(Gravity.CENTER);
        back.setOnClickListener(v -> onBackPressed());
        bar.addView(back, new LinearLayout.LayoutParams(
                dp(44), ViewGroup.LayoutParams.MATCH_PARENT));
        TextView title = tv(login ? "カクヨム ログイン" : "カクヨム",
                16, INK, true);
        bar.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (login) {
            TextView done = tv("完了", 15, BLUE, true);
            done.setPadding(dp(12), dp(10), dp(12), dp(10));
            done.setOnClickListener(v -> {
                listCache.remove("直近更新");
                tab = "直近更新";
                showList();
            });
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
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance()
                .setAcceptThirdPartyCookies(webView, true);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(
                    WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return uri == null
                        || !"kakuyomu.jp".equals(uri.getHost());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
                if (login && url != null
                        && url.startsWith(BASE)
                        && !url.contains("/login")) {
                    listCache.remove("直近更新");
                    tab = "直近更新";
                    toast("ログインしました");
                    showList();
                }
            }
        });
        webView.loadUrl(url);
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        activity.setContentView(root);
    }

    private void destroyWebView() {
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
    }

    // ---------- continue reading ----------

    private SharedPreferences prefs() {
        return activity.getSharedPreferences(
                "kakuyomu", Context.MODE_PRIVATE);
    }

    private JSONArray continueEntries() {
        try {
            return new JSONArray(
                    prefs().getString("continue", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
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
            if (episodeId.isEmpty() && !work.episodes.isEmpty()) {
                episodeId = work.episodes.get(0).id;
                episodeTitle = work.episodes.get(0).title;
            }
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
        prefs().edit().putString("continue", next.toString()).apply();
    }

    private void saveContinue(EpisodePage episode) {
        JSONArray old = continueEntries();
        JSONArray next = new JSONArray();
        try {
            JSONObject entry = new JSONObject();
            entry.put("workId", episode.workId);
            entry.put("workTitle", currentWork != null
                    ? currentWork.title : "");
            entry.put("episodeId", episode.episodeId);
            entry.put("episodeTitle", episode.title);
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
        prefs().edit().putString("continue", next.toString()).apply();
    }

    // ---------- network ----------

    private static final class FetchResult {
        String html = "";
        String finalUrl = "";
    }

    private String fetchHtml(String url) throws Exception {
        return fetch(url).html;
    }

    private FetchResult fetch(String url) throws Exception {
        HttpURLConnection connection = open(url);
        connection.setRequestMethod("GET");
        FetchResult result = new FetchResult();
        result.finalUrl = connection.getURL().toString();
        int code = connection.getResponseCode();
        result.finalUrl = connection.getURL().toString();
        if (code >= 400) {
            throw new IllegalStateException("HTTP " + code);
        }
        result.html = readBody(connection);
        if (result.finalUrl.contains("/login")) {
            throw new IllegalStateException("login required");
        }
        return result;
    }

    private HttpURLConnection open(String url) throws Exception {
        HttpURLConnection connection =
                (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(15000);
        connection.setRequestProperty("User-Agent", UA);
        connection.setRequestProperty("Accept-Language", "ja");
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null && !cookie.isEmpty()) {
            connection.setRequestProperty("Cookie", cookie);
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
                body.append(buffer, 0, read);
                if (body.length() > 4_000_000) break;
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

    static List<Work> parseWorks(String html) {
        Map<String, Work> works = new LinkedHashMap<>();
        Matcher anchors = Pattern.compile(
                "(?is)<a[^>]+href=\"(?:https://kakuyomu\\.jp)?"
                        + "/works/(\\d+)\"[^>]*>(.*?)</a>")
                .matcher(html);
        while (anchors.find()) {
            String id = anchors.group(1);
            String title = stripTags(anchors.group(2)).trim();
            if (title.isEmpty() || works.containsKey(id)) continue;
            // Skip navigation-ish short labels.
            if (title.length() < 2) continue;
            Work work = new Work();
            work.id = id;
            work.title = title;
            int from = Math.max(0, anchors.start() - 200);
            int to = Math.min(html.length(), anchors.end() + 2500);
            String chunk = html.substring(from, to);
            String text = stripTags(chunk);
            Matcher stars = Pattern.compile("★\\s*([\\d,]+)")
                    .matcher(text);
            if (stars.find()) work.stars = stars.group(1);
            for (String genre : GENRES) {
                if (text.contains(genre)) {
                    work.genre = genre;
                    break;
                }
            }
            Matcher author = Pattern.compile(
                    "(?is)<a[^>]+href=\"/users/([^/\"]+)\"[^>]*>"
                            + "(.*?)</a>").matcher(chunk);
            if (author.find()) {
                work.authorId = author.group(1);
                work.author = stripTags(author.group(2)).trim();
            }
            Matcher meta = Pattern.compile(
                    "(連載中|完結済|完結)\\s*([\\d,]+)\\s*話")
                    .matcher(text);
            if (meta.find()) {
                work.meta = meta.group(1) + " " + meta.group(2) + "話";
            }
            Matcher updated = Pattern.compile(
                    "(\\d{4}年\\d{1,2}月\\d{1,2}日[^<]{0,12}更新)")
                    .matcher(text);
            if (updated.find()) {
                work.meta = (work.meta.isEmpty() ? ""
                        : work.meta + "  ") + updated.group(1);
                work.updatedAt = parseDateEpoch(updated.group(1));
            }
            works.put(id, work);
            if (works.size() >= 100) break;
        }
        return new ArrayList<>(works.values());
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
        if (!author.find()) {
            author = Pattern.compile(
                    "(?is)<a[^>]+href=\"/users/([^/\"]+)\"[^>]*>"
                            + "(.*?)</a>").matcher(html);
            author.find();
        }
        if (author.groupCount() >= 2 && author.start() >= 0) {
            try {
                work.authorId = author.group(1);
                work.author = stripTags(author.group(2)).trim();
            } catch (IllegalStateException ignored) {
            }
        }
        String text = stripTags(html);
        Matcher stars = Pattern.compile("★\\s*([\\d,]+)").matcher(text);
        if (stars.find()) work.stars = stars.group(1);
        for (String genre : GENRES) {
            if (text.contains(genre)) {
                work.genre = genre;
                break;
            }
        }
        Matcher meta = Pattern.compile(
                "(連載中|完結済|完結)\\s*([\\d,]+)\\s*話").matcher(text);
        if (meta.find()) {
            work.meta = meta.group(1) + " " + meta.group(2) + "話";
        }
        work.following = text.contains("フォロー中")
                && !text.contains("フォローする");
        work.intro = introduction(html);
        if (work.intro.isEmpty()) {
            work.intro = metaContent(html, "og:description");
        }
        Map<String, Episode> episodes = new LinkedHashMap<>();
        Matcher anchors = Pattern.compile(
                "(?is)<a[^>]+href=\"(?:https://kakuyomu\\.jp)?/works/"
                        + Pattern.quote(workId)
                        + "/episodes/(\\d+)\"[^>]*>(.*?)</a>")
                .matcher(html);
        while (anchors.find()) {
            String title = stripTags(anchors.group(2)).trim();
            if (title.isEmpty()
                    || episodes.containsKey(anchors.group(1))) {
                continue;
            }
            Episode episode = new Episode();
            episode.id = anchors.group(1);
            episode.title = title;
            int to = Math.min(html.length(), anchors.end() + 400);
            Matcher date = Pattern.compile(
                    "(\\d{4}/\\d{1,2}/\\d{1,2}|"
                            + "\\d{4}年\\d{1,2}月\\d{1,2}日)")
                    .matcher(stripTags(
                            html.substring(anchors.end(), to)));
            if (date.find()) episode.date = date.group(1);
            episodes.put(episode.id, episode);
        }
        work.episodes.addAll(episodes.values());
        // Newest episode date doubles as the work's update time
        // for 直近更新 ordering.
        for (Episode episode : work.episodes) {
            work.updatedAt = Math.max(work.updatedAt,
                    parseDateEpoch(episode.date));
        }
        Matcher updated = Pattern.compile(
                "(\\d{4}年\\d{1,2}月\\d{1,2}日[^<]{0,12}更新)")
                .matcher(text);
        if (updated.find()) {
            work.updatedAt = Math.max(work.updatedAt,
                    parseDateEpoch(updated.group(1)));
        }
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
        Matcher h1 = Pattern.compile("(?is)<h1[^>]*>(.*?)</h1>")
                .matcher(html);
        if (h1.find()) {
            episode.title = stripTags(h1.group(1)).trim();
        }
        if (episode.title.isEmpty()) {
            episode.title = metaContent(html, "og:title")
                    .replaceAll("\\s*-\\s*カクヨム$", "").trim();
        }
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
            if (label.contains("前のエピソード")
                    || label.contains("前へ")) {
                episode.prevId = nav.group(1);
                episode.prevTitle = label
                        .replace("前のエピソード", "").trim();
            } else if (label.contains("次のエピソード")
                    || label.contains("次へ")) {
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
