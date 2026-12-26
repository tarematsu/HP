package com.tarematsu.news;

import android.app.Activity;
import android.app.Dialog;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.LruCache;
import android.webkit.MimeTypeMap;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaPlayer;
import android.net.Uri;
import android.content.Context;
import android.os.Handler;
import android.os.LocaleList;
import android.os.Looper;
import android.text.InputType;
import android.text.Layout;
import android.text.Spannable;
import android.text.method.ArrowKeyMovementMethod;
import android.text.style.URLSpan;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.MediaController;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.widget.VideoView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * フェリス tab (2026-12-25 user request, renamed from
 * Muse the same day): reproduces the main
 * chat inside くらし. History is the merged cloud record
 * (Felis replies the bridge posts + user messages, both
 * phone-typed and main-chat-observed; last 200 kept per side
 * in R2, paired-device reads only). Sending reuses the
 * reply queue, so a message typed here lands in the main
 * chat and the answer returns through the same history.
 * While the tab is visible it long-polls the history
 * endpoint, so new replies appear without a manual refresh;
 * the resident notification/voice path is unchanged.
 * Privacy: history lives in memory only (never written to
 * disk on the phone), and FLAG_SECURE is on while the tab
 * is shown so the chat stays out of recents/screenshots.
 *
 * Sending attachments (2026-12-25 user request): the +
 * button picks files (images/video/audio/any file, up to
 * 10); bytes upload to the paired cloud attachment store
 * under user/kurashi-attachments/, then the reply-queue
 * message carries the same [kind:mime workspace/...] refs
 * the main chat uses, so this tab renders them and the
 * bridge forwards them into the main chat. The VM
 * downloader materializes the bytes into the workspace
 * and the bridge waits for its marker, so Felis can open
 * the file when the message lands. Picked bytes are read
 * in memory only; nothing is copied to phone storage.
 */
final class MuseChatViewer {
    static final String SOURCE = "フェリス";
    // Muse app handoff (2026-12-26 user request):
    // secure-card entry and browser work only run in
    // the Muse app, so messages about those scenes get
    // a button that opens it. Package of "Muse from
    // Meta" on Google Play; the manifest <queries>
    // MAIN/LAUNCHER declaration already makes it
    // visible to getLaunchIntentForPackage.
    static final String MUSE_APP_PACKAGE =
            "com.facebook.aura";
    private static final String[] MUSE_HANDOFF_CUES = {
            "セキュアカード", "承認カード",
            "Secure Vault", "セキュア保管庫",
            "ブラウザでログイン", "ブラウザログイン",
            "ブラウザ操作", "ブラウザで開いて",
            "Museアプリで", "Museアプリを開",
            "Museアプリへ", "Museアプリに"};

    /** True when a message is about a scene that needs
     *  the Muse app (secure card / browser work). */
    static boolean needsMuseApp(String text) {
        if (text == null || text.isEmpty()) return false;
        for (String cue : MUSE_HANDOFF_CUES) {
            if (text.contains(cue)) return true;
        }
        return false;
    }

    private void openMuseApp() {
        Intent intent = activity.getPackageManager()
                .getLaunchIntentForPackage(
                        MUSE_APP_PACKAGE);
        if (intent != null) {
            intent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                activity.startActivity(intent);
                return;
            } catch (Exception ignored) {
                // fall through to the store page
            }
        }
        // Not installed (or launch refused): Play Store
        // page for the same package, web as last resort.
        String[] urls = {
                "market://details?id=" + MUSE_APP_PACKAGE,
                "https://play.google.com/store/apps/"
                        + "details?id=" + MUSE_APP_PACKAGE};
        for (String url : urls) {
            try {
                activity.startActivity(new Intent(
                        Intent.ACTION_VIEW, Uri.parse(url)));
                return;
            } catch (Exception ignored) {
                // try the next route
            }
        }
        Toast.makeText(activity,
                "Museアプリを開けなかったよ",
                Toast.LENGTH_SHORT).show();
    }
    static final int REQUEST_ATTACH = 4210;
    static final String ATTACH_PREFIX =
            "user/kurashi-attachments/";
    private static final int MAX_ATTACH_FILES = 10;
    private static final long MAX_ATTACH_BYTES =
            20L * 1024 * 1024;
    private static final long MAX_ATTACH_TOTAL_BYTES =
            30L * 1024 * 1024;

    private static final int BG = Color.rgb(17, 20, 24);
    private static final int BG2 = Color.rgb(27, 31, 38);
    private static final int INK = Color.rgb(242, 244, 247);
    private static final int GRAY = Color.rgb(154, 163, 175);
    private static final int FAINT = Color.rgb(110, 119, 130);
    private static final int BORDER = Color.rgb(44, 50, 59);
    private static final int BLUE = Color.rgb(84, 150, 235);
    private static final int USER_BG = Color.rgb(31, 78, 140);
    // Speaker bubble colours (2026-12-26 user request):
    // Felis rose, Sakura black-purple; the tablet panel
    // dialogue bar uses the same split.
    private static final int FELIS_BG = Color.rgb(74, 38, 52);
    private static final int SAKURA_BG = Color.rgb(38, 28, 52);
    // Past LLM-jp replies (history compat only,
    // mode toggle removed 2026-12-27): teal bubble.
    private static final int LLMJ_BG = Color.rgb(24, 58, 54);
    private static final int FELIS_NAME =
            Color.rgb(240, 168, 188);
    private static final int SAKURA_NAME =
            Color.rgb(201, 167, 235);

    static final class Message {
        final String role;
        final String text;
        long ts;
        // pending/failed are mutable: a locally-sent bubble
        // stays on screen as 送信中… until the same text comes
        // back through history, and turns into a tappable
        // retry on error instead of disappearing.
        boolean pending;
        boolean failed;
        String error = "";
        final boolean partial;
        // Outgoing attachments (local sends only): the
        // picked Uris plus the cloud/workspace path, name
        // and mime chosen for each, kept so a failed send
        // can re-upload to the same paths on retry.
        List<Uri> attachUris;
        List<String> attachPaths;
        List<String> attachNames;
        List<String> attachMimes;
        // Cloud message id ("" for local sends): the key
        // for longest-text-wins merging across polls.
        final String id;

        Message(String role, String text, long ts,
                boolean pending) {
            this(role, text, ts, pending, false);
        }

        Message(String role, String text, long ts,
                boolean pending, boolean partial) {
            this(role, text, ts, pending, partial, "");
        }

        Message(String role, String text, long ts,
                boolean pending, boolean partial, String id) {
            this.role = role;
            this.text = text;
            this.ts = ts;
            this.pending = pending;
            this.partial = partial;
            this.id = id == null ? "" : id;
        }
    }

    /** One running-work entry for the floating panel at
     *  the top of the tab (2026-12-25 user request). The
     *  bridge derives these from gadget agent.status /
     *  task.status events; no model tokens are spent. */
    static final class WorkItem {
        final String id;
        final String title;
        final String state;
        final String detail;
        final long started;

        WorkItem(String id, String title, String state,
                long started) {
            this(id, title, state, "", started);
        }

        WorkItem(String id, String title, String state,
                String detail, long started) {
            this.id = id;
            this.title = title;
            this.state = state;
            this.detail = detail == null ? "" : detail;
            this.started = started;
        }
    }

    static List<WorkItem> parseActivity(JSONArray array) {
        List<WorkItem> items = new ArrayList<>();
        if (array == null) return items;
        for (int i = 0; i < array.length()
                && items.size() < 32; i++) {
            JSONObject item = array.optJSONObject(i);
            if (item == null) continue;
            String title = item.optString("title", "").trim();
            if (title.isEmpty()) continue;
            items.add(new WorkItem(
                    item.optString("id", ""), title,
                    item.optString("state", "").trim(),
                    item.optString("detail", "").trim(),
                    item.optLong("started", 0)));
        }
        return items;
    }

    /** Concrete elapsed label: "45秒経過" / "11分経過" /
     *  "2時間15分経過" (2026-12-25 user request: no vague
     *  開始直後 / bare 分). */
    static String elapsedLabel(long started, long nowMs) {
        long seconds = Math.max(0,
                (nowMs - started) / 1_000);
        if (seconds < 60) return seconds + "秒経過";
        long minutes = seconds / 60;
        if (minutes < 60) return minutes + "分経過";
        long hours = minutes / 60;
        long rest = minutes % 60;
        return rest == 0 ? hours + "時間経過"
                : hours + "時間" + rest + "分経過";
    }

    /** Panel body lines, or "" when nothing is running
     *  (panel hidden). Elapsed only, e.g.
     *  チャット：…（11分経過） (2026-12-25 user request:
     *  no state / start clock). The spinning indicator is
     *  a real ProgressBar per row in renderWorkPanel, so
     *  no bullet character is baked into the text. */
    static String activityPanelText(List<WorkItem> items,
            long nowMs) {
        if (items == null || items.isEmpty()) return "";
        StringBuilder out = new StringBuilder();
        out.append("作業中 ").append(items.size()).append("件");
        int shown = Math.min(items.size(), 4);
        for (int i = 0; i < shown; i++) {
            WorkItem item = items.get(i);
            // Bridge titles already carry Muse{n} /
            // LLM-jp{n} (2026-12-27); legacy bare labels
            // map to the same scheme.
            String title = switch (item.title) {
                case "フェリス" -> "Muse";
                case "サブ作業" -> "Muse1";
                default -> item.title;
            };
            out.append("\n").append(title);
            if (item.started > 0) {
                out.append("（")
                        .append(elapsedLabel(
                                item.started, nowMs))
                        .append("）");
            }
            // Concrete current step as a second line
            // (2026-12-27): gadget activity_text via the
            // bridge, e.g. the tool/step running now.
            if (!item.detail.isEmpty()
                    && !title.endsWith(item.detail)) {
                out.append("\n　").append(item.detail);
            }
        }
        if (items.size() > shown) {
            out.append("\n他 ").append(items.size() - shown)
                    .append("件");
        }
        return out.toString();
    }

    /** Token usage for the tab header
     *  (2026-12-26 user request: percent + horizontal bar
     *  at the top right). Same R2 payload the Web panel
     *  reads (aggregation job pushes weekly_percent,
     *  paired-device GET, no D1 rows). Returns percent
     *  0..100, or -1 when missing/invalid/too stale, in
     *  which case the header shows nothing. The job
     *  pushes once a day, so up to ~a day old is normal;
     *  beyond 72h the number would mislead, so hide it. */
    static final long TOKEN_MAX_AGE_MS =
            72L * 60 * 60 * 1000;

    static double parseWeeklyTokenPercent(
            JSONObject json, long nowMs) {
        if (json == null) return -1;
        double percent = json.optDouble(
                "weeklyPercent", Double.NaN);
        if (!Double.isFinite(percent)
                || percent < 0 || percent > 100) {
            return -1;
        }
        String updatedAt = json.optString("updatedAt", "");
        if (!updatedAt.isEmpty()) {
            try {
                long updatedMs = java.time.Instant
                        .parse(updatedAt).toEpochMilli();
                if (nowMs - updatedMs > TOKEN_MAX_AGE_MS) {
                    return -1;
                }
            } catch (Exception ignored) {
                return -1;
            }
        }
        return Math.round(percent * 10) / 10.0;
    }

    /** "12/24〜 42%": the period is the user's
     *  reset-anchored cycle (starts on the 24th,
     *  2026-12-26 report), pushed as periodStart by
     *  the aggregation job so it rolls over on its
     *  own. Falls back to 今期 for older payloads.
     *  One decimal only when needed. */
    static String tokenUsageLabel(
            double percent, String periodLabel) {
        if (percent < 0) return "";
        String value = percent == Math.floor(percent)
                ? String.valueOf((long) percent)
                : String.format(Locale.US, "%.1f", percent);
        String head = periodLabel == null
                || periodLabel.isEmpty()
                ? "今期" : periodLabel;
        return head + " " + value + "%";
    }

    /** "12/24〜" from periodStart (JST), or "". */
    static String parseTokenPeriodLabel(JSONObject json) {
        if (json == null) return "";
        String start = json.optString("periodStart", "");
        if (start.isEmpty()) return "";
        try {
            java.time.ZonedDateTime zoned =
                    java.time.Instant.parse(start)
                            .atZone(java.time.ZoneId
                                    .of("Asia/Tokyo"));
            return zoned.getMonthValue() + "/"
                    + zoned.getDayOfMonth() + "〜";
        } catch (Exception ignored) {
            return "";
        }
    }

    /** "12/31リセット" from periodEnd (JST), or "" for
     *  older payloads (2026-12-26 user request: the date
     *  shown is the reset date). */
    static String parseTokenResetLabel(JSONObject json) {
        if (json == null) return "";
        String end = json.optString("periodEnd", "");
        if (end.isEmpty()) return "";
        try {
            java.time.ZonedDateTime zoned =
                    java.time.Instant.parse(end)
                            .atZone(java.time.ZoneId
                                    .of("Asia/Tokyo"));
            return zoned.getMonthValue() + "/"
                    + zoned.getDayOfMonth() + "リセット";
        } catch (Exception ignored) {
            return "";
        }
    }

    /** "44%" / "42.4%", or "" when hidden. */
    static String tokenPercentLabel(double percent) {
        if (percent < 0) return "";
        String value = percent == Math.floor(percent)
                ? String.valueOf((long) percent)
                : String.format(Locale.US, "%.1f", percent);
        return value + "%";
    }

    /** Fill of the horizontal 100%-scale bar, clamped
     *  0..100 (2026-12-26 user request: how much of the
     *  full 100% is used, at a glance). */
    /** Workers AI today (UTC day) from the same payload:
     *  {workersAi:{day,neurons,limit}}. Returns neurons
     *  used today, 0 when the stored day already rolled
     *  over, or -1 when absent/invalid (hide the row).
     *  Free allocation is 10,000 neurons/day. */
    static final double WORKERS_AI_FREE_NEURONS = 10000;

    static double parseWorkersAiNeurons(
            JSONObject json, long nowMs) {
        if (json == null) return -1;
        JSONObject usage = json.optJSONObject("workersAi");
        if (usage == null) return -1;
        double neurons = usage.optDouble(
                "neurons", Double.NaN);
        String day = usage.optString("day", "");
        if (!Double.isFinite(neurons) || neurons < 0
                || !day.matches("\\d{4}-\\d{2}-\\d{2}")) {
            return -1;
        }
        String today = java.time.Instant
                .ofEpochMilli(nowMs)
                .atZone(java.time.ZoneOffset.UTC)
                .toLocalDate().toString();
        return day.equals(today) ? neurons : 0;
    }

    /** Row title; the percent lives inside the bar
     *  (2026-12-27 user request). */
    static String workersAiLabel(double neurons) {
        if (neurons < 0) return "";
        return "Workers AI使用量";
    }

    /** Workers AI resets at UTC midnight, i.e. 9:00
     *  JST; no date, just the time (2026-12-27). */
    static String workersAiResetLabel() {
        return "9:00リセット";
    }

    /** Percent of the 10,000/day free allocation. */
    static String workersAiPercentLabel(double neurons) {
        if (neurons < 0) return "";
        return tokenPercentLabel(
                neurons / WORKERS_AI_FREE_NEURONS * 100);
    }

    static float workersAiBarFillPercent(double neurons) {
        if (!Double.isFinite(neurons) || neurons < 0) {
            return 0f;
        }
        return (float) Math.min(100,
                neurons / WORKERS_AI_FREE_NEURONS * 100);
    }

    static float tokenBarFillPercent(double percent) {
        if (!Double.isFinite(percent) || percent < 0) {
            return 0f;
        }
        return (float) Math.min(100, percent);
    }

    private final Activity activity;
    private final Supplier<LinearLayout> bottomNav;
    private final Runnable openSettings;
    private final Handler handler =
            new Handler(Looper.getMainLooper());

    // Cache-first: the last fetched history renders instantly
    // on re-entry while a fresh long-poll runs behind it.
    private final List<Message> messages = new ArrayList<>();
    // Locally-sent bubbles not yet confirmed in history.
    // Kept apart from `messages` so a history long-poll
    // (which replaces the fetched list wholesale) can never
    // wipe a just-sent message before the queue echo lands.
    private final List<Message> localPending = new ArrayList<>();
    private String knownStamp = "";
    private boolean loaded;
    private boolean visible;
    private int generation;
    private ScrollView scroll;
    private LinearLayout bubbleColumn;
    // Pinned to the newest message (2026-12-26 report:
    // sitting at the bottom untouched, the view drifted
    // slightly upward). Causes: async image/audio rows
    // growing after scrollToBottom's single post, partial
    // text growing after layout, and viewport resizes
    // (keyboard/insets) clamping scrollY. While pinned,
    // every content/viewport layout change re-pins; a
    // user scroll away from the bottom unpins, scrolling
    // back re-pins.
    private boolean pinnedToBottom = true;
    private boolean expandRestore;
    private LinearLayout tokenBox;
    private TextView tokenDateLabel;
    private TextView tokenPercentLabel;
    private FrameLayout tokenGraph;
    private LinearLayout tokenBar;
    private TextView tokenTitleView;
    private LinearLayout tokenTitleRow;
    private TextView workersAiLabel;
    private LinearLayout workersAiTitleRow;
    private TextView workersAiDateLabel;
    private FrameLayout workersAiGraph;
    private LinearLayout workersAiBar;
    private TextView workersAiPercentLabel;
    private double workersAiNeurons = -1;
    private double tokenPercent = -1;
    private String tokenPeriodLabel = "";
    private long tokenFetchedAt;
    private LinearLayout workPanel;
    private TextView workPanelText;
    private String workPanelSignature = null;
    private List<WorkItem> activityItems = new ArrayList<>();
    // Elapsed labels (x秒/分経過) must stay current even
    // when no history change arrives: re-render the panel
    // text every 10s while the tab is visible and work is
    // running. Text is only set when it actually changes.
    private boolean workPanelTickScheduled;
    private final Runnable workPanelTick = () -> {
        workPanelTickScheduled = false;
        if (!visible || activityItems.isEmpty()) return;
        renderWorkPanel();
    };
    private EditText input;

    // ---- Always-on voice input (2026-12-26 user
    // request), tablet chibi-asr style: while this tab
    // is visible the mic stays on, final segments
    // accumulate, and ~2s of silence auto-sends the
    // utterance when it has >=2 counted characters
    // (tablet gate is >=3; user asked for 2 here). A
    // lone "help" never sends. Recognition pauses
    // while Felis/Sakura read-aloud plays so she does
    // not transcribe herself. Leaving the tab (hide)
    // stops everything; XXX never shows this tab, so
    // the XXX no-voice rule is untouched. Recognition
    // runs only while the chat tab (or the home
    // screen) is in front: background always-on was
    // dropped 2026-12-27, so activity pause cancels
    // recognition and drops the microphone FGS type.
    static final int REQUEST_MIC = 4211;
    static final long VOICE_SILENCE_SEND_MS = 1_200;
    // Recognizer finalize wait. 700/400ms (1.8.278,
    // softened to 900/600ms in 1.8.280) clipped
    // utterance tails and split one phrase into
    // fragments that each auto-sent (2026-12-27
    // report). Back to 1500/1000ms; the adaptive
    // auto-send cutoff below keeps the speed.
    // Shared with the home screen recognizer.
    static final long VOICE_COMPLETE_SILENCE_MS = 1_500;
    static final long VOICE_POSSIBLY_COMPLETE_SILENCE_MS =
            1_000;
    static final int VOICE_MIN_CHARS = 2;
    private android.speech.SpeechRecognizer recognizer;
    // On-device first; flipped on network/language
    // errors so recognition also works on mobile data
    // when the on-device ja-JP model is missing
    // (2026-12-27 user question: ASR on 4G?).
    private boolean voicePreferOnDevice = true;
    private boolean recognizerOnDevice;
    private boolean voiceListening;
    private boolean voicePaused;
    // Flapping guards (2026-12-27 report: recognition
    // toggled on/off rapidly and the app seemed to fall).
    // The gate tick must respect the error backoff instead
    // of restarting at its own 250ms cadence, yield must
    // stay clear a while before restarting (TTS chunk gaps
    // otherwise cancel/restart repeatedly), and an
    // intentional cancel must not schedule a second restart
    // via its onError.
    static final long VOICE_YIELD_STABLE_MS = 900;
    static final long VOICE_WATCHDOG_MS = 20_000;
    private long voiceNextRestartAt;
    private long voiceYieldClearSince;
    private long voiceLastCallbackAt;
    private boolean voiceCancelExpected;
    private int voiceErrorStreak;
    private boolean voiceWanted;
    private boolean voiceForeground = true;
    private final StringBuilder voiceBuffer =
            new StringBuilder();
    private String voicePartial = "";
    private TextView micView;
    private final Runnable voiceSilenceSend =
            this::flushVoiceBuffer;
    private final Runnable voiceRestart = () -> {
        if (voiceWanted && !voicePaused) {
            startListeningOnce();
        }
    };
    private final Runnable voiceGateTick = new Runnable() {
        @Override public void run() {
            if (!voiceWanted || !voiceForeground) return;
            long now = System.currentTimeMillis();
            if (audioYieldActive()
                    || FelisInbox.isXxxOpen()) {
                voiceYieldClearSince = 0;
                // She is speaking: drop the mic so her
                // own voice is never recognized.
                if (voiceListening) {
                    voicePartial = "";
                    cancelRecognizerExpected();
                    renderMic();
                }
            } else {
                if (voiceYieldClearSince == 0) {
                    voiceYieldClearSince = now;
                }
                if (voiceListening
                        && voiceLastCallbackAt > 0
                        && now - voiceLastCallbackAt
                                > VOICE_WATCHDOG_MS) {
                    // Session never called back (dead
                    // recognizer service): reset instead
                    // of staying stuck "listening" (or
                    // churning) forever.
                    cancelRecognizerExpected();
                    scheduleVoiceRestart(1_500);
                    renderMic();
                } else if (!voiceListening && !voicePaused
                        && voiceGateMayStart(now,
                                voiceNextRestartAt,
                                voiceYieldClearSince)) {
                    startListeningOnce();
                }
            }
            handler.postDelayed(this, 250);
        }
    };

    /** Pure gate, unit-tested: the gate tick may start
     *  recognition only after the error backoff has
     *  elapsed AND yield has stayed clear for
     *  VOICE_YIELD_STABLE_MS (hysteresis against TTS
     *  chunk gaps). yieldClearSince=0 means yield is
     *  active or has not been observed clear yet. */
    static boolean voiceGateMayStart(long now,
            long nextRestartAt, long yieldClearSince) {
        return now >= nextRestartAt
                && yieldClearSince > 0
                && now - yieldClearSince
                        >= VOICE_YIELD_STABLE_MS;
    }

    /** Single restart scheduler: dedupes pending restarts
     *  and records the backoff deadline the gate respects. */
    private void scheduleVoiceRestart(long delayMs) {
        handler.removeCallbacks(voiceRestart);
        voiceNextRestartAt = System.currentTimeMillis()
                + delayMs;
        handler.postDelayed(voiceRestart, delayMs);
    }

    /** Intentional cancel: its onError is expected and
     *  must not schedule another restart. */
    private void cancelRecognizerExpected() {
        voiceListening = false;
        if (recognizer != null) {
            voiceCancelExpected = true;
            try { recognizer.cancel(); }
            catch (Throwable ignored) {}
        }
    }

    /** Counted characters for the auto-send gate:
     *  punctuation/space do not count (tablet rule). */
    static int voiceCountedChars(String text) {
        if (text == null) return 0;
        int n = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (" \t\n。、！？!?・…,.".indexOf(c) < 0) n++;
        }
        return n;
    }

    /** Pure gate, unit-tested: auto-send only >=2
     *  counted chars, and never a lone "help". */
    static boolean voiceShouldSend(String text) {
        if (text == null) return false;
        String trimmed = text.trim();
        return voiceCountedChars(trimmed) >= VOICE_MIN_CHARS
                && !"help".equalsIgnoreCase(trimmed);
    }

    /** Pure yield gate (unit-tested): recognition
     *  pauses for phone/LINE calls (audio mode), other
     *  apps' video/music playback, and our own
     *  read-aloud, so it never competes for the mic or
     *  transcribes them (2026-12-27 user request). */
    static boolean voiceShouldYield(int audioMode,
            boolean musicActive, boolean ownVoiceBusy) {
        return ownVoiceBusy || musicActive
                || audioMode == android.media.AudioManager
                        .MODE_IN_CALL
                || audioMode == android.media.AudioManager
                        .MODE_IN_COMMUNICATION;
    }

    /** Pure gate, unit-tested: errors that mean this
     *  recognizer kind cannot work here (no network
     *  route, server failure, ja-JP model missing), so
     *  the other kind should be tried instead of
     *  retrying the same one forever. Silence / busy /
     *  permission errors never switch. */
    static boolean voiceShouldSwitchRecognizer(int error) {
        return error == android.speech.SpeechRecognizer
                        .ERROR_NETWORK
                || error == android.speech.SpeechRecognizer
                        .ERROR_NETWORK_TIMEOUT
                || error == android.speech.SpeechRecognizer
                        .ERROR_SERVER
                || error == android.speech.SpeechRecognizer
                        .ERROR_LANGUAGE_NOT_SUPPORTED
                || error == android.speech.SpeechRecognizer
                        .ERROR_LANGUAGE_UNAVAILABLE;
    }

    private boolean audioYieldActive() {
        android.media.AudioManager am = activity
                .getSystemService(
                        android.media.AudioManager.class);
        if (am == null) return FelisInbox.voiceBusy();
        // isMusicActive covers other apps' video/music;
        // our own read-aloud is voiceBusy. No audio
        // focus is requested, so playback is never
        // ducked or paused by recognition.
        return voiceShouldYield(am.getMode(),
                am.isMusicActive(),
                FelisInbox.voiceBusy());
    }

    private void renderMic() {
        if (micView == null) return;
        micView.setText(voicePaused ? "🔇" : "🎙");
        micView.setAlpha(voiceListening ? 1f : 0.45f);
        micView.setContentDescription(voicePaused
                ? "音声入力は一時停止中、タップで再開"
                : "音声入力オン、タップで一時停止");
    }

    private void startVoiceInput() {
        voiceWanted = true;
        renderMic();
        if (activity.checkSelfPermission(
                android.Manifest.permission.RECORD_AUDIO)
                != android.content.pm.PackageManager
                        .PERMISSION_GRANTED) {
            setStatus("音声入力にはマイクの許可がいるよ");
            activity.requestPermissions(new String[]{
                    android.Manifest.permission.RECORD_AUDIO},
                    REQUEST_MIC);
            return;
        }
        voiceForeground = true;
        voiceNextRestartAt = 0;
        voiceCancelExpected = false;
        // First start is immediate; hysteresis applies
        // after a yield episode, not on tab entry.
        voiceYieldClearSince = System.currentTimeMillis()
                - VOICE_YIELD_STABLE_MS;
        handler.removeCallbacks(voiceGateTick);
        handler.post(voiceGateTick);
    }

    void onMicPermissionGranted() {
        if (visible) startVoiceInput();
    }

    /** Activity paused (another app in front):
     *  recognition stops; an already-spoken buffer
     *  still sends. Resume re-arms on the chat tab. */
    void onActivityPause() {
        if (!voiceWanted) return;
        flushVoiceBuffer();
        voiceForeground = false;
        handler.removeCallbacks(voiceGateTick);
        handler.removeCallbacks(voiceRestart);
        handler.removeCallbacks(voiceSilenceSend);
        voiceNextRestartAt = 0;
        voiceYieldClearSince = 0;
        // Keep cancelExpected set: the onError lands
        // after pause and must not schedule a restart
        // in the background.
        cancelRecognizerExpected();
        MailIdleService.setVoiceInputWanted(
                activity, false);
        renderMic();
    }

    void onActivityResume() {
        voiceForeground = true;
        voiceYieldClearSince = System.currentTimeMillis()
                - VOICE_YIELD_STABLE_MS;
        if (visible && voiceWanted) {
            handler.removeCallbacks(voiceGateTick);
            handler.post(voiceGateTick);
        }
    }

    private void stopVoiceInput() {
        voiceWanted = false;
        // Drop the microphone FGS type with the tab.
        MailIdleService.setVoiceInputWanted(
                activity, false);
        voiceListening = false;
        voiceBuffer.setLength(0);
        voicePartial = "";
        voiceNextRestartAt = 0;
        voiceYieldClearSince = 0;
        voiceCancelExpected = false;
        handler.removeCallbacks(voiceGateTick);
        handler.removeCallbacks(voiceRestart);
        handler.removeCallbacks(voiceSilenceSend);
        if (recognizer != null) {
            try { recognizer.destroy(); }
            catch (Throwable ignored) {}
            recognizer = null;
        }
        renderMic();
    }

    private void ensureRecognizer() {
        if (recognizer != null) return;
        // On-device first (local recognition, like
        // chibi-asr, network-free); the default service
        // is the fallback and may use mobile data. After
        // a switch error the preference flips, so a
        // missing on-device ja-JP model cannot silence
        // recognition on 4G (2026-12-27).
        boolean onDeviceAvailable =
                android.os.Build.VERSION.SDK_INT >= 31
                && android.speech.SpeechRecognizer
                        .isOnDeviceRecognitionAvailable(
                                activity);
        boolean defaultAvailable = android.speech
                .SpeechRecognizer
                .isRecognitionAvailable(activity);
        if (voicePreferOnDevice && onDeviceAvailable) {
            recognizer = android.speech.SpeechRecognizer
                    .createOnDeviceSpeechRecognizer(
                            activity.getApplicationContext());
            recognizerOnDevice = true;
        } else if (defaultAvailable) {
            recognizer = android.speech.SpeechRecognizer
                    .createSpeechRecognizer(
                            activity.getApplicationContext());
            recognizerOnDevice = false;
        } else if (onDeviceAvailable) {
            recognizer = android.speech.SpeechRecognizer
                    .createOnDeviceSpeechRecognizer(
                            activity.getApplicationContext());
            recognizerOnDevice = true;
        }
        if (recognizer == null) return;
        try {
            recognizer.setRecognitionListener(
                new android.speech.RecognitionListener() {
            @Override public void onReadyForSpeech(
                    android.os.Bundle params) {
                voiceLastCallbackAt =
                        System.currentTimeMillis();
            }
            @Override public void onBeginningOfSpeech() {
                // Do NOT cancel the silence-send timer:
                // recognizer restarts fire this every cycle
                // (<2s), so cancelling here meant auto-send
                // never fired (2026-12-26 report). Only
                // result updates re-arm the timer.
            }
            @Override public void onRmsChanged(float db) {}
            @Override public void onBufferReceived(
                    byte[] buffer) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onPartialResults(
                    android.os.Bundle partial) {
                voiceLastCallbackAt =
                        System.currentTimeMillis();
                String text = firstResult(partial);
                if (voiceBuffer.length() == 0) {
                    text = voiceDedupIncoming(text);
                }
                if (text.isEmpty()
                        || text.equals(voicePartial)) return;
                voicePartial = text;
                voiceErrorStreak = 0;
                fillVoiceInput();
                scheduleSilenceSend();
            }
            @Override public void onResults(
                    android.os.Bundle results) {
                voiceLastCallbackAt =
                        System.currentTimeMillis();
                voiceListening = false;
                String text = voiceCorrect(
                        bestResult(results));
                voicePartial = "";
                if (voiceBuffer.length() == 0) {
                    text = voiceDedupIncoming(text);
                }
                if (!text.isEmpty()) {
                    String merged = voiceMergeBuffer(
                            voiceBuffer.toString(), text);
                    voiceBuffer.setLength(0);
                    voiceBuffer.append(merged);
                    voiceErrorStreak = 0;
                    fillVoiceInput();
                    scheduleSilenceSend();
                }
                renderMic();
                scheduleVoiceRestart(100);
            }
            @Override public void onError(int error) {
                voiceLastCallbackAt =
                        System.currentTimeMillis();
                if (voiceCancelExpected) {
                    // Our own cancel (yield / flush /
                    // pause): the restart is already
                    // scheduled or the gate owns it.
                    voiceCancelExpected = false;
                    return;
                }
                voiceListening = false;
                renderMic();
                if (!voiceWanted || voicePaused) return;
                long delay;
                switch (error) {
                    case android.speech.SpeechRecognizer
                            .ERROR_NO_MATCH:
                    case android.speech.SpeechRecognizer
                            .ERROR_SPEECH_TIMEOUT:
                        // Silence: normal in a quiet
                        // room; keep the loop going and
                        // let the silence timer send.
                        if (voiceBuffer.length() > 0) {
                            scheduleSilenceSend();
                        }
                        // Back off instead of churning the
                        // recognizer service every 300ms in
                        // a quiet room (battery / isolated
                        // process churn); reset on results.
                        delay = voiceRestartDelay(
                                voiceErrorStreak++);
                        break;
                    case android.speech.SpeechRecognizer
                            .ERROR_RECOGNIZER_BUSY:
                        delay = 900;
                        break;
                    case android.speech.SpeechRecognizer
                            .ERROR_INSUFFICIENT_PERMISSIONS:
                        // Backgrounding used to land here
                        // and kill the loop for good
                        // (2026-12-27 report). With the
                        // mic FGS type it is transient;
                        // only a truly revoked grant
                        // stops, anything else retries.
                        if (activity.checkSelfPermission(
                                android.Manifest.permission
                                        .RECORD_AUDIO)
                                != android.content.pm
                                        .PackageManager
                                        .PERMISSION_GRANTED) {
                            setStatus("音声入力にはマイクの許可がいるよ");
                            return;
                        }
                        delay = 1_500;
                        break;
                    default:
                        if (voiceShouldSwitchRecognizer(
                                error)) {
                            // This kind cannot work
                            // here (e.g. on-device
                            // ja-JP model missing):
                            // switch kinds instead of
                            // retrying it forever.
                            voicePreferOnDevice =
                                    !recognizerOnDevice;
                            if (recognizer != null) {
                                try {
                                    recognizer.destroy();
                                } catch (Throwable ignored) {
                                }
                                recognizer = null;
                            }
                            delay = Math.min(3_000L,
                                    500L * (voiceErrorStreak++
                                            + 1));
                        } else {
                            delay = 3_000;
                        }
                        break;
                }
                scheduleVoiceRestart(delay);
            }
            @Override public void onEvent(int type,
                    android.os.Bundle params) {}
            });
        } catch (Throwable e) {
            // Dead recognizer service must not crash the
            // app; back off and let the gate retry.
            try { recognizer.destroy(); }
            catch (Throwable ignored) {}
            recognizer = null;
            scheduleVoiceRestart(3_000);
        }
    }

    // Words this chat actually uses; fed to the
    // recognizer as biasing strings (API 33+) and
    // used to re-rank candidates / correct finals
    // (2026-12-27 ASR accuracy request).
    static final String[] VOICE_BIAS_WORDS = {
            "フェリス", "サクラ", "ゆうき",
            "タブレット", "ホームランチャー",
            "音声認識", "マネーフォワード",
    };

    /** Best final candidate: confidence (or rank
     *  decay when scores are absent) plus a bonus
     *  per biased word present. Pure, unit-tested. */
    static String voicePickBest(
            java.util.List<String> candidates,
            float[] confidences) {
        if (candidates == null) return "";
        String best = "";
        double bestScore = -1;
        for (int i = 0; i < candidates.size(); i++) {
            String c = candidates.get(i);
            if (c == null || c.trim().isEmpty()) continue;
            c = c.trim();
            double score = confidences != null
                    && i < confidences.length
                    && confidences[i] >= 0
                    ? confidences[i]
                    : 1.0 - 0.1 * i;
            for (String w : VOICE_BIAS_WORDS) {
                if (c.contains(w)) score += 0.15;
            }
            if (score > bestScore) {
                bestScore = score;
                best = c;
            }
        }
        return best;
    }

    /** Frequent misrecognitions, fixed
     *  deterministically. Pure, unit-tested. */
    static String voiceCorrect(String text) {
        if (text == null) return "";
        String s = text.trim();
        // Spaces the recognizer inserts between
        // Japanese characters.
        s = s.replaceAll(
                "(?<=[^\\x00-\\x7F])\\s+(?=[^\\x00-\\x7F])",
                "");
        s = s.replace("フェリ ス", "フェリス")
                .replace("ペリス", "フェリス")
                .replace("フェリ子", "フェリス")
                .replace("さくら", "サクラ");
        return s;
    }

    private String bestResult(android.os.Bundle bundle) {
        if (bundle == null) return "";
        return voicePickBest(
                bundle.getStringArrayList(android.speech
                        .SpeechRecognizer
                        .RESULTS_RECOGNITION),
                bundle.getFloatArray(android.speech
                        .SpeechRecognizer
                        .CONFIDENCE_SCORES));
    }

    private String firstResult(android.os.Bundle bundle) {
        if (bundle == null) return "";
        java.util.ArrayList<String> list = bundle
                .getStringArrayList(android.speech
                        .SpeechRecognizer.RESULTS_RECOGNITION);
        return list == null || list.isEmpty()
                || list.get(0) == null
                ? "" : list.get(0).trim();
    }

    private void startListeningOnce() {
        if (!voiceWanted || voicePaused
                || !voiceForeground
                || voiceListening) return;
        if (audioYieldActive()
                || FelisInbox.isXxxOpen()) {
            voiceYieldClearSince = 0;
            return;
        }
        long now = System.currentTimeMillis();
        if (voiceYieldClearSince == 0) {
            voiceYieldClearSince = now;
        }
        if (!voiceGateMayStart(now, voiceNextRestartAt,
                voiceYieldClearSince)) {
            // Backoff / yield hysteresis still running;
            // the gate tick starts it when both clear.
            return;
        }
        try {
            ensureRecognizer();
        } catch (Throwable e) {
            recognizer = null;
            scheduleVoiceRestart(3_000);
            return;
        }
        if (recognizer == null) {
            setStatus("音声入力を使えるサービスがないよ");
            return;
        }
        Intent intent = new Intent(android.speech
                .RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_LANGUAGE_MODEL, android.speech
                .RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_LANGUAGE, "ja-JP");
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_MAX_RESULTS, 5);
        // Prefer offline only on the on-device
        // recognizer; the default one must be allowed
        // to use the network (4G included) when no
        // offline model is present.
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_PREFER_OFFLINE, recognizerOnDevice);
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            intent.putExtra(android.speech
                    .RecognizerIntent
                    .EXTRA_BIASING_STRINGS,
                    VOICE_BIAS_WORDS);
            intent.putExtra(android.speech
                    .RecognizerIntent
                    .EXTRA_ENABLE_FORMATTING,
                    android.speech.RecognizerIntent
                            .FORMATTING_OPTIMIZE_QUALITY);
        }
        // Finalize wait (see the constants): long
        // enough that a natural pause does not split
        // the utterance. Honored by the on-device
        // recognizer; ignored harmlessly elsewhere.
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS,
                VOICE_COMPLETE_SILENCE_MS);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS,
                VOICE_POSSIBLY_COMPLETE_SILENCE_MS);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS,
                0L);
        try {
            recognizer.startListening(intent);
            voiceListening = true;
            voiceLastCallbackAt =
                    System.currentTimeMillis();
        } catch (Throwable e) {
            voiceListening = false;
            scheduleVoiceRestart(1_500);
        }
        renderMic();
    }

    /** Recognized text auto-fills the chat input
     *  (2026-12-26 user request), partial included. */
    private void fillVoiceInput() {
        if (input == null) return;
        String text = voiceBuffer.toString() + voicePartial;
        if (!text.equals(input.getText().toString())) {
            input.setText(text);
            input.setSelection(text.length());
        }
    }

    /** Pure backoff (unit-tested): 400ms doubling to
     *  3.2s. The old 150ms base, combined with the gate
     *  tick bypassing it entirely, churned the recognizer
     *  in a quiet room (2026-12-27 flapping report). */
    static long voiceRestartDelay(int streak) {
        long delay = 400L << Math.min(Math.max(streak, 0), 3);
        return Math.min(delay, 3_200L);
    }

    // Double-registration guard (2026-12-27 report:
    // same utterance registered twice). The silence
    // timer flushes on the partial before the final
    // arrives, and cancel() does not stop a late
    // onResults, so the final re-sent the utterance.
    // Shared static state also covers chat<->home
    // loop handover (flush-on-pause + tail pickup).
    static final long VOICE_DEDUP_WINDOW_MS = 5_000;
    private static String lastVoiceSentText = "";
    private static long lastVoiceSentAt;

    static void voiceMarkSent(String text) {
        lastVoiceSentText = text == null ? "" : text;
        lastVoiceSentAt = System.currentTimeMillis();
    }

    /** Normalize for duplicate comparison: drop
     *  whitespace and trailing sentence punctuation
     *  (partial vs final often differ only there). */
    static String voiceNormalize(String text) {
        if (text == null) return "";
        String s = text.replaceAll("\\s+", "");
        while (!s.isEmpty() && "。！？!?、,"
                .indexOf(s.charAt(s.length() - 1)) >= 0) {
            s = s.substring(0, s.length() - 1);
        }
        return s;
    }

    /** What of `incoming` is genuinely new versus the
     *  just-sent utterance: "" when it is the same
     *  utterance again (equal / contained / prefix),
     *  else the new tail after the sent prefix, else
     *  the incoming text unchanged. Pure, tested. */
    static String voiceStripSentDuplicate(
            String incoming, String sent) {
        String in = voiceNormalize(incoming);
        String done = voiceNormalize(sent);
        if (in.isEmpty() || done.isEmpty()) {
            return incoming == null ? "" : incoming;
        }
        if (done.contains(in)) return "";
        if (in.startsWith(done)) {
            String tail = in.substring(done.length());
            return voiceShouldSend(tail) ? tail : "";
        }
        return incoming;
    }

    /** Incoming result filtered against the shared
     *  last-sent record inside the dedup window. */
    static String voiceDedupIncoming(String incoming) {
        if (System.currentTimeMillis() - lastVoiceSentAt
                > VOICE_DEDUP_WINDOW_MS) {
            return incoming == null ? "" : incoming;
        }
        return voiceStripSentDuplicate(
                incoming, lastVoiceSentText);
    }

    /** Merge a final into the buffer without doubling:
     *  a repeated final is dropped, a cumulative final
     *  (starts with the buffer) replaces it. Pure. */
    static String voiceMergeBuffer(
            String buffer, String text) {
        String buf = buffer == null ? "" : buffer;
        String add = text == null ? "" : text;
        if (add.isEmpty()) return buf;
        if (buf.isEmpty()) return add;
        if (buf.endsWith(add)) return buf;
        if (add.startsWith(buf)) return add;
        return buf + add;
    }

    /** Adaptive cutoff (2026-12-27): the silence
     *  auto-send delay depends on how the utterance
     *  ends. Sentence-final punctuation cuts off
     *  fast; an incomplete ending waits for the
     *  continuation. Pure, unit-tested. */
    static long voiceSilenceDelayMs(String text) {
        if (text == null) return VOICE_SILENCE_SEND_MS;
        String s = text.trim();
        if (s.isEmpty()) return VOICE_SILENCE_SEND_MS;
        char last = s.charAt(s.length() - 1);
        if ("。！？!?".indexOf(last) >= 0) return 500L;
        if (last == '、' || last == ','
                || s.endsWith("けど") || s.endsWith("から")
                || s.endsWith("ので") || s.endsWith("たり")
                || s.endsWith("て") || s.endsWith("で")
                || s.endsWith("し") || s.endsWith("が")
                || s.endsWith("は") || s.endsWith("を")
                || s.endsWith("に") || s.endsWith("へ")
                || s.endsWith("と") || s.endsWith("も")) {
            return 2_000L;
        }
        return VOICE_SILENCE_SEND_MS;
    }

    private void scheduleSilenceSend() {
        handler.removeCallbacks(voiceSilenceSend);
        handler.postDelayed(voiceSilenceSend,
                voiceSilenceDelayMs(
                        voiceBuffer.toString()
                                + voicePartial));
    }

    /** Silence held: send the buffered utterance
     *  (>=2 counted chars) and reset for the next. */
    private void flushVoiceBuffer() {
        String text = (voiceBuffer.toString()
                + voicePartial).trim();
        voiceBuffer.setLength(0);
        voicePartial = "";
        // Background sends too (another app in front);
        // hide()/XXX clear voiceWanted and the buffer.
        if (!voiceWanted) return;
        if (voiceShouldSend(text)) {
            setStatus("");
            if (input != null) input.setText("");
            // Reset the recognizer so a late final for
            // the same utterance cannot re-send it.
            if (recognizer != null) {
                cancelRecognizerExpected();
                scheduleVoiceRestart(350);
            }
            voiceMarkSent(text);
            sendText(text);
        } else if (!text.isEmpty()) {
            setStatus("");
            if (input != null) input.setText("");
        }
    }
    // Picked attachments waiting for the send button
    // (2026-12-25 user request: picking must not send
    // immediately; the caption typed afterwards goes
    // with them). Shown as removable chips above input.
    private final List<Uri> stagedUris = new ArrayList<>();
    // Draft survives tab/settings round-trips: show()
    // rebuilds the EditText every time (bug check
    // 2026-12-25: staged chips survived, text did not).
    private String draftText = "";
    private long activityFetchedAt;
    private LinearLayout stagedRow;
    // Render diffing: rebuilding every bubble on each poll
    // (partials land every ~300ms while generating) made
    // the tab flicker, worst with the keyboard up resizing
    // the viewport (2026-12-25 report). Unchanged history
    // skips the rebuild; a streaming partial updates only
    // the last bubble's text in place.
    // Render window: history holds 200/side, but building
    // up to 400 bubbles (parse + linkify + image threads)
    // synchronously on tab entry made notification taps
    // feel dead and spiked memory (2026-12-25 reports:
    // tap does not reach the Felis screen quickly, and an
    // abnormal exit). Render the latest slice first; the
    // full history is one tap away at the top.
    static final int RENDER_WINDOW = 80;
    private boolean historyExpanded;
    private long renderedSignature = Long.MIN_VALUE;
    private int renderedCount = -1;
    private List<Message> renderedMessages = null;
    private TextView lastBodyView;
    private TextView lastMetaView;
    // Attachment images: memory-only cache (privacy: chat
    // media never lands on disk except a file the user
    // explicitly taps to open).
    // Byte-bounded: full-resolution attachment bitmaps
    // (2048px long edge) run ~12MB each, so a count cap
    // alone could hold 150MB+ (2026-12-26).
    private final LruCache<String, Bitmap> imageCache =
            new LruCache<String, Bitmap>(48 * 1024 * 1024) {
                @Override
                protected int sizeOf(String key,
                        Bitmap bitmap) {
                    return bitmap.getByteCount();
                }
            };
    private MediaPlayer audioPlayer;
    // Choice buttons already used, keyed message-id +
    // label. Persisted (2026-12-26 user request: a used
    // choice must not be tappable again -- before, only
    // the tapped label disabled, siblings stayed live,
    // and a restart re-enabled the whole group).
    private static final String KEY_ANSWERED_OPTIONS =
            "answeredOptions";
    private java.util.Set<String> answeredOptions;
    // Groups answered in the visible history (a later
    // user message carrying one of the labels, e.g.
    // answered in the main chat), recomputed per render.
    private final java.util.Set<String> historyAnswered =
            new java.util.HashSet<>();

    private java.util.Set<String> answeredOptions() {
        if (answeredOptions == null) {
            answeredOptions = new java.util.HashSet<>(
                    activity.getSharedPreferences(
                            "news-ui",
                            android.content.Context
                                    .MODE_PRIVATE)
                            .getStringSet(
                                    KEY_ANSWERED_OPTIONS,
                                    java.util.Collections
                                            .emptySet()));
        }
        return answeredOptions;
    }

    private void rememberAnsweredOption(String key) {
        java.util.Set<String> answered = answeredOptions();
        answered.add(key);
        // Cap growth: history inference covers old groups,
        // persistence only bridges restart-before-sync.
        while (answered.size() > 200) {
            java.util.Iterator<String> it =
                    answered.iterator();
            it.next();
            it.remove();
        }
        activity.getSharedPreferences("news-ui",
                android.content.Context.MODE_PRIVATE)
                .edit()
                .putStringSet(KEY_ANSWERED_OPTIONS,
                        new java.util.HashSet<>(answered))
                .apply();
    }

    /** Pure decision, unit-tested: a choice group is
     *  used when any label was tapped (persisted key
     *  message-id + label) or a later user message in
     *  history carries one of the labels. Returns the
     *  chosen label, or null when still answerable. */
    static String chosenOption(String messageId,
            java.util.List<String> options,
            java.util.Set<String> answered,
            java.util.Set<String> laterUserTexts) {
        for (String option : options) {
            if (answered != null && answered.contains(
                    messageId + "\n" + option)) {
                return option;
            }
        }
        for (String option : options) {
            if (laterUserTexts != null
                    && laterUserTexts.contains(option)) {
                return option;
            }
        }
        return null;
    }

    MuseChatViewer(Activity activity,
            Supplier<LinearLayout> bottomNav,
            Runnable openSettings) {
        this.activity = activity;
        this.bottomNav = bottomNav;
        this.openSettings = openSettings;
    }

    private int dp(float value) {
        return Math.round(value * activity.getResources()
                .getDisplayMetrics().density);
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
        return layout;
    }

    private GradientDrawable bubbleBg(int fill) {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(fill);
        bg.setCornerRadius(dp(16));
        return bg;
    }

    void show() {
        visible = true;
        activity.getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout root = col();
        root.setBackgroundColor(BG);

        LinearLayout bar = row();
        bar.setPadding(dp(10), dp(8), dp(10), dp(8));
        TextView settings = tv("⚙", 22, GRAY, false);
        settings.setGravity(Gravity.CENTER);
        settings.setContentDescription("設定");
        settings.setOnClickListener(v -> {
            hide();
            openSettings.run();
        });
        bar.addView(settings, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        LinearLayout title = col();
        title.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView titleMain = tv("フェリス", 19, INK, true);
        titleMain.setGravity(Gravity.CENTER);
        title.addView(titleMain);
        TextView titleSub = tv("メインチャット", 11,
                FAINT, false);
        titleSub.setGravity(Gravity.CENTER);
        title.addView(titleSub);
        bar.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        // Usage at the top right, two rows each
        // (2026-12-27 user request): title row with
        // the reset date at its right end, then a bar
        // with the percent embedded inside it. Workers
        // AI below in the same shape and bar size.
        // Invisible until data arrives.
        tokenBox = col();
        tokenBox.setGravity(Gravity.CENTER_VERTICAL);
        tokenBox.setFocusable(false);
        tokenBox.setClickable(false);
        tokenTitleRow = row();
        tokenTitleView = tv("トークン使用量", 11,
                GRAY, true);
        tokenTitleView.setSingleLine(true);
        tokenTitleRow.addView(tokenTitleView,
                new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.WRAP_CONTENT,
                        1f));
        tokenDateLabel = tv("", 9, FAINT, false);
        tokenDateLabel.setGravity(Gravity.END
                | Gravity.CENTER_VERTICAL);
        tokenDateLabel.setSingleLine(true);
        tokenTitleRow.addView(tokenDateLabel,
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT));
        tokenBox.addView(tokenTitleRow,
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT));
        tokenGraph = new FrameLayout(activity);
        tokenGraph.setBackground(bubbleBg(BORDER));
        tokenBar = row();
        tokenGraph.addView(tokenBar,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
        tokenPercentLabel = tv("", 9, INK, true);
        tokenPercentLabel.setGravity(Gravity.CENTER);
        tokenPercentLabel.setSingleLine(true);
        tokenGraph.addView(tokenPercentLabel,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
        LinearLayout.LayoutParams graphParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        dp(14));
        graphParams.topMargin = dp(2);
        tokenBox.addView(tokenGraph, graphParams);
        workersAiTitleRow = row();
        workersAiLabel = tv("", 11, GRAY, true);
        workersAiLabel.setSingleLine(true);
        workersAiTitleRow.addView(workersAiLabel,
                new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.WRAP_CONTENT,
                        1f));
        workersAiDateLabel = tv("", 9, FAINT, false);
        workersAiDateLabel.setGravity(Gravity.END
                | Gravity.CENTER_VERTICAL);
        workersAiDateLabel.setSingleLine(true);
        workersAiTitleRow.addView(workersAiDateLabel,
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams workersLabelParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        workersLabelParams.topMargin = dp(3);
        tokenBox.addView(workersAiTitleRow,
                workersLabelParams);
        workersAiGraph = new FrameLayout(activity);
        workersAiGraph.setBackground(bubbleBg(BORDER));
        workersAiBar = row();
        workersAiGraph.addView(workersAiBar,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
        workersAiPercentLabel = tv("", 9, INK, true);
        workersAiPercentLabel.setGravity(Gravity.CENTER);
        workersAiPercentLabel.setSingleLine(true);
        workersAiGraph.addView(workersAiPercentLabel,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
        LinearLayout.LayoutParams workersGraphParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        dp(14));
        workersGraphParams.topMargin = dp(2);
        tokenBox.addView(workersAiGraph,
                workersGraphParams);
        tokenBox.setContentDescription("トークン使用量");
        tokenBox.setVisibility(View.INVISIBLE);
        LinearLayout.LayoutParams tokenParams =
                new LinearLayout.LayoutParams(
                        dp(140),
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        tokenParams.leftMargin = dp(8);
        bar.addView(tokenBox, tokenParams);
        renderTokenUsage();
        bar.setOnTouchListener((v, event) -> {
            if (event.getActionMasked()
                    == MotionEvent.ACTION_DOWN) {
                dismissKeyboard();
            }
            return false;
        });
        root.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(78)));

        View line = new View(activity);
        line.setBackgroundColor(BORDER);
        root.addView(line, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 1));

        // Touching anywhere in the message area (outside
        // the input row) dismisses the keyboard
        // (2026-12-25 user request). Intercept only
        // observes the down event and never consumes it,
        // so scrolling, link taps, image taps and retry
        // taps keep working exactly as before.
        scroll = new ScrollView(activity) {
            @Override
            public boolean onInterceptTouchEvent(
                    MotionEvent event) {
                if (event.getActionMasked()
                        == MotionEvent.ACTION_DOWN) {
                    dismissKeyboard();
                }
                return super.onInterceptTouchEvent(event);
            }
        };
        scroll.setBackgroundColor(BG);
        scroll.setFillViewport(true);
        scroll.setOnScrollChangeListener(
                (v, x, y, oldX, oldY) -> {
                    int gap = bubbleColumn == null ? 0
                            : bubbleColumn.getHeight()
                                    - (y + v.getHeight());
                    pinnedToBottom = gap <= dp(64);
                });
        scroll.addOnLayoutChangeListener(
                (v, l, t, r, b, ol, ot, orr, ob) -> {
                    if (pinnedToBottom && b - t != ob - ot) {
                        scrollToBottom();
                    }
                });
        bubbleColumn = col();
        bubbleColumn.addOnLayoutChangeListener(
                (v, l, t, r, b, ol, ot, orr, ob) -> {
                    if (pinnedToBottom && b - t != ob - ot
                            && scroll != null) {
                        scroll.scrollTo(0, b - t);
                    }
                });
        bubbleColumn.setPadding(dp(12), dp(12), dp(12), dp(12));
        scroll.addView(bubbleColumn,
                new ScrollView.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT));
        // Floating work panel over the top of the message
        // area (2026-12-25 user request): shows running
        // work only, hidden when idle. Non-focusable and
        // non-clickable so it never steals IME focus (the
        // keyboard-flip bug) or blocks scrolling/taps.
        FrameLayout stage = new FrameLayout(activity);
        stage.addView(scroll, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        workPanel = col();
        workPanel.setFocusable(false);
        workPanel.setClickable(false);
        GradientDrawable panelBg = new GradientDrawable();
        panelBg.setColor(Color.argb(235, 27, 31, 38));
        panelBg.setCornerRadius(dp(14));
        panelBg.setStroke(dp(1), BORDER);
        workPanel.setBackground(panelBg);
        workPanel.setPadding(dp(14), dp(10), dp(14), dp(10));
        workPanelText = tv("", 13, INK, false);
        workPanelText.setLineSpacing(dp(2), 1f);
        workPanel.addView(workPanelText);
        workPanel.setVisibility(View.GONE);
        FrameLayout.LayoutParams panelParams =
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        Gravity.TOP);
        panelParams.setMargins(dp(12), dp(8), dp(12), 0);
        stage.addView(workPanel, panelParams);
        root.addView(stage, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        workPanelSignature = null;
        renderWorkPanel();

        stagedRow = row();
        stagedRow.setPadding(dp(10), dp(6), dp(10), 0);
        stagedRow.setBackgroundColor(BG2);
        stagedRow.setVisibility(View.GONE);
        HorizontalScrollView stagedScroll =
                new HorizontalScrollView(activity);
        stagedScroll.setHorizontalScrollBarEnabled(false);
        stagedScroll.setBackgroundColor(BG2);
        stagedScroll.addView(stagedRow);
        root.addView(stagedScroll);
        renderStaged();

        LinearLayout inputRow = row();
        inputRow.setPadding(dp(10), dp(8), dp(10), dp(8));
        inputRow.setBackgroundColor(BG2);
        inputRow.setGravity(Gravity.BOTTOM);
        TextView attachButton = tv("＋", 22, GRAY, false);
        attachButton.setGravity(Gravity.CENTER);
        attachButton.setBackground(bubbleBg(BG));
        attachButton.setContentDescription("ファイルを添付");
        attachButton.setOnClickListener(
                v -> pickAttachments());
        LinearLayout.LayoutParams attachParams =
                new LinearLayout.LayoutParams(dp(44), dp(44));
        attachParams.rightMargin = dp(8);
        inputRow.addView(attachButton, attachParams);
        input = new EditText(activity);
        input.setHint("フェリスにメッセージ");
        input.setTextColor(INK);
        input.setHintTextColor(FAINT);
        input.setTextSize(15);
        input.setMaxLines(4);
        // Explicit text type + Japanese hint locale: with
        // the defaults, an IME input-connection restart
        // (focus churn on a new message / a bubble tap)
        // reopened the keyboard in alphabetic mode and
        // flickered mid-composition (2026-12-25 report).
        // The hint tells the IME this field is Japanese,
        // so even a restart comes back in Japanese.
        // Enter inserts a newline; sending is the send
        // button only (2026-12-26 user request). Multi-line
        // type + IME_ACTION_NONE keeps the keyboard's enter
        // key as a return key instead of a send action.
        input.setInputType(InputType.TYPE_CLASS_TEXT
                | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        input.setImeHintLocales(
                new LocaleList(Locale.JAPAN));
        input.setImeOptions(EditorInfo.IME_ACTION_NONE
                | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        input.setContentDescription("フェリスにメッセージ");
        if (!draftText.isEmpty()) {
            input.setText(draftText);
            input.setSelection(draftText.length());
        }
        input.addTextChangedListener(
                new android.text.TextWatcher() {
                    @Override public void beforeTextChanged(
                            CharSequence s, int a, int b,
                            int c) {}
                    @Override public void onTextChanged(
                            CharSequence s, int a, int b,
                            int c) {
                        draftText = s.toString();
                    }
                    @Override public void afterTextChanged(
                            android.text.Editable s) {}
                });
        input.setBackground(bubbleBg(BG));
        input.setPadding(dp(14), dp(10), dp(14), dp(10));
        // No editor-action listener: enter must never send,
        // it only breaks the line (send button only).
        inputRow.addView(input, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView sendButton = tv("送信", 15, Color.WHITE, true);
        sendButton.setGravity(Gravity.CENTER);
        sendButton.setPadding(dp(18), dp(10), dp(18), dp(10));
        sendButton.setBackground(bubbleBg(BLUE));
        sendButton.setContentDescription("送信");
        sendButton.setOnClickListener(v -> send());
        LinearLayout.LayoutParams sendParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        sendParams.leftMargin = dp(8);
        inputRow.addView(sendButton, sendParams);
        root.addView(inputRow);

        root.addView(bottomNav.get(),
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        dp(62)));
        // Edge-to-edge (targetSdk 35): the window does not
        // resize for the keyboard, so pad by the IME inset
        // here; without it the keyboard overlays the input
        // row and the layout jumps as it animates.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            // getInsets/Type are API 30+; minSdk is 28, so
            // older devices take the legacy insets, whose
            // bottom already covers the IME (found by
            // check-api-level.py, 2026-12-25).
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                        android.view.WindowInsets.Type
                                .systemBars());
                android.graphics.Insets ime = insets.getInsets(
                        android.view.WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right,
                        Math.max(bars.bottom, ime.bottom));
            } else {
                v.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        activity.setContentView(root);
        root.requestApplyInsets();
        renderedSignature = Long.MIN_VALUE;
        historyExpanded = false;
        renderedCount = -1;
        renderedMessages = null;
        render(true);
        startPolling();
        refreshTokenUsage();
        // Chat open = mic on (2026-12-26 user request).
        startVoiceInput();
    }

    /** Hide the keyboard and drop input focus. Called on
     *  a touch outside the input row; the input row itself
     *  (attach / field / send) is exempt so sending keeps
     *  the keyboard up for the next message. */
    private void dismissKeyboard() {
        if (input == null || !input.hasFocus()) return;
        InputMethodManager imm = (InputMethodManager)
                activity.getSystemService(
                        Context.INPUT_METHOD_SERVICE);
        if (imm != null) {
            imm.hideSoftInputFromWindow(
                    input.getWindowToken(), 0);
        }
        input.clearFocus();
    }

    /** Scroll to the newest message WITHOUT moving focus.
     *  ScrollView.fullScroll(FOCUS_DOWN) also hands focus
     *  to the bottommost focusable bubble, which stole
     *  focus from the input on every new message, restarted
     *  the IME connection and flipped Japanese input to
     *  alphabetic with a flicker (2026-12-25 report). */
    private void scrollToBottom() {
        if (scroll == null) return;
        pinnedToBottom = true;
        scroll.post(() -> {
            if (scroll.getChildCount() > 0) {
                scroll.scrollTo(0,
                        scroll.getChildAt(0).getHeight());
            }
        });
    }

    /** Leaving the tab: stop polling, drop the secure flag. */
    void hide() {
        dismissKeyboard();
        stopVoiceInput();
        visible = false;
        handler.removeCallbacks(workPanelTick);
        workPanelTickScheduled = false;
        generation++;
        if (audioPlayer != null) {
            try { audioPlayer.release(); }
            catch (Exception ignored) {}
            audioPlayer = null;
        }
        activity.getWindow().clearFlags(
                WindowManager.LayoutParams.FLAG_SECURE);
    }

    void destroy() {
        hide();
        handler.removeCallbacksAndMessages(null);
    }

    private void renderTokenUsage() {
        if (tokenBox == null || tokenGraph == null) return;
        if (tokenPercent < 0 && workersAiNeurons < 0) {
            tokenBox.setVisibility(View.INVISIBLE);
            return;
        }
        renderWorkersAiUsage();
        int tokenVis = tokenPercent < 0
                ? View.GONE : View.VISIBLE;
        if (tokenTitleRow != null) {
            tokenTitleRow.setVisibility(tokenVis);
        }
        tokenGraph.setVisibility(tokenVis);
        if (tokenPercent < 0) {
            tokenBox.setVisibility(View.VISIBLE);
            return;
        }
        tokenDateLabel.setText(tokenPeriodLabel);
        tokenPercentLabel.setText(
                tokenPercentLabel(tokenPercent));
        int color = tokenPercent >= 95
                ? Color.rgb(235, 87, 87)
                : tokenPercent >= 80
                        ? Color.rgb(240, 165, 60) : BLUE;
        // Horizontal bar on a 100% scale: the fill is
        // the used share, the track behind it is the
        // rest up to 100% (2026-12-26 user request).
        tokenBar.removeAllViews();
        float fill = tokenBarFillPercent(tokenPercent);
        View fillView = new View(activity);
        fillView.setBackground(bubbleBg(color));
        tokenBar.addView(fillView,
                new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.MATCH_PARENT,
                        fill));
        View rest = new View(activity);
        tokenBar.addView(rest,
                new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.MATCH_PARENT,
                        100f - fill));
        tokenBox.setVisibility(View.VISIBLE);
    }

    private void renderWorkersAiUsage() {
        if (workersAiLabel == null
                || workersAiGraph == null) return;
        int vis = workersAiNeurons < 0
                ? View.GONE : View.VISIBLE;
        if (workersAiTitleRow != null) {
            workersAiTitleRow.setVisibility(vis);
        }
        workersAiGraph.setVisibility(vis);
        if (workersAiNeurons < 0) return;
        workersAiLabel.setText(
                workersAiLabel(workersAiNeurons));
        workersAiDateLabel.setText(workersAiResetLabel());
        double share = workersAiNeurons
                / WORKERS_AI_FREE_NEURONS * 100;
        int color = share >= 95
                ? Color.rgb(235, 87, 87)
                : share >= 80
                        ? Color.rgb(240, 165, 60) : BLUE;
        workersAiPercentLabel.setText(
                workersAiPercentLabel(workersAiNeurons));
        workersAiBar.removeAllViews();
        float fill = workersAiBarFillPercent(
                workersAiNeurons);
        View fillView = new View(activity);
        fillView.setBackground(bubbleBg(color));
        workersAiBar.addView(fillView,
                new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.MATCH_PARENT,
                        fill));
        View rest = new View(activity);
        workersAiBar.addView(rest,
                new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.MATCH_PARENT,
                        100f - fill));
    }

    /** Fetch token usage at most every 10 minutes
     *  while the tab is entered; failures keep the last
     *  value (or stay hidden). Paired-device GET of the
     *  same R2 payload the Web panel reads; no D1. */
    private void refreshTokenUsage() {
        long now = System.currentTimeMillis();
        if (now - tokenFetchedAt < 2 * 60_000) return;
        tokenFetchedAt = now;
        final int gen = generation;
        new Thread(() -> {
            double percent = -1;
            double workersNeurons = -1;
            String periodLabel = "";
            double[] dailyTotals = new double[0];
            try {
                String bearer = Pairing.bearer(activity);
                if (!bearer.isEmpty()) {
                    HttpURLConnection conn =
                            (HttpURLConnection) new URL(
                                    Routes.tokenUsageUrl())
                                    .openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestProperty(
                            "User-Agent", NewsStore.UA);
                    conn.setRequestProperty("Authorization",
                            "Bearer " + bearer);
                    conn.setConnectTimeout(10_000);
                    conn.setReadTimeout(15_000);
                    try {
                        if (conn.getResponseCode() == 200) {
                            String json;
                            try (InputStream in =
                                    conn.getInputStream()) {
                                ByteArrayOutputStream out =
                                        new ByteArrayOutputStream();
                                byte[] buf = new byte[4096];
                                int n;
                                while ((n = in.read(buf)) > 0
                                        && out.size() < 65536) {
                                    out.write(buf, 0, n);
                                }
                                json = new String(
                                        out.toByteArray(),
                                        StandardCharsets.UTF_8);
                            }
                            JSONObject parsed =
                                    new JSONObject(json);
                            percent = parseWeeklyTokenPercent(
                                    parsed,
                                    System.currentTimeMillis());
                            periodLabel =
                                    parseTokenResetLabel(
                                            parsed);
                            workersNeurons =
                                    parseWorkersAiNeurons(
                                            parsed,
                                            System
                                              .currentTimeMillis());
                        }
                    } finally {
                        conn.disconnect();
                    }
                }
            } catch (Exception ignored) {
                // Keep last value / stay hidden.
                return;
            }
            if (percent < 0 && workersNeurons < 0) return;
            final double value = percent;
            final double workersValue = workersNeurons;
            final String label = periodLabel;
            final double[] totals = dailyTotals;
            handler.post(() -> {
                if (!visible || gen != generation) return;
                tokenPercent = value;
                workersAiNeurons = workersValue;
                tokenPeriodLabel = label;
                renderTokenUsage();
            });
        }, "token-usage").start();
    }

    private void renderWorkPanel() {
        if (workPanel == null || workPanelText == null) return;
        if (visible && !activityItems.isEmpty()
                && !workPanelTickScheduled) {
            workPanelTickScheduled = true;
            handler.postDelayed(workPanelTick, 10_000);
        }
        // Expire stale work: if history fetches keep
        // failing, the panel must not show old work
        // forever with only the elapsed time advancing.
        List<WorkItem> shownItems = activityFetchedAt > 0
                && System.currentTimeMillis()
                        - activityFetchedAt > 180_000
                ? java.util.Collections.emptyList()
                : activityItems;
        String text = activityPanelText(shownItems,
                System.currentTimeMillis());
        if (text.equals(workPanelSignature)) return;
        workPanelSignature = text;
        if (text.isEmpty()) {
            workPanel.setVisibility(View.GONE);
            return;
        }
        // Header + one row per item, each led by an
        // indeterminate spinner (グルグル) instead of a
        // static bullet (2026-12-25 user request).
        workPanel.removeAllViews();
        String[] lines = text.split("\n");
        TextView header = tv(lines[0], 13, INK, true);
        workPanel.addView(header);
        for (int i = 1; i < lines.length; i++) {
            LinearLayout line = row();
            line.setGravity(Gravity.CENTER_VERTICAL);
            line.setPadding(0, dp(3), 0, 0);
            if (!lines[i].startsWith("他 ")) {
                ProgressBar spinner = new ProgressBar(
                        activity, null,
                        android.R.attr
                                .progressBarStyleSmall);
                spinner.setIndeterminate(true);
                spinner.setContentDescription("作業中");
                LinearLayout.LayoutParams spinParams =
                        new LinearLayout.LayoutParams(
                                dp(18), dp(18));
                spinParams.rightMargin = dp(8);
                line.addView(spinner, spinParams);
            }
            TextView label = tv(lines[i], 13, INK, false);
            line.addView(label,
                    new LinearLayout.LayoutParams(0,
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            1f));
            workPanel.addView(line);
        }
        workPanel.setVisibility(View.VISIBLE);
    }

    /** Chips for staged (picked, not yet sent) files. */
    private void renderStaged() {
        if (stagedRow == null) return;
        stagedRow.removeAllViews();
        stagedRow.setVisibility(stagedUris.isEmpty()
                ? View.GONE : View.VISIBLE);
        for (Uri uri : new ArrayList<>(stagedUris)) {
            TextView chip = tv("📎 " + displayName(uri)
                    + "  ✕", 12, INK, false);
            chip.setPadding(dp(10), dp(6), dp(10), dp(6));
            chip.setBackground(bubbleBg(BG));
            chip.setMaxWidth(dp(220));
            chip.setSingleLine(true);
            chip.setContentDescription(
                    "添付を取り消す: " + displayName(uri));
            chip.setOnClickListener(v -> {
                stagedUris.remove(uri);
                try {
                    activity.getContentResolver()
                            .releasePersistableUriPermission(
                                    uri, Intent
                                            .FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {}
                renderStaged();
            });
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            params.rightMargin = dp(6);
            stagedRow.addView(chip, params);
        }
    }

    private void setStatus(String text) {
        // Status line removed 2026-12-27 (user request);
        // callers kept as no-ops.
    }

    private long messagesSignature(List<Message> shown) {
        long hash = Pairing.isPaired(activity) ? 1 : 0;
        hash = hash * 31 + (loaded ? 1 : 0);
        hash = hash * 31 + (historyExpanded ? 1 : 0);
        for (Message m : shown) {
            hash = hash * 31 + m.role.hashCode();
            hash = hash * 31 + Long.hashCode(m.ts);
            hash = hash * 31 + (m.pending ? 1 : 0);
            hash = hash * 31 + (m.failed ? 1 : 0);
            hash = hash * 31 + m.error.hashCode();
            hash = hash * 31 + (m.partial ? 1 : 0);
            hash = hash * 31 + m.text.hashCode();
            hash = hash * 31 + m.id.hashCode();
        }
        return hash;
    }

    /** Latest slice of the merged history for rendering;
     *  the full list stays in memory and expands on tap. */
    static List<Message> renderWindow(
            List<Message> all, boolean expanded) {
        if (expanded || all.size() <= RENDER_WINDOW) {
            return all;
        }
        return new ArrayList<>(all.subList(
                all.size() - RENDER_WINDOW, all.size()));
    }

    private void render(boolean scrollToBottom) {
        if (bubbleColumn == null) return;
        List<Message> all = merged();
        List<Message> shown = renderWindow(
                all, historyExpanded);
        long signature = messagesSignature(shown)
                * 31 + all.size();
        if (signature == renderedSignature) return;
        // Streaming partial -> next partial, and partial
        // -> completed final: only the last bubble's text
        // (and its 生成中… flag) changed. Update it in
        // place instead of rebuilding the whole column;
        // the rebuild at final replacement was the beat
        // where the bubble seemed to vanish (2026-12-25).
        if (renderedSignature != Long.MIN_VALUE
                && lastBodyView != null
                && canUpdateLastInPlace(
                        renderedMessages, shown)) {
            Message last = shown.get(shown.size() - 1);
            String display = ChatAttachments.parse(last.text).text;
            CharSequence rendered =
                    "user".equals(last.role)
                            ? ChatMarkdown.render(display)
                            : indentFirstLine(
                                    ChatMarkdown.render(
                                            display),
                                    dp(15));
            if (!rendered.toString().contentEquals(
                    lastBodyView.getText())) {
                lastBodyView.setText(rendered);
                lastBodyView.setLinkTextColor(BLUE);
                lastBodyView.setMovementMethod(
                        new LinkAwareMovementMethod());
                makeSelectable(lastBodyView, last.text);
            }
            if (lastMetaView != null) {
                lastMetaView.setText(timeLabel(last.ts)
                        + (last.pending ? " 送信中…" : "")
                        + (last.partial ? " 生成中…" : ""));
            }
            renderedSignature = signature;
            renderedCount = shown.size();
            renderedMessages = snapshot(shown);
            if (scrollToBottom || pinnedToBottom) {
                scrollToBottom();
            }
            return;
        }
        int savedY = scroll == null ? 0
                : scroll.getScrollY();
        int savedGap = scroll == null
                || bubbleColumn == null ? 0
                : bubbleColumn.getHeight()
                        - (savedY + scroll.getHeight());
        renderedSignature = signature;
        renderedCount = shown.size();
        renderedMessages = snapshot(shown);
        lastBodyView = null;
        lastMetaView = null;
        bubbleColumn.removeAllViews();
        if (!Pairing.isPaired(activity)) {
            TextView note = tv(
                    "未ペアリングだよ。設定からペアリングすると"
                            + "メインチャットがここに出るね。",
                    14, GRAY, false);
            note.setGravity(Gravity.CENTER);
            note.setPadding(dp(24), dp(48), dp(24), dp(24));
            bubbleColumn.addView(note);
            setStatus("");
            return;
        }
        if (shown.isEmpty()) {
            TextView note = tv(loaded
                    ? "まだ履歴がないよ。下から送ってみてね。"
                    : "読み込み中…", 14, GRAY, false);
            note.setGravity(Gravity.CENTER);
            note.setPadding(dp(24), dp(48), dp(24), dp(24));
            bubbleColumn.addView(note);
        }
        if (shown.size() < all.size()) {
            TextView expand = tv(
                    "以前の履歴を表示（全" + all.size()
                            + "件）",
                    13, BLUE, true);
            expand.setGravity(Gravity.CENTER);
            expand.setPadding(dp(12), dp(10), dp(12),
                    dp(10));
            expand.setContentDescription(
                    "以前の履歴を表示");
            expand.setOnClickListener(v -> {
                historyExpanded = true;
                expandRestore = true;
                render(false);
            });
            bubbleColumn.addView(expand);
        }
        // Choice groups answered later in history (tap
        // here, or the same text sent from the main
        // chat) render disabled as a whole.
        historyAnswered.clear();
        java.util.Set<String> laterUserTexts =
                new java.util.HashSet<>();
        for (int i = shown.size() - 1; i >= 0; i--) {
            Message m = shown.get(i);
            if ("user".equals(m.role)) {
                laterUserTexts.add(m.text.trim());
            } else if (!m.id.isEmpty()) {
                java.util.List<String> options =
                        ChatAttachments.parse(m.text).options;
                if (!options.isEmpty()
                        && chosenOption(m.id, options,
                                null, laterUserTexts)
                                != null) {
                    historyAnswered.add(m.id);
                }
            }
        }
        String lastDay = "";
        for (Message message : shown) {
            String day = dayLabel(message.ts);
            if (!day.equals(lastDay)) {
                lastDay = day;
                TextView dayView = tv(day, 11, FAINT, false);
                dayView.setGravity(Gravity.CENTER);
                dayView.setPadding(0, dp(10), 0, dp(6));
                bubbleColumn.addView(dayView);
            }
            bubbleColumn.addView(bubble(message));
        }
        if (scrollToBottom || pinnedToBottom) {
            scrollToBottom();
        } else if (expandRestore) {
            // Older history was prepended: keep the same
            // distance from the bottom so the reading
            // position does not jump.
            expandRestore = false;
            if (scroll != null) {
                scroll.post(() -> scroll.scrollTo(0,
                        bubbleColumn.getHeight()
                                - scroll.getHeight()
                                - savedGap));
            }
        } else if (scroll != null) {
            // Reading history: a rebuild must not move
            // the view (removeAllViews clamps scrollY).
            scroll.post(() -> scroll.scrollTo(0, savedY));
        }
    }

    /** Bubble width cap (dp) leaving room for the time
     *  column at the bubble's right (2026-12-26 user
     *  request: time beside the bubble, not under it).
     *  24dp = column padding, 48dp = time + gap. */
    static int bubbleMaxWidthDp(int screenWidthDp) {
        return Math.max(180,
                Math.min(300, screenWidthDp - 24 - 48));
    }

    /** Own bubbles carry the time on their left;
     *  Felis/Sakura keep it on the right
     *  (2026-12-26 user request). */
    static boolean timeBeforeBubble(boolean user) {
        return user;
    }

    /** Width cap; Felis/Sakura bubbles also leave room
     *  for the face icon overlapping the top-left
     *  corner (2026-12-26 user request). */
    static int bubbleMaxWidthDp(int screenWidthDp,
            boolean user) {
        return Math.max(180, bubbleMaxWidthDp(screenWidthDp)
                - (user ? 0 : 14));
    }

    static int faceIconRes(boolean sakura) {
        return sakura ? R.drawable.sakura_face
                : R.drawable.felis_face;
    }

    static String speakerName(boolean sakura) {
        return sakura ? "サクラ" : "フェリス";
    }

    static String speakerNameForRole(String role) {
        if ("sakura".equals(role)) return "サクラ";
        if ("llmjp".equals(role)) {
            return "フェリス（LLM-jp）";
        }
        return "フェリス";
    }

    /** One-character first-line indent for Felis/Sakura
     *  bubbles: the opening words would otherwise run
     *  under the face overlapping the top-left corner
     *  (2026-12-26 user request). Later lines and the
     *  copied original text stay untouched. */
    static CharSequence indentFirstLine(
            CharSequence text, int indentPx) {
        if (text.length() == 0 || indentPx <= 0) {
            return text;
        }
        android.text.SpannableStringBuilder out =
                new android.text.SpannableStringBuilder(
                        text);
        out.setSpan(new android.text.style
                        .LeadingMarginSpan.Standard(
                                indentPx, 0),
                0, out.length(),
                Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
        return out;
    }

    private int screenWidthDp() {
        android.util.DisplayMetrics metrics =
                activity.getResources().getDisplayMetrics();
        return Math.round(metrics.widthPixels
                / metrics.density);
    }

    private View bubble(Message message) {
        boolean user = "user".equals(message.role);
        boolean sakura = "sakura".equals(message.role);
        boolean llmjp = "llmjp".equals(message.role);
        LinearLayout wrap = col();
        // Full width, or the wrap shrinks to the bubble and
        // sits at the left edge: the user's bubble and its
        // time label then never reach the right edge
        // (2026-12-25 user report).
        wrap.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        wrap.setGravity(user ? Gravity.END : Gravity.START);
        LinearLayout content = col();
        ChatAttachments.Parsed parsed =
                ChatAttachments.parse(message.text);
        TextView body = tv("", 15, INK, false);
        // Render segments in appearance order: text runs
        // and attachments interleaved as written. Only a
        // consecutive run of images forms the horizontal
        // strip; grouping every image in the message
        // pulled later images ahead of interleaved
        // video/audio/text (2026-12-26 order report).
        boolean firstView = true;
        boolean bodyUsed = false;
        List<Object> segments = parsed.segments.isEmpty()
                ? java.util.Collections.singletonList(
                        (Object) parsed.text)
                : parsed.segments;
        for (int i = 0; i < segments.size(); i++) {
            Object segment = segments.get(i);
            View view;
            boolean strip = false;
            if (segment instanceof String) {
                String run = (String) segment;
                TextView textView = bodyUsed
                        ? tv("", 15, INK, false) : body;
                bodyUsed = true;
                textView.setText(user
                        ? ChatMarkdown.render(run)
                        : indentFirstLine(
                                ChatMarkdown.render(run),
                                dp(15)));
                textView.setLinkTextColor(BLUE);
                textView.setMovementMethod(
                        new LinkAwareMovementMethod());
                makeSelectable(textView, message.text);
                textView.setPadding(dp(14), dp(10),
                        dp(14), dp(10));
                textView.setBackground(bubbleBg(user
                        ? USER_BG
                        : sakura ? SAKURA_BG
                        : llmjp ? LLMJ_BG : FELIS_BG));
                textView.setMaxWidth(dp(bubbleMaxWidthDp(
                        screenWidthDp(), user)));
                view = textView;
            } else {
                ChatAttachments.Attachment attachment =
                        (ChatAttachments.Attachment) segment;
                if ("image".equals(attachment.kind)) {
                    List<ChatAttachments.Attachment> run =
                            new ArrayList<>();
                    int j = i;
                    while (j < segments.size()
                            && segments.get(j) instanceof
                                    ChatAttachments
                                            .Attachment
                            && "image".equals(
                                    ((ChatAttachments
                                            .Attachment)
                                            segments.get(j))
                                            .kind)) {
                        run.add((ChatAttachments.Attachment)
                                segments.get(j));
                        j++;
                    }
                    if (run.size() >= 2) {
                        view = imageStrip(run);
                        strip = true;
                        i = j - 1;
                    } else {
                        view = attachmentView(attachment,
                                user);
                    }
                } else {
                    view = attachmentView(attachment, user);
                }
            }
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(
                            strip ? dp(bubbleMaxWidthDp(
                                    screenWidthDp(), user))
                                    : ViewGroup.LayoutParams
                                            .WRAP_CONTENT,
                            ViewGroup.LayoutParams
                                    .WRAP_CONTENT);
            params.gravity =
                    user ? Gravity.END : Gravity.START;
            if (!firstView) params.topMargin = dp(6);
            firstView = false;
            content.addView(view, params);
        }
        // Choice buttons (2026-12-25 user request): a
        // muse.create_options widget becomes tappable
        // dotted buttons under the bubble; tapping sends
        // the label as the user's reply, same as tapping
        // the button in the main chat.
        String chosen = chosenOption(message.id,
                parsed.options, answeredOptions(), null);
        boolean groupUsed = chosen != null
                || historyAnswered.contains(message.id);
        java.util.List<TextView> optionButtons =
                new java.util.ArrayList<>();
        for (String option : parsed.options) {
            String key = message.id + "\n" + option;
            boolean picked = option.equals(chosen);
            TextView button = tv(
                    picked ? "✓ " + option : option, 14,
                    groupUsed && !picked ? FAINT : INK,
                    picked);
            button.setPadding(dp(14), dp(10), dp(14), dp(10));
            GradientDrawable outline = new GradientDrawable();
            outline.setCornerRadius(dp(14));
            outline.setColor(BG2);
            outline.setStroke(dp(1),
                    groupUsed && !picked ? BORDER : BLUE,
                    dp(4), dp(3));
            button.setBackground(outline);
            button.setMaxWidth(dp(bubbleMaxWidthDp(
                    screenWidthDp(), user)));
            button.setContentDescription("選択肢: " + option
                    + (groupUsed ? "（使用済み）" : ""));
            button.setEnabled(!groupUsed
                    && !message.partial);
            if (!groupUsed && !message.partial) {
                button.setOnClickListener(v -> {
                    // Whole group off at once, persisted,
                    // so no sibling can be tapped after.
                    rememberAnsweredOption(key);
                    for (TextView sibling
                            : optionButtons) {
                        sibling.setEnabled(false);
                        sibling.setOnClickListener(null);
                        if (sibling != button) {
                            sibling.setTextColor(FAINT);
                        }
                    }
                    button.setText("✓ " + option);
                    button.setTypeface(
                            android.graphics.Typeface
                                    .DEFAULT_BOLD);
                    sendText(option);
                });
            }
            optionButtons.add(button);
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            params.gravity = user ? Gravity.END : Gravity.START;
            params.topMargin = dp(6);
            content.addView(button, params);
        }
        // Muse app handoff button: only on finished
        // Felis/Sakura messages about secure-card or
        // browser scenes (never on user text, never
        // mid-generation, so it cannot flicker).
        if (!user && !message.partial
                && needsMuseApp(message.text)) {
            TextView handoff = tv(
                    "Museアプリを開く ↗", 14, INK, true);
            handoff.setPadding(
                    dp(14), dp(10), dp(14), dp(10));
            GradientDrawable handoffBg =
                    new GradientDrawable();
            handoffBg.setCornerRadius(dp(14));
            handoffBg.setColor(BLUE);
            handoff.setBackground(handoffBg);
            handoff.setContentDescription(
                    "Museアプリを開く"
                    + "（セキュアカード・ブラウザ操作用）");
            handoff.setOnClickListener(
                    v -> openMuseApp());
            LinearLayout.LayoutParams handoffParams =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams
                                    .WRAP_CONTENT,
                            ViewGroup.LayoutParams
                                    .WRAP_CONTENT);
            handoffParams.gravity = Gravity.START;
            handoffParams.topMargin = dp(6);
            content.addView(handoff, handoffParams);
            TextView handoffNote = tv(
                    "セキュアカード・ブラウザ操作は"
                    + "Museアプリでできるよ",
                    11, FAINT, false);
            LinearLayout.LayoutParams noteParams =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams
                                    .WRAP_CONTENT,
                            ViewGroup.LayoutParams
                                    .WRAP_CONTENT);
            noteParams.gravity = Gravity.START;
            noteParams.topMargin = dp(3);
            content.addView(handoffNote, noteParams);
        }
        String state = message.failed
                ? " 送信できなかった"
                    + (message.error.isEmpty()
                        ? "" : " (" + message.error + ")")
                : message.pending ? " 送信中…"
                : message.partial ? " 生成中…" : "";
        TextView meta = tv(timeLabel(message.ts) + state,
                10, message.failed
                    ? Color.rgb(235, 120, 120) : FAINT, false);
        meta.setPadding(dp(user ? 0 : 6), 0,
                dp(user ? 6 : 0), dp(2));
        meta.setMaxWidth(dp(48));
        meta.setGravity(Gravity.END);
        meta.setContentDescription(
                "時刻 " + timeLabel(message.ts));
        LinearLayout bubbleRow = row();
        bubbleRow.setGravity(Gravity.BOTTOM
                | (user ? Gravity.END : Gravity.START));
        LinearLayout.LayoutParams rowParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        rowParams.topMargin = dp(user ? 8 : 0);
        LinearLayout.LayoutParams contentParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        contentParams.gravity = Gravity.BOTTOM;
        LinearLayout.LayoutParams metaParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        metaParams.gravity = Gravity.BOTTOM;
        if (timeBeforeBubble(user)) {
            bubbleRow.addView(meta, metaParams);
            bubbleRow.addView(content, contentParams);
        } else {
            bubbleRow.addView(content, contentParams);
            bubbleRow.addView(meta, metaParams);
        }
        if (user) {
            wrap.addView(bubbleRow, rowParams);
        } else {
            // Face overlapping the bubble's top-left
            // corner: the row shifts right/down inside a
            // frame and the circular face sits over the
            // corner (2026-12-26 user request).
            FrameLayout stage = new FrameLayout(activity);
            FrameLayout.LayoutParams stageRowParams =
                    new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            stageRowParams.leftMargin = dp(14);
            stageRowParams.topMargin = dp(10);
            bubbleRow.setLayoutParams(stageRowParams);
            stage.addView(bubbleRow);
            ImageView face = new ImageView(activity);
            face.setImageResource(faceIconRes(sakura));
            face.setContentDescription(
                    sakura ? "サクラの顔" : "フェリスの顔");
            FrameLayout.LayoutParams faceParams =
                    new FrameLayout.LayoutParams(dp(36), dp(36));
            faceParams.gravity = Gravity.TOP | Gravity.START;
            stage.addView(face, faceParams);
            // Name in a mini white bubble right of the
            // face, overlapping the bubble's top edge
            // (2026-12-26 user request).
            TextView name = tv(
                    speakerNameForRole(message.role), 11,
                    sakura ? SAKURA_NAME : FELIS_NAME,
                    true);
            name.setPadding(dp(8), dp(1), dp(8), dp(1));
            GradientDrawable plate = new GradientDrawable();
            plate.setColor(Color.WHITE);
            plate.setCornerRadius(dp(9));
            plate.setStroke(dp(1), BORDER);
            name.setBackground(plate);
            name.setContentDescription(
                    speakerNameForRole(message.role));
            FrameLayout.LayoutParams nameParams =
                    new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            nameParams.gravity = Gravity.TOP | Gravity.START;
            nameParams.leftMargin = dp(38);
            nameParams.topMargin = dp(1);
            stage.addView(name, nameParams);
            LinearLayout.LayoutParams stageParams =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            stageParams.gravity = Gravity.START;
            stageParams.topMargin = dp(8);
            wrap.addView(stage, stageParams);
        }
        lastBodyView = body;
        lastMetaView = meta;
        if (message.failed) {
            TextView retry = tv("再試行", 12, BLUE, true);
            retry.setPadding(dp(12), dp(6), dp(12), dp(6));
            retry.setBackground(bubbleBg(BG2));
            retry.setContentDescription(
                    "再試行: " + message.text);
            retry.setOnClickListener(v -> retry(message));
            LinearLayout.LayoutParams retryParams =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            retryParams.topMargin = dp(4);
            retryParams.gravity = Gravity.END;
            wrap.addView(retry, retryParams);
            // Tapping the failed bubble itself also retries.
            body.setOnClickListener(v -> retry(message));
        }
        return wrap;
    }

    // --- Attachments (2026-12-25 user request) ---
    // Images render inline (tap = full screen in-app, so
    // FLAG_SECURE keeps applying), video/audio play in the
    // bubble, other files download on tap and open with a
    // viewer app, web links open in the browser. Workspace
    // refs come from the paired cloud attachment store;
    // the VM uploader may lag a few seconds behind a new
    // message, so image loads retry a few times.

    private String attachmentUrl(
            ChatAttachments.Attachment attachment) {
        if (attachment.isRemote()) return attachment.ref;
        try {
            return Routes.felisInboxUrl() + "/attachment?path="
                    + URLEncoder.encode(attachment.ref, "UTF-8");
        } catch (Exception e) {
            return Routes.felisInboxUrl() + "/attachment";
        }
    }

    private Map<String, String> authHeaders(
            ChatAttachments.Attachment attachment) {
        Map<String, String> headers = new HashMap<>();
        headers.put("User-Agent", NewsStore.UA);
        if (!attachment.isRemote()) {
            headers.put("Authorization",
                    "Bearer " + Pairing.bearer(activity));
        }
        return headers;
    }

    private View attachmentView(
            ChatAttachments.Attachment attachment, boolean user) {
        switch (attachment.kind) {
            case "image": return imageView(attachment, false, null, 0);
            case "video": return videoView(attachment);
            case "audio": return mediaButton(attachment,
                    "▶ 音声 " + attachment.name(),
                    () -> playAudio(attachment));
            default: return mediaButton(attachment,
                    "📄 " + attachment.name(),
                    () -> openFile(attachment));
        }
    }

    private TextView mediaButton(
            ChatAttachments.Attachment attachment, String label,
            Runnable action) {
        TextView button = tv(label, 14, INK, false);
        button.setPadding(dp(14), dp(10), dp(14), dp(10));
        button.setBackground(bubbleBg(BG2));
        button.setMaxWidth(dp(bubbleMaxWidthDp(
                screenWidthDp(), false)));
        button.setContentDescription(label);
        if (action != null) {
            button.setOnClickListener(v -> action.run());
        }
        return button;
    }

    static List<ChatAttachments.Attachment> imagesOf(
            List<ChatAttachments.Attachment> attachments) {
        List<ChatAttachments.Attachment> images =
                new ArrayList<>();
        for (ChatAttachments.Attachment attachment
                : attachments) {
            if ("image".equals(attachment.kind)) {
                images.add(attachment);
            }
        }
        return images;
    }

    private View imageStrip(
            List<ChatAttachments.Attachment> images) {
        HorizontalScrollView strip =
                new HorizontalScrollView(activity);
        strip.setHorizontalScrollBarEnabled(false);
        strip.setContentDescription(
                "画像" + images.size() + "枚 横スクロール");
        LinearLayout rowLayout = row();
        rowLayout.setGravity(Gravity.CENTER_VERTICAL);
        for (int i = 0; i < images.size(); i++) {
            View thumb = imageView(images.get(i), true,
                    images, i);
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            if (i < images.size() - 1) {
                params.rightMargin = dp(8);
            }
            rowLayout.addView(thumb, params);
        }
        strip.addView(rowLayout,
                new HorizontalScrollView.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT));
        return strip;
    }

    private View imageView(
            ChatAttachments.Attachment attachment,
            boolean compact,
            List<ChatAttachments.Attachment> group,
            int groupIndex) {
        LinearLayout box = col();
        box.setBackground(bubbleBg(BG2));
        box.setPadding(dp(6), dp(6), dp(6), dp(6));
        ImageView image = new ImageView(activity);
        image.setAdjustViewBounds(true);
        // Strip thumbnails share one height so the row
        // reads as a strip; a lone image stays large.
        image.setMaxWidth(dp(compact ? 200
                : bubbleMaxWidthDp(screenWidthDp(), false) - 12));
        image.setMaxHeight(dp(compact ? 200 : 320));
        if (compact) {
            image.setMinimumHeight(dp(140));
            image.setScaleType(
                    ImageView.ScaleType.CENTER_CROP);
        }
        image.setContentDescription("画像 " + attachment.name());
        TextView status = tv("画像を読み込み中…", 12, GRAY, false);
        status.setPadding(dp(8), dp(compact ? 56 : 24), dp(8), dp(compact ? 56 : 24));
        box.addView(status);
        box.addView(image);
        image.setVisibility(View.GONE);
        Bitmap cached = imageCache.get(attachment.ref);
        if (cached != null) {
            status.setVisibility(View.GONE);
            image.setVisibility(View.VISIBLE);
            image.setImageBitmap(cached);
        } else {
            loadImage(attachment, image, status, 0);
        }
        box.setOnClickListener(v -> {
            Bitmap bitmap = imageCache.get(attachment.ref);
            if (bitmap != null) {
                if (group != null && group.size() >= 2) {
                    showFullImages(group, groupIndex);
                } else {
                    showFullImage(bitmap);
                }
            } else {
                status.setText("画像を読み込み中…");
                status.setVisibility(View.VISIBLE);
                loadImage(attachment, image, status, 0);
            }
        });
        return box;
    }

    private void loadImage(ChatAttachments.Attachment attachment,
            ImageView image, TextView status, int attempt) {
        new Thread(() -> {
            Bitmap bitmap = null;
            try {
                byte[] bytes = fetchBytes(attachment,
                        16 * 1024 * 1024);
                bitmap = decodeAttachmentImage(bytes);
            } catch (Exception ignored) {
            }
            Bitmap result = bitmap;
            handler.post(() -> {
                if (result != null) {
                    imageCache.put(attachment.ref, result);
                    status.setVisibility(View.GONE);
                    image.setVisibility(View.VISIBLE);
                    image.setImageBitmap(result);
                } else if (attempt < 4 && visible) {
                    // Uploader may not have filled the store
                    // yet; retry behind the placeholder.
                    handler.postDelayed(() -> {
                        if (visible) {
                            loadImage(attachment, image, status,
                                    attempt + 1);
                        }
                    }, 5_000);
                } else {
                    status.setText("画像を開けなかった"
                            + "（タップで再試行）");
                }
            });
        }, "chat-image-load").start();
    }

    /** Long-edge cap for attachment bitmaps: bubble and
     *  fullscreen share the bitmap, so it must stay sharp
     *  full-screen. The old power-of-two sampling to
     *  <=1080 turned a 2560px image into 640px and a
     *  1920px one into 960px (2026-12-26 low-resolution
     *  report); decode to an exact 2048px long edge. */
    static final int ATTACH_IMAGE_MAX_PX = 2048;

    static int[] attachmentTargetSize(int width,
            int height) {
        int longest = Math.max(width, height);
        if (longest <= ATTACH_IMAGE_MAX_PX || longest <= 0) {
            return new int[] {width, height};
        }
        double scale = (double) ATTACH_IMAGE_MAX_PX
                / longest;
        return new int[] {
                Math.max(1, (int) Math.round(width * scale)),
                Math.max(1, (int) Math.round(
                        height * scale))};
    }

    static Bitmap decodeAttachmentImage(byte[] bytes)
            throws Exception {
        BitmapFactory.Options bounds =
                new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0,
                bytes.length, bounds);
        int[] target = attachmentTargetSize(
                bounds.outWidth, bounds.outHeight);
        if (target[0] == bounds.outWidth
                && target[1] == bounds.outHeight) {
            return BitmapFactory.decodeByteArray(bytes, 0,
                    bytes.length);
        }
        try {
            ImageDecoder.Source source =
                    ImageDecoder.createSource(
                            ByteBuffer.wrap(bytes));
            return ImageDecoder.decodeBitmap(source,
                    (decoder, info, src) -> {
                        decoder.setTargetSize(target[0],
                                target[1]);
                        decoder.setAllocator(ImageDecoder
                                .ALLOCATOR_SOFTWARE);
                    });
        } catch (Exception ignored) {
            // Fall through to sampled decode + exact scale.
        }
        int sample = 1;
        while (Math.max(bounds.outWidth, bounds.outHeight)
                / (sample * 2) >= ATTACH_IMAGE_MAX_PX) {
            sample *= 2;
        }
        BitmapFactory.Options options =
                new BitmapFactory.Options();
        options.inSampleSize = sample;
        Bitmap sampled = BitmapFactory.decodeByteArray(
                bytes, 0, bytes.length, options);
        if (sampled == null) return null;
        if (sampled.getWidth() == target[0]
                && sampled.getHeight() == target[1]) {
            return sampled;
        }
        Bitmap scaled = Bitmap.createScaledBitmap(sampled,
                target[0], target[1], true);
        if (scaled != sampled) sampled.recycle();
        return scaled;
    }

    private void showFullImage(Bitmap bitmap) {
        if (activity.isFinishing()
                || activity.isDestroyed()) return;
        Dialog dialog = new Dialog(activity,
                android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        ImageView image = new ImageView(activity);
        image.setImageBitmap(bitmap);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        image.setBackgroundColor(Color.BLACK);
        image.setContentDescription("画像を閉じる");
        image.setOnClickListener(v -> dialog.dismiss());
        dialog.setContentView(image);
        if (dialog.getWindow() != null) {
            dialog.getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_SECURE);
        }
        try {
            dialog.show();
        } catch (Exception ignored) {
            // Activity window gone between tap and show.
        }
    }

    /** Full-screen view for a multi-image strip: swipe
     *  left/right moves between the message's images,
     *  tap closes. Only already-loaded bitmaps are shown;
     *  a neighbour still loading keeps the current image. */
    private void showFullImages(
            List<ChatAttachments.Attachment> group,
            int startIndex) {
        if (activity.isFinishing()
                || activity.isDestroyed()) return;
        Dialog dialog = new Dialog(activity,
                android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        ImageView image = new ImageView(activity);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        image.setBackgroundColor(Color.BLACK);
        int[] index = {startIndex};
        Runnable render = () -> {
            Bitmap bitmap = imageCache.get(
                    group.get(index[0]).ref);
            if (bitmap != null) image.setImageBitmap(bitmap);
            image.setContentDescription("画像 "
                    + (index[0] + 1) + "/" + group.size()
                    + " スワイプで切替 タップで閉じる");
        };
        render.run();
        float[] downX = {0f};
        image.setOnTouchListener((v, event) -> {
            if (event.getAction()
                    == MotionEvent.ACTION_DOWN) {
                downX[0] = event.getX();
                return true;
            }
            if (event.getAction() == MotionEvent.ACTION_UP) {
                float dx = event.getX() - downX[0];
                if (Math.abs(dx) < dp(24)) {
                    dialog.dismiss();
                } else {
                    int next = index[0] + (dx < 0 ? 1 : -1);
                    if (next >= 0 && next < group.size()
                            && imageCache.get(
                                    group.get(next).ref)
                                    != null) {
                        index[0] = next;
                        render.run();
                    }
                }
                return true;
            }
            return true;
        });
        dialog.setContentView(image);
        if (dialog.getWindow() != null) {
            dialog.getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_SECURE);
        }
        try {
            dialog.show();
        } catch (Exception ignored) {
            // Activity window gone between tap and show.
        }
    }

    private View videoView(
            ChatAttachments.Attachment attachment) {
        LinearLayout box = col();
        TextView play = mediaButton(attachment,
                "▶ 動画 " + attachment.name(), null);
        box.addView(play);
        play.setOnClickListener(v -> {
            play.setVisibility(View.GONE);
            VideoView video = new VideoView(activity);
            video.setLayoutParams(new LinearLayout.LayoutParams(
                    dp(bubbleMaxWidthDp(screenWidthDp(), false)),
                    dp(200)));
            MediaController controller =
                    new MediaController(activity);
            controller.setAnchorView(video);
            video.setMediaController(controller);
            video.setVideoURI(Uri.parse(
                    attachmentUrl(attachment)),
                    authHeaders(attachment));
            video.setOnPreparedListener(mp -> {
                try { video.start(); }
                catch (Exception ignored) {}
            });
            video.setOnErrorListener((mp, what, extra) -> {
                Toast.makeText(activity,
                        "動画を再生できなかった",
                        Toast.LENGTH_SHORT).show();
                return true;
            });
            box.addView(video);
        });
        return box;
    }

    private void playAudio(
            ChatAttachments.Attachment attachment) {
        try {
            if (audioPlayer != null) {
                try { audioPlayer.release(); }
                catch (Exception ignored) {}
                audioPlayer = null;
            }
            MediaPlayer player = new MediaPlayer();
            audioPlayer = player;
            player.setDataSource(activity,
                    Uri.parse(attachmentUrl(attachment)),
                    authHeaders(attachment));
            player.setOnPreparedListener(mp -> {
                // A newer tap / leaving the tab released
                // this player while it prepared; starting
                // a released player throws on the main
                // thread and killed the app.
                if (audioPlayer != player) return;
                try {
                    player.start();
                } catch (Exception e) {
                    Toast.makeText(activity,
                            "音声を再生できなかった",
                            Toast.LENGTH_SHORT).show();
                }
            });
            player.setOnCompletionListener(mp -> {
                if (audioPlayer == player) {
                    audioPlayer = null;
                }
                try { player.release(); }
                catch (Exception ignored) {}
            });
            player.setOnErrorListener((mp, what, extra) -> {
                if (audioPlayer == player) {
                    audioPlayer = null;
                    Toast.makeText(activity,
                            "音声を再生できなかった",
                            Toast.LENGTH_SHORT).show();
                }
                try { player.release(); }
                catch (Exception ignored) {}
                return true;
            });
            player.prepareAsync();
            setStatus("音声を再生中…");
        } catch (Exception e) {
            Toast.makeText(activity, "音声を再生できなかった",
                    Toast.LENGTH_SHORT).show();
        }
    }

    private void openFile(ChatAttachments.Attachment attachment) {
        if (attachment.isRemote()) {
            try {
                activity.startActivity(new Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse(attachment.ref)));
            } catch (Exception e) {
                Toast.makeText(activity, "リンクを開けなかった",
                        Toast.LENGTH_SHORT).show();
            }
            return;
        }
        setStatus("ファイルを読み込み中…");
        new Thread(() -> {
            try {
                byte[] bytes = fetchBytes(attachment,
                        32 * 1024 * 1024);
                File dir = new File(activity.getCacheDir(),
                        "chat-attachments");
                if (!dir.exists()) dir.mkdirs();
                String safe = attachment.name()
                        .replaceAll("[^A-Za-z0-9._-]", "_");
                File file = new File(dir, safe);
                try (FileOutputStream out =
                        new FileOutputStream(file)) {
                    out.write(bytes);
                }
                Uri uri = new Uri.Builder()
                        .scheme("content")
                        .authority(
                                "com.tarematsu.news.apkprovider")
                        .appendPath("chat-attachments")
                        .appendPath(safe).build();
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri,
                        mimeOf(attachment, safe));
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                handler.post(() -> {
                    setStatus("");
                    try {
                        activity.startActivity(intent);
                    } catch (Exception e) {
                        Toast.makeText(activity,
                                "開けるアプリがなかった",
                                Toast.LENGTH_SHORT).show();
                    }
                });
            } catch (Exception e) {
                handler.post(() -> {
                    setStatus("");
                    Toast.makeText(activity,
                            "ファイルを開けなかった",
                            Toast.LENGTH_SHORT).show();
                });
            }
        }, "chat-file-open").start();
    }

    private String mimeOf(ChatAttachments.Attachment attachment,
            String name) {
        if (attachment.mime != null
                && !attachment.mime.isEmpty()) {
            return attachment.mime;
        }
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".txt")) return "text/plain";
        if (lower.endsWith(".md")) return "text/markdown";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".csv")) return "text/csv";
        if (lower.endsWith(".zip")) return "application/zip";
        if (lower.endsWith(".apk")) {
            return "application/vnd.android.package-archive";
        }
        return "application/octet-stream";
    }

    private byte[] fetchBytes(
            ChatAttachments.Attachment attachment, int maxBytes)
            throws Exception {
        HttpURLConnection conn = (HttpURLConnection)
                new URL(attachmentUrl(attachment))
                        .openConnection();
        try {
            conn.setInstanceFollowRedirects(true);
            for (Map.Entry<String, String> header
                    : authHeaders(attachment).entrySet()) {
                conn.setRequestProperty(header.getKey(),
                        header.getValue());
            }
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(30000);
            if (conn.getResponseCode() != 200) {
                throw new IllegalStateException(
                        "attachment HTTP "
                                + conn.getResponseCode());
            }
            try (InputStream in = conn.getInputStream();
                    ByteArrayOutputStream out =
                            new ByteArrayOutputStream()) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) >= 0) {
                    out.write(buffer, 0, read);
                    if (out.size() > maxBytes) {
                        throw new IllegalStateException(
                                "attachment too large");
                    }
                }
                return out.toByteArray();
            }
        } finally {
            conn.disconnect();
        }
    }

    /** Long-press copy (2026-12-25 user request): the
     *  standard Android selection menu on bubble text.
     *  Root cause of the 1.8.233 failure (bug check
     *  2026-12-25): setFocusableInTouchMode(false) makes
     *  the framework cancel selection the moment it
     *  starts, because the view never takes focus from
     *  the touch. Selectable text must stay touch-
     *  focusable. The old IME-flip concern is covered
     *  elsewhere now: touching the message area
     *  dismisses the keyboard by design, auto-scroll
     *  never moves focus, and the input carries a
     *  Japanese IME hint for when it regains focus. */
    static void makeSelectable(TextView body) {
        makeSelectable(body, null);
    }

    /** Selectable bubble whose copy action puts the raw
     *  Markdown source on the clipboard (2026-12-25 user
     *  request): the rendered text has ** markers and
     *  widget tokens stripped, but long-press copy must
     *  still yield the original. Partial selections copy
     *  the rendered selection as usual. */
    static void makeSelectable(TextView body, String raw) {
        body.setTextIsSelectable(true);
        // Not touch-focusable for ordinary taps (they must
        // not steal IME focus), but selection requires
        // requestFocus() to succeed in touch mode, so
        // grant it at the long-press moment only and
        // revoke it when focus leaves. Returning false
        // lets the Editor start selection right after.
        body.setFocusableInTouchMode(false);
        body.setLongClickable(true);
        body.setOnLongClickListener(v -> {
            v.setFocusableInTouchMode(true);
            v.requestFocus();
            return false;
        });
        body.setOnFocusChangeListener((v, hasFocus) -> {
            if (!hasFocus) {
                v.setFocusableInTouchMode(false);
            }
        });
        if (raw != null && !raw.isEmpty()) {
            body.setCustomSelectionActionModeCallback(
                    new android.view.ActionMode.Callback() {
                @Override
                public boolean onCreateActionMode(
                        android.view.ActionMode mode,
                        android.view.Menu menu) {
                    return true;
                }

                @Override
                public boolean onPrepareActionMode(
                        android.view.ActionMode mode,
                        android.view.Menu menu) {
                    return false;
                }

                @Override
                public boolean onActionItemClicked(
                        android.view.ActionMode mode,
                        android.view.MenuItem item) {
                    if (item.getItemId() != android.R.id.copy) {
                        return false;
                    }
                    copySelection(body, raw);
                    mode.finish();
                    return true;
                }

                @Override
                public void onDestroyActionMode(
                        android.view.ActionMode mode) {
                }
            });
        }
    }

    /** Copy the whole raw source when the selection
     *  covers the bubble, else the rendered selection. */
    static String copySelection(TextView body, String raw) {
        int start = body.getSelectionStart();
        int end = body.getSelectionEnd();
        boolean whole = start <= 0
                && end >= body.getText().length();
        String copied = whole && raw != null ? raw
                : body.getText().subSequence(
                        Math.max(0, start),
                        Math.max(0, end)).toString();
        android.content.ClipboardManager clipboard =
                (android.content.ClipboardManager)
                        body.getContext().getSystemService(
                                Context.CLIPBOARD_SERVICE);
        if (clipboard != null) {
            clipboard.setPrimaryClip(
                    ClipData.newPlainText("フェリス", copied));
        }
        return copied;
    }

    /** Link taps without killing selection:
     *  LinkMovementMethod consumes touches and breaks
     *  long-press selection, so bubbles use an
     *  ArrowKeyMovementMethod (the selectable-text
     *  default) that only intercepts a short tap that
     *  lands on a URLSpan. */
    static final class LinkAwareMovementMethod
            extends ArrowKeyMovementMethod {
        private long downAt;
        private float downX;
        private float downY;

        @Override
        public boolean onTouchEvent(TextView widget,
                Spannable buffer, MotionEvent event) {
            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                downAt = event.getEventTime();
                downX = event.getX();
                downY = event.getY();
            } else if (action == MotionEvent.ACTION_UP
                    && event.getEventTime() - downAt < 300
                    && Math.abs(event.getX() - downX) < 24
                    && Math.abs(event.getY() - downY) < 24
                    && widget.getSelectionStart()
                            == widget.getSelectionEnd()) {
                URLSpan span = spanAt(widget, buffer, event);
                if (span != null) {
                    try {
                        widget.getContext().startActivity(
                                new Intent(
                                        Intent.ACTION_VIEW,
                                        Uri.parse(
                                                span.getURL())));
                        return true;
                    } catch (Exception ignored) {
                    }
                }
            }
            return super.onTouchEvent(widget, buffer, event);
        }

        private URLSpan spanAt(TextView widget,
                Spannable buffer, MotionEvent event) {
            Layout layout = widget.getLayout();
            if (layout == null) return null;
            int x = (int) event.getX()
                    - widget.getTotalPaddingLeft()
                    + widget.getScrollX();
            int y = (int) event.getY()
                    - widget.getTotalPaddingTop()
                    + widget.getScrollY();
            int line = layout.getLineForVertical(y);
            int offset = layout.getOffsetForHorizontal(
                    line, x);
            URLSpan[] spans = buffer.getSpans(
                    offset, offset, URLSpan.class);
            return spans.length > 0 ? spans[0] : null;
        }
    }

    private String dayLabel(long ts) {
        if (ts <= 0) return "";
        SimpleDateFormat format = new SimpleDateFormat(
                "yyyy年M月d日 (E)", Locale.JAPAN);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Tokyo"));
        return format.format(new Date(ts));
    }

    private String timeLabel(long ts) {
        if (ts <= 0) return "";
        SimpleDateFormat format = new SimpleDateFormat(
                "H:mm", Locale.JAPAN);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Tokyo"));
        return format.format(new Date(ts));
    }

    /** Fetched history plus unconfirmed local sends, in
     *  timestamp order (stable, so equal stamps keep the
     *  history copy first). */
    private List<Message> merged() {
        List<Message> shown = new ArrayList<>(messages);
        shown.addAll(localPending);
        shown.sort((a, b) -> Long.compare(a.ts, b.ts));
        return shown;
    }

    /** Field copies for render diffing: local pending
     *  bubbles mutate in place (pending -> failed), so
     *  holding the live objects would hide the change. */
    private static List<Message> snapshot(
            List<Message> shown) {
        List<Message> out = new ArrayList<>();
        for (Message m : shown) {
            Message copy = new Message(m.role, m.text, m.ts,
                    m.pending, m.partial, m.id);
            copy.failed = m.failed;
            copy.error = m.error;
            out.add(copy);
        }
        return out;
    }

    /** True when only the last bubble's text / partial
     *  flag changed (streaming growth, or the completed
     *  final replacing its partial), so render() can
     *  update that bubble in place. Attachment-bearing
     *  texts rebuild, since their views are structural. */
    static boolean canUpdateLastInPlace(
            List<Message> previous, List<Message> shown) {
        if (previous == null || shown == null
                || previous.isEmpty()
                || previous.size() != shown.size()) {
            return false;
        }
        for (int i = 0; i < shown.size() - 1; i++) {
            Message a = previous.get(i);
            Message b = shown.get(i);
            if (!a.role.equals(b.role) || a.ts != b.ts
                    || a.pending != b.pending
                    || a.failed != b.failed
                    || a.partial != b.partial
                    || !a.error.equals(b.error)
                    || !a.id.equals(b.id)
                    || !a.text.equals(b.text)) {
                return false;
            }
        }
        Message a = previous.get(previous.size() - 1);
        Message b = shown.get(shown.size() - 1);
        return a.role.equals(b.role) && a.ts == b.ts
                && a.pending == b.pending
                && a.failed == b.failed
                && a.error.equals(b.error)
                && a.id.equals(b.id)
                && ChatAttachments.parse(a.text)
                        .attachments.isEmpty()
                && ChatAttachments.parse(b.text)
                        .attachments.isEmpty()
                && ChatAttachments.parse(a.text)
                        .options.isEmpty()
                && ChatAttachments.parse(b.text)
                        .options.isEmpty();
    }

    /** Longest text wins across polls (2026-12-25
     *  truncation report): a segmented reply can post an
     *  early final holding only its first segment, stream
     *  the continuation as a longer partial, then complete.
     *  Whichever copy of a message id is longest is the
     *  truth; a shorter copy (stale final, out-of-order
     *  partial) must never shrink what is already shown.
     *  Also drops a partial whose same-id final in the
     *  same fetch already covers it. */
    static List<Message> mergeFetched(List<Message> previous,
            List<Message> fetched) {
        return mergeFetched(previous, fetched,
                System.currentTimeMillis());
    }

    /** Append attachment refs present in {@code other}
     *  but missing from {@code base}. Longest-wins merging
     *  must never drop media: a ref-only copy and a
     *  text-only copy of one message union instead of
     *  the shorter/longer one erasing the other half
     *  (2026-12-26 disappear report). */
    static String preserveAttachmentRefs(String base,
            String other) {
        String result = base == null ? "" : base;
        for (ChatAttachments.Attachment a
                : ChatAttachments.parse(other).attachments) {
            if (result.contains(a.ref)) continue;
            String ref = a.isRemote() ? a.ref
                    : "sandbox://workspace/" + a.ref;
            String line = "![" + a.name() + "](" + ref + ")";
            result = result.isEmpty() ? line
                    : result + "\n" + line;
        }
        return result;
    }

    static List<Message> mergeFetched(List<Message> previous,
            List<Message> fetched, long nowMs) {
        // Collapse same-id copies inside one fetch (a
        // partial beside its final, a ref-only copy beside
        // the text) at the first copy's position, unioning
        // text length and attachment refs, so one message
        // never renders twice or out of order.
        List<Message> deduped = new ArrayList<>();
        for (Message next : fetched) {
            Message seen = null;
            int seenIndex = -1;
            if (!next.id.isEmpty()) {
                for (int i = 0; i < deduped.size(); i++) {
                    if (next.id.equals(deduped.get(i).id)) {
                        seen = deduped.get(i);
                        seenIndex = i;
                        break;
                    }
                }
            }
            if (seen == null) {
                deduped.add(new Message(next.role, next.text,
                        next.ts, next.pending, next.partial,
                        next.id));
            } else {
                // Compare body text only: a ref-only copy
                // is often longer than the caption, and
                // raw-length wins dropped the body.
                String longer = ChatAttachments.parse(
                                next.text).text.length()
                        > ChatAttachments.parse(
                                seen.text).text.length()
                        ? next.text : seen.text;
                deduped.set(seenIndex, new Message(
                        seen.role,
                        preserveAttachmentRefs(longer,
                                longer == next.text
                                        ? seen.text
                                        : next.text),
                        seen.ts, seen.pending,
                        seen.partial && next.partial,
                        seen.id));
            }
        }
        fetched = deduped;
        List<Message> out = new ArrayList<>();
        for (Message next : fetched) {
            if (next.partial && !next.id.isEmpty()) {
                boolean covered = false;
                for (Message other : fetched) {
                    if (!other.partial
                            && next.id.equals(other.id)
                            && other.text.length()
                                >= next.text.length()
                            && other.text.startsWith(next.text)) {
                        covered = true;
                        break;
                    }
                }
                if (covered) continue;
            }
            Message best = next;
            if (!next.id.isEmpty()) {
                for (Message prev : previous) {
                    if (!next.id.equals(prev.id)) continue;
                    if (prev.text.length()
                                > best.text.length()
                            && prev.text.startsWith(
                                    ChatAttachments.parse(
                                            best.text).text)) {
                        best = new Message(next.role,
                                preserveAttachmentRefs(
                                        prev.text, best.text),
                                next.ts, false,
                                next.partial, next.id);
                    } else {
                        String union =
                                preserveAttachmentRefs(
                                        best.text, prev.text);
                        if (!union.equals(best.text)) {
                            best = new Message(next.role,
                                    union, next.ts, false,
                                    next.partial, next.id);
                        }
                    }
                }
            }
            out.add(best);
        }
        // A snapshot landing between the cloud clearing a
        // partial and storing its final contains neither
        // copy; dropping the shown partial then made the
        // bubble vanish for a beat before the final
        // arrived (2026-12-25). Keep a recent partial
        // until its same-id final (or the cloud's own
        // 3-minute partial lifetime) settles it.
        for (Message prev : previous) {
            if (!prev.partial || prev.id.isEmpty()
                    || nowMs - prev.ts > 180_000L) {
                continue;
            }
            boolean present = false;
            for (Message next : out) {
                if (prev.id.equals(next.id)) {
                    present = true;
                    break;
                }
            }
            if (!present) out.add(prev);
        }
        return out;
    }

    /** Drop local sends the fetched history now contains:
     *  same user text within 10 minutes, matched one-to-one
     *  oldest-first so repeated identical texts confirm one
     *  bubble each. Failed bubbles are never auto-dropped. */
    static void confirmPending(List<Message> history,
            List<Message> pending) {
        List<Message> unmatched = new ArrayList<>(history);
        pending.removeIf(local -> {
            if (local.failed) return false;
            for (int i = 0; i < unmatched.size(); i++) {
                Message remote = unmatched.get(i);
                if ("user".equals(remote.role)
                        && remote.text.equals(local.text)
                        && remote.ts >= local.ts - 60_000L
                        && remote.ts <= local.ts + 10 * 60_000L) {
                    unmatched.remove(i);
                    return true;
                }
            }
            return false;
        });
    }

    /** Send plain text as the user (choice-button taps
     *  use this too, 2026-12-25). */
    void sendText(String text) {
        if (text == null || text.trim().isEmpty()) return;
        Message optimistic = new Message("user", text.trim(),
                System.currentTimeMillis(), true);
        localPending.add(optimistic);
        render(true);
        post(optimistic);
    }

    private void send() {
        if (input == null) return;
        String text = input.getText().toString().trim();
        if (text.isEmpty() && stagedUris.isEmpty()) return;
        input.setText("");
        if (stagedUris.isEmpty()) {
            sendText(text);
            return;
        }
        // Caption + staged attachments together.
        List<Uri> uris = new ArrayList<>(stagedUris);
        stagedUris.clear();
        renderStaged();
        Message message = buildAttachMessage(text, uris);
        localPending.add(message);
        render(true);
        post(message);
    }

    private Message buildAttachMessage(String caption,
            List<Uri> uris) {
        List<String> paths = new ArrayList<>();
        List<String> names = new ArrayList<>();
        List<String> mimes = new ArrayList<>();
        List<String> refs = new ArrayList<>();
        String stamp = new SimpleDateFormat(
                "yyyyMMdd-HHmmss", Locale.ROOT)
                .format(new Date());
        for (int i = 0; i < uris.size(); i++) {
            String name = displayName(uris.get(i));
            String mime = mimeOf(uris.get(i), name);
            String safe = sanitizeName(name, mime);
            String path = ATTACH_PREFIX + stamp + "-"
                    + (int) (Math.random() * 1_000_000)
                    + "-" + i + "-" + safe;
            paths.add(path);
            names.add(name);
            mimes.add(mime);
            refs.add(refFor(mime, path));
        }
        Message message = new Message("user",
                buildText(caption, refs),
                System.currentTimeMillis(), true);
        message.attachUris = uris;
        message.attachPaths = paths;
        message.attachNames = names;
        message.attachMimes = mimes;
        return message;
    }

    private void retry(Message message) {
        if (!message.failed) return;
        message.failed = false;
        message.error = "";
        message.pending = true;
        message.ts = System.currentTimeMillis();
        render(true);
        post(message);
    }

    private void pickAttachments() {
        Intent intent = new Intent(
                Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try {
            activity.startActivityForResult(
                    intent, REQUEST_ATTACH);
        } catch (Exception e) {
            Toast.makeText(activity,
                    "ファイル選択を開けなかった",
                    Toast.LENGTH_SHORT).show();
        }
    }

    /** Picker result (MainActivity forwards it): stage
     *  the picked files as chips and WAIT -- sending
     *  happens on the send button so a caption typed
     *  after picking goes with them (2026-12-25 user
     *  request; picking used to send immediately). */
    void onAttachResult(int resultCode, Intent data) {
        if (resultCode != Activity.RESULT_OK
                || data == null) return;
        List<Uri> uris = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null) uris.add(uri);
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        if (uris.isEmpty()) return;
        for (Uri uri : uris) {
            if (stagedUris.size() >= MAX_ATTACH_FILES) break;
            // Keep read access while staged (the picker
            // grant can lapse before the user sends).
            try {
                activity.getContentResolver()
                        .takePersistableUriPermission(uri,
                                Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception ignored) {
            }
            if (!stagedUris.contains(uri)) stagedUris.add(uri);
        }
        renderStaged();
        setStatus("添付" + stagedUris.size()
                + "件 メッセージと一緒に送信できるよ");
        if (input != null) input.requestFocus();
    }

    static String buildText(String caption,
            List<String> refs) {
        String joined = String.join("\n", refs);
        return caption == null || caption.isEmpty()
                ? joined : caption + "\n" + joined;
    }

    static String refFor(String mime, String path) {
        String kind = mime != null
                && mime.startsWith("image/") ? "image"
                : mime != null && mime.startsWith("video/")
                        ? "video"
                : mime != null && mime.startsWith("audio/")
                        ? "audio" : "file";
        String safeMime = mime == null || mime.isEmpty()
                ? "application/octet-stream" : mime;
        return "[" + kind + ":" + safeMime
                + " workspace/" + path + "]";
    }

    /** Workspace-safe file name: ASCII word chars, dot and
     *  dash only (the ref is space/bracket delimited in
     *  chat text), length-capped, extension kept or
     *  derived from the mime type. */
    static String sanitizeName(String name, String mime) {
        String base = name == null ? "" : name;
        int slash = Math.max(base.lastIndexOf('/'),
                base.lastIndexOf('\\'));
        if (slash >= 0) base = base.substring(slash + 1);
        base = base.replaceAll("[^A-Za-z0-9._-]", "_")
                .replaceAll("^\\.+", "");
        if (base.isEmpty() || ".".equals(base)) {
            base = "file";
        }
        if (!base.contains(".") && mime != null) {
            String ext = MimeTypeMap.getSingleton()
                    .getExtensionFromMimeType(mime);
            if (ext == null || ext.isEmpty()) {
                // MimeTypeMap is sparse for some types;
                // the extension drives kind detection in
                // history rendering, so cover the common
                // media types directly.
                switch (mime) {
                    case "image/jpeg": ext = "jpg"; break;
                    case "image/png": ext = "png"; break;
                    case "image/gif": ext = "gif"; break;
                    case "image/webp": ext = "webp"; break;
                    case "video/mp4": ext = "mp4"; break;
                    case "video/webm": ext = "webm"; break;
                    case "audio/mpeg": ext = "mp3"; break;
                    case "audio/wav":
                    case "audio/x-wav": ext = "wav"; break;
                    case "audio/ogg": ext = "ogg"; break;
                    case "application/pdf": ext = "pdf"; break;
                    default: ext = ""; break;
                }
            }
            if (!ext.isEmpty()) base = base + "." + ext;
        }
        if (base.length() > 80) {
            int dot = base.lastIndexOf('.');
            String ext = dot > 0
                    ? base.substring(dot) : "";
            base = base.substring(0,
                    Math.max(1, 80 - ext.length())) + ext;
        }
        return base;
    }

    private String displayName(Uri uri) {
        try (Cursor cursor = activity.getContentResolver()
                .query(uri, new String[] {
                        OpenableColumns.DISPLAY_NAME },
                        null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null && !name.isEmpty()) {
                    return name;
                }
            }
        } catch (Exception ignored) {
        }
        String segment = uri.getLastPathSegment();
        return segment == null || segment.isEmpty()
                ? "file" : segment;
    }

    private String mimeOf(Uri uri, String name) {
        String mime = null;
        try {
            mime = activity.getContentResolver()
                    .getType(uri);
        } catch (Exception ignored) {
        }
        if (mime == null || mime.isEmpty()
                || "application/octet-stream".equals(mime)) {
            int dot = name.lastIndexOf('.');
            if (dot >= 0) {
                String byExt = MimeTypeMap.getSingleton()
                        .getMimeTypeFromExtension(name
                                .substring(dot + 1)
                                .toLowerCase(Locale.ROOT));
                if (byExt != null) mime = byExt;
            }
        }
        return mime == null || mime.isEmpty()
                ? "application/octet-stream" : mime;
    }

    /** Upload picked bytes to the paired attachment store;
     *  returns "" on success or a failure detail. Runs on
     *  the send thread before the reply post, so the ref
     *  in the message never points at missing bytes. */
    private String uploadAttachments(Message message) {
        if (message.attachUris == null
                || message.attachUris.isEmpty()) return "";
        if (!Pairing.isPaired(activity)) return "未ペアリング";
        long total = 0;
        for (int i = 0; i < message.attachUris.size(); i++) {
            byte[] bytes;
            try (InputStream in = activity
                    .getContentResolver().openInputStream(
                            message.attachUris.get(i))) {
                if (in == null) return "ファイルを開けなかった";
                ByteArrayOutputStream out =
                        new ByteArrayOutputStream();
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    if (out.size() > MAX_ATTACH_BYTES) {
                        return "大きすぎる (20MBまで)";
                    }
                }
                bytes = out.toByteArray();
            } catch (Exception e) {
                return "ファイルを読めなかった";
            }
            total += bytes.length;
            if (total > MAX_ATTACH_TOTAL_BYTES) {
                return "合計が大きすぎる (30MBまで)";
            }
            try {
                JSONObject body = new JSONObject();
                body.put("path", message.attachPaths.get(i));
                body.put("name", message.attachNames.get(i));
                body.put("mime", message.attachMimes.get(i));
                body.put("data_b64", Base64.encodeToString(
                        bytes, Base64.NO_WRAP));
                HttpURLConnection conn = (HttpURLConnection)
                        new URL(Routes.felisInboxUrl()
                                + "/attachment")
                                .openConnection();
                try {
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestMethod("POST");
                    conn.setRequestProperty("User-Agent",
                            NewsStore.UA);
                    conn.setRequestProperty("Authorization",
                            "Bearer "
                                    + Pairing.bearer(activity));
                    conn.setRequestProperty("Content-Type",
                            "application/json");
                    conn.setConnectTimeout(10000);
                    conn.setReadTimeout(60000);
                    conn.setDoOutput(true);
                    try (java.io.OutputStream out =
                            conn.getOutputStream()) {
                        out.write(body.toString().getBytes(
                                StandardCharsets.UTF_8));
                    }
                    int code = conn.getResponseCode();
                    if (code != 200) {
                        return "添付アップロード HTTP " + code;
                    }
                } finally {
                    conn.disconnect();
                }
            } catch (Exception e) {
                return "添付アップロード "
                        + e.getClass().getSimpleName();
            }
        }
        return "";
    }

    private void post(Message message) {
        setStatus(message.attachUris == null
                || message.attachUris.isEmpty()
                ? "送信中…" : "添付を送信中…");
        new Thread(() -> {
            String uploaded = uploadAttachments(message);
            String detail = uploaded.isEmpty()
                    ? FelisInbox.postReplyStatus(
                            activity, message.text)
                    : uploaded;
            handler.post(() -> {
                // Update state even while the tab is hidden,
                // so returning never shows a stuck 送信中….
                if (detail.isEmpty()) {
                    // Keep the bubble (still 送信中…) until
                    // history confirms it; confirmPending
                    // then swaps in the history copy.
                    setStatus("フェリス考え中…");
                    refreshNow();
                } else {
                    message.pending = false;
                    message.failed = true;
                    message.error = detail;
                    setStatus("送信できなかった (" + detail
                            + ") 再試行できるよ");
                }
                if (visible) render(pinnedToBottom);
            });
        }, "muse-chat-send").start();
    }

    private void refreshNow() {
        knownStamp = "";
        startPolling();
    }

    /** Long-poll loop while visible; each cycle holds up to
     *  25s server-side and returns as soon as either side
     *  advances, so replies appear in about a second. */
    private void startPolling() {
        final int gen = ++generation;
        if (!Pairing.isPaired(activity)) {
            setStatus("未ペアリング");
            return;
        }
        new Thread(() -> {
            while (visible && gen == generation) {
                try {
                    fetchHistory(gen);
                } catch (Exception e) {
                    handler.post(() -> {
                        if (visible && gen == generation) {
                            setStatus(loaded
                                    ? "再接続中…" : "読み込めなかった");
                        }
                    });
                    sleepQuietly(5_000);
                }
            }
        }, "muse-chat-poll").start();
    }

    private void fetchHistory(int gen) throws Exception {
        String url = Routes.felisInboxUrl() + "/history"
                + "?wait=25&known=" + knownStamp;
        HttpURLConnection conn = (HttpURLConnection)
                new URL(url).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", NewsStore.UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + Pairing.bearer(activity));
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(40000);
            if (conn.getResponseCode() != 200) {
                throw new IllegalStateException(
                        "history HTTP " + conn.getResponseCode());
            }
            String json;
            try (InputStream in = conn.getInputStream()) {
                json = new String(
                        NewsStore.readAll(in, 8 * 1024 * 1024),
                        StandardCharsets.UTF_8);
            }
            JSONObject result = new JSONObject(json);
            String partialId = result.optString("partialId", "");
            String stamp = result.optLong("felisSeq", 0)
                    + ":" + result.optLong("userSeq", 0) + ":"
                    + (partialId.isEmpty() ? ""
                        : partialId + "@"
                            + result.optLong("partialRev", 0))
                    + ":a" + result.optLong("activityRev", 0);
            List<WorkItem> fetchedActivity = parseActivity(
                    result.optJSONArray("activity"));
            JSONArray array = result.optJSONArray("messages");
            List<Message> fetched = new ArrayList<>();
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    JSONObject item = array.optJSONObject(i);
                    if (item == null) continue;
                    String text = item.optString("text", "");
                    if (text.isEmpty()) continue;
                    fetched.add(new Message(
                            item.optString("role", "felis"),
                            text, item.optLong("ts", 0),
                            false,
                            item.optBoolean("partial", false),
                            item.optString("id", "")));
                }
            }
            handler.post(() -> {
                if (!visible || gen != generation) return;
                knownStamp = stamp;
                loaded = true;
                boolean atBottom = pinnedToBottom;
                List<Message> mergedHistory =
                        mergeFetched(messages, fetched);
                messages.clear();
                messages.addAll(mergedHistory);
                confirmPending(mergedHistory, localPending);
                boolean streaming = false;
                for (Message m : mergedHistory) {
                    if (m.partial) streaming = true;
                }
                boolean awaiting = false;
                for (Message m : localPending) {
                    if (m.pending) awaiting = true;
                }
                setStatus(streaming ? "生成中…"
                        : awaiting ? "送信中…" : "");
                activityItems = fetchedActivity;
                activityFetchedAt =
                        System.currentTimeMillis();
                renderWorkPanel();
                render(atBottom);
            });
        } finally {
            conn.disconnect();
        }
    }

    private boolean isNearBottom() {
        if (scroll == null || bubbleColumn == null) return true;
        int viewport = scroll.getHeight();
        int content = bubbleColumn.getHeight();
        return content - (scroll.getScrollY() + viewport)
                < dp(160);
    }

    private static void sleepQuietly(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }
}
