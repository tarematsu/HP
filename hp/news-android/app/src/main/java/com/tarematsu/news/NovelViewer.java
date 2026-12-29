package com.tarematsu.news;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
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

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

/**
 * 小説 viewer inside the XXX tab: ノクターンノベルズ
 * (noc.syosetu.com) with a native layout modelled on the
 * カクヨム tab. ランキング is the axis (default entrance,
 * 日間/週間/月間/総合 period chips); 検索 / 直近更新 /
 * 閲覧履歴 are auxiliary. Work metadata comes from the
 * official なろうR18小説API (nocgenre=1); 目次 and 本文 are
 * parsed from novel18.syosetu.com HTML. Reading needs no
 * login; the age gate is confirmed by the user once and the
 * over18 cookie stays in the device cookie store. A WebView
 * fallback (↗) covers layout changes and any login the user
 * wants to do themselves; navigation there is restricted to
 * syosetu domains and nothing is shown in settings.
 * History (しおり) and the ranking cache are device-local
 * and stored AES-GCM encrypted with an Android Keystore key
 * (same scheme as the mail app password, separate alias);
 * read episodes are gray in the 目次 with a blue dot on the
 * bookmark episode. Only the over18 flag, text settings and
 * cache timestamps stay plaintext.
 */
final class NovelViewer {
    private static final String API =
            Routes.novelApi();
    private static final String WORK_BASE =
            Routes.novelWorkBase();
    private static final String UA =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";
    private static final String PREFS = "novel_viewer";
    private static final String KEYSTORE_ALIAS = "kurashi-novel";
    private static final long RANKING_FRESH_MS = 3L * 60 * 60 * 1000;

    private static final int BG = Color.rgb(18, 18, 20);
    private static final int BG2 = Color.rgb(32, 32, 36);
    private static final int INK = Color.rgb(242, 244, 247);
    private static final int GRAY = Color.rgb(154, 163, 175);
    private static final int FAINT = Color.rgb(110, 119, 130);
    private static final int BORDER = Color.rgb(52, 56, 64);
    private static final int BLUE = Color.rgb(66, 165, 245);
    private static final int BLUE_DARK = Color.rgb(33, 120, 200);
    private static final int ACCENT = Color.rgb(236, 64, 122);

    // ランキング leftmost (the axis), then 検索 / 直近更新 /
    // 閲覧履歴; horizontal swipe walks this order and
    // clamps at both ends, same manners as カクヨム.
    private static final String[] ENTRANCES =
            {"ランキング", "検索", "直近更新", "閲覧履歴"};

    /** Swipe destination entrance, or -1 when clamped. */
    static int entranceAfterSwipe(int current, int direction) {
        int target = current + direction;
        return target < 0 || target >= ENTRANCES.length
                ? -1 : target;
    }
    private static final String[] PERIOD_LABELS =
            {"日間", "週間", "月間", "総合"};
    private static final String[] PERIOD_ORDERS =
            {"dailypoint", "weeklypoint", "monthlypoint", "hyoka"};

    static final class Work {
        String ncode = "";
        String title = "";
        String writer = "";
        String story = "";
        String keyword = "";
        String firstup = "";
        String lastup = "";
        int novelType;
        int end;
        int allNo;
        long length;
        long globalPoint;
        long dailyPoint;
        long weeklyPoint;
        long monthlyPoint;
        long fav;

        String statusLabel() {
            if (novelType == 2) return "短編";
            return end == 0 ? "完結済" : "連載中";
        }

        long pointFor(String order) {
            if ("dailypoint".equals(order)) return dailyPoint;
            if ("weeklypoint".equals(order)) return weeklyPoint;
            if ("monthlypoint".equals(order)) return monthlyPoint;
            return globalPoint;
        }
    }

    static final class Episode {
        int no;
        String title = "";
        String date = "";
    }

    private static final class EpisodeText {
        final String title;
        final String body;

        EpisodeText(String title, String body) {
            this.title = title;
            this.body = body;
        }
    }

    // In-memory only LRU caches for instant re-display while
    // a background refresh runs. Never persisted: titles and
    // body text stay out of device storage (history/ranking
    // remain the only stored data, encrypted as before).
    private static final int TOC_CACHE_MAX = 20;
    private static final int EPISODE_CACHE_MAX = 30;

    private final Map<String, List<Episode>> tocCache =
            new LinkedHashMap<String, List<Episode>>(
                    32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(
                        Map.Entry<String, List<Episode>> eldest) {
                    return size() > TOC_CACHE_MAX;
                }
            };
    private final Map<String, EpisodeText> episodeCache =
            new LinkedHashMap<String, EpisodeText>(
                    48, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(
                        Map.Entry<String, EpisodeText> eldest) {
                    return size() > EPISODE_CACHE_MAX;
                }
            };

    private static String tocKey(Work work) {
        return work == null || work.ncode.isEmpty() ? null
                : work.ncode.toLowerCase(Locale.ROOT);
    }

    private static String episodeKey(Work work, int episodeNo) {
        String key = tocKey(work);
        return key == null ? null : key + "/" + episodeNo;
    }

    private final Activity activity;
    private final SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    private FrameLayout root;
    private LinearLayout column;
    private LinearLayout header;
    private TextView headerBack;
    private TextView headerTitle;
    private LinearLayout entranceRow;
    private HorizontalScrollView periodScroll;
    private LinearLayout periodRow;
    private SwipeScrollView scroll;
    private LinearLayout content;
    private WebView webFallback;

    private int entrance; // 0 ranking (axis), 1 search, 2 recent, 3 history
    private int period = 1; // 週間 default
    private String searchQuery = "";
    private List<Work> searchWorks = new ArrayList<>();
    private boolean searchHasResults;
    private String displayedListKey;
    private List<Work> works = new ArrayList<>();
    // Ranking lists already decrypted+parsed this session:
    // entrance switches used to redo the UI-thread decrypt
    // and JSON parse of 100 works every time.
    private final java.util.Map<String, List<Work>>
            rankingMemory = new java.util.HashMap<>();
    private long recentFetchedAt = 0;
    private String recentNcodesKey = "";
    private Work currentWork;
    private List<Episode> episodes = new ArrayList<>();
    private int currentEpisodeNo;
    private int screen; // 0 list, 1 work, 2 episode
    private int generation;
    private int contentGeneration;
    // Fetch stamps for the 目次/body caches: inside the
    // TTL a revisit renders the cache only instead of
    // refetching and rebuilding the whole page. ↻ passes
    // force and always refetches.
    private final Map<String, Long> tocFetchedAt =
            new java.util.HashMap<>();
    private final Map<String, Long> episodeFetchedAt =
            new java.util.HashMap<>();
    // Decrypted history, held after the first read:
    // entrance renders asked for it repeatedly and each
    // ask re-decrypted + re-parsed up to 200 entries on
    // the UI thread. recordHistory replaces the copy.
    private List<JSONObject> historyCache;
    private boolean destroyed;

    NovelViewer(Activity activity) {
        this.activity = activity;
        this.prefs = activity.getSharedPreferences(
                PREFS, Activity.MODE_PRIVATE);
    }

    // ---- encrypted device-local storage ----
    // History and ranking cache hold work titles/keywords, so
    // they are stored AES-GCM encrypted under a Keystore key
    // (KeystoreCrypto, same scheme as the mail app password)
    // as "<key>Enc". Pre-encryption plaintext under "<key>"
    // is migrated on first read and removed; new writes never
    // fall back to plaintext.

    interface Encryptor extends KeystoreCrypto.Encryptor {}

    private static final Encryptor CRYPTO = new Encryptor() {
        @Override
        public String encrypt(String plain) throws Exception {
            return KeystoreCrypto.encrypt(KEYSTORE_ALIAS, plain);
        }

        @Override
        public String decrypt(String encoded) throws Exception {
            return KeystoreCrypto.decrypt(KEYSTORE_ALIAS, encoded);
        }
    };

    static String loadSecret(SharedPreferences prefs, String key,
            Encryptor crypto) {
        return KeystoreCrypto.loadSecret(prefs, key, crypto);
    }

    static boolean saveSecret(SharedPreferences prefs, String key,
            String plain, Encryptor crypto) {
        return KeystoreCrypto.saveSecret(prefs, key, plain, crypto);
    }

    /**
     * Erase pre-encryption plaintext at app launch, even if
     * the novel viewer is never opened again. No-op when
     * nothing legacy is stored.
     */
    static void migrateLegacyStorage(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(
                PREFS, Context.MODE_PRIVATE);
        if (!prefs.contains("history")
                && !prefs.contains("ranking_" + PERIOD_ORDERS[0])
                && !prefs.contains("ranking_" + PERIOD_ORDERS[1])
                && !prefs.contains("ranking_" + PERIOD_ORDERS[2])
                && !prefs.contains("ranking_" + PERIOD_ORDERS[3])) {
            return;
        }
        loadSecret(prefs, "history", CRYPTO);
        for (String order : PERIOD_ORDERS) {
            loadSecret(prefs, "ranking_" + order, CRYPTO);
        }
    }

    View root() {
        if (root == null) build();
        return root;
    }

    void show() {
        root();
        if (!over18()) {
            renderAgeGate();
            return;
        }
        ensureOver18Cookie();
        if (screen == 0) loadEntrance(false);
    }

    void destroy() {
        destroyed = true;
        generation++;
        tocCache.clear();
        episodeCache.clear();
        closeWebFallback();
        io.shutdownNow();
    }

    /** @return true when consumed inside the novel viewer. */
    boolean onBackPressed() {
        if (webFallback != null) {
            closeWebFallback();
            return true;
        }
        if (screen == 2) {
            openWork(currentWork, false);
            return true;
        }
        if (screen == 1) {
            currentWork = null;
            // loadEntrance sees screen == 1 and starts the
            // list at the top instead of keeping the work
            // page's scroll position.
            loadEntrance(false);
            return true;
        }
        return false;
    }

    // ---- chrome ----

    private void build() {
        root = new FrameLayout(activity);
        root.setBackgroundColor(BG);
        column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        root.addView(column, match());

        header = new LinearLayout(activity);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(8), dp(6), dp(8), dp(6));
        headerBack = headerButton("←");
        headerBack.setOnClickListener(v -> onBackPressed());
        header.addView(headerBack);
        headerTitle = new TextView(activity);
        headerTitle.setText("ノクターンノベル");
        headerTitle.setTextSize(17);
        headerTitle.setTypeface(Typeface.DEFAULT_BOLD);
        headerTitle.setTextColor(INK);
        headerTitle.setGravity(Gravity.CENTER);
        headerTitle.setSingleLine(true);
        headerTitle.setEllipsize(TextUtils.TruncateAt.END);
        header.addView(headerTitle, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView aa = headerButton("Aa");
        aa.setOnClickListener(v -> showTextSettings());
        header.addView(aa);
        TextView refresh = headerButton("↻");
        refresh.setOnClickListener(v -> {
            if (screen == 0) loadEntrance(true);
            else if (screen == 1 && currentWork != null) {
                openWork(currentWork, true);
            } else if (screen == 2 && currentWork != null) {
                openEpisode(currentWork, currentEpisodeNo,
                        true);
            }
        });
        header.addView(refresh);
        column.addView(header);

        entranceRow = new LinearLayout(activity);
        entranceRow.setOrientation(LinearLayout.HORIZONTAL);
        column.addView(entranceRow);

        periodScroll = new HorizontalScrollView(activity);
        periodScroll.setHorizontalScrollBarEnabled(false);
        periodRow = new LinearLayout(activity);
        periodRow.setOrientation(LinearLayout.HORIZONTAL);
        periodRow.setPadding(dp(8), dp(4), dp(8), dp(4));
        periodScroll.addView(periodRow);
        column.addView(periodScroll);

        scroll = new SwipeScrollView(activity);
        scroll.setFillViewport(true);
        content = new LinearLayout(activity);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(12), dp(8), dp(12), dp(72));
        scroll.addView(content, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        renderChrome();
    }

    private FrameLayout.LayoutParams match() {
        return new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private TextView headerButton(String label) {
        TextView view = new TextView(activity);
        view.setText(label);
        view.setTextSize(16);
        view.setTextColor(INK);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(10), dp(6), dp(10), dp(6));
        view.setClickable(true);
        view.setFocusable(true);
        return view;
    }

    private void renderChrome() {
        boolean list = screen == 0;
        headerBack.setVisibility(list ? View.INVISIBLE : View.VISIBLE);
        headerTitle.setText("ノクターンノベル");
        entranceRow.setVisibility(list ? View.VISIBLE : View.GONE);
        periodScroll.setVisibility(
                list && entrance == 0 ? View.VISIBLE : View.GONE);
        entranceRow.removeAllViews();
        for (int i = 0; i < ENTRANCES.length; i++) {
            final int index = i;
            TextView tab = new TextView(activity);
            tab.setText(ENTRANCES[i]);
            tab.setTextSize(14);
            tab.setGravity(Gravity.CENTER);
            tab.setPadding(dp(4), dp(9), dp(4), dp(9));
            boolean current = index == entrance;
            tab.setTextColor(current ? BLUE : GRAY);
            tab.setTypeface(current
                    ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
            tab.setBackgroundColor(current ? BG2 : Color.TRANSPARENT);
            tab.setClickable(true);
            tab.setOnClickListener(v -> {
                if (entrance != index) {
                    entrance = index;
                    renderChrome();
                    loadEntrance(false);
                }
            });
            entranceRow.addView(tab, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        periodRow.removeAllViews();
        for (int i = 0; i < PERIOD_LABELS.length; i++) {
            final int index = i;
            TextView chip = new TextView(activity);
            chip.setText(PERIOD_LABELS[i] + "ランキング");
            chip.setTextSize(13);
            chip.setGravity(Gravity.CENTER);
            chip.setPadding(dp(12), dp(6), dp(12), dp(6));
            boolean current = index == period;
            chip.setTextColor(current ? Color.WHITE : GRAY);
            chip.setBackground(rounded(
                    current ? BLUE_DARK : BG2, dp(16)));
            chip.setClickable(true);
            chip.setOnClickListener(v -> {
                if (period != index) {
                    period = index;
                    renderChrome();
                    loadEntrance(false);
                }
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(dp(4), 0, dp(4), 0);
            periodRow.addView(chip, lp);
        }
    }

    /**
     * Scroll view with the カクヨム manners: on the list
     * screen a horizontal swipe switches the entrance
     * (ランキング / 検索 / 直近更新 / 閲覧履歴, direction
     * lock, finger-follow with damping, clamped ends);
     * on the episode screen an overscroll drag that
     * started at the very top / bottom goes to the
     * previous / next episode. Vertical scrolling always
     * delegates to ScrollView's own intercept so rows
     * stay tappable and 上下スワイプ keeps working.
     */
    private final class SwipeScrollView extends ScrollView {
        Runnable overscrollPrev;
        Runnable overscrollNext;
        private float startX;
        private float startY;
        private boolean horizontal;
        private boolean vertical;
        private boolean startedAtTop;
        private boolean startedAtBottom;
        // -1 top pull (previous), 1 bottom drag (next).
        private int overscroll;

        SwipeScrollView(Context context) {
            super(context);
        }

        private float density() {
            return activity.getResources()
                    .getDisplayMetrics().density;
        }

        private boolean tabSwipe() {
            return screen == 0
                    && over18();
        }

        private boolean prevCandidate(float dx, float dy) {
            return overscrollPrev != null && startedAtTop
                    && getScrollY() <= 0
                    && dy > 10 * density()
                    && dy >= Math.abs(dx) * 0.6f;
        }

        private boolean nextCandidate(float dx, float dy) {
            return overscrollNext != null && startedAtBottom
                    && !canScrollVertically(1)
                    && dy < -10 * density()
                    && -dy >= Math.abs(dx) * 0.6f;
        }

        private void updateOverscroll(float dy) {
            content.animate().cancel();
            content.setTranslationY(Math.max(-dp(96),
                    Math.min(dp(96), dy * 0.6f)));
        }

        private boolean releaseOverscroll(
                boolean up, float dx, float dy) {
            int direction = overscroll;
            overscroll = 0;
            boolean trigger = up && (direction < 0
                    ? KakuyomuViewer.episodeSwipePrev(
                            dx, dy, density())
                    : KakuyomuViewer.episodeSwipeNext(
                            dx, dy, density()));
            if (trigger) {
                // Navigating rebuilds the content, which
                // resets the translation in clearContent.
                if (direction < 0) overscrollPrev.run();
                else overscrollNext.run();
            } else {
                content.animate().translationY(0)
                        .setDuration(180).start();
            }
            return true;
        }

        private void recordStart(MotionEvent event) {
            startX = event.getX();
            startY = event.getY();
            horizontal = false;
            vertical = false;
            startedAtTop = getScrollY() <= 0;
            startedAtBottom = !canScrollVertically(1);
            overscroll = 0;
        }

        @Override
        public boolean onInterceptTouchEvent(
                MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    recordStart(event);
                    super.onInterceptTouchEvent(event);
                    return false;
                case MotionEvent.ACTION_POINTER_DOWN:
                    if (!horizontal) vertical = true;
                    if (overscroll != 0) {
                        releaseOverscroll(false, 0, 0);
                    }
                    return super.onInterceptTouchEvent(event);
                case MotionEvent.ACTION_MOVE: {
                    if (horizontal || overscroll != 0) {
                        return true;
                    }
                    if (vertical) {
                        return super.onInterceptTouchEvent(
                                event);
                    }
                    float dx = event.getX() - startX;
                    float dy = event.getY() - startY;
                    if (prevCandidate(dx, dy)) {
                        vertical = true;
                        overscroll = -1;
                        updateOverscroll(dy);
                        return true;
                    }
                    if (nextCandidate(dx, dy)) {
                        vertical = true;
                        overscroll = 1;
                        updateOverscroll(dy);
                        return true;
                    }
                    if (!tabSwipe()) {
                        if (KakuyomuViewer.gestureDecision(
                                dx, dy, density())
                                == KakuyomuViewer
                                        .GESTURE_VERTICAL) {
                            vertical = true;
                        }
                        return super.onInterceptTouchEvent(
                                event);
                    }
                    int decision = KakuyomuViewer
                            .gestureDecision(dx, dy, density());
                    if (decision == KakuyomuViewer
                            .GESTURE_HORIZONTAL) {
                        horizontal = true;
                        return true;
                    }
                    if (decision == KakuyomuViewer
                            .GESTURE_VERTICAL) {
                        vertical = true;
                        return super.onInterceptTouchEvent(
                                event);
                    }
                    return false;
                }
                default:
                    return super.onInterceptTouchEvent(event);
            }
        }

        @Override
        public boolean onTouchEvent(MotionEvent event) {
            if (overscroll != 0) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_MOVE: {
                        float dy = event.getY() - startY;
                        if ((overscroll < 0 && dy <= dp(8))
                                || (overscroll > 0
                                        && dy >= -dp(8))) {
                            return releaseOverscroll(
                                    false, 0, 0);
                        }
                        updateOverscroll(dy);
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        return releaseOverscroll(
                                event.getActionMasked()
                                        == MotionEvent
                                                .ACTION_UP,
                                event.getX() - startX,
                                event.getY() - startY);
                    default:
                        return true;
                }
            }
            if (!horizontal) {
                // Short lists (検索 with no query, empty /
                // loading screens) never reach a child row,
                // so run the same direction lock here.
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        recordStart(event);
                        return super.onTouchEvent(event);
                    case MotionEvent.ACTION_MOVE: {
                        float dx = event.getX() - startX;
                        float dy = event.getY() - startY;
                        if (prevCandidate(dx, dy)) {
                            vertical = true;
                            overscroll = -1;
                            updateOverscroll(dy);
                            return true;
                        }
                        if (nextCandidate(dx, dy)) {
                            vertical = true;
                            overscroll = 1;
                            updateOverscroll(dy);
                            return true;
                        }
                        if (vertical) {
                            return super.onTouchEvent(event);
                        }
                        if (!tabSwipe()) {
                            if (KakuyomuViewer
                                    .gestureDecision(
                                            dx, dy, density())
                                    == KakuyomuViewer
                                            .GESTURE_VERTICAL) {
                                vertical = true;
                            }
                            return super.onTouchEvent(event);
                        }
                        int decision = KakuyomuViewer
                                .gestureDecision(
                                        dx, dy, density());
                        if (decision == KakuyomuViewer
                                .GESTURE_VERTICAL) {
                            vertical = true;
                            return super.onTouchEvent(event);
                        }
                        if (decision != KakuyomuViewer
                                .GESTURE_HORIZONTAL) {
                            return true;
                        }
                        horizontal = true;
                        break;
                    }
                    default:
                        return super.onTouchEvent(event);
                }
            }
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_MOVE: {
                    float dx = event.getX() - startX;
                    boolean atEdge = entranceAfterSwipe(
                            entrance, dx < 0 ? 1 : -1) < 0;
                    float damped = dx * (atEdge ? 0.15f : 0.35f);
                    content.animate().cancel();
                    content.setTranslationX(Math.max(-dp(96),
                            Math.min(dp(96), damped)));
                    return true;
                }
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL: {
                    float dx = event.getX() - startX;
                    float dy = event.getY() - startY;
                    horizontal = false;
                    int target = event.getActionMasked()
                            == MotionEvent.ACTION_UP
                            && Math.abs(dx) >= dp(
                                    KakuyomuViewer
                                            .SWIPE_SWITCH_DP)
                            && Math.abs(dx)
                                    > Math.abs(dy) * 1.5f
                            ? entranceAfterSwipe(entrance,
                                    dx < 0 ? 1 : -1)
                            : -1;
                    if (target >= 0) {
                        entrance = target;
                        renderChrome();
                        loadEntrance(false);
                    } else {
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

    private GradientDrawable rounded(int color, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(radius);
        return drawable;
    }

    private int dp(int value) {
        return Math.round(value
                * activity.getResources().getDisplayMetrics().density);
    }

    private TextView text(String value, float size, int color) {
        TextView view = new TextView(activity);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
    }

    private void clearContent() {
        contentGeneration++;
        content.removeAllViews();
        content.animate().cancel();
        content.setTranslationX(0);
        content.setTranslationY(0);
        // Episode overscroll targets belong to the page
        // being replaced; renderEpisode re-arms them.
        scroll.overscrollPrev = null;
        scroll.overscrollNext = null;
        scroll.scrollTo(0, 0);
    }

    /**
     * Re-render in place (background refresh replacing what
     * is already on screen) without losing the scroll
     * position. First renders of a different entrance, work
     * or episode do not use this and start at the top.
     */
    private void renderPreservingScroll(Runnable render) {
        int y = scroll.getScrollY();
        render.run();
        if (y <= 0) return;
        int token = contentGeneration;
        // Restore after layout; the token drops the restore
        // if the user has already moved to another page.
        scroll.post(() -> {
            if (token == contentGeneration) {
                scroll.scrollTo(0, y);
            }
        });
    }

    private void showMessage(String message) {
        clearContent();
        TextView view = text(message, 14, GRAY);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(16), dp(48), dp(16), dp(48));
        content.addView(view);
    }

    // ---- age gate ----

    private void renderAgeGate() {
        screen = 0;
        renderChrome();
        clearContent();
        TextView title = text("年齢確認", 20, INK);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(48), 0, dp(12));
        content.addView(title);
        TextView body = text(
                "このページは18歳未満の方は閲覧できません。\n"
                        + "あなたは18歳以上ですか？",
                15, GRAY);
        body.setGravity(Gravity.CENTER);
        body.setLineSpacing(0, 1.5f);
        content.addView(body);
        TextView yes = actionButton("はい、18歳以上です", true);
        yes.setOnClickListener(v -> {
            prefs.edit().putBoolean("over18", true).apply();
            ensureOver18Cookie();
            loadEntrance(false);
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(dp(24), dp(32), dp(24), dp(12));
        content.addView(yes, lp);
        TextView no = actionButton("いいえ", false);
        no.setOnClickListener(v -> Toast.makeText(activity,
                "18歳未満の方は閲覧できません",
                Toast.LENGTH_SHORT).show());
        LinearLayout.LayoutParams lp2 = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp2.setMargins(dp(24), 0, dp(24), 0);
        content.addView(no, lp2);
    }

    private void ensureOver18Cookie() {
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            for (String domain : Routes.novelFallbackOrigins()) {
                cm.setCookie(domain, "over18=yes; Path=/");
            }
            cm.flush();
        } catch (RuntimeException ignored) {
        }
    }

    private TextView actionButton(String label, boolean primary) {
        TextView view = new TextView(activity);
        view.setText(label);
        view.setTextSize(primary ? 15 : 13);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(16), dp(12), dp(16), dp(12));
        view.setTextColor(primary ? Color.WHITE : GRAY);
        view.setBackground(rounded(
                primary ? BLUE_DARK : BG2, dp(24)));
        view.setClickable(true);
        view.setFocusable(true);
        return view;
    }

    // ---- entrances ----

    private void loadEntrance(boolean force) {
        if (!over18()) {
            renderAgeGate();
            return;
        }
        // Returning to / refreshing the list already on
        // screen keeps its scroll position; switching
        // entrance or period, or coming back from a work
        // page, starts at the top.
        String listKey = entrance == 0
                ? "ranking_" + PERIOD_ORDERS[period]
                : ENTRANCES[entrance];
        boolean preserveScroll = screen == 0
                && listKey.equals(displayedListKey);
        displayedListKey = listKey;
        pendingEpisodeNo = 0;
        generation++;
        screen = 0;
        renderChrome();
        if (entrance == 0) loadRanking(force, preserveScroll);
        else if (entrance == 1) renderSearch(preserveScroll);
        else if (entrance == 2) loadRecent(force, preserveScroll);
        else renderHistory(preserveScroll);
    }

    private void loadRanking(boolean force,
            boolean preserveScroll) {
        String order = PERIOD_ORDERS[period];
        String cacheKey = "ranking_" + order;
        long cachedAt = longPref(cacheKey + "_at");
        List<Work> cached = rankingMemory.get(order);
        if (cached == null) {
            cached = parseWorksJson(
                    loadSecret(prefs, cacheKey, CRYPTO));
            if (!cached.isEmpty()) {
                rankingMemory.put(order, cached);
            }
        }
        boolean shownCache = !cached.isEmpty();
        if (shownCache) {
            works = cached;
            renderWorkList(true, preserveScroll);
            if (!force && System.currentTimeMillis() - cachedAt
                    < RANKING_FRESH_MS) {
                return;
            }
        } else {
            showMessage("読み込み中…");
        }
        int gen = ++generation;
        io.execute(() -> {
            try {
                List<Work> fetched = fetchWorks(
                        "order=" + order + "&lim=100");
                if (fetched.isEmpty()) {
                    throw new IllegalStateException(
                            "empty ranking");
                }
                rankingMemory.put(order, fetched);
                if (saveSecret(prefs, cacheKey,
                        worksToJson(fetched), CRYPTO)) {
                    prefs.edit()
                            .putLong(cacheKey + "_at",
                                    System.currentTimeMillis())
                            .apply();
                }
                main.post(() -> {
                    if (destroyed || gen != generation
                            || screen != 0 || entrance != 0
                            || !order.equals(PERIOD_ORDERS[period])) {
                        return;
                    }
                    works = fetched;
                    // Background replacement of the cached
                    // list: keep wherever the user scrolled.
                    renderWorkList(true, shownCache);
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (destroyed || gen != generation) return;
                    if (!shownCache) {
                        showError("ランキングを取得できませんでした",
                                () -> loadRanking(true, false));
                    }
                });
            }
        });
    }

    private void renderSearch(boolean preserveScroll) {
        if (preserveScroll) {
            renderPreservingScroll(() -> renderSearch(false));
            return;
        }
        clearContent();
        LinearLayout row = new LinearLayout(activity);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        EditText input = new EditText(activity);
        input.setHint("タイトル・作者・キーワード");
        input.setText(searchQuery);
        input.setTextSize(15);
        input.setTextColor(INK);
        input.setHintTextColor(FAINT);
        input.setSingleLine(true);
        input.setInputType(android.text.InputType.TYPE_CLASS_TEXT
                | android.text.InputType.TYPE_TEXT_VARIATION_NORMAL);
        input.setImeHintLocales(android.os.LocaleList.forLanguageTags("ja-JP"));
        input.setImportantForAutofill(
                android.view.View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setBackground(rounded(BG2, dp(8)));
        input.setPadding(dp(12), dp(10), dp(12), dp(10));
        row.addView(input, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView button = actionButton("検索", true);
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        blp.setMargins(dp(8), 0, 0, 0);
        row.addView(button, blp);
        content.addView(row);
        LinearLayout results = new LinearLayout(activity);
        results.setOrientation(LinearLayout.VERTICAL);
        content.addView(results);
        Runnable search = () -> {
            searchQuery = input.getText().toString().trim();
            if (searchQuery.isEmpty()) return;
            // Re-search keeps the previous results on screen
            // and swaps them when the fetch lands; only the
            // first search shows 検索中….
            boolean keepResults = searchHasResults
                    && !searchWorks.isEmpty();
            if (!keepResults) {
                results.removeAllViews();
                results.addView(text("検索中…", 14, GRAY));
            }
            int gen = ++generation;
            String query = searchQuery;
            io.execute(() -> {
                try {
                    List<Work> fetched = fetchWorks("order=hyoka&lim=50"
                            + "&word=" + URLEncoder.encode(
                                    query, "UTF-8"));
                    main.post(() -> {
                        if (destroyed || gen != generation
                                || screen != 0 || entrance != 1) return;
                        searchWorks = fetched;
                        searchHasResults = true;
                        works = fetched;
                        renderPreservingScroll(
                                () -> renderRows(results, false));
                    });
                } catch (Exception e) {
                    main.post(() -> {
                        if (destroyed || gen != generation
                                || screen != 0 || entrance != 1) return;
                        if (keepResults) {
                            // Previous results stay as they are.
                            Toast.makeText(activity,
                                    "検索できませんでした",
                                    Toast.LENGTH_SHORT).show();
                            return;
                        }
                        results.removeAllViews();
                        results.addView(text(
                                "検索できませんでした", 14, GRAY));
                    });
                }
            });
        };
        button.setOnClickListener(v -> search.run());
        input.setOnEditorActionListener((v, actionId, event) -> {
            search.run();
            return true;
        });
        if (searchHasResults) {
            works = searchWorks;
            renderRows(results, false);
        }
    }

    private void loadRecent(boolean force,
            boolean preserveScroll) {
        List<JSONObject> history = historyEntries();
        if (history.isEmpty()) {
            showMessage("閲覧履歴がまだありません");
            return;
        }
        // Cache-first: show history rows immediately, then
        // refresh metadata (unread counts) in the background.
        works = worksFromHistory(history);
        if (works.isEmpty()) {
            showMessage("閲覧履歴がまだありません");
            return;
        }
        renderWorkList(false, preserveScroll);
        List<String> ncodes = new ArrayList<>();
        for (JSONObject entry : history) {
            if (entry.optBoolean("blNg")) continue;
            ncodes.add(entry.optString("ncode"));
            if (ncodes.size() >= 50) break;
        }
        // Opening the entrance used to refetch metadata for
        // up to 50 works every single time. Unread counts
        // do not move that fast: reuse the last fetch for
        // 30 minutes (pull-to-refresh passes force).
        String ncodesKey = String.join("-", ncodes);
        if (!force && ncodesKey.equals(recentNcodesKey)
                && System.currentTimeMillis() - recentFetchedAt
                        < 30L * 60 * 1000) {
            return;
        }
        int gen = ++generation;
        io.execute(() -> {
            try {
                List<Work> fetched = fetchWorks("lim=50&ncode="
                        + String.join("-", ncodes));
                Map<String, Work> byNcode = new LinkedHashMap<>();
                for (Work work : fetched) {
                    byNcode.put(work.ncode, work);
                }
                List<Work> merged = new ArrayList<>();
                for (JSONObject entry : history) {
                    Work work = byNcode.get(entry.optString("ncode"));
                    if (work != null) merged.add(work);
                }
                merged.sort((a, b) ->
                        b.lastup.compareTo(a.lastup));
                main.post(() -> {
                    if (destroyed || gen != generation
                            || screen != 0 || entrance != 2) return;
                    recentFetchedAt =
                            System.currentTimeMillis();
                    recentNcodesKey = ncodesKey;
                    // Same works, same unread counts: the
                    // history rows already on screen are
                    // identical, skip the full re-render.
                    if (sameWorkList(works, merged)) return;
                    works = merged;
                    renderWorkList(false, true);
                });
            } catch (Exception ignored) {
                // History rows already shown.
            }
        });
    }

    private void renderHistory(boolean preserveScroll) {
        works = worksFromHistory(historyEntries());
        if (works.isEmpty()) {
            showMessage("閲覧履歴がまだありません");
            return;
        }
        renderWorkList(false, preserveScroll);
    }

    private static boolean sameWorkList(List<Work> a,
            List<Work> b) {
        if (a.size() != b.size()) return false;
        for (int i = 0; i < a.size(); i++) {
            Work x = a.get(i);
            Work y = b.get(i);
            if (!x.ncode.equals(y.ncode) || x.allNo != y.allNo
                    || !x.lastup.equals(y.lastup)
                    || !x.title.equals(y.title)) {
                return false;
            }
        }
        return true;
    }

    static List<Work> worksFromHistory(
            List<JSONObject> history) {
        List<Work> list = new ArrayList<>();
        for (JSONObject entry : history) {
            // BL works are erased from every entrance,
            // history included. Entries recorded before
            // the blNg flag existed carry no keyword /
            // story either, so they stay until the
            // recent-updates metadata fetch (filtered in
            // parseWorksJson) or a re-read stamps them.
            if (entry.optBoolean("blNg")
                    || containsBlWord(
                            entry.optString("keyword"))
                    || containsBlWord(
                            entry.optString("story"))) {
                continue;
            }
            Work work = new Work();
            work.ncode = entry.optString("ncode");
            work.title = entry.optString("title");
            work.writer = entry.optString("writer");
            work.allNo = entry.optInt("allNo");
            work.lastup = entry.optString("lastup");
            list.add(work);
        }
        return list;
    }

    private void showError(String message, Runnable retry) {
        clearContent();
        TextView view = text(message, 14, GRAY);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(16), dp(48), dp(16), dp(16));
        content.addView(view);
        TextView button = actionButton("再試行する", true);
        button.setOnClickListener(v -> retry.run());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.CENTER_HORIZONTAL;
        content.addView(button, lp);
    }

    private void renderWorkList(boolean ranking,
            boolean preserveScroll) {
        if (preserveScroll) {
            renderPreservingScroll(
                    () -> renderWorkList(ranking, false));
            return;
        }
        clearContent();
        if (works.isEmpty()) {
            showMessage("作品がありません");
            return;
        }
        renderRows(content, ranking);
    }

    private void renderRows(LinearLayout parent, boolean ranking) {
        parent.removeAllViews();
        Map<String, JSONObject> history = historyByNcode();
        String order = PERIOD_ORDERS[period];
        for (int i = 0; i < works.size(); i++) {
            Work work = works.get(i);
            LinearLayout row = new LinearLayout(activity);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setPadding(dp(4), dp(10), dp(4), dp(10));
            if (ranking) {
                TextView rank = text(String.valueOf(i + 1), 15,
                        i < 3 ? ACCENT : GRAY);
                rank.setTypeface(Typeface.DEFAULT_BOLD);
                rank.setGravity(Gravity.CENTER);
                rank.setMinWidth(dp(36));
                row.addView(rank);
            }
            LinearLayout body = new LinearLayout(activity);
            body.setOrientation(LinearLayout.VERTICAL);
            TextView title = text(work.title, 15, INK);
            title.setMaxLines(2);
            title.setEllipsize(TextUtils.TruncateAt.END);
            body.addView(title);
            StringBuilder meta = new StringBuilder();
            if (!work.writer.isEmpty()) meta.append(work.writer);
            if (meta.length() > 0) meta.append(" ・ ");
            meta.append(work.statusLabel());
            if (work.allNo > 0) {
                meta.append(" ").append(work.allNo).append("話");
            }
            if (work.length > 0) {
                meta.append(" ・ ")
                        .append(String.format(Locale.JAPAN,
                                "%,d文字", work.length));
            }
            if (ranking) {
                meta.append(" ・ ").append(String.format(
                        Locale.JAPAN, "%,dpt", work.pointFor(order)));
            }
            JSONObject read = history.get(work.ncode);
            if (read != null) {
                int last = read.optInt("lastEpisode");
                int total = work.allNo > 0 ? work.allNo
                        : read.optInt("allNo");
                if (total > last) {
                    meta.append(" ・ 未読").append(total - last)
                            .append("話");
                } else if (last > 0) {
                    meta.append(" ・ 読了");
                }
            }
            TextView metaView = text(meta.toString(), 12, GRAY);
            metaView.setSingleLine(true);
            metaView.setEllipsize(TextUtils.TruncateAt.END);
            body.addView(metaView);
            if (!work.keyword.isEmpty()) {
                TextView keywords = text(work.keyword, 11, FAINT);
                keywords.setSingleLine(true);
                keywords.setEllipsize(TextUtils.TruncateAt.END);
                body.addView(keywords);
            }
            row.addView(body, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            if (read != null && read.optInt("lastEpisode") > 0) {
                TextView readButton = actionButton(
                        unreadOf(work, read) > 0
                                ? "続きから読む" : "読む", true);
                readButton.setTextSize(12);
                readButton.setPadding(dp(10), dp(7), dp(10), dp(7));
                readButton.setOnClickListener(v -> {
                    int last = read.optInt("lastEpisode");
                    int total = work.allNo > 0 ? work.allNo
                            : read.optInt("allNo");
                    int target = total > last ? last + 1
                            : Math.max(1, last);
                    openWorkThenEpisode(work, target);
                });
                LinearLayout.LayoutParams lp =
                        new LinearLayout.LayoutParams(
                                ViewGroup.LayoutParams.WRAP_CONTENT,
                                ViewGroup.LayoutParams.WRAP_CONTENT);
                lp.gravity = Gravity.CENTER_VERTICAL;
                lp.setMargins(dp(8), 0, 0, 0);
                row.addView(readButton, lp);
            }
            row.setClickable(true);
            row.setOnClickListener(v -> openWork(work, false));
            parent.addView(row);
            View divider = new View(activity);
            divider.setBackgroundColor(BORDER);
            parent.addView(divider, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 1));
        }
    }

    private int unreadOf(Work work, JSONObject read) {
        int total = work.allNo > 0 ? work.allNo
                : read.optInt("allNo");
        return Math.max(0, total - read.optInt("lastEpisode"));
    }

    // ---- work page ----

    private int pendingEpisodeNo;

    private void openWorkThenEpisode(Work work, int episodeNo) {
        // Set the pending target before opening so a cached
        // 目次 can jump straight to the episode; without a
        // cache the jump happens in the fetch completion.
        pendingEpisodeNo = episodeNo;
        openWorkPage(work, false);
    }

    private void openWork(Work work, boolean force) {
        pendingEpisodeNo = 0;
        openWorkPage(work, force);
    }

    private void openWorkPage(Work work, boolean force) {
        if (work == null) {
            pendingEpisodeNo = 0;
            return;
        }
        // Re-opening the work page already on screen (↻)
        // keeps the scroll position; arriving from the list
        // or an episode starts at the top.
        boolean sameWorkPage = screen == 1
                && currentWork != null
                && work.ncode.equalsIgnoreCase(currentWork.ncode);
        currentWork = work;
        screen = 1;
        renderChrome();
        String key = tocKey(work);
        List<Episode> cached = key != null
                ? tocCache.get(key) : null;
        boolean shownCache = cached != null;
        // Captured before a possible pending jump so
        // openEpisode's generation bump marks this fetch as
        // background-only (cache update, no re-render).
        int gen = ++generation;
        if (shownCache) {
            episodes = new ArrayList<>(cached);
            if (pendingEpisodeNo > 0) {
                // Jump now; consuming the target (and the
                // generation bump in openEpisode) keeps the
                // background fetch from opening it again.
                int target = pendingEpisodeNo;
                pendingEpisodeNo = 0;
                openEpisode(work, target);
            } else if (sameWorkPage) {
                renderPreservingScroll(
                        () -> renderWorkPage(work));
            } else {
                renderWorkPage(work);
            }
        } else {
            clearContent();
            renderWorkHeader(work);
            TextView loading = text("目次を読み込み中…", 14, GRAY);
            loading.setPadding(0, dp(24), 0, 0);
            content.addView(loading);
        }
        if (shownCache && !force
                && KakuyomuViewer.pageCacheFresh(
                        System.currentTimeMillis(),
                        tocFetchedAt.getOrDefault(key, 0L))) {
            return;
        }
        io.execute(() -> {
            if (gen != generation && !shownCache) return;
            try {
                // Refresh metadata + fetch 目次 HTML in parallel
                // would need two threads; sequential is fine:
                // metadata is small, 目次 is the long pole.
                Work fresh = work;
                try {
                    List<Work> fetched = fetchWorks(
                            "lim=1&ncode=" + work.ncode);
                    if (!fetched.isEmpty()) fresh = fetched.get(0);
                } catch (Exception ignored) {
                }
                String html = fetchHtml(
                        WORK_BASE + work.ncode.toLowerCase(
                                Locale.ROOT) + "/");
                List<Episode> parsed = parseToc(html);
                Work result = fresh;
                main.post(() -> {
                    if (destroyed) return;
                    // Cache even if the user already jumped
                    // to an episode or moved on; the io
                    // executor is single-threaded, so posts
                    // cannot land out of fetch order.
                    // An empty parse (layout change) must
                    // not overwrite a readable cached 目次;
                    // empty is only cached for 短編, whose
                    // cache is empty or absent to begin with.
                    boolean emptyParseOverCache = shownCache
                            && parsed.isEmpty()
                            && !cached.isEmpty();
                    if (key != null && !emptyParseOverCache) {
                        tocCache.put(key,
                                new ArrayList<>(parsed));
                        tocFetchedAt.put(key,
                                System.currentTimeMillis());
                    }
                    if (gen != generation
                            || screen != 1
                            || currentWork == null
                            || !currentWork.ncode.equals(
                                    result.ncode)
                            || emptyParseOverCache) {
                        return;
                    }
                    currentWork = result;
                    episodes = parsed;
                    renderChrome();
                    if (pendingEpisodeNo > 0) {
                        int target = pendingEpisodeNo;
                        pendingEpisodeNo = 0;
                        openEpisode(result, target);
                        return;
                    }
                    if (shownCache) {
                        // Swap in the fresh 目次 where the
                        // user is currently reading.
                        renderPreservingScroll(
                                () -> renderWorkPage(result));
                    } else {
                        renderWorkPage(result);
                    }
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (destroyed || gen != generation) return;
                    pendingEpisodeNo = 0;
                    // Cached 目次 stays on screen; only a
                    // cache miss becomes an error page.
                    if (shownCache || screen != 1
                            || currentWork == null
                            || !currentWork.ncode.equals(
                                    work.ncode)) {
                        return;
                    }
                    clearContent();
                    renderWorkHeader(work);
                    TextView error = text(
                            "目次を取得できませんでした", 14, GRAY);
                    error.setPadding(0, dp(24), 0, dp(12));
                    content.addView(error);
                    TextView web = actionButton(
                            "Webで開く", true);
                    web.setOnClickListener(v -> openWebFallback(
                            WORK_BASE + work.ncode.toLowerCase(
                                    Locale.ROOT) + "/"));
                    content.addView(web);
                });
            }
        });
    }

    private void renderWorkHeader(Work work) {
        TextView title = text(work.title, 19, INK);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setLineSpacing(0, 1.3f);
        content.addView(title);
        if (!work.writer.isEmpty()) {
            TextView writer = text("作者 " + work.writer, 13, GRAY);
            writer.setPadding(0, dp(6), 0, 0);
            content.addView(writer);
        }
        StringBuilder meta = new StringBuilder();
        meta.append(work.statusLabel());
        if (work.allNo > 0) {
            meta.append(" ").append(work.allNo).append("話");
        }
        if (work.length > 0) {
            meta.append(" ・ ").append(String.format(Locale.JAPAN,
                    "%,d文字", work.length));
        }
        if (work.globalPoint > 0) {
            meta.append(" ・ 総合").append(String.format(
                    Locale.JAPAN, "%,dpt", work.globalPoint));
        }
        if (work.fav > 0) {
            meta.append(" ・ ブックマーク").append(String.format(
                    Locale.JAPAN, "%,d", work.fav));
        }
        TextView metaView = text(meta.toString(), 12, GRAY);
        metaView.setPadding(0, dp(8), 0, 0);
        content.addView(metaView);
        if (!work.keyword.isEmpty()) {
            TextView keywords = text(work.keyword, 12, BLUE);
            keywords.setPadding(0, dp(6), 0, 0);
            keywords.setLineSpacing(0, 1.4f);
            content.addView(keywords);
        }
        if (!work.story.isEmpty()) {
            TextView story = text(work.story, 14, INK);
            story.setPadding(0, dp(14), 0, 0);
            story.setLineSpacing(0, 1.6f);
            content.addView(story);
        }
    }

    private void renderWorkPage(Work work) {
        clearContent();
        renderWorkHeader(work);
        JSONObject read = historyByNcode().get(work.ncode);
        int bookmark = read != null
                ? read.optInt("lastEpisode") : 0;
        int total = episodes.isEmpty() ? work.allNo
                : episodes.size();
        // Read buttons: 続きから読む is the hero; 最初から読む
        // is small and faint beside it. Unread works get only
        // 最初から読む.
        LinearLayout buttons = new LinearLayout(activity);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setGravity(Gravity.CENTER_VERTICAL);
        buttons.setPadding(0, dp(20), 0, dp(4));
        if (bookmark > 0) {
            TextView first = text("最初から読む", 13, FAINT);
            first.setPadding(dp(4), dp(10), dp(12), dp(10));
            first.setClickable(true);
            first.setOnClickListener(v -> openEpisode(work, 1));
            buttons.addView(first);
            int target = total > bookmark ? bookmark + 1
                    : Math.max(1, bookmark);
            TextView cont = actionButton("続きから読む", true);
            cont.setOnClickListener(
                    v -> openEpisode(work, target));
            buttons.addView(cont, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        } else {
            TextView first = actionButton("最初から読む", true);
            first.setOnClickListener(v -> openEpisode(work, 1));
            buttons.addView(first, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        content.addView(buttons);

        StringBuilder tocMeta = new StringBuilder();
        tocMeta.append(total).append("話");
        if (!work.firstup.isEmpty()) {
            tocMeta.append("　連載開始 ")
                    .append(dateOnly(work.firstup));
        }
        if (!work.lastup.isEmpty()) {
            tocMeta.append("　更新 ")
                    .append(dateOnly(work.lastup));
        }
        TextView tocTitle = text("目次", 15, INK);
        tocTitle.setTypeface(Typeface.DEFAULT_BOLD);
        tocTitle.setPadding(0, dp(20), 0, dp(2));
        content.addView(tocTitle);
        TextView tocMetaView = text(tocMeta.toString(), 12, GRAY);
        tocMetaView.setPadding(0, 0, 0, dp(6));
        content.addView(tocMetaView);

        if (episodes.isEmpty()) {
            // 短編 or parse miss: single-episode read.
            TextView readButton = actionButton("本文を読む", true);
            readButton.setOnClickListener(
                    v -> openEpisode(work, 1));
            content.addView(readButton);
            return;
        }
        for (Episode episode : episodes) {
            LinearLayout row = new LinearLayout(activity);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(2), dp(11), dp(2), dp(11));
            boolean readEpisode = bookmark > 0
                    && episode.no <= bookmark;
            TextView title = text(episode.title, 15,
                    readEpisode ? FAINT : INK);
            title.setMaxLines(2);
            title.setEllipsize(TextUtils.TruncateAt.END);
            row.addView(title, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            if (episode.no == bookmark) {
                TextView dot = text("●", 10, BLUE);
                dot.setPadding(dp(8), 0, 0, 0);
                row.addView(dot);
            }
            row.setClickable(true);
            row.setOnClickListener(
                    v -> openEpisode(work, episode.no));
            content.addView(row);
            View divider = new View(activity);
            divider.setBackgroundColor(BORDER);
            content.addView(divider, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 1));
        }
    }

    private String dateOnly(String value) {
        return value.length() >= 10
                ? value.substring(0, 10).replace('-', '/')
                : value;
    }

    // ---- episode page ----

    private void openEpisode(Work work, int episodeNo) {
        openEpisode(work, episodeNo, false);
    }

    private void openEpisode(Work work, int episodeNo,
            boolean force) {
        if (work == null || episodeNo < 1) return;
        pendingEpisodeNo = 0;
        // Re-opening the episode already on screen (↻ or a
        // text-settings change) keeps the scroll position;
        // a different episode starts at the top.
        boolean sameEpisode = screen == 2
                && currentWork != null
                && work.ncode.equalsIgnoreCase(currentWork.ncode)
                && currentEpisodeNo == episodeNo;
        currentWork = work;
        currentEpisodeNo = episodeNo;
        screen = 2;
        renderChrome();
        String key = episodeKey(work, episodeNo);
        EpisodeText cached = key != null
                ? episodeCache.get(key) : null;
        boolean shownCache = cached != null;
        // History is recorded once: at cache display when
        // there is one (the read counts even if the refresh
        // then fails), otherwise when the fetch lands.
        boolean[] recorded = {false};
        if (shownCache) {
            recordHistory(work, episodeNo);
            recorded[0] = true;
            if (sameEpisode) {
                renderPreservingScroll(() -> renderEpisode(
                        work, episodeNo,
                        cached.title, cached.body));
            } else {
                renderEpisode(work, episodeNo,
                        cached.title, cached.body);
            }
        } else {
            showMessage("読み込み中…");
        }
        if (shownCache && !force
                && KakuyomuViewer.pageCacheFresh(
                        System.currentTimeMillis(),
                        episodeFetchedAt.getOrDefault(key, 0L))) {
            return;
        }
        int gen = ++generation;
        String url = WORK_BASE + work.ncode.toLowerCase(Locale.ROOT)
                + "/" + episodeNo + "/";
        io.execute(() -> {
            if (gen != generation) return;
            try {
                String html = fetchHtml(url);
                String[] parsed = parseEpisode(html);
                main.post(() -> {
                    if (destroyed) return;
                    if (key != null && !parsed[1].isEmpty()) {
                        episodeCache.put(key, new EpisodeText(
                                parsed[0], parsed[1]));
                        episodeFetchedAt.put(key,
                                System.currentTimeMillis());
                    }
                    if (gen != generation || screen != 2
                            || currentWork == null
                            || !currentWork.ncode.equals(
                                    work.ncode)
                            || currentEpisodeNo != episodeNo
                            // Empty parse must not replace
                            // the readable cached body.
                            || (shownCache
                                    && parsed[1].isEmpty())) {
                        return;
                    }
                    if (!recorded[0]) {
                        recordHistory(work, episodeNo);
                        recorded[0] = true;
                    }
                    if (shownCache) {
                        renderPreservingScroll(
                                () -> renderEpisode(work,
                                        episodeNo, parsed[0],
                                        parsed[1]));
                    } else {
                        renderEpisode(work, episodeNo,
                                parsed[0], parsed[1]);
                    }
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (destroyed || gen != generation) return;
                    // Cached body stays on screen; only a
                    // cache miss becomes an error page.
                    if (shownCache || screen != 2
                            || currentWork == null
                            || !currentWork.ncode.equals(
                                    work.ncode)
                            || currentEpisodeNo != episodeNo) {
                        return;
                    }
                    clearContent();
                    TextView error = text(
                            "本文を取得できませんでした", 14, GRAY);
                    error.setPadding(0, dp(24), 0, dp(12));
                    content.addView(error);
                    TextView web = actionButton("Webで開く", true);
                    web.setOnClickListener(
                            v -> openWebFallback(url));
                    content.addView(web);
                });
            }
        });
    }

    private void renderEpisode(Work work, int episodeNo,
            String title, String body) {
        clearContent();
        String episodeTitle = title;
        for (Episode episode : episodes) {
            if (episode.no == episodeNo) {
                episodeTitle = episode.title;
                break;
            }
        }
        if (episodeTitle.isEmpty()) {
            episodeTitle = "第" + episodeNo + "話";
        }
        TextView titleView = text(episodeTitle, 17, INK);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setGravity(Gravity.CENTER);
        titleView.setLineSpacing(0, 1.4f);
        titleView.setPadding(dp(8), dp(12), dp(8), dp(20));
        content.addView(titleView);
        TextView bodyView = text(body, fontSize(), INK);
        bodyView.setLineSpacing(0, lineSpacing());
        content.addView(bodyView);

        int total = episodes.isEmpty() ? work.allNo
                : episodes.size();
        boolean hasNext = total == 0 || episodeNo < total;
        LinearLayout nav = new LinearLayout(activity);
        nav.setOrientation(LinearLayout.HORIZONTAL);
        nav.setPadding(0, dp(32), 0, dp(8));
        if (episodeNo > 1) {
            TextView prev = actionButton("前の話", false);
            prev.setOnClickListener(
                    v -> openEpisode(work, episodeNo - 1));
            nav.addView(prev, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        TextView toc = actionButton("目次に戻る", false);
        toc.setOnClickListener(v -> openWork(work, false));
        LinearLayout.LayoutParams tocLp =
                new LinearLayout.LayoutParams(0,
                        ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        if (episodeNo > 1) tocLp.setMargins(dp(10), 0, 0, 0);
        nav.addView(toc, tocLp);
        content.addView(nav);
        if (hasNext) {
            // Next-episode guide panel, same style as
            // カクヨム: full-bleed gray panel with the next
            // title and a ↓ arrow; tap or the bottom
            // overscroll swipe both go to the next episode.
            String nextTitle = "";
            for (Episode episode : episodes) {
                if (episode.no == episodeNo + 1) {
                    nextTitle = episode.title;
                    break;
                }
            }
            if (nextTitle.isEmpty()) {
                nextTitle = "第" + (episodeNo + 1) + "話";
            }
            LinearLayout next = new LinearLayout(activity);
            next.setOrientation(LinearLayout.VERTICAL);
            next.setBackgroundColor(BG2);
            next.setGravity(Gravity.CENTER_HORIZONTAL);
            next.setPadding(dp(16), dp(20), dp(16), dp(20));
            LinearLayout.LayoutParams nextParams =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            nextParams.topMargin = dp(28);
            nextParams.leftMargin = -dp(12);
            nextParams.rightMargin = -dp(12);
            TextView nextLabel = text("次のエピソード", 14, GRAY);
            nextLabel.setGravity(Gravity.CENTER);
            next.addView(nextLabel);
            TextView nextTitleView = text(nextTitle, 16, GRAY);
            nextTitleView.setGravity(Gravity.CENTER);
            nextTitleView.setPadding(0, dp(6), 0, dp(10));
            next.addView(nextTitleView);
            TextView arrow = text("↓", 20, GRAY);
            arrow.setGravity(Gravity.CENTER);
            next.addView(arrow);
            next.setClickable(true);
            next.setOnClickListener(
                    v -> openEpisode(work, episodeNo + 1));
            content.addView(next, nextParams);
        }
        // Overscroll navigation, same as カクヨム: pull
        // down at the very top for the previous episode,
        // scroll-down drag at the very bottom for the next.
        scroll.overscrollPrev = episodeNo > 1
                ? () -> openEpisode(work, episodeNo - 1)
                : null;
        scroll.overscrollNext = hasNext
                ? () -> openEpisode(work, episodeNo + 1)
                : null;
    }

    // xxx-reset-v1: typed prefs getters throw
    // ClassCastException when a key holds another type
    // (old format / corruption), which made the novel
    // viewer fail to open with no recovery short of
    // wiping the app. Reads validate, clamp, and remove
    // the bad key so the next read is clean.
    private boolean over18() {
        try {
            return prefs.getBoolean("over18", false);
        } catch (ClassCastException e) {
            prefs.edit().remove("over18").apply();
            return false;
        }
    }

    private float floatPref(String key, float fallback,
            float min, float max) {
        float value;
        try {
            value = prefs.getFloat(key, fallback);
        } catch (ClassCastException e) {
            prefs.edit().remove(key).apply();
            return fallback;
        }
        if (!Float.isFinite(value)
                || value < min || value > max) {
            prefs.edit().remove(key).apply();
            return fallback;
        }
        return value;
    }

    private long longPref(String key) {
        try {
            long value = prefs.getLong(key, 0);
            if (value < 0
                    || value > System.currentTimeMillis()
                            + 86_400_000L) {
                prefs.edit().remove(key).apply();
                return 0;
            }
            return value;
        } catch (ClassCastException e) {
            prefs.edit().remove(key).apply();
            return 0;
        }
    }

    /** xxx-reset-v1: erase every novel-viewer device
     *  setting (age gate, text settings, encrypted
     *  history / ranking cache and their timestamps).
     *  The Keystore alias stays; with the ciphertext
     *  gone it decrypts nothing. */
    static void resetStoredState(Context context) {
        context.getSharedPreferences(
                PREFS, Context.MODE_PRIVATE)
                .edit().clear().commit();
    }

    private float fontSize() {
        return floatPref("fontSize", 17f, 10f, 40f);
    }

    private float lineSpacing() {
        return floatPref("lineSpacing", 1.7f, 1.0f, 3.0f);
    }

    private void showTextSettings() {
        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(24), dp(16), dp(24), dp(8));
        TextView preview = text(
                "プレビュー：本文の文字サイズと行間です。", 17, INK);
        preview.setLineSpacing(0, lineSpacing());
        box.addView(preview);
        TextView sizeLabel = text("文字サイズ", 13, GRAY);
        sizeLabel.setPadding(0, dp(16), 0, 0);
        box.addView(sizeLabel);
        SeekBar size = new SeekBar(activity);
        size.setMax(11); // 13..24sp
        size.setProgress(Math.round(fontSize()) - 13);
        box.addView(size);
        TextView spacingLabel = text("行間", 13, GRAY);
        spacingLabel.setPadding(0, dp(12), 0, 0);
        box.addView(spacingLabel);
        SeekBar spacing = new SeekBar(activity);
        spacing.setMax(10); // 1.2..2.2
        spacing.setProgress(
                Math.round((lineSpacing() - 1.2f) * 10));
        box.addView(spacing);
        SeekBar.OnSeekBarChangeListener listener =
                new SeekBar.OnSeekBarChangeListener() {
                    @Override
                    public void onProgressChanged(SeekBar bar,
                            int progress, boolean fromUser) {
                        preview.setTextSize(13 + size.getProgress());
                        preview.setLineSpacing(0,
                                1.2f + spacing.getProgress() / 10f);
                    }

                    @Override
                    public void onStartTrackingTouch(SeekBar bar) {
                    }

                    @Override
                    public void onStopTrackingTouch(SeekBar bar) {
                    }
                };
        size.setOnSeekBarChangeListener(listener);
        spacing.setOnSeekBarChangeListener(listener);
        preview.setTextSize(fontSize());
        new AlertDialog.Builder(activity)
                .setTitle("文字設定")
                .setView(box)
                .setPositiveButton("保存", (dialog, which) -> {
                    prefs.edit()
                            .putFloat("fontSize",
                                    13 + size.getProgress())
                            .putFloat("lineSpacing",
                                    1.2f + spacing.getProgress()
                                            / 10f)
                            .apply();
                    if (screen == 2 && currentWork != null) {
                        openEpisode(currentWork, currentEpisodeNo);
                    }
                })
                .setNegativeButton("キャンセル", null)
                .show();
    }

    // ---- history (device-local しおり) ----

    private List<JSONObject> historyEntries() {
        if (historyCache != null) {
            return new ArrayList<>(historyCache);
        }
        List<JSONObject> list = new ArrayList<>();
        try {
            String stored = loadSecret(prefs, "history", CRYPTO);
            JSONArray array = new JSONArray(
                    stored.isEmpty() ? "[]" : stored);
            for (int i = 0; i < array.length(); i++) {
                list.add(array.getJSONObject(i));
            }
        } catch (Exception ignored) {
        }
        historyCache = list;
        return new ArrayList<>(list);
    }

    private Map<String, JSONObject> historyByNcode() {
        Map<String, JSONObject> map = new LinkedHashMap<>();
        for (JSONObject entry : historyEntries()) {
            map.put(entry.optString("ncode"), entry);
        }
        return map;
    }

    private void recordHistory(Work work, int episodeNo) {
        List<JSONObject> entries = historyEntries();
        JSONObject existing = null;
        for (JSONObject entry : entries) {
            if (work.ncode.equals(entry.optString("ncode"))) {
                existing = entry;
                break;
            }
        }
        try {
            if (existing == null) {
                existing = new JSONObject();
                existing.put("ncode", work.ncode);
                entries.add(0, existing);
            } else {
                entries.remove(existing);
                entries.add(0, existing);
            }
            existing.put("title", work.title);
            existing.put("writer", work.writer);
            // Stamp the BL verdict so history / recent
            // rows (which carry no keyword / story) can
            // erase the work too. A row reopened from
            // history has no metadata: keep the old
            // verdict instead of clearing it.
            if (!work.keyword.isEmpty()
                    || !work.story.isEmpty()) {
                existing.put("blNg", isBlExcluded(work));
            }
            existing.put("allNo", Math.max(work.allNo,
                    episodes.size()));
            existing.put("lastup", work.lastup);
            int bookmark = Math.max(
                    existing.optInt("lastEpisode"), episodeNo);
            existing.put("lastEpisode", bookmark);
            existing.put("lastReadAt", System.currentTimeMillis());
            while (entries.size() > 200) {
                entries.remove(entries.size() - 1);
            }
            JSONArray array = new JSONArray();
            for (JSONObject entry : entries) array.put(entry);
            historyCache = entries;
            saveSecret(prefs, "history", array.toString(),
                    CRYPTO);
        } catch (Exception ignored) {
        }
    }

    // ---- WebView fallback ----

    private void openWebFallback(String url) {
        closeWebFallback();
        ensureOver18Cookie();
        WebView view = new WebView(activity);
        view.setBackgroundColor(BG);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSaveFormData(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(
                WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        CookieManager.getInstance()
                .setAcceptThirdPartyCookies(view, false);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v,
                    WebResourceRequest request) {
                return !isSyosetu(request.getUrl().toString());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v,
                    String target) {
                return !isSyosetu(target);
            }

            @Override
            public void onPageStarted(WebView v, String url,
                    android.graphics.Bitmap favicon) {
                if (!isSyosetu(url)) {
                    v.stopLoading();
                    v.loadUrl("about:blank");
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView v,
                    android.webkit.RenderProcessGoneDetail d) {
                // Renderer crash must not kill the app.
                if (v == webFallback) closeWebFallback();
                return true;
            }
        });
        webFallback = view;
        root.addView(view, match());
        view.loadUrl(url);
    }

    private static boolean isSyosetu(String value) {
        if ("about:blank".equalsIgnoreCase(value)) return true;
        Uri uri = Uri.parse(value);
        String host = uri.getHost();
        return "https".equalsIgnoreCase(uri.getScheme())
                && Routes.isNovelHost(host);
    }

    private void closeWebFallback() {
        if (webFallback == null) return;
        WebView view = webFallback;
        webFallback = null;
        view.stopLoading();
        view.loadUrl("about:blank");
        view.clearHistory();
        view.clearCache(true);
        if (view.getParent() instanceof ViewGroup) {
            ((ViewGroup) view.getParent()).removeView(view);
        }
        view.destroy();
    }

    // ---- fetching & parsing ----

    private List<Work> fetchWorks(String query) throws Exception {
        String url = API + "?out=json&gzip=5&nocgenre=1"
                + "&of=t-n-w-s-k-gf-gl-nt-e-ga-l-gp-dp-wp-mp-f&"
                + query;
        return parseWorksJson(fetchText(url, false));
    }

    /**
     * BL exclusion (user instruction): a work whose tags
     * (keyword) or description (story) carry the word BL
     * is treated as if it did not exist, in every
     * entrance and in cached displays. Title / writer are
     * not judged.
     */
    static boolean isBlExcluded(Work work) {
        return work != null
                && (containsBlWord(work.keyword)
                        || containsBlWord(work.story));
    }

    static boolean containsBlWord(String text) {
        if (text == null || text.isEmpty()) return false;
        if (text.contains("ボーイズラブ")) return true;
        // Normalize full-width Latin to half-width and
        // upper-case, then require BL to stand as its own
        // word: not flanked by Latin letters, so BLUE /
        // BLACK / problem stay, while BL要素 / ※BL /
        // [BL] / BL・GL are caught.
        StringBuilder normalized = new StringBuilder(
                text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= 'Ａ' && c <= 'Ｚ') c += 'A' - 'Ａ';
            else if (c >= 'ａ' && c <= 'ｚ') c += 'A' - 'ａ';
            else if (c >= 'a' && c <= 'z') c += 'A' - 'a';
            normalized.append(c);
        }
        String upper = normalized.toString();
        for (int i = upper.indexOf("BL"); i >= 0;
                i = upper.indexOf("BL", i + 1)) {
            boolean beforeOk = i == 0
                    || !isLatinLetter(upper.charAt(i - 1));
            int after = i + 2;
            boolean afterOk = after >= upper.length()
                    || !isLatinLetter(upper.charAt(after));
            if (beforeOk && afterOk) return true;
        }
        return false;
    }

    private static boolean isLatinLetter(char c) {
        return c >= 'A' && c <= 'Z';
    }

    static List<Work> parseWorksJson(String json) {
        List<Work> list = new ArrayList<>();
        if (json == null || json.isEmpty()) return list;
        try {
            JSONArray array = new JSONArray(json);
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                if (obj == null || !obj.has("ncode")) continue;
                Work work = new Work();
                work.ncode = obj.optString("ncode")
                        .toLowerCase(Locale.ROOT);
                work.title = obj.optString("title");
                work.writer = obj.optString("writer");
                work.story = obj.optString("story");
                work.keyword = obj.optString("keyword");
                work.firstup = obj.optString("general_firstup");
                work.lastup = obj.optString("general_lastup");
                work.novelType = obj.optInt("noveltype",
                        obj.optInt("novel_type"));
                work.end = obj.optInt("end");
                work.allNo = obj.optInt("general_all_no");
                work.length = obj.optLong("length");
                work.globalPoint = obj.optLong("global_point");
                work.dailyPoint = obj.optLong("daily_point");
                work.weeklyPoint = obj.optLong("weekly_point");
                work.monthlyPoint = obj.optLong("monthly_point");
                work.fav = obj.optLong("fav_novel_cnt");
                // BL works are erased at parse time, so
                // ranking / search / recent fetches and
                // the ranking cache display all exclude
                // them and ranks close up.
                if (isBlExcluded(work)) continue;
                list.add(work);
            }
        } catch (Exception ignored) {
        }
        return list;
    }

    private String worksToJson(List<Work> list) {
        JSONArray array = new JSONArray();
        try {
            for (Work work : list) {
                JSONObject obj = new JSONObject();
                obj.put("ncode", work.ncode);
                obj.put("title", work.title);
                obj.put("writer", work.writer);
                obj.put("story", work.story);
                obj.put("keyword", work.keyword);
                obj.put("general_firstup", work.firstup);
                obj.put("general_lastup", work.lastup);
                obj.put("noveltype", work.novelType);
                obj.put("end", work.end);
                obj.put("general_all_no", work.allNo);
                obj.put("length", work.length);
                obj.put("global_point", work.globalPoint);
                obj.put("daily_point", work.dailyPoint);
                obj.put("weekly_point", work.weeklyPoint);
                obj.put("monthly_point", work.monthlyPoint);
                obj.put("fav_novel_cnt", work.fav);
                array.put(obj);
            }
        } catch (Exception ignored) {
        }
        return array.toString();
    }

    private String fetchHtml(String url) throws Exception {
        return fetchText(url, true);
    }

    private String fetchText(String url, boolean over18)
            throws Exception {
        HttpURLConnection conn = (HttpURLConnection)
                new URL(url).openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(20000);
        conn.setRequestProperty("User-Agent", UA);
        conn.setRequestProperty("Accept-Encoding", "gzip");
        if (over18) {
            conn.setRequestProperty("Cookie", "over18=yes");
        }
        try {
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new IllegalStateException("HTTP " + code);
            }
            return readResponseText(conn.getInputStream(),
                    conn.getContentEncoding(),
                    conn.getContentType());
        } finally {
            conn.disconnect();
        }
    }

    /**
     * Read a response body as UTF-8, inflating gzip when the
     * payload actually is gzip. The なろうR18 API answers
     * gzip=5 with Content-Type: application/x-gzip and no
     * Content-Encoding header, so trusting that header alone
     * fed compressed bytes to the JSON parser and every
     * ranking / search came back empty. Sniff the gzip magic
     * bytes instead (also covers a mislabelled header). A
     * labelled-but-plain body (transparently inflated by the
     * HTTP stack) has no magic bytes and is read as-is.
     */
    static String readResponseText(InputStream raw,
            String contentEncoding, String contentType)
            throws Exception {
        BufferedInputStream in = new BufferedInputStream(raw);
        in.mark(2);
        int first = in.read();
        int second = in.read();
        in.reset();
        boolean gzipMagic = first == 0x1f && second == 0x8b;
        // contentEncoding / contentType are deliberately not
        // trusted: the API omits the former, and a body the
        // HTTP stack already inflated would still carry it.
        InputStream body = gzipMagic
                ? new GZIPInputStream(in) : in;
        StringBuilder builder = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(body,
                        StandardCharsets.UTF_8))) {
            char[] buffer = new char[8192];
            int read;
            while ((read = reader.read(buffer)) > 0) {
                builder.append(buffer, 0, read);
                if (builder.length() > 4_000_000) break;
            }
        }
        return builder.toString();
    }

    private static final Pattern TOC_LINK = Pattern.compile(
            "href=\"/(n[0-9]+[a-z]+)/(\\d+)/\"[^>]*>(.*?)</a>",
            Pattern.DOTALL | Pattern.CASE_INSENSITIVE);

    static List<Episode> parseToc(String html) {
        Map<Integer, Episode> byNo = new LinkedHashMap<>();
        Matcher matcher = TOC_LINK.matcher(html);
        while (matcher.find()) {
            int no = Integer.parseInt(matcher.group(2));
            String title = stripTags(matcher.group(3)).trim();
            if (title.isEmpty() || byNo.containsKey(no)) continue;
            Episode episode = new Episode();
            episode.no = no;
            episode.title = title;
            byNo.put(no, episode);
        }
        List<Episode> list = new ArrayList<>(byNo.values());
        list.sort((a, b) -> Integer.compare(a.no, b.no));
        return list;
    }

    /** @return {episode title, body text} */
    static String[] parseEpisode(String html) {
        String title = "";
        Matcher h1 = Pattern.compile(
                "<h1[^>]*class=\"[^\"]*p-novel__title[^\"]*\"[^>]*>"
                        + "(.*?)</h1>",
                Pattern.DOTALL | Pattern.CASE_INSENSITIVE)
                .matcher(html);
        if (h1.find()) title = stripTags(h1.group(1)).trim();
        StringBuilder body = new StringBuilder();
        // Preface / body / afterword blocks, in page order.
        Matcher blocks = Pattern.compile(
                "<div[^>]*class=\"[^\"]*js-novel-text[^\"]*\"[^>]*>"
                        + "(.*?)</div>\\s*(?=<div|</article|</main)",
                Pattern.DOTALL | Pattern.CASE_INSENSITIVE)
                .matcher(html);
        boolean found = false;
        while (blocks.find()) {
            found = true;
            appendParagraphs(body, blocks.group(1));
        }
        if (!found) {
            Matcher legacy = Pattern.compile(
                    "id=\"novel_honbun\"[^>]*>(.*?)</div>",
                    Pattern.DOTALL | Pattern.CASE_INSENSITIVE)
                    .matcher(html);
            if (legacy.find()) {
                appendParagraphs(body, legacy.group(1));
            }
        }
        return new String[]{title, body.toString().trim()};
    }

    private static void appendParagraphs(StringBuilder body,
            String block) {
        Matcher paragraphs = Pattern.compile(
                "<p[^>]*>(.*?)</p>",
                Pattern.DOTALL | Pattern.CASE_INSENSITIVE)
                .matcher(block);
        boolean any = false;
        while (paragraphs.find()) {
            any = true;
            String text = stripTags(paragraphs.group(1));
            body.append(text).append("\n");
        }
        if (!any) {
            String text = stripTags(block).trim();
            if (!text.isEmpty()) body.append(text).append("\n");
        }
        body.append("\n");
    }

    static String stripTags(String html) {
        if (html == null) return "";
        String text = html
                .replaceAll("(?is)<script.*?</script>", "")
                .replaceAll("(?is)<style.*?</style>", "")
                .replaceAll("(?i)<br[^>]*>", "\n")
                .replaceAll("(?is)<ruby>(.*?)<rt>(.*?)</rt>.*?</ruby>",
                        "$1《$2》")
                .replaceAll("(?is)<rp>.*?</rp>", "")
                .replaceAll("<[^>]+>", "");
        return decodeEntities(text);
    }

    static String decodeEntities(String text) {
        return text.replace("&nbsp;", " ")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&apos;", "'")
                .replace("&amp;", "&");
    }
}
