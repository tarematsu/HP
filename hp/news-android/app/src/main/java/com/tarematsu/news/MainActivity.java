package com.tarematsu.news;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Handler;
import android.net.Uri;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.method.LinkMovementMethod;
import android.text.style.URLSpan;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.LinearInterpolator;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.AbsListView;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.ProgressBar;
import android.widget.Toast;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.concurrent.Executors;

/**
 * Offline Yahoo!ニュース viewer matching the original app's dark layout:
 * dark list with boxed category tabs, dark article page
 * with a bottom comment preview bar, and a dedicated comments page.
 * Articles/comments are prefetched and cached for offline reading.
 */
public class MainActivity extends Activity {
    static final int SYNC_JOB_ID = 4201;
    static final int MAIL_JOB_ID = 4202;
    // One-off MailIdleService revival (task swipe / idle
    // thread death): same RefreshJobService, runs once after
    // a short delay and only re-attempts the IDLE start.
    static final int MAIL_REVIVE_JOB_ID = 4204;
    // One-off catch-up run scheduled when the sync rhythm is
    // shortened (or turned back on) in settings, so the new
    // rhythm takes effect immediately instead of at the next
    // periodic window. Same unmetered constraint.
    static final int SYNC_NOW_JOB_ID = 4203;
    // Rough Wi-Fi auto-refresh: while the app is open, check every
    // 30 min (and when an unmetered network appears) and refresh the
    // visible category only once it is 45+ min old. Attempts are at
    // least 30 min apart, so this never turns into excessive polling;
    // manual pull-to-refresh is unaffected (mobile data allowed).
    static final long AUTO_REFRESH_AGE_MS = 45L * 60 * 1000;
    static final long AUTO_CHECK_INTERVAL_MS = 30L * 60 * 1000;
    static final long AUTO_MIN_ATTEMPT_INTERVAL_MS = 30L * 60 * 1000;
    // Background job cadence is linked to the sync rhythm
    // (1h:30m, 3h:1h, 6h:2h, 12h:4h; see
    // NewsStore.backgroundJobIntervalMs). This is the
    // shortest tick.
    static final long PERIODIC_JOB_INTERVAL_MS =
            NewsStore.BACKGROUND_JOB_INTERVAL_MS;

    // Original dark-theme palette.
    private static final int BG = Color.rgb(17, 20, 24);
    private static final int BG2 = Color.rgb(27, 31, 38);
    private static final int INK = Color.rgb(242, 244, 247);
    private static final int GRAY = Color.rgb(154, 163, 175);
    private static final int FAINT = Color.rgb(110, 119, 130);
    private static final int BORDER = Color.rgb(44, 50, 59);
    private static final int BLUE = Color.rgb(84, 150, 235);
    private static final int ORANGE = Color.rgb(245, 146, 0);
    private static final int YELLOW = Color.rgb(255, 213, 79);
    // Original tab order.

    private enum Screen { LIST, DETAIL, SETTINGS, XXX, KAKUYOMU,
            AI_SEARCH, LLM, MYHOME }

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private JSONArray articles = new JSONArray();
    // Category-switch flicker guard: while the cached category is
    // still loading off-thread, the list is momentarily empty.
    // Showing the empty state ("記事がありません") or resetting
    // the status line ("更新 未取得") for that one frame made
    // every 資産 category switch flash. Suppress both until the
    // load lands; the previous status text stays put meanwhile.
    private boolean categoryLoading = true;
    private String lastStatusText = "";
    // Last loaded rows per category (資産 / メール / 天気 /
    // ニュース services), so switching back to a visited
    // category renders instantly from memory while the store
    // re-parses and any stale refresh runs behind it, instead
    // of blanking until loadCategoryAsync lands. メール rows
    // are cached unfiltered (the mailAll equivalent); the
    // search query filter is re-applied on restore. Access-
    // order LRU. Each entry can hold 300 articles with
    // bodies + 50 comments, and the mail FGS keeps the
    // process resident, so keeping all ~16 visited
    // categories pinned tens of MB around the clock.
    // 8 covers the tabs in active rotation; a switch back
    // to an evicted category re-parses only its split
    // store file (schema 3), which is cheap now.
    private static final int CATEGORY_CACHE_MAX = 8;
    private final java.util.Map<String, Long> categoryFetchedAt =
            new java.util.HashMap<>();
    // Store file stamp (mtime+size) captured when each
    // category's rows were parsed. On switch-back, an
    // unchanged stamp means the in-memory rows are still
    // the store's contents, so the full-store re-parse
    // (and the re-render it triggered) is skipped entirely.
    private final java.util.Map<String, Long> categoryStoreStamps =
            new java.util.HashMap<>();
    // [firstVisiblePosition, topOffset, visibleCount] per
    // category, restored on switch-back so the list reopens
    // where it was left instead of at the top.
    private final java.util.Map<String, int[]> categoryScroll =
            new java.util.HashMap<>();
    private final java.util.Map<String, JSONArray> categoryCache =
            new java.util.LinkedHashMap<>(32, 0.75f, true);
    // Store key whose rows articles/mailAll currently hold
    // ("" before the first load). Tracked separately from
    // currentKey(), which already names the switch target by
    // the time beginCategorySwitch() runs.
    private String displayedKey = "";

    /** Empty state only once loading finished with no rows. */
    static boolean showEmptyState(int articleCount, boolean loading) {
        return articleCount == 0 && !loading;
    }
    private ListView listView;
    // Set by showList() when the retained ListView is
    // re-attached: refreshList() then restores the saved
    // selection once (the retained view otherwise keeps
    // the previous category's scroll offset).
    private boolean listSelectionRestore;
    private TextView emptyView;
    private LinearLayout pullIndicator;
    private TextView pullLabel;
    private TextView pullSpinner;
    private ObjectAnimator pullSpinAnimator;
    // Lightweight screen-transition animation (short slide
    // only, ViewPropertyAnimator = hardware-accelerated
    // property animation, no extra draw passes). Entry points
    // set pendingTransition; setContentViewWithInsets consumes
    // it, so same-screen rebuilds (comment append, font-size
    // change, stats load) stay still and cache-first display
    // is never delayed. Forward / back navigation slides
    // without any alpha change. Tab/category switches use
    // the Kakuyomu-style entrance (tab-anim-v1, user
    // request 2026-12-30): chrome + visible rows fade in
    // with a small rise, staggered and capped; the bottom
    // nav stays still and XXX never animates.
    private static final int TRANSITION_NONE = 0;
    private static final int TRANSITION_FORWARD = 1;
    private static final int TRANSITION_BACK = -1;
    private static final int TRANSITION_TAB = 2;
    private int pendingTransition = TRANSITION_NONE;

    private boolean animationsEnabledCache = true;
    private long animationsEnabledCheckedAt;

    /** False when the user disabled animations system-wide.
     *  Cached: row binding asks per row during scroll. */
    private boolean animationsEnabled() {
        long now = System.currentTimeMillis();
        if (now - animationsEnabledCheckedAt > 5000) {
            animationsEnabledCheckedAt = now;
            animationsEnabledCache =
                    android.provider.Settings.Global.getFloat(
                            getContentResolver(),
                            android.provider.Settings.Global
                                    .ANIMATOR_DURATION_SCALE,
                            1f) > 0f;
        }
        return animationsEnabledCache;
    }

    // tab-anim-v1: same fade + small rise as
    // KakuyomuViewer.animateIn, staggered and capped.
    private void animateInTab(View view, int index) {
        if (view == null || index > 14
                || !animationsEnabled()) {
            return;
        }
        view.animate().cancel();
        view.setAlpha(0f);
        view.setTranslationY(dp(14));
        view.animate().alpha(1f).translationY(0)
                .setStartDelay(index * 28L)
                .setDuration(240)
                .setInterpolator(new DecelerateInterpolator())
                .start();
    }

    /** Consume pendingTransition on the freshly set root. */
    private void runPendingTransition(View root) {
        int transition = pendingTransition;
        pendingTransition = TRANSITION_NONE;
        if (transition == TRANSITION_NONE
                || !animationsEnabled()) {
            return;
        }
        if (transition == TRANSITION_TAB) {
            // tab-anim-v1: list tabs （家計簿/天気/ニュース/
            // メール） only. Kakuyomu animates itself, LLM
            // animates in LlmViewer.show, XXX never does.
            if (screen != Screen.LIST
                    || !(root instanceof ViewGroup)) {
                return;
            }
            ViewGroup group = (ViewGroup) root;
            int last = group.getChildCount() - 1;
            for (int i = 0; i < last; i++) {
                animateInTab(group.getChildAt(i), i);
            }
            if (listView != null) {
                listView.post(() -> {
                    int rows = Math.min(
                            listView.getChildCount(), 8);
                    for (int i = 0; i < rows; i++) {
                        animateInTab(
                                listView.getChildAt(i), i + 2);
                    }
                });
            }
            return;
        }
        float fromX = transition == TRANSITION_FORWARD
                ? dp(24) : -dp(24);
        root.setTranslationX(fromX);
        root.animate().translationX(0f)
                .setDuration(160)
                .setInterpolator(new DecelerateInterpolator())
                .start();
    }

    /**
     * Press feedback for chrome buttons/chips: a quick
     * scale-down while touched. Returns false from the
     * touch listener so the click still fires normally.
     */
    private void pressable(View view) {
        view.setOnTouchListener((v, event) -> {
            if (!animationsEnabled()) return false;
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    v.animate().scaleX(0.96f).scaleY(0.96f)
                            .setDuration(90).start();
                    break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    v.animate().scaleX(1f).scaleY(1f)
                            .setDuration(120)
                            .setInterpolator(
                                    new DecelerateInterpolator())
                            .start();
                    break;
                default:
                    break;
            }
            return false;
        });
    }

    /** Small pop for the newly selected tab/chip. */
    private void popIn(View view) {
        if (!animationsEnabled()) return;
        view.setScaleX(0.94f);
        view.setScaleY(0.94f);
        view.animate().scaleX(1f).scaleY(1f)
                .setDuration(140)
                .setInterpolator(new DecelerateInterpolator())
                .start();
    }
    private float pullStartY;
    private float pullOffset;
    private boolean pulling;
    private boolean pullRefreshActive;
    // Horizontal swipe on the list switches category (left = next,
    // right = previous, clamped at both ends). Direction locks on
    // the first decisive move so vertical scroll / pull-to-refresh
    // and horizontal swipe never fight within one gesture.
    // Category swipe switches at half the former travel (72dp).
    static final int SWIPE_SWITCH_THRESHOLD_DP = 36;
    private static final int GESTURE_UNDECIDED = 0;
    private static final int GESTURE_VERTICAL = 1;
    private static final int GESTURE_HORIZONTAL = 2;
    private float touchStartX;
    private int gestureDirection = GESTURE_UNDECIDED;
    // False until this gesture's ACTION_DOWN reaches the list:
    // a drag starting on a clickable row child (資産 toggle,
    // weather strip) only reaches the list listener mid-MOVE
    // after intercept, and stale start coordinates from the
    // previous gesture would misread it as a swipe/pull.
    private boolean gestureDownSeen;
    private boolean refreshJobRunning;
    private int commentFetchGeneration;
    private TextView statusView;
    private boolean refreshing;
    private int refreshGeneration;
    // Category the running UI refresh belongs to, plus the
    // latest different-category request queued behind it.
    // Refresh used to be a single global flag: opening mail
    // while a slow news refresh ran (or pulling to refresh
    // there) silently dropped the mail request, while the
    // auto-sync throttle stamp had already advanced, so
    // mail/news alternately looked stuck stale until the
    // throttle expired (2026-12-25 report).
    private String refreshingCategory;
    private String pendingRefreshCategory;
    private boolean pendingRefreshSilent = true;
    private long lastAutoRefreshAttemptAt;
    private final Handler autoHandler = new Handler(Looper.getMainLooper());
    private ConnectivityManager.NetworkCallback networkCallback;
    private final Runnable autoCheck = new Runnable() {
        @Override public void run() {
            maybeAutoRefresh();
            autoHandler.postDelayed(this,
                    isStockCategory()
                            ? 5L * 60 * 1000 : AUTO_CHECK_INTERVAL_MS);
        }
    };
    private boolean fetchingComments;
    private Screen screen = Screen.LIST;
    private JSONObject currentArticle;
    // Bottom tabs. Yahoo! / 5chまとめ / 匿名はてな / Qiita / Zenn /
    // Togetter / Gigazine / デイリーポータルZ / NHK特集 share
    // the single ニュース tab: the
    // service row is the only row inside it, and every service
    // shows one feed (Yahoo! is 主要 only). Internally
    // selectedSource stays the service name, so store keys, cache
    // and refresh machinery are unchanged. 資産 sits at the far
    // left, but startup still defaults to ニュース > Yahoo! > 主要.
    static final String YAHOO_SOURCE = "Yahoo!";
    static final String NEWS_SOURCE = "ニュース";
    static final String XXX_SOURCE = "XXX";
    // Bottom-tab order: 家計簿 / 天気 / ニュース / メール /
    // カクヨム / XXX (フェリス tab removed 2026-12-28;
    // read-aloud + realtime reception stay in FelisInbox,
    // and a Felis notification tap still opens Muse).
    static final String MUSE_APP_PACKAGE = "com.facebook.aura";
    static final String[] SOURCES = {
        "資産", "天気", NEWS_SOURCE,
        "メール",
        KakuyomuViewer.SOURCE, LlmViewer.SOURCE,
        MyHomeViewer.SOURCE, XXX_SOURCE,
    };
    // ニュース is Yahoo! only (2026-12-28): no service row,
    // no category row.
    static final String[] NEWS_SERVICES = {YAHOO_SOURCE};
    static final String DEFAULT_SOURCE = YAHOO_SOURCE;
    private String selectedSource = DEFAULT_SOURCE;
    // Last service shown inside the ニュース tab (remembered while
    // visiting other bottom tabs).
    private String selectedNewsService = DEFAULT_SOURCE;

    static boolean isNewsService(String source) {
        for (String service : NEWS_SERVICES) {
            if (service.equals(source)) return true;
        }
        return false;
    }

    /** Bottom tab owning an internal source. */
    static String bottomTabOf(String source) {
        return isNewsService(source) ? NEWS_SOURCE : source;
    }

    /** Display label of a bottom tab. The 資産 source keeps its
     * internal key (store keys and the 資産 category
     * unchanged) but shows as 家計簿. */
    static String bottomTabLabel(String source) {
        return "資産".equals(source) ? "家計簿" : source;
    }

    // メール tab local search over the IMAP inbox snapshot.
    private String mailQuery = "";
    private JSONArray mailAll = new JSONArray();
    // 未読 is a display filter over the single 受信トレイ
    // store (mailAll always holds the unfiltered inbox),
    // not a second synced category. Scroll positions are
    // kept per filter, like the old per-category scroll.
    private boolean mailUnreadOnly;
    private int[] mailInboxScroll;
    private int[] mailUnreadScroll;
    private TextView mailUnreadChip;
    // UID from a tapped new-mail notification: open that
    // message's body directly once the mail list loads (the
    // body was prefetched into the inbox cache at notify time).
    private long pendingMailUid;
    private boolean openMailRefresh;
    private long lastMailAutoSyncAt;
    // Inbox-cache version the cached mail rows reflect:
    // an IDLE prefetch bumps it, so the switch-back fast
    // path must not skip the (now cheap) merge then, or
    // the prefetched mail would stay invisible until the
    // next auto-sync throttle window.
    private long mailRowsInboxVersion = -1;
    // Selected subcategory label per external source (remembered
    // while switching bottom tabs).
    private final java.util.Map<String, String> selectedSub =
            new java.util.HashMap<>();
    // Category tab carousel: the selected tab always sits at the
    // horizontal center of the screen. Remember the centered scroll
    // position per source so a category switch (swipe or tap) can
    // animate the tab row sideways from the previous center instead
    // of jumping; the center itself never moves, the names shift.
    // Per-row carousel scroll positions (service row and
    // category row animate independently).
    private final java.util.Map<String, Integer>
            tabCarouselScrollByKey = new java.util.HashMap<>();
    // XXX tab (former video-player APK): auth on entry, lock on exit.
    private XxxPlayer xxxPlayer;
    // Window brightness before XXX forced it to max,
    // restored on exit (usually BRIGHTNESS_OVERRIDE_NONE).
    private float brightnessBeforeXxx =
            WindowManager.LayoutParams
                    .BRIGHTNESS_OVERRIDE_NONE;
    private KakuyomuViewer kakuyomuViewer;
    private LlmViewer llmViewer;
    private MyHomeViewer myHomeViewer;
    // Google AI Mode (AI検索) in an in-app WebView, entered
    // from the ニュース header button or an article. The
    // conversation WebView is kept while in ニュース so
    // re-entry restores it; leaving ニュース or memory
    // pressure destroys it.
    static final String GOOGLE_AI_SEARCH_URL =
            "https://www.google.com/search?udm=50&hl=ja";
    private WebView aiSearchWebView;
    private ProgressBar aiSearchProgress;
    private boolean aiSearchHasResults;
    private boolean aiSearchShowingInput;
    private boolean aiSearchInputFromArticle;
    private boolean aiSearchClearHistoryOnFinish;
    private JSONObject aiSearchReturnArticle;
    private int aiSearchReturnScrollY;
    private long aiSearchRendererGoneAt;
    private android.webkit.ValueCallback<Uri[]>
            aiSearchFileCallback;
    // This session only; never persisted.
    private final java.util.List<String> aiSearchRecentQueries =
            new java.util.ArrayList<>();
    // Settings opened from the カクヨム header gear (or
    // returned to after a settings login): back goes to the
    // カクヨム list instead of the news list.
    private boolean settingsReturnToKakuyomu;
    // Settings opened from the LLM header gear: back
    // goes to the LLM tab (llm-settings-gear-v1).
    private boolean settingsReturnToLlm;
    private String sourceBeforeXxx = DEFAULT_SOURCE;

    /** Category labels of the current bottom-tab source. */
    private String[] currentLabels() {
        return YAHOO_SOURCE.equals(selectedSource)
                ? new String[]{NewsStore.DEFAULT_CATEGORY}
                : NewsStore.sourceCategoryLabels(selectedSource);
    }

    private String currentLabel() {
        if (YAHOO_SOURCE.equals(selectedSource))
                return NewsStore.DEFAULT_CATEGORY;
        if ("メール".equals(selectedSource)) {
            return mailUnreadOnly ? "未読" : "受信トレイ";
        }
        String[] labels = currentLabels();
        if (labels.length == 0) return selectedSource;
        String label = selectedSub.get(selectedSource);
        if (label != null) {
            for (String candidate : labels) {
                if (candidate.equals(label)) return label;
            }
        }
        return labels[0];
    }

    /** 資産 tab's 株価 category (moved from the bottom tab). */
    private boolean isStockCategory() {
        return "資産".equals(selectedSource)
                && "株価".equals(currentLabel());
    }

    private String currentKey() {
        if (YAHOO_SOURCE.equals(selectedSource)) {
            return NewsStore.DEFAULT_CATEGORY;
        }
        // Both mail filters read the one inbox store.
        if ("メール".equals(selectedSource)) return "メール";
        return NewsStore.sourceCategoryKey(
                selectedSource, currentLabel());
    }
    // Cached so updateStatus() never parses the whole store on the UI
    // thread (it runs on scroll); refreshed by the async loaders below.
    private long lastFetchAt;
    private long lastErrorAt;
    private String lastError = "";
    private int loadGeneration;
    private boolean commentsNewest;
    private boolean spentPrevMonth;
    private ScrollView detailScroll;
    private float fontScale = 1f;
    // Infinite scroll: render the merged latest+cached list in chunks.
    private static final int CHUNK = 30;
    private int visibleCount = CHUNK;
    private BaseAdapter listAdapter;
    // List row view types: separating them makes ListView hand
    // back a convertView built for the same kind of row, so
    // article / mail rows can be rebound through a holder and
    // the giant single rows can be returned as-is (see
    // refreshList). Hero / market rows are still rebuilt, but
    // their scrap never mixes into other row kinds.
    private static final int ROW_ASSET_DASHBOARD = 0;
    private static final int ROW_PAYMENT_LIST = 1;
    private static final int ROW_WEATHER_PANEL = 2;
    private static final int ROW_WEATHER_RADAR = 3;
    private static final int ROW_MARKET = 4;
    private static final int ROW_MAIL = 5;
    private static final int ROW_HERO = 6;
    private static final int ROW_ARTICLE = 7;
    private static final int ROW_TYPE_COUNT = 8;
    private int listPosition;
    // Process-restart restore pendings: applied once the
    // cached category lands, discarded on any user
    // tab/category switch so a stale restore never steals
    // the screen.
    private int pendingListPosition = -1;
    private int pendingListOffset;
    private String pendingDetailKey = "";
    private String pendingDetailUrl = "";
    private String pendingDetailMailId = "";
    private int pendingDetailScrollY;
    // Byte-bounded thumbnail cache (was count-bounded at 60, which on
    // large images could pin tens of MB). Budget: 1/16 of heap, capped
    // at 8MB so low-spec devices keep room for parallel apps.
    private static final int THUMB_CACHE_MAX_BYTES = (int) Math.min(
            8L * 1024 * 1024,
            Runtime.getRuntime().maxMemory() / 16);
    private final android.util.LruCache<String, Bitmap> thumbCache =
            new android.util.LruCache<String, Bitmap>(
                    THUMB_CACHE_MAX_BYTES) {
                @Override
                protected int sizeOf(String key, Bitmap bitmap) {
                    return bitmap.getByteCount();
                }
            };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CrashLog.install(this);
        registerPredictiveBack();
        preferHighRefreshRate(this);
        getWindow().setStatusBarColor(BG);
        fontScale = safeFontScale();
        // Erase any pre-encryption plaintext (XXX novel
        // history / ranking cache) even if the viewer is
        // never opened again.
        try {
            NovelViewer.migrateLegacyStorage(this);
            // Same for the Kakuyomu reading position/
            // history/caches and the 資産 snapshot cache.
            KakuyomuViewer.migrateLegacyStorage(this);
            NewsStore.migrateLegacyAssetStorage(this);
            NewsStore.ensureTrafficBaseline(this);
            GmailImap.migrateLegacyStorage(this);
            schedulePeriodicRefresh();
            MailNotifier.ensureChannel(this);
            MailIdleService.start(this);
        } catch (Throwable e) {
            // A throwing migration/service start here
            // crash-looped every launch with no visible
            // reason; keep the app opening and surface
            // the failure in settings (CrashLog).
            CrashLog.recordNonFatal(this, "startup", e);
        }
        // 睡眠 system removed 2026-12-25: erase its on-device
        // material prefs; the cached 睡眠 category is pruned
        // by NewsStore.pruneRemovedCategories.
        deleteSharedPreferences("sleep");
        try {
            AppUpdater.checkOnLaunch(this);
        } catch (Throwable e) {
            CrashLog.recordNonFatal(this, "updater", e);
        }
        // Only a fresh record from the non-exported
        // MailNotificationActivity trampoline counts as a
        // notification tap; openMail extras on this
        // exported activity's intent are ignored.
        boolean restoredKakuyomu = restoreSavedState(
                savedInstanceState);
        long notifiedUid = MailNotificationActivity
                .consumePending(this,
                        System.currentTimeMillis());
        if (notifiedUid >= 0) {
            // An explicit notification tap beats whatever
            // screen was restored.
            selectedSource = "メール";
            screen = Screen.LIST;
            pendingMailUid = notifiedUid;
            openMailRefresh = true;
            pendingDetailKey = "";
            pendingDetailUrl = "";
            pendingDetailMailId = "";
            restoredKakuyomu = false;
        }
        if (restoredKakuyomu) {
            kakuyomuViewer.showRestored();
            return;
        }
        boolean openMuse = FelisNotificationActivity
                .consumePending(this,
                        System.currentTimeMillis());
        if (!isKnownSource(selectedSource)) {
            selectedSource = DEFAULT_SOURCE;
        }
        // ニュース widget tap: land on the ニュース tab
        // even when a restore pointed elsewhere. A row
        // tap also carries the article URL: pendingDetail
        // opens it as soon as the cache load below lands.
        if (getIntent() != null && getIntent()
                .getBooleanExtra(
                        NewsWidgetProvider.EXTRA_OPEN_NEWS,
                        false)) {
            selectedSource = DEFAULT_SOURCE;
            selectedNewsService = DEFAULT_SOURCE;
            screen = Screen.LIST;
            String widgetArticleUrl = getIntent()
                    .getStringExtra(NewsWidgetProvider
                            .EXTRA_OPEN_ARTICLE_URL);
            if (widgetArticleUrl != null
                    && !widgetArticleUrl.isEmpty()) {
                pendingDetailKey =
                        NewsStore.DEFAULT_CATEGORY;
                pendingDetailUrl = widgetArticleUrl;
                pendingDetailMailId = "";
                pendingDetailScrollY = 0;
            }
        }
        showList();
        loadCategoryAsync(true);
        preloadMailCache();
        if (openMuse) openMuseApp();
    }

    /**
     * Warm the mail rows in the background shortly after
     * startup, so the first mail-tab tap renders from
     * memory instead of waiting on the store parse +
     * decrypt + inbox-cache merge. The mail FGS keeps the
     * process resident, so this runs once per process;
     * the rows are pinned in the category cache (see
     * rememberCategory) and the stamp check on switch
     * still catches a store rewritten meanwhile.
     */
    private void preloadMailCache() {
        if ("メール".equals(selectedSource)) return;
        final int generation = GmailImap.accountGeneration();
        autoHandler.postDelayed(() -> {
            if (isFinishing() || isDestroyed()) return;
            if ("メール".equals(selectedSource)) return;
            if (!GmailImap.isConfigured(this)) return;
            new Thread(() -> {
                try {
                    long version = GmailImap.inboxCacheVersion();
                    long stamp = NewsStore.storeStamp(
                            this, "メール");
                    JSONObject meta = NewsStore.loadCategory(
                            this, "メール");
                    JSONArray rows =
                            meta.optJSONArray("articles");
                    if (rows == null || rows.length() == 0) {
                        return;
                    }
                    long fetched = meta.optLong("fetchedAt", 0);
                    runOnUiThread(() -> {
                        if (generation != GmailImap
                                .accountGeneration()
                                || !GmailImap.isConfigured(this)) {
                            return;
                        }
                        rememberCategory("メール", rows, fetched);
                        mailRowsInboxVersion = version;
                        categoryStoreStamps.put("メール", stamp);
                    });
                } catch (Throwable ignored) {
                }
            }, "mail-preload").start();
        }, 1_500);
    }

    /**
     * Process-restart restore (identifiers only, never the
     * article JSON). XXX is never restored: it falls back
     * to the tab it was entered from, locked. Returns true
     * when the Kakuyomu screen should be reopened.
     */
    private boolean restoreSavedState(Bundle state) {
        if (state == null) return false;
        String source = state.getString("source", "");
        String beforeXxx = state.getString("sourceBeforeXxx", "");
        if (XXX_SOURCE.equals(source)
                || !isKnownSource(source)) {
            source = isKnownSource(beforeXxx)
                    && !XXX_SOURCE.equals(beforeXxx)
                    ? beforeXxx : DEFAULT_SOURCE;
        }
        selectedSource = source;
        String newsService =
                state.getString("newsService", "");
        if (isNewsService(newsService)) {
            selectedNewsService = newsService;
        }
        for (String key : state.keySet()) {
            if (key.startsWith("sub:")) {
                String subSource = key.substring(4);
                String label = state.getString(key, "");
                // Pre-rename 家計簿 category labels.
                if ("資産".equals(subSource)
                        && "使った額".equals(label)) {
                    label = "支出";
                } else if ("資産".equals(subSource)
                        && "支払い管理".equals(label)) {
                    label = "口座引き落とし";
                }
                if (!label.isEmpty()) {
                    selectedSub.put(subSource, label);
                }
            }
        }
        mailQuery = state.getString("mailQuery", "");
        // Legacy bundles stored 未読 as the mail subcategory;
        // it is a display filter now.
        mailUnreadOnly = state.getBoolean("mailUnreadOnly", false)
                || "未読".equals(selectedSub.get("メール"));
        selectedSub.remove("メール");
        commentsNewest =
                state.getBoolean("commentsNewest", false);
        spentPrevMonth =
                state.getBoolean("spentPrevMonth", false);
        visibleCount = Math.max(CHUNK,
                state.getInt("visibleCount", CHUNK));
        pendingListPosition =
                state.getInt("listPosition", -1);
        pendingListOffset = state.getInt("listOffset", 0);
        listPosition = Math.max(0, pendingListPosition);
        pendingMailUid = state.getLong("pendingMailUid", 0);
        openMailRefresh =
                state.getBoolean("openMailRefresh", false);
        String screenName = state.getString("screen", "LIST");
        if ("DETAIL".equals(screenName)) {
            pendingDetailKey =
                    state.getString("detailKey", "");
            pendingDetailUrl =
                    state.getString("detailUrl", "");
            pendingDetailMailId =
                    state.getString("detailMailId", "");
            if (NewsStore.LEGACY_MAIL_UNREAD_KEY
                    .equals(pendingDetailKey)) {
                pendingDetailKey = "メール";
                mailUnreadOnly = true;
            }
            pendingDetailScrollY =
                    state.getInt("detailScrollY", 0);
            if (pendingDetailUrl.isEmpty()
                    && pendingDetailMailId.isEmpty()) {
                pendingDetailKey = "";
            }
        }
        Bundle kakuyomu = state.getBundle("kakuyomu");
        if (kakuyomu != null) {
            if (kakuyomuViewer == null) {
                kakuyomuViewer =
                        new KakuyomuViewer(this, this::bottomNav);
            }
            kakuyomuViewer.restoreState(kakuyomu, "");
        }
        if ("KAKUYOMU".equals(screenName)
                && KakuyomuViewer.SOURCE.equals(source)
                && kakuyomuViewer != null) {
            screen = Screen.KAKUYOMU;
            return true;
        }
        screen = Screen.LIST;
        return false;
    }

    private static boolean isKnownSource(String source) {
        if (source == null) return false;
        if (isNewsService(source)) return true;
        for (String known : SOURCES) {
            if (known.equals(source)) return true;
        }
        return false;
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        boolean inXxx = screen == Screen.XXX;
        String source = inXxx ? sourceBeforeXxx : selectedSource;
        if (!isKnownSource(source)
                || XXX_SOURCE.equals(source)
                || LlmViewer.SOURCE.equals(source)
                || MyHomeViewer.SOURCE.equals(source)) {
            source = DEFAULT_SOURCE;
        }
        out.putString("source", source);
        out.putString("sourceBeforeXxx", sourceBeforeXxx);
        out.putString("newsService", selectedNewsService);
        for (java.util.Map.Entry<String, String> entry
                : selectedSub.entrySet()) {
            out.putString("sub:" + entry.getKey(),
                    entry.getValue());
        }
        out.putString("mailQuery", mailQuery);
        out.putBoolean("mailUnreadOnly", mailUnreadOnly);
        out.putBoolean("commentsNewest", commentsNewest);
        out.putBoolean("spentPrevMonth", spentPrevMonth);
        out.putInt("visibleCount", visibleCount);
        int position = listPosition;
        int offset = 0;
        if (screen == Screen.LIST && listView != null) {
            if (pendingListPosition >= 0) {
                // Restore not applied yet: save the pending
                // position, not the unscrolled list's top.
                position = pendingListPosition;
                offset = pendingListOffset;
            } else {
                position = listView.getFirstVisiblePosition();
                View first = listView.getChildAt(0);
                if (first != null) offset = first.getTop();
            }
        }
        out.putInt("listPosition", position);
        out.putInt("listOffset", offset);
        out.putLong("pendingMailUid", pendingMailUid);
        out.putBoolean("openMailRefresh", openMailRefresh);
        String screenName;
        if (inXxx) {
            screenName = KakuyomuViewer.SOURCE.equals(source)
                    ? "KAKUYOMU" : "LIST";
        } else if (screen == Screen.DETAIL
                && currentArticle != null) {
            screenName = "DETAIL";
            out.putString("detailKey", currentKey());
            out.putString("detailUrl",
                    currentArticle.optString("url"));
            out.putString("detailMailId",
                    currentArticle.optString("mailId"));
            out.putInt("detailScrollY", detailScroll == null
                    ? 0 : detailScroll.getScrollY());
        } else if (screen == Screen.KAKUYOMU) {
            screenName = "KAKUYOMU";
        } else {
            // SETTINGS and LIST both restore as the list.
            screenName = "LIST";
        }
        out.putString("screen", screenName);
        if (kakuyomuViewer != null) {
            Bundle kakuyomu = new Bundle();
            kakuyomuViewer.saveState(kakuyomu, "");
            out.putBundle("kakuyomu", kakuyomu);
        }
    }

 
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (FelisNotificationActivity.consumePending(
                this, System.currentTimeMillis())) {
            openMuseApp();
            return;
        }
        long notifiedUid = MailNotificationActivity
                .consumePending(this,
                        System.currentTimeMillis());
        if (notifiedUid >= 0) {
            // Explicit notification tap: leave XXX (locking
            // it) and open the mail instead of ignoring it.
            pendingMailUid = notifiedUid;
            openMailRefresh = true;
            selectSource("メール");
            return;
        }
        // ニュース widget tap while already running: a
        // row tap opens that article, the title tap just
        // lands on the ニュース tab.
        if (intent.getBooleanExtra(
                NewsWidgetProvider.EXTRA_OPEN_NEWS, false)) {
            String widgetArticleUrl = intent.getStringExtra(
                    NewsWidgetProvider
                            .EXTRA_OPEN_ARTICLE_URL);
            if (widgetArticleUrl != null
                    && !widgetArticleUrl.isEmpty()) {
                openWidgetArticle(widgetArticleUrl);
            } else {
                selectSource(NEWS_SOURCE);
            }
        }
    }

    /**
     * ニュース widget row tap: open that article. Fast
     * path when the 主要 rows are already in memory;
     * otherwise ride pendingDetail so the detail opens
     * as soon as the cache load lands, with the news
     * list behind it for back navigation. Gone from
     * cache: stay on the news list.
     */
    private void openWidgetArticle(String url) {
        if (screen == Screen.XXX) exitXxx();
        if (kakuyomuViewer != null) {
            kakuyomuViewer.invalidateAsync();
        }
        if (llmViewer != null) llmViewer.close();
        if (isNewsService(selectedSource)) {
            for (int i = 0; i < articles.length(); i++) {
                JSONObject candidate =
                        articles.optJSONObject(i);
                if (candidate != null && url.equals(
                        candidate.optString("url"))) {
                    showDetail(candidate, 0);
                    return;
                }
            }
        }
        selectedSource = DEFAULT_SOURCE;
        selectedNewsService = DEFAULT_SOURCE;
        screen = Screen.LIST;
        pendingDetailKey = NewsStore.DEFAULT_CATEGORY;
        pendingDetailUrl = url;
        pendingDetailMailId = "";
        pendingDetailScrollY = 0;
        beginCategorySwitch();
        showList();
        loadCategoryAsync(true);
    }

    @Override
    protected void onActivityResult(int requestCode,
            int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        // llm-attach-v1: LLM tab image picker.
        if (requestCode == LlmViewer.PICK_IMAGE_REQUEST
                && llmViewer != null) {
            llmViewer.onImagePicked(
                    resultCode == RESULT_OK && data != null
                            ? data.getData() : null);
        }
        // llm-charref-v1: reference image picker.
        if (requestCode
                == LlmViewer.PICK_CHARREF_REQUEST
                && llmViewer != null) {
            llmViewer.onCharRefPicked(
                    resultCode == RESULT_OK && data != null
                            ? data.getData() : null);
        }
        if (requestCode == 4205
                && aiSearchFileCallback != null) {
            aiSearchFileCallback.onReceiveValue(
                    WebChromeClient.FileChooserParams
                            .parseResult(resultCode, data));
            aiSearchFileCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode,
            String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions,
                grantResults);
        boolean granted = grantResults.length > 0
                && grantResults[0] == android.content.pm
                        .PackageManager.PERMISSION_GRANTED;
        if (!granted) return;
        if (requestCode == 4204
                && "天気".equals(selectedSource)
                && screen == Screen.LIST) {
            // Location just granted: refetch instead of
            // keeping the fixed-default-point forecast.
            refresh(true);
        }
        if (requestCode == 4203) {
            new Thread(() -> MailNotifier.check(this),
                    "mail-notify").start();
        }
        if (requestCode == TrustedWifi.PERMISSION_REQUEST_CODE
                && screen == Screen.SETTINGS) {
            // SSID permission just granted: redraw settings
            // so the current SSID and register button show.
            showSettings();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        // Prime the trusted-Wi-Fi SSID cache while the
        // SSID is readable in the foreground, so background
        // read-aloud on the same connection stays allowed
        // (2026-12-26 report).
        TrustedWifi.ensureSsidTracking(this);
        TrustedWifi.wifiSsids(this);
        if (screen == Screen.MYHOME && myHomeViewer != null) {
            myHomeViewer.show();
        }
        if (FelisNotificationActivity.consumePending(
                this, System.currentTimeMillis())) {
            openMuseApp();
        }
        if (xxxPlayer != null) {
            // pauseTimers() is process-wide: always resume
            // on return, even when landing on another tab
            // (e.g. via a mail notification), or Kakuyomu
            // WebView JS timers stay stopped.
            xxxPlayer.resumeTimers();
        }
        // If install permission was just granted in
        // settings, re-prompt the pending update.
        AppUpdater.resumePendingInstall(this);
        if (screen == Screen.XXX && xxxPlayer != null) {
            xxxPlayer.onResume();
            NewsStore.notePrivateTrafficStart(this);
        }
        if (screen == Screen.AI_SEARCH
                && aiSearchWebView != null) {
            aiSearchWebView.onResume();
        }
        autoHandler.removeCallbacks(autoCheck);
        autoHandler.postDelayed(autoCheck, AUTO_CHECK_INTERVAL_MS);
        registerUnmeteredCallback();
        maybeAutoRefresh();
    }

    @Override
    protected void onPause() {
        if (myHomeViewer != null) myHomeViewer.close();
        if (screen == Screen.XXX && xxxPlayer != null) {
            NewsStore.notePrivateTrafficEnd(this);
            xxxPlayer.onPause();
        }
        if (screen == Screen.AI_SEARCH
                && aiSearchWebView != null) {
            aiSearchWebView.onPause();
        }
        autoHandler.removeCallbacks(autoCheck);
        unregisterUnmeteredCallback();
        // Shed half the thumbnail cache when leaving the foreground so
        // parallel apps get the memory back; visible rows re-decode
        // cheaply from disk on return.
        thumbCache.trimToSize(THUMB_CACHE_MAX_BYTES / 2);
        super.onPause();
    }

    @Override
    protected void onStop() {
        if (xxxPlayer != null) xxxPlayer.onStop();
        // Fully backgrounded: drop all decoded bitmaps. Articles stay
        // in the on-disk store; nothing here needs to survive.
        thumbCache.evictAll();
        super.onStop();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (xxxPlayer != null && level >= TRIM_MEMORY_RUNNING_LOW) {
            xxxPlayer.onTrimMemory(screen == Screen.XXX);
        }
        if (level >= TRIM_MEMORY_RUNNING_LOW
                && screen != Screen.AI_SEARCH) {
            destroyAiSearchWebView();
        }
        if (level >= TRIM_MEMORY_RUNNING_LOW) {
            // Decoded thumbnails are re-decodable from
            // disk; holding them under pressure is what
            // gets the process killed.
            thumbCache.evictAll();
        }
        if (level >= TRIM_MEMORY_BACKGROUND) {
            // Parsed category rows for every visited tab can
            // pin tens of MB; under real memory pressure drop
            // them (the displayed rows survive via
            // articles/mailAll, scroll positions stay for the
            // reload restore). TRIM_MEMORY_UI_HIDDEN (20) is
            // below BACKGROUND (40) and fires on every
            // backgrounding; clearing there made every return
            // a cold switch with full store re-parse and
            // thumbnail re-decode.
            categoryCache.clear();
            categoryFetchedAt.clear();
            categoryStoreStamps.clear();
            thumbCache.evictAll();
            placeholderBitmap = null;
            avatarBitmap = null;
            java.util.Arrays.fill(iconBitmaps, null);
        } else if (level >= TRIM_MEMORY_RUNNING_LOW) {
            thumbCache.trimToSize(THUMB_CACHE_MAX_BYTES / 2);
        }
    }

    @Override
    protected void onDestroy() {
        if (xxxPlayer != null) xxxPlayer.destroy();
        if (kakuyomuViewer != null) kakuyomuViewer.destroy();
        destroyAiSearchWebView();
        autoHandler.removeCallbacksAndMessages(null);
        if (pullSpinAnimator != null) pullSpinAnimator.cancel();
        thumbCache.evictAll();
        executor.shutdownNow();
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (screen == Screen.XXX && xxxPlayer != null) {
            xxxPlayer.onConfigurationChanged();
        }
    }

    /** Refresh as soon as Wi-Fi (unmetered) becomes available. */
    private void registerUnmeteredCallback() {
        if (networkCallback != null) return;
        ConnectivityManager cm =
                getSystemService(ConnectivityManager.class);
        if (cm == null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                runOnUiThread(() -> maybeAutoRefresh());
            }
            @Override
            public void onCapabilitiesChanged(Network network,
                    NetworkCapabilities caps) {
                if (caps.hasCapability(NetworkCapabilities
                        .NET_CAPABILITY_NOT_METERED)) {
                    runOnUiThread(() -> maybeAutoRefresh());
                }
            }
        };
        try {
            cm.registerNetworkCallback(new NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities
                            .NET_CAPABILITY_INTERNET)
                    .addCapability(NetworkCapabilities
                            .NET_CAPABILITY_NOT_METERED)
                    .build(), networkCallback);
        } catch (RuntimeException e) {
            networkCallback = null;
        }
    }

    private void unregisterUnmeteredCallback() {
        if (networkCallback == null) return;
        ConnectivityManager cm =
                getSystemService(ConnectivityManager.class);
        if (cm != null) {
            try {
                cm.unregisterNetworkCallback(networkCallback);
            } catch (RuntimeException ignored) {
            }
        }
        networkCallback = null;
    }

    static boolean shouldAutoRefresh(long now, long lastFetchAt,
            long lastAttemptAt, boolean unmetered, boolean refreshing,
            boolean hasArticles) {
        if (!unmetered || refreshing) return false;
        if (now - lastAttemptAt < AUTO_MIN_ATTEMPT_INTERVAL_MS) {
            return false;
        }
        // lastFetchAt == 0 with articles present means the cache load
        // has not landed yet; that load refreshes if stale itself.
        if (lastFetchAt == 0) return !hasArticles;
        return now - lastFetchAt >= AUTO_REFRESH_AGE_MS;
    }

    /** Aggregation time of the displayed 家計簿 rows (the
     *  older of the asset/card stamps), or 0 when unknown. */
    private long assetAggregatedAt() {
        long at = 0;
        for (int i = 0; i < articles.length(); i++) {
            JSONObject item = articles.optJSONObject(i);
            if (item == null) continue;
            for (String key : new String[] {
                    "assetUpdatedAt", "cardUpdatedAt"}) {
                long value = item.optLong(key, 0);
                if (value > 0 && (at == 0 || value < at)) {
                    at = value;
                }
            }
        }
        return at;
    }

    /**
     * 家計簿 revalidation aligned to the 08:00/20:00
     * aggregation: when the displayed payload predates the
     * latest scheduled run, opening the tab (or returning
     * to the app) revalidates once instead of waiting for
     * the 3h sync rotation, whose anchor drifts from the
     * aggregation times. Wi-Fi/unmetered only, like every
     * automatic refresh; manual pull works on any network.
     * Attempt-throttled so a genuinely delayed aggregation
     * is retried at most every 30 min, and the conditional
     * (ETag) fetch makes an unchanged answer nearly free.
     */
    /** True only when the running refresh is this very
     *  category; another category's job no longer blocks
     *  auto-refresh here (it queues behind it instead). */
    private boolean refreshingCurrentCategory() {
        return refreshing
                && currentKey().equals(refreshingCategory);
    }

    /** Running or queued refresh covers the visible
     *  category (status line / pull label wording). */
    private boolean refreshCoversCurrentCategory() {
        return refreshingCurrentCategory()
                || currentKey().equals(pendingRefreshCategory);
    }

    private boolean maybeAssetSlotRefresh(long now) {
        if (!"資産".equals(selectedSource)
                || refreshingCurrentCategory()
                || !isUnmetered(this)
                || now - lastAutoRefreshAttemptAt
                        < AUTO_MIN_ATTEMPT_INTERVAL_MS
                || !NewsStore.aggregationSlotDue(
                        assetAggregatedAt(), now)) {
            return false;
        }
        lastAutoRefreshAttemptAt = now;
        refresh(true);
        return true;
    }

    private void maybeAutoRefresh() {
        if (screen != Screen.LIST) return;
        long now = System.currentTimeMillis();
        if (maybeAssetSlotRefresh(now)) return;
        // 株価 moves fast: on Wi-Fi refresh it every ~5 min while
        // visible (still attempt-throttled, never excessive).
        if (isStockCategory() && isUnmetered(this)
                && !refreshingCurrentCategory()
                && now - lastAutoRefreshAttemptAt >= 5L * 60 * 1000
                && (lastFetchAt == 0
                        || now - lastFetchAt >= 5L * 60 * 1000)) {
            lastAutoRefreshAttemptAt = now;
            refresh(true);
            return;
        }
        if (!shouldAutoRefresh(now, lastFetchAt,
                lastAutoRefreshAttemptAt, isUnmetered(this),
                refreshingCurrentCategory(),
                articles.length() > 0)) {
            return;
        }
        lastAutoRefreshAttemptAt = now;
        refresh(true);
    }

    private SharedPreferences prefs() {
        return getSharedPreferences("news-ui", MODE_PRIVATE);
    }

    /** Type/NaN-safe font scale (corrupt prefs must not
     *  crash startup or propagate NaN into text sizes). */
    private float safeFontScale() {
        try {
            float value = prefs().getFloat("fontScale", 1f);
            if (Float.isNaN(value) || Float.isInfinite(value)) {
                return 1f;
            }
            return Math.max(0.8f, Math.min(1.5f, value));
        } catch (Exception e) {
            return 1f;
        }
    }

    static void schedulePeriodicRefresh(android.content.Context context) {
        JobScheduler scheduler =
                context.getSystemService(JobScheduler.class);
        if (scheduler == null) return;
        // App-wide periodic sync (settings 同期リズム, default
        // 3h). Off cancels the sync jobs outright; the mail
        // poll below is separate and always stays.
        if (NewsStore.syncCycleHours(context) == 0) {
            scheduler.cancel(SYNC_JOB_ID);
            scheduler.cancel(SYNC_NOW_JOB_ID);
        } else {
            // Re-scheduling on every launch resets the periodic
            // window, so frequent app opens could starve the
            // background jobs forever. Only (re)schedule when
            // missing or parameters changed. The tick is
            // linked to the rhythm, so a rhythm change
            // re-registers here (applySyncCycleHours calls
            // this); longer rhythms wake less often and take
            // a larger batch per run.
            long interval =
                    NewsStore.backgroundJobIntervalMs(context);
            JobInfo existing = scheduler.getPendingJob(SYNC_JOB_ID);
            if (existing == null
                    || existing.getIntervalMillis() != interval
                    || existing.getNetworkType()
                            != JobInfo.NETWORK_TYPE_UNMETERED
                    || !existing.isPersisted()) {
                JobInfo job = new JobInfo.Builder(SYNC_JOB_ID,
                        new ComponentName(
                                context, RefreshJobService.class))
                        // load-reduction-v1: wider flex
                        // window lets JobScheduler batch
                        // this wakeup with other jobs.
                        .setPeriodic(interval,
                                15L * 60 * 1000)
                        .setRequiredNetworkType(
                                JobInfo.NETWORK_TYPE_UNMETERED)
                        .setPersisted(true)
                        .build();
                scheduler.schedule(job);
            }
        }
        // New-mail notifications: realtime IMAP IDLE foreground
        // service is primary; this 15-min direct IMAP poll is
        // the fallback for when it is not running.
        JobInfo existingMail = scheduler.getPendingJob(MAIL_JOB_ID);
        if (existingMail == null
                || existingMail.getIntervalMillis()
                        != 15L * 60 * 1000
                || existingMail.getNetworkType()
                        != JobInfo.NETWORK_TYPE_ANY
                || !existingMail.isPersisted()) {
            JobInfo mailJob = new JobInfo.Builder(MAIL_JOB_ID,
                    new ComponentName(
                            context, RefreshJobService.class))
                    .setPeriodic(15L * 60 * 1000,
                            5L * 60 * 1000)
                    .setRequiredNetworkType(
                            JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build();
            scheduler.schedule(mailJob);
        }
    }

    /**
     * Applies a 同期リズム change from settings immediately:
     * persists it, registers/cancels the periodic job, and --
     * when the rhythm got shorter or was turned back on --
     * queues one unmetered catch-up run so categories that
     * are already due under the new rhythm refresh right away
     * (still Wi-Fi only) instead of waiting for the next
     * job window. Lengthening cancels any pending
     * catch-up. Turning off also stops a sync run in flight.
     * Returns the normalized rhythm actually applied.
     */
    static int applySyncCycleHours(
            android.content.Context context, int hours) {
        int previous = NewsStore.syncCycleHours(context);
        int applied = NewsStore.normalizeSyncCycleHours(hours);
        context.getSharedPreferences("news-ui", MODE_PRIVATE)
                .edit()
                .putInt(NewsStore.SYNC_CYCLE_PREF, applied)
                .apply();
        schedulePeriodicRefresh(context);
        JobScheduler scheduler =
                context.getSystemService(JobScheduler.class);
        if (scheduler == null) return applied;
        if (applied == 0) {
            NewsStore.backgroundCancelled = true;
        } else if (previous == 0 || applied < previous) {
            JobInfo catchUp = new JobInfo.Builder(SYNC_NOW_JOB_ID,
                    new ComponentName(
                            context, RefreshJobService.class))
                    .setMinimumLatency(0)
                    .setRequiredNetworkType(
                            JobInfo.NETWORK_TYPE_UNMETERED)
                    .setPersisted(true)
                    .build();
            scheduler.schedule(catchUp);
        } else if (applied > previous) {
            scheduler.cancel(SYNC_NOW_JOB_ID);
        }
        return applied;
    }

    private void schedulePeriodicRefresh() {
        schedulePeriodicRefresh(this);
    }

    /**
     * Automatic refresh (startup / category tap / periodic job) runs
     * only on an unmetered network, and -- once the user registered
     * a trusted Wi-Fi SSID in settings -- only on that Wi-Fi, so
     * public Wi-Fi counts as mobile data. Manual pull-to-refresh
     * is allowed on mobile data too. See TrustedWifi.
     */
    static boolean isUnmetered(android.content.Context context) {
        return TrustedWifi.isAutoSyncNetwork(context);
    }

    private float cachedDensity = 0f;

    private int dp(float value) {
        if (cachedDensity == 0f) {
            cachedDensity =
                    getResources().getDisplayMetrics().density;
        }
        return Math.round(value * cachedDensity);
    }

    // ---------- small view helpers ----------

    private TextView tv(String text, float sizeSp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private GradientDrawable rounded(int color, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radiusDp));
        return drawable;
    }

    private GradientDrawable outline(int strokeColor, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(Color.TRANSPARENT);
        drawable.setStroke(dp(1), strokeColor);
        drawable.setCornerRadius(dp(radiusDp));
        return drawable;
    }

    private View divider() {
        View view = new View(this);
        view.setBackgroundColor(BORDER);
        view.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 1));
        return view;
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.HORIZONTAL);
        layout.setGravity(Gravity.CENTER_VERTICAL);
        return layout;
    }

    private LinearLayout col() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private LinearLayout.LayoutParams weight(float w) {
        return new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, w);
    }

    /**
     * Horizontal spacer. Height must be explicit: a plain View with
     * WRAP_CONTENT height measures at the full AT_MOST spec size, so
     * in the detail top bar it grew to screen height and pushed the
     * article ScrollView (body + comments) entirely off-screen.
     */
    private View spacer() {
        View view = new View(this);
        view.setLayoutParams(new LinearLayout.LayoutParams(0, dp(1), 1f));
        return view;
    }

    private LinearLayout.LayoutParams wrap() {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    // ---------- List ----------

    private void showList() {
        if (!isKnownSource(selectedSource)) {
            selectedSource = DEFAULT_SOURCE;
        }
        screen = Screen.LIST;
        // Fixed heights for every chrome row and a fresh LayoutParams
        // per child. The previous wrap-content rows (with one shared
        // LayoutParams instance reused for six children) rendered on
        // device with a huge blank gap and the bottom nav pushed
        // off-screen; do not reintroduce either.
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        mailUnreadChip = null;
        boolean mailSource = "メール".equals(selectedSource);
        if (mailSource) {
            // Gmail-style chrome: hamburger + pill search bar +
            // account avatar, then inbox/unread filter chips.
            root.addView(mailTopBar(), fixedRow(64));
            root.addView(mailFilterRow(), fixedRow(48));
            if (!GmailImap.isConfigured(this)) {
                root.addView(mailSetupPanel());
            }
        } else if ("天気".equals(selectedSource)) {
            // Single Yahoo!天気-style panel; no category tabs.
            root.addView(topBar(), fixedRow(56));
        } else {
            root.addView(topBar(), fixedRow(56));
            if (!isNewsService(selectedSource)
                    && currentLabels().length > 1) {
                root.addView(categoryTabs(), fixedRow(54));
            }
        }

        statusView = tv(lastStatusText, 11, FAINT, false);
        statusView.setPadding(dp(14), 0, dp(14), 0);
        statusView.setGravity(Gravity.CENTER_VERTICAL);
        statusView.setSingleLine(true);
        statusView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        root.addView(statusView, fixedRow(24));
        View line = new View(this);
        line.setBackgroundColor(BORDER);
        root.addView(line, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 1));

        // Retain the ListView (and its scrap pool of row
        // views) across showList() calls: a fresh ListView
        // per tab/category switch threw away every recycled
        // row and rebuilt the visible screen from scratch.
        // The adapter was already retained; now the view
        // that owns the recycling is too. Detach from the
        // outgoing root first (a view has one parent).
        if (listView == null) listView = new ListView(this);
        detachFromParent(listView);
        // A fresh ListView used to reset pull/swipe
        // transforms implicitly; the retained one must
        // not carry a half-finished gesture offset (or a
        // cancelled entrance alpha) into the next screen.
        listView.animate().cancel();
        listView.setTranslationX(0f);
        listView.setTranslationY(0f);
        listView.setAlpha(1f);
        listSelectionRestore = true;
        listView.setBackgroundColor(BG);
        // Mail rows are separated cards (Gmail-style), so no
        // hairline divider between them.
        listView.setDivider(new android.graphics.drawable
                .ColorDrawable(mailSource
                        ? Color.TRANSPARENT : BORDER));
        listView.setDividerHeight(mailSource ? dp(2) : 1);
        listView.setSelector(android.R.color.transparent);
        listView.setOnItemClickListener((parent, view, position, id) -> {
            listPosition = position;
            JSONObject article = articles.optJSONObject(position);
            if (article != null
                    && !article.optBoolean("weatherPanel")
                    && !article.optBoolean("weatherRadar")) {
                showDetail(article, 0);
            }
        });
        listView.setOnScrollListener(new AbsListView.OnScrollListener() {
            @Override
            public void onScrollStateChanged(AbsListView view, int state) {}
            @Override
            public void onScroll(AbsListView view, int firstVisible,
                                 int visible, int total) {
                if (pendingListPosition < 0) {
                    listPosition = firstVisible;
                }
                if (total > 0 && firstVisible + visible >= total - 5
                        && visibleCount < articles.length()) {
                    visibleCount = Math.min(articles.length(),
                            visibleCount + CHUNK);
                    if (listAdapter != null) {
                        listAdapter.notifyDataSetChanged();
                    }
                    updateStatus();
                }
            }
        });
        listView.setOnTouchListener(this::onListTouch);
        FrameLayout listArea = new FrameLayout(this);
        listArea.setBackgroundColor(BG);
        listArea.addView(listView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        if (emptyView == null) {
            emptyView = tv("", 14, GRAY, false);
        }
        detachFromParent(emptyView);
        emptyView.setText(mailSource
                        ? "メールがありません。\n"
                                + "下に引っ張って取得してください。"
                        : "天気".equals(selectedSource)
                                ? "天気データがありません。\n"
                                        + "下に引っ張って取得してください。"
                                        : "資産".equals(selectedSource)
                                        ? "データがありません。\n"
                                                + "下に引っ張って取得してください。"
                                        : "記事がありません。下に引っ張って取得してください。");
        emptyView.setVisibility(View.GONE);
        emptyView.setGravity(Gravity.CENTER);
        emptyView.setPadding(dp(24), dp(24), dp(24), dp(24));
        // Empty state overlays the list; route its touches through
        // the same handler so pull/swipe still work with no articles.
        emptyView.setOnTouchListener(this::onListTouch);
        // Visibility is managed in refreshList() directly; relying on
        // ListView.setEmptyView left the area blank when no adapter
        // had been set yet (cache still loading / load failed).
        listArea.addView(emptyView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        // Pull-to-refresh indicator, revealed above the list as the
        // user drags down from the top (no AndroidX SwipeRefreshLayout
        // in the manual build pipeline, so this is hand-rolled).
        if (pullIndicator == null) {
            pullIndicator = row();
            pullIndicator.setGravity(Gravity.CENTER);
            pullIndicator.setBackgroundColor(BG2);
        }
        detachFromParent(pullIndicator);
        if (pullIndicator.getChildCount() == 0) {
            // ↻ glyph doubles as the pull/refresh animation:
            // it rotates with the drag distance while
            // pulling, then spins freely while refreshing.
            pullSpinner = tv("↻", 20, BLUE, true);
            pullSpinner.setGravity(Gravity.CENTER);
            pullSpinner.setContentDescription("更新アニメーション");
            pullIndicator.addView(pullSpinner,
                    new LinearLayout.LayoutParams(dp(28), dp(28)));
            pullLabel = tv("引っ張って更新", 13, BLUE, true);
            pullLabel.setGravity(Gravity.CENTER);
            pullIndicator.addView(pullLabel);
        }
        pullIndicator.setVisibility(View.GONE);
        pullIndicator.setTranslationY(-dp(48));
        FrameLayout.LayoutParams pullParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        pullParams.gravity = Gravity.TOP;
        listArea.addView(pullIndicator, pullParams);
        pulling = false;
        pullOffset = 0;
        root.addView(listArea, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(bottomNav(), fixedRow(62));
        setContentViewWithInsets(root);
        refreshList();
    }

    private static void detachFromParent(View view) {
        if (view.getParent() instanceof ViewGroup) {
            ((ViewGroup) view.getParent()).removeView(view);
        }
    }

    /** Android 15 edge-to-edge: pad roots by system bars so
     *  top/bottom bars are not under status/gesture bars.
     *  XXX immersive keeps its own full-screen root. */
    void setContentViewWithInsets(View root) {
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars());
            v.setPadding(bars.left, bars.top, bars.right,
                    bars.bottom);
            return insets;
        });
        setContentView(root);
        root.requestApplyInsets();
        runPendingTransition(root);
    }

    private LinearLayout.LayoutParams fixedRow(int heightDp) {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(heightDp));
    }

    /** Settings top-left, centered logo, and on ニュース
     * a Google AI検索 button at the top right. */
    private LinearLayout topBar() {
        LinearLayout bar = row();
        bar.setPadding(dp(10), dp(8), dp(10), dp(8));
        TextView settings = tv("⚙", 22, GRAY, false);
        settings.setGravity(Gravity.CENTER);
        settings.setContentDescription("設定");
        settings.setOnClickListener(v -> showSettings());
        pressable(settings);
        bar.addView(settings, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout logo = col();
        logo.setGravity(Gravity.CENTER_HORIZONTAL);
        String logoText = isNewsService(selectedSource)
                ? NEWS_SOURCE
                : "Gigazine".equals(selectedSource)
                        ? "GIGAZINE"
                        : "資産".equals(selectedSource)
                                ? "家計簿"
                                : "メール".equals(selectedSource)
                                        ? "メール"
                                        : selectedSource;
        TextView logoMain = tv(logoText, 19, INK, true);
        logoMain.setTypeface(Typeface.create(Typeface.SERIF, Typeface.BOLD));
        logoMain.setGravity(Gravity.CENTER);
        logo.addView(logoMain);
        bar.addView(logo, weight(1f));
        if (isNewsService(selectedSource)) {
            // ニュース header right: Google AI検索, opened
            // in-app (results stay inside くらし).
            ImageView search = new ImageView(this);
            search.setImageResource(R.drawable.ic_search);
            search.setColorFilter(GRAY);
            search.setScaleType(ImageView.ScaleType.FIT_CENTER);
            search.setPadding(dp(12), dp(12), dp(12), dp(12));
            search.setContentDescription("Google AI検索");
            search.setOnClickListener(
                    v -> showGoogleAiSearch());
            pressable(search);
            bar.addView(search, new LinearLayout.LayoutParams(
                    dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        } else {
            // Balance the settings button so the logo stays
            // centered. No refresh button: pull down at the
            // list top to refresh.
            View balance = new View(this);
            bar.addView(balance, new LinearLayout.LayoutParams(
                    dp(44), dp(1)));
        }
        return bar;
    }



    /** Web pages stay inside the AI検索 WebView; only
     * non-web schemes (tel:, mailto:, intent:, ...) leave. */
    static boolean isAiSearchInAppUrl(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        return "https".equalsIgnoreCase(scheme)
                || "http".equalsIgnoreCase(scheme)
                || "about".equalsIgnoreCase(scheme)
                || "blob".equalsIgnoreCase(scheme)
                || "data".equalsIgnoreCase(scheme);
    }

    /** AI Mode results URL for one question. */
    static String googleAiSearchUrl(String query) {
        return GOOGLE_AI_SEARCH_URL + "&q="
                + Uri.encode(query.trim());
    }

    /**
     * Google AI検索, seamless from ニュース: tapping the
     * header button lands on a native dark input with the
     * keyboard already up (the Google page pre-warms in a
     * hidden WebView while typing), submitting goes
     * straight to the AI answer, and leaving and re-entering
     * restores the same conversation instead of starting
     * over. The kept WebView is dropped when leaving
     * ニュース for another tab or under memory pressure.
     * AI Mode works signed out; first-party cookies persist
     * on device if the user signs in there anyway.
     */
    private void showGoogleAiSearch() {
        aiSearchReturnArticle = null;
        if (aiSearchHasResults && aiSearchWebView != null) {
            showAiSearchResults(null);
        } else {
            showAiSearchInput("", null);
        }
    }

    /** Article detail entry: question prefilled with the
     * headline, one-tap prompt chips, back to the article. */
    private void showGoogleAiSearchForArticle(
            JSONObject article) {
        aiSearchReturnArticle = article;
        aiSearchReturnScrollY = detailScroll == null
                ? 0 : detailScroll.getScrollY();
        showAiSearchInput(article.optString("title"),
                article.optString("title"));
    }

    private void showAiSearchInput(String prefill,
            String articleTitle) {
        saveDisplayedScroll();
        pendingTransition = TRANSITION_FORWARD;
        screen = Screen.AI_SEARCH;
        aiSearchShowingInput = true;
        aiSearchInputFromArticle = articleTitle != null;
        aiSearchProgress = null;
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        LinearLayout bar = row();
        bar.setPadding(dp(8), dp(6), dp(12), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("戻る");
        back.setOnClickListener(v -> {
            if (aiSearchHasResults
                    && aiSearchWebView != null
                    && !aiSearchInputFromArticle) {
                // New-question input over an existing
                // conversation: back returns to it.
                showAiSearchResults(null);
            } else {
                closeGoogleAiSearch();
            }
        });
        pressable(back);
        bar.addView(back, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout pill = row();
        pill.setBackground(rounded(BG2, 28));
        pill.setPadding(dp(18), 0, dp(4), 0);
        EditText input = new EditText(this);
        input.setHint("AIに聞く");
        input.setTextColor(INK);
        input.setHintTextColor(GRAY);
        input.setTextSize(16);
        input.setSingleLine(true);
        input.setBackgroundColor(Color.TRANSPARENT);
        input.setPadding(0, dp(12), 0, dp(12));
        input.setInputType(android.text.InputType.TYPE_CLASS_TEXT
                | android.text.InputType
                        .TYPE_TEXT_VARIATION_NORMAL);
        input.setImeHintLocales(android.os.LocaleList.forLanguageTags("ja-JP"));
        input.setImportantForAutofill(
                android.view.View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setImeOptions(android.view.inputmethod
                .EditorInfo.IME_ACTION_SEARCH);
        input.setContentDescription("AI検索の質問");
        input.setText(prefill);
        input.setSelection(prefill.length());
        input.setOnEditorActionListener((v, actionId,
                event) -> {
            submitAiSearch(input.getText().toString());
            return true;
        });
        pill.addView(input, weight(1f));
        bar.addView(pill, weight(1f));
        root.addView(bar, fixedRow(60));

        // One-tap prompts: for an article, headline + angle;
        // otherwise this session's recent questions.
        LinearLayout chips = col();
        chips.setPadding(dp(16), dp(10), dp(16), dp(10));
        if (articleTitle != null && !articleTitle.isEmpty()) {
            for (String angle : new String[]{
                    "要約して", "背景を教えて",
                    "今後の影響は？"}) {
                chips.addView(aiSearchChip(angle, () ->
                        submitAiSearch(articleTitle + " "
                                + angle)));
            }
        } else {
            for (String recent : aiSearchRecentQueries) {
                chips.addView(aiSearchChip(recent, () ->
                        submitAiSearch(recent)));
            }
        }
        root.addView(chips);

        // Pre-warm the Google page behind the input so the
        // answer starts loading the moment the question is
        // submitted; an existing conversation stays as-is.
        WebView webView = ensureAiSearchWebView();
        detachFromParent(webView);
        webView.setVisibility(View.GONE);
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        if (!aiSearchHasResults
                && webView.getUrl() == null) {
            webView.loadUrl(GOOGLE_AI_SEARCH_URL);
        }
        setContentViewWithInsets(root);
        input.requestFocus();
        input.post(() -> {
            android.view.inputmethod.InputMethodManager imm =
                    (android.view.inputmethod
                            .InputMethodManager)
                            getSystemService(
                                    INPUT_METHOD_SERVICE);
            if (imm != null) {
                imm.showSoftInput(input,
                        android.view.inputmethod
                                .InputMethodManager
                                .SHOW_IMPLICIT);
            }
        });
    }

    private TextView aiSearchChip(String label,
            Runnable action) {
        TextView chip = tv(label, 14, INK, false);
        chip.setSingleLine(true);
        chip.setEllipsize(android.text.TextUtils
                .TruncateAt.END);
        chip.setGravity(Gravity.CENTER_VERTICAL);
        chip.setPadding(dp(16), dp(10), dp(16), dp(10));
        chip.setMinHeight(dp(48));
        chip.setBackground(outline(BORDER, 24));
        chip.setOnClickListener(v -> action.run());
        pressable(chip);
        LinearLayout.LayoutParams params =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        params.bottomMargin = dp(10);
        chip.setLayoutParams(params);
        return chip;
    }

    private void submitAiSearch(String query) {
        String trimmed = query == null ? "" : query.trim();
        if (trimmed.isEmpty()) return;
        aiSearchRecentQueries.remove(trimmed);
        aiSearchRecentQueries.add(0, trimmed);
        while (aiSearchRecentQueries.size() > 5) {
            aiSearchRecentQueries.remove(
                    aiSearchRecentQueries.size() - 1);
        }
        hideKeyboard();
        aiSearchClearHistoryOnFinish = true;
        showAiSearchResults(googleAiSearchUrl(trimmed));
    }

    private void hideKeyboard() {
        android.view.inputmethod.InputMethodManager imm =
                (android.view.inputmethod.InputMethodManager)
                        getSystemService(INPUT_METHOD_SERVICE);
        View focus = getCurrentFocus();
        if (imm != null && focus != null) {
            imm.hideSoftInputFromWindow(
                    focus.getWindowToken(), 0);
        }
    }

    /** Results phase; url == null restores the kept
     * conversation without reloading it. */
    private void showAiSearchResults(String url) {
        hideKeyboard();
        pendingTransition = TRANSITION_FORWARD;
        screen = Screen.AI_SEARCH;
        aiSearchShowingInput = false;
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        LinearLayout bar = row();
        bar.setPadding(dp(8), dp(6), dp(8), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("戻る");
        back.setOnClickListener(v -> closeGoogleAiSearch());
        pressable(back);
        bar.addView(back, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        TextView title = tv("Google AI検索", 16, INK, true);
        title.setGravity(Gravity.CENTER_VERTICAL);
        bar.addView(title, weight(1f));
        ImageView fresh = new ImageView(this);
        fresh.setImageResource(R.drawable.ic_search);
        fresh.setColorFilter(GRAY);
        fresh.setScaleType(ImageView.ScaleType.FIT_CENTER);
        fresh.setPadding(dp(12), dp(12), dp(12), dp(12));
        fresh.setContentDescription("新しい質問");
        fresh.setOnClickListener(
                v -> showAiSearchInput("", null));
        pressable(fresh);
        bar.addView(fresh, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        TextView reload = tv("↻", 22, GRAY, false);
        reload.setGravity(Gravity.CENTER);
        reload.setContentDescription("再読み込み");
        reload.setOnClickListener(v -> {
            if (aiSearchWebView != null) {
                aiSearchWebView.reload();
            }
        });
        pressable(reload);
        bar.addView(reload, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(bar, fixedRow(52));

        ProgressBar progress = new ProgressBar(this, null,
                android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(true);
        progress.setContentDescription("読み込み中");
        progress.setVisibility(url == null
                ? View.GONE : View.VISIBLE);
        aiSearchProgress = progress;
        root.addView(progress, fixedRow(2));

        WebView webView = ensureAiSearchWebView();
        detachFromParent(webView);
        webView.setVisibility(View.VISIBLE);
        webView.onResume();
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentViewWithInsets(root);
        if (url != null) {
            aiSearchHasResults = true;
            webView.loadUrl(url);
        }
    }

    private WebView ensureAiSearchWebView() {
        if (aiSearchWebView != null) return aiSearchWebView;
        WebView webView = new WebView(this);
        aiSearchWebView = webView;
        webView.setBackgroundColor(Color.WHITE);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        // Same mobile-Chrome UA as the other in-app pages:
        // the default WebView UA gets a reduced Google page.
        settings.setUserAgentString(NewsStore.UA);
        settings.setSaveFormData(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(
                WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        // Source links often target a new window; route them
        // back into this same WebView instead of dropping
        // them or leaving the app.
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance()
                .setAcceptThirdPartyCookies(webView, false);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view,
                    int newProgress) {
                if (aiSearchProgress != null) {
                    aiSearchProgress.setVisibility(
                            newProgress >= 100
                                    ? View.GONE
                                    : View.VISIBLE);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view,
                    android.webkit.ValueCallback<Uri[]>
                            filePathCallback,
                    FileChooserParams fileChooserParams) {
                // AI Mode image/file attachment: hand the
                // system picker result back to the page.
                if (aiSearchFileCallback != null) {
                    aiSearchFileCallback.onReceiveValue(null);
                }
                aiSearchFileCallback = filePathCallback;
                try {
                    startActivityForResult(
                            fileChooserParams.createIntent(),
                            4205);
                    return true;
                } catch (Exception e) {
                    aiSearchFileCallback = null;
                    return false;
                }
            }

            @Override
            public boolean onCreateWindow(WebView view,
                    boolean isDialog, boolean isUserGesture,
                    android.os.Message resultMsg) {
                WebView popup = new WebView(
                        MainActivity.this);
                popup.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(
                            WebView v,
                            WebResourceRequest request) {
                        if (aiSearchWebView != null
                                && isAiSearchInAppUrl(
                                        request.getUrl())) {
                            aiSearchWebView.loadUrl(request
                                    .getUrl().toString());
                        } else {
                            openUrl(request.getUrl()
                                    .toString());
                        }
                        v.post(() -> v.destroy());
                        return true;
                    }

                    @Override
                    public boolean onRenderProcessGone(
                            WebView v,
                            RenderProcessGoneDetail detail) {
                        // Default handling kills the whole
                        // app process with no crash record;
                        // the popup is disposable.
                        CrashLog.recordNonFatal(
                                MainActivity.this,
                                "ai-search-popup-renderer",
                                new IllegalStateException(
                                        "renderer gone"));
                        v.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport =
                        (WebView.WebViewTransport)
                                resultMsg.obj;
                transport.setWebView(popup);
                resultMsg.sendToTarget();
                return true;
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(
                    WebView view, WebResourceRequest request) {
                if (isAiSearchInAppUrl(request.getUrl())) {
                    return false;
                }
                openUrl(request.getUrl().toString());
                return true;
            }

            @Override
            public void onPageFinished(WebView view,
                    String finishedUrl) {
                if (aiSearchProgress != null) {
                    aiSearchProgress.setVisibility(View.GONE);
                }
                if (aiSearchClearHistoryOnFinish
                        && finishedUrl != null
                        && finishedUrl.contains("udm=50")) {
                    // The pre-warmed top page must not sit
                    // in back history under the answer.
                    view.clearHistory();
                    aiSearchClearHistoryOnFinish = false;
                }
                CookieManager.getInstance().flush();
            }

            @Override
            public boolean onRenderProcessGone(WebView view,
                    RenderProcessGoneDetail detail) {
                if (view != aiSearchWebView) return true;
                String retryUrl = view.getUrl();
                boolean wasInput = aiSearchShowingInput;
                destroyAiSearchWebView();
                if (screen != Screen.AI_SEARCH || isFinishing()
                        || isDestroyed()) {
                    return true;
                }
                if (wasInput) {
                    // Pre-warm died behind the input; the
                    // next submit recreates the WebView.
                    return true;
                }
                long now = System.currentTimeMillis();
                if (retryUrl != null && !retryUrl.isEmpty()
                        && now - aiSearchRendererGoneAt
                                > 10000) {
                    aiSearchRendererGoneAt = now;
                    showAiSearchResults(retryUrl);
                } else {
                    Toast.makeText(MainActivity.this,
                            "ページを表示できませんでした",
                            Toast.LENGTH_SHORT).show();
                    closeGoogleAiSearch();
                }
                return true;
            }
        });
        webView.setDownloadListener(
                (downloadUrl, userAgent, contentDisposition,
                        mimeType, contentLength) ->
                        openUrl(downloadUrl));
        return webView;
    }

    /** Leave AI検索 for the list or the article it came
     * from, keeping the conversation for re-entry. */
    private void closeGoogleAiSearch() {
        hideKeyboard();
        if (aiSearchWebView != null) {
            aiSearchWebView.onPause();
            detachFromParent(aiSearchWebView);
        }
        aiSearchProgress = null;
        pendingTransition = TRANSITION_BACK;
        JSONObject article = aiSearchReturnArticle;
        aiSearchReturnArticle = null;
        if (article != null) {
            showDetail(article, aiSearchReturnScrollY);
        } else {
            showList();
        }
    }

    private void destroyAiSearchWebView() {
        aiSearchHasResults = false;
        aiSearchClearHistoryOnFinish = false;
        if (aiSearchFileCallback != null) {
            aiSearchFileCallback.onReceiveValue(null);
            aiSearchFileCallback = null;
        }
        if (aiSearchWebView != null) {
            WebView view = aiSearchWebView;
            aiSearchWebView = null;
            view.stopLoading();
            detachFromParent(view);
            view.destroy();
        }
    }


    /** Settings from the カクヨム header gear. */
    void showSettingsFromKakuyomu() {
        settingsReturnToKakuyomu = true;
        showSettings();
    }

    /** Settings from the LLM header gear. Polling stops
     *  while settings is up; back reopens the tab and
     *  re-reads the session log. */
    void showSettingsFromLlm() {
        settingsReturnToLlm = true;
        if (llmViewer != null) llmViewer.close();
        showSettings();
    }

    /** xxx-reset-v1: confirm, then erase XXX device
     *  state only (see XxxPlayer.resetDeviceState). */
    private void confirmXxxReset() {
        new AlertDialog.Builder(this)
                .setMessage("XXX設定をリセットする？\n\n"
                        + "消えるもの：認証トークン、"
                        + "NG登録の未送信分とNG記録、"
                        + "再生順と最近見た記録、"
                        + "分類の選択、漫画サイトの"
                        + "保存データとCookie、"
                        + "小説の年齢確認・履歴・"
                        + "ランキングキャッシュ・文字設定。\n"
                        + "他のタブの設定は消えないよ。\n"
                        + "次にXXXを開くとき、"
                        + "認証トークンの再入力がいるよ。")
                .setPositiveButton("リセットする",
                        (dialog, which) -> {
                            if (xxxPlayer != null) {
                                xxxPlayer.resetSession();
                            }
                            XxxPlayer.resetDeviceState(this);
                            Toast.makeText(this,
                                    "XXX設定をリセットしたよ",
                                    Toast.LENGTH_SHORT)
                                    .show();
                        })
                .setNegativeButton("やめる", null)
                .show();
    }

    private void leaveSettings() {
        pendingTransition = TRANSITION_BACK;
        if (settingsReturnToLlm && llmViewer != null) {
            settingsReturnToLlm = false;
            selectedSource = LlmViewer.SOURCE;
            screen = Screen.LLM;
            llmViewer.show();
            return;
        }
        settingsReturnToLlm = false;
        if (settingsReturnToKakuyomu
                && kakuyomuViewer != null) {
            settingsReturnToKakuyomu = false;
            selectedSource = KakuyomuViewer.SOURCE;
            screen = Screen.KAKUYOMU;
            kakuyomuViewer.showList();
            return;
        }
        settingsReturnToKakuyomu = false;
        showList();
    }

    /**
     * Settings screen (top-left ⚙): a manual app-update check
     * button above current data usage (cache storage, cached
     * article/comment counts, this app's network traffic).
     * Stats are computed off the UI thread (whole-store parse).
     */
    private void showSettings() {
        // A mail account save in settings jumps straight to
        // the mail tab; keep the outgoing list position.
        saveDisplayedScroll();
        if (screen != Screen.SETTINGS) {
            pendingTransition = TRANSITION_FORWARD;
        }
        screen = Screen.SETTINGS;
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        LinearLayout bar = row();
        bar.setPadding(dp(8), dp(2), dp(12), dp(2));
        TextView back = tv("←", 24, INK, false);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("戻る");
        back.setOnClickListener(v -> leaveSettings());
        pressable(back);
        bar.addView(back, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        TextView title = tv("設定", 17, INK, true);
        title.setGravity(Gravity.CENTER_VERTICAL);
        bar.addView(title, weight(1f));
        root.addView(bar, fixedRow(48));
        root.addView(divider());

        LinearLayout body = col();
        body.setPadding(dp(16), dp(8), dp(16), dp(12));
        String version = "";
        try {
            version = getPackageManager()
                    .getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) {
        }
        LinearLayout updateRow = row();
        updateRow.addView(tv("アプリ更新", 15, INK, true),
                weight(1f));
        TextView versionView = tv("フェリス " + version, 13, GRAY,
                false);
        versionView.setGravity(Gravity.CENTER_VERTICAL);
        updateRow.addView(versionView);
        body.addView(updateRow);
        TextView updateButton = tv("アップデートを確認", 14, BLUE, true);
        updateButton.setGravity(Gravity.CENTER);
        updateButton.setPadding(dp(16), dp(8), dp(16), dp(8));
        updateButton.setBackground(outline(BLUE, 24));
        updateButton.setOnClickListener(v -> AppUpdater.checkNow(this));
        LinearLayout.LayoutParams updateParams = wrap();
        updateParams.topMargin = dp(8);
        body.addView(updateButton, updateParams);

        // lan-home-v1: home appliance buttons (LAN only).
        TextView homeTitle = tv("家電", 15, INK, true);
        homeTitle.setPadding(0, dp(14), 0, 0);
        body.addView(homeTitle);
        body.addView(homeControlPanel());

        TextView usageTitle = tv("データ使用量", 15, INK, true);
        usageTitle.setPadding(0, dp(14), 0, 0);
        body.addView(usageTitle);
        // Show the previous computation immediately so the
        // section does not jump from a one-line "集計中…" to
        // the full multi-line result (layout flicker). The
        // fresh value is computed in the background below and
        // swapped in only when it actually changed.
        String storedUsage = prefs().getString(
                "settings-usage-text", "");
        // Pre-reset label from an older version; the
        // recomputation below replaces it.
        final String cachedUsage = storedUsage.contains("通信量")
                && !storedUsage.contains("リセット後")
                ? "" : storedUsage;
        TextView usage = tv(cachedUsage.isEmpty()
                ? "集計中…" : cachedUsage, 13, GRAY, false);
        usage.setPadding(0, dp(6), 0, 0);
        usage.setLineSpacing(0, 1.25f);
        // Reserve the result height even before the first
        // computation ever finishes.
        usage.setMinLines(cachedUsage.isEmpty() ? 4
                : Math.min(6,
                        cachedUsage.split("\n").length));
        body.addView(usage);
        TextView usageReset = tv("通信量をリセット", 13, BLUE,
                false);
        usageReset.setPadding(0, dp(6), 0, 0);
        usageReset.setOnClickListener(v -> {
            NewsStore.resetTraffic(this);
            new Thread(() -> {
                String text;
                try {
                    text = formatUsage(
                            NewsStore.usageStats(this));
                } catch (Throwable e) {
                    text = "集計に失敗しました";
                }
                String result = text;
                prefs().edit()
                        .putString("settings-usage-text", result)
                        .apply();
                runOnUiThread(() -> {
                    if (screen == Screen.SETTINGS) {
                        usage.setText(result);
                    }
                });
            }, "news-usage-reset").start();
        });
        body.addView(usageReset);

        TextView syncTitle = tv("同期リズム", 15, INK, true);
        syncTitle.setPadding(0, dp(14), 0, 0);
        body.addView(syncTitle);
        body.addView(syncCyclePanel());

        TextView wifiTitle = tv("信頼するWi-Fi", 15, INK, true);
        wifiTitle.setPadding(0, dp(14), 0, 0);
        body.addView(wifiTitle);
        body.addView(trustedWifiPanel());

        TextView assetsTitle = tv("家計簿タブ", 15, INK, true);
        assetsTitle.setPadding(0, dp(14), 0, 0);
        body.addView(assetsTitle);
        TextView assetsNote = tv(
                "毎朝8時・夜8時に集計して表示。設定不要。",
                13, GRAY, false);
        assetsNote.setPadding(0, dp(6), 0, 0);
        body.addView(assetsNote);

        TextView pairingTitle = tv("端末ペアリング", 15, INK, true);
        pairingTitle.setPadding(0, dp(14), 0, 0);
        body.addView(pairingTitle);
        body.addView(pairingPanel());

        // settings-backup-v1: tablet settings backup.
        TextView backupTitle = tv("タブレットへバックアップ",
                15, INK, true);
        backupTitle.setPadding(0, dp(14), 0, 0);
        body.addView(backupTitle);
        body.addView(settingsBackupPanel());

        TextView felisTitle = tv("フェリス受信", 15, INK, true);
        felisTitle.setPadding(0, dp(14), 0, 0);
        body.addView(felisTitle);
        body.addView(felisInboxPanel());

        TextView mailTitle = tv("メール", 15, INK, true);
        mailTitle.setPadding(0, dp(14), 0, 0);
        body.addView(mailTitle);
        LinearLayout mailPanel = mailSetupPanel();
        mailPanel.setPadding(0, dp(6), 0, 0);
        mailPanel.setBackgroundColor(BG);
        body.addView(mailPanel);

        TextView kakuyomuTitle = tv("カクヨム", 15, INK, true);
        kakuyomuTitle.setPadding(0, dp(14), 0, 0);
        body.addView(kakuyomuTitle);
        body.addView(kakuyomuAccountPanel());

        // xxx-reset-v1: XXX device-state reset. No
        // destination or URL is shown; the dialog lists
        // only what is erased, in plain words.
        TextView xxxTitle = tv("XXX", 15, INK, true);
        xxxTitle.setPadding(0, dp(14), 0, 0);
        body.addView(xxxTitle);
        TextView xxxNote = tv(
                "開かなくなったとき用。端末に保存された"
                        + "XXXの設定だけを消すよ。",
                13, GRAY, false);
        xxxNote.setPadding(0, dp(6), 0, 0);
        body.addView(xxxNote);
        TextView xxxReset = tv("XXX設定をリセット", 14,
                BLUE, true);
        xxxReset.setGravity(Gravity.CENTER);
        xxxReset.setPadding(dp(16), dp(8), dp(16), dp(8));
        xxxReset.setBackground(outline(BLUE, 24));
        xxxReset.setOnClickListener(
                v -> confirmXxxReset());
        LinearLayout.LayoutParams xxxParams = wrap();
        xxxParams.topMargin = dp(8);
        body.addView(xxxReset, xxxParams);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BG);
        scroll.addView(body);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentViewWithInsets(root);

        new Thread(() -> {
            String text;
            try {
                text = formatUsage(NewsStore.usageStats(this));
            } catch (Throwable e) {
                text = "集計に失敗しました";
            }
            String result = text;
            if (!result.equals(cachedUsage)) {
                prefs().edit()
                        .putString("settings-usage-text", result)
                        .apply();
            }
            runOnUiThread(() -> {
                if (screen == Screen.SETTINGS
                        && !result.equals(
                                usage.getText().toString())) {
                    usage.setText(result);
                }
            });
        }, "news-usage").start();
    }


    /**
     * lan-home-v1: TV / tablet screen / PC power buttons.
     * LAN only (trusted home Wi-Fi + signed bridge
     * requests, see LanDirect); outside home the buttons
     * are disabled and nothing is fetched. State is
     * fetched once when settings opens and after an
     * action, never in the background. Every action is
     * behind a confirmation dialog. No address is shown.
     */
    private LinearLayout homeControlPanel() {
        LinearLayout panel = col();
        panel.setPadding(0, dp(6), 0, 0);
        boolean home = LanDirect.homeWifi(this);
        TextView note = tv(home
                ? "家の中からだけ操作できるよ"
                : "家の中（家のWi-Fi）でだけ操作できるよ",
                13, GRAY, false);
        note.setPadding(0, 0, 0, dp(4));
        panel.addView(note);
        String[][] rows = {
                {"tv", "テレビ"},
                {"tablet", "タブレット画面"},
                {"pc", "PC電源"}};
        java.util.Map<String, TextView> states =
                new java.util.HashMap<>();
        for (String[] rowDef : rows) {
            String target = rowDef[0];
            LinearLayout line = row();
            line.setPadding(0, dp(4), 0, dp(4));
            line.addView(tv(rowDef[1], 14, INK, false),
                    weight(1f));
            TextView state = tv(home ? "確認中…" : "―",
                    13, GRAY, false);
            state.setGravity(Gravity.CENTER_VERTICAL);
            states.put(target, state);
            line.addView(state);
            for (String action : new String[]{"on", "off"}) {
                TextView button = tv(
                        "on".equals(action) ? "オン" : "オフ",
                        13, home ? BLUE : GRAY, true);
                button.setGravity(Gravity.CENTER);
                button.setPadding(dp(14), dp(6), dp(14),
                        dp(6));
                button.setBackground(outline(
                        home ? BLUE : BORDER, 24));
                LinearLayout.LayoutParams params = wrap();
                params.leftMargin = dp(8);
                if (home) {
                    button.setOnClickListener(v ->
                            confirmHomeAction(target,
                                    rowDef[1], action,
                                    states));
                }
                line.addView(button, params);
            }
            panel.addView(line);
        }
        if (home) {
            refreshHomeState(states);
        }
        return panel;
    }

    private void refreshHomeState(
            java.util.Map<String, TextView> states) {
        new Thread(() -> {
            String tv = "unknown";
            String tablet = "unknown";
            String pc = "unknown";
            try {
                org.json.JSONObject state =
                        LanDirect.requestJson(this, "GET",
                                "/v1/home/state", null);
                tv = state.optString("tv", "unknown");
                tablet = state.optString("tablet",
                        "unknown");
                pc = state.optString("pc", "unknown");
            } catch (Exception ignored) {
                // Bridge unreachable: states stay 不明.
            }
            String fTv = tv;
            String fTablet = tablet;
            String fPc = pc;
            runOnUiThread(() -> {
                if (screen != Screen.SETTINGS) return;
                states.get("tv").setText(
                        LanDirect.stateLabel(fTv));
                states.get("tablet").setText(
                        LanDirect.stateLabel(fTablet));
                states.get("pc").setText(
                        LanDirect.stateLabel(fPc));
            });
        }, "home-state").start();
    }

    private void confirmHomeAction(String target,
            String label, String action,
            java.util.Map<String, TextView> states) {
        if (!LanDirect.validTargetAction(target, action)) {
            return;
        }
        String verb = "on".equals(action)
                ? "オンにする" : "オフにする";
        String extra = "";
        if ("pc".equals(target) && "off".equals(action)) {
            extra = "\nLLMも一緒に終了するよ。";
        } else if ("tablet".equals(target)
                && "on".equals(action)) {
            extra = "\n11〜20時の睡眠時間帯でも、"
                    + "2時間だけ手動を優先するよ。";
        } else if ("tablet".equals(target)
                && "off".equals(action)) {
            extra = "\n2時間だけ手動を優先して、"
                    + "その後は通常スケジュールに戻るよ。";
        }
        new AlertDialog.Builder(this)
                .setMessage(label + "を" + verb + "？"
                        + extra)
                .setPositiveButton(verb, (dialog, which) ->
                        runHomeAction(target, action,
                                states))
                .setNegativeButton("やめる", null)
                .show();
    }

    private void runHomeAction(String target,
            String action,
            java.util.Map<String, TextView> states) {
        new Thread(() -> {
            String message;
            try {
                org.json.JSONObject body =
                        new org.json.JSONObject();
                body.put("target", target);
                body.put("action", action);
                org.json.JSONObject result =
                        LanDirect.requestJson(this, "POST",
                                "/v1/home/action", body);
                message = result.optString("message",
                        "操作したよ");
            } catch (Exception e) {
                message = "操作できなかったよ"
                        + "（家の中か確認してね）";
            }
            String text = message;
            runOnUiThread(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    android.widget.Toast.makeText(this,
                            text,
                            android.widget.Toast.LENGTH_LONG)
                            .show();
                }
            });
            try {
                Thread.sleep(2500);
            } catch (InterruptedException ignored) {
            }
            refreshHomeState(states);
        }, "home-action").start();
    }

    /**
     * 同期リズム picker: how often the whole app (ニュース /
     * 天気 / 株価 / 資産 / カクヨム etc.) auto-syncs in the
     * background, Wi-Fi only. Applies immediately via
     * {@link #applySyncCycleHours}; mail new-arrival
     * notifications are not part of this rhythm.
     */
    private LinearLayout syncCyclePanel() {
        LinearLayout panel = col();
        panel.setPadding(0, dp(6), 0, 0);
        TextView note = tv("信頼Wi-Fi接続時に定期同期（メール通知は対象外）",
                13, GRAY, false);
        note.setPadding(0, 0, 0, dp(8));
        panel.addView(note);
        LinearLayout chips = row();
        int[] options = NewsStore.SYNC_CYCLE_OPTIONS_HOURS;
        TextView[] chipViews = new TextView[options.length];
        for (int i = 0; i < options.length; i++) {
            int hours = options[i];
            String label = hours == 0 ? "オフ" : hours + "時間";
            TextView chip = tv(label, 14, INK, false);
            chip.setGravity(Gravity.CENTER);
            chip.setSingleLine(true);
            chip.setPadding(dp(4), dp(5), dp(4), dp(5));
            chip.setMinHeight(dp(40));
            chip.setContentDescription("同期リズム " + label);
            chip.setOnClickListener(v -> {
                int applied = applySyncCycleHours(this, hours);
                styleSyncCycleChips(chipViews, options, applied);
            });
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(
                            0, ViewGroup.LayoutParams.WRAP_CONTENT,
                            1f);
            if (i > 0) params.leftMargin = dp(8);
            chips.addView(chip, params);
            chipViews[i] = chip;
        }
        styleSyncCycleChips(chipViews, options,
                NewsStore.syncCycleHours(this));
        panel.addView(chips);
        return panel;
    }

    private void styleSyncCycleChips(TextView[] chipViews,
            int[] options, int selectedHours) {
        for (int i = 0; i < chipViews.length; i++) {
            boolean selected = options[i] == selectedHours;
            chipViews[i].setTextColor(
                    selected ? Color.WHITE : GRAY);
            chipViews[i].setTypeface(selected
                    ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
            chipViews[i].setBackground(selected
                    ? rounded(Color.rgb(37, 84, 160), 18)
                    : outline(BORDER, 18));
            chipViews[i].setSelected(selected);
        }
    }

    /**
     * 信頼するWi-Fi: register the connected SSID so
     * automatic sync (同期リズム and foreground auto
     * refresh) runs only there; every other Wi-Fi --
     * public Wi-Fi included -- is treated like mobile
     * data. Manual pull-to-refresh is unaffected. With
     * nothing registered, automatic sync keeps the legacy
     * any-unmetered behaviour. Reading the SSID needs a
     * runtime permission (see TrustedWifi); without it the
     * panel offers the permission request instead, and an
     * unreadable SSID counts as untrusted.
     */
    private LinearLayout trustedWifiPanel() {
        LinearLayout panel = col();
        panel.setPadding(0, dp(6), 0, 0);
        TextView note = tv(
                "登録したWi-Fiでのみ自動更新と発話"
                        + "（登録外はモバイル扱い・無音）。"
                        + "未登録の間はWi-Fi接続時のみ発話"
                        + "（4Gでは無音）。"
                        + "Wi-Fi接続中でも通信が4Gなら無音。",
                13, GRAY, false);
        note.setPadding(0, 0, 0, dp(8));
        panel.addView(note);
        boolean onWifi = TrustedWifi.isOnWifi(this);
        String ssid = onWifi ? TrustedWifi.currentSsid(this)
                : null;
        java.util.List<String> trusted =
                TrustedWifi.trustedSsids(this);
        TextView current = tv(!onWifi
                        ? "接続中: Wi-Fi未接続"
                        : ssid != null
                                ? "接続中: " + ssid
                                        + (trusted.contains(ssid)
                                                ? "（信頼済み）"
                                                : "（未登録）")
                                : "接続中: SSIDを取得できません",
                13, GRAY, false);
        current.setPadding(0, 0, 0, dp(8));
        panel.addView(current);
        if (ssid != null && !trusted.contains(ssid)) {
            TextView register = tv("このWi-Fiを信頼する",
                    14, BLUE, true);
            register.setGravity(Gravity.CENTER);
            register.setPadding(dp(16), dp(8), dp(16), dp(8));
            register.setBackground(outline(BLUE, 24));
            register.setContentDescription("このWi-Fiを信頼する");
            register.setOnClickListener(v -> {
                if (TrustedWifi.addTrusted(this, ssid)) {
                    Toast.makeText(this, "信頼するWi-Fiに登録しました",
                            Toast.LENGTH_SHORT).show();
                    if (screen == Screen.SETTINGS) {
                        showSettings();
                    }
                }
            });
            panel.addView(register, wrap());
        } else if (ssid == null
                && !TrustedWifi.hasSsidPermission(this)) {
            TextView grant = tv("権限を許可してSSIDを表示",
                    14, BLUE, true);
            grant.setGravity(Gravity.CENTER);
            grant.setPadding(dp(16), dp(8), dp(16), dp(8));
            grant.setBackground(outline(BLUE, 24));
            grant.setContentDescription("権限を許可してSSIDを表示");
            grant.setOnClickListener(v -> requestPermissions(
                    new String[]{
                            TrustedWifi.permissionToRequest()},
                    TrustedWifi.PERMISSION_REQUEST_CODE));
            panel.addView(grant, wrap());
        } else if (ssid == null) {
            // The register button must never just vanish
            // (2026-12-26 report): when the SSID cannot be
            // read (Wi-Fi off, location off), keep a
            // button that explains and re-checks.
            TextView retry = tv(
                    onWifi ? "SSIDを取得できません（位置情報を確認）"
                            : "Wi-Fiに接続してから登録",
                    14, BLUE, true);
            retry.setGravity(Gravity.CENTER);
            retry.setPadding(dp(16), dp(8), dp(16), dp(8));
            retry.setBackground(outline(BLUE, 24));
            retry.setContentDescription("このWi-Fiを信頼する");
            retry.setOnClickListener(v -> {
                if (screen == Screen.SETTINGS) {
                    showSettings();
                }
            });
            panel.addView(retry, wrap());
        }
        if (trusted.isEmpty()) {
            TextView empty = tv("登録済み: なし", 13, GRAY,
                    false);
            empty.setPadding(0, dp(8), 0, 0);
            panel.addView(empty);
        } else {
            for (String entry : trusted) {
                LinearLayout line = row();
                line.setPadding(0, dp(6), 0, 0);
                TextView name = tv(entry, 13, INK, false);
                line.addView(name, weight(1f));
                TextView remove = tv("解除", 13, BLUE, true);
                remove.setGravity(Gravity.CENTER);
                remove.setPadding(dp(12), dp(6), dp(12), dp(6));
                remove.setBackground(outline(BORDER, 18));
                remove.setContentDescription(
                        "信頼Wi-Fi解除 " + entry);
                remove.setOnClickListener(v -> {
                    TrustedWifi.removeTrusted(this, entry);
                    if (screen == Screen.SETTINGS) {
                        showSettings();
                    }
                });
                line.addView(remove, wrap());
                panel.addView(line);
            }
        }
        return panel;
    }

    /**
     * 端末ペアリング: cloud reads （資産・クレカ・室温CO2)
     * authenticate with a per-device secret instead of a
     * secret embedded in the APK. The user types the one-time
     * code Muse issues; only the pairing state is shown.
     */
    /** Felis main-chat inbox toggles (receive / voice). */
    private LinearLayout felisInboxPanel() {
        LinearLayout panel = col();
        panel.setPadding(0, dp(6), 0, 0);
        TextView receive = tv("", 14, BLUE, false);
        Runnable refreshReceive = () -> receive.setText(
                "リアルタイム受信・読み上げ（モバイル可）: "
                        + (FelisInbox.enabled(this) ? "ON" : "OFF"));
        refreshReceive.run();
        receive.setOnClickListener(v -> {
            FelisInbox.setEnabled(this,
                    !FelisInbox.enabled(this));
            refreshReceive.run();
            // Bug check 2026-12-25: the toggle only flipped
            // a pref; the resident service never started or
            // stopped until the next launch/job.
            if (FelisInbox.enabled(this)) {
                MailIdleService.start(this);
                requestMailNotificationPermission();
            } else if (!GmailImap.isConfigured(this)) {
                MailIdleService.stop(this);
            }
        });
        panel.addView(receive);
        TextView voice = tv("", 14, BLUE, false);
        voice.setPadding(0, dp(6), 0, 0);
        Runnable refreshVoice = () -> voice.setText(
                "声で読み上げ: "
                        + (FelisInbox.voiceEnabled(this)
                                ? "ON" : "OFF"));
        refreshVoice.run();
        voice.setOnClickListener(v -> {
            FelisInbox.setVoiceEnabled(this,
                    !FelisInbox.voiceEnabled(this));
            refreshVoice.run();
        });
        panel.addView(voice);
        LinearLayout volumeRow = row();
        volumeRow.setPadding(0, dp(6), 0, 0);
        TextView volumeLabel = tv("読み上げ音量", 14, INK, false);
        volumeRow.addView(volumeLabel, weight(1f));
        TextView decrease = tv("−", 18, BLUE, true);
        decrease.setGravity(Gravity.CENTER);
        decrease.setPadding(dp(12), dp(4), dp(12), dp(4));
        decrease.setBackground(outline(BORDER, 18));
        decrease.setContentDescription("読み上げ音量を下げる");
        TextView volumeValue = tv("", 14, INK, true);
        volumeValue.setGravity(Gravity.CENTER);
        volumeValue.setMinWidth(dp(48));
        TextView increase = tv("＋", 18, BLUE, true);
        increase.setGravity(Gravity.CENTER);
        increase.setPadding(dp(12), dp(4), dp(12), dp(4));
        increase.setBackground(outline(BORDER, 18));
        increase.setContentDescription("読み上げ音量を上げる");
        Runnable refreshOffset = () -> {
            int value = FelisInbox.voiceVolumeOffset(this);
            volumeValue.setText(value > 0 ? "+" + value
                    : String.valueOf(value));
            decrease.setEnabled(value > FelisInbox
                    .VOICE_VOLUME_OFFSET_MIN);
            increase.setEnabled(value < FelisInbox
                    .VOICE_VOLUME_OFFSET_MAX);
        };
        refreshOffset.run();
        decrease.setOnClickListener(v -> {
            FelisInbox.setVoiceVolumeOffset(this,
                    FelisInbox.voiceVolumeOffset(this) - 1);
            refreshOffset.run();
        });
        increase.setOnClickListener(v -> {
            FelisInbox.setVoiceVolumeOffset(this,
                    FelisInbox.voiceVolumeOffset(this) + 1);
            refreshOffset.run();
        });
        volumeRow.addView(decrease, wrap());
        volumeRow.addView(volumeValue, wrap());
        volumeRow.addView(increase, wrap());
        panel.addView(volumeRow);
        // Voice test: synthesize a fixed sentence with
        // on-device Irodori (irodori-only-v1) so a silent
        // phone is diagnosable from settings.
        TextView voiceTest = tv("読み上げテスト", 14, BLUE, false);
        voiceTest.setPadding(0, dp(6), 0, 0);
        voiceTest.setOnClickListener(v -> {
            // Say which voice the test will use, so a
            // silent / Irodori test is diagnosable
            // (2026-12-31 Irodori silent-test report).
            String message;
            if (!FelisInbox.voiceEnabled(this)) {
                message = "声で読み上げがOFFだよ";
            } else if (IrodoriTts.available(this)) {
                message = "Irodori読み上げテストを合成するよ"
                        + "（初回は少し待ってね）";
            } else if (!IrodoriTts.enginePresent(this)) {
                message = "Irodoriエンジンが未同梱だよ"
                        + "（アプリ更新で直るよ）";
            } else if (IrodoriTts.enabled(this)
                    && !IrodoriTts.modelReady(this)) {
                message = "Irodoriモデル未取得だよ"
                        + "（下の取得ボタンから入れてね）";
            } else {
                message = "Irodori読み上げはOFFだよ";
            }
            Toast.makeText(this, message,
                    Toast.LENGTH_LONG).show();
            FelisInbox.testVoice(this);
        });
        panel.addView(voiceTest);
        // Irodori on-device synthesis (2026-12-31):
        // toggle (default ON; without the model read-
        // aloud is silent, irodori-only-v1), model state,
        // and the Wi-Fi-only one-time model fetch.
        // The model source is never shown.
        TextView irodoriToggle = tv("", 14, BLUE, false);
        irodoriToggle.setPadding(0, dp(6), 0, 0);
        Runnable refreshIrodoriToggle = () ->
                irodoriToggle.setText(
                        "Irodori読み上げ（端末合成）: "
                                + (IrodoriTts.enabled(this)
                                        ? "ON" : "OFF"));
        refreshIrodoriToggle.run();
        irodoriToggle.setOnClickListener(v -> {
            boolean next = !IrodoriTts.enabled(this);
            IrodoriTts.setEnabled(this, next);
            refreshIrodoriToggle.run();
            if (next) IrodoriTts.maybeWarmUp(this);
        });
        panel.addView(irodoriToggle);
        TextView irodoriStatus = tv(
                IrodoriTts.statusText(this), 13, GRAY, false);
        irodoriStatus.setPadding(0, dp(4), 0, 0);
        panel.addView(irodoriStatus);
        if (IrodoriTts.modelState(this)
                != IrodoriTts.ModelState.READY) {
            TextView irodoriFetch = tv(
                    "Irodoriモデルを取得（Wi-Fiのみ）",
                    14, BLUE, false);
            irodoriFetch.setPadding(0, dp(6), 0, 0);
            irodoriFetch.setOnClickListener(v -> {
                String reason =
                        IrodoriTts.startDownload(this);
                Toast.makeText(this,
                        reason != null ? reason
                                : "Irodoriモデルの取得を開始したよ",
                        Toast.LENGTH_SHORT).show();
                if (screen == Screen.SETTINGS) {
                    showSettings();
                }
            });
            panel.addView(irodoriFetch);
        }
        if (IrodoriTts.modelState(this)
                == IrodoriTts.ModelState.DOWNLOADING) {
            // Refresh progress in place; rebuilding the
            // settings screen would lose scroll position.
            Runnable[] tick = new Runnable[1];
            tick[0] = () -> {
                if (!irodoriStatus.isAttachedToWindow()
                        || screen != Screen.SETTINGS) {
                    return;
                }
                irodoriStatus.setText(
                        IrodoriTts.statusText(this));
                if (IrodoriTts.modelState(this)
                        == IrodoriTts.ModelState.DOWNLOADING) {
                    irodoriStatus.postDelayed(tick[0], 2000);
                } else {
                    showSettings();
                }
            };
            irodoriStatus.postDelayed(tick[0], 2000);
        }
        String voiceError = FelisInbox.lastVoiceError(this);
        if (!voiceError.isEmpty()) {
            TextView errorLine = tv(
                    "直近の読み上げエラー: " + voiceError,
                    12, GRAY, false);
            errorLine.setPadding(0, dp(4), 0, 0);
            panel.addView(errorLine);
        }
        // Last abnormal exit (2026-12-25 report): the
        // crash handler persists a short summary so the
        // reason is visible here instead of silent.
        String lastCrash = CrashLog.lastCrash(this);
        TextView crashLine = tv(
                "直近の異常終了: " + (lastCrash.isEmpty()
                        ? "なし" : lastCrash),
                12, GRAY, false);
        crashLine.setPadding(0, dp(4), 0, 0);
        crashLine.setTextIsSelectable(true);
        panel.addView(crashLine);
        // Exits bypassing the Java handler (native crash,
        // ANR, low-memory kill) surface via
        // ApplicationExitInfo on the next launch.
        String lastExit = CrashLog.lastExit(this);
        TextView exitLine = tv(
                "直近の終了理由: " + (lastExit.isEmpty()
                        ? "なし" : lastExit)
                        + " (異常終了 "
                        + CrashLog.crashCount(this) + "回)",
                12, GRAY, false);
        exitLine.setPadding(0, dp(4), 0, 0);
        exitLine.setTextIsSelectable(true);
        panel.addView(exitLine);
        return panel;
    }

    private LinearLayout pairingPanel() {
        LinearLayout panel = col();
        panel.setPadding(0, dp(6), 0, 0);
        boolean paired = Pairing.isPaired(this);
        TextView state = tv(paired
                        ? "ペアリング済み"
                        : "未ペアリング。コードを入力してください。",
                13, GRAY, false);
        state.setPadding(0, 0, 0, dp(8));
        panel.addView(state);
        EditText codeInput = new EditText(this);
        codeInput.setHint("XXXX-XXXX");
        codeInput.setSingleLine(true);
        codeInput.setTextSize(16);
        codeInput.setContentDescription("ペアリングコード");
        panel.addView(codeInput);
        TextView button = tv(paired ? "再ペアリングする"
                : "ペアリングする", 14, BLUE, true);
        button.setGravity(Gravity.CENTER);
        button.setPadding(dp(16), dp(8), dp(16), dp(8));
        button.setBackground(outline(BLUE, 24));
        LinearLayout.LayoutParams buttonParams = wrap();
        buttonParams.topMargin = dp(8);
        button.setOnClickListener(v -> {
            String code = codeInput.getText().toString();
            button.setEnabled(false);
            button.setText("ペアリング中…");
            new Thread(() -> {
                String error = Pairing.register(this, code);
                runOnUiThread(() -> {
                    if (error == null) {
                        Toast.makeText(this,
                                "ペアリング完了",
                                Toast.LENGTH_SHORT).show();
                        // Bug check 2026-12-25: pairing used
                        // to wait for an app restart before
                        // reception/update checks ran.
                        MailIdleService.start(this);
                        AppUpdater.checkOnLaunch(this);
                        requestMailNotificationPermission();
                        if (screen == Screen.SETTINGS) {
                            showSettings();
                        }
                    } else {
                        button.setEnabled(true);
                        button.setText(paired ? "再ペアリングする"
                                : "ペアリングする");
                        Toast.makeText(this, error,
                                Toast.LENGTH_LONG).show();
                    }
                });
            }, "pairing-register").start();
        });
        panel.addView(button, buttonParams);
        return panel;
    }

    /**
     * settings-backup-v1: passphrase-encrypted settings
     * backup on the tablet (pairing / mail / Kakuyomu
     * login + plain settings), restored over the home
     * LAN only -- a fresh install comes back paired and
     * logged in, internet line down included. The
     * passphrase never leaves the phone; forgetting it
     * makes the backup unrestorable by design.
     */
    private LinearLayout settingsBackupPanel() {
        LinearLayout panel = col();
        panel.setPadding(0, dp(6), 0, 0);
        TextView note = tv(
                "ペアリング・メール・カクヨムのログインと"
                        + "設定を、パスフレーズで暗号化して"
                        + "タブレットに保存するよ。復元は"
                        + "家の中だけ。パスフレーズを忘れると"
                        + "復元できないから覚えておいてね。",
                13, GRAY, false);
        note.setPadding(0, 0, 0, dp(8));
        panel.addView(note);
        TextView state = tv("最終バックアップ: 確認中…",
                13, GRAY, false);
        state.setPadding(0, 0, 0, dp(8));
        panel.addView(state);
        new Thread(() -> {
            long at = SettingsBackup.lastBackupAt(this);
            String text = at > 0
                    ? "最終バックアップ: "
                            + new java.text.SimpleDateFormat(
                                    "M/d H:mm",
                                    java.util.Locale.JAPAN)
                                    .format(new java.util.Date(at))
                    : "最終バックアップ: なし"
                            + "（家の中で確認できるよ）";
            runOnUiThread(() -> {
                if (screen == Screen.SETTINGS) {
                    state.setText(text);
                }
            });
        }, "settings-backup-status").start();
        LinearLayout buttons = row();
        TextView backup = tv("バックアップ", 14, BLUE, true);
        backup.setGravity(Gravity.CENTER);
        backup.setPadding(dp(16), dp(8), dp(16), dp(8));
        backup.setBackground(outline(BLUE, 24));
        backup.setContentDescription("設定をバックアップ");
        backup.setOnClickListener(v ->
                confirmSettingsBackup(true));
        buttons.addView(backup, wrap());
        TextView restore = tv("復元", 14, BLUE, true);
        restore.setGravity(Gravity.CENTER);
        restore.setPadding(dp(16), dp(8), dp(16), dp(8));
        restore.setBackground(outline(BLUE, 24));
        restore.setContentDescription("設定を復元");
        restore.setOnClickListener(v ->
                confirmSettingsBackup(false));
        LinearLayout.LayoutParams restoreParams = wrap();
        restoreParams.leftMargin = dp(12);
        buttons.addView(restore, restoreParams);
        panel.addView(buttons);
        return panel;
    }

    private void confirmSettingsBackup(boolean isBackup) {
        LinearLayout form = col();
        form.setPadding(dp(20), dp(8), dp(20), 0);
        EditText passInput = new EditText(this);
        passInput.setHint("パスフレーズ（10文字以上）");
        passInput.setSingleLine(true);
        passInput.setTextSize(16);
        passInput.setInputType(
                android.text.InputType.TYPE_CLASS_TEXT
                        | android.text.InputType
                                .TYPE_TEXT_VARIATION_PASSWORD);
        passInput.setContentDescription("パスフレーズ");
        form.addView(passInput);
        EditText confirmInput = null;
        if (isBackup) {
            confirmInput = new EditText(this);
            confirmInput.setHint("もう一度入力");
            confirmInput.setSingleLine(true);
            confirmInput.setTextSize(16);
            confirmInput.setInputType(
                    android.text.InputType.TYPE_CLASS_TEXT
                            | android.text.InputType
                                    .TYPE_TEXT_VARIATION_PASSWORD);
            confirmInput.setContentDescription(
                    "パスフレーズ確認");
            form.addView(confirmInput);
        }
        EditText confirmField = confirmInput;
        new AlertDialog.Builder(this)
                .setTitle(isBackup
                        ? "タブレットへバックアップ"
                        : "タブレットから復元")
                .setMessage(isBackup
                        ? "今のペアリング・ログイン・設定で"
                                + "タブレットのバックアップを"
                                + "上書きするよ。"
                        : "今の設定をバックアップの内容で"
                                + "上書きするよ。")
                .setView(form)
                .setPositiveButton(
                        isBackup ? "バックアップ" : "復元",
                        (dialog, which) -> {
                            String passphrase = passInput
                                    .getText().toString();
                            if (!SettingsBackup
                                    .passphraseOk(passphrase)) {
                                Toast.makeText(this,
                                        "パスフレーズは"
                                                + "10文字以上にしてね",
                                        Toast.LENGTH_LONG).show();
                                return;
                            }
                            if (isBackup && !passphrase.equals(
                                    confirmField.getText()
                                            .toString())) {
                                Toast.makeText(this,
                                        "パスフレーズが"
                                                + "一致しないよ",
                                        Toast.LENGTH_LONG).show();
                                return;
                            }
                            runSettingsBackup(
                                    isBackup, passphrase);
                        })
                .setNegativeButton("やめる", null)
                .show();
    }

    private void runSettingsBackup(boolean isBackup,
            String passphrase) {
        Toast.makeText(this,
                isBackup ? "バックアップ中…" : "復元中…",
                Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            String message;
            boolean ok = false;
            try {
                if (isBackup) {
                    SettingsBackup.backup(this, passphrase);
                    message = "タブレットにバックアップしたよ";
                } else {
                    message = "復元したよ（"
                            + SettingsBackup.restore(
                                    this, passphrase)
                            + "）";
                }
                ok = true;
            } catch (Exception e) {
                String detail = e.getMessage();
                message = (isBackup
                        ? "バックアップできなかったよ"
                        : "復元できなかったよ")
                        + (detail == null || detail.isEmpty()
                                ? "" : "：" + detail);
            }
            String result = message;
            boolean succeeded = ok;
            runOnUiThread(() -> {
                Toast.makeText(this, result,
                        Toast.LENGTH_LONG).show();
                if (succeeded && !isBackup) {
                    // Restored pairing/mail take effect
                    // now, not after a restart.
                    fontScale = safeFontScale();
                    MailIdleService.start(this);
                    AppUpdater.checkOnLaunch(this);
                    requestMailNotificationPermission();
                }
                if (succeeded
                        && screen == Screen.SETTINGS) {
                    showSettings();
                }
            });
        }, "settings-backup").start();
    }

    /**
     * カクヨム login state + login / logout, moved here from
     * the カクヨム list header. Only the state is shown; the
     * session cookie itself never appears.
     */
    private LinearLayout kakuyomuAccountPanel() {
        if (kakuyomuViewer == null) {
            kakuyomuViewer =
                    new KakuyomuViewer(this, this::bottomNav);
        }
        LinearLayout panel = col();
        panel.setPadding(0, dp(6), 0, 0);
        boolean loggedIn = kakuyomuViewer.hasSession();
        TextView state = tv(loggedIn ? "ログイン中" : "未ログイン",
                13, GRAY, false);
        state.setPadding(0, 0, 0, dp(8));
        panel.addView(state);
        LinearLayout buttons = row();
        TextView login = tv(loggedIn ? "再ログイン" : "ログイン",
                14, BLUE, true);
        login.setGravity(Gravity.CENTER);
        login.setPadding(dp(16), dp(8), dp(16), dp(8));
        login.setBackground(outline(BLUE, 24));
        login.setOnClickListener(v -> {
            settingsReturnToKakuyomu = true;
            selectedSource = KakuyomuViewer.SOURCE;
            screen = Screen.KAKUYOMU;
            kakuyomuViewer.showLoginFromSettings();
        });
        buttons.addView(login, wrap());
        if (loggedIn) {
            TextView logout = tv("ログアウト", 14, GRAY, true);
            logout.setGravity(Gravity.CENTER);
            logout.setPadding(dp(16), dp(8), dp(16), dp(8));
            logout.setBackground(outline(GRAY, 24));
            LinearLayout.LayoutParams logoutParams = wrap();
            logoutParams.leftMargin = dp(12);
            logout.setOnClickListener(v -> {
                kakuyomuViewer.logout();
                showSettings();
            });
            buttons.addView(logout, logoutParams);
        }
        panel.addView(buttons);
        return panel;
    }

    private String formatUsage(JSONObject stats) {
        long store = stats.optLong("storeBytes")
                + stats.optLong("backupBytes");
        long images = stats.optLong("imageBytes");
        long cache = stats.optLong("cacheDirBytes");
        StringBuilder sb = new StringBuilder();
        sb.append("キャッシュ合計 ")
                .append(formatBytes(store + images + cache))
                .append("（記事 ").append(formatBytes(store))
                .append("・画像 ").append(formatBytes(images))
                .append(" ").append(stats.optInt("imageCount"))
                .append("件・その他 ").append(formatBytes(cache))
                .append("）");
        sb.append("\n記事 ").append(stats.optInt("articleTotal"))
                .append("件・コメント ")
                .append(stats.optInt("commentTotal")).append("件");
        JSONObject counts = stats.optJSONObject("articleCounts");
        if (counts != null && counts.length() > 0) {
            sb.append("\n");
            java.util.Iterator<String> keys = counts.keys();
            boolean first = true;
            while (keys.hasNext()) {
                String key = keys.next();
                if (!first) sb.append(" / ");
                first = false;
                sb.append(key).append(" ")
                        .append(counts.optInt(key));
            }
        }
        long[] traffic = NewsStore.trafficDisplay(this);
        if (traffic != null) {
            SimpleDateFormat day = new SimpleDateFormat(
                    "M/d", Locale.JAPAN);
            day.setTimeZone(java.util.TimeZone
                    .getTimeZone("Asia/Tokyo"));
            sb.append("\n通信量（")
                    .append(day.format(
                            new java.util.Date(traffic[2])))
                    .append("リセット後）受信 ")
                    .append(formatBytes(traffic[0]))
                    .append(" / 送信 ")
                    .append(formatBytes(traffic[1]));
        }
        return sb.toString();
    }

    static String formatBytes(long bytes) {
        if (bytes < 1024) return bytes + " B";
        double kb = bytes / 1024.0;
        if (kb < 1024) return String.format(Locale.JAPAN, "%.1f KB", kb);
        double mb = kb / 1024.0;
        if (mb < 1024) return String.format(Locale.JAPAN, "%.1f MB", mb);
        return String.format(Locale.JAPAN, "%.2f GB", mb / 1024.0);
    }

    /** Scroll offset that puts a tab's center at the viewport center. */
    static int centeredTabScrollX(int tabLeft, int tabWidth,
                                  int viewportWidth) {
        return Math.max(0, tabLeft + tabWidth / 2 - viewportWidth / 2);
    }

    /**
     * Boxed category tabs for every source (Yahoo categories and
     * each external source's subcategories); selected is blue.
     */
    private HorizontalScrollView categoryTabs() {
        // 資産 categories (4 tabs) stay fixed and centered;
        // no carousel sliding for them.
        return tabRow(currentLabels(), currentLabel(),
                "category:" + selectedSource,
                "資産".equals(selectedSource),
                this::selectCategory);
    }

    /**
     * Boxed tab row with the carousel layout: half-viewport
     * padding on both ends lets even the first/last tab reach
     * the screen center, and the selected tab is always centered
     * there. Switching animates the row sideways so the names
     * shift past the fixed center. fixedCentered rows (資産)
     * stay put instead. carouselKey identifies the row so the
     * slide animation only runs within the same row.
     */
    private HorizontalScrollView tabRow(String[] labels,
            String selectedLabel, String carouselKey,
            boolean fixedCentered,
            java.util.function.Consumer<String> onSelect) {
        LinearLayout tabs = row();
        if (fixedCentered) tabs.setGravity(Gravity.CENTER);
        int sidePadding = fixedCentered ? dp(6) : Math.max(dp(6),
                getResources().getDisplayMetrics().widthPixels / 2);
        tabs.setPadding(sidePadding, dp(4), sidePadding, dp(6));
        TextView selectedTab = null;
        for (String label : labels) {
            boolean selected = label.equals(selectedLabel);
            TextView tab = tv(label, 14, selected ? BLUE : INK, selected);
            if (selected) selectedTab = tab;
            tab.setGravity(Gravity.CENTER);
            tab.setSingleLine(true);
            tab.setPadding(dp(14), dp(9), dp(14), dp(9));
            tab.setMinHeight(dp(48));
            tab.setBackground(selected
                    ? rounded(BG2, 6) : outline(BORDER, 6));
            LinearLayout.LayoutParams params = wrap();
            params.rightMargin = dp(4);
            if (!selected) {
                tab.setOnClickListener(v -> onSelect.accept(label));
                pressable(tab);
            } else if (pendingTransition
                    == TRANSITION_TAB) {
                popIn(tab);
            }
            tabs.addView(tab, params);
        }
        HorizontalScrollView scroll = new HorizontalScrollView(this);
        scroll.setHorizontalScrollBarEnabled(false);
        scroll.setFillViewport(fixedCentered);
        scroll.addView(tabs, new HorizontalScrollView.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        if (selectedTab != null && !fixedCentered) {
            TextView tab = selectedTab;
            String source = carouselKey;
            // Animate only within the same tab row; a row switch
            // replaces the labels, so jump centered.
            Integer previous = tabCarouselScrollByKey.get(source);
            int animateFrom = previous == null ? -1 : previous;
            int[] positionedViewport = {0};
            tabs.addOnLayoutChangeListener(
                    (v, left, top, right, bottom,
                     oldLeft, oldTop, oldRight, oldBottom) -> {
                        int viewport = scroll.getWidth();
                        if (viewport <= 0
                                || viewport == positionedViewport[0]) {
                            return;
                        }
                        if (tabs.getPaddingLeft() != viewport / 2) {
                            // Actual viewport differs from the display
                            // width guess (split screen, rotation):
                            // fix the end padding, relayout, and this
                            // listener runs again to center.
                            tabs.setPadding(viewport / 2, dp(4),
                                    viewport / 2, dp(6));
                            return;
                        }
                        boolean firstPosition =
                                positionedViewport[0] == 0;
                        positionedViewport[0] = viewport;
                        int target = centeredTabScrollX(
                                tab.getLeft(), tab.getWidth(), viewport);
                        tabCarouselScrollByKey.put(source, target);
                        if (firstPosition && animateFrom >= 0
                                && animateFrom != target) {
                            // Start where the previous selected tab
                            // was centered, then slide the row so
                            // the new one takes the same center.
                            scroll.scrollTo(animateFrom, 0);
                            android.animation.ValueAnimator animator =
                                    android.animation.ValueAnimator
                                            .ofInt(animateFrom, target);
                            animator.setDuration(250);
                            animator.addUpdateListener(a ->
                                    scroll.scrollTo(
                                            (Integer) a
                                                    .getAnimatedValue(),
                                            0));
                            animator.start();
                        } else {
                            scroll.scrollTo(target, 0);
                        }
                    });
        }
        return scroll;
    }

    /** Bottom tabs, left to right: 家計簿 / 天気 /
     * ニュース / メール / カクヨム / XXX. Every tab except XXX
     * uses a bundled monochrome (white) vector icon, tinted
     * white when selected and gray otherwise; XXX keeps its
     * plain "X" glyph. News services live inside ニュース. */
    private LinearLayout bottomNav() {
        LinearLayout nav = row();
        nav.setBackgroundColor(BG2);
        nav.setPadding(0, dp(6), 0, dp(8));
        int[] icons = {
            R.drawable.ic_tab_ledger,
            R.drawable.ic_tab_weather, R.drawable.ic_tab_news,
            R.drawable.ic_tab_mail,
            R.drawable.ic_tab_book, R.drawable.ic_tab_llm,
            R.drawable.ic_tab_home,
            0,
        };
        for (int i = 0; i < SOURCES.length; i++) {
            boolean selected = SOURCES[i].equals(
                    bottomTabOf(selectedSource));
            LinearLayout item = col();
            item.setGravity(Gravity.CENTER_HORIZONTAL);
            View icon;
            if (icons[i] != 0) {
                ImageView image = new ImageView(this);
                image.setImageResource(icons[i]);
                image.setColorFilter(selected ? INK : GRAY);
                image.setScaleType(ImageView.ScaleType.FIT_CENTER);
                image.setContentDescription(
                        bottomTabLabel(SOURCES[i]));
                icon = image;
            } else {
                TextView glyph = tv("X", 22,
                        selected ? INK : GRAY, true);
                glyph.setGravity(Gravity.CENTER);
                glyph.setSingleLine(true);
                glyph.setIncludeFontPadding(false);
                icon = glyph;
            }
            item.addView(icon, new LinearLayout.LayoutParams(
                    dp(26), dp(28)));
            TextView label = tv(bottomTabLabel(SOURCES[i]), 10,
                    selected ? INK : GRAY, selected);
            label.setGravity(Gravity.CENTER);
            label.setSingleLine(true);
            item.addView(label);
            // xxx-reset-v1: the XXX tab stays tappable
            // even when it reads as selected -- a state
            // desync (selectedSource=XXX on another
            // screen) otherwise made it untappable and
            // XXX could never be opened again.
            if (!selected
                    || XXX_SOURCE.equals(SOURCES[i])) {
                String source = SOURCES[i];
                item.setOnClickListener(v -> selectSource(source));
                pressable(item);
            } else if (pendingTransition
                    == TRANSITION_TAB) {
                popIn(icon);
            }
            nav.addView(item, weight(1f));
        }
        return nav;
    }

    /** Felis notification tap: open Muse, store if absent. */
    void openMuseApp() {
        Intent intent = getPackageManager()
                .getLaunchIntentForPackage(MUSE_APP_PACKAGE);
        if (intent != null) {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                startActivity(intent);
                return;
            } catch (Exception ignored) {
            }
        }
        String[] urls = {
                "market://details?id=" + MUSE_APP_PACKAGE,
                "https://play.google.com/store/apps/"
                        + "details?id=" + MUSE_APP_PACKAGE};
        for (String url : urls) {
            try {
                startActivity(new Intent(
                        Intent.ACTION_VIEW, Uri.parse(url)));
                return;
            } catch (Exception ignored) {
            }
        }
        Toast.makeText(this, "Museアプリを開けなかったよ",
                Toast.LENGTH_SHORT).show();
    }

    private void selectSource(String source) {
        settingsReturnToKakuyomu = false;
        settingsReturnToLlm = false;
        if (!NEWS_SOURCE.equals(source)
                && !isNewsService(source)) {
            destroyAiSearchWebView();
        }
        if (!XXX_SOURCE.equals(source)
                && screen != Screen.XXX) {
            pendingTransition = TRANSITION_TAB;
        }
        // Capture the outgoing list position before the
        // Kakuyomu/XXX branches leave the list screen (the
        // plain category switch re-saves in
        // beginCategorySwitch; pendingListPosition is left
        // for it to consume/overwrite, not cleared here, so
        // an unapplied restore position is saved, not lost).
        saveDisplayedScroll();
        pendingDetailKey = "";
        pendingDetailUrl = "";
        pendingDetailMailId = "";
        if (!KakuyomuViewer.SOURCE.equals(source)
                && kakuyomuViewer != null) {
            kakuyomuViewer.invalidateAsync();
        }
        if (!LlmViewer.SOURCE.equals(source)
                && llmViewer != null) {
            llmViewer.close();
        }
        if (!MyHomeViewer.SOURCE.equals(source)
                && myHomeViewer != null) {
            myHomeViewer.close();
        }
        if (MyHomeViewer.SOURCE.equals(source)) {
            if (screen == Screen.XXX) exitXxx();
            selectedSource = source;
            screen = Screen.MYHOME;
            if (myHomeViewer == null) {
                myHomeViewer = new MyHomeViewer(this, this::bottomNav);
            }
            myHomeViewer.show();
            return;
        }
        if (LlmViewer.SOURCE.equals(source)) {
            if (screen == Screen.XXX) exitXxx();
            selectedSource = source;
            screen = Screen.LLM;
            if (llmViewer == null) {
                llmViewer =
                        new LlmViewer(this, this::bottomNav);
            }
            llmViewer.show();
            return;
        }
        if (KakuyomuViewer.SOURCE.equals(source)) {
            if (screen == Screen.XXX) exitXxx();
            selectedSource = source;
            screen = Screen.KAKUYOMU;
            if (kakuyomuViewer == null) {
                kakuyomuViewer =
                        new KakuyomuViewer(this, this::bottomNav);
            }
            kakuyomuViewer.showList();
            return;
        }
        if (XXX_SOURCE.equals(source)) {
            enterXxx();
            return;
        }
        if (screen == Screen.XXX) exitXxx();
        // The ニュース bottom tab reopens the last service shown.
        if (NEWS_SOURCE.equals(source)) source = selectedNewsService;
        if (isNewsService(source)) selectedNewsService = source;
        selectedSource = source;
        if ("メール".equals(source)) requestMailNotificationPermission();
        if ("天気".equals(source)
                && checkSelfPermission(
                        "android.permission.ACCESS_COARSE_LOCATION")
                        != android.content.pm.PackageManager
                                .PERMISSION_GRANTED) {
            // Optional: forecast/radar use the device fix when
            // granted, a fixed default point otherwise.
            requestPermissions(new String[]{
                    "android.permission.ACCESS_COARSE_LOCATION"}, 4204);
        }
        // Opening the 家計簿 tab defaults to 支出.
        if ("資産".equals(source)) {
            selectedSub.put(source, "支出");
        }
        beginCategorySwitch();
        showList();
        loadCategoryAsync(true);
    }

    /** XXX entry: FLAG_SECURE on, black overlay, then auth gate. */
    private void enterXxx() {
        // xxx-reset-v1: never early-return on a desynced
        // screen==XXX (content replaced elsewhere): fall
        // through and re-attach + re-authenticate.
        if (screen != Screen.XXX) {
            sourceBeforeXxx = isKnownSource(selectedSource)
                    && !XXX_SOURCE.equals(selectedSource)
                    ? selectedSource : DEFAULT_SOURCE;
        }
        selectedSource = XXX_SOURCE;
        screen = Screen.XXX;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // No automatic speech while XXX is open, and
        // screen brightness pinned at max (2026-12-26
        // user request); both restored in exitXxx.
        FelisInbox.setXxxOpen(true);
        WindowManager.LayoutParams lp =
                getWindow().getAttributes();
        brightnessBeforeXxx = lp.screenBrightness;
        lp.screenBrightness = 1.0f;
        getWindow().setAttributes(lp);
        if (xxxPlayer == null) {
            xxxPlayer = new XxxPlayer(this, new XxxPlayer.Host() {
                @Override
                public void setXxxOrientation(int orientation) {
                    setRequestedOrientation(orientation);
                }

                @Override
                public void onXxxAuthCancelled() {
                    // Auth refused/failed or renderer died: leave
                    // XXX locked and return to the previous tab.
                    if (screen == Screen.XXX) {
                        selectSource(sourceBeforeXxx);
                    }
                }
            });
        }
        // No bottom tab bar inside XXX: other tabs stay hidden.
        // No close button either; exit is via the back button
        // (returns to the previous tab and locks XXX). The
        // status bar is hidden for an immersive view.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(Color.BLACK);
        root.addView(container, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        setStatusBarHidden(true);
        NewsStore.notePrivateTrafficStart(this);
        try {
            xxxPlayer.attach(container);
            xxxPlayer.authenticate();
        } catch (RuntimeException e) {
            // xxx-reset-v1: a broken WebView/provider must
            // not crash or strand the user on black;
            // return to the previous tab and point at
            // the settings reset.
            CrashLog.recordNonFatal(this, "xxx-enter", e);
            exitXxx();
            Toast.makeText(this,
                    "XXXを開けなかったよ。設定の"
                            + "「XXX設定をリセット」を"
                            + "試してね",
                    Toast.LENGTH_LONG).show();
            selectSource(sourceBeforeXxx);
        }
    }

    /** Hide/show the status bar (immersive inside XXX only). */
    private void setStatusBarHidden(boolean hidden) {
        WindowInsetsController controller =
                getWindow().getInsetsController();
        if (controller == null) return;
        if (hidden) {
            controller.setSystemBarsBehavior(
                    WindowInsetsController
                            .BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsets.Type.statusBars());
        } else {
            controller.show(WindowInsets.Type.statusBars());
        }
    }

    /** XXX exit: lock the player and drop the secure flag. */
    private void exitXxx() {
        NewsStore.notePrivateTrafficEnd(this);
        setStatusBarHidden(false);
        if (xxxPlayer != null) xxxPlayer.lock();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().clearFlags(
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FelisInbox.setXxxOpen(false);
        WindowManager.LayoutParams lp =
                getWindow().getAttributes();
        lp.screenBrightness = brightnessBeforeXxx;
        getWindow().setAttributes(lp);
        setRequestedOrientation(
                ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    }

    private void selectCategory(String label) {
        pendingTransition = TRANSITION_TAB;
        if ("メール".equals(selectedSource)) {
            selectMailFilter("未読".equals(label));
            return;
        }
        pendingDetailKey = "";
        pendingDetailUrl = "";
        pendingDetailMailId = "";
        // pendingListPosition is consumed/overwritten by
        // beginCategorySwitch (see selectSource).
        if (!YAHOO_SOURCE.equals(selectedSource)) {
            selectedSub.put(selectedSource, label);
        }
        beginCategorySwitch();
        showList();
        loadCategoryAsync(true);
    }

    /**
     * Switch the mail display filter （受信トレイ/未読） over the
     * already-loaded inbox rows: no store load, no refresh,
     * the search query keeps applying on top. Each filter
     * restores its own scroll position.
     */
    private void selectMailFilter(boolean unreadOnly) {
        if (unreadOnly == mailUnreadOnly) return;
        pendingDetailKey = "";
        pendingDetailUrl = "";
        pendingDetailMailId = "";
        int[] outgoing = captureListScroll();
        if (outgoing != null) {
            if (mailUnreadOnly) mailUnreadScroll = outgoing;
            else mailInboxScroll = outgoing;
        }
        mailUnreadOnly = unreadOnly;
        articles = filterMail(mailAll, mailQuery, mailUnreadOnly);
        int[] restore = unreadOnly
                ? mailUnreadScroll : mailInboxScroll;
        if (restore != null
                && restore[0] < articles.length()) {
            visibleCount = Math.max(CHUNK,
                    Math.max(restore[2], restore[0] + 1));
            pendingListPosition = Math.max(0, restore[0]);
            pendingListOffset = restore[1];
            listPosition = pendingListPosition;
        } else {
            visibleCount = CHUNK;
            pendingListPosition = -1;
            pendingListOffset = 0;
            listPosition = 0;
        }
        showList();
    }

    /** Current list scroll as {position, offset, chunk}. */
    private int[] captureListScroll() {
        if (screen != Screen.LIST || listView == null
                || articles.length() == 0) {
            return null;
        }
        if (pendingListPosition >= 0) {
            return new int[]{pendingListPosition,
                    pendingListOffset, visibleCount};
        }
        View first = listView.getChildAt(0);
        return new int[]{listView.getFirstVisiblePosition(),
                first == null ? 0 : first.getTop(),
                visibleCount};
    }

    /**
     * Records the outgoing category's scroll position and
     * rendered chunk size under its key. No-op off the list
     * screen (detail/settings/Kakuyomu/XXX keep the entry
     * saved when the list was left; listView is detached
     * there and would report a stale position).
     */
    private void saveDisplayedScroll() {
        if (displayedKey.isEmpty() || screen != Screen.LIST
                || listView == null) {
            return;
        }
        int position;
        int offset;
        if (pendingListPosition >= 0) {
            // Restore not applied yet (rows still loading or
            // shorter than the saved position): the pending
            // values are the position to keep, not the
            // not-yet-scrolled listView's.
            position = pendingListPosition;
            offset = pendingListOffset;
        } else if (articles.length() == 0) {
            // Nothing rendered (first load still in flight):
            // do not overwrite a saved position with the top.
            return;
        } else {
            position = listView.getFirstVisiblePosition();
            View first = listView.getChildAt(0);
            offset = first == null ? 0 : first.getTop();
        }
        // Mail scroll is per display filter; the former
        // 未読 category key serves as the unread scroll key
        // (it holds no store rows any more).
        String scrollKey = "メール".equals(displayedKey)
                && mailUnreadOnly
                ? NewsStore.LEGACY_MAIL_UNREAD_KEY
                : displayedKey;
        categoryScroll.put(scrollKey,
                new int[]{position, offset, visibleCount});
    }

    /**
     * Prepares the list for a source/category switch. A
     * visited category re-renders from the in-memory copy at
     * once (scroll position and chunk size restored), while
     * loadCategoryAsync re-reads the store and any stale
     * refresh runs behind the cached rows. An unvisited
     * category starts empty with categoryLoading set, which
     * keeps the empty state and status line from flashing
     * until the load lands; a saved scroll position is still
     * pended so the load restores it.
     */
    private void beginCategorySwitch() {
        saveDisplayedScroll();
        String key = currentKey();
        if ("メール".equals(selectedSource)
                && !GmailImap.isConfigured(this)) {
            // Account deleted (or never set up): cached mail
            // must not resurface. The delete/save cleanup
            // also forgets it; this covers a switch that
            // beats that posted cleanup.
            forgetMailCategoryCache();
        }
        displayedKey = key;
        // The previous category's error must not leak into
        // this one's status line; the load re-reads it.
        lastErrorAt = 0;
        lastError = "";
        int[] scroll = categoryScroll.get(
                "メール".equals(key) && mailUnreadOnly
                        ? NewsStore.LEGACY_MAIL_UNREAD_KEY
                        : key);
        JSONArray cached = categoryCache.get(key);
        if (cached != null) {
            if ("メール".equals(selectedSource)) {
                applyMailReadIds(cached);
                mailAll = cached;
                articles = filterMail(cached, mailQuery,
                        mailUnreadOnly);
            } else {
                articles = cached;
            }
            Long fetched = categoryFetchedAt.get(key);
            lastFetchAt = fetched == null ? 0 : fetched;
            categoryLoading = false;
        } else {
            articles = new JSONArray();
            if ("メール".equals(selectedSource)) {
                // Do not let the search box / pending-mail
                // lookup filter the previous category's rows
                // while this one loads.
                mailAll = new JSONArray();
            }
            lastFetchAt = 0;
            categoryLoading = true;
        }
        if (scroll != null
                && (cached == null
                        || scroll[0] < articles.length())) {
            // visibleCount must cover the restored position
            // or the adapter is shorter than the selection.
            visibleCount = Math.max(CHUNK,
                    Math.max(scroll[2], scroll[0] + 1));
            pendingListPosition = Math.max(0, scroll[0]);
            pendingListOffset = scroll[1];
            listPosition = pendingListPosition;
        } else {
            visibleCount = CHUNK;
            pendingListPosition = -1;
            pendingListOffset = 0;
            listPosition = 0;
        }
    }

    private String currentVersionName() {
        try {
            return getPackageManager()
                    .getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * Caches one category's raw rows (メール: unfiltered).
     * Called for every load/refresh completion, including
     * ones that land after the user switched away, so the
     * next switch back is instant. Guards keep a late or
     * failed completion from regressing the cache: an older
     * fetchedAt never replaces newer rows, and empty rows
     * are never cached (a failed fetch reads back as an
     * empty store, and a cached empty would flash the empty
     * state on switch-back before the load lands; a truly
     * empty category just takes the loading path).
     */
    private void rememberCategory(String key, JSONArray rows,
                                  long fetchedAt) {
        if (key == null || key.isEmpty() || rows == null
                || rows.length() == 0) {
            return;
        }
        JSONArray existing = categoryCache.get(key);
        Long existingFetched = categoryFetchedAt.get(key);
        if (existing != null && existingFetched != null
                && existingFetched > fetchedAt) {
            return;
        }
        categoryCache.put(key, rows);
        categoryFetchedAt.put(key, fetchedAt);
        if ("メール".equals(key)) {
            mailRowsInboxVersion =
                    GmailImap.inboxCacheVersion();
        }
        // Evict down to the cap, but never the mail rows:
        // rotating through the nine news services used to
        // push mail out of the 8-entry LRU, so opening the
        // mail tab paid the full store parse + decrypt +
        // inbox-cache merge again instead of rendering
        // from memory like every other visited tab.
        while (categoryCache.size() > CATEGORY_CACHE_MAX) {
            String evict = null;
            for (String candidate : categoryCache.keySet()) {
                if (!"メール".equals(candidate)) {
                    evict = candidate;
                    break;
                }
            }
            if (evict == null) break;
            categoryCache.remove(evict);
            categoryFetchedAt.remove(evict);
            categoryScroll.remove(evict);
            categoryStoreStamps.remove(evict);
        }
    }

    /**
     * Whether a load/refresh result must not overwrite the
     * rows already on screen: an empty result (failed fetch
     * reading back an empty store) or rows older than the
     * displayed ones (a load that started before a refresh
     * landed) keep the cached display; only the error /
     * status state updates.
     */
    static boolean keepDisplayedRows(int displayedCount,
            int resultCount, long displayedFetchedAt,
            long resultFetchedAt, long resultErrorAt) {
        if (displayedCount == 0) return false;
        if (resultFetchedAt < displayedFetchedAt) return true;
        // An empty result only clears the screen when it is
        // a successful, at-least-as-fresh fetch (genuinely
        // zero rows now); a failed or unreadable store
        // (error at/after the fetch, or no fetch stamp)
        // keeps the cached rows.
        return resultCount == 0
                && (resultFetchedAt == 0
                        || resultErrorAt >= resultFetchedAt);
    }

    /**
     * Drops cached mail rows (account deleted or changed).
     * UI thread only; the GmailImap cleanup callbacks post
     * here. If a mail category is on screen its rows go too,
     * so deleted mail never stays visible behind settings.
     */
    private void forgetMailCategoryCache() {
        String inboxKey = "メール";
        String unreadKey = NewsStore.LEGACY_MAIL_UNREAD_KEY;
        mailUnreadOnly = false;
        mailInboxScroll = null;
        mailUnreadScroll = null;
        categoryCache.remove(inboxKey);
        categoryCache.remove(unreadKey);
        categoryFetchedAt.remove(inboxKey);
        categoryFetchedAt.remove(unreadKey);
        categoryStoreStamps.remove(inboxKey);
        categoryStoreStamps.remove(unreadKey);
        categoryScroll.remove(inboxKey);
        categoryScroll.remove(unreadKey);
        if (inboxKey.equals(displayedKey)
                || unreadKey.equals(displayedKey)) {
            articles = new JSONArray();
            mailAll = new JSONArray();
            lastFetchAt = 0;
            if (screen == Screen.LIST) refreshList();
        }
    }

    /**
     * Loads the cached category off the UI thread. Parsing the store
     * (hundreds of articles with comments) on the UI thread froze taps,
     * and it used to also block behind a running refresh's lock.
     */
    private void loadCategoryAsync(boolean refreshIfStale) {
        final String category = currentKey();
        // Always the visible category (startup, switch, or
        // the visible-category reload after a refresh landed
        // elsewhere): articles/mailAll belong to it now.
        displayedKey = category;
        final int generation = ++loadGeneration;
        // Switch-back with rows already in memory and an
        // unchanged store file: the displayed rows ARE the
        // store contents, so skip the full-store re-parse
        // (5-20MB JSON + sensitive-row decrypts) and the
        // re-render it used to trigger a few hundred ms
        // after every switch. Stale-refresh checks still
        // run from the cached fetch stamp.
        JSONArray cachedRows = categoryCache.get(category);
        Long cachedStamp = categoryStoreStamps.get(category);
        if (cachedRows != null && cachedStamp != null
                && cachedStamp != 0
                && cachedStamp == NewsStore.storeStamp(this, category)
                && pendingDetailKey.isEmpty()
                && !openMailRefresh
                && (!"メール".equals(category)
                        || mailRowsInboxVersion
                                == GmailImap.inboxCacheVersion())) {
            categoryLoading = false;
            Long fetchedAt = categoryFetchedAt.get(category);
            maybeAutoRefresh(refreshIfStale,
                    cachedRows.length(),
                    fetchedAt == null ? 0 : fetchedAt);
            return;
        }
        // Watchdog: a load queued behind a long lock (mail
        // INBOX_LOCK, prune) must not leave a blank list with
        // the previous status forever. The load thread may
        // still land later and repaint with real data.
        autoHandler.postDelayed(() -> {
            if (generation == loadGeneration
                    && category.equals(currentKey())
                    && categoryLoading) {
                categoryLoading = false;
                if (screen == Screen.LIST) refreshList(false);
            }
        }, 15_000);
        new Thread(() -> {
            // Prune once per app version: a plain boolean would
            // skip cleaning categories removed by later updates.
            String pruneKey = "prunedRemovedCategories:"
                    + currentVersionName();
            if (!prefs().getBoolean(pruneKey, false)) {
                try {
                    NewsStore.pruneRemovedCategories(this);
                    prefs().edit().putBoolean(pruneKey, true)
                            .apply();
                } catch (Throwable ignored) {
                }
            }
            JSONArray loaded = new JSONArray();
            long fetched = 0;
            long errorAt = 0;
            String error = "";
            // Stamp before parsing: if a refresh writes the
            // store mid-parse, the stamp stays behind and
            // the next switch re-parses instead of trusting
            // rows that may predate that write.
            final long stampAtParse =
                    NewsStore.storeStamp(this, category);
            try {
                JSONObject meta = NewsStore.loadCategory(this, category);
                loaded = meta.optJSONArray("articles");
                if (loaded == null) loaded = new JSONArray();
                fetched = meta.optLong("fetchedAt", 0);
                errorAt = meta.optLong("errorAt", 0);
                error = meta.optString("error");
            } catch (Throwable ignored) {
                // Corrupt/oversized cache: NewsStore quarantines it;
                // fall through with an empty list + refresh below so
                // the screen never stays blank.
            }
            final JSONArray result = loaded;
            final long resultFetched = fetched;
            final long resultErrorAt = errorAt;
            final String resultError = error;
            runOnUiThread(() -> {
                boolean current = generation == loadGeneration
                        && category.equals(currentKey());
                // No-change landing: keep the displayed
                // objects (and their big-row views) instead
                // of swapping in identical new ones.
                boolean unchanged = current
                        && unchangedRows(category, result);
                if (unchanged) {
                    categoryFetchedAt.put(category,
                            Math.max(resultFetched,
                                    categoryFetchedAt.getOrDefault(
                                            category, 0L)));
                } else {
                    // Cache even when the user already switched
                    // away (generation/category mismatch): the
                    // rows are still that category's latest, and
                    // caching them makes the switch back instant.
                    // Mail rows are the raw unfiltered array.
                    rememberCategory(category, result,
                            resultFetched);
                }
                if (result.length() > 0) {
                    categoryStoreStamps.put(category,
                            stampAtParse);
                }
                if (!current) return;
                categoryLoading = false;
                if (!unchanged
                        && !keepDisplayedRows(articles.length(),
                        result.length(), lastFetchAt,
                        resultFetched, resultErrorAt)) {
                    setArticles(result);
                }
                // Never move the displayed freshness backwards
                // (empty/older result kept the cached rows).
                lastFetchAt = Math.max(lastFetchAt, resultFetched);
                lastErrorAt = resultErrorAt;
                lastError = resultError;
                if (screen == Screen.LIST) {
                    refreshList(!unchanged);
                }
                if (screen == Screen.LIST
                        && !pendingDetailKey.isEmpty()
                        && pendingDetailKey.equals(category)) {
                    String url = pendingDetailUrl;
                    String mailId = pendingDetailMailId;
                    int scrollY = pendingDetailScrollY;
                    pendingDetailKey = "";
                    pendingDetailUrl = "";
                    pendingDetailMailId = "";
                    JSONObject found = null;
                    JSONArray pool = mailId.isEmpty()
                            ? articles : mailAll;
                    for (int i = 0; i < pool.length(); i++) {
                        JSONObject candidate =
                                pool.optJSONObject(i);
                        if (candidate == null) continue;
                        if (!mailId.isEmpty()
                                ? mailId.equals(candidate
                                        .optString("mailId"))
                                : url.equals(candidate
                                        .optString("url"))) {
                            found = candidate;
                            break;
                        }
                    }
                    if (found != null) {
                        showDetail(found, scrollY);
                        return;
                    }
                    // Gone from cache: stay on the list.
                }
                if ("メール".equals(selectedSource)
                        && openMailRefresh) {
                    // Arrived from a notification: body is
                    // already cached (open it now), and sync
                    // flags/list in the background so no manual
                    // refresh is ever needed after a tap.
                    openMailRefresh = false;
                    lastMailAutoSyncAt =
                            System.currentTimeMillis();
                    openPendingMail();
                    refresh(true);
                } else {
                    maybeAutoRefresh(refreshIfStale,
                            result.length(), resultFetched);
                }
            });
        }, "news-load").start();
    }

    /** Stale checks shared by the store-load completion and
     *  the unchanged-store fast path above. */
    private void maybeAutoRefresh(boolean refreshIfStale,
            int rowCount, long fetchedAt) {
        if ("メール".equals(selectedSource)
                && refreshIfStale
                && System.currentTimeMillis()
                        - lastMailAutoSyncAt > 120_000) {
            // Opening the mail tab syncs by itself
            // (throttled): the incremental refresh is
            // one small FETCH when nothing is new, so
            // the list is current without the user
            // ever pressing update.
            lastMailAutoSyncAt = System.currentTimeMillis();
            refresh(true);
        } else if (refreshIfStale
                && maybeAssetSlotRefresh(
                        System.currentTimeMillis())) {
            // Aggregation-slot revalidation already started.
        } else if (refreshIfStale && isUnmetered(this)
                && (rowCount == 0
                || System.currentTimeMillis() - fetchedAt
                        > AUTO_REFRESH_AGE_MS)) {
            lastAutoRefreshAttemptAt =
                    System.currentTimeMillis();
            refresh(true);
        }
    }

    private void setStatusText(String text) {
        if (text.equals(lastStatusText) && statusView != null
                && text.equals(statusView.getText().toString())) {
            return;
        }
        lastStatusText = text;
        if (statusView != null) statusView.setText(text);
    }

    // UI-thread-only formatters: constructing SimpleDateFormat
    // / NumberFormat per bind was pure allocation churn.
    private static final SimpleDateFormat STATUS_TIME_FORMAT =
            new SimpleDateFormat("M/d HH:mm", Locale.JAPAN);
    private static final SimpleDateFormat DATE_TEXT_FORMAT =
            new SimpleDateFormat("M/d(E) H:mm", Locale.JAPAN);
    private static final NumberFormat COUNT_FORMAT =
            NumberFormat.getInstance(Locale.JAPAN);

    private void updateStatus() {
        if (statusView == null) return;
        // Mid-switch the rows are not in yet: keep the previous
        // status text instead of flashing "更新 未取得".
        if (categoryLoading && articles.length() == 0) {
            statusView.setText(lastStatusText);
            return;
        }
        statusView.setTextColor(FAINT);
        long fetched = lastFetchAt;
        String when = fetched == 0 ? "未取得"
                : STATUS_TIME_FORMAT.format(new Date(fetched));
        String tail = refreshCoversCurrentCategory() ? " ・ 更新中…"
                : lastErrorAt >= fetched && lastErrorAt > 0
                        ? " ・ 更新失敗 "
                                + STATUS_TIME_FORMAT
                                        .format(new Date(lastErrorAt))
                                + (lastError.isEmpty()
                                        ? "" : "（" + lastError + "）")
                        : "";
        if ("メール".equals(selectedSource)
                || "天気".equals(selectedSource)) {
            setStatusText("更新 " + when + tail);
            return;
        }
        if ("資産".equals(selectedSource)) {
            // Show the aggregation time, not when the app
            // fetched it: a stale snapshot must not look fresh
            // after pull-to-refresh. 支出 uses the card
            // aggregation time.
            long aggregatedAt = 0;
            boolean spentLabel = "支出".equals(currentLabel());
            for (int i = 0; i < articles.length(); i++) {
                JSONObject item = articles.optJSONObject(i);
                if (item == null) continue;
                if (spentLabel
                        && item.optLong("cardUpdatedAt", 0) > 0) {
                    aggregatedAt = item.optLong("cardUpdatedAt");
                    break;
                }
                if (item.optLong("assetUpdatedAt", 0) > 0) {
                    aggregatedAt = item.optLong("assetUpdatedAt");
                    if (!spentLabel) break;
                }
            }
            if (aggregatedAt > 0) {
                long now = System.currentTimeMillis();
                String text = NewsStore.freshnessText(
                        aggregatedAt, now)
                        + (refreshCoversCurrentCategory() ? " ・ 更新中…"
                                : lastErrorAt >= fetched
                                        && lastErrorAt > 0
                                        ? tail : "");
                setStatusText(text);
                if (now - aggregatedAt
                        > NewsStore.AGGREGATION_WARN_MS) {
                    statusView.setTextColor(ORANGE);
                }
                return;
            }
            setStatusText("更新 " + when + tail);
            return;
        }
        setStatusText("更新 " + when + tail);
    }

    /**
     * Row kind for a list position, in the same precedence the
     * adapter's getView always used. getItemViewType and
     * getView share this so a convertView can only ever be a
     * row of the kind being bound.
     */
    private int listRowType(int i, JSONObject article) {
        if (article != null) {
            if (article.optBoolean("assetDashboard")) {
                return ROW_ASSET_DASHBOARD;
            }
            if (article.optJSONArray("assetPayments") != null) {
                return ROW_PAYMENT_LIST;
            }
            if (article.optBoolean("weatherPanel")) {
                return ROW_WEATHER_PANEL;
            }
            if (article.optBoolean("weatherRadar")) {
                return ROW_WEATHER_RADAR;
            }
            if (article.optInt("marketOrder", 0) > 0) {
                return ROW_MARKET;
            }
            if (!article.optString("mailId").isEmpty()) {
                return ROW_MAIL;
            }
        }
        return i == 0 ? ROW_HERO : ROW_ARTICLE;
    }

    /**
     * Giant single rows (asset dashboard / payment list /
     * weather panel / radar) are far too stateful to rebind
     * field by field, so they are cached whole: the convert
     * view comes back untouched while it still shows the very
     * same article object (identity, tagged on the root), and
     * is rebuilt from scratch for any other object. A rebuilt
     * row therefore always reflects fresh data, while scroll /
     * notify passes over unchanged data skip the rebuild (and
     * keep in-row state such as the 今月/先月 toggle).
     */
    private View bigRow(View convert, JSONObject article,
                        java.util.function.Supplier<View> builder) {
        if (convert != null && convert.getTag() == article) {
            return convert;
        }
        View row = builder.get();
        row.setTag(article);
        return row;
    }

    private void refreshList() {
        refreshList(true);
    }

    /**
     * @param rebind false when the displayed rows are
     *     unchanged (a no-change load / auto-sync landed):
     *     status and chips update, but the adapter is not
     *     notified, so visible rows are not rebound and
     *     the list does not flicker or re-measure.
     */
    private void refreshList(boolean rebind) {
        updateStatus();
        if ("メール".equals(selectedSource)
                && mailUnreadChip != null) {
            String text = unreadChipText(
                    unreadMailCount(mailAll));
            if (!text.equals(
                    mailUnreadChip.getText().toString())) {
                mailUnreadChip.setText(text);
            }
        }
        if (listView == null) return;
        if (emptyView != null) {
            emptyView.setVisibility(showEmptyState(
                    articles.length(), categoryLoading)
                    ? View.VISIBLE : View.GONE);
        }
        if (listAdapter == null) {
            listAdapter = new BaseAdapter() {
                @Override public int getCount() {
                    return Math.min(visibleCount, articles.length());
                }
                @Override public Object getItem(int i) {
                    return articles.optJSONObject(i);
                }
                @Override public long getItemId(int i) { return i; }
                @Override public int getViewTypeCount() {
                    return ROW_TYPE_COUNT;
                }
                @Override public int getItemViewType(int i) {
                    return listRowType(i,
                            articles.optJSONObject(i));
                }
                @Override public View getView(int i, View convert,
                                              ViewGroup parent) {
                    JSONObject article = articles.optJSONObject(i);
                    // tab-anim-v1: visible rows get the
                    // Kakuyomu-style entrance on tab switch
                    // (posted from runPendingTransition);
                    // binding itself never animates, so
                    // scroll recycling stays still.
                    View row = rowView(i, convert, article);
                    if (row.getAlpha() < 1f
                            || row.getTranslationY() != 0f) {
                        // Retained scrap row: never leave it
                        // translucent/offset from a cancelled
                        // animation.
                        row.animate().cancel();
                        row.setAlpha(1f);
                        row.setTranslationY(0f);
                    }
                    return row;
                }

                private View rowView(int i, View convert,
                                     JSONObject article) {
                    switch (listRowType(i, article)) {
                        case ROW_ASSET_DASHBOARD:
                            return bigRow(convert, article,
                                    () -> assetDashboardRow(article));
                        case ROW_PAYMENT_LIST:
                            return bigRow(convert, article,
                                    () -> paymentListRow(article));
                        case ROW_WEATHER_PANEL:
                            return bigRow(convert, article,
                                    () -> weatherPanelRow(article));
                        case ROW_WEATHER_RADAR:
                            return bigRow(convert, article,
                                    () -> weatherRadarRow(article));
                        case ROW_MARKET:
                            return bigRow(convert, article,
                                    () -> marketRow(article));
                        case ROW_MAIL:
                            return mailRow(article, convert);
                        case ROW_HERO:
                            return bigRow(convert, article,
                                    () -> heroRow(article));
                        default:
                            return articleRow(article, convert);
                    }
                }
            };
        }
        if (pendingListPosition >= 0
                && visibleCount <= pendingListPosition) {
            // The adapter must reach the restored position.
            visibleCount = pendingListPosition + CHUNK;
        }
        if (listView.getAdapter() != listAdapter) {
            listView.setAdapter(listAdapter);
            if (listPosition > 0) listView.setSelection(listPosition);
            listSelectionRestore = false;
        } else if (rebind) {
            listAdapter.notifyDataSetChanged();
        }
        if (pendingListPosition >= 0
                && articles.length() > pendingListPosition) {
            int position = pendingListPosition;
            int offset = pendingListOffset;
            pendingListPosition = -1;
            listSelectionRestore = false;
            listPosition = position;
            listView.setSelectionFromTop(position, offset);
        } else if (pendingListPosition >= 0
                && articles.length() > 0) {
            // Rows shrank below the saved position: drop the
            // restore instead of pending it forever (which
            // would also freeze listPosition tracking).
            pendingListPosition = -1;
            pendingListOffset = 0;
        }
        if (listSelectionRestore && pendingListPosition < 0
                && articles.length() > 0) {
            // Retained ListView re-attached by showList():
            // its scroll offset still belongs to the
            // previous screen unless a pending restore
            // (handled above) already placed it.
            listSelectionRestore = false;
            listView.setSelection(Math.min(listPosition,
                    articles.length() - 1));
        }
    }


    /**
     * NewsStore already orders by topicality (comment volume +
     * velocity + freshness) for recent articles, so position 0 is
     * the hero and the rest follow in score order, then the cached
     * tail newest-first.
     */
    private void setArticles(JSONArray loaded) {
        JSONArray all = loaded == null ? new JSONArray() : loaded;
        if ("メール".equals(selectedSource)) {
            applyMailReadIds(all);
            mailAll = all;
            articles = filterMail(all, mailQuery,
                    mailUnreadOnly);
        } else {
            articles = all;
        }
    }

    /**
     * Content signature of mail rows (ids, unread flags,
     * dates, subject/snippet/body sizes): a load or
     * auto-sync that lands with the same signature as the
     * displayed rows changed nothing the list shows, so
     * the caller keeps the displayed objects and skips
     * the full rebind.
     */
    /**
     * True when {@code result} shows exactly what is
     * already displayed for {@code category} (mail
     * compares against the unfiltered inbox rows).
     */
    private boolean unchangedRows(String category,
            JSONArray result) {
        if (result == null || result.length() == 0) {
            return false;
        }
        JSONArray displayed = "メール".equals(
                NewsStore.sourceOfKey(category))
                ? mailAll : articles;
        if (displayed.length() != result.length()) {
            return false;
        }
        if ("メール".equals(NewsStore.sourceOfKey(category))) {
            applyMailReadIds(result);
        }
        return rowsSignature(category, result)
                == rowsSignature(category, displayed);
    }

    static long mailRowsSignature(JSONArray rows) {
        return rowsSignature("メール", rows);
    }

    /**
     * Content signature for every category, generalising
     * the mail-only check: a load/refresh landing with the
     * same signature as the displayed rows changed nothing
     * visible, so callers keep the displayed objects (and
     * their big-row views / scroll state) and skip the
     * full rebind. Volatile stamps (fetchedAt/probedAt)
     * are excluded -- they change on every refresh even
     * when the content does not. Snapshot categories
     * (資産/天気/株価: few rows, deep nesting) hash
     * recursively; feed categories hash the display
     * fields plus body/comment sizes, never body text.
     */
    static long rowsSignature(String category, JSONArray rows) {
        if (rows == null) return 0;
        String source = NewsStore.sourceOfKey(category);
        boolean snapshot = "資産".equals(source)
                || "天気".equals(source);
        long hash = rows.length() * 31L
                + (category == null ? 0 : category.hashCode());
        for (int i = 0; i < rows.length(); i++) {
            JSONObject row = rows.optJSONObject(i);
            if (row == null) {
                hash = hash * 31 + 7;
                continue;
            }
            hash = snapshot
                    ? hashJsonValue(hash, row)
                    : hashFeedRow(hash, row);
        }
        return hash;
    }

    private static long hashFeedRow(long hash, JSONObject row) {
        hash = hash * 31 + row.optString("url").hashCode();
        hash = hash * 31 + row.optString("mailId").hashCode();
        hash = hash * 31 + row.optString("title").hashCode();
        hash = hash * 31 + row.optString("source").hashCode();
        hash = hash * 31 + row.optString("description").length();
        hash = hash * 31 + row.optString("body").length();
        hash = hash * 31 + row.optString("image").hashCode();
        hash = hash * 31 + row.optLong("pubEpoch", 0);
        hash = hash * 31 + row.optInt("commentCount", 0);
        hash = hash * 31 + row.optInt("overallRank", 0);
        hash = hash * 31 + Double.doubleToLongBits(
                row.optDouble("commentRate", 0));
        hash = hash * 31 + (row.optBoolean("unread", false)
                ? 1 : 0);
        hash = hash * 31 + (row.optBoolean("stub", false)
                ? 1 : 0);
        JSONArray comments = row.optJSONArray("comments");
        hash = hash * 31 + (comments == null
                ? 0 : comments.length());
        if (comments != null && comments.length() > 0) {
            JSONObject last = comments.optJSONObject(
                    comments.length() - 1);
            if (last != null) {
                hash = hash * 31 + last.optString("name")
                        .hashCode();
                hash = hash * 31 + last.optString("text")
                        .length();
                hash = hash * 31 + last.optInt(
                        "empathyCount", 0);
            }
        }
        JSONArray posts = row.optJSONArray("posts");
        hash = hash * 31 + (posts == null ? 0 : posts.length());
        if (posts != null && posts.length() > 0) {
            JSONObject last = posts.optJSONObject(
                    posts.length() - 1);
            if (last != null) {
                hash = hash * 31 + last.optString("text")
                        .length();
            }
        }
        return hash;
    }

    /** Recursive hash for snapshot rows; volatile refresh
     *  stamps excluded, everything displayed included. */
    private static long hashJsonValue(long hash, Object value) {
        if (value == null || value == JSONObject.NULL) {
            return hash * 31 + 3;
        }
        if (value instanceof JSONObject) {
            JSONObject object = (JSONObject) value;
            java.util.List<String> keys =
                    new java.util.ArrayList<>();
            java.util.Iterator<String> it = object.keys();
            while (it.hasNext()) keys.add(it.next());
            java.util.Collections.sort(keys);
            hash = hash * 31 + keys.size();
            for (String key : keys) {
                if ("fetchedAt".equals(key)
                        || "probedAt".equals(key)) {
                    continue;
                }
                hash = hash * 31 + key.hashCode();
                hash = hashJsonValue(hash, object.opt(key));
            }
            return hash;
        }
        if (value instanceof JSONArray) {
            JSONArray array = (JSONArray) value;
            hash = hash * 31 + array.length();
            for (int i = 0; i < array.length(); i++) {
                hash = hashJsonValue(hash, array.opt(i));
            }
            return hash;
        }
        if (value instanceof Number) {
            return hash * 31 + Double.doubleToLongBits(
                    ((Number) value).doubleValue());
        }
        if (value instanceof Boolean) {
            return hash * 31 + ((Boolean) value ? 1 : 0);
        }
        String text = String.valueOf(value);
        // Long generated bodies: length + head/tail is
        // enough to spot a change without scanning all.
        hash = hash * 31 + text.length();
        if (text.length() > 128) {
            hash = hash * 31 + text.substring(0, 64).hashCode();
            hash = hash * 31 + text.substring(
                    text.length() - 64).hashCode();
            return hash;
        }
        return hash * 31 + text.hashCode();
    }

    /** Open the notification's mail body directly, if loaded. */
    private void openPendingMail() {
        if (screen != Screen.LIST) return;
        if (pendingMailUid <= 0) return;
        String id = String.valueOf(pendingMailUid);
        for (int i = 0; i < mailAll.length(); i++) {
            JSONObject mail = mailAll.optJSONObject(i);
            if (mail != null && id.equals(mail.optString("mailId"))) {
                pendingMailUid = 0;
                showDetail(mail, 0);
                return;
            }
        }
        // Not loaded yet: the background refresh kicked off
        // by the caller will surface it; keep the UID for
        // that pass. (mailAll is unfiltered, so the 未読
        // filter never hides a notified mail from this.)
    }

    /** Locally-read mail ids (IMAP stays BODY.PEEK read-only, so
     *  the server \Seen flag never changes; display state is
     *  tracked on-device and persisted). */
    /** Read ids in insertion order (oldest first), so
     *  eviction drops the oldest instead of an arbitrary
     *  HashSet entry that may be recently read. Stored as
     *  a newline-joined string; migrates the legacy set. */
    // Parsed read-id set, cached against the raw prefs
    // string: splitting up to 500 ids ran on every mail
    // tab switch / load / mark-read. Callers may mutate
    // the returned set only via markMailRead, which saves
    // (and re-caches) it right after.
    private String cachedReadIdsRaw;
    private java.util.LinkedHashSet<String> cachedReadIds;

    private java.util.LinkedHashSet<String> mailReadIds() {
        java.util.LinkedHashSet<String> out =
                new java.util.LinkedHashSet<>();
        try {
            String ordered =
                    prefs().getString("mailReadIdsOrdered", "");
            if (ordered != null && !ordered.isEmpty()) {
                if (ordered.equals(cachedReadIdsRaw)
                        && cachedReadIds != null) {
                    return cachedReadIds;
                }
                for (String id : ordered.split("\n")) {
                    if (!id.isEmpty()) out.add(id);
                }
                cachedReadIdsRaw = ordered;
                cachedReadIds = out;
                return out;
            }
            java.util.Set<String> legacy = prefs().getStringSet(
                    "mailReadIds",
                    java.util.Collections.emptySet());
            if (legacy != null) out.addAll(legacy);
        } catch (Exception ignored) {
        }
        return out;
    }

    private void saveMailReadIds(
            java.util.LinkedHashSet<String> read) {
        String joined = String.join("\n", read);
        prefs().edit()
                .putString("mailReadIdsOrdered", joined)
                .remove("mailReadIds")
                .apply();
        cachedReadIdsRaw = joined;
        cachedReadIds = read;
    }

    private void applyMailReadIds(JSONArray all) {
        java.util.Set<String> read = mailReadIds();
        if (read.isEmpty()) return;
        for (int i = 0; i < all.length(); i++) {
            JSONObject mail = all.optJSONObject(i);
            if (mail != null && read.contains(
                    mail.optString("mailId"))) {
                try { mail.put("unread", false); }
                catch (Exception ignored) {}
            }
        }
    }

    private void markMailRead(JSONObject article) {
        String id = article.optString("mailId");
        if (id.isEmpty()) return;
        try { article.put("unread", false); }
        catch (Exception ignored) {}
        if (mailAll != null) applyMailReadIds(mailAll);
        java.util.Set<String> read = mailReadIds();
        if (read.add(id)) {
            // Keep the set bounded; oldest ids fall out of the
            // 100-message inbox window anyway.
            if (read.size() > 500) {
                java.util.Iterator<String> it = read.iterator();
                while (read.size() > 400 && it.hasNext()) {
                    it.next(); it.remove();
                }
            }
            saveMailReadIds(
                    (java.util.LinkedHashSet<String>) read);
        }
        if (mailAll != null) {
            applyMailReadIds(mailAll);
            articles = filterMail(mailAll, mailQuery,
                    mailUnreadOnly);
        }
    }

    // Lowercased search text per mail row, keyed by row
    // identity: rebuilding it per keystroke copied and
    // lowercased up to ~2MB of bodies for 100 mails.
    // Rows are immutable once loaded (read flags are not
    // part of the haystack); WeakHashMap lets evicted
    // rows' text go with them.
    private static final java.util.Map<JSONObject, String>
            MAIL_HAYSTACKS = java.util.Collections
                    .synchronizedMap(
                            new java.util.WeakHashMap<>());

    static JSONArray filterMail(JSONArray all, String query) {
        return filterMail(all, query, false);
    }

    /**
     * Display filter over the unfiltered inbox rows: the
     * 未読 filter and the local search query compose (both
     * must match). Read state must already be applied to
     * the rows (applyMailReadIds) so locally-read mail
     * leaves the 未読 list at once.
     */
    static JSONArray filterMail(JSONArray all, String query,
            boolean unreadOnly) {
        String q = query == null ? "" : query.trim().toLowerCase();
        if (q.isEmpty() && !unreadOnly) return all;
        JSONArray out = new JSONArray();
        for (int i = 0; i < all.length(); i++) {
            JSONObject mail = all.optJSONObject(i);
            if (mail == null) continue;
            if (unreadOnly
                    && !mail.optBoolean("unread", false)) {
                continue;
            }
            if (q.isEmpty()) {
                out.put(mail);
                continue;
            }
            String haystack = MAIL_HAYSTACKS.get(mail);
            if (haystack == null) {
                haystack = (mail.optString("title") + "\n"
                        + mail.optString("source") + "\n"
                        + mail.optString("description") + "\n"
                        + mail.optString("body"))
                        .toLowerCase();
                MAIL_HAYSTACKS.put(mail, haystack);
            }
            if (haystack.contains(q)) out.put(mail);
        }
        return out;
    }


    /** Unread rows in the loaded inbox window. */
    static int unreadMailCount(JSONArray all) {
        int count = 0;
        if (all != null) {
            for (int i = 0; i < all.length(); i++) {
                JSONObject mail = all.optJSONObject(i);
                if (mail != null
                        && mail.optBoolean("unread", false)) {
                    count++;
                }
            }
        }
        return count;
    }

    /** 未読 chip label with its count when any are unread. */
    static String unreadChipText(int count) {
        return count > 0 ? "未読 " + count : "未読";
    }

    /**
     * Gmail-style mail header: pill search bar with a clear button.
     */
    private LinearLayout mailTopBar() {
        LinearLayout bar = row();
        bar.setPadding(dp(12), dp(8), dp(12), dp(8));
        LinearLayout pill = row();
        pill.setBackground(rounded(BG2, 28));
        pill.setPadding(dp(18), 0, dp(6), 0);
        EditText input = new EditText(this);
        input.setHint("メールを検索");
        input.setTextColor(INK);
        input.setHintTextColor(GRAY);
        input.setTextSize(16);
        input.setSingleLine(true);
        input.setBackgroundColor(Color.TRANSPARENT);
        input.setPadding(0, dp(10), 0, dp(10));
        input.setInputType(android.text.InputType.TYPE_CLASS_TEXT
                | android.text.InputType
                        .TYPE_TEXT_VARIATION_NORMAL);
        input.setImeHintLocales(android.os.LocaleList.forLanguageTags("ja-JP"));
        input.setImportantForAutofill(
                android.view.View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setImeOptions(android.view.inputmethod.EditorInfo
                .IME_ACTION_SEARCH);
        input.setText(mailQuery);
        input.setSelection(mailQuery.length());
        TextView clear = tv("✕", 16, GRAY, false);
        clear.setGravity(Gravity.CENTER);
        clear.setContentDescription("検索をクリア");
        clear.setVisibility(mailQuery.isEmpty()
                ? View.INVISIBLE : View.VISIBLE);
        clear.setOnClickListener(v -> input.setText(""));
        input.addTextChangedListener(new android.text.TextWatcher() {
            @Override public void beforeTextChanged(
                    CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(
                    CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(
                    android.text.Editable s) {
                mailQuery = s.toString();
                clear.setVisibility(mailQuery.isEmpty()
                        ? View.INVISIBLE : View.VISIBLE);
                articles = filterMail(mailAll, mailQuery,
                        mailUnreadOnly);
                visibleCount = CHUNK;
                refreshList();
            }
        });
        pill.addView(input, weight(1f));
        pill.addView(clear, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        LinearLayout.LayoutParams pillParams = weight(1f);
        
        bar.addView(pill, pillParams);

        return bar;
    }

    /** Inbox heading + 受信トレイ/未読 filter chips. The
     *  chips switch the display filter over the one inbox
     *  store; the 未読 chip carries the unread count. */
    private LinearLayout mailFilterRow() {
        LinearLayout bar = row();
        bar.setPadding(dp(16), dp(4), dp(12), dp(4));
        TextView heading = tv(currentLabel(), 16, INK, false);
        bar.addView(heading, weight(1f));
        for (String label : new String[]{"受信トレイ", "未読"}) {
            boolean selected = label.equals(currentLabel());
            boolean unread = "未読".equals(label);
            TextView chip = tv(unread
                            ? unreadChipText(
                                    unreadMailCount(mailAll))
                            : label,
                    13, selected ? Color.WHITE : GRAY, selected);
            chip.setGravity(Gravity.CENTER);
            chip.setSingleLine(true);
            chip.setPadding(dp(14), dp(7), dp(14), dp(7));
            chip.setMinHeight(dp(48));
            chip.setBackground(selected
                    ? rounded(Color.rgb(37, 84, 160), 18)
                    : outline(BORDER, 18));
            LinearLayout.LayoutParams params = wrap();
            params.leftMargin = dp(8);
            if (unread) mailUnreadChip = chip;
            if (!selected) {
                chip.setOnClickListener(
                        v -> selectMailFilter(unread));
            }
            bar.addView(chip, params);
        }
        return bar;
    }



    /**
     * Gmail setup (standalone IMAP): enter the address and a
     * Google app password once; the device then talks directly
     * to imap.gmail.com. Shown in the メール tab until configured
     * and in settings for changing / removing the account.
     */
    private LinearLayout mailSetupPanel() {
        LinearLayout panel = col();
        panel.setPadding(dp(12), dp(10), dp(12), dp(10));
        panel.setBackgroundColor(BG2);
        boolean configured = GmailImap.isConfigured(this);
        TextView note = tv(configured
                ? "Gmail: " + GmailImap.email(this)
                : "アプリパスワードを発行し、アドレスと"
                        + "16桁を入力して保存。",
                13, GRAY, false);
        panel.addView(note);
        TextView openButton = tv("アプリパスワードを発行する", 14,
                BLUE, true);
        openButton.setGravity(Gravity.CENTER);
        openButton.setPadding(dp(16), dp(8), dp(16), dp(8));
        openButton.setBackground(outline(BLUE, 24));
        openButton.setOnClickListener(v -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://myaccount.google.com"
                                + "/apppasswords")));
            } catch (Exception ignored) {
            }
        });
        LinearLayout.LayoutParams openParams = wrap();
        openParams.topMargin = dp(8);
        panel.addView(openButton, openParams);

        EditText emailInput = new EditText(this);
        emailInput.setHint("Gmailアドレス");
        emailInput.setTextColor(INK);
        emailInput.setHintTextColor(FAINT);
        emailInput.setTextSize(14);
        emailInput.setSingleLine(true);
        emailInput.setInputType(
                android.text.InputType.TYPE_CLASS_TEXT
                        | android.text.InputType
                                .TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        emailInput.setBackground(rounded(BG, 8));
        emailInput.setPadding(dp(12), dp(8), dp(12), dp(8));
        if (configured) emailInput.setText(GmailImap.email(this));
        LinearLayout.LayoutParams emailParams = new LinearLayout
                .LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        emailParams.topMargin = dp(8);
        panel.addView(emailInput, emailParams);

        EditText passwordInput = new EditText(this);
        passwordInput.setHint("アプリパスワード（16桁）");
        passwordInput.setTextColor(INK);
        passwordInput.setHintTextColor(FAINT);
        passwordInput.setTextSize(14);
        passwordInput.setSingleLine(true);
        passwordInput.setInputType(
                android.text.InputType.TYPE_CLASS_TEXT
                        | android.text.InputType
                                .TYPE_TEXT_VARIATION_PASSWORD);
        passwordInput.setBackground(rounded(BG, 8));
        passwordInput.setPadding(dp(12), dp(8), dp(12), dp(8));
        LinearLayout.LayoutParams passwordParams = new LinearLayout
                .LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        passwordParams.topMargin = dp(8);
        panel.addView(passwordInput, passwordParams);

        LinearLayout buttons = row();
        buttons.setPadding(0, dp(8), 0, 0);
        TextView saveButton = tv("保存して接続確認", 14, BLUE, true);
        saveButton.setGravity(Gravity.CENTER);
        saveButton.setPadding(dp(16), dp(8), dp(16), dp(8));
        saveButton.setBackground(outline(BLUE, 24));
        saveButton.setOnClickListener(v -> {
            String email = emailInput.getText().toString().trim();
            String password =
                    passwordInput.getText().toString().trim();
            if (!email.contains("@")
                    || password.replaceAll("\\s+", "")
                            .length() < 16) {
                Toast.makeText(this,
                        "アドレスと16桁のアプリパスワードを"
                                + "入力してください",
                        Toast.LENGTH_LONG).show();
                return;
            }
            saveButton.setEnabled(false);
            saveButton.setText("接続確認中…");
            // Capture the account generation before the slow
            // connection check: if the account is deleted (or
            // re-saved) while checking, this save must abort
            // instead of resurrecting/overwriting it.
            int generation = GmailImap.accountGeneration();
            new Thread(() -> {
                String result;
                boolean ok = false;
                try {
                    // Verify first: a typo must not overwrite a
                    // working account.
                    int count = GmailImap.testCredentials(
                            email, password);
                    // Cleanup for an address change runs inside
                    // the account lock (see GmailImap), atomic
                    // with the save itself.
                    boolean saved = GmailImap.saveCredentials(
                            this, email, password, generation,
                            () -> {
                                MailNotifier.resetWatermark(this);
                                prefs().edit()
                                        .remove("mailReadIds")
                                        .remove("mailReadIdsOrdered")
                                        .apply();
                                NewsStore.clearMailArticles(this);
                                // In-memory mail rows of the old
                                // account must not render again.
                                runOnUiThread(
                                        this::forgetMailCategoryCache);
                                MailIdleService.stop(this);
                            });
                    if (saved) {
                        result = "Gmail接続OK（受信トレイ " + count
                                + "件）。単体受信を開始します";
                        ok = true;
                    } else {
                        result = "アカウント状態が変わったため"
                                + "保存を中止しました";
                    }
                } catch (Exception e) {
                    result = "接続失敗: " + e.getMessage();
                }
                String message = result;
                boolean success = ok;
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    Toast.makeText(this, message,
                            Toast.LENGTH_LONG).show();
                    saveButton.setEnabled(true);
                    // A delete/re-save after this save landed
                    // (generation moved past generation+1) owns
                    // the account state now; do not restart IDLE
                    // or jump screens for the superseded save.
                    if (success && GmailImap.accountGeneration()
                            == generation + 1) {
                        MailIdleService.start(this);
                        // Never steal the screen (above all
                        // XXX, which must lock on exit) when
                        // the user moved on during the check.
                        if (screen == Screen.SETTINGS
                                || (screen == Screen.LIST
                                        && "メール".equals(
                                                selectedSource))) {
                            selectSource("メール");
                            refresh(false);
                        }
                    } else {
                        saveButton.setText("保存して接続確認");
                    }
                });
            }, "gmail-setup").start();
        });
        buttons.addView(saveButton);
        if (configured) {
            TextView deleteButton = tv("アカウント削除", 14,
                    Color.rgb(235, 90, 90), true);
            deleteButton.setGravity(Gravity.CENTER);
            deleteButton.setPadding(dp(16), dp(8), dp(16), dp(8));
            deleteButton.setBackground(
                    outline(Color.rgb(235, 90, 90), 24));
            deleteButton.setOnClickListener(v -> {
                int generation = GmailImap.accountGeneration();
                // clearCredentials waits on the account lock
                // (and INBOX_LOCK inside it), which a slow mail
                // fetch may hold; never block the UI. The
                // generation guard plus cleanup-inside-the-lock
                // stop this delete from wiping an account saved
                // in the meantime: the callback runs only when
                // this delete actually cleared the account.
                new Thread(() -> {
                    GmailImap.clearCredentials(this, generation,
                            () -> {
                                MailNotifier.resetWatermark(this);
                                prefs().edit()
                                        .remove("mailReadIds")
                                        .remove("mailReadIdsOrdered")
                                        .apply();
                                NewsStore.clearMailArticles(this);
                                // In-memory mail rows must not
                                // render again after deletion.
                                runOnUiThread(
                                        this::forgetMailCategoryCache);
                            });
                }, "gmail-clear").start();
                MailIdleService.stop(this);
                Toast.makeText(this, "Gmailアカウントを削除しました",
                        Toast.LENGTH_SHORT).show();
                showSettings();
            });
            LinearLayout.LayoutParams deleteParams = wrap();
            deleteParams.leftMargin = dp(10);
            buttons.addView(deleteButton, deleteParams);
        }
        panel.addView(buttons);
        if (configured) {
            android.os.PowerManager power = getSystemService(
                    android.os.PowerManager.class);
            boolean exempt = power != null && power
                    .isIgnoringBatteryOptimizations(
                            getPackageName());
            if (!exempt) {
                TextView batteryButton = tv("電池最適化を外す",
                        13, BLUE, true);
                batteryButton.setGravity(Gravity.CENTER);
                batteryButton.setPadding(dp(16), dp(8), dp(16),
                        dp(8));
                batteryButton.setBackground(outline(BLUE, 24));
                batteryButton.setOnClickListener(v -> {
                    try {
                        startActivity(new Intent(
                                android.provider.Settings
                                        .ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                                Uri.parse("package:"
                                        + getPackageName())));
                    } catch (Exception ignored) {
                    }
                });
                LinearLayout.LayoutParams batteryParams = wrap();
                batteryParams.topMargin = dp(8);
                panel.addView(batteryButton, batteryParams);
            }
            // MIUI/HyperOS gate: without the per-app autostart
            // permission the boot broadcast and background
            // starts are swallowed, so the resident mail
            // service never revives after a reboot no matter
            // what the app does. There is no API to read or
            // grant it; the button opens MIUI's autostart
            // manager (falling back to app details) so the
            // user can flip くらし on once. Shown only on
            // Xiaomi-family devices, where the gate exists.
            String maker = android.os.Build.MANUFACTURER
                    == null ? "" : android.os.Build.MANUFACTURER
                    .toLowerCase(java.util.Locale.ROOT);
            if (maker.contains("xiaomi")
                    || maker.contains("redmi")
                    || maker.contains("poco")) {
                TextView autostartButton = tv("自動起動を許可",
                        13, BLUE, true);
                autostartButton.setGravity(Gravity.CENTER);
                autostartButton.setPadding(dp(16), dp(8),
                        dp(16), dp(8));
                autostartButton.setBackground(outline(BLUE, 24));
                autostartButton.setOnClickListener(v -> {
                    try {
                        Intent intent = new Intent();
                        intent.setComponent(
                                new android.content.ComponentName(
                                "com.miui.securitycenter",
                                "com.miui.permcenter.autostart"
                                + ".AutoStartManagementActivity"));
                        startActivity(intent);
                    } catch (Exception e) {
                        try {
                            startActivity(new Intent(
                                    android.provider.Settings
                                    .ACTION_APPLICATION_DETAILS_SETTINGS,
                                    Uri.parse("package:"
                                            + getPackageName())));
                        } catch (Exception ignored) {
                        }
                    }
                });
                LinearLayout.LayoutParams autostartParams = wrap();
                autostartParams.topMargin = dp(8);
                panel.addView(autostartButton, autostartParams);
            }
        }
        return panel;
    }

    private void requestMailNotificationPermission() {
        if (checkSelfPermission(
                        "android.permission.POST_NOTIFICATIONS")
                        != android.content.pm.PackageManager
                                .PERMISSION_GRANTED) {
            requestPermissions(new String[]{
                    "android.permission.POST_NOTIFICATIONS"}, 4203);
        }
    }


    /** Display name from a From header ("名前 <a@b>" -> 名前). */
    private static final java.util.regex.Pattern
            MAIL_EMAIL_PATTERN = java.util.regex.Pattern
                    .compile("[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+");
    private static final java.util.regex.Pattern
            SNIPPET_WS_PATTERN =
                    java.util.regex.Pattern.compile("\\s+");

    static String mailSenderName(String from) {
        if (from == null) return "";
        String value = from.trim();
        int angle = value.indexOf('<');
        String name = angle >= 0
                ? value.substring(0, angle).trim() : value;
        if (name.startsWith("\"")) name = name.substring(1);
        if (name.endsWith("\"") && !name.isEmpty()) {
            name = name.substring(0, name.length() - 1);
        }
        name = name.trim();
        if (!name.isEmpty() && !name.contains("@")) return name;
        String email = mailSenderEmail(from);
        int at = email.indexOf('@');
        return at > 0 ? email.substring(0, at) : email;
    }

    /** Address from a From header ("名前 <a@b>" -> a@b). */
    static String mailSenderEmail(String from) {
        if (from == null) return "";
        java.util.regex.Matcher matcher =
                MAIL_EMAIL_PATTERN.matcher(from);
        return matcher.find() ? matcher.group() : "";
    }

    /** Gmail-style relative date: today H:mm, 昨日, M/d, yyyy/M/d. */
    static String mailTimeText(long epochMs, long nowMs) {
        if (epochMs <= 0) return "";
        java.util.Calendar date = java.util.Calendar.getInstance();
        date.setTimeInMillis(epochMs);
        java.util.Calendar now = java.util.Calendar.getInstance();
        now.setTimeInMillis(nowMs);
        boolean sameDay = date.get(java.util.Calendar.YEAR)
                        == now.get(java.util.Calendar.YEAR)
                && date.get(java.util.Calendar.DAY_OF_YEAR)
                        == now.get(java.util.Calendar.DAY_OF_YEAR);
        if (sameDay) {
            return new SimpleDateFormat("H:mm", Locale.JAPAN)
                    .format(new Date(epochMs));
        }
        now.add(java.util.Calendar.DAY_OF_YEAR, -1);
        boolean yesterday = date.get(java.util.Calendar.YEAR)
                        == now.get(java.util.Calendar.YEAR)
                && date.get(java.util.Calendar.DAY_OF_YEAR)
                        == now.get(java.util.Calendar.DAY_OF_YEAR);
        if (yesterday) return "昨日";
        java.util.Calendar current = java.util.Calendar.getInstance();
        current.setTimeInMillis(nowMs);
        String pattern = date.get(java.util.Calendar.YEAR)
                        == current.get(java.util.Calendar.YEAR)
                ? "M/d" : "yyyy/M/d";
        return new SimpleDateFormat(pattern, Locale.JAPAN)
                .format(new Date(epochMs));
    }

    /** Short label chip for recognizable mail, Gmail-label style. */
    static String mailLabel(JSONObject mail) {
        String subject = mail.optString("title");
        String from = mail.optString("source").toLowerCase(Locale.ROOT);
        if (subject.contains("認証")) return "認証";
        if (from.contains("vpass") || subject.contains("ご利用のお知らせ")) {
            return "利用通知";
        }
        if (subject.contains("電気料金")) return "電気料金";
        if (subject.contains("注文")) return "注文";
        if (subject.contains("請求") || subject.contains("支払")) {
            return "支払い";
        }
        return "";
    }

    /**
     * Bundled official icon for a mail sender, matched by
     * display name and address domain. Returns 0 when the
     * sender has no bundled icon (initial disc fallback).
     */
    static int mailSenderIconResource(String from) {
        String name = mailSenderName(from);
        String email = mailSenderEmail(from)
                .toLowerCase(Locale.ROOT);
        int at = email.indexOf('@');
        String domain = at >= 0 ? email.substring(at + 1) : "";
        String lowerName = name.toLowerCase(Locale.ROOT);
        // Domain matches first: they identify the service
        // even when the display name is a person / campaign.
        if (domain.contains("vpass")) {
            return R.drawable.service_smbc_card;
        }
        if (domain.contains("smbc-card")
                || domain.contains("smbccard")) {
            return R.drawable.service_smbc_card;
        }
        if (domain.contains("smbc.co.jp")
                || domain.contains("smbc-bank")) {
            return R.drawable.service_smbc_bank;
        }
        if (domain.contains("amazon.")) {
            return R.drawable.service_amazon;
        }
        if (domain.contains("octopusenergy")
                || domain.contains("octopus")) {
            return R.drawable.service_octopus;
        }
        if (domain.contains("rakuten")) {
            return R.drawable.service_rakuten_card;
        }
        if (domain.contains("aeon")) {
            return R.drawable.service_aeon;
        }
        if (domain.contains("eposcard")
                || domain.contains("epos")) {
            return R.drawable.service_epos;
        }
        if (domain.equals("dmm.com")
                || domain.endsWith(".dmm.com")) {
            return R.drawable.service_dmm;
        }
        if (domain.equals("google.com")
                || domain.endsWith(".google.com")) {
            return R.drawable.service_google;
        }
        if (domain.contains("yahoo")) {
            return R.drawable.service_yahoo;
        }
        if (domain.contains("moneyforward")) {
            return R.drawable.service_moneyforward;
        }
        if (domain.contains("cloudflare")) {
            return R.drawable.service_cloudflare;
        }
        if (domain.contains("sbi")) {
            return R.drawable.service_sbi;
        }
        if (domain.contains("jp-bank")
                || domain.contains("yucho")) {
            return R.drawable.service_yucho;
        }
        if (domain.contains("jasso")) {
            return R.drawable.service_jasso;
        }
        if (domain.contains("familymart")) {
            return R.drawable.service_familymart;
        }
        if (domain.contains("yaoko")) {
            return R.drawable.service_yaoko;
        }
        if (domain.contains("kuronekoyamato")
                || domain.contains("yamato-hd")) {
            return R.drawable.service_yamato;
        }
        if (domain.equals("github.com")
                || domain.endsWith(".github.com")) {
            return R.drawable.service_github;
        }
        if (domain.contains("doordash")) {
            return R.drawable.service_doordash;
        }
        if (domain.contains("kakuyomu")) {
            return R.drawable.service_kakuyomu;
        }
        if (domain.contains("mercari")) {
            return R.drawable.service_mercari;
        }
        if (domain.contains("steampowered")) {
            return R.drawable.service_steam;
        }
        if (domain.equals("pixiv.net")
                || domain.endsWith(".pixiv.net")) {
            return R.drawable.service_pixiv;
        }
        if (domain.equals("stationhead.com")
                || domain.endsWith(".stationhead.com")) {
            return R.drawable.service_stationhead;
        }
        if (domain.contains("jreastmall")) {
            return R.drawable.service_jreastmall;
        }
        if (domain.equals("microsoft.com")
                || domain.endsWith(".microsoft.com")) {
            return R.drawable.service_microsoft;
        }
        if (domain.equals("huggingface.co")
                || domain.endsWith(".huggingface.co")) {
            return R.drawable.service_huggingface;
        }
        if (domain.equals("tripo3d.ai")
                || domain.endsWith(".tripo3d.ai")) {
            return R.drawable.service_tripo3d;
        }
        if (domain.equals("openai.com")
                || domain.endsWith(".openai.com")) {
            return R.drawable.service_openai;
        }
        if (domain.equals("kaggle.com")
                || domain.endsWith(".kaggle.com")) {
            return R.drawable.service_kaggle;
        }
        // Display-name matches for senders whose address
        // domain does not carry the brand.
        if (lowerName.contains("dmm")) {
            return R.drawable.service_dmm;
        }
        if (lowerName.contains("google")) {
            return R.drawable.service_google;
        }
        if (lowerName.contains("yahoo")
                || name.contains("ヤフー")) {
            return R.drawable.service_yahoo;
        }
        if (lowerName.contains("money forward")
                || lowerName.contains("moneyforward")
                || name.contains("マネーフォワード")) {
            return R.drawable.service_moneyforward;
        }
        if (lowerName.contains("cloudflare")) {
            return R.drawable.service_cloudflare;
        }
        return serviceIconResource(name);
    }

    /**
     * Sender avatar: bundled official service icon for known
     * senders (matched by display name / address domain, no
     * runtime fetch), otherwise the first letter on a
     * deterministic color disc.
     */
    private View mailAvatar(String from, int sizeDp) {
        ImageView image = new ImageView(this);
        TextView text = new TextView(this);
        bindMailAvatar(image, text, from, sizeDp);
        return image.getVisibility() == View.VISIBLE
                ? image : text;
    }

    /**
     * Bind a sender avatar onto a reusable ImageView/TextView
     * pair: official-icon senders show the image, everyone
     * else the initial-letter disc. Exactly one of the pair
     * is visible afterwards and the hidden one is cleared, so
     * a recycled mail row can switch between the two forms
     * without leaking the previous sender.
     */
    private void bindMailAvatar(ImageView image, TextView text,
                                String from, int sizeDp) {
        String name = mailSenderName(from);
        int icon = mailSenderIconResource(from);
        if (icon != 0) {
            text.setVisibility(View.GONE);
            text.setText("");
            text.setContentDescription(null);
            image.setVisibility(View.VISIBLE);
            image.setPadding(0, 0, 0, 0);
            image.setImageResource(icon);
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
            image.setBackground(rounded(Color.WHITE, sizeDp / 2));
            image.setClipToOutline(true);
            image.setContentDescription("差出人アイコン " + name);
            return;
        }
        String lower = (name + " " + mailSenderEmail(from))
                .toLowerCase(Locale.ROOT);
        String label;
        int bg;
        int fg = Color.WHITE;
        if (lower.contains("vpass") || lower.contains("三井住友")) {
            label = "Vpass"; bg = Color.WHITE; fg = Color.rgb(20, 30, 60);
        } else if (lower.contains("sbi")) {
            label = "SBI"; bg = Color.WHITE; fg = Color.rgb(0, 70, 160);
        } else if (lower.contains("cloudflare")) {
            label = "☁"; bg = Color.WHITE; fg = Color.rgb(245, 130, 32);
        } else if (lower.contains("money forward")
                || lower.contains("moneyforward")) {
            label = "M"; bg = Color.rgb(245, 146, 0);
        } else if (lower.contains("amazon")) {
            label = "a"; bg = Color.rgb(35, 47, 62);
        } else if (lower.contains("google") || lower.contains("gmail")) {
            label = "G"; bg = Color.rgb(66, 133, 244);
        } else {
            label = name.isEmpty() ? "✉"
                    : name.substring(0, 1).toUpperCase(Locale.ROOT);
            int[] palette = {
                Color.rgb(84, 150, 235), Color.rgb(0, 184, 169),
                Color.rgb(245, 146, 0), Color.rgb(235, 90, 90),
                Color.rgb(155, 109, 235), Color.rgb(90, 200, 120),
            };
            bg = palette[Math.floorMod(lower.hashCode(),
                    palette.length)];
        }
        image.setVisibility(View.GONE);
        image.setImageDrawable(null);
        image.setContentDescription(null);
        text.setVisibility(View.VISIBLE);
        text.setText(label);
        text.setTextSize(label.length() > 2 ? 11 : 17);
        text.setTextColor(fg);
        text.setTypeface(Typeface.DEFAULT_BOLD);
        text.setPadding(0, 0, 0, 0);
        text.setGravity(Gravity.CENTER);
        text.setSingleLine(true);
        text.setBackground(rounded(bg, sizeDp / 2));
        text.setContentDescription("差出人アイコン " + name);
    }

    /**
     * Derived display fields of one mail row, computed
     * once per row object: sender name, official icon,
     * avatar label/colors, label chip and collapsed
     * snippet are immutable for a loaded row, and the
     * relative time text only changes per minute. Row
     * binds used to re-derive all of them (regex compiles
     * included) for every visible row on every rebind.
     */
    private static final class MailRowMeta {
        String senderName;
        int icon;
        String avatarLabel;
        int avatarBg;
        int avatarFg;
        String label;
        String snippet;
        String timeText;
        long timeBucket = -1;
    }

    private static final java.util.Map<JSONObject, MailRowMeta>
            MAIL_ROW_META = java.util.Collections
                    .synchronizedMap(
                            new java.util.WeakHashMap<>());

    private MailRowMeta mailRowMeta(JSONObject mail, long nowMs) {
        MailRowMeta meta = MAIL_ROW_META.get(mail);
        if (meta == null) {
            meta = new MailRowMeta();
            String from = mail.optString("source");
            meta.senderName = mailSenderName(from);
            meta.icon = mailSenderIconResource(from);
            meta.label = mailLabel(mail);
            meta.snippet = SNIPPET_WS_PATTERN.matcher(
                    mail.optString("description"))
                    .replaceAll(" ").trim();
            String lower = (meta.senderName + " "
                    + mailSenderEmail(from))
                    .toLowerCase(Locale.ROOT);
            meta.avatarFg = Color.WHITE;
            if (lower.contains("vpass")
                    || lower.contains("三井住友")) {
                meta.avatarLabel = "Vpass";
                meta.avatarBg = Color.WHITE;
                meta.avatarFg = Color.rgb(20, 30, 60);
            } else if (lower.contains("sbi")) {
                meta.avatarLabel = "SBI";
                meta.avatarBg = Color.WHITE;
                meta.avatarFg = Color.rgb(0, 70, 160);
            } else if (lower.contains("cloudflare")) {
                meta.avatarLabel = "☁";
                meta.avatarBg = Color.WHITE;
                meta.avatarFg = Color.rgb(245, 130, 32);
            } else if (lower.contains("money forward")
                    || lower.contains("moneyforward")) {
                meta.avatarLabel = "M";
                meta.avatarBg = Color.rgb(245, 146, 0);
            } else if (lower.contains("amazon")) {
                meta.avatarLabel = "a";
                meta.avatarBg = Color.rgb(35, 47, 62);
            } else if (lower.contains("google")
                    || lower.contains("gmail")) {
                meta.avatarLabel = "G";
                meta.avatarBg = Color.rgb(66, 133, 244);
            } else {
                meta.avatarLabel = meta.senderName.isEmpty()
                        ? "✉" : meta.senderName.substring(0, 1)
                                .toUpperCase(Locale.ROOT);
                int[] palette = {
                    Color.rgb(84, 150, 235),
                    Color.rgb(0, 184, 169),
                    Color.rgb(245, 146, 0),
                    Color.rgb(235, 90, 90),
                    Color.rgb(155, 109, 235),
                    Color.rgb(90, 200, 120),
                };
                meta.avatarBg = palette[Math.floorMod(
                        lower.hashCode(), palette.length)];
            }
            MAIL_ROW_META.put(mail, meta);
        }
        long bucket = nowMs / 60_000;
        if (meta.timeBucket != bucket) {
            meta.timeBucket = bucket;
            meta.timeText = mailTimeText(
                    mail.optLong("pubEpoch", 0), nowMs);
        }
        return meta;
    }

    /** Bind a sender avatar from cached row meta. */
    private void bindMailAvatar(ImageView image, TextView text,
                                MailRowMeta meta, int sizeDp) {
        if (meta.icon != 0) {
            text.setVisibility(View.GONE);
            text.setText("");
            text.setContentDescription(null);
            image.setVisibility(View.VISIBLE);
            image.setPadding(0, 0, 0, 0);
            if (image.getTag() == null
                    || !Integer.valueOf(meta.icon)
                            .equals(image.getTag())) {
                image.setImageResource(meta.icon);
                image.setTag(meta.icon);
            }
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
            image.setBackground(rounded(Color.WHITE, sizeDp / 2));
            image.setClipToOutline(true);
            image.setContentDescription(
                    "差出人アイコン " + meta.senderName);
            return;
        }
        image.setVisibility(View.GONE);
        image.setImageDrawable(null);
        image.setTag(null);
        image.setContentDescription(null);
        text.setVisibility(View.VISIBLE);
        text.setText(meta.avatarLabel);
        text.setTextSize(meta.avatarLabel.length() > 2 ? 11 : 17);
        text.setTextColor(meta.avatarFg);
        text.setTypeface(Typeface.DEFAULT_BOLD);
        text.setPadding(0, 0, 0, 0);
        text.setGravity(Gravity.CENTER);
        text.setSingleLine(true);
        text.setBackground(rounded(meta.avatarBg, sizeDp / 2));
        text.setContentDescription(
                "差出人アイコン " + meta.senderName);
    }

    /** Reusable views of one mail row; see mailRow. */
    private static final class MailHolder {
        LinearLayout card;
        ImageView avatarImage;
        TextView avatarText;
        TextView from;
        TextView date;
        TextView dot;
        TextView subject;
        TextView snip;
        TextView chip;
    }

    /**
     * Gmail-style mail card row: sender avatar, name + time +
     * unread dot, subject, snippet + label chip. Recycled
     * through a holder: the view tree (including both avatar
     * forms, the unread dot and the label chip) is built once
     * and every bind resets text, color, typeface and
     * visibility, so no state from the previous mail leaks.
     */
    private View mailRow(JSONObject mail, View convert) {
        MailHolder holder;
        LinearLayout outer;
        if (convert != null
                && convert.getTag() instanceof MailHolder) {
            outer = (LinearLayout) convert;
            holder = (MailHolder) convert.getTag();
        } else {
            holder = new MailHolder();
            outer = col();
            outer.setPadding(dp(10), dp(4), dp(10), dp(4));
            outer.setBackgroundColor(BG);
            holder.card = row();
            holder.card.setGravity(Gravity.TOP);
            holder.card.setPadding(dp(12), dp(12), dp(12), dp(12));
            // Both avatar forms live in one 44dp frame;
            // bindMailAvatar shows exactly one of them.
            FrameLayout avatar = new FrameLayout(this);
            holder.avatarImage = new ImageView(this);
            avatar.addView(holder.avatarImage,
                    new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT));
            holder.avatarText = new TextView(this);
            avatar.addView(holder.avatarText,
                    new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT));
            holder.card.addView(avatar,
                    new LinearLayout.LayoutParams(dp(44), dp(44)));

            LinearLayout middle = col();
            LinearLayout.LayoutParams middleParams = weight(1f);
            middleParams.leftMargin = dp(12);
            LinearLayout head = row();
            holder.from = tv("", 16, GRAY, false);
            holder.from.setSingleLine(true);
            holder.from.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            head.addView(holder.from, weight(1f));
            holder.date = tv("", 13, GRAY, false);
            holder.date.setSingleLine(true);
            head.addView(holder.date);
            holder.dot = tv(" ●", 10, BLUE, true);
            holder.dot.setContentDescription("未読");
            head.addView(holder.dot);
            middle.addView(head);
            holder.subject = tv("", 15, GRAY, false);
            holder.subject.setSingleLine(true);
            holder.subject.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            holder.subject.setPadding(0, dp(2), 0, 0);
            middle.addView(holder.subject);
            LinearLayout snippetRow = row();
            holder.snip = tv("", 14, FAINT, false);
            holder.snip.setSingleLine(true);
            holder.snip.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            holder.snip.setPadding(0, dp(2), 0, 0);
            snippetRow.addView(holder.snip, weight(1f));
            holder.chip = tv("", 11, Color.WHITE, false);
            holder.chip.setSingleLine(true);
            holder.chip.setPadding(dp(8), dp(2), dp(8), dp(2));
            holder.chip.setBackground(rounded(
                    Color.rgb(37, 84, 160), 6));
            LinearLayout.LayoutParams chipParams = wrap();
            chipParams.leftMargin = dp(8);
            snippetRow.addView(holder.chip, chipParams);
            middle.addView(snippetRow);
            holder.card.addView(middle, middleParams);

            outer.addView(holder.card);
            outer.setTag(holder);
        }

        boolean unread = mail.optBoolean("unread", false);
        int textColor = unread ? INK : GRAY;
        int style = unread ? Typeface.BOLD : Typeface.NORMAL;
        MailRowMeta meta = mailRowMeta(mail,
                System.currentTimeMillis());
        holder.card.setVisibility(View.VISIBLE);
        holder.card.setBackground(rounded(
                unread ? Color.rgb(32, 38, 48) : BG2, 18));
        bindMailAvatar(holder.avatarImage, holder.avatarText,
                meta, 44);
        holder.from.setVisibility(View.VISIBLE);
        holder.from.setText(meta.senderName);
        holder.from.setTextSize(16);
        holder.from.setTextColor(textColor);
        holder.from.setTypeface(Typeface.DEFAULT, style);
        holder.date.setVisibility(View.VISIBLE);
        holder.date.setText(meta.timeText);
        holder.date.setTextSize(13);
        holder.date.setTextColor(textColor);
        holder.date.setTypeface(Typeface.DEFAULT, style);
        holder.dot.setVisibility(
                unread ? View.VISIBLE : View.GONE);
        holder.subject.setVisibility(View.VISIBLE);
        holder.subject.setText(mail.optString("title"));
        holder.subject.setTextSize(15);
        holder.subject.setTextColor(textColor);
        holder.subject.setTypeface(Typeface.DEFAULT, style);
        holder.snip.setVisibility(View.VISIBLE);
        holder.snip.setText(meta.snippet);
        holder.snip.setTextSize(14);
        holder.snip.setTextColor(FAINT);
        holder.snip.setTypeface(Typeface.DEFAULT);
        holder.chip.setText(meta.label);
        holder.chip.setVisibility(meta.label.isEmpty()
                ? View.GONE : View.VISIBLE);
        return outer;
    }




    // Money Forward-style palette for the 資産 dashboard.
    private static final int MF_TEAL = Color.rgb(0, 184, 169);
    private static final int[] MF_PIE_COLORS = {
        Color.rgb(0, 184, 169), Color.rgb(84, 150, 235),
        Color.rgb(245, 146, 0), Color.rgb(235, 90, 90),
        Color.rgb(155, 109, 235), Color.rgb(90, 200, 120),
        Color.rgb(235, 200, 80), Color.rgb(120, 130, 145),
    };

    private TextView assetSectionTitle(String text) {
        TextView title = tv(text, 15, MF_TEAL, true);
        title.setPadding(0, dp(18), 0, dp(8));
        return title;
    }

    /**
     * Service badge shown before bank / payment names.
     * Official service icons are bundled as small WebP
     * resources (no runtime fetch); generic rows without
     * an official image keep the brand-color initial.
     */
    private View serviceBadge(String name) {
        String n = name == null ? "" : name;
        int icon = serviceIconResource(n);
        if (icon != 0) {
            ImageView badge = new ImageView(this);
            badge.setImageResource(icon);
            badge.setScaleType(ImageView.ScaleType.CENTER_CROP);
            badge.setBackground(rounded(Color.WHITE, 5));
            badge.setClipToOutline(true);
            badge.setContentDescription(n + " アイコン");
            return badge;
        }
        String label = "?";
        int color = Color.rgb(120, 130, 145);
        if (n.contains("家賃")) {
            label = "家"; color = Color.rgb(180, 110, 40);
        } else if (n.contains("水道")) {
            label = "水"; color = Color.rgb(30, 150, 200);
        } else if (n.contains("給料")) {
            label = "給"; color = Color.rgb(0, 160, 120);
        } else if (n.contains("入金")) {
            label = "入"; color = MF_TEAL;
        } else if (n.contains("出金") || n.contains("送金")) {
            label = "出"; color = Color.rgb(120, 130, 145);
        } else if (n.contains("翌月繰越")) {
            label = "繰"; color = MF_TEAL;
        } else if (n.contains("不足")) {
            label = "不"; color = Color.rgb(235, 90, 90);
        } else if (!n.isEmpty()) {
            label = n.substring(0, 1);
        }
        TextView badge = tv(label, 11, Color.WHITE, true);
        badge.setGravity(Gravity.CENTER);
        badge.setBackground(rounded(color, 10));
        badge.setContentDescription(n + " アイコン");
        return badge;
    }

    /** Bundled official icon for a bank / payment name. */
    static int serviceIconResource(String name) {
        String n = name == null ? "" : name;
        if (n.contains("ゆうちょ")) {
            return R.drawable.service_yucho;
        }
        if (n.contains("Olive") || n.contains("定額自動入金")) {
            return R.drawable.service_olive;
        }
        if (n.contains("三井住友銀行")) {
            return R.drawable.service_smbc_bank;
        }
        if (n.contains("三井住友") || n.contains("Vpass")) {
            return R.drawable.service_smbc_card;
        }
        if (n.contains("楽天")) {
            return R.drawable.service_rakuten_card;
        }
        if (n.contains("エポス")) {
            return R.drawable.service_epos;
        }
        if (n.contains("イオン")) {
            return R.drawable.service_aeon;
        }
        if (n.contains("奨学金") || n.contains("日本学生支援機構")
                || n.contains("JASSO")) {
            return R.drawable.service_jasso;
        }
        if (n.contains("オクトパス") || n.contains("電気代")) {
            return R.drawable.service_octopus;
        }
        if (n.contains("SBI")) {
            return R.drawable.service_sbi;
        }
        if (n.contains("ファミリーマート")
                || n.toUpperCase(java.util.Locale.ROOT)
                        .contains("FAMILYMART")) {
            return R.drawable.service_familymart;
        }
        if (n.toUpperCase(java.util.Locale.ROOT)
                .contains("AMAZON")) {
            return R.drawable.service_amazon;
        }
        if (n.contains("ヤオコー")) {
            return R.drawable.service_yaoko;
        }
        return 0;
    }

    /**
     * Brand color of the bundled official icon, used for
     * the card pie slice (and its legend frame) so the
     * graph matches the icon. Representative colors were
     * extracted from the bundled WebP icons and brightened
     * where the icon color is too dark on the dark theme.
     * Returns 0 for merchants without an official icon.
     */
    static int serviceBrandColor(String name) {
        String n = name == null ? "" : name;
        if (n.contains("ゆうちょ")) {
            return Color.rgb(80, 185, 70);
        }
        if (n.contains("Olive") || n.contains("定額自動入金")) {
            return Color.rgb(20, 175, 110);
        }
        if (n.contains("三井住友銀行")) {
            return Color.rgb(0, 135, 85);
        }
        if (n.contains("三井住友") || n.contains("Vpass")) {
            return Color.rgb(20, 165, 140);
        }
        if (n.contains("楽天")) {
            return Color.rgb(215, 25, 30);
        }
        if (n.contains("エポス")) {
            return Color.rgb(190, 80, 110);
        }
        if (n.contains("イオン")) {
            return Color.rgb(200, 0, 140);
        }
        if (n.contains("奨学金") || n.contains("日本学生支援機構")
                || n.contains("JASSO")) {
            return Color.rgb(0, 175, 155);
        }
        if (n.contains("オクトパス") || n.contains("電気代")) {
            return Color.rgb(240, 85, 205);
        }
        if (n.contains("SBI")) {
            return Color.rgb(45, 115, 205);
        }
        if (n.contains("ファミリーマート")
                || n.toUpperCase(java.util.Locale.ROOT)
                        .contains("FAMILYMART")) {
            return Color.rgb(0, 165, 75);
        }
        if (n.toUpperCase(java.util.Locale.ROOT)
                .contains("AMAZON")) {
            return Color.rgb(245, 146, 0);
        }
        if (n.contains("ヤオコー")) {
            return Color.rgb(230, 35, 35);
        }
        return 0;
    }

    private static double colorDistance(int a, int b) {
        int dr = Color.red(a) - Color.red(b);
        int dg = Color.green(a) - Color.green(b);
        int db = Color.blue(a) - Color.blue(b);
        return Math.sqrt(dr * dr + dg * dg + db * db);
    }

    /** Mix toward white (amount > 0) or black (< 0). */
    private static int shiftLightness(int color, float amount) {
        float target = amount > 0 ? 255f : 0f;
        float f = Math.abs(amount);
        return Color.rgb(
                Math.round(Color.red(color)
                        + (target - Color.red(color)) * f),
                Math.round(Color.green(color)
                        + (target - Color.green(color)) * f),
                Math.round(Color.blue(color)
                        + (target - Color.blue(color)) * f));
    }

    /**
     * Slice colors for the card pie: each merchant's icon
     * brand color, falling back to the palette rotation
     * for merchants without an icon (その他 etc.). When a
     * color is too close to an already-used slice, its
     * lightness is shifted until the slices stay distinct.
     */
    static int[] cardPieColors(String[] names) {
        int[] colors = new int[names.length];
        for (int i = 0; i < names.length; i++) {
            int brand = serviceBrandColor(names[i]);
            int base = brand != 0 ? brand
                    : MF_PIE_COLORS[i % MF_PIE_COLORS.length];
            int[] candidates = {
                base,
                shiftLightness(base, 0.4f),
                shiftLightness(base, -0.4f),
                shiftLightness(base, 0.65f),
                shiftLightness(base, -0.6f),
            };
            if (brand == 0) {
                // Rotation fallback: prefer an unused palette
                // color before resorting to lightness shifts.
                int[] paletteFirst = new int[
                        MF_PIE_COLORS.length + candidates.length];
                for (int j = 0; j < MF_PIE_COLORS.length; j++) {
                    paletteFirst[j] = MF_PIE_COLORS[
                            (i + j) % MF_PIE_COLORS.length];
                }
                System.arraycopy(candidates, 0, paletteFirst,
                        MF_PIE_COLORS.length, candidates.length);
                candidates = paletteFirst;
            }
            int best = candidates[0];
            double bestMin = -1;
            for (int candidate : candidates) {
                double min = Double.MAX_VALUE;
                for (int j = 0; j < i; j++) {
                    min = Math.min(min,
                            colorDistance(candidate, colors[j]));
                }
                if (min >= 110) {
                    best = candidate;
                    bestMin = min;
                    break;
                }
                if (min > bestMin) {
                    bestMin = min;
                    best = candidate;
                }
            }
            colors[i] = best;
        }
        return colors;
    }

    private LinearLayout.LayoutParams badgeParams() {
        LinearLayout.LayoutParams params =
                new LinearLayout.LayoutParams(dp(20), dp(20));
        params.rightMargin = dp(6);
        return params;
    }

    /**
     * Legend marker for the card pie: the merchant's
     * bundled official icon framed in its pie-slice
     * color, so icon and slice stay matched. Merchants
     * without an official icon (その他 etc.) keep a
     * plain slice-color square of the same size.
     */
    private View pieLegendMarker(String name, int color) {
        int icon = serviceIconResource(name);
        if (icon != 0) {
            ImageView marker = new ImageView(this);
            marker.setImageResource(icon);
            marker.setScaleType(ImageView.ScaleType.CENTER_CROP);
            marker.setPadding(dp(2), dp(2), dp(2), dp(2));
            marker.setBackground(rounded(color, 6));
            marker.setClipToOutline(true);
            marker.setContentDescription(name + " アイコン");
            return marker;
        }
        View marker = new View(this);
        marker.setBackground(rounded(color, 6));
        marker.setContentDescription(name);
        return marker;
    }

    /**
     * 資産 dashboard header in Money Forward style: 総資産 with
     * 前日比, 純資産, 資産推移 graph, 内訳 pie chart with legend,
     * and 口座別一覧 (debts live there; tapping a debt row opens
     * its repayment simulation). No holdings list follows:
     * 口座別一覧 already covers it.
     */
    private View assetDashboardRow(JSONObject article) {
        LinearLayout root = col();
        root.setPadding(dp(16), dp(16), dp(16), dp(8));
        root.setBackgroundColor(BG);
        // Asset tab categories: 資産 (dashboard only),
        // 使った額 (card usage only), 支払い (separate row).
        // Legacy cached rows have no assetView: show everything.
        String assetView = article.optString("assetView");
        boolean showAssets = !"spent".equals(assetView);
        boolean showCard = assetView.isEmpty()
                || "spent".equals(assetView);
        if (showAssets) {

        LinearLayout card = col();
        card.setPadding(dp(16), dp(14), dp(16), dp(14));
        card.setBackground(rounded(BG2, 12));
        card.addView(tv("総資産", 13, GRAY, false));
        TextView gross = tv(NewsStore.formatYen(
                article.optLong("assetGross", 0)), 32, INK, true);
        gross.setPadding(0, dp(2), 0, 0);
        card.addView(gross);
        String change = article.optString("marketChange");
        if (!change.isEmpty()) {
            boolean up = article.optBoolean("marketUp", true);
            TextView changeView = tv(change, 14,
                    up ? Color.rgb(235, 90, 90) : BLUE, true);
            changeView.setPadding(0, dp(2), 0, 0);
            card.addView(changeView);
        }
        long debt = article.optLong("assetDebt", 0);
        TextView net = tv("純資産 "
                + NewsStore.formatYen(article.optLong("assetNet", 0))
                + (debt > 0
                        ? "（負債 " + NewsStore.formatYen(debt) + "）"
                        : ""),
                14, GRAY, false);
        net.setPadding(0, dp(6), 0, 0);
        card.addView(net);
        root.addView(card);

        View chart = marketChart(article, false);
        if (chart != null) {
            root.addView(assetSectionTitle("純資産の推移"));
            root.addView(chart, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, dp(150)));
            LinearLayout axis = row();
            TextView from = tv(article.optString("marketSeriesFrom"),
                    11, FAINT, false);
            TextView mid = tv(article.optString("assetSeriesMid"),
                    11, FAINT, false);
            mid.setGravity(Gravity.CENTER);
            TextView to = tv(article.optString("marketSeriesTo"),
                    11, FAINT, false);
            to.setGravity(Gravity.END);
            axis.addView(from, weight(1f));
            axis.addView(mid, weight(1f));
            axis.addView(to, weight(1f));
            root.addView(axis);
            if (article.has("assetSeriesMax")) {
                // Max/min are labeled on the line itself, next
                // to their points; only the current value stays
                // as a caption under the chart.
                TextView stats = tv("現在 "
                        + NewsStore.formatYen(article.optLong(
                                "assetSeriesCurrent", 0))
                        + "（" + article.optString(
                                "assetSeriesCurrentDate") + "）",
                        12, GRAY, false);
                stats.setPadding(0, dp(4), 0, 0);
                root.addView(stats);
            }
            String seriesNote = article.optString("assetSeriesNote");
            if (!seriesNote.isEmpty()) {
                TextView note = tv(seriesNote, 11, FAINT, false);
                note.setPadding(0, dp(2), 0, 0);
                root.addView(note);
            }
        }

        JSONArray categories = article.optJSONArray("assetCategories");
        if (categories != null && categories.length() > 0) {
            root.addView(assetSectionTitle("資産内訳"));
            LinearLayout pieRow = row();
            pieRow.setGravity(Gravity.CENTER_VERTICAL);
            View pie = assetPieChart(categories);
            pieRow.addView(pie, new LinearLayout.LayoutParams(
                    dp(140), dp(140)));
            LinearLayout legend = col();
            long grossTotal = Math.max(1,
                    article.optLong("assetGross", 0));
            int colorIndex = 0;
            for (int i = 0; i < categories.length(); i++) {
                JSONObject category = categories.optJSONObject(i);
                if (category == null) continue;
                long amount = category.optLong("amount", 0);
                // Liability is not a donut slice; it is shown as
                // its own line under the chart (a red legend dot
                // duplicated ポイント's color and implied a slice).
                if (amount < 0) continue;
                LinearLayout line = row();
                line.setPadding(dp(12), dp(3), 0, dp(3));
                View dot = new View(this);
                int color = MF_PIE_COLORS[colorIndex++
                        % MF_PIE_COLORS.length];
                dot.setBackground(rounded(color, 4));
                line.addView(dot, new LinearLayout.LayoutParams(
                        dp(10), dp(10)));
                TextView label = tv(category.optString("name")
                        + " " + NewsStore.formatYen(amount)
                        + " (" + String.format(Locale.JAPAN,
                                "%.1f%%",
                                amount * 100.0 / grossTotal)
                                + ")",
                        13, INK, false);
                label.setPadding(dp(8), 0, 0, 0);
                label.setMaxLines(2);
                label.setEllipsize(
                        android.text.TextUtils.TruncateAt.END);
                line.addView(label, weight(1f));
                legend.addView(line);
            }
            pieRow.addView(legend, weight(1f));
            root.addView(pieRow);
            if (debt > 0) {
                TextView liability = tv("負債 "
                        + NewsStore.formatYen(-debt)
                        + "（総資産比 " + String.format(Locale.JAPAN,
                                "%.1f%%", debt * 100.0 / grossTotal)
                        + "）", 13, Color.rgb(235, 90, 90), false);
                liability.setPadding(0, dp(8), 0, 0);
                root.addView(liability);
            }
        }

        JSONArray accounts = article.optJSONArray("assetAccounts");
        if (accounts != null && accounts.length() > 0) {
            root.addView(assetSectionTitle("口座別一覧"));
            for (int i = 0; i < accounts.length(); i++) {
                JSONObject account = accounts.optJSONObject(i);
                if (account == null) continue;
                long amount = account.optLong("amount", 0);
                LinearLayout line = row();
                line.setPadding(0, dp(8), 0, dp(8));
                line.addView(serviceBadge(
                        account.optString("name")),
                        badgeParams());
                LinearLayout nameCol = col();
                TextView name = tv(account.optString("name"),
                        15, amount < 0
                                ? Color.rgb(235, 90, 90) : INK,
                        false);
                name.setMaxLines(2);
                name.setEllipsize(
                        android.text.TextUtils.TruncateAt.END);
                nameCol.addView(name);
                // No auxiliary notes in 口座別一覧 (all removed
                // by user request); payments live in the
                // 口座引き落とし category instead.
                line.addView(nameCol, weight(1f));
                TextView value = tv(NewsStore.formatYen(amount), 15,
                        amount < 0 ? Color.rgb(235, 90, 90) : INK,
                        true);
                value.setGravity(Gravity.END);
                value.setSingleLine(true);
                line.addView(value, wrap());
                // Debt rows open the repayment simulation detail
                // (debts are not listed below the dashboard).
                int debtIndex = account.optInt("debtDetailIndex", -1);
                JSONArray debtDetails =
                        article.optJSONArray("assetDebtDetails");
                if (debtIndex >= 0 && debtDetails != null
                        && debtIndex < debtDetails.length()) {
                    JSONObject detail =
                            debtDetails.optJSONObject(debtIndex);
                    if (detail != null) {
                        TextView chevron = tv(" ›", 15, FAINT, false);
                        line.addView(chevron, wrap());
                        line.setClickable(true);
                        line.setFocusable(true);
                        line.setContentDescription(
                                account.optString("name")
                                        + " 返済シミュレーション");
                        line.setOnClickListener(
                                v -> showDetail(detail, 0));
                    }
                }
                root.addView(line);
                if (i < accounts.length() - 1) root.addView(divider());
            }
        }

        }
        if (showCard && article.optBoolean("cardUsage")) {
            LinearLayout spentBox = col();
            root.addView(spentBox);
            renderSpentSection(spentBox, article,
                    spentPrevMonth);
        }
        // No 保有資産 section: 口座別一覧 already lists every
        // account/holding, so the duplicate list was removed
        // (user request 2026-12-20).
        return root;
    }



    /** 使った額 section: 今月/先月 toggle, total, pie, ALL items. */
    private void renderSpentSection(LinearLayout root,
            JSONObject article, boolean prev) {
        // Toggle buttons: 今月 (12月) / 先月 (11月).
        LinearLayout toggle = row();
        toggle.setPadding(0, dp(4), 0, dp(8));
        String[] labels = {
            "今月" + cardMonthSuffix(
                    article.optString("cardMonth")),
            "先月" + cardMonthSuffix(
                    article.optString("cardPrevMonth"))};
        for (int i = 0; i < 2; i++) {
            final boolean targetPrev = i == 1;
            boolean selected = prev == targetPrev;
            TextView button = tv(labels[i], 14,
                    selected ? Color.WHITE : GRAY, true);
            button.setGravity(Gravity.CENTER);
            button.setPadding(dp(16), dp(7), dp(16), dp(7));
            button.setBackground(rounded(
                    selected ? BLUE : BG2, 16));
            button.setClickable(true);
            button.setFocusable(true);
            button.setContentDescription(labels[i] + "の明細");
            button.setOnClickListener(v -> {
                spentPrevMonth = targetPrev;
                root.removeAllViews();
                renderSpentSection(root, article, targetPrev);
            });
            LinearLayout.LayoutParams params = wrap();
            if (i > 0) params.leftMargin = dp(8);
            toggle.addView(button, params);
        }
        root.addView(toggle);
        long cardTotal = prev
                ? article.optLong("cardPrevTotal", 0)
                : article.optLong("cardTotal", 0);
        TextView total = tv((prev ? "先月のクレカ利用額 " : "クレカ利用額 ")
                + NewsStore.formatYen(cardTotal), 20, INK, true);
        root.addView(total);
        if (!prev) {
            long remaining = article.optLong("cardRemaining", 0);
            TextView remain = tv("あと使える額 "
                    + NewsStore.formatYen(Math.max(0, remaining))
                    + (remaining < 0
                            ? "（超過 "
                                    + NewsStore.formatYen(-remaining)
                                    + "）"
                            : ""),
                    15, remaining < 0
                            ? Color.rgb(245, 146, 0) : GRAY, false);
            remain.setPadding(0, dp(2), 0, 0);
            root.addView(remain);
        }
        JSONArray places = article.optJSONArray(
                prev ? "cardPrevPlaces" : "cardPlaces");
        if (places != null && places.length() > 0) {
            LinearLayout pieRow = row();
            pieRow.setGravity(Gravity.CENTER_VERTICAL);
            pieRow.setPadding(0, dp(10), 0, 0);
            String[] placeNames = new String[places.length()];
            for (int i = 0; i < places.length(); i++) {
                JSONObject place = places.optJSONObject(i);
                placeNames[i] = place == null
                        ? "" : place.optString("name");
            }
            int[] pieColors = cardPieColors(placeNames);
            pieRow.addView(cardPieChart(places, cardTotal,
                    pieColors),
                    new LinearLayout.LayoutParams(dp(140), dp(140)));
            LinearLayout legend = col();
            for (int i = 0; i < places.length(); i++) {
                JSONObject place = places.optJSONObject(i);
                if (place == null) continue;
                LinearLayout line = row();
                line.setPadding(dp(12), dp(3), 0, dp(3));
                line.addView(pieLegendMarker(
                        place.optString("name"),
                        pieColors[i]),
                        new LinearLayout.LayoutParams(
                                dp(20), dp(20)));
                TextView label = tv(place.optString("name")
                        + " " + NewsStore.formatYen(
                                place.optLong("amount", 0)),
                        13, INK, false);
                label.setSingleLine(true);
                label.setEllipsize(
                        android.text.TextUtils.TruncateAt.END);
                label.setPadding(dp(8), 0, 0, 0);
                line.addView(label);
                legend.addView(line);
            }
            pieRow.addView(legend, weight(1f));
            root.addView(pieRow);
        }
        JSONArray items = article.optJSONArray(
                prev ? "cardPrevItems" : "cardItems");
        if ((items == null || items.length() == 0) && !prev) {
            items = article.optJSONArray("cardRecent");
        }
        // Calendar under the pie: amount spent per day, then
        // the full item list below it.
        addSpentCalendar(root, article, prev, items);
        TextView itemsTitle = tv("明細（"
                + (items == null ? 0 : items.length()) + "件）",
                13, GRAY, true);
        itemsTitle.setPadding(0, dp(12), 0, dp(2));
        root.addView(itemsTitle);
        if (items == null || items.length() == 0) {
            TextView empty = tv(prev
                    ? "先月の明細は次回集計から表示されます"
                    : "明細はありません", 13, FAINT, false);
            empty.setPadding(0, dp(6), 0, dp(6));
            root.addView(empty);
            return;
        }
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            LinearLayout line = row();
            line.setPadding(0, dp(6), 0, dp(6));
            // Official merchant icon when bundled (same
            // set as the pie legend); unknown merchants
            // keep the plain text row.
            if (serviceIconResource(
                    item.optString("place")) != 0) {
                line.addView(serviceBadge(
                        item.optString("place").trim()),
                        badgeParams());
            }
            // Two-line style when a detail annotation exists
            // (e.g. Amazon product): "2026-12-15 AMAZON CO JP"
            // on the first line and "(買ったもの略)" below it,
            // matching the payment-management rows. Items
            // without detail stay on one line. The amount
            // stays at the right either way.
            LinearLayout labelCol = col();
            TextView label = tv(item.optString("date") + " "
                    + item.optString("place").trim(),
                    14, INK, false);
            label.setSingleLine(true);
            label.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            labelCol.addView(label);
            String detailLabel =
                    NewsStore.cardDetailLabel(item);
            if (!detailLabel.isEmpty()) {
                TextView detailView = tv(detailLabel,
                        12, GRAY, false);
                detailView.setMaxLines(2);
                detailView.setEllipsize(
                        android.text.TextUtils.TruncateAt.END);
                detailView.setPadding(0, dp(2), 0, 0);
                labelCol.addView(detailView);
            }
            line.addView(labelCol, weight(1f));
            TextView value = tv(NewsStore.formatYen(
                    item.optLong("amountYen", 0)), 14, INK, true);
            value.setGravity(Gravity.END);
            line.addView(value, wrap());
            root.addView(line);
            if (i < items.length() - 1) root.addView(divider());
        }
    }


    /** Month calendar with the amount spent on each day. */
    private void addSpentCalendar(LinearLayout root,
            JSONObject article, boolean prev, JSONArray items) {
        String monthText = article.optString(
                prev ? "cardPrevMonth" : "cardMonth");
        int year;
        int month;
        try {
            year = Integer.parseInt(monthText.substring(0, 4));
            month = Integer.parseInt(monthText.substring(5, 7));
        } catch (Exception e) {
            // Derive from the newest item date (YYYY-MM-DD).
            JSONObject firstItem = items != null
                    && items.length() > 0
                    ? items.optJSONObject(0) : null;
            String date = firstItem != null
                    ? firstItem.optString("date") : "";
            if (date.length() < 7) return;
            try {
                year = Integer.parseInt(date.substring(0, 4));
                month = Integer.parseInt(date.substring(5, 7));
            } catch (Exception ignored) {
                return;
            }
        }
        if (month < 1 || month > 12) return;
        long[] perDay = new long[32];
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                String date = item.optString("date");
                int day = -1;
                try {
                    if (date.length() == 10) {
                        if (Integer.parseInt(date.substring(0, 4))
                                        != year
                                || Integer.parseInt(
                                        date.substring(5, 7))
                                        != month) {
                            continue;
                        }
                        day = Integer.parseInt(date.substring(8));
                    } else if (date.length() == 5) {
                        if (Integer.parseInt(date.substring(0, 2))
                                != month) {
                            continue;
                        }
                        day = Integer.parseInt(date.substring(3));
                    }
                } catch (Exception ignored) {
                }
                if (day >= 1 && day <= 31) {
                    perDay[day] += item.optLong("amountYen", 0);
                }
            }
        }
        TextView title = tv("カレンダー（" + month + "月）",
                13, GRAY, true);
        title.setPadding(0, dp(14), 0, dp(4));
        root.addView(title);
        String[] weekdays = {"日", "月", "火", "水", "木", "金", "土"};
        LinearLayout header = row();
        for (int i = 0; i < 7; i++) {
            TextView cell = tv(weekdays[i], 11,
                    i == 0 ? Color.rgb(235, 90, 90)
                            : i == 6 ? BLUE : FAINT, true);
            cell.setGravity(Gravity.CENTER);
            header.addView(cell, weight(1f));
        }
        root.addView(header);
        java.util.Calendar cal = java.util.Calendar.getInstance();
        cal.set(year, month - 1, 1);
        int firstDow = cal.get(java.util.Calendar.DAY_OF_WEEK) - 1;
        int daysInMonth = cal.getActualMaximum(
                java.util.Calendar.DAY_OF_MONTH);
        java.util.Calendar today = java.util.Calendar.getInstance();
        boolean thisMonth = today.get(java.util.Calendar.YEAR) == year
                && today.get(java.util.Calendar.MONTH) == month - 1;
        int todayDate = today.get(java.util.Calendar.DAY_OF_MONTH);
        int cellIndex = 0;
        while (cellIndex < firstDow + daysInMonth) {
            LinearLayout week = row();
            week.setPadding(0, dp(2), 0, dp(2));
            for (int dow = 0; dow < 7; dow++, cellIndex++) {
                int day = cellIndex - firstDow + 1;
                LinearLayout cell = col();
                cell.setGravity(Gravity.CENTER_HORIZONTAL);
                cell.setPadding(dp(1), dp(3), dp(1), dp(3));
                if (day >= 1 && day <= daysInMonth) {
                    long amount = perDay[day];
                    if (amount > 0) {
                        cell.setBackground(rounded(BG2, 6));
                    }
                    boolean isToday = thisMonth && day == todayDate;
                    TextView dayView = tv(String.valueOf(day), 12,
                            isToday ? BLUE : INK, isToday);
                    dayView.setGravity(Gravity.CENTER);
                    cell.addView(dayView);
                    TextView amountView = tv(
                            amount > 0
                                    ? compactYen(amount) : " ",
                            9, amount > 0 ? GRAY : FAINT, false);
                    amountView.setGravity(Gravity.CENTER);
                    amountView.setSingleLine(true);
                    cell.addView(amountView);
                    cell.setContentDescription(month + "月" + day
                            + "日 " + NewsStore.formatYen(amount));
                }
                week.addView(cell, weight(1f));
            }
            root.addView(week);
        }
    }

    /** Compact yen for calendar cells: 1,234 / 1.2万. */
    static String compactYen(long amount) {
        if (amount >= 10000) {
            return String.format(java.util.Locale.JAPAN,
                    "%.1f万", amount / 10000.0);
        }
        return String.format(java.util.Locale.JAPAN,
                "%,d", amount);
    }

    /** " (12月)" from "2026-12", "" when unknown. */
    private String cardMonthSuffix(String month) {
        if (month == null || month.length() != 7) return "";
        try {
            return " (" + Integer.parseInt(month.substring(5))
                    + "月)";
        } catch (NumberFormatException e) {
            return "";
        }
    }

    /**
     * 支払いリスト in the 口座引き落とし category, in exactly two groups
     * （今月支払い / 来月支払い, each with its total): each
     * upcoming payment with date, amount, debit bank
     * （三井住友カード・楽天はゆうちょ、Oliveは三井住友銀行）
     * and whether that bank's balance covers the cumulative
     * payments drawn on it.
     */
    /** Group of a payment row; rows cached by older versions
     *  have no group field, so derive it from the date. */
    private String paymentGroupOf(JSONObject payment,
            long refAt) {
        String group = NewsStore.paymentGroup(
                payment.optString("date"), refAt);
        if (!group.isEmpty()) return group;
        String stored = payment.optString("group");
        String[] labels = NewsStore.paymentGroupLabels(refAt);
        return stored.startsWith("来月") ? labels[1] : labels[0];
    }

    private View paymentListRow(JSONObject article) {
        LinearLayout root = col();
        root.setPadding(dp(16), dp(8), dp(16), dp(16));
        root.setBackgroundColor(BG);
        JSONArray payments = article.optJSONArray("assetPayments");
        if (payments == null) payments = new JSONArray();
        long now = article.optLong("assetRefAt", 0);
        if (now <= 0) now = System.currentTimeMillis();
        String[] paymentGroups =
                NewsStore.paymentGroupLabels(now);
        // 月×口座 columns: each month splits into per-bank
        // columns （ゆうちょ銀行 / 三井住友銀行 ...), each
        // opening with a 前月繰越 row dated the month's first
        // day (income-style, "+") and ending with a 翌月繰越
        // row dated the month's last day (unsigned, yellow;
        // user request 2026-12-20). Older cached rows may lack
        // assetBankCash; columns still split, remainings
        // just stay hidden until the next refresh.
        JSONObject bankCash =
                article.optJSONObject("assetBankCash");
        java.util.List<String> banks = NewsStore.paymentBanks(
                payments, bankCash);
        java.util.List<java.util.Map<String, Long>> bankEnds =
                NewsStore.paymentBankMonthEnds(payments,
                        bankCash, now);
        java.util.Map<Integer, Long> remainings =
                NewsStore.paymentRowRemainings(payments,
                        bankCash);
        for (int groupIndex = 0;
                groupIndex < paymentGroups.length; groupIndex++) {
            String group = paymentGroups[groupIndex];
            // One blank line between 今月支払い and 来月支払い.
            if (groupIndex > 0) {
                View spacer = new View(this);
                spacer.setLayoutParams(new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        dp(20)));
                root.addView(spacer);
            }
            // Heading is the group name only: no 総額 / 余剰
            TextView groupTitle = tv(group, 14, INK, true);
            groupTitle.setPadding(0, dp(12), 0, dp(2));
            root.addView(groupTitle);
            boolean anyBank = false;
            for (String bank : banks) {
                java.util.List<Integer> rows =
                        new java.util.ArrayList<>();
                for (int i = 0; i < payments.length(); i++) {
                    JSONObject payment =
                            payments.optJSONObject(i);
                    if (payment != null
                            && bank.equals(
                                    payment.optString("bank"))
                            && group.equals(paymentGroupOf(
                                    payment, now))) {
                        rows.add(i);
                    }
                }
                // 翌月繰越 per bank at the column end, dated
                // the month's last day.
                Long end = bankEnds.get(groupIndex).get(bank);
                // 前月繰越: opening balance of this month.
                // 今月 opens at current bank cash; 来月 opens
                // at this month's 翌月繰越.
                Long opening = groupIndex == 0
                        ? (bankCash != null && bankCash.has(bank)
                                ? bankCash.optLong(bank) : null)
                        : bankEnds.get(0).get(bank);
                if (rows.isEmpty() && end == null
                        && opening == null) continue;
                anyBank = true;
                // Bank column header must not read as a
                // payment row: full-width band with a
                // lighter background, larger badge and
                // bold white name, set off by top margin.
                LinearLayout bankRow = row();
                bankRow.setBackground(rounded(
                        Color.rgb(32, 40, 52), 8));
                bankRow.setPadding(dp(8), dp(6), dp(8), dp(6));
                LinearLayout.LayoutParams bankParams =
                        new LinearLayout.LayoutParams(
                                LinearLayout.LayoutParams
                                        .MATCH_PARENT,
                                ViewGroup.LayoutParams
                                        .WRAP_CONTENT);
                bankParams.topMargin = dp(12);
                bankParams.bottomMargin = dp(2);
                LinearLayout.LayoutParams bankBadge =
                        new LinearLayout.LayoutParams(
                                dp(24), dp(24));
                bankBadge.rightMargin = dp(8);
                bankRow.addView(serviceBadge(bank), bankBadge);
                bankRow.addView(tv(bank, 15, INK, true),
                        wrap());
                root.addView(bankRow, bankParams);
                int shown = 0;
                int rowTotal = rows.size()
                        + (opening != null ? 1 : 0)
                        + (end != null ? 1 : 0);
                if (opening != null) {
                    shown++;
                    root.addView(paymentOneLine(
                            monthStartText(now, groupIndex)
                                    + " 前月繰越",
                            (opening >= 0 ? "+" : "-")
                                    + NewsStore.formatYen(
                                            Math.abs(opening)),
                            opening >= 0 ? MF_TEAL
                                    : Color.rgb(235, 90, 90),
                            "",
                            MF_TEAL,
                            false,
                            "前月繰越"));
                    if (shown < rowTotal) {
                        root.addView(divider());
                    }
                }
                for (int i : rows) {
                    JSONObject payment =
                            payments.optJSONObject(i);
                    shown++;
                    boolean paid = payment.optBoolean("paid");
                    boolean estimated =
                            payment.optBoolean("estimated");
                    boolean income =
                            payment.optBoolean("income");
                    boolean transferIn =
                            payment.optBoolean("transferIn");
                    boolean transfer =
                            payment.optBoolean("transfer");
                    String date = payment.optString("date");
                    String dateText = date;
                    if (date.length() >= 10
                            && date.charAt(4) == '-'
                            && date.charAt(7) == '-') {
                        try {
                            dateText = Integer.parseInt(
                                    date.substring(5, 7))
                                    + "/" + Integer.parseInt(
                                            date.substring(8, 10));
                        } catch (NumberFormatException ignored) {
                            dateText = date;
                        }
                    }
                    // One line: "12/28 家賃 -¥35,330 残り¥55,714".
                    // Payments always carry "-"; income /
                    // transfer-in / carryover carry "+".
                    // Amount colors follow the sign: "-"
                    // (payment / transfer-out) red, "+"
                    // (income / transfer-in) teal; paid rows
                    // stay gray. The name ellipsizes first;
                    // amount and remaining always stay
                    // visible. Paid / already-received rows
                    // show their status instead of a
                    // remaining (already in cash).
                    Long remaining = remainings.get(i);
                    String tail;
                    int tailColor;
                    if (remaining != null) {
                        tail = (remaining >= 0
                                        ? "残り" : "不足")
                                + NewsStore.formatYen(
                                        Math.abs(remaining))
                                + (estimated ? " 推" : "");
                        tailColor = remaining >= 0 ? GRAY
                                : Color.rgb(235, 90, 90);
                    } else if (paid) {
                        // Short status: 済 covers 支払い済み /
                        // 入金済み / 出金済み（移動）; the sign
                        // and bank column already say which.
                        tail = estimated ? "済（推）" : "済";
                        tailColor = GRAY;
                    } else if (income) {
                        tail = payment.optBoolean("actual")
                                ? "済"
                                : estimated ? "済（推）"
                                : "予定";
                        tailColor = GRAY;
                    } else {
                        tail = shortPaymentStatus(
                                payment.optString("statusText"));
                        tailColor = GRAY;
                    }
                    // Transfer rows read from their own
                    // bank's side: 出金 on the debit bank,
                    // 入金 on the credit bank. Rows cached
                    // by older versions still carry the
                    // shared entry name （送金 etc.), so
                    // derive the side name at display too.
                    String rowName = transfer
                            ? NewsStore.transferRowName(
                                    payment.optString("name"),
                                    transferIn)
                            : payment.optString("name");
                    root.addView(paymentOneLine(
                            (dateText.isEmpty() ? ""
                                    : dateText + " ")
                                    + shortPaymentName(rowName),
                            (income || transferIn ? "+" : "-")
                                    + NewsStore.formatYen(
                                            payment.optLong(
                                                    "amount", 0)),
                            paid || estimated ? GRAY
                                    : income || transferIn
                                    ? MF_TEAL
                                    : Color.rgb(235, 90, 90),
                            tail, tailColor, paid || estimated,
                            rowName));
                    if (shown < rowTotal) root.addView(divider());
                }
                // 翌月繰越: this bank's month-end balance as
                // a one-line row dated the month's last day,
                // amount unsigned in yellow (2026-12-20).
                // Negative balance reads 不足 instead, with
                // label and signed amount in red
                // (2026-12-21).
                if (end != null) {
                    boolean shortfall = end < 0;
                    int carryColor = shortfall
                            ? Color.rgb(235, 90, 90) : YELLOW;
                    root.addView(paymentOneLine(
                            monthEndText(now, groupIndex)
                                    + (shortfall
                                            ? " 不足"
                                            : " 翌月繰越"),
                            (shortfall ? "-" : "")
                                    + NewsStore.formatYen(
                                            Math.abs(end)),
                            carryColor,
                            "",
                            MF_TEAL,
                            false,
                            shortfall ? "不足" : "翌月繰越",
                            shortfall ? carryColor : INK));
                }
            }
            if (!anyBank) {
                TextView none = tv("なし", 13, GRAY, false);
                none.setPadding(0, dp(4), 0, dp(8));
                root.addView(none);
            }
        }
        return root;
    }

    /**
     * One-line payment row: "12/28 家賃 -¥35,330 残り¥55,714".
     * The right two columns (amount, then 残り/不足/状態)
     * are fixed-width and right-aligned so digits and
     * column starts line up across rows; the tail column's
     * right edge lines up across rows.
     * The name takes the flexible width and ellipsizes
     * first. One item is always exactly one line: no
     * breakdown / explanation second line (user request
     * 2026-12-20).
     */
    private View paymentOneLine(String name, String value,
            int valueColor, String tail, int tailColor,
            boolean dimName) {
        return paymentOneLine(name, value, valueColor, tail,
                tailColor, dimName, name);
    }

    private View paymentOneLine(String name, String value,
            int valueColor, String tail, int tailColor,
            boolean dimName, String iconName) {
        return paymentOneLine(name, value, valueColor, tail,
                tailColor, dimName, iconName,
                dimName ? GRAY : INK);
    }

    private View paymentOneLine(String name, String value,
            int valueColor, String tail, int tailColor,
            boolean dimName, String iconName, int nameColor) {
        LinearLayout line = col();
        line.setPadding(0, dp(6), 0, dp(6));
        LinearLayout top = row();
        LinearLayout.LayoutParams badge = badgeParams();
        badge.rightMargin = dp(5);
        top.addView(serviceBadge(iconName), badge);
        TextView nameView = tv(name, 13.5f, nameColor, false);
        nameView.setSingleLine(true);
        nameView.setEllipsize(
                android.text.TextUtils.TruncateAt.END);
        top.addView(nameView, weight(1f));
        TextView valueView = tv(value, 14, valueColor, true);
        valueView.setSingleLine(true);
        valueView.setGravity(Gravity.END);
        LinearLayout.LayoutParams valueParams =
                new LinearLayout.LayoutParams(dp(76),
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        valueParams.leftMargin = dp(6);
        top.addView(valueView, valueParams);
        // Always present (even when empty, e.g. 翌月繰越)
        // so the amount column never shifts.
        TextView tailView = tv(tail == null ? "" : tail, 12,
                tailColor, false);
        tailView.setSingleLine(true);
        tailView.setGravity(Gravity.END);
        LinearLayout.LayoutParams tailParams =
                new LinearLayout.LayoutParams(dp(80),
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        tailParams.leftMargin = dp(6);
        top.addView(tailView, tailParams);
        line.addView(top);
        return line;
    }

    /** Display name trimmed of redundant qualifiers. */
    static String shortPaymentName(String name) {
        if (name == null) return "";
        return name.replace("（Olive）", "")
                .replace("(Olive)", "").trim();
    }

    /** Short status label for the tail column. */
    static String shortPaymentStatus(String status) {
        if (status == null) return "";
        if (status.contains("推定")
                && status.contains("済")) return "済（推）";
        if (status.contains("済")) return "済";
        if (status.contains("予定")) return "予定";
        return status;
    }

    /** "12/31" for the last day of the group month
     *  (groupIndex 0 = this month, 1 = next month, JST). */
    static String monthStartText(long now, int groupIndex) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(now);
        cal.add(java.util.Calendar.MONTH, groupIndex);
        return (cal.get(java.util.Calendar.MONTH) + 1) + "/1";
    }

    static String monthEndText(long now, int groupIndex) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(now);
        cal.add(java.util.Calendar.MONTH, groupIndex);
        int lastDay = cal.getActualMaximum(
                java.util.Calendar.DAY_OF_MONTH);
        return (cal.get(java.util.Calendar.MONTH) + 1)
                + "/" + lastDay;
    }

    /**
     * Card merchant pie on the ¥30,000 scale (native parity): the
     * denominator is max(30000, total); under budget the unspent
     * remainder is a dark empty track, over budget the slices fill
     * the whole circle in normal proportions.
     */
    private View cardPieChart(JSONArray places, long cardTotal,
            int[] pieColors) {
        final long[] amounts = new long[places.length()];
        for (int i = 0; i < places.length(); i++) {
            JSONObject place = places.optJSONObject(i);
            amounts[i] = place == null
                    ? 0 : Math.max(0, place.optLong("amount", 0));
        }
        final long denominator = Math.max(
                NewsStore.CARD_BUDGET_YEN, cardTotal);
        View pie = new View(this) {
            @Override
            protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
                paint.setStyle(Paint.Style.STROKE);
                float stroke = Math.min(getWidth(), getHeight()) * 0.22f;
                paint.setStrokeWidth(stroke);
                float inset = stroke / 2 + dp(2);
                RectF rect = new RectF(inset, inset,
                        getWidth() - inset, getHeight() - inset);
                paint.setColor(Color.rgb(52, 58, 66));
                canvas.drawArc(rect, 0f, 360f, false, paint);
                float start = -90f;
                for (int i = 0; i < amounts.length; i++) {
                    if (amounts[i] <= 0) continue;
                    float sweep = amounts[i] * 360f / denominator;
                    paint.setColor(pieColors[i]);
                    canvas.drawArc(rect, start, sweep, false, paint);
                    start += sweep;
                }
            }
        };
        pie.setContentDescription("クレカ店名円グラフ");
        return pie;
    }


    /** Donut pie of positive category amounts (MF 資産内訳). */
    private View assetPieChart(JSONArray categories) {
        final long[] amounts = new long[categories.length()];
        long sum = 0;
        for (int i = 0; i < categories.length(); i++) {
            JSONObject category = categories.optJSONObject(i);
            long amount = category == null
                    ? 0 : Math.max(0, category.optLong("amount", 0));
            amounts[i] = amount;
            sum += amount;
        }
        final long total = Math.max(1, sum);
        View pie = new View(this) {
            @Override
            protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
                paint.setStyle(Paint.Style.STROKE);
                float stroke = Math.min(getWidth(), getHeight()) * 0.22f;
                paint.setStrokeWidth(stroke);
                float inset = stroke / 2 + dp(2);
                RectF rect = new RectF(inset, inset,
                        getWidth() - inset, getHeight() - inset);
                float start = -90f;
                int colorIndex = 0;
                for (long amount : amounts) {
                    if (amount <= 0) continue;
                    float sweep = amount * 360f / total;
                    paint.setColor(MF_PIE_COLORS[
                            colorIndex++ % MF_PIE_COLORS.length]);
                    canvas.drawArc(rect, start, sweep, false, paint);
                    start += sweep;
                }
            }
        };
        pie.setContentDescription("資産内訳円グラフ");
        return pie;
    }

    /** 株価/資産 row: name + price on top, meta below full width
     *  so long debt names and payment text never truncate each
     *  other (the old two-column layout clipped 借金 names). */
    // ---------- 天気 (Yahoo!天気-style panel + rain radar) ----------

    private static String weatherTempText(double temp) {
        return Double.isNaN(temp) ? "—"
                : String.format(Locale.JAPAN, "%.0f°", temp);
    }

    /**
     * Freshness label for cached weather: the panel header
     * shows today's date, so a stale cache must say when
     * its data actually came from instead of looking
     * current. Empty when the fetch time is unknown.
     */
    static String weatherFreshnessText(long fetchedAt, long now) {
        if (fetchedAt <= 0) return "";
        long age = Math.max(0, now - fetchedAt);
        String ago = age < 60_000 ? "たった今"
                : age < 3_600_000 ? (age / 60_000) + "分前"
                : age < 86_400_000 ? (age / 3_600_000) + "時間前"
                : (age / 86_400_000) + "日前";
        return "データ "
                + new SimpleDateFormat("M/d HH:mm", Locale.JAPAN)
                        .format(new Date(fetchedAt))
                + "（" + ago + "）";
    }

    static boolean weatherStale(long fetchedAt, long now) {
        return fetchedAt > 0
                && now - fetchedAt > 3L * 60 * 60 * 1000;
    }

    /**
     * Yahoo!天気-equivalent weather pictogram, drawn as flat
     * vector shapes (the emoji glyphs used before rendered as
     * glossy system emoji and looked nothing like Yahoo's):
     * orange sun disc with triangular rays, white/gray cloud,
     * sun-or-moon behind cloud, blue slanted rain drops, snow
     * flakes, yellow lightning bolt, fog lines. Night variants
     * swap the sun for a crescent moon, like Yahoo!天気.
     */
    private final class WeatherIconView extends View {
        private final int code;
        private final boolean night;
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

        WeatherIconView(int code, boolean night) {
            super(MainActivity.this);
            this.code = code;
            this.night = night;
            setContentDescription(NewsStore.weatherCodeLabel(code));
        }

        private void sun(Canvas c, float cx, float cy, float r) {
            // Triangular rays first, disc on top (Yahoo style).
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(Color.rgb(247, 168, 0));
            Path ray = new Path();
            for (int i = 0; i < 8; i++) {
                double a = Math.PI * i / 4;
                double spread = 0.30;
                float x1 = cx + (float) (Math.cos(a - spread)
                        * r * 1.18);
                float y1 = cy + (float) (Math.sin(a - spread)
                        * r * 1.18);
                float x2 = cx + (float) (Math.cos(a + spread)
                        * r * 1.18);
                float y2 = cy + (float) (Math.sin(a + spread)
                        * r * 1.18);
                float xt = cx + (float) (Math.cos(a) * r * 1.72);
                float yt = cy + (float) (Math.sin(a) * r * 1.72);
                ray.reset();
                ray.moveTo(x1, y1);
                ray.lineTo(xt, yt);
                ray.lineTo(x2, y2);
                ray.close();
                c.drawPath(ray, paint);
            }
            paint.setColor(Color.rgb(255, 190, 0));
            c.drawCircle(cx, cy, r, paint);
            paint.setColor(Color.rgb(255, 205, 45));
            c.drawCircle(cx, cy, r * 0.82f, paint);
        }

        private void moon(Canvas c, float cx, float cy, float r) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(Color.rgb(255, 213, 79));
            Path crescent = new Path();
            crescent.addCircle(cx, cy, r, Path.Direction.CW);
            Path cut = new Path();
            cut.addCircle(cx + r * 0.55f, cy - r * 0.35f,
                    r * 0.85f, Path.Direction.CW);
            crescent.op(cut, Path.Op.DIFFERENCE);
            c.drawPath(crescent, paint);
        }

        private void cloud(Canvas c, float cx, float cy, float w,
                int color) {
            // Flat-bottom cloud from three lobes, Yahoo style.
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(color);
            float h = w * 0.58f;
            Path p = new Path();
            p.moveTo(cx - w / 2, cy + h / 2);
            p.arcTo(new RectF(cx - w / 2, cy - h * 0.15f,
                    cx - w * 0.05f, cy + h / 2), 180, 180);
            p.arcTo(new RectF(cx - w * 0.38f, cy - h / 2,
                    cx + w * 0.30f, cy + h * 0.42f), 180, 180);
            p.arcTo(new RectF(cx + w * 0.08f, cy - h * 0.22f,
                    cx + w / 2, cy + h / 2), 180, 180);
            p.close();
            c.drawPath(p, paint);
            // Soft shade along the flat bottom.
            paint.setColor(Color.argb(38, 90, 110, 140));
            c.drawRect(cx - w / 2, cy + h * 0.34f, cx + w / 2,
                    cy + h / 2, paint);
        }

        private void drops(Canvas c, float cx, float top,
                float unit, int count) {
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeWidth(unit * 0.16f);
            paint.setColor(Color.rgb(40, 140, 240));
            float[] xs = count == 1
                    ? new float[]{0}
                    : count == 2
                            ? new float[]{-0.42f, 0.42f}
                            : new float[]{-0.72f, 0, 0.72f};
            for (float x : xs) {
                c.drawLine(cx + x * unit, top,
                        cx + x * unit - unit * 0.22f,
                        top + unit * 0.62f, paint);
            }
        }

        private void flakes(Canvas c, float cx, float top,
                float unit, int count) {
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeWidth(unit * 0.11f);
            paint.setColor(Color.rgb(150, 205, 250));
            float[] xs = count == 2
                    ? new float[]{-0.45f, 0.45f}
                    : new float[]{-0.75f, 0, 0.75f};
            for (float x : xs) {
                float fx = cx + x * unit;
                float fy = top + unit * 0.3f;
                float r = unit * 0.30f;
                for (int i = 0; i < 3; i++) {
                    double a = Math.PI * i / 3;
                    c.drawLine(fx - (float) Math.cos(a) * r,
                            fy - (float) Math.sin(a) * r,
                            fx + (float) Math.cos(a) * r,
                            fy + (float) Math.sin(a) * r, paint);
                }
            }
        }

        private void bolt(Canvas c, float cx, float top,
                float unit) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(Color.rgb(255, 193, 7));
            Path p = new Path();
            p.moveTo(cx + unit * 0.28f, top);
            p.lineTo(cx - unit * 0.38f, top + unit * 0.85f);
            p.lineTo(cx - unit * 0.02f, top + unit * 0.85f);
            p.lineTo(cx - unit * 0.28f, top + unit * 1.55f);
            p.lineTo(cx + unit * 0.48f, top + unit * 0.62f);
            p.lineTo(cx + unit * 0.08f, top + unit * 0.62f);
            p.close();
            c.drawPath(p, paint);
        }

        @Override protected void onDraw(Canvas c) {
            super.onDraw(c);
            float w = getWidth();
            float h = getHeight();
            float u = Math.min(w, h) / 2f;
            float cx = w / 2f;
            float cy = h / 2f;
            int cloudWhite = Color.rgb(245, 248, 252);
            int cloudGray = Color.rgb(196, 205, 216);
            if (code == 0 || code == 1) {
                if (night) moon(c, cx, cy, u * 0.62f);
                else sun(c, cx, cy, u * 0.52f);
            } else if (code == 2) {
                if (night) moon(c, cx - u * 0.42f, cy - u * 0.42f,
                        u * 0.42f);
                else sun(c, cx - u * 0.42f, cy - u * 0.42f,
                        u * 0.36f);
                cloud(c, cx + u * 0.16f, cy + u * 0.30f,
                        u * 1.45f, cloudWhite);
            } else if (code == 45 || code == 48) {
                cloud(c, cx, cy - u * 0.28f, u * 1.5f, cloudGray);
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeCap(Paint.Cap.ROUND);
                paint.setStrokeWidth(u * 0.13f);
                paint.setColor(Color.rgb(160, 175, 195));
                for (int i = 0; i < 3; i++) {
                    float y = cy + u * (0.28f + i * 0.34f);
                    float inset = (i % 2) * u * 0.22f;
                    c.drawLine(cx - u * 0.72f + inset, y,
                            cx + u * 0.72f - inset, y, paint);
                }
            } else if (code >= 95) {
                cloud(c, cx, cy - u * 0.38f, u * 1.55f, cloudGray);
                bolt(c, cx, cy + u * 0.02f, u * 0.52f);
                if (code >= 96) {
                    paint.setStyle(Paint.Style.FILL);
                    paint.setColor(Color.rgb(150, 205, 250));
                    c.drawCircle(cx - u * 0.62f, cy + u * 0.55f,
                            u * 0.13f, paint);
                    c.drawCircle(cx + u * 0.66f, cy + u * 0.72f,
                            u * 0.13f, paint);
                }
            } else if ((code >= 71 && code <= 77)
                    || code == 85 || code == 86) {
                cloud(c, cx, cy - u * 0.38f, u * 1.55f, cloudWhite);
                flakes(c, cx, cy + u * 0.22f, u * 0.62f,
                        code == 71 || code == 85 ? 2 : 3);
            } else if (code >= 51) {
                cloud(c, cx, cy - u * 0.38f, u * 1.55f,
                        code >= 63 ? cloudGray : cloudWhite);
                int count = code == 51 || code == 61 || code == 80
                        ? 1 : code == 53 || code == 63 || code == 81
                                ? 2 : 3;
                drops(c, cx, cy + u * 0.24f, u * 0.62f, count);
            } else {
                // 曇り: back lobe darker, front cloud white.
                cloud(c, cx - u * 0.30f, cy - u * 0.34f,
                        u * 1.15f, cloudGray);
                cloud(c, cx + u * 0.14f, cy + u * 0.22f,
                        u * 1.55f, cloudWhite);
            }
        }
    }

    private WeatherIconView weatherIcon(int code, boolean night,
            int sizeDp) {
        WeatherIconView icon = new WeatherIconView(code, night);
        icon.setLayoutParams(new LinearLayout.LayoutParams(
                dp(sizeDp), dp(sizeDp)));
        return icon;
    }

    private static boolean weatherNight(JSONObject entry,
            int hour) {
        int isDay = entry == null ? -1 : entry.optInt("isDay", -1);
        if (isDay >= 0) return isDay == 0;
        return hour < 5 || hour >= 18;
    }

    /** Translucent stat chip for the header (湿度/風/降水確率). */
    private View weatherStatChip(String label, String value) {
        LinearLayout chip = col();
        chip.setGravity(Gravity.CENTER);
        chip.setPadding(dp(6), dp(7), dp(6), dp(7));
        chip.setBackground(rounded(Color.argb(46, 255, 255, 255),
                10));
        TextView labelView = tv(label, 10,
                Color.argb(210, 255, 255, 255), false);
        labelView.setGravity(Gravity.CENTER);
        chip.addView(labelView);
        TextView valueView = tv(value, 15, Color.WHITE, true);
        valueView.setGravity(Gravity.CENTER);
        chip.addView(valueView);
        LinearLayout.LayoutParams params = weight(1f);
        params.leftMargin = dp(4);
        params.rightMargin = dp(4);
        chip.setLayoutParams(params);
        return chip;
    }

    /**
     * Yahoo!天気-style panel: sky-gradient header (place, date,
     * pictogram, big temperature, high/low, stat chips), then a
     * horizontally sliding 1-hour strip, then the 週間天気 rows.
     */
    private View weatherPanelRow(JSONObject article) {
        LinearLayout card = col();
        card.setPadding(dp(12), dp(12), dp(12), dp(4));
        int code = article.optInt("weatherCode", 3);
        java.util.Calendar now = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        boolean night = article.optInt("weatherIsDay", -1) >= 0
                ? article.optInt("weatherIsDay") == 0
                : now.get(java.util.Calendar.HOUR_OF_DAY) < 5
                        || now.get(java.util.Calendar.HOUR_OF_DAY)
                                >= 18;

        LinearLayout header = col();
        header.setPadding(dp(16), dp(14), dp(16), dp(14));
        int[] sky = night
                ? new int[]{Color.rgb(18, 32, 72),
                        Color.rgb(38, 64, 120)}
                : code >= 51 && code < 95
                        ? new int[]{Color.rgb(70, 105, 140),
                                Color.rgb(45, 75, 110)}
                        : code == 3 || code == 45 || code == 48
                                ? new int[]{Color.rgb(95, 125, 155),
                                        Color.rgb(65, 95, 130)}
                                : new int[]{Color.rgb(0, 145, 235),
                                        Color.rgb(0, 95, 195)};
        header.setBackground(new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM, sky) {{
            setCornerRadius(dp(16));
        }});
        LinearLayout placeRow = row();
        TextView place = tv(article.optString("weatherPlace",
                "天気"), 16, Color.WHITE, true);
        placeRow.addView(place, weight(1f));
        String[] weekdays = {"日", "月", "火", "水", "木", "金",
                "土"};
        TextView date = tv(String.format(Locale.JAPAN,
                "%d月%d日（%s）", now.get(java.util.Calendar.MONTH)
                        + 1,
                now.get(java.util.Calendar.DAY_OF_MONTH),
                weekdays[now.get(
                        java.util.Calendar.DAY_OF_WEEK) - 1]),
                13, Color.argb(220, 255, 255, 255), false);
        placeRow.addView(date);
        header.addView(placeRow);
        long weatherFetchedAt = article.optLong("fetchedAt", 0);
        String freshness = weatherFreshnessText(
                weatherFetchedAt, System.currentTimeMillis());
        if (!freshness.isEmpty()) {
            TextView freshnessView = tv(freshness, 11,
                    weatherStale(weatherFetchedAt,
                            System.currentTimeMillis())
                            ? Color.rgb(255, 205, 120)
                            : Color.argb(190, 255, 255, 255),
                    false);
            freshnessView.setPadding(0, dp(2), 0, 0);
            header.addView(freshnessView);
        }

        LinearLayout nowRow = row();
        nowRow.setGravity(Gravity.CENTER_VERTICAL);
        nowRow.setPadding(0, dp(6), 0, dp(2));
        nowRow.addView(weatherIcon(code, night, 84));
        LinearLayout tempCol = col();
        tempCol.setPadding(dp(8), 0, 0, 0);
        TextView condition = tv(NewsStore.weatherCodeLabel(code),
                17, Color.WHITE, true);
        tempCol.addView(condition);
        TextView temp = tv(weatherTempText(
                article.optDouble("weatherTemp", Double.NaN))
                + "C", 52, Color.WHITE, true);
        temp.setIncludeFontPadding(false);
        tempCol.addView(temp);
        nowRow.addView(tempCol, weight(1f));
        LinearLayout side = col();
        side.setGravity(Gravity.END);
        double max = article.optDouble("weatherMax", Double.NaN);
        double min = article.optDouble("weatherMin", Double.NaN);
        TextView high = tv("最高 " + weatherTempText(max), 16,
                Color.rgb(255, 170, 150), true);
        high.setGravity(Gravity.END);
        side.addView(high);
        TextView low = tv("最低 " + weatherTempText(min), 16,
                Color.rgb(165, 215, 255), true);
        low.setGravity(Gravity.END);
        side.addView(low);
        nowRow.addView(side);
        header.addView(nowRow);

        LinearLayout chips = row();
        chips.setPadding(dp(-4), dp(8), dp(-4), 0);
        int humidity = article.optInt("weatherHumidity", -1);
        double wind = article.optDouble("weatherWind", Double.NaN);
        int popMax = article.optInt("weatherPopMax", -1);
        chips.addView(weatherStatChip("湿度",
                humidity < 0 ? "—" : humidity + "%"));
        chips.addView(weatherStatChip("風速",
                Double.isNaN(wind) ? "—" : String.format(
                        Locale.JAPAN, "%.0f km/h", wind)));
        chips.addView(weatherStatChip(article.optString(
                "weatherPopLabel", "降水確率（今日最大）"),
                popMax < 0 ? "—" : popMax + "%"));
        header.addView(chips);
        card.addView(header);

        // 1時間ごとの天気 strip card.
        LinearLayout stripCard = col();
        stripCard.setPadding(dp(12), dp(12), dp(12), dp(10));
        stripCard.setBackground(rounded(BG2, 16));
        LinearLayout.LayoutParams stripParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        stripParams.topMargin = dp(10);
        stripCard.setLayoutParams(stripParams);
        LinearLayout stripTitleRow = row();
        stripTitleRow.addView(tv("1時間ごとの天気", 15, INK, true),
                weight(1f));
        JSONArray stripHours = article.optJSONArray(
                "weatherHourly");
        stripTitleRow.addView(tv((stripHours == null ? 24
                : stripHours.length()) + "時間",
                11, FAINT, false));
        stripCard.addView(stripTitleRow);
        LinearLayout strip = row();
        strip.setGravity(Gravity.TOP);
        strip.setPadding(0, dp(8), 0, 0);
        JSONArray hourly = article.optJSONArray("weatherHourly");
        String lastDay = "";
        if (hourly != null) {
            for (int i = 0; i < hourly.length(); i++) {
                JSONObject entry = hourly.optJSONObject(i);
                if (entry == null) continue;
                LinearLayout column = col();
                column.setGravity(Gravity.CENTER_HORIZONTAL);
                column.setPadding(dp(2), dp(7), dp(2), dp(7));
                if (i == 0) {
                    column.setBackground(rounded(
                            Color.argb(52, 84, 150, 235), 12));
                }
                String day = entry.optString("day");
                TextView dayView = tv(day.equals(lastDay) ? " "
                        : day, 10, FAINT, false);
                dayView.setGravity(Gravity.CENTER);
                column.addView(dayView);
                lastDay = day;
                int hourValue = entry.optInt("hour");
                TextView hour = tv(i == 0 ? "現在"
                        : hourValue + "時",
                        12, i == 0 ? BLUE : GRAY, i == 0);
                hour.setGravity(Gravity.CENTER);
                column.addView(hour);
                int entryCode = entry.optInt("code", 3);
                LinearLayout.LayoutParams iconParams =
                        new LinearLayout.LayoutParams(dp(38), dp(38));
                iconParams.topMargin = dp(3);
                iconParams.bottomMargin = dp(1);
                WeatherIconView icon = weatherIcon(entryCode,
                        weatherNight(entry, hourValue), 38);
                icon.setLayoutParams(iconParams);
                column.addView(icon);
                TextView entryTemp = tv(weatherTempText(
                        entry.optDouble("temp", Double.NaN)),
                        15, INK, true);
                entryTemp.setGravity(Gravity.CENTER);
                column.addView(entryTemp);
                int pop = entry.optInt("pop", -1);
                FrameLayout barArea = new FrameLayout(this);
                View track = new View(this);
                track.setBackground(rounded(BORDER, 2));
                barArea.addView(track, new FrameLayout.LayoutParams(
                        dp(30), dp(4), Gravity.BOTTOM));
                if (pop > 0) {
                    View fill = new View(this);
                    fill.setBackground(rounded(BLUE, 2));
                    barArea.addView(fill,
                            new FrameLayout.LayoutParams(
                                    Math.max(dp(3),
                                            dp(30) * pop / 100),
                                    dp(4), Gravity.BOTTOM));
                }
                LinearLayout.LayoutParams barParams =
                        new LinearLayout.LayoutParams(dp(30), dp(10));
                column.addView(barArea, barParams);
                TextView popView = tv(pop < 0 ? "—" : pop + "%",
                        11, pop >= 50 ? BLUE : GRAY, pop >= 50);
                popView.setGravity(Gravity.CENTER);
                column.addView(popView);
                strip.addView(column, new LinearLayout.LayoutParams(
                        dp(56), ViewGroup.LayoutParams.WRAP_CONTENT));
            }
        }
        HorizontalScrollView scroll = new HorizontalScrollView(this);
        scroll.setHorizontalScrollBarEnabled(false);
        scroll.addView(strip);
        stripCard.addView(scroll);
        card.addView(stripCard);

        // 週間天気 (present once a fresh fetch lands).
        JSONArray daily = article.optJSONArray("weatherDaily");
        if (daily != null && daily.length() > 0) {
            card.addView(weatherWeeklyCard(daily, now));
        }
        TextView credit = tv("データ: " + article.optString(
                "weatherSourceLabel", "Open-Meteo"),
                10, FAINT, false);
        credit.setPadding(dp(4), dp(8), 0, 0);
        card.addView(credit);
        return card;
    }

    /** 週間天気 rows with a temperature-range bar per day. */
    private View weatherWeeklyCard(JSONArray daily,
            java.util.Calendar now) {
        LinearLayout weekCard = col();
        weekCard.setPadding(dp(14), dp(12), dp(14), dp(8));
        weekCard.setBackground(rounded(BG2, 16));
        LinearLayout.LayoutParams params =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(10);
        weekCard.setLayoutParams(params);
        weekCard.addView(tv("週間天気", 15, INK, true));
        double weekMin = Double.MAX_VALUE;
        double weekMax = -Double.MAX_VALUE;
        for (int i = 0; i < daily.length(); i++) {
            JSONObject day = daily.optJSONObject(i);
            if (day == null) continue;
            weekMin = Math.min(weekMin, day.optDouble("min",
                    Double.MAX_VALUE));
            weekMax = Math.max(weekMax, day.optDouble("max",
                    -Double.MAX_VALUE));
        }
        String[] weekdays = {"日", "月", "火", "水", "木", "金",
                "土"};
        for (int i = 0; i < daily.length(); i++) {
            JSONObject day = daily.optJSONObject(i);
            if (day == null) continue;
            if (i > 0) {
                View divider = new View(this);
                divider.setBackgroundColor(BORDER);
                weekCard.addView(divider,
                        new LinearLayout.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                dp(1)));
            }
            LinearLayout rowView = row();
            rowView.setGravity(Gravity.CENTER_VERTICAL);
            rowView.setPadding(0, dp(6), 0, dp(6));
            java.util.Calendar cal = (java.util.Calendar)
                    now.clone();
            cal.add(java.util.Calendar.DAY_OF_MONTH, i);
            String label = i == 0 ? "今日"
                    : i == 1 ? "明日"
                            : String.format(Locale.JAPAN, "%d/%d",
                                    cal.get(java.util.Calendar.MONTH)
                                            + 1,
                                    cal.get(java.util.Calendar
                                            .DAY_OF_MONTH));
            int dow = cal.get(java.util.Calendar.DAY_OF_WEEK);
            TextView dayLabel = tv(label + "（"
                    + weekdays[dow - 1] + "）", 13,
                    dow == 1 ? Color.rgb(240, 110, 110)
                            : dow == 7 ? BLUE : INK, i == 0);
            rowView.addView(dayLabel, new LinearLayout.LayoutParams(
                    dp(76), ViewGroup.LayoutParams.WRAP_CONTENT));
            int dayCode = day.optInt("code", 3);
            rowView.addView(weatherIcon(dayCode, false, 34));
            TextView condition = tv(
                    NewsStore.weatherCodeLabel(dayCode), 12, GRAY,
                    false);
            condition.setMaxLines(1);
            condition.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams condParams = weight(1f);
            condParams.leftMargin = dp(6);
            rowView.addView(condition, condParams);
            int pop = day.optInt("pop", -1);
            TextView popView = tv(pop < 0 ? "" : pop + "%", 12,
                    BLUE, false);
            popView.setGravity(Gravity.END);
            rowView.addView(popView, new LinearLayout.LayoutParams(
                    dp(40), ViewGroup.LayoutParams.WRAP_CONTENT));
            double min = day.optDouble("min", Double.NaN);
            double max = day.optDouble("max", Double.NaN);
            TextView minView = tv(weatherTempText(min), 14,
                    BLUE, true);
            minView.setGravity(Gravity.END);
            rowView.addView(minView, new LinearLayout.LayoutParams(
                    dp(36), ViewGroup.LayoutParams.WRAP_CONTENT));
            // Range bar scaled to the week's extremes.
            FrameLayout range = new FrameLayout(this);
            View track = new View(this);
            track.setBackground(rounded(BORDER, 3));
            range.addView(track, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, dp(5),
                    Gravity.CENTER_VERTICAL));
            if (!Double.isNaN(min) && !Double.isNaN(max)
                    && weekMax > weekMin) {
                View fill = new View(this);
                fill.setBackground(new GradientDrawable(
                        GradientDrawable.Orientation.LEFT_RIGHT,
                        new int[]{BLUE, ORANGE}) {{
                    setCornerRadius(dp(3));
                }});
                FrameLayout.LayoutParams fillParams =
                        new FrameLayout.LayoutParams(dp(10), dp(5),
                                Gravity.CENTER_VERTICAL);
                // Width/margin resolved after layout via weight
                // trick: use fractional padding instead.
                fillParams.width = dp(52);
                range.addView(fill, fillParams);
                final double fMin = min;
                final double fMax = max;
                final double fWeekMin = weekMin;
                final double fWeekMax = weekMax;
                range.post(() -> {
                    int width = range.getWidth();
                    if (width <= 0) return;
                    double span = fWeekMax - fWeekMin;
                    int left = (int) (width
                            * (fMin - fWeekMin) / span);
                    int right = (int) (width
                            * (fMax - fWeekMin) / span);
                    FrameLayout.LayoutParams lp =
                            (FrameLayout.LayoutParams)
                                    fill.getLayoutParams();
                    lp.leftMargin = left;
                    lp.width = Math.max(dp(8), right - left);
                    fill.setLayoutParams(lp);
                });
            }
            LinearLayout.LayoutParams rangeParams =
                    new LinearLayout.LayoutParams(dp(52), dp(18));
            rangeParams.leftMargin = dp(6);
            rangeParams.rightMargin = dp(6);
            rowView.addView(range, rangeParams);
            TextView maxView = tv(weatherTempText(max), 14,
                    Color.rgb(240, 110, 110), true);
            maxView.setGravity(Gravity.END);
            rowView.addView(maxView, new LinearLayout.LayoutParams(
                    dp(36), ViewGroup.LayoutParams.WRAP_CONTENT));
            weekCard.addView(rowView);
        }
        return weekCard;
    }

    /** Rain radar below the hourly strip (JMA nowcast over GSI). */
    private View weatherRadarRow(JSONObject article) {
        LinearLayout outer = col();
        outer.setPadding(dp(12), dp(6), dp(12), dp(16));
        LinearLayout card = col();
        card.setPadding(dp(14), dp(12), dp(14), dp(12));
        card.setBackground(rounded(BG2, 16));
        LinearLayout titleRow = row();
        titleRow.setGravity(Gravity.CENTER_VERTICAL);
        titleRow.addView(tv("雨雲レーダー", 15, INK, true),
                weight(1f));
        titleRow.addView(tv(article.optString("weatherRadarTime")
                + " 時点", 12, GRAY, false));
        card.addView(titleRow);
        ImageView image = new ImageView(this);
        if (bindImageAsync(image, article, 1080,
                ImageView.ScaleType.FIT_CENTER)) {
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
            image.setAdjustViewBounds(true);
            image.setContentDescription("雨雲レーダー");
            image.setOutlineProvider(
                    new android.view.ViewOutlineProvider() {
                        @Override public void getOutline(View view,
                                android.graphics.Outline outline) {
                            outline.setRoundRect(0, 0,
                                    view.getWidth(),
                                    view.getHeight(), dp(10));
                        }
                    });
            image.setClipToOutline(true);
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            params.topMargin = dp(10);
            card.addView(image, params);
        } else {
            TextView missing = tv("レーダー画像を取得できませんでした",
                    13, GRAY, false);
            missing.setPadding(0, dp(12), 0, dp(12));
            card.addView(missing);
        }
        // Intensity legend (mm/h), JMA nowcast color scale.
        LinearLayout legend = row();
        legend.setPadding(0, dp(10), 0, 0);
        int[] colors = {
            Color.rgb(160, 210, 255), Color.rgb(80, 160, 255),
            Color.rgb(40, 200, 120), Color.rgb(250, 220, 60),
            Color.rgb(250, 140, 40), Color.rgb(240, 60, 60),
            Color.rgb(180, 40, 160),
        };
        String[] labels = {"1", "5", "10", "20", "30", "50", "80+"};
        for (int i = 0; i < colors.length; i++) {
            LinearLayout cell = col();
            cell.setGravity(Gravity.CENTER_HORIZONTAL);
            View swatch = new View(this);
            swatch.setBackgroundColor(colors[i]);
            cell.addView(swatch, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, dp(8)));
            TextView label = tv(labels[i], 10, GRAY, false);
            label.setGravity(Gravity.CENTER);
            cell.addView(label);
            legend.addView(cell, weight(1f));
        }
        card.addView(legend);
        TextView unit = tv("降水の強さ（mm/h）　赤丸: "
                + "現在地／既定地点", 10, FAINT, false);
        unit.setPadding(0, dp(4), 0, 0);
        card.addView(unit);
        TextView credit = tv("データ: 気象庁（降水ナウキャスト）"
                + "／地図: 国土地理院", 10, FAINT, false);
        card.addView(credit);
        outer.addView(card);
        return outer;
    }

    private View marketRow(JSONObject article) {
        LinearLayout row = col();
        row.setPadding(dp(16), dp(12), dp(16), dp(12));
        row.setBackgroundColor(BG);
        LinearLayout top = row();
        TextView name = tv(article.optString("marketName",
                article.optString("title")), 16, INK, true);
        name.setMaxLines(2);
        name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        top.addView(name, weight(1f));
        // 株価 category lives under 資産 but its rows are market
        // rows (funds + instruments): they keep the sparkline and
        // red-up/blue-down coloring, unlike asset/liability rows.
        boolean assetRow = "資産".equals(NewsStore.sourceOfKey(
                        article.optString("category")))
                && !"資産:株価".equals(
                        article.optString("category"))
                && !article.optBoolean("marketFund");
        boolean liability = assetRow
                && article.optString("marketPrice").startsWith("-");
        TextView price = tv(article.optString("marketPrice"),
                20, liability ? Color.rgb(235, 90, 90) : INK, true);
        price.setGravity(Gravity.END);
        price.setSingleLine(true);
        LinearLayout.LayoutParams priceParams = wrap();
        priceParams.leftMargin = dp(12);
        top.addView(price, priceParams);
        row.addView(top);
        LinearLayout meta = row();
        meta.setPadding(0, dp(2), 0, 0);
        TextView date = tv(dateText(article), 12, GRAY, false);
        date.setSingleLine(true);
        meta.addView(date, wrap());
        meta.addView(spacer());
        boolean up = article.optBoolean("marketUp", true);
        int color = up ? Color.rgb(235, 90, 90) : BLUE;
        // Asset meta (区分・今月支払) is information, not a price
        // move: assets blue, liabilities red, instead of the
        // red-up/blue-down market coloring.
        TextView change = tv(article.optString("marketChange"),
                12, assetRow
                        ? (liability
                                ? Color.rgb(235, 90, 90) : BLUE)
                        : color, true);
        change.setMaxLines(2);
        change.setEllipsize(android.text.TextUtils.TruncateAt.END);
        change.setGravity(Gravity.END);
        meta.addView(change, weight(1f));
        String weekPct = article.optString("marketWeekPct");
        if (!weekPct.isEmpty()) {
            int weekColor = article.optBoolean("marketWeekUp", true)
                    ? Color.rgb(235, 90, 90) : BLUE;
            TextView week = tv("週 " + weekPct, 12, weekColor, true);
            week.setSingleLine(true);
            LinearLayout.LayoutParams weekParams = wrap();
            weekParams.leftMargin = dp(8);
            meta.addView(week, weekParams);
        }
        row.addView(meta);
        View spark = marketChart(article, false);
        if (spark != null && !assetRow) {
            LinearLayout.LayoutParams sparkParams =
                    new LinearLayout.LayoutParams(dp(120), dp(30));
            sparkParams.topMargin = dp(6);
            row.addView(spark, sparkParams);
            String ended = marketEndedText(article);
            if (!ended.isEmpty()) {
                TextView endedView = tv(ended, 10, FAINT, false);
                endedView.setSingleLine(true);
                row.addView(endedView);
            }
        }
        return row;
    }


    /** "15:30 終了" when the last bar stops well before the
     *  chart window's right edge (cash/VIX close); "" otherwise.
     *  Includes the date when it ended on an earlier day. */
    private String marketEndedText(JSONObject article) {
        long end = article.optLong("marketChartEnd", 0);
        long last = article.optLong("marketLastBar", 0);
        if (end <= 0 || last <= 0 || end - last < 20L * 60 * 1000) {
            return "";
        }
        return marketTimeText(last, end) + " 終了";
    }

    private String marketTimeText(long ms, long refMs) {
        java.util.Calendar cal = java.util.Calendar.getInstance();
        cal.setTimeInMillis(ms);
        java.util.Calendar ref = java.util.Calendar.getInstance();
        ref.setTimeInMillis(refMs);
        boolean sameDay = cal.get(java.util.Calendar.YEAR)
                        == ref.get(java.util.Calendar.YEAR)
                && cal.get(java.util.Calendar.DAY_OF_YEAR)
                        == ref.get(java.util.Calendar.DAY_OF_YEAR);
        return new java.text.SimpleDateFormat(
                sameDay ? "H:mm" : "M/d H:mm", java.util.Locale.JAPAN)
                .format(new java.util.Date(ms));
    }

    /**
     * 株価 chart on a FIXED last-24h axis: left edge = 24h before
     * the fetch time, right edge = fetch time ("now" at refresh),
     * regardless of when the instrument actually traded. Where
     * trading stopped mid-window (cash index / VIX close, lunch,
     * overnight), the line breaks, the gap is shaded, a dashed
     * flat line carries the last close to the right edge, and
     * detail mode labels the end time. Falls back to the legacy
     * 1-month daily series for cache from older versions.
     */
    private View marketChart(JSONObject article, boolean detail) {
        JSONArray times = article == null ? null
                : article.optJSONArray("marketDayTimes");
        JSONArray valuesArr = article == null ? null
                : article.optJSONArray("marketDayValues");
        long endMs = article == null ? 0
                : article.optLong("marketChartEnd", 0);
        if (times == null || valuesArr == null || endMs <= 0
                || (times.length() == 0
                        && article.optDouble("marketDayPrevValue", 0)
                                <= 0)) {
            return legacyMarketChart(article, detail);
        }
        final long end = endMs;
        final long from = end - 24L * 60 * 60 * 1000;
        final int n = Math.min(times.length(), valuesArr.length());
        final long[] barTimes = new long[n];
        final double[] values = new double[n];
        double min = Double.MAX_VALUE;
        double max = -Double.MAX_VALUE;
        for (int i = 0; i < n; i++) {
            barTimes[i] = times.optLong(i, from);
            values[i] = valuesArr.optDouble(i, 0);
            min = Math.min(min, values[i]);
            max = Math.max(max, values[i]);
        }
        final double prevValue =
                article.optDouble("marketDayPrevValue", 0);
        if (prevValue > 0) {
            min = Math.min(min, prevValue);
            max = Math.max(max, prevValue);
        }
        if (max <= min) max = min + 1;
        final double lo = min;
        final double hi = max;
        final long lastBar = article.optLong("marketLastBar", 0);
        final int decimals = article.optInt("marketDecimals", 0);
        double firstValue = n > 0 ? values[0] : prevValue;
        double lastValue = n > 0 ? values[n - 1] : prevValue;
        final int lineColor = lastValue >= firstValue
                ? Color.rgb(235, 90, 90) : BLUE;
        final String endedText = marketEndedText(article);
        View chart = new View(this) {
            @Override protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                float w = getWidth();
                float h = getHeight();
                float padX = dp(2);
                float padTop = detail ? dp(16) : dp(3);
                float padBottom = detail ? dp(18) : dp(3);
                float plotW = w - padX * 2;
                float plotH = h - padTop - padBottom;
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
                java.util.function.LongFunction<Float> xOf =
                        t -> padX + plotW * (t - from) / (end - from);
                java.util.function.DoubleFunction<Float> yOf =
                        v -> padTop + (float) ((hi - v) / (hi - lo))
                                * plotH;
                // Gridlines: horizontal (detail) + 6h verticals.
                paint.setColor(BORDER);
                paint.setStrokeWidth(1f);
                if (detail) {
                    for (int i = 0; i <= 2; i++) {
                        float y = padTop + plotH * i / 2f;
                        canvas.drawLine(padX, y, w - padX, y, paint);
                    }
                }
                for (int i = 0; i <= 4; i++) {
                    float x = padX + plotW * i / 4f;
                    canvas.drawLine(x, padTop, x, padTop + plotH,
                            paint);
                }
                // Shade non-trading gaps: before the first bar
                // (carried from the pre-window close) and after
                // the last bar until "now".
                paint.setStyle(Paint.Style.FILL);
                paint.setColor(Color.argb(36, 154, 163, 175));
                float firstX = n > 0 ? xOf.apply(barTimes[0]) : padX;
                if (firstX > padX + 1) {
                    canvas.drawRect(padX, padTop, firstX,
                            padTop + plotH, paint);
                }
                float lastX = n > 0 ? xOf.apply(barTimes[n - 1])
                        : padX;
                if (lastX < w - padX - 1) {
                    canvas.drawRect(lastX, padTop, w - padX,
                            padTop + plotH, paint);
                }
                // Line segments, broken across >45min gaps
                // (lunch / overnight / weekend).
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(dp(2));
                paint.setStrokeJoin(Paint.Join.ROUND);
                paint.setColor(lineColor);
                Path segment = new Path();
                boolean open = false;
                for (int i = 0; i < n; i++) {
                    float x = xOf.apply(barTimes[i]);
                    float y = yOf.apply(values[i]);
                    if (!open || barTimes[i] - barTimes[i - 1]
                            > 45L * 60 * 1000) {
                        if (open) canvas.drawPath(segment, paint);
                        segment = new Path();
                        segment.moveTo(x, y);
                        open = true;
                    } else {
                        segment.lineTo(x, y);
                    }
                }
                if (open) canvas.drawPath(segment, paint);
                // Dashed flat carry: pre-window close to the first
                // bar, and last close from the end of trading to
                // the right edge ("now").
                paint.setStrokeWidth(dp(1));
                paint.setPathEffect(new android.graphics.DashPathEffect(
                        new float[]{dp(4), dp(3)}, 0));
                if (prevValue > 0 && firstX > padX + 1) {
                    float y = yOf.apply(prevValue);
                    canvas.drawLine(padX, y, firstX, y, paint);
                }
                if (lastX < w - padX - 1) {
                    float y = yOf.apply(lastValue);
                    canvas.drawLine(lastX, y, w - padX, y, paint);
                }
                paint.setPathEffect(null);
                // End-of-trading dot.
                paint.setStyle(Paint.Style.FILL);
                paint.setColor(lineColor);
                canvas.drawCircle(lastX, yOf.apply(lastValue),
                        dp(2), paint);
                if (detail) {
                    paint.setColor(GRAY);
                    paint.setTextSize(dp(11));
                    canvas.drawText(NewsStore.formatMarketValue(hi,
                            decimals), padX, dp(12), paint);
                    canvas.drawText(NewsStore.formatMarketValue(lo,
                            decimals), padX, padTop + plotH - dp(2),
                            paint);
                    // Time axis: -24h, -18h, -12h, -6h, now.
                    paint.setColor(FAINT);
                    for (int i = 0; i <= 4; i++) {
                        long t = from + (end - from) * i / 4;
                        String label = i == 4 ? "現在"
                                : marketTimeText(t, end);
                        float tw = paint.measureText(label);
                        float x = padX + plotW * i / 4f - tw / 2;
                        x = Math.max(padX,
                                Math.min(x, w - padX - tw));
                        canvas.drawText(label, x, h - dp(4), paint);
                    }
                    // Explicit end time inside the shaded gap.
                    if (!endedText.isEmpty()) {
                        paint.setColor(Color.rgb(235, 190, 90));
                        float tw = paint.measureText(endedText);
                        float x = Math.min(lastX + dp(4),
                                w - padX - tw);
                        float y = Math.max(padTop + dp(11),
                                Math.min(yOf.apply(lastValue)
                                        - dp(6),
                                        padTop + plotH - dp(2)));
                        canvas.drawText(endedText, x, y, paint);
                    }
                }
            }
        };
        chart.setContentDescription(detail
                ? "株価24時間チャート" : "株価24時間スパークライン");
        return chart;
    }

    /** Legacy 1-month daily-close chart (pre-24h cache only). */
    private View legacyMarketChart(JSONObject article,
            boolean detail) {
        JSONArray series = article == null ? null
                : article.optJSONArray("marketSeries");
        if (series == null || series.length() < 1
                || (series.length() < 2
                        && !article.has("assetSeriesMax"))) {
            return null;
        }
        final double[] values = new double[series.length()];
        double min = Double.MAX_VALUE;
        double max = -Double.MAX_VALUE;
        for (int i = 0; i < series.length(); i++) {
            values[i] = series.optDouble(i, 0);
            min = Math.min(min, values[i]);
            max = Math.max(max, values[i]);
        }
        if (max <= min) max = min + 1;
        final double lo = min;
        final double hi = max;
        final int decimals = article.optInt("marketDecimals", 0);
        final int lineColor = values[values.length - 1] >= values[0]
                ? Color.rgb(235, 90, 90) : BLUE;
        // Net-asset history: label max/min on the line, next to
        // the actual points (value + date), not just in a caption.
        final boolean assetLabels = article.has("assetSeriesMax");
        int maxIdx = 0;
        int minIdx = 0;
        for (int i = 1; i < values.length; i++) {
            if (values[i] > values[maxIdx]) maxIdx = i;
            if (values[i] < values[minIdx]) minIdx = i;
        }
        final int maxIndex = maxIdx;
        final int minIndex = minIdx;
        final String maxLabel = assetLabels
                ? "最大 " + NewsStore.formatYen(article.optLong(
                        "assetSeriesMax", 0)) : "";
        final String maxDate = assetLabels
                ? article.optString("assetSeriesMaxDate") : "";
        final String minLabel = assetLabels
                ? "最小 " + NewsStore.formatYen(article.optLong(
                        "assetSeriesMin", 0)) : "";
        final String minDate = assetLabels
                ? article.optString("assetSeriesMinDate") : "";
        View chart = new View(this) {
            @Override protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                float w = getWidth();
                float h = getHeight();
                float padX = dp(2);
                // Room above/below the line for the max/min
                // labels that sit next to their points.
                float padTop = assetLabels ? dp(34)
                        : detail ? dp(16) : dp(3);
                float padBottom = assetLabels ? dp(34)
                        : detail ? dp(16) : dp(3);
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
                Path line = new Path();
                for (int i = 0; i < values.length; i++) {
                    float x = values.length < 2 ? w / 2
                            : padX + (w - padX * 2) * i
                                    / (values.length - 1);
                    float y = padTop + (float) ((hi - values[i])
                            / (hi - lo)) * (h - padTop - padBottom);
                    if (i == 0) line.moveTo(x, y);
                    else line.lineTo(x, y);
                }
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(dp(2));
                paint.setStrokeJoin(Paint.Join.ROUND);
                paint.setColor(lineColor);
                canvas.drawPath(line, paint);
                if (assetLabels) {
                    drawSeriesPointLabel(canvas, paint, w, padX,
                            padTop, padBottom, h, values, lo, hi,
                            maxIndex, maxLabel, maxDate, true,
                            lineColor);
                    if (minIndex != maxIndex) {
                        drawSeriesPointLabel(canvas, paint, w,
                                padX, padTop, padBottom, h,
                                values, lo, hi, minIndex,
                                minLabel, minDate, false,
                                lineColor);
                    }
                }
                if (detail && !assetLabels) {
                    paint.setStyle(Paint.Style.FILL);
                    paint.setColor(GRAY);
                    paint.setTextSize(dp(11));
                    canvas.drawText(NewsStore.formatMarketValue(hi,
                            decimals), padX, dp(12), paint);
                    canvas.drawText(NewsStore.formatMarketValue(lo,
                            decimals), padX, h - dp(3), paint);
                }
            }
        };
        chart.setContentDescription(assetLabels
                ? "純資産の推移 " + maxLabel + "（" + maxDate
                        + "） " + minLabel + "（" + minDate + "）"
                : detail ? "株価チャート" : "株価スパークライン");
        return chart;
    }

    /**
     * Marker + two-line label (value, date) next to one point of
     * the series line: above the point for the maximum, below
     * it for the minimum, clamped inside the chart width.
     */
    private void drawSeriesPointLabel(Canvas canvas, Paint paint,
            float w, float padX, float padTop, float padBottom,
            float h, double[] values, double lo, double hi,
            int index, String label, String date, boolean above,
            int lineColor) {
        float plotH = h - padTop - padBottom;
        float x = values.length < 2 ? w / 2
                : padX + (w - padX * 2) * index
                        / (values.length - 1);
        float y = padTop + (float) ((hi - values[index])
                / (hi - lo)) * plotH;
        // Point marker on the line.
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(Color.WHITE);
        canvas.drawCircle(x, y, dp(4), paint);
        paint.setColor(lineColor);
        canvas.drawCircle(x, y, dp(2.5f), paint);
        // Label box centered on the point, clamped to the chart.
        paint.setTextSize(dp(11));
        float textW = Math.max(paint.measureText(label),
                paint.measureText(date));
        float boxW = textW + dp(10);
        float boxH = dp(30);
        float left = Math.max(padX,
                Math.min(x - boxW / 2, w - padX - boxW));
        float top = above ? y - dp(7) - boxH : y + dp(7);
        top = Math.max(dp(1), Math.min(top, h - boxH - dp(1)));
        paint.setColor(Color.argb(215, 28, 32, 40));
        canvas.drawRoundRect(left, top, left + boxW, top + boxH,
                dp(6), dp(6), paint);
        paint.setColor(INK);
        paint.setFakeBoldText(true);
        canvas.drawText(label, left + dp(5), top + dp(13), paint);
        paint.setFakeBoldText(false);
        paint.setColor(GRAY);
        canvas.drawText(date, left + dp(5), top + dp(26), paint);
    }

    /** Hero card: large image, title + meta overlaid at the bottom. */
    private View heroRow(JSONObject article) {
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(BG2);
        frame.setLayoutParams(new AbsListView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(216)));
        if (article == null) return frame;

        ImageView heroImage = new ImageView(this);
        heroImage.setScaleType(ImageView.ScaleType.CENTER_CROP);
        if (bindImageAsync(heroImage, article, 720)) {
            if (thumbCache.get(article.optString("image")
                    + "@720") == null) {
                heroImage.setScaleType(
                        ImageView.ScaleType.FIT_CENTER);
            }
            frame.addView(heroImage,
                    new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT));
        } else {
            ImageView placeholder = placeholderImage();
            FrameLayout.LayoutParams params =
                    new FrameLayout.LayoutParams(dp(132), dp(99),
                            Gravity.CENTER_HORIZONTAL | Gravity.TOP);
            params.topMargin = dp(24);
            frame.addView(placeholder, params);
        }
        // Bottom gradient so the overlaid title stays readable.
        View shade = new View(this);
        GradientDrawable gradient = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{Color.TRANSPARENT,
                        Color.argb(140, 0, 0, 0),
                        Color.argb(215, 0, 0, 0)});
        shade.setBackground(gradient);
        FrameLayout.LayoutParams shadeParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(150),
                Gravity.BOTTOM);
        frame.addView(shade, shadeParams);

        LinearLayout texts = col();
        texts.setPadding(dp(14), dp(10), dp(14), dp(12));
        TextView title = tv(article.optString("title"), 20, Color.WHITE,
                true);
        title.setLineSpacing(0, 1.25f);
        title.setMaxLines(2);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        texts.addView(title);

        LinearLayout meta = row();
        meta.setPadding(0, dp(6), 0, 0);
        int count = commentTotal(article);
        if (count > 0) {
            meta.addView(commentCountView(article, count, 13,
                        Color.WHITE));
            meta.addView(tv("   ", 13, GRAY, false));
        }
        TextView date = tv(dateText(article), 13,
                Color.rgb(220, 225, 232), false);
        date.setSingleLine(true);
        meta.addView(date);
        if (isNew(article)) {
            TextView newLabel = tv("NEW", 10, Color.WHITE, true);
            newLabel.setBackground(rounded(ORANGE, 8));
            newLabel.setPadding(dp(6), dp(1), dp(6), dp(1));
            LinearLayout.LayoutParams params = wrap();
            params.leftMargin = dp(8);
            meta.addView(newLabel, params);
        }
        texts.addView(meta);
        frame.addView(texts, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        return frame;
    }

    /** Reusable views of one article row; see articleRow. */
    private static final class ArticleHolder {
        ImageView thumb;
        LinearLayout texts;
        TextView title;
        LinearLayout comment;
        ImageView commentIcon;
        TextView commentText;
        TextView commentSpacer;
        TextView date;
        TextView newLabel;
    }

    /**
     * Thumbnail LEFT, bold title, comment count + date + NEW
     * below. Recycled through a holder: the view tree is
     * built once (comment count and NEW label included, shown
     * or GONE per bind) and every bind resets thumbnail,
     * title and meta, so no state from the previous article
     * leaks into the reused row.
     */
    private View articleRow(JSONObject article, View convert) {
        ArticleHolder holder;
        LinearLayout row;
        if (convert != null
                && convert.getTag() instanceof ArticleHolder) {
            row = (LinearLayout) convert;
            holder = (ArticleHolder) convert.getTag();
        } else {
            holder = new ArticleHolder();
            row = row();
            row.setGravity(Gravity.TOP);
            row.setPadding(dp(12), dp(10), dp(14), dp(10));
            row.setBackgroundColor(BG);

            holder.thumb = new ImageView(this);
            holder.thumb.setBackgroundColor(BG2);
            LinearLayout.LayoutParams thumbParams =
                    new LinearLayout.LayoutParams(dp(68), dp(68));
            thumbParams.rightMargin = dp(12);
            row.addView(holder.thumb, thumbParams);

            holder.texts = col();
            holder.title = tv("", 15, INK, true);
            holder.title.setLineSpacing(0, 1.25f);
            holder.title.setMaxLines(2);
            holder.title.setEllipsize(
                    android.text.TextUtils.TruncateAt.END);
            holder.texts.addView(holder.title);

            LinearLayout meta = row();
            meta.setPadding(0, dp(5), 0, 0);
            holder.comment = row();
            holder.commentIcon = new ImageView(this);
            holder.comment.addView(holder.commentIcon);
            holder.commentText = new TextView(this);
            holder.comment.addView(holder.commentText);
            meta.addView(holder.comment);
            holder.commentSpacer = tv("   ", 12, GRAY, false);
            meta.addView(holder.commentSpacer);
            holder.date = tv("", 12, GRAY, false);
            holder.date.setSingleLine(true);
            meta.addView(holder.date);
            holder.newLabel = tv("NEW", 10, Color.WHITE, true);
            holder.newLabel.setBackground(rounded(ORANGE, 8));
            holder.newLabel.setPadding(dp(6), dp(1), dp(6), dp(1));
            LinearLayout.LayoutParams params = wrap();
            params.leftMargin = dp(8);
            meta.addView(holder.newLabel, params);
            holder.texts.addView(meta);
            row.addView(holder.texts, weight(1f));
            row.setTag(holder);
        }

        if (article == null) {
            // Same empty row as before recycling: padding and
            // background only. Clearing the thumb tag also
            // drops any pending async decode for the old row.
            holder.thumb.setTag(null);
            holder.thumb.setImageDrawable(null);
            holder.thumb.setContentDescription(null);
            holder.thumb.setVisibility(View.GONE);
            holder.texts.setVisibility(View.GONE);
            return row;
        }
        holder.thumb.setVisibility(View.VISIBLE);
        holder.texts.setVisibility(View.VISIBLE);

        // Reset the thumb before binding: padding / scale /
        // description from a placeholder bind must not carry
        // over, and clearing the tag first makes a late async
        // decode for the previous article miss its tag check
        // in bindImageAsync instead of painting over this row.
        ImageView thumb = holder.thumb;
        thumb.setTag(null);
        thumb.setContentDescription(null);
        thumb.setPadding(0, 0, 0, 0);
        thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);
        if (bindImageAsync(thumb, article, 204)) {
            thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);
            if (thumb.getDrawable() != null
                    && thumbCache.get(article.optString("image")
                            + "@204") == null) {
                // Placeholder while decoding.
                thumb.setScaleType(
                        ImageView.ScaleType.FIT_CENTER);
                thumb.setPadding(dp(7), dp(7), dp(7), dp(7));
            }
        } else {
            thumb.setImageBitmap(placeholderBitmap());
            thumb.setContentDescription("画像なし");
            thumb.setScaleType(ImageView.ScaleType.FIT_CENTER);
            thumb.setPadding(dp(7), dp(7), dp(7), dp(7));
        }

        holder.title.setVisibility(View.VISIBLE);
        holder.title.setText(article.optString("title"));
        holder.title.setTextSize(15);
        holder.title.setTextColor(INK);
        holder.title.setTypeface(Typeface.DEFAULT_BOLD);

        int count = commentTotal(article);
        if (count > 0) {
            holder.comment.setVisibility(View.VISIBLE);
            bindCommentCount(holder.commentIcon,
                    holder.commentText, article, count, 12, BLUE);
            holder.commentSpacer.setVisibility(View.VISIBLE);
        } else {
            holder.comment.setVisibility(View.GONE);
            holder.commentSpacer.setVisibility(View.GONE);
        }
        holder.date.setVisibility(View.VISIBLE);
        holder.date.setText(dateText(article));
        holder.date.setTextSize(12);
        holder.date.setTextColor(GRAY);
        holder.date.setTypeface(Typeface.DEFAULT);
        holder.newLabel.setVisibility(isNew(article)
                ? View.VISIBLE : View.GONE);
        return row;
    }

    private boolean isNew(JSONObject article) {
        long pub = article.optLong("pubEpoch", 0);
        return pub > 0
                && System.currentTimeMillis() - pub < 3L * 60 * 60 * 1000;
    }

    private String dateText(JSONObject article) {
        long pub = article.optLong("pubEpoch", 0);
        if (pub <= 0) return "";
        return DATE_TEXT_FORMAT.format(new Date(pub));
    }

    private int commentTotal(JSONObject article) {
        int count = article.optInt("commentCount", 0);
        JSONArray comments = article.optJSONArray("comments");
        if (comments != null && count < comments.length()) {
            count = comments.length();
        }
        return count;
    }

    // Decode at (or below) the display size: a 68dp thumb never needs
    // a full-resolution bitmap in memory. Bounds pass first, then the
    // largest power-of-two sample that keeps both edges >= target.
    static int sampleSizeFor(int width, int height, int maxEdge) {
        int sample = 1;
        while (width / (sample * 2) >= maxEdge
                || height / (sample * 2) >= maxEdge) {
            sample *= 2;
        }
        return sample;
    }

    private Bitmap loadImage(JSONObject article, int maxEdge) {
        if (article == null) return null;
        return loadImageByName(article.optString("image"), maxEdge);
    }

    private Bitmap loadImageByName(String name, int maxEdge) {
        if (name == null || name.isEmpty()) return null;
        String key = name + "@" + maxEdge;
        Bitmap cached = thumbCache.get(key);
        if (cached != null) return cached;
        File file = NewsStore.imageFile(this, name);
        if (!file.exists()) return null;
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sampleSizeFor(
                bounds.outWidth, bounds.outHeight, maxEdge);
        // No alpha needed for article photos: half the bytes of ARGB.
        options.inPreferredConfig = Bitmap.Config.RGB_565;
        Bitmap bitmap;
        try {
            bitmap = BitmapFactory.decodeFile(
                    file.getAbsolutePath(), options);
        } catch (Throwable e) {
            // OOM is an Error and escaped every
            // catch(Exception) (2026-12-27 crash audit).
            return null;
        }
        if (bitmap != null) thumbCache.put(key, bitmap);
        return bitmap;
    }

    // Thumbnail decode pool: list rows used to decode on
    // the UI thread inside getView, so a switch after the
    // thumb cache was trimmed paid 8-10 synchronous
    // decodeFile calls in the switch frame.
    private static final java.util.concurrent.ExecutorService
            THUMB_DECODE_POOL =
            java.util.concurrent.Executors.newFixedThreadPool(2);

    private static final java.util.Map<String,
            java.util.Map<ImageView, ImageView.ScaleType>>
            THUMB_IN_FLIGHT = new java.util.HashMap<>();

    /**
     * Bind a list image without blocking the switch frame:
     * cache hit sets at once, miss shows the placeholder
     * and swaps the decoded bitmap in when ready (tag
     * check drops results for rows already replaced).
     * Returns false when the article has no image name.
     */
    private boolean bindImageAsync(ImageView view,
            JSONObject article, int maxEdge) {
        return bindImageAsync(view, article, maxEdge,
                ImageView.ScaleType.CENTER_CROP);
    }

    private boolean bindImageAsync(ImageView view,
            JSONObject article, int maxEdge,
            ImageView.ScaleType loadedScaleType) {
        String name = article == null ? ""
                : article.optString("image");
        return bindImageAsyncByName(view, name, maxEdge,
                loadedScaleType, false, null, null);
    }

    /**
     * Async bind by cache file name, shared by list rows,
     * the detail hero and Togetter posts (which used to
     * decode 1080px photos and avatars synchronously on
     * the UI thread, up to ~150 decodes per 30-post
     * chunk). Circle avatars are clipped on the decode
     * pool and cached clipped. Preview (e.g. the list
     * hero decode) shows while the full decode runs.
     */
    private boolean bindImageAsyncByName(ImageView view,
            String name, int maxEdge,
            ImageView.ScaleType loadedScaleType,
            boolean circle, Bitmap fallback,
            Bitmap preview) {
        if (name == null || name.isEmpty()) return false;
        String key = name + "@" + maxEdge
                + (circle ? "c" : "");
        Bitmap cached = thumbCache.get(key);
        if (cached != null) {
            view.setTag(key);
            view.setScaleType(loadedScaleType);
            view.setImageBitmap(cached);
            return true;
        }
        view.setTag(key);
        view.setScaleType(loadedScaleType);
        view.setImageBitmap(preview != null ? preview
                : fallback != null ? fallback
                : placeholderBitmap());
        // One decode per key; later binds just wait on it
        // (each with its own scale type).
        java.util.Map<ImageView, ImageView.ScaleType> waiters;
        synchronized (THUMB_IN_FLIGHT) {
            waiters = THUMB_IN_FLIGHT.get(key);
            if (waiters != null) {
                waiters.put(view, loadedScaleType);
                return true;
            }
            waiters = new java.util.LinkedHashMap<>();
            waiters.put(view, loadedScaleType);
            THUMB_IN_FLIGHT.put(key, waiters);
        }
        final java.util.Map<ImageView, ImageView.ScaleType>
                pending = waiters;
        THUMB_DECODE_POOL.execute(() -> {
            Bitmap bitmap = null;
            try {
                bitmap = loadImageByName(name, maxEdge);
                if (bitmap != null && circle) {
                    bitmap = circleBitmap(bitmap);
                    thumbCache.put(key, bitmap);
                }
            } finally {
                synchronized (THUMB_IN_FLIGHT) {
                    THUMB_IN_FLIGHT.remove(key);
                }
            }
            if (bitmap == null) return;
            final Bitmap decoded = bitmap;
            for (java.util.Map.Entry<ImageView,
                    ImageView.ScaleType> waiter
                    : pending.entrySet()) {
                ImageView target = waiter.getKey();
                ImageView.ScaleType scale = waiter.getValue();
                target.post(() -> {
                    if (key.equals(target.getTag())) {
                        target.setPadding(0, 0, 0, 0);
                        target.setScaleType(scale);
                        target.setImageBitmap(decoded);
                    }
                });
            }
        });
        return true;
    }

    private static Bitmap placeholderBitmap;

    /** Monochrome newspaper placeholder for image-less articles. */
    private ImageView placeholderImage() {
        ImageView image = new ImageView(this);
        image.setImageBitmap(placeholderBitmap());
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        image.setContentDescription("画像なし");
        return image;
    }

    private static Bitmap placeholderBitmap() {
        if (placeholderBitmap != null) return placeholderBitmap;
        int w = 240, h = 180;
        Bitmap bitmap = Bitmap.createBitmap(w, h,
                Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        // Paper sheet (white) with a folded right edge (light gray).
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(Color.WHITE);
        canvas.drawRoundRect(new RectF(28, 18, 196, 162), 8, 8, paint);
        paint.setColor(Color.rgb(205, 209, 214));
        canvas.drawRect(196, 30, 214, 162, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(5);
        paint.setColor(Color.BLACK);
        canvas.drawRoundRect(new RectF(28, 18, 196, 162), 8, 8, paint);
        canvas.drawLine(196, 30, 214, 30, paint);
        canvas.drawLine(214, 30, 214, 162, paint);
        canvas.drawLine(196, 162, 214, 162, paint);
        // Headline bar, photo box, and text lines (black/gray only).
        paint.setStyle(Paint.Style.FILL);
        canvas.drawRect(44, 34, 180, 50, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(4);
        canvas.drawRect(44, 62, 104, 112, paint);
        canvas.drawCircle(62, 80, 7, paint);
        canvas.drawLine(48, 108, 72, 88, paint);
        canvas.drawLine(72, 88, 88, 100, paint);
        canvas.drawLine(88, 100, 100, 108, paint);
        paint.setColor(Color.rgb(120, 126, 134));
        paint.setStrokeWidth(6);
        for (int i = 0; i < 4; i++) {
            canvas.drawLine(116, 68 + i * 14, 180, 68 + i * 14, paint);
        }
        for (int i = 0; i < 2; i++) {
            canvas.drawLine(44, 128 + i * 14, 180, 128 + i * 14, paint);
        }
        placeholderBitmap = bitmap;
        return bitmap;
    }

    // ---------- Article ----------

    /**
     * Gmail-style mail detail: subject + label chips, sender
     * card (avatar / name / time / To: 自分 with expandable
     * address detail), body in the same card. No reply
     * affordance: replies are delegated to Muse, and
     * receiving is read-only IMAP, so no in-app
     * send/archive/delete is faked.
     */
    private void showMailDetail(JSONObject mail, int scrollY) {
        if (screen != Screen.DETAIL) {
            pendingTransition = TRANSITION_FORWARD;
        }
        screen = Screen.DETAIL;
        currentArticle = mail;
        LinearLayout root = col();
        root.setBackgroundColor(BG);

        LinearLayout topBar = row();
        topBar.setPadding(dp(8), dp(6), dp(12), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setPadding(dp(8), dp(4), dp(12), dp(4));
        back.setMinWidth(dp(48));
        back.setMinHeight(dp(48));
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("戻る");
        back.setOnClickListener(v -> {
            pendingTransition = TRANSITION_BACK;
            showList();
        });
        pressable(back);
        topBar.addView(back);
        topBar.addView(spacer());
        TextView font = tv("あ↕", 19, INK, true);
        font.setPadding(dp(10), dp(4), dp(10), dp(4));
        font.setMinWidth(dp(48));
        font.setMinHeight(dp(48));
        font.setGravity(Gravity.CENTER);
        font.setContentDescription("文字サイズ");
        font.setOnClickListener(v -> {
            fontScale = fontScale >= 1.3f ? 0.9f : fontScale + 0.2f;
            prefs().edit().putFloat("fontScale", fontScale).apply();
            showMailDetail(mail, detailScroll != null
                    ? detailScroll.getScrollY() : scrollY);
        });
        topBar.addView(font);
        root.addView(topBar, fixedRow(56));

        ScrollView scroll = new ScrollView(this);
        detailScroll = scroll;
        scroll.setBackgroundColor(BG);
        LinearLayout body = col();
        body.setPadding(dp(16), dp(4), dp(16), dp(24));

        LinearLayout subjectRow = row();
        subjectRow.setGravity(Gravity.TOP);
        TextView title = tv(mail.optString("title"),
                22, INK, false);
        title.setLineSpacing(0, 1.3f);
        subjectRow.addView(title, weight(1f));
        body.addView(subjectRow);
        LinearLayout chips = row();
        chips.setPadding(0, dp(10), 0, dp(14));
        String label = mailLabel(mail);
        if (!label.isEmpty()) {
            TextView chip = tv(label, 12, Color.WHITE, false);
            chip.setPadding(dp(10), dp(3), dp(10), dp(3));
            chip.setBackground(rounded(
                    Color.rgb(37, 84, 160), 6));
            chips.addView(chip);
        }
        TextView inboxChip = tv("受信トレイ", 12, Color.WHITE, false);
        inboxChip.setPadding(dp(10), dp(3), dp(10), dp(3));
        inboxChip.setBackground(rounded(
                Color.rgb(37, 84, 160), 6));
        LinearLayout.LayoutParams inboxParams = wrap();
        inboxParams.leftMargin = label.isEmpty() ? 0 : dp(8);
        chips.addView(inboxChip, inboxParams);
        if (mail.optBoolean("unread", false)) {
            TextView unreadChip = tv("未読", 12, INK, false);
            unreadChip.setPadding(dp(10), dp(3), dp(10), dp(3));
            unreadChip.setBackground(outline(BORDER, 6));
            LinearLayout.LayoutParams unreadParams = wrap();
            unreadParams.leftMargin = dp(8);
            chips.addView(unreadChip, unreadParams);
        }
        body.addView(chips);

        LinearLayout card = col();
        card.setPadding(dp(16), dp(16), dp(16), dp(16));
        card.setBackground(rounded(BG2, 18));
        LinearLayout senderRow = row();
        senderRow.setGravity(Gravity.TOP);
        senderRow.addView(mailAvatar(mail.optString("source"), 44),
                new LinearLayout.LayoutParams(dp(44), dp(44)));
        LinearLayout senderMiddle = col();
        LinearLayout.LayoutParams senderParams = weight(1f);
        senderParams.leftMargin = dp(12);
        LinearLayout nameRow = row();
        TextView name = tv(mailSenderName(mail.optString("source")),
                16, INK, true);
        name.setSingleLine(true);
        name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        nameRow.addView(name, weight(1f));
        TextView time = tv(mailTimeText(
                mail.optLong("pubEpoch", 0),
                System.currentTimeMillis()), 13, GRAY, false);
        time.setSingleLine(true);
        nameRow.addView(time);
        senderMiddle.addView(nameRow);
        TextView toLine = tv("To: 自分  ▾", 13, GRAY, false);
        toLine.setPadding(0, dp(2), 0, 0);
        toLine.setMinHeight(dp(48));
        toLine.setGravity(Gravity.CENTER_VERTICAL);
        senderMiddle.addView(toLine);
        String email = mailSenderEmail(mail.optString("source"));
        TextView detailLine = tv("差出人: "
                + mail.optString("source")
                + (email.isEmpty() ? "" : "\n" + email)
                + "\n日時: " + dateText(mail), 12, FAINT, false);
        detailLine.setLineSpacing(0, 1.4f);
        detailLine.setPadding(0, dp(6), 0, 0);
        detailLine.setVisibility(View.GONE);
        senderMiddle.addView(detailLine);
        toLine.setOnClickListener(v -> detailLine.setVisibility(
                detailLine.getVisibility() == View.VISIBLE
                        ? View.GONE : View.VISIBLE));
        senderRow.addView(senderMiddle, senderParams);
        card.addView(senderRow);

        View line = divider();
        LinearLayout.LayoutParams lineParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, 1);
        lineParams.topMargin = dp(14);
        lineParams.bottomMargin = dp(14);
        card.addView(line, lineParams);

        String mailBody = mail.optString("body").trim();
        TextView text = tv(mailBody.isEmpty()
                        ? "本文を取得できませんでした。更新してみてください。"
                        : mailBody,
                15 * fontScale, INK, false);
        text.setLineSpacing(0, 1.6f);
        text.setTextIsSelectable(true);
        // URLs in the body become tappable links (opened in the
        // browser / external app); selection stays enabled.
        text.setText(linkifyUrls(text.getText().toString()));
        text.setLinkTextColor(BLUE);
        text.setMovementMethod(LinkMovementMethod.getInstance());
        card.addView(text);
        body.addView(card);
        scroll.addView(body);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentViewWithInsets(root);
        if (scrollY > 0) {
            scroll.post(() -> scroll.scrollTo(0, scrollY));
        }
    }


    private void showDetail(JSONObject article, int scrollY) {
        // Leaving the list: record its position under the
        // displayed key (before markMailRead re-filters the
        // 未読 list) so a later switch back restores it.
        saveDisplayedScroll();
        if (screen != Screen.DETAIL) {
            pendingTransition = TRANSITION_FORWARD;
        }
        if (article != null
                && !article.optString("mailId").isEmpty()) {
            markMailRead(article);
            showMailDetail(article, scrollY);
            return;
        }
        screen = Screen.DETAIL;
        currentArticle = article;
        LinearLayout root = col();
        root.setBackgroundColor(BG);

        LinearLayout topBar = row();
        topBar.setPadding(dp(8), dp(6), dp(12), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setPadding(dp(8), dp(4), dp(12), dp(4));
        back.setMinWidth(dp(48));
        back.setMinHeight(dp(48));
        back.setGravity(Gravity.CENTER);
        back.setOnClickListener(v -> {
            pendingTransition = TRANSITION_BACK;
            showList();
        });
        pressable(back);
        topBar.addView(back);
        topBar.addView(spacer());
        if (isNewsService(selectedSource)
                && !NewsStore.isSensitiveCategory(
                        article.optString("category"))) {
            // Ask AI about this article without leaving it:
            // headline prefilled, back returns here.
            ImageView ai = new ImageView(this);
            ai.setImageResource(R.drawable.ic_search);
            ai.setColorFilter(INK);
            ai.setScaleType(ImageView.ScaleType.FIT_CENTER);
            ai.setPadding(dp(12), dp(12), dp(12), dp(12));
            ai.setContentDescription("この記事をAIに聞く");
            ai.setOnClickListener(v ->
                    showGoogleAiSearchForArticle(article));
            pressable(ai);
            topBar.addView(ai, new LinearLayout.LayoutParams(
                    dp(48), ViewGroup.LayoutParams
                            .MATCH_PARENT));
        }
        TextView font = tv("あ↕", 19, INK, true);
        font.setPadding(dp(10), dp(4), dp(10), dp(4));
        font.setMinWidth(dp(48));
        font.setMinHeight(dp(48));
        font.setGravity(Gravity.CENTER);
        font.setOnClickListener(v -> {
            fontScale = fontScale >= 1.3f ? 0.9f : fontScale + 0.2f;
            prefs().edit().putFloat("fontScale", fontScale).apply();
            showDetail(article, detailScroll != null
                    ? detailScroll.getScrollY() : scrollY);
        });
        topBar.addView(font);
        TextView share = tv("⤴", 22, INK, false);
        share.setPadding(dp(10), dp(4), dp(6), dp(4));
        share.setMinWidth(dp(48));
        share.setMinHeight(dp(48));
        share.setGravity(Gravity.CENTER);
        share.setOnClickListener(v -> shareArticle(article));
        // No share affordance on 資産 / メール details: the
        // title alone carries balances / subjects.
        if (!NewsStore.isSensitiveCategory(
                article.optString("category"))) {
            topBar.addView(share);
        }
        root.addView(topBar, fixedRow(56));

        ScrollView scroll = new ScrollView(this);
        detailScroll = scroll;
        scroll.setBackgroundColor(BG);
        LinearLayout body = col();
        body.setPadding(dp(16), dp(8), dp(16), dp(32));

        TextView title = tv(article.optString("title"), 21, INK, true);
        title.setLineSpacing(0, 1.35f);
        body.addView(title);

        String dateLine = dateText(article);
        if (!article.optString("mailId").isEmpty()
                && !article.optString("source").isEmpty()) {
            dateLine = article.optString("source")
                    + (dateLine.isEmpty() ? "" : "\n" + dateLine);
        }
        TextView date = tv(dateLine, 12, GRAY, false);
        date.setPadding(0, dp(8), 0, dp(12));
        body.addView(date);

        String source = article.optString("source");
        // Togetter renders as an X timeline of its posts instead
        // of a plain text body (no hero image, no comment section).
        JSONArray posts = article.optJSONArray("posts");
        boolean xPosts = "Togetter".equals(NewsStore.sourceOfKey(
                article.optString("category")))
                && posts != null && posts.length() > 0;

        String heroName = xPosts ? ""
                : article.optString("image");
        if (!heroName.isEmpty()
                && NewsStore.imageFile(this, heroName)
                        .exists()) {
            ImageView image = new ImageView(this);
            image.setAdjustViewBounds(true);
            // Async decode: opening a detail used to decode
            // the 1080px hero on the UI thread. The list
            // hero decode (720) previews while it runs.
            bindImageAsyncByName(image, heroName, 1080,
                    ImageView.ScaleType.FIT_CENTER, false,
                    null, thumbCache.get(heroName + "@720"));
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT);
            params.topMargin = dp(14);
            body.addView(image, params);
            if (!source.isEmpty()) {
                TextView caption = tv(source, 12, BLUE, false);
                caption.setPadding(0, dp(6), 0, 0);
                body.addView(caption);
            }
        }

        if (article.optInt("marketOrder", 0) > 0) {
            View chart = marketChart(article, true);
            if (chart != null) {
                TextView chartTitle = tv(
                        article.optBoolean("marketFund")
                                ? "基準価額の推移"
                                : "資産:株価".equals(article
                                        .optString("category"))
                                        ? "24時間チャート"
                                        : "資産".equals(NewsStore
                                                .sourceOfKey(article
                                                        .optString(
                                                                "category")))
                                                ? "純資産の推移"
                                                : "24時間チャート",
                        13, GRAY, true);
                chartTitle.setPadding(0, dp(14), 0, dp(4));
                body.addView(chartTitle);
                body.addView(chart, new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, dp(170)));
                LinearLayout span = row();
                long chartEnd = article.optLong("marketChartEnd", 0);
                String fromText = chartEnd > 0
                        ? marketTimeText(chartEnd - 24L * 3600 * 1000,
                                chartEnd) + "（24時間前）"
                        : article.optString("marketSeriesFrom");
                String toText = chartEnd > 0
                        ? "現在 " + marketTimeText(chartEnd, chartEnd)
                        : article.optString("marketSeriesTo");
                span.addView(tv(fromText, 11, FAINT, false));
                span.addView(spacer());
                String ended = marketEndedText(article);
                if (!ended.isEmpty()) {
                    span.addView(tv(ended + "　", 11,
                            Color.rgb(235, 190, 90), false));
                }
                span.addView(tv(toText, 11, FAINT, false));
                body.addView(span);
            }
        }

        if (xPosts) {
            // Restoring a scroll position (font change /
            // process restart) needs the full height, so
            // render everything then; a fresh open renders
            // in chunks so 160 posts do not all decode
            // their images up front.
            body.addView(togetterPostsView(
                    posts, scroll, scrollY > 0));
        } else {
            TextView text = tv(article.optString("body").isEmpty()
                    ? "本文を取得できませんでした。更新してみてください。"
                    : article.optString("body"),
                    16 * fontScale, INK, false);
            text.setLineSpacing(0, 1.65f);
            text.setPadding(0, dp(16), 0, dp(8));
            body.addView(text);
        }

        String videoUrl = article.optString("videoUrl");
        if (!videoUrl.isEmpty()) {
            Button video = new Button(this);
            video.setText("▶ 動画を開く（オンライン）");
            video.setTextColor(INK);
            video.setBackground(outline(BORDER, 8));
            video.setOnClickListener(v -> openUrl(videoUrl));
            body.addView(video);
        }
        // One-screen scroll: full body, then the comment list directly
        // below it (no tap-to-expand, no separate comments screen).
        // Togetter posts are the content; no comment section.
        boolean noComments =
                article.optBoolean("commentsDisabled", false);
        if (!xPosts && !noComments) {
            body.addView(inlineComments(article, scroll));
        }
        scroll.addView(body);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentViewWithInsets(root);
        if (scrollY > 0) {
            scroll.post(() -> scroll.scrollTo(0, scrollY));
        }
    }


    // ---------- Togetter X-style posts ----------

    static final int POSTS_CHUNK = 30;

    /**
     * Togetter posts rendered in chunks: building every
     * post row up front decoded every avatar/photo (up to
     * 160 posts) before the first frame. The next chunk
     * appends when the scroll nears the bottom, or via
     * the 続きを表示 button.
     */
    private LinearLayout togetterPostsView(JSONArray posts,
            ScrollView scroll, boolean renderAll) {
        LinearLayout list = col();
        list.setPadding(0, dp(8), 0, 0);
        int[] shown = {0};
        Runnable[] appendRef = new Runnable[1];
        Runnable append = () -> {
            // Drop the 続きを表示 button, add the next
            // chunk, then re-add it if posts remain.
            if (list.getChildCount() > 0
                    && "postsMore".equals(
                            list.getChildAt(
                                    list.getChildCount() - 1)
                                    .getTag())) {
                list.removeViewAt(list.getChildCount() - 1);
            }
            int end = renderAll ? posts.length()
                    : Math.min(posts.length(),
                            shown[0] + POSTS_CHUNK);
            for (int i = shown[0]; i < end; i++) {
                JSONObject post = posts.optJSONObject(i);
                if (post == null) continue;
                String heading = post.optString("heading");
                if (!heading.isEmpty()) {
                    TextView head = tv(heading,
                            17 * fontScale, INK, true);
                    head.setLineSpacing(0, 1.4f);
                    head.setPadding(0, dp(18), 0, dp(4));
                    list.addView(head);
                    continue;
                }
                list.addView(xPostRow(post));
                list.addView(divider());
            }
            shown[0] = end;
            if (shown[0] < posts.length()) {
                TextView more = tv("続きを表示（残り"
                        + (posts.length() - shown[0]) + "件）",
                        15, BLUE, true);
                more.setTag("postsMore");
                more.setGravity(Gravity.CENTER);
                more.setMinHeight(dp(48));
                more.setPadding(0, dp(14), 0, dp(14));
                more.setOnClickListener(
                        v -> appendRef[0].run());
                list.addView(more);
            }
        };
        appendRef[0] = append;
        append.run();
        if (!renderAll && scroll != null) {
            scroll.setOnScrollChangeListener(
                    (v, x, y, oldX, oldY) -> {
                        if (shown[0] >= posts.length()) return;
                        View child = scroll.getChildAt(0);
                        if (child == null) return;
                        int remaining = child.getHeight()
                                - (y + scroll.getHeight());
                        if (remaining < dp(600)) append.run();
                    });
        }
        return list;
    }

    /** One X post: avatar, name/@handle/time, text, photo, actions. */
    private View xPostRow(JSONObject post) {
        LinearLayout row = row();
        // Avatar at the very top, beside the name/handle line,
        // not vertically centered against the whole post.
        row.setGravity(Gravity.TOP);
        row.setPadding(0, dp(12), 0, dp(10));
        row.setContentDescription("Xポスト @"
                + post.optString("handle"));

        ImageView avatarView = new ImageView(this);
        avatarView.setImageBitmap(avatarBitmap());
        avatarView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        bindImageAsyncByName(avatarView,
                post.optString("avatar"), 144,
                ImageView.ScaleType.FIT_CENTER, true,
                avatarBitmap(), null);
        avatarView.setContentDescription("アバター");
        row.addView(avatarView, new LinearLayout.LayoutParams(
                dp(40), dp(40)));

        LinearLayout right = col();
        LinearLayout.LayoutParams rightParams = weight(1f);
        rightParams.leftMargin = dp(10);
        // X-style header, left-aligned as one run:
        // "名前 @handle · 7時間". The name must NOT take the
        // remaining width (weight), or @handle/time get pushed
        // to the right edge. Long names ellipsize instead so
        // the handle and time stay visible right after it.
        LinearLayout head = row();
        String name = post.optString("name");
        TextView nameView = tv(name.isEmpty()
                ? post.optString("handle") : name, 15, INK, true);
        nameView.setSingleLine(true);
        nameView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        String meta = "@" + post.optString("handle");
        String when = relativeTime(post.optLong("timeEpoch", 0));
        if (!when.isEmpty()) meta += " · " + when;
        TextView metaView = tv(meta, 13, GRAY, false);
        metaView.setSingleLine(true);
        metaView.setPadding(dp(6), 0, 0, 0);
        int metaWidth = (int) Math.ceil(
                metaView.getPaint().measureText(meta)) + dp(6);
        int available = getResources().getDisplayMetrics().widthPixels
                - dp(32 + 40 + 10);
        nameView.setMaxWidth(Math.max(dp(80),
                available - metaWidth));
        head.addView(nameView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        head.addView(metaView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        right.addView(head);

        TextView text = tv(post.optString("text"),
                15 * fontScale, INK, false);
        text.setLineSpacing(0, 1.45f);
        text.setPadding(0, dp(2), 0, 0);
        right.addView(text);

        // Attached photos: one full-width (height-capped so a
        // tall screenshot does not dominate the scroll), 2-4 as
        // an X-style 2-column grid. Link-card thumbnail when
        // the post has no photo of its own.
        // Grid shape from file names, not decode success:
        // photos decode async so building a 30-post chunk
        // no longer blocks on up to ~120 decodes.
        java.util.List<String> photos =
                new java.util.ArrayList<>();
        JSONArray imageFiles = post.optJSONArray("images");
        if (imageFiles != null) {
            for (int k = 0; k < imageFiles.length(); k++) {
                String file = imageFiles.optString(k);
                if (!file.isEmpty()) photos.add(file);
            }
        }
        if (photos.isEmpty()
                && !post.optString("image").isEmpty()) {
            photos.add(post.optString("image"));
        }
        boolean card = false;
        if (photos.isEmpty()
                && !post.optString("cardImage").isEmpty()) {
            photos.add(post.optString("cardImage"));
            card = true;
        }
        if (photos.size() == 1) {
            ImageView image = new ImageView(this);
            bindImageAsyncByName(image, photos.get(0), 1080,
                    ImageView.ScaleType.FIT_CENTER, false,
                    null, null);
            image.setAdjustViewBounds(true);
            image.setMaxHeight(dp(520));
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
            image.setContentDescription(card ? "リンク画像"
                    : post.optBoolean("video") ? "動画サムネイル"
                            : "添付画像");
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            params.topMargin = dp(10);
            right.addView(image, params);
        } else if (photos.size() > 1) {
            LinearLayout grid = col();
            grid.setPadding(0, dp(10), 0, 0);
            for (int k = 0; k < photos.size(); k += 2) {
                LinearLayout gridRow = row();
                for (int j = k; j < Math.min(k + 2,
                        photos.size()); j++) {
                    ImageView image = new ImageView(this);
                    bindImageAsyncByName(image, photos.get(j),
                            1080,
                            ImageView.ScaleType.CENTER_CROP,
                            false, null, null);
                    image.setContentDescription("添付画像");
                    LinearLayout.LayoutParams cell =
                            new LinearLayout.LayoutParams(0,
                                    dp(180), 1f);
                    if (j > k) cell.leftMargin = dp(4);
                    gridRow.addView(image, cell);
                }
                if (k + 2 < photos.size()) {
                    gridRow.setPadding(0, 0, 0, dp(4));
                }
                grid.addView(gridRow);
            }
            right.addView(grid);
        }
        if (post.optBoolean("video") && !photos.isEmpty()) {
            TextView videoLabel = tv("▶ 動画", 12, GRAY, false);
            videoLabel.setPadding(0, dp(4), 0, 0);
            right.addView(videoLabel);
        }
        if (card && !post.optString("cardTitle").isEmpty()) {
            TextView cardTitle = tv(post.optString("cardTitle"),
                    13, GRAY, false);
            cardTitle.setPadding(0, dp(4), 0, 0);
            right.addView(cardTitle);
        }

        // Muted action row, X order: reply / repost / like /
        // bookmark / share. Decorative (posts are read-only).
        LinearLayout actions = row();
        actions.setPadding(0, dp(10), dp(24), 0);
        String[] labels = {"返信", "リポスト", "いいね",
                "ブックマーク", "共有"};
        for (int i = 0; i < labels.length; i++) {
            ImageView icon = new ImageView(this);
            icon.setImageBitmap(xActionBitmap(i));
            icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
            icon.setContentDescription(labels[i]);
            actions.addView(icon, new LinearLayout.LayoutParams(
                    dp(18), dp(18)));
            if (i < labels.length - 1) actions.addView(spacer());
        }
        right.addView(actions);
        row.addView(right, rightParams);
        return row;
    }

    private static String relativeTime(long epoch) {
        if (epoch <= 0) return "";
        long diff = System.currentTimeMillis() - epoch;
        if (diff < 60_000) return "今";
        if (diff < 3_600_000) return (diff / 60_000) + "分";
        if (diff < 86_400_000) return (diff / 3_600_000) + "時間";
        if (diff < 7L * 86_400_000) return (diff / 86_400_000) + "日";
        return new SimpleDateFormat("M/d", Locale.JAPAN)
                .format(new Date(epoch));
    }

    private static Bitmap circleBitmap(Bitmap source) {
        int size = Math.min(source.getWidth(), source.getHeight());
        Bitmap out = Bitmap.createBitmap(size, size,
                Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Path clip = new Path();
        clip.addCircle(size / 2f, size / 2f, size / 2f,
                Path.Direction.CW);
        canvas.clipPath(clip);
        canvas.drawBitmap(source,
                (size - source.getWidth()) / 2f,
                (size - source.getHeight()) / 2f,
                new Paint(Paint.ANTI_ALIAS_FLAG));
        return out;
    }

    private static final Bitmap[] xActionBitmaps = new Bitmap[5];

    /** Muted gray X action icons, drawn (no emoji). */
    private static Bitmap xActionBitmap(int kind) {
        if (xActionBitmaps[kind] != null) return xActionBitmaps[kind];
        int size = 144;
        Bitmap bitmap = Bitmap.createBitmap(size, size,
                Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint line = iconPaint(Color.rgb(110, 119, 130), 9);
        if (kind == 0) {
            // Reply: speech bubble outline.
            Path bubble = new Path();
            bubble.moveTo(38, 28);
            bubble.lineTo(106, 28);
            bubble.quadTo(120, 28, 120, 42);
            bubble.lineTo(120, 84);
            bubble.quadTo(120, 98, 106, 98);
            bubble.lineTo(64, 98);
            bubble.lineTo(40, 120);
            bubble.lineTo(42, 98);
            bubble.lineTo(38, 98);
            bubble.quadTo(24, 98, 24, 84);
            bubble.lineTo(24, 42);
            bubble.quadTo(24, 28, 38, 28);
            bubble.close();
            canvas.drawPath(bubble, line);
        } else if (kind == 1) {
            // Repost: two opposing arrows.
            canvas.drawLine(36, 52, 96, 52, line);
            canvas.drawLine(96, 52, 82, 36, line);
            canvas.drawLine(96, 52, 82, 68, line);
            canvas.drawLine(108, 92, 48, 92, line);
            canvas.drawLine(48, 92, 62, 76, line);
            canvas.drawLine(48, 92, 62, 108, line);
        } else if (kind == 2) {
            // Like: heart outline.
            Path heart = new Path();
            heart.moveTo(72, 118);
            heart.cubicTo(30, 88, 22, 62, 34, 42);
            heart.cubicTo(44, 26, 66, 28, 72, 46);
            heart.cubicTo(78, 28, 100, 26, 110, 42);
            heart.cubicTo(122, 62, 114, 88, 72, 118);
            heart.close();
            canvas.drawPath(heart, line);
        } else if (kind == 3) {
            // Bookmark outline.
            Path mark = new Path();
            mark.moveTo(44, 24);
            mark.lineTo(100, 24);
            mark.lineTo(100, 120);
            mark.lineTo(72, 96);
            mark.lineTo(44, 120);
            mark.close();
            canvas.drawPath(mark, line);
        } else {
            // Share: tray with up arrow.
            canvas.drawLine(72, 22, 72, 86, line);
            canvas.drawLine(72, 22, 50, 44, line);
            canvas.drawLine(72, 22, 94, 44, line);
            Path tray = new Path();
            tray.moveTo(36, 74);
            tray.lineTo(36, 116);
            tray.quadTo(36, 124, 44, 124);
            tray.lineTo(100, 124);
            tray.quadTo(108, 124, 108, 116);
            tray.lineTo(108, 74);
            canvas.drawPath(tray, line);
        }
        xActionBitmaps[kind] = bitmap;
        return bitmap;
    }

    private void shareArticle(JSONObject article) {
        if (article == null || NewsStore.isSensitiveCategory(
                article.optString("category"))) {
            return;
        }
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TEXT, article.optString("title")
                + "\n" + article.optString("url"));
        try {
            startActivity(Intent.createChooser(intent, "共有"));
        } catch (Exception e) {
            Toast.makeText(this, "共有できませんでした",
                    Toast.LENGTH_SHORT).show();
        }
    }

    // Monochrome comment icons (drawn, no emoji): person avatar,
    // smile / light-bulb / frown reactions, speech bubble. White and
    // gray line work on the dark theme, black silhouette on light gray
    // for the avatar disc.
    private static final int ICON_SMILE = 0;
    private static final int ICON_BULB = 1;
    private static final int ICON_FROWN = 2;
    private static final int ICON_BUBBLE = 3;
    private static final int ICON_HEART = 4;
    private static Bitmap avatarBitmap;
    private static final Bitmap[] iconBitmaps = new Bitmap[5];

    private ImageView avatar() {
        ImageView avatar = new ImageView(this);
        avatar.setImageBitmap(avatarBitmap());
        avatar.setScaleType(ImageView.ScaleType.FIT_CENTER);
        avatar.setContentDescription("ユーザーアイコン");
        avatar.setLayoutParams(new LinearLayout.LayoutParams(dp(36), dp(36)));
        return avatar;
    }

    private ImageView monoIcon(int kind, int sizeDp, String description) {
        ImageView icon = new ImageView(this);
        icon.setImageBitmap(iconBitmap(kind));
        icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
        icon.setContentDescription(description);
        icon.setLayoutParams(new LinearLayout.LayoutParams(
                dp(sizeDp), dp(sizeDp)));
        return icon;
    }

    /**
     * Count icon + number: speech bubble for comments, heart
     * for Qiita/Zenn likes (stored in the same commentCount
     * slot that drives the 24h popularity ranking).
     */
    private LinearLayout commentCountView(JSONObject article,
                                          int count, float sizeSp,
                                          int color) {
        LinearLayout view = row();
        ImageView icon = new ImageView(this);
        view.addView(icon);
        TextView text = new TextView(this);
        view.addView(text);
        bindCommentCount(icon, text, article, count, sizeSp,
                color);
        return view;
    }

    /**
     * Bind a comment/like count onto a reusable icon+text
     * pair (bubble for comments, heart for Qiita/Zenn likes),
     * resetting icon, description, size and text so a
     * recycled article row never shows the previous count.
     */
    private void bindCommentCount(ImageView icon, TextView text,
                                  JSONObject article, int count,
                                  float sizeSp, int color) {
        String source = NewsStore.sourceOfKey(
                article.optString("category"));
        boolean likes = "Qiita".equals(source)
                || "Zenn".equals(source);
        int iconSize = Math.round(sizeSp) + 4;
        icon.setVisibility(View.VISIBLE);
        icon.setImageBitmap(iconBitmap(
                likes ? ICON_HEART : ICON_BUBBLE));
        icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
        icon.setContentDescription(
                likes ? "いいね数" : "コメント数");
        icon.setLayoutParams(new LinearLayout.LayoutParams(
                dp(iconSize), dp(iconSize)));
        text.setVisibility(View.VISIBLE);
        text.setText(COUNT_FORMAT.format(count));
        text.setTextSize(sizeSp);
        text.setTextColor(color);
        text.setTypeface(Typeface.DEFAULT);
        text.setSingleLine(true);
        text.setPadding(dp(3), 0, 0, 0);
    }

    private static Paint iconPaint(int color, float width) {
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(color);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(width);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        return paint;
    }

    private static Bitmap avatarBitmap() {
        if (avatarBitmap != null) return avatarBitmap;
        int size = 144;
        Bitmap bitmap = Bitmap.createBitmap(size, size,
                Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        // Light-gray disc with a gray rim.
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(Color.rgb(226, 230, 236));
        canvas.drawCircle(72, 72, 68, paint);
        // Black person silhouette, clipped to the disc.
        canvas.save();
        Path disc = new Path();
        disc.addCircle(72, 72, 68, Path.Direction.CW);
        canvas.clipPath(disc);
        paint.setColor(Color.rgb(24, 27, 32));
        canvas.drawCircle(72, 56, 25, paint);
        canvas.drawOval(new RectF(28, 94, 116, 162), paint);
        canvas.restore();
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(4);
        paint.setColor(Color.rgb(140, 148, 158));
        canvas.drawCircle(72, 72, 67, paint);
        avatarBitmap = bitmap;
        return bitmap;
    }

    private static Bitmap iconBitmap(int kind) {
        if (iconBitmaps[kind] != null) return iconBitmaps[kind];
        int size = 144;
        Bitmap bitmap = Bitmap.createBitmap(size, size,
                Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint line = iconPaint(Color.rgb(226, 231, 238), 8);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setStyle(Paint.Style.FILL);
        fill.setColor(Color.rgb(226, 231, 238));
        if (kind == ICON_BUBBLE) {
            // Rounded speech bubble with a small tail and two dots.
            Path bubble = new Path();
            bubble.moveTo(34, 30);
            bubble.lineTo(110, 30);
            bubble.quadTo(124, 30, 124, 44);
            bubble.lineTo(124, 88);
            bubble.quadTo(124, 102, 110, 102);
            bubble.lineTo(62, 102);
            bubble.lineTo(38, 124);
            bubble.lineTo(40, 102);
            bubble.lineTo(34, 102);
            bubble.quadTo(20, 102, 20, 88);
            bubble.lineTo(20, 44);
            bubble.quadTo(20, 30, 34, 30);
            bubble.close();
            canvas.drawPath(bubble, line);
            canvas.drawCircle(50, 66, 6, fill);
            canvas.drawCircle(72, 66, 6, fill);
            canvas.drawCircle(94, 66, 6, fill);
        } else if (kind == ICON_HEART) {
            // いいね: heart outline (Qiita/Zenn likes).
            Path heart = new Path();
            heart.moveTo(72, 122);
            heart.cubicTo(26, 90, 18, 62, 32, 40);
            heart.cubicTo(44, 22, 68, 26, 72, 46);
            heart.cubicTo(76, 26, 100, 22, 112, 40);
            heart.cubicTo(126, 62, 118, 90, 72, 122);
            heart.close();
            canvas.drawPath(heart, line);
        } else if (kind == ICON_BULB) {
            // なるほど: light bulb with short rays and a screw base.
            canvas.drawCircle(72, 62, 36, line);
            canvas.drawLine(58, 104, 86, 104, line);
            canvas.drawLine(60, 118, 84, 118, line);
            canvas.drawLine(66, 132, 78, 132, line);
            Paint ray = iconPaint(Color.rgb(154, 163, 175), 7);
            canvas.drawLine(72, 8, 72, 18, ray);
            canvas.drawLine(28, 24, 35, 32, ray);
            canvas.drawLine(116, 24, 109, 32, ray);
            canvas.drawLine(16, 62, 27, 62, ray);
            canvas.drawLine(128, 62, 117, 62, ray);
        } else {
            // 共感した (smile) / うーん (frown) face in a circle.
            canvas.drawCircle(72, 72, 54, line);
            canvas.drawCircle(52, 62, 6, fill);
            canvas.drawCircle(92, 62, 6, fill);
            if (kind == ICON_SMILE) {
                canvas.drawArc(new RectF(46, 68, 98, 108),
                        25, 130, false, line);
            } else {
                // Slanted brows + frown arc.
                canvas.drawLine(40, 44, 62, 52, line);
                canvas.drawLine(104, 44, 82, 52, line);
                canvas.drawArc(new RectF(46, 88, 98, 126),
                        205, 130, false, line);
            }
        }
        iconBitmaps[kind] = bitmap;
        return bitmap;
    }


    /** Comment list shown directly under the article body. */
    private LinearLayout inlineComments(JSONObject article,
                                        ScrollView scroll) {
        LinearLayout section = col();
        section.setPadding(0, dp(24), 0, 0);
        View thick = new View(this);
        thick.setBackgroundColor(BG2);
        LinearLayout.LayoutParams thickParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(8));
        thickParams.leftMargin = -dp(16);
        thickParams.rightMargin = -dp(16);
        section.addView(thick, thickParams);

        int total = commentTotal(article);
        LinearLayout countRow = row();
        countRow.setPadding(0, dp(16), 0, dp(10));
        countRow.addView(tv("匿名はてな".equals(NewsStore.sourceOfKey(
                article.optString("category")))
                ? "ブックマーク" : "コメント", 18, INK, true));
        LinearLayout totalView = commentCountView(new JSONObject(), total, 15, BLUE);
        LinearLayout.LayoutParams totalParams = wrap();
        totalParams.leftMargin = dp(8);
        countRow.addView(totalView, totalParams);
        countRow.addView(spacer());
        TextView order = tv((commentsNewest ? "新着順" : "おすすめ順")
                + "  ▼", 14, INK, false);
        order.setPadding(dp(8), dp(4), dp(4), dp(4));
        order.setMinHeight(dp(48));
        order.setGravity(Gravity.CENTER_VERTICAL);
        countRow.addView(order);
        section.addView(countRow);
        section.addView(divider());

        // Sort toggle refills only this container in place; rebuilding
        // the whole detail screen (setContentView + scroll restore)
        // flashed the article top for a frame.
        LinearLayout commentList = col();
        fillCommentList(commentList, article);
        section.addView(commentList);
        order.setOnClickListener(v -> {
            commentsNewest = !commentsNewest;
            order.setText((commentsNewest ? "新着順" : "おすすめ順")
                    + "  ▼");
            fillCommentList(commentList, article);
        });

        JSONArray commentRows = article.optJSONArray("comments");
        int have = commentRows == null ? 0 : commentRows.length();
        TextView fetched = tv("取得済み " + have + "件"
                + (total > have ? " / 全"
                        + COUNT_FORMAT.format(total) + "件" : ""),
                12, FAINT, false);
        fetched.setGravity(Gravity.CENTER);
        fetched.setPadding(0, dp(14), 0, dp(8));
        section.addView(fetched);

        boolean disabled = article.optBoolean("commentsDisabled", false);
        boolean exhausted = disabled || (have > 0
                && (article.optBoolean("commentsExhausted", false)
                    || (total > 0 && have >= total)));
        Button more = new Button(this);
        more.setText(fetchingComments ? "取得中…"
                : disabled ? "この記事はコメントを受け付けていません"
                : exhausted ? "コメントはすべて取得済みです"
                : "コメント追加取得");
        more.setTextColor(exhausted ? FAINT : BLUE);
        more.setTextSize(15);
        more.setBackground(outline(exhausted ? BORDER : BLUE, 24));
        more.setEnabled(!exhausted && !fetchingComments);
        more.setOnClickListener(v -> fetchMore(article, scroll.getScrollY()));
        section.addView(more, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));
        return section;
    }

    private void fillCommentList(LinearLayout list, JSONObject article) {
        list.removeAllViews();
        List<JSONObject> comments = sortedComments(article);
        if (comments.isEmpty()) {
            TextView empty = tv(article.optBoolean("commentsDisabled", false)
                    ? "この記事はコメントを受け付けていません"
                    : "取得済みのコメントはありません。"
                            + "下のボタンで取得できます（オンライン）。",
                    14, GRAY, false);
            empty.setPadding(0, dp(18), 0, dp(18));
            list.addView(empty);
            return;
        }
        for (JSONObject comment : comments) {
            list.addView(commentRow(comment));
            list.addView(divider());
        }
    }

    private List<JSONObject> sortedComments(JSONObject article) {
        List<JSONObject> out = new ArrayList<>();
        JSONArray comments = article.optJSONArray("comments");
        if (comments == null) return out;
        for (int i = 0; i < comments.length(); i++) {
            JSONObject c = comments.optJSONObject(i);
            if (c != null) out.add(c);
        }
        if (commentsNewest) {
            // Cached order is おすすめ順; newest approximated by reversing
            // within equal-time groups is overkill — reverse overall.
            java.util.Collections.reverse(out);
        }
        return out;
    }

    private View commentRow(JSONObject comment) {
        LinearLayout row = col();
        row.setPadding(0, dp(14), 0, dp(12));

        LinearLayout head = row();
        head.addView(avatar());
        LinearLayout nameCol = col();
        LinearLayout nameLine = row();
        String name = comment.optString("name");
        TextView nameView = tv(name.isEmpty() ? "ユーザー" : name,
                14, INK, true);
        nameView.setSingleLine(true);
        nameView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        nameLine.addView(nameView, weight(1f));
        String time = comment.optString("time");
        if (!time.isEmpty()) {
            nameLine.addView(tv(time, 11, FAINT, false));
        }
        nameCol.addView(nameLine);
        LinearLayout.LayoutParams nameParams = weight(1f);
        nameParams.leftMargin = dp(10);
        head.addView(nameCol, nameParams);

        TextView dots = tv("…", 18, GRAY, true);
        dots.setPadding(dp(8), 0, 0, 0);
        head.addView(dots);
        row.addView(head);

        String fullText = comment.optString("text");
        boolean longText = fullText.length() > 180;
        TextView body = tv(longText
                ? fullText.substring(0, 180) + "…" : fullText,
                15, INK, false);
        body.setLineSpacing(0, 1.5f);
        body.setPadding(dp(46), dp(8), 0, 0);
        row.addView(body);
        if (longText) {
            TextView more = tv("▼ もっと見る", 13, GRAY, false);
            more.setGravity(Gravity.CENTER);
            more.setPadding(0, dp(8), 0, 0);
            more.setOnClickListener(v -> {
                body.setText(fullText);
                more.setVisibility(View.GONE);
            });
            row.addView(more);
        }

        LinearLayout reactions = row();
        reactions.setPadding(0, dp(10), 0, 0);
        int reply = comment.optInt("reply", 0);
        JSONArray replies = comment.optJSONArray("replies");
        int haveReplies = replies == null ? 0 : replies.length();
        TextView replyView = tv("返信" + reply + "件"
                + (haveReplies > 0 ? " ▼" : ""), 13, BLUE, false);
        replyView.setPadding(dp(4), dp(6), dp(8), dp(6));
        replyView.setMinHeight(dp(48));
        replyView.setGravity(Gravity.CENTER_VERTICAL);
        reactions.addView(replyView);
        reactions.addView(spacer());
        reactions.addView(reactionGroup(ICON_SMILE, "共感した",
                comment.optInt("good", 0)));
        reactions.addView(reactionGroup(ICON_BULB, "なるほど",
                comment.optInt("insight", 0)));
        reactions.addView(reactionGroup(ICON_FROWN, "うーん",
                comment.optInt("bad", 0)));
        row.addView(reactions);

        // Prefetched replies expand inline below the comment on tap
        // (works offline; tap again to collapse).
        if (haveReplies > 0) {
            LinearLayout replyBox = col();
            replyBox.setPadding(dp(46), dp(4), 0, 0);
            replyBox.setVisibility(View.GONE);
            for (int i = 0; i < haveReplies; i++) {
                JSONObject r = replies.optJSONObject(i);
                if (r != null) replyBox.addView(replyRow(r));
            }
            if (reply > haveReplies) {
                TextView note = tv("上位" + haveReplies + "件を表示中"
                        + "（全" + reply + "件）", 11, FAINT, false);
                note.setPadding(0, dp(6), 0, 0);
                replyBox.addView(note);
            }
            row.addView(replyBox);
            View.OnClickListener toggle = v -> {
                boolean show = replyBox.getVisibility() != View.VISIBLE;
                replyBox.setVisibility(
                        show ? View.VISIBLE : View.GONE);
                replyView.setText("返信" + reply + "件"
                        + (show ? " ▲" : " ▼"));
            };
            replyView.setOnClickListener(toggle);
        } else if (reply > 0) {
            replyView.setOnClickListener(v -> Toast.makeText(this,
                    "返信は未取得です。更新すると取得します",
                    Toast.LENGTH_SHORT).show());
        }
        return row;
    }

    private View replyRow(JSONObject reply) {
        LinearLayout row = col();
        row.setPadding(0, dp(10), 0, 0);
        LinearLayout head = row();
        String name = reply.optString("name");
        TextView nameView = tv(name.isEmpty() ? "ユーザー" : name,
                13, INK, true);
        nameView.setSingleLine(true);
        nameView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        head.addView(nameView, weight(1f));
        String time = reply.optString("time");
        if (!time.isEmpty()) head.addView(tv(time, 11, FAINT, false));
        row.addView(head);
        TextView body = tv(reply.optString("text"), 14, INK, false);
        body.setLineSpacing(0, 1.5f);
        body.setPadding(0, dp(4), 0, 0);
        row.addView(body);
        LinearLayout counts = row();
        counts.setPadding(0, dp(6), 0, 0);
        counts.addView(miniReaction(ICON_SMILE, "共感した",
                reply.optInt("good", 0)));
        counts.addView(miniReaction(ICON_BULB, "なるほど",
                reply.optInt("insight", 0)));
        counts.addView(miniReaction(ICON_FROWN, "うーん",
                reply.optInt("bad", 0)));
        row.addView(counts);
        return row;
    }

    private LinearLayout miniReaction(int icon, String label, int count) {
        LinearLayout group = row();
        group.setPadding(0, 0, dp(12), 0);
        group.addView(monoIcon(icon, 15, label + "アイコン"));
        TextView text = tv(label + " " + count, 11, GRAY, false);
        text.setPadding(dp(3), 0, 0, 0);
        group.addView(text);
        return group;
    }

    private LinearLayout reactionGroup(int icon, String label, int count) {
        LinearLayout group = row();
        ImageView iconView = monoIcon(icon, 32, label + "アイコン");
        iconView.setPadding(dp(5), dp(5), dp(5), dp(5));
        iconView.setBackground(outline(BORDER, 16));
        group.addView(iconView);
        LinearLayout texts = col();
        texts.setPadding(dp(5), 0, dp(10), 0);
        texts.addView(tv(label, 10, GRAY, false));
        texts.addView(tv(NumberFormat.getInstance(Locale.JAPAN)
                .format(count), 13, INK, false));
        group.addView(texts);
        return group;
    }

    private void fetchMore(JSONObject article, int scrollY) {
        if (fetchingComments) return;
        fetchingComments = true;
        final int generation = ++commentFetchGeneration;
        final String fetchKey = currentKey();
        final String fetchUrl = article.optString("url");
        // Watchdog: 取得中… must always end. The fetch itself
        // is deadline-bounded now, but a lock queue ahead of
        // it must not pin the button for the session.
        autoHandler.postDelayed(() -> {
            if (fetchingComments
                    && generation == commentFetchGeneration) {
                fetchingComments = false;
                if (screen == Screen.DETAIL
                        && currentArticle != null) {
                    showDetail(currentArticle, scrollY);
                }
            }
        }, 90_000);
        if (screen == Screen.DETAIL) showDetail(article, scrollY);
        executor.execute(() -> {
            String message;
            JSONArray loaded = new JSONArray();
            try {
                int added = NewsStore.fetchMoreComments(this, article);
                message = added > 0
                        ? "コメントを" + added + "件追加取得しました"
                        : "追加のコメントはありませんでした";
            } catch (Throwable e) {
                message = "取得に失敗しました（オンラインで再試行してください）";
            }
            long stampAtParse = NewsStore.storeStamp(
                    this, fetchKey);
            try {
                loaded = NewsStore.load(this, fetchKey);
            } catch (Throwable ignored) {
                // Flag release below must run regardless.
            }
            String resultMessage = message;
            JSONArray loadedArticles = loaded;
            long loadedStamp = stampAtParse;
            runOnUiThread(() -> {
                if (generation != commentFetchGeneration) return;
                fetchingComments = false;
                if (isFinishing() || isDestroyed()) return;
                // Only adopt the reloaded list for the category
                // it came from, and only redraw the detail if
                // the same article is still showing.
                if (!fetchKey.equals(currentKey())) return;
                // Empty reload (store hiccup) keeps the rows
                // on screen; fetchedAt is unknown here, so
                // only the empty-result guard applies (0, 0, 0).
                if (!keepDisplayedRows(articles.length(),
                        loadedArticles.length(), 0, 0, 0)) {
                    setArticles(loadedArticles);
                    // Keep the switch-back cache in step with
                    // the freshly fetched comments.
                    Long fetched = categoryFetchedAt.get(fetchKey);
                    rememberCategory(fetchKey, loadedArticles,
                            fetched == null ? lastFetchAt : fetched);
                    if (loadedArticles.length() > 0) {
                        categoryStoreStamps.put(fetchKey,
                                loadedStamp);
                    }
                }
                JSONObject updated = article;
                for (int i = 0; i < articles.length(); i++) {
                    JSONObject o = articles.optJSONObject(i);
                    if (o != null && article.optString("url")
                            .equals(o.optString("url"))) {
                        updated = o;
                        break;
                    }
                }
                if (screen == Screen.DETAIL
                        && currentArticle != null
                        && fetchUrl.equals(
                                currentArticle.optString("url"))) {
                    showDetail(updated, scrollY);
                }
                Toast.makeText(this, resultMessage, Toast.LENGTH_SHORT)
                        .show();
            });
        });
    }

    // ASCII URL characters only, so a URL glued to Japanese text
    // (…/pathです) stops at the Japanese boundary instead of
    // swallowing the rest of the sentence.
    private static final Pattern URL_PATTERN = Pattern.compile(
            "https?://[A-Za-z0-9]"
                    + "[A-Za-z0-9\\-._~:/?#\\[\\]@!$&()*+,;=%]*");

    /**
     * Wraps http(s) URLs in URLSpans so mail bodies get tappable
     * links. Trailing sentence punctuation and unbalanced closing
     * brackets are trimmed from each match.
     */
    static SpannableString linkifyUrls(String text) {
        SpannableString result = new SpannableString(text);
        Matcher matcher = URL_PATTERN.matcher(text);
        while (matcher.find()) {
            int start = matcher.start();
            int end = matcher.end();
            while (end > start) {
                char last = text.charAt(end - 1);
                if (".,;:!?、。・…".indexOf(last) >= 0) {
                    end--;
                } else if (last == ')' || last == ']' || last == '}') {
                    char open = last == ')' ? '('
                            : last == ']' ? '[' : '{';
                    String url = text.substring(start, end);
                    long opens = url.chars()
                            .filter(c -> c == open).count();
                    long closes = url.chars()
                            .filter(c -> c == last).count();
                    if (closes <= opens) break;
                    end--;
                } else {
                    break;
                }
            }
            // Require something host-like after the scheme, and
            // censor unnatural / phishing-looking URLs: they stay
            // as plain text instead of becoming tappable links.
            String url = text.substring(start, end);
            String afterScheme = url.substring(
                    url.indexOf("://") + 3);
            if (afterScheme.isEmpty()
                    || !Character.isLetterOrDigit(
                            afterScheme.charAt(0))
                    || !isSafeLinkUrl(url)) {
                continue;
            }
            result.setSpan(new URLSpan(url), start, end,
                    Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return result;
    }

    // Brand name -> official domain suffixes. A host that merely
    // contains a well-known brand name (amazon-secure.example,
    // amazon.co.jp.evil.example, amaz0n.example) without being
    // under an official domain is treated as phishing.
    private static final String[][] BRAND_DOMAINS = {
            {"amazon", "amazon.co.jp", "amazon.com", "amazon.co.uk",
                    "amazon.de", "amazon.fr", "amazon.it", "amazon.es",
                    "amazon.ca", "amazon.com.au", "amazon.in"},
            {"rakuten", "rakuten.co.jp", "rakuten.com",
                    "rakuten-card.co.jp", "rakuten-bank.co.jp",
                    "rakuten-sec.co.jp"},
            {"smbc", "smbc.co.jp", "smbc-card.com", "smbcnikko.co.jp",
                    "smbc-gold.co.jp"},
            {"vpass", "vpass.ne.jp"},
            {"yahoo", "yahoo.co.jp", "yahoo.com", "yahoo.co.uk",
                    "yahoo.co.nz", "yahoo.ca"},
            {"google", "google.com", "google.co.jp"},
            {"apple", "apple.com", "apple.co.jp"},
            {"microsoft", "microsoft.com", "microsoft.co.jp",
                    "microsoftonline.com", "microsoft365.com"},
            {"paypal", "paypal.com", "paypal.co.jp",
                    "paypalobjects.com"},
            {"mercari", "mercari.com", "mercari.jp"},
            {"jcb", "jcb.co.jp", "jcb.com"},
            {"dcard", "d-card.jp", "dcard.docomo.ne.jp"},
            {"linepay", "linepay.me", "line.me"},
            {"kakuyomu", "kakuyomu.jp"},
            {"moneyforward", "moneyforward.com"},
            {"paypay", "paypay.ne.jp", "paypay-bank.co.jp",
                    "paypay-card.co.jp"},
            {"mufg", "mufg.jp", "mufg.com"},
            {"mizuho", "mizuhobank.co.jp", "mizuho-fg.co.jp"},
            {"japanpost", "japanpost.jp"},
            {"jp-bank", "jp-bank.japanpost.jp"},
            {"aeon", "aeon.co.jp", "aeonbank.co.jp",
                    "aeonfinancial.co.jp", "aeoncard.co.jp"},
            {"epos", "eposcard.co.jp"},
            {"docomo", "docomo.ne.jp", "nttdocomo.co.jp"},
            {"softbank", "softbank.jp", "softbank.co.jp"},
            {"kddi", "kddi.com", "kddi.co.jp"},
            {"netflix", "netflix.com"},
            {"instagram", "instagram.com"},
            {"facebook", "facebook.com"},
            {"sbi", "sbisec.co.jp", "sbigroup.co.jp",
                    "sbishinseibank.co.jp", "sbi.co.jp"},
            {"olive", "smbc-card.com", "smbc.co.jp"},
            {"yucho", "jp-bank.japanpost.jp",
                    "japanpost.jp"},
            {"familymart", "family.co.jp"},
            {"octopus", "octopusenergy.co.jp",
                    "octopus.energy"},
            {"dmm", "dmm.com", "dmm.co.jp"},
            {"nhk", "nhk.or.jp", "nhk.jp"},
    };

    // Generic URL shorteners hide the destination, so they are not
    // linkified. Official brand shorteners (amzn.to, youtu.be)
    // are not in this list.
    private static final java.util.Set<String> SHORTENER_HOSTS =
            new java.util.HashSet<>(java.util.Arrays.asList(
                    "bit.ly", "tinyurl.com", "t.co", "goo.gl",
                    "ow.ly", "is.gd", "v.gd", "buff.ly", "cutt.ly",
                    "rb.gy", "tiny.cc", "rebrand.ly", "bl.ink",
                    "shorturl.at", "x.co", "s.id", "t.ly", "u.to",
                    "qr.ae", "adf.ly", "bc.vc", "po.st", "soo.gd"));

    // TLDs heavily abused by phishing / free-domain schemes.
    private static final java.util.Set<String> SUSPICIOUS_TLDS =
            new java.util.HashSet<>(java.util.Arrays.asList(
                    "tk", "ml", "ga", "cf", "gq", "pw", "su",
                    "xyz", "top", "click", "icu", "buzz", "quest",
                    "cfd", "sbs", "lol", "bond", "cam", "rest",
                    "uno", "monster", "zip", "mov", "country",
                    "kim", "men", "party", "science", "trade",
                    "date", "faith", "loan", "download", "win",
                    "bid", "stream", "review", "accounting",
                    "cricket", "work", "support", "help",
                    "website", "space", "online", "site", "live",
                    "fun", "today", "world", "life", "club"));

    /**
     * Censors unnatural URLs before linkification. Rejected URLs
     * stay as plain text. Rules: IP-literal hosts, embedded
     * credentials, non-standard ports, punycode, malformed or
     * over-long hosts, excessive hyphens/digits/labels, abused
     * TLDs, generic shorteners, hosts stuffed with
     * login/verify-style keywords, and well-known brand names
     * appearing outside their official domains (including
     * digit-substituted spellings like amaz0n).
     */
    static boolean isSafeLinkUrl(String url) {
        int schemeEnd = url.indexOf("://");
        if (schemeEnd < 0) return false;
        boolean https = url.startsWith("https://");
        // Plain http mail links are a MITM/downgrade entry
        // point; they stay as text.
        if (!https) return false;
        String rest = url.substring(schemeEnd + 3);
        int authorityEnd = rest.length();
        for (char sep : new char[]{'/', '?', '#'}) {
            int i = rest.indexOf(sep);
            if (i >= 0) authorityEnd = Math.min(authorityEnd, i);
        }
        String authority = rest.substring(0, authorityEnd);
        // Embedded credentials (user:pass@host) hide the real host.
        if (authority.contains("@")) return false;
        if (authority.startsWith("[")) return false; // IPv6 literal
        String host = authority;
        int colon = authority.lastIndexOf(':');
        if (colon >= 0) {
            String port = authority.substring(colon + 1);
            host = authority.substring(0, colon);
            if (!port.matches("[0-9]{1,5}")) return false;
            int portNumber = Integer.parseInt(port);
            if (portNumber != (https ? 443 : 80)) return false;
        }
        host = host.toLowerCase(java.util.Locale.ROOT);
        if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
        if (host.length() < 4 || host.length() > 90) return false;
        if (host.contains("%") || host.contains("_")) return false;
        String[] labels = host.split("\\.", -1);
        if (labels.length < 2 || labels.length > 6) return false;
        int hyphens = 0;
        int digits = 0;
        int alnum = 0;
        boolean allNumeric = true;
        for (String label : labels) {
            if (label.isEmpty() || label.length() > 50) return false;
            if (label.startsWith("-") || label.endsWith("-")) {
                return false;
            }
            if (label.startsWith("xn--")) return false; // punycode
            int labelHyphens = 0;
            boolean labelNumeric = true;
            for (int i = 0; i < label.length(); i++) {
                char c = label.charAt(i);
                if (c == '-') {
                    labelHyphens++;
                } else if (c >= '0' && c <= '9') {
                    digits++;
                    alnum++;
                } else if (c >= 'a' && c <= 'z') {
                    alnum++;
                    labelNumeric = false;
                } else {
                    return false;
                }
            }
            if (!labelNumeric) allNumeric = false;
            if (labelHyphens >= 4) return false;
            hyphens += labelHyphens;
        }
        if (allNumeric) return false; // IPv4 / numeric host
        if (hyphens >= 6) return false;
        if (digits >= 10 && digits * 5 > alnum * 2) return false;
        String tld = labels[labels.length - 1];
        if (tld.length() < 2 || tld.length() > 24
                || !tld.matches("[a-z]+")) {
            return false;
        }
        if (SUSPICIOUS_TLDS.contains(tld)) return false;
        for (String shortener : SHORTENER_HOSTS) {
            if (host.equals(shortener)
                    || host.endsWith("." + shortener)) {
                return false;
            }
        }
        // Keyword-stuffed hosts (secure-login-verify-...).
        int keywords = 0;
        for (String kw : new String[]{"login", "signin",
                "verify", "verification", "secure", "account",
                "update", "confirm", "auth", "password",
                "wallet", "recover", "suspended"}) {
            if (host.contains(kw)) keywords++;
        }
        for (String label : labels) {
            for (String segment : label.split("-")) {
                switch (segment) {
                    case "login": case "signin": case "verify":
                    case "verification": case "secure":
                    case "account": case "accounts": case "update":
                    case "confirm": case "auth": case "password":
                    case "wallet": case "recover": case "suspended":
                        keywords++;
                        break;
                    default:
                        break;
                }
            }
        }
        if (keywords >= 3 || (keywords >= 2 && hyphens >= 2)) {
            return false;
        }
        // Brand impersonation, including digit-substituted
        // spellings (amaz0n, g00gle, paypa1).
        String normalized = host
                .replace('0', 'o').replace('1', 'l')
                .replace('3', 'e').replace('4', 'a')
                .replace('5', 's').replace('7', 't')
                // ama-zon / a.mazon separator tricks.
                .replace("-", "").replace(".", "");
        String path = rest.substring(authorityEnd)
                .toLowerCase(java.util.Locale.ROOT);
        for (String[] brand : BRAND_DOMAINS) {
            boolean inPath = false;
            for (int i = 1; i < brand.length; i++) {
                if (path.contains(brand[i])) {
                    inPath = true;
                    break;
                }
            }
            if (!normalized.contains(
                    brand[0].replace("-", "")) && !inPath) {
                continue;
            }
            boolean official = false;
            for (int i = 1; i < brand.length; i++) {
                if (host.equals(brand[i])
                        || host.endsWith("." + brand[i])) {
                    official = true;
                    break;
                }
            }
            if (!official) return false;
        }
        return true;
    }

    private void openUrl(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            Toast.makeText(this, "開けませんでした", Toast.LENGTH_SHORT).show();
        }
    }

    private boolean listAtTop() {
        if (listView == null || listView.getFirstVisiblePosition() != 0) {
            return false;
        }
        View first = listView.getChildAt(0);
        return first == null || first.getTop() >= listView.getPaddingTop();
    }

    static String labelAfterSwipe(String[] labels, String current,
            int direction) {
        int index = 0;
        for (int i = 0; i < labels.length; i++) {
            if (labels[i].equals(current)) index = i;
        }
        int next = Math.max(0, Math.min(labels.length - 1,
                index + direction));
        return labels[next];
    }

    /** Category labels of a ニュース service. */
    static String[] newsServiceLabels(String service) {
        return YAHOO_SOURCE.equals(service)
                ? new String[]{NewsStore.DEFAULT_CATEGORY}
                : NewsStore.sourceCategoryLabels(service);
    }

    /**
     * Swipe target inside the ニュース tab as {service, label}:
     * horizontal swipe always moves between services, each at
     * its single feed (Yahoo! is 主要). Null at the very ends
     * (Yahoo! / NHK特集), where the swipe clamps.
     */
    static String[] newsSwipeTarget(String service, String label,
            int direction) {
        int serviceIndex = 0;
        for (int i = 0; i < NEWS_SERVICES.length; i++) {
            if (NEWS_SERVICES[i].equals(service)) serviceIndex = i;
        }
        int nextService = serviceIndex + direction;
        if (nextService < 0 || nextService >= NEWS_SERVICES.length) {
            return null;
        }
        String target = NEWS_SERVICES[nextService];
        return new String[]{target, newsServiceLabels(target)[0]};
    }

    /** True once a move is decisively horizontal, not a scroll. */
    static boolean isHorizontalSwipe(float dx, float dy, float slopPx) {
        // Same strictness as the Kakuyomu tab (1.8.105): a
        // diagonal scroll start must not lock horizontal.
        return Math.abs(dx) > slopPx
                && Math.abs(dx) > Math.abs(dy) * 2.0f;
    }

    /** Pull distance (offset px in dp) that arms pull-to-refresh. */
    static final int PULL_ARM_DP = 52;

    /**
     * Horizontal-swipe destination as {source, label}, or null
     * when clamped at an end. ニュース services chain into each
     * other; other tabs clamp within their own categories.
     */
    private String[] swipeTarget(int direction) {
        if (isNewsService(selectedSource)) {
            return newsSwipeTarget(selectedSource, currentLabel(),
                    direction);
        }
        if ("メール".equals(selectedSource)) {
            String next = labelAfterSwipe(
                    new String[]{"受信トレイ", "未読"},
                    currentLabel(), direction);
            return next.equals(currentLabel())
                    ? null : new String[]{selectedSource, next};
        }
        String next = labelAfterSwipe(currentLabels(),
                currentLabel(), direction);
        return next.equals(currentLabel())
                ? null : new String[]{selectedSource, next};
    }

    /**
     * List touches: pull-to-refresh (drag down at the top) and
     * horizontal swipe to switch category. The gesture direction
     * locks on the first decisive move: horizontal locks out
     * scrolling/pull for that gesture, vertical locks out swipe,
     * and small movements fall through untouched so article taps
     * and infinite scroll behave as before.
     */
    private boolean onListTouch(View view, MotionEvent event) {
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                touchStartX = event.getX();
                pullStartY = event.getY();
                gestureDirection = GESTURE_UNDECIDED;
                gestureDownSeen = true;
                pulling = false;
                pullOffset = 0;
                return false;
            case MotionEvent.ACTION_POINTER_DOWN:
                // Second finger: abandon pull/swipe, let the list be.
                gestureDirection = GESTURE_VERTICAL;
                if (pulling) resetPull(true);
                resetSwipe(true);
                return false;
            case MotionEvent.ACTION_MOVE: {
                if (!gestureDownSeen) {
                    // Intercepted mid-gesture from a clickable
                    // child: adopt this point as the start and
                    // treat the gesture as vertical (the list
                    // already decided to scroll), so no stale
                    // coordinates can fire a swipe or pull.
                    touchStartX = event.getX();
                    pullStartY = event.getY();
                    gestureDirection = GESTURE_VERTICAL;
                    gestureDownSeen = true;
                    return false;
                }
                float dx = event.getX() - touchStartX;
                float dy = event.getY() - pullStartY;
                if (gestureDirection == GESTURE_UNDECIDED) {
                    // A downward drag at the list top is a pull,
                    // even when the finger drifts sideways at the
                    // start. This check must win over the category
                    // swipe below: on the Yahoo! tab (the only tab
                    // with horizontal swipe) a diagonal pull used
                    // to lock horizontal first, so pull-to-refresh
                    // never engaged there.
                    if (dy > dp(10) && dy >= Math.abs(dx) * 0.6f
                            && listAtTop()) {
                        gestureDirection = GESTURE_VERTICAL;
                    } else if ((currentLabels().length > 1
                            || isNewsService(selectedSource)
                            || "メール".equals(selectedSource))
                            && isHorizontalSwipe(dx, dy, dp(28))) {
                        // Category swipe inside every source tab
                        // that has subcategories.
                        gestureDirection = GESTURE_HORIZONTAL;
                        if (pulling) resetPull(false);
                        if (listView != null) {
                            listView.setPressed(false);
                            for (int i = 0;
                                    i < listView.getChildCount(); i++) {
                                listView.getChildAt(i).setPressed(false);
                            }
                        }
                    } else if (Math.abs(dy) > dp(12)
                            && Math.abs(dy)
                                    >= Math.abs(dx) * 0.6f) {
                        // Early vertical lock (either direction,
                        // Kakuyomu parity): a diagonal scroll
                        // must not be stolen by the swipe once
                        // the finger drifts sideways later.
                        gestureDirection = GESTURE_VERTICAL;
                    } else {
                        return false;
                    }
                }
                if (gestureDirection == GESTURE_HORIZONTAL) {
                    // Follow the finger with damping; extra damping
                    // at the clamped ends signals no further tab.
                    boolean atEdge = swipeTarget(dx < 0 ? 1 : -1)
                            == null;
                    float damped = dx * (atEdge ? 0.15f : 0.35f);
                    float shift = Math.max(-dp(96),
                            Math.min(dp(96), damped));
                    if (listView != null) {
                        listView.animate().cancel();
                        listView.setTranslationX(shift);
                    }
                    return true;
                }
                // While a refresh is already running (e.g. the
                // Wi-Fi auto-refresh, which takes a while on the
                // Yahoo! tab) still show the pull animation with
                // 更新中… instead of ignoring the gesture.
                if (!listAtTop()) {
                    if (pulling) resetPull(false);
                    return false;
                }
                if (dy <= dp(8)) return pulling;
                pulling = true;
                pullOffset = Math.min(dp(96), dy * 0.6f);
                if (listView != null) {
                    listView.animate().cancel();
                    listView.setTranslationY(pullOffset);
                }
                if (pullIndicator != null) {
                    pullIndicator.animate().cancel();
                    pullIndicator.setVisibility(View.VISIBLE);
                    pullIndicator.setTranslationY(pullOffset - dp(48));
                    boolean armed = pullOffset >= dp(PULL_ARM_DP);
                    pullLabel.setText(refreshCoversCurrentCategory() ? "更新中…"
                            : armed ? "離して更新" : "引っ張って更新");
                    float progress = Math.min(1f,
                            pullOffset / dp(PULL_ARM_DP));
                    stopPullSpin();
                    pullSpinner.setRotation(progress * 270f);
                    float scale = 0.7f + 0.45f * progress;
                    pullSpinner.setScaleX(scale);
                    pullSpinner.setScaleY(scale);
                    pullSpinner.setAlpha(0.45f + 0.55f * progress);
                }
                return true;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL: {
                boolean up = event.getActionMasked()
                        == MotionEvent.ACTION_UP;
                gestureDownSeen = false;
                if (gestureDirection == GESTURE_HORIZONTAL) {
                    float dx = event.getX() - touchStartX;
                    float dy = event.getY() - pullStartY;
                    gestureDirection = GESTURE_UNDECIDED;
                    // Release must still be sideways-dominant;
                    // a swipe that flowed vertical at the end
                    // falls back instead of switching.
                    String[] target = up && Math.abs(dx)
                            >= dp(SWIPE_SWITCH_THRESHOLD_DP)
                            && Math.abs(dx) > Math.abs(dy) * 1.5f
                            ? swipeTarget(dx < 0 ? 1 : -1) : null;
                    if (target != null) {
                        // The switch rebuilds the list, so the
                        // swipe translation goes away with it.
                        if (target[0].equals(selectedSource)) {
                            selectCategory(target[1]);
                        } else {
                            // Crossed into the next ニュース
                            // service at its edge category.
                            if (!YAHOO_SOURCE.equals(target[0])) {
                                selectedSub.put(target[0], target[1]);
                            }
                            selectSource(target[0]);
                        }
                    } else {
                        resetSwipe(true);
                    }
                    return true;
                }
                if (!pulling) return false;
                boolean trigger = up
                        && pullOffset >= dp(PULL_ARM_DP);
                pulling = false;
                if (trigger) {
                    pullRefreshActive = true;
                    showPullRefreshing();
                    // Already refreshing another category:
                    // queue this one behind it (refresh()
                    // joins only a same-category job) and
                    // keep the spinner up until it lands.
                    refresh(false);
                    if (!refreshing) resetPull(true);
                } else {
                    resetPull(true);
                }
                return true;
            }
            default:
                return false;
        }
    }

    private void resetSwipe(boolean animate) {
        if (listView == null) return;
        if (animate) {
            listView.animate().translationX(0).setDuration(180).start();
        } else {
            listView.animate().cancel();
            listView.setTranslationX(0);
        }
    }

    private void showPullRefreshing() {
        if (pullIndicator != null) {
            pullIndicator.setVisibility(View.VISIBLE);
            pullLabel.setText("更新中…");
            pullIndicator.animate().translationY(0).setDuration(180).start();
            stopPullSpin();
            pullSpinner.setAlpha(1f);
            pullSpinner.setScaleX(1.15f);
            pullSpinner.setScaleY(1.15f);
            float from = pullSpinner.getRotation();
            pullSpinAnimator = ObjectAnimator.ofFloat(
                    pullSpinner, "rotation", from, from + 360f);
            pullSpinAnimator.setDuration(750);
            pullSpinAnimator.setInterpolator(new LinearInterpolator());
            pullSpinAnimator.setRepeatCount(ValueAnimator.INFINITE);
            pullSpinAnimator.start();
        }
        if (listView != null) {
            listView.animate().translationY(dp(48)).setDuration(180).start();
        }
    }

    private void stopPullSpin() {
        if (pullSpinAnimator != null) {
            pullSpinAnimator.cancel();
            pullSpinAnimator = null;
        }
    }

    private void resetPull(boolean animate) {
        pulling = false;
        pullOffset = 0;
        pullRefreshActive = false;
        stopPullSpin();
        if (pullSpinner != null) {
            pullSpinner.setRotation(0f);
            pullSpinner.setScaleX(1f);
            pullSpinner.setScaleY(1f);
            pullSpinner.setAlpha(1f);
        }
        if (listView != null) {
            if (animate) {
                listView.animate().translationY(0).setDuration(180).start();
            } else {
                listView.animate().cancel();
                listView.setTranslationY(0);
            }
        }
        if (pullIndicator != null) {
            if (animate) {
                pullIndicator.animate().translationY(-dp(48))
                        .setDuration(180)
                        .withEndAction(() -> {
                            if (!pullRefreshActive) {
                                pullIndicator.setVisibility(View.GONE);
                            }
                        }).start();
            } else {
                pullIndicator.animate().cancel();
                pullIndicator.setTranslationY(-dp(48));
                pullIndicator.setVisibility(View.GONE);
            }
        }
    }

    // UI refresh watchdog. Must outlast a legitimate slow
    // refresh: feed fetch deadline 30s + enrich parallel
    // budget 90s + straggler grace/write waits. At 60s the
    // slowest source (5chまとめ: 3 feeds + 30 livedoor
    // article pages on a cold cache) was invalidated
    // mid-flight: its landing was discarded, the status
    // kept showing the previous 更新失敗, and a re-pull
    // stacked a second full refresh behind the first.
    static final long REFRESH_WATCHDOG_MS = 180_000;

    /** Queue decision while a UI refresh is running: null
     *  joins the running job (same category); otherwise the
     *  latest different-category request wins the one
     *  pending slot, and a manual request upgrades a queued
     *  silent one so its result toast is not lost. Returns
     *  {category, "1"=silent / "0"=manual}. */
    static String[] pendingRefreshAfter(String running,
            String pending, boolean pendingSilent,
            String requested, boolean silent) {
        if (requested == null || requested.equals(running)) {
            return null;
        }
        if (requested.equals(pending)) {
            return new String[] {pending,
                    pendingSilent && silent ? "1" : "0"};
        }
        return new String[] {requested, silent ? "1" : "0"};
    }

    /** Starts (or queues) a refresh of the visible category.
     *  True when the request will run: callers stamp their
     *  auto-sync throttles only then, never for a request
     *  that was dropped. */
    private boolean refresh(boolean silent) {
        return refreshCategory(currentKey(), silent);
    }

    /** Runs the queued different-category refresh, if any.
     *  Called with the single-flight flags already freed. */
    private boolean startPendingRefresh() {
        String pending = pendingRefreshCategory;
        if (pending == null) return false;
        boolean silent = pendingRefreshSilent;
        pendingRefreshCategory = null;
        pendingRefreshSilent = true;
        return refreshCategory(pending, silent);
    }

    private boolean refreshCategory(String category,
            boolean silent) {
        // Single-flight per UI: a re-pull of the running
        // category joins it instead of stacking another
        // thread on the store lock that later re-fetches in
        // full. A different category (mail opened while
        // news enriches, or vice versa) queues behind it
        // and runs on completion / watchdog instead of
        // being silently dropped.
        if (refreshing || refreshJobRunning) {
            String[] queued = pendingRefreshAfter(
                    refreshingCategory, pendingRefreshCategory,
                    pendingRefreshSilent, category, silent);
            if (queued != null) {
                pendingRefreshCategory = queued[0];
                pendingRefreshSilent = "1".equals(queued[1]);
            }
            return true;
        }
        refreshing = true;
        refreshJobRunning = true;
        refreshingCategory = category;
        final int generation = ++refreshGeneration;
        // Watchdog: never leave 更新中 stuck (a hung fetch used to
        // keep the spinner and block pull-to-refresh all session).
        autoHandler.postDelayed(() -> {
            if (refreshing && generation == refreshGeneration) {
                // Invalidate the hung job and free BOTH flags:
                // clearing only `refreshing` left
                // refreshJobRunning true, so every later
                // mail/news refresh silently no-oped for the
                // rest of the session (2026-12-25 report).
                refreshGeneration++;
                refreshing = false;
                refreshJobRunning = false;
                refreshingCategory = null;
                if (!startPendingRefresh()
                        && pullRefreshActive) {
                    resetPull(true);
                }
                if (screen == Screen.LIST) refreshList(false);
            }
        }, REFRESH_WATCHDOG_MS);
        // Only the status line changes to 更新中… here; the
        // rows themselves are unchanged until the fetch lands.
        if (screen == Screen.LIST) refreshList(false);
        // Dedicated thread: the single-thread executor also runs
        // comment fetches, and a manual mail refresh used to
        // queue behind them. The refreshing flag already
        // prevents overlapping UI refreshes.
        new Thread(() -> {
            String message;
            JSONArray loaded = new JSONArray();
            long fetched = 0;
            long errorAt = 0;
            String error = "";
            try {
                int count = NewsStore.refresh(this, category);
                message = "メール".equals(
                        NewsStore.sourceOfKey(category))
                        && !GmailImap.isConfigured(this)
                        ? "メール未設定（設定でアプリパスワードを入力）"
                        : category + " " + count
                                + "件を取得しました";
            } catch (Throwable e) {
                // Error系もここで止める: 更新でアプリを落とさない。
                message = "取得に失敗しました（"
                        + e.getClass().getSimpleName()
                        + "・オフライン表示中）";
            }
            // Stamp before parsing (see loadCategoryAsync):
            // recording it on completion lets a switch away
            // and back skip the full re-parse.
            long stampAtParse = NewsStore.storeStamp(
                    this, category);
            try {
                JSONObject meta = NewsStore.loadCategory(this, category);
                JSONArray parsed = meta.optJSONArray("articles");
                if (parsed != null) loaded = parsed;
                fetched = meta.optLong("fetchedAt", 0);
                errorAt = meta.optLong("errorAt", 0);
                error = meta.optString("error");
            } catch (Exception ignored) {
                // Never leave refreshing stuck true: pull-to-refresh
                // would silently stop working for the session.
            }
            String resultMessage = message;
            final JSONArray loadedArticles = loaded;
            final long loadedFetched = fetched;
            final long loadedErrorAt = errorAt;
            final String loadedError = error;
            final long loadedStamp = stampAtParse;
            runOnUiThread(() -> {
                // A watchdog-invalidated job must not clear
                // the flags of a newer refresh.
                if (generation == refreshGeneration) {
                    refreshJobRunning = false;
                }
                boolean current = generation == refreshGeneration
                        && category.equals(currentKey());
                boolean unchanged = current
                        && unchangedRows(category,
                                loadedArticles);
                if (unchanged) {
                    categoryFetchedAt.put(category,
                            Math.max(loadedFetched,
                                    categoryFetchedAt.getOrDefault(
                                            category, 0L)));
                } else {
                    // Cache the raw rows even when this refresh
                    // landed after a switch away (or a newer
                    // refresh superseded it): switching back then
                    // renders instantly. rememberCategory's guards
                    // keep an empty/older result from regressing
                    // rows already cached.
                    rememberCategory(category, loadedArticles,
                            loadedFetched);
                }
                if (loadedArticles.length() > 0) {
                    categoryStoreStamps.put(category,
                            loadedStamp);
                }
                if (generation != refreshGeneration) return;
                refreshing = false;
                refreshingCategory = null;
                // A queued request for another category (the
                // tab the user moved to while this ran) starts
                // now; the pull spinner stays up for it.
                boolean pendingStarted = startPendingRefresh();
                if (pullRefreshActive && !pendingStarted) {
                    resetPull(true);
                }
                if (!category.equals(currentKey())) {
                    // Swiped to another category mid-refresh: do not
                    // overwrite its list; load (and refresh if stale)
                    // the visible category instead. When the
                    // pending refresh already covers it, loading
                    // would only re-parse behind it.
                    if (screen == Screen.LIST && !pendingStarted) {
                        loadCategoryAsync(true);
                    }
                    if (!silent) {
                        Toast.makeText(this, resultMessage,
                                Toast.LENGTH_SHORT).show();
                    }
                    return;
                }
                categoryLoading = false;
                // A failed refresh reads back as an empty (or
                // older) store: keep the cached rows on
                // screen, update only error/status below.
                if (!unchanged
                        && !keepDisplayedRows(articles.length(),
                        loadedArticles.length(), lastFetchAt,
                        loadedFetched, loadedErrorAt)) {
                    setArticles(loadedArticles);
                }
                lastFetchAt = Math.max(lastFetchAt, loadedFetched);
                lastErrorAt = loadedErrorAt;
                lastError = loadedError;
                if (screen == Screen.LIST) {
                    refreshList(!unchanged);
                }
                if (screen == Screen.LIST
                        && "メール".equals(selectedSource)) {
                    openPendingMail();
                }
                if (!silent) {
                    Toast.makeText(this, resultMessage,
                            Toast.LENGTH_SHORT).show();
                }
            });
        }, "news-refresh").start();
        return true;
    }

    /** Predictive back (Android 14, minSdk 34): the
     *  manifest opts in, so gesture/button back arrives
     *  through the dispatcher instead of onBackPressed();
     *  delegate to the same logic so XXX/Kakuyomu
     *  internal navigation keeps working. */
    private void registerPredictiveBack() {
        getOnBackInvokedDispatcher()
                .registerOnBackInvokedCallback(
                        android.window.OnBackInvokedDispatcher
                                .PRIORITY_DEFAULT,
                        this::onBackPressed);
    }

    /** AQUOS R7 high-refresh IGZO panel: ask for the
     *  fastest mode it offers. Hint only (preferred-
     *  RefreshRate); resolution is left alone, and a
     *  60Hz-only display is untouched. */
    static void preferHighRefreshRate(
            android.app.Activity activity) {
        try {
            android.view.Display display =
                    activity.getDisplay();
            if (display == null) return;
            float best = 0f;
            for (android.view.Display.Mode mode
                    : display.getSupportedModes()) {
                best = Math.max(best,
                        mode.getRefreshRate());
            }
            if (best <= 60f) return;
            android.view.Window window =
                    activity.getWindow();
            android.view.WindowManager.LayoutParams lp =
                    window.getAttributes();
            lp.preferredRefreshRate = best;
            window.setAttributes(lp);
        } catch (Throwable ignored) {
        }
    }

    /** Back: comments -> article -> list; on the top screen, exit. */
    @Override
    public void onBackPressed() {
        if (screen == Screen.XXX) {
            if (xxxPlayer == null || !xxxPlayer.onBackPressed()) {
                selectSource(sourceBeforeXxx);
            }
        } else if (screen == Screen.KAKUYOMU
                && kakuyomuViewer != null
                && kakuyomuViewer.onBackPressed()) {
            // Internal Kakuyomu navigation consumed the press.
        } else if (screen == Screen.AI_SEARCH) {
            if (aiSearchShowingInput) {
                if (aiSearchHasResults
                        && aiSearchWebView != null
                        && !aiSearchInputFromArticle) {
                    showAiSearchResults(null);
                } else {
                    closeGoogleAiSearch();
                }
            } else if (aiSearchWebView != null
                    && aiSearchWebView.canGoBack()) {
                aiSearchWebView.goBack();
            } else {
                closeGoogleAiSearch();
            }
        } else if (screen == Screen.SETTINGS) {
            leaveSettings();
        } else if (screen == Screen.DETAIL) {
            pendingTransition = TRANSITION_BACK;
            showList();
        } else {
            finish();
        }
    }
}
