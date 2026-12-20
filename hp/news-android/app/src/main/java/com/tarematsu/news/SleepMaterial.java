package com.tarematsu.news;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.os.PowerManager;
import android.os.Process;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;

/**
 * Sleep judgment material + judged-day parsing for the 睡眠
 * tab. Sleep time itself is NOT estimated on device (user
 * instruction 2026-12-20): フェリス judges it compositely
 * from the cloud environment history (CO2 rise rate,
 * ventilation, temperature / humidity) plus these phone
 * screen on/off intervals, and the app only displays the
 * judged days it reads back as a paired device. Past days
 * are revised in place when more data accumulates.
 *
 * The phone's only job here is recording judgment material:
 * screen on/off + unlock (USER_PRESENT, no permission),
 * in-app touch/scroll + XXX playback spans, and -- when the
 * user grants usage access in settings -- which app was in
 * the foreground when (UsageStats, read once at refresh,
 * never polled). A long foreground span of a video app with
 * no interaction is how フェリス tells 動画流しっぱなし
 * (left playing) from actually using the phone in bed, so
 * it does not trim the sleep span. Events stay
 * Keystore-encrypted on device and are uploaded as
 * intervals when the sleep tab refreshes.
 */
final class SleepMaterial {
    private SleepMaterial() {}

    static final TimeZone JST = TimeZone.getTimeZone("Asia/Tokyo");
    private static final long DAY_MS = 24L * 3600_000;

    static long jstMidnight(long at) {
        Calendar calendar = Calendar.getInstance(JST);
        calendar.setTimeInMillis(at);
        calendar.set(Calendar.HOUR_OF_DAY, 0);
        calendar.set(Calendar.MINUTE, 0);
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);
        return calendar.getTimeInMillis();
    }

    static String jstDate(long at) {
        Calendar calendar = Calendar.getInstance(JST);
        calendar.setTimeInMillis(at);
        return String.format(java.util.Locale.JAPAN,
                "%04d-%02d-%02d",
                calendar.get(Calendar.YEAR),
                calendar.get(Calendar.MONTH) + 1,
                calendar.get(Calendar.DAY_OF_MONTH));
    }

    /**
     * Build the panel's last-{@code count} days (oldest first)
     * from the cloud judgment payload; unjudged days come
     * back found=false so the graph keeps its slots.
     */
    static JSONArray panelDays(JSONObject payload, long now,
            int count) throws Exception {
        return panelDays(payload, now, count, null);
    }

    /**
     * Panel days with the user's own corrections overlaid.
     * A correction saved offline (not yet uploaded) already
     * wins on screen; the cloud applies the same rule, so
     * the display never flips back after upload.
     */
    static JSONArray panelDays(JSONObject payload, long now,
            int count, JSONArray localCorrections)
            throws Exception {
        Map<String, JSONObject> byDate = new HashMap<>();
        JSONArray judged = payload == null ? null
                : payload.optJSONArray("days");
        if (judged != null) {
            for (int i = 0; i < judged.length(); i++) {
                JSONObject day = judged.optJSONObject(i);
                if (day != null) {
                    byDate.put(day.optString("date"), day);
                }
            }
        }
        Map<String, JSONObject> corrections = new HashMap<>();
        if (localCorrections != null) {
            for (int i = 0; i < localCorrections.length(); i++) {
                JSONObject correction =
                        localCorrections.optJSONObject(i);
                if (correction != null
                        && validCorrection(correction)) {
                    corrections.put(
                            correction.optString("date"),
                            correction);
                }
            }
        }
        JSONArray days = new JSONArray();
        long today = jstMidnight(now);
        for (int offset = count - 1; offset >= 0; offset--) {
            long dateStart = today - offset * DAY_MS;
            String date = jstDate(dateStart);
            JSONObject judgedDay = byDate.get(date);
            JSONObject correction = corrections.get(date);
            JSONObject day = new JSONObject();
            day.put("dateStart", dateStart);
            day.put("date", date);
            boolean found = judgedDay != null
                    && judgedDay.optBoolean("found");
            if (correction != null) {
                // Ground truth beats the judgment, including
                // a day the judgment missed entirely.
                day.put("found", true);
                day.put("inBedStart",
                        correction.optLong("inBedStart"));
                day.put("inBedEnd",
                        correction.optLong("inBedEnd"));
                day.put("sleepStart",
                        correction.optLong("sleepStart"));
                day.put("sleepEnd",
                        correction.optLong("sleepEnd"));
                day.put("ventMinutes", found
                        ? judgedDay.optInt("ventMinutes") : 0);
                day.put("provisional", false);
                day.put("confidence", "高");
                day.put("corrected", true);
                day.put("confirmed",
                        correction.optBoolean("confirmed"));
                day.put("note", correction.optBoolean("confirmed")
                        ? "本人確認済み" : "本人修正");
                day.put("judgedSleepStart",
                        correction.optLong("judgedSleepStart"));
                day.put("judgedSleepEnd",
                        correction.optLong("judgedSleepEnd"));
            } else {
                day.put("found", found);
                day.put("corrected", found
                        && judgedDay.optBoolean("corrected"));
                if (found) {
                    day.put("inBedStart",
                            judgedDay.optLong("inBedStart"));
                    day.put("inBedEnd",
                            judgedDay.optLong("inBedEnd"));
                    day.put("sleepStart",
                            judgedDay.optLong("sleepStart"));
                    day.put("sleepEnd",
                            judgedDay.optLong("sleepEnd"));
                    day.put("ventMinutes",
                            judgedDay.optInt("ventMinutes"));
                    day.put("provisional",
                            judgedDay.optBoolean("provisional"));
                    day.put("confidence",
                            judgedDay.optString("confidence", "低"));
                    day.put("note", judgedDay.optString("note"));
                    day.put("judgedSleepStart",
                            judgedDay.optLong("sleepStart"));
                    day.put("judgedSleepEnd",
                            judgedDay.optLong("sleepEnd"));
                }
            }
            days.put(day);
        }
        return days;
    }

    // ---- screen on/off recording (material, encrypted) ----

    private static final String PREFS = "sleep";
    /** Tests substitute a fake (no Android Keystore on JVM). */
    static KeystoreCrypto.Encryptor cryptoOverride;

    private static KeystoreCrypto.Encryptor crypto() {
        return cryptoOverride != null ? cryptoOverride
                : KeystoreCrypto.forAlias(ALIAS);
    }
    private static final String EVENTS_KEY = "screenEvents";
    private static final String ALIAS = "kurashi-sleep";
    private static final long KEEP_MS = 35L * DAY_MS;
    private static boolean trackingRegistered;

    /**
     * Register the screen-state receiver once per process.
     * Called from the activity and the mail resident
     * service; whichever keeps the process alive records.
     * No permission is required for these broadcasts.
     */
    static synchronized void ensureScreenTracking(
            Context context) {
        if (trackingRegistered || context == null) return;
        try {
            Context app = context.getApplicationContext();
            BroadcastReceiver receiver = new BroadcastReceiver() {
                @Override public void onReceive(Context c,
                        Intent intent) {
                    String action = intent.getAction();
                    if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                        recordScreenEvent(c, false);
                    } else if (Intent.ACTION_SCREEN_ON
                                    .equals(action)
                            || Intent.ACTION_USER_PRESENT
                                    .equals(action)) {
                        recordScreenEvent(c, true);
                    }
                }
            };
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_SCREEN_OFF);
            filter.addAction(Intent.ACTION_USER_PRESENT);
            app.registerReceiver(receiver, filter);
            trackingRegistered = true;
            PowerManager power = (PowerManager)
                    app.getSystemService(Context.POWER_SERVICE);
            if (power != null) {
                recordScreenEvent(app, power.isInteractive());
            }
        } catch (Exception ignored) {
        }
    }

    static synchronized void recordScreenEvent(Context context,
            boolean on) {
        try {
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            KeystoreCrypto.Encryptor crypto =
                    crypto();
            String plain = KeystoreCrypto.loadSecret(
                    prefs, EVENTS_KEY, crypto);
            JSONArray events = plain.isEmpty()
                    ? new JSONArray() : new JSONArray(plain);
            long now = System.currentTimeMillis();
            int length = events.length();
            if (length > 0) {
                JSONArray last = events.optJSONArray(length - 1);
                if (last != null
                        && last.optInt(1, -1) == (on ? 1 : 0)) {
                    return; // duplicate state, nothing to add
                }
            }
            JSONArray kept = new JSONArray();
            for (int i = 0; i < length; i++) {
                JSONArray event = events.optJSONArray(i);
                if (event != null
                        && event.optLong(0) >= now - KEEP_MS) {
                    kept.put(event);
                }
            }
            kept.put(new JSONArray().put(now).put(on ? 1 : 0));
            KeystoreCrypto.saveSecret(prefs, EVENTS_KEY,
                    kept.toString(), crypto);
        } catch (Exception ignored) {
        }
    }

    /** Phone-in-use intervals from the recorded events. */
    static List<long[]> screenOnIntervals(Context context,
            long now) {
        List<long[]> intervals = new ArrayList<>();
        try {
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            String plain = KeystoreCrypto.loadSecret(prefs,
                    EVENTS_KEY, crypto());
            if (plain.isEmpty()) return intervals;
            JSONArray events = new JSONArray(plain);
            long onAt = -1;
            for (int i = 0; i < events.length(); i++) {
                JSONArray event = events.optJSONArray(i);
                if (event == null) continue;
                long at = event.optLong(0);
                boolean on = event.optInt(1) == 1;
                if (on && onAt < 0) {
                    onAt = at;
                } else if (!on && onAt >= 0) {
                    intervals.add(new long[]{onAt, at});
                    onAt = -1;
                }
            }
            if (onAt >= 0) {
                intervals.add(new long[]{onAt,
                        Math.min(now, onAt + 12 * 3600_000L)});
            }
        } catch (Exception ignored) {
        }
        return intervals;
    }

    // ---- in-app interaction + XXX playback (material) ----

    private static final String TOUCH_KEY = "touchSpans";
    private static final String XXX_KEY = "xxxSpans";
    private static long touchSpanStart = -1;
    private static long touchLastAt = -1;
    private static int touchCount;
    private static long xxxSpanStart = -1;

    /**
     * One user interaction inside くらし (touch / scroll /
     * key). Consecutive interactions within 2 minutes form
     * one operation span; the span is persisted (encrypted)
     * when it closes, so a video left playing with no touch
     * leaves a gap フェリス can see. In-memory only until
     * the span closes -- no per-touch disk work.
     */
    static synchronized void noteInteraction(Context context) {
        long now = System.currentTimeMillis();
        if (touchSpanStart < 0
                || now - touchLastAt > 2 * 60_000L) {
            if (touchSpanStart >= 0) {
                saveTouchSpan(context, touchSpanStart,
                        touchLastAt, touchCount);
            }
            touchSpanStart = now;
            touchCount = 0;
        }
        touchLastAt = now;
        touchCount++;
    }

    /**
     * Strong operation = interaction density that only real
     * use produces (Kakuyomu page turns, scrolling, typing):
     * 5+ interactions in a span, or 3+ spread over 2+
     * minutes. A lone tap (pause, time check) stays weak.
     * Only the span and its strength are recorded -- never
     * what was read or typed.
     */
    static boolean isStrongSpan(long start, long end,
            int count) {
        return count >= 5
                || (count >= 3 && end - start >= 2 * 60_000L);
    }

    private static void saveTouchSpan(Context context,
            long start, long end, int count) {
        if (context == null || end <= start) return;
        try {
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            KeystoreCrypto.Encryptor crypto =
                    crypto();
            String plain = KeystoreCrypto.loadSecret(
                    prefs, TOUCH_KEY, crypto);
            JSONArray spans = plain.isEmpty()
                    ? new JSONArray() : new JSONArray(plain);
            JSONArray kept = new JSONArray();
            for (int i = 0; i < spans.length(); i++) {
                JSONArray span = spans.optJSONArray(i);
                if (span != null
                        && span.optLong(1) >= start - KEEP_MS) {
                    kept.put(span);
                }
            }
            kept.put(new JSONArray().put(start).put(end)
                    .put(count));
            KeystoreCrypto.saveSecret(prefs, TOUCH_KEY,
                    kept.toString(), crypto);
        } catch (Exception ignored) {
        }
    }

    /** XXX entered (authenticated) / left: playback span. */
    static synchronized void noteXxxActive(Context context,
            boolean active) {
        long now = System.currentTimeMillis();
        if (active) {
            if (xxxSpanStart < 0) xxxSpanStart = now;
        } else if (xxxSpanStart >= 0) {
            saveSpan(context, XXX_KEY, xxxSpanStart, now);
            xxxSpanStart = -1;
        }
    }

    private static void saveSpan(Context context, String key,
            long start, long end) {
        if (context == null || end <= start) return;
        try {
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            KeystoreCrypto.Encryptor crypto =
                    crypto();
            String plain = KeystoreCrypto.loadSecret(
                    prefs, key, crypto);
            JSONArray spans = plain.isEmpty()
                    ? new JSONArray() : new JSONArray(plain);
            JSONArray kept = new JSONArray();
            for (int i = 0; i < spans.length(); i++) {
                JSONArray span = spans.optJSONArray(i);
                if (span != null
                        && span.optLong(1) >= start - KEEP_MS) {
                    kept.put(span);
                }
            }
            kept.put(new JSONArray().put(start).put(end));
            KeystoreCrypto.saveSecret(prefs, key,
                    kept.toString(), crypto);
        } catch (Exception ignored) {
        }
    }

    private static List<long[]> storedSpans(Context context,
            String key, long now, long openStart) {
        List<long[]> spans = new ArrayList<>();
        try {
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            String plain = KeystoreCrypto.loadSecret(prefs,
                    key, crypto());
            if (!plain.isEmpty()) {
                JSONArray rows = new JSONArray(plain);
                for (int i = 0; i < rows.length(); i++) {
                    JSONArray row = rows.optJSONArray(i);
                    if (row != null && row.optLong(1)
                            > row.optLong(0)) {
                        spans.add(new long[]{row.optLong(0),
                                row.optLong(1)});
                    }
                }
            }
        } catch (Exception ignored) {
        }
        if (openStart >= 0 && now > openStart) {
            spans.add(new long[]{openStart, now});
        }
        return spans;
    }

    /** Touch spans with interaction counts [start, end, n]. */
    static synchronized List<long[]> touchSpansDetailed(
            Context context, long now) {
        // Close a stale open span first so it is not lost.
        if (touchSpanStart >= 0
                && now - touchLastAt > 2 * 60_000L) {
            saveTouchSpan(context, touchSpanStart,
                    touchLastAt, touchCount);
            touchSpanStart = -1;
            touchCount = 0;
        }
        List<long[]> spans = new ArrayList<>();
        try {
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            String plain = KeystoreCrypto.loadSecret(prefs,
                    TOUCH_KEY, crypto());
            if (!plain.isEmpty()) {
                JSONArray rows = new JSONArray(plain);
                for (int i = 0; i < rows.length(); i++) {
                    JSONArray row = rows.optJSONArray(i);
                    if (row != null && row.optLong(1)
                            > row.optLong(0)) {
                        spans.add(new long[]{row.optLong(0),
                                row.optLong(1),
                                // Legacy spans have no count;
                                // duration alone decides then.
                                row.optInt(2, 1)});
                    }
                }
            }
        } catch (Exception ignored) {
        }
        if (touchSpanStart >= 0 && now > touchSpanStart) {
            spans.add(new long[]{touchSpanStart, now,
                    touchCount});
        }
        return spans;
    }

    static synchronized List<long[]> touchSpans(
            Context context, long now) {
        List<long[]> spans = new ArrayList<>();
        for (long[] span : touchSpansDetailed(context, now)) {
            spans.add(new long[]{span[0], span[1]});
        }
        return spans;
    }

    /** Strong-operation spans only (see isStrongSpan). */
    static synchronized List<long[]> strongSpans(
            Context context, long now) {
        List<long[]> spans = new ArrayList<>();
        for (long[] span : touchSpansDetailed(context, now)) {
            if (isStrongSpan(span[0], span[1], (int) span[2])) {
                spans.add(new long[]{span[0], span[1]});
            }
        }
        return spans;
    }

    static synchronized List<long[]> xxxSpans(
            Context context, long now) {
        return storedSpans(context, XXX_KEY, now, xxxSpanStart);
    }

    // ---- foreground app intervals (UsageStats) ----

    /** Usage access granted? (settings special access) */
    static boolean hasUsageAccess(Context context) {
        try {
            AppOpsManager ops = (AppOpsManager) context
                    .getSystemService(Context.APP_OPS_SERVICE);
            if (ops == null) return false;
            int mode = ops.unsafeCheckOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(), context.getPackageName());
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (Exception ignored) {
            return false;
        }
    }

    // Foreground categories sent to the cloud. Package
    // names never leave the device (privacy): the category
    // is all フェリス needs to weigh operation strength.
    private static final String[] VIDEO_PREFIXES = {
        "com.google.android.youtube",
        "com.google.android.apps.youtube",
        "jp.co.ntv.tver", "jp.tver", "com.tver",
        "com.netflix.mediaclient",
        "com.amazon.avod.thirdpartyclient",
        "com.disney.disneyplus", "jp.hulu", "com.hulu",
        "com.abema", "tv.abema", "jp.co.dmm", "com.dmm",
        "jp.unext", "com.unext", "com.bilibili",
        "tv.danmaku.bili", "com.mxtech.videoplayer",
        "org.videolan.vlc",
    };
    private static final String[] READING_PREFIXES = {
        "com.kadokawa", "jp.co.kadokawa", "com.amazon.kindle",
        "jp.co.bookwalker", "com.bookwalker", "jp.co.cmoa",
        "com.cmoa", "jp.co.ebookjapan", "com.ebookjapan",
        "jp.co.mangabox", "com.shueisha", "jp.co.shogakukan",
        "com.piccoma", "jp.co.piccoma",
    };
    private static final String[] SNS_PREFIXES = {
        "com.twitter", "com.instagram", "com.facebook",
        "jp.naver.line", "com.discord", "com.reddit",
        "com.zhiliaoapp.musically", "com.ss.android.ugc",
    };
    private static final String[] BROWSER_PREFIXES = {
        "com.android.chrome", "org.mozilla", "com.brave",
        "com.opera", "com.microsoft.emmx",
        "com.sec.android.app.sbrowser",
    };
    private static final Map<String, String> CATEGORY_CACHE =
            new HashMap<>();

    private static boolean hasPrefix(String pkg,
            String[] prefixes) {
        for (String prefix : prefixes) {
            if (pkg.equals(prefix)
                    || pkg.startsWith(prefix + ".")) {
                return true;
            }
        }
        return false;
    }

    /**
     * Category of a foreground package: video / reading /
     * sns / game / browser / kurashi / other. Known
     * packages first, then the system's own app category,
     * then name hints. Cached per process.
     */
    static String appCategory(Context context, String pkg) {
        if (pkg == null) return "other";
        if (pkg.equals(context.getPackageName())) {
            return "kurashi";
        }
        synchronized (CATEGORY_CACHE) {
            String cached = CATEGORY_CACHE.get(pkg);
            if (cached != null) return cached;
        }
        String category;
        if (hasPrefix(pkg, VIDEO_PREFIXES)) {
            category = "video";
        } else if (hasPrefix(pkg, READING_PREFIXES)
                || pkg.contains("manga")
                || pkg.contains("kakuyomu")
                || pkg.contains("kindle")
                || pkg.contains("novel")
                || pkg.contains("comic")) {
            category = "reading";
        } else if (hasPrefix(pkg, SNS_PREFIXES)) {
            category = "sns";
        } else if (hasPrefix(pkg, BROWSER_PREFIXES)) {
            category = "browser";
        } else {
            category = "other";
            try {
                int system = context.getPackageManager()
                        .getApplicationInfo(pkg, 0).category;
                if (system == android.content.pm.ApplicationInfo
                        .CATEGORY_VIDEO) {
                    category = "video";
                } else if (system == android.content.pm
                        .ApplicationInfo.CATEGORY_SOCIAL) {
                    category = "sns";
                } else if (system == android.content.pm
                        .ApplicationInfo.CATEGORY_GAME) {
                    category = "game";
                } else if (system == android.content.pm
                        .ApplicationInfo.CATEGORY_NEWS) {
                    category = "reading";
                }
            } catch (Exception ignored) {
            }
        }
        synchronized (CATEGORY_CACHE) {
            CATEGORY_CACHE.put(pkg, category);
        }
        return category;
    }

    static List<Object[]> foregroundAppIntervals(
            Context context, long now) {
        return foregroundAppIntervals(context, now, 0);
    }

    /**
     * Foreground intervals per category, read once from the
     * system's usage-event log when material is uploaded
     * (never polled, so no standing power cost). Rows are
     * [startMs, endMs, category]; empty without usage
     * access. {@code sinceMs} bounds the query for
     * incremental uploads (the cloud merges, so overlap is
     * harmless); 0 reads the full 35 days. Launcher /
     * system UI spans are dropped: they say nothing about
     * use.
     */
    static List<Object[]> foregroundAppIntervals(
            Context context, long now, long sinceMs) {
        List<Object[]> rows = new ArrayList<>();
        if (!hasUsageAccess(context)) return rows;
        try {
            UsageStatsManager manager = (UsageStatsManager)
                    context.getSystemService(
                            Context.USAGE_STATS_SERVICE);
            if (manager == null) return rows;
            UsageEvents events = manager.queryEvents(
                    Math.max(now - KEEP_MS, sinceMs), now);
            Map<String, Long> resumedAt = new HashMap<>();
            UsageEvents.Event event = new UsageEvents.Event();
            while (events.hasNextEvent()) {
                events.getNextEvent(event);
                String pkg = event.getPackageName();
                if (pkg == null) continue;
                int type = event.getEventType();
                if (type == UsageEvents.Event
                        .ACTIVITY_RESUMED) {
                    resumedAt.put(pkg, event.getTimeStamp());
                } else if (type == UsageEvents.Event
                        .ACTIVITY_PAUSED
                        || type == UsageEvents.Event
                                .ACTIVITY_STOPPED) {
                    Long start = resumedAt.remove(pkg);
                    if (start != null
                            && event.getTimeStamp() > start) {
                        rows.add(new Object[]{start,
                                event.getTimeStamp(), pkg});
                    }
                }
            }
            for (Map.Entry<String, Long> open
                    : resumedAt.entrySet()) {
                if (now > open.getValue()) {
                    rows.add(new Object[]{open.getValue(), now,
                            open.getKey()});
                }
            }
            rows.removeIf(row -> {
                String pkg = (String) row[2];
                return pkg.contains("launcher")
                        || pkg.equals("com.android.systemui");
            });
            for (Object[] row : rows) {
                row[2] = appCategory(context, (String) row[2]);
            }
        } catch (Exception ignored) {
        }
        return rows;
    }

    // ---- user corrections (ground-truth labels) ----

    private static final String CORRECTIONS_KEY = "corrections";

    /** Plausible correction: ordered spans, sane duration. */
    static boolean validCorrection(JSONObject correction) {
        if (correction == null) return false;
        String date = correction.optString("date");
        if (!date.matches("\\d{4}-\\d{2}-\\d{2}")) return false;
        long inBedStart = correction.optLong("inBedStart");
        long inBedEnd = correction.optLong("inBedEnd");
        long sleepStart = correction.optLong("sleepStart");
        long sleepEnd = correction.optLong("sleepEnd");
        return inBedStart > 0 && inBedEnd > inBedStart
                && sleepStart >= inBedStart
                && sleepEnd <= inBedEnd && sleepEnd > sleepStart
                && inBedEnd - inBedStart <= 18 * 3600_000L
                && correction.optLong("updatedAt") > 0;
    }

    /** All stored corrections (encrypted at rest). */
    static synchronized JSONArray corrections(Context context) {
        try {
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            String plain = KeystoreCrypto.loadSecret(prefs,
                    CORRECTIONS_KEY,
                    crypto());
            return plain.isEmpty()
                    ? new JSONArray() : new JSONArray(plain);
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }

    /**
     * Save one correction, replacing the same date only
     * when newer. The correction starts unuploaded
     * (uploadedAt 0) so the next material upload carries
     * it; offline saves simply stay pending.
     */
    static synchronized boolean saveCorrection(
            Context context, JSONObject correction) {
        if (!validCorrection(correction)) return false;
        try {
            JSONArray kept = new JSONArray();
            JSONArray existing = corrections(context);
            for (int i = 0; i < existing.length(); i++) {
                JSONObject row = existing.optJSONObject(i);
                if (row == null) continue;
                if (row.optString("date").equals(
                        correction.optString("date"))) {
                    if (row.optLong("updatedAt")
                            > correction.optLong("updatedAt")) {
                        return false; // stale fix, keep newer
                    }
                    continue;
                }
                kept.put(row);
            }
            kept.put(correction);
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            return KeystoreCrypto.saveSecret(prefs,
                    CORRECTIONS_KEY, kept.toString(),
                    crypto());
        } catch (Exception ignored) {
            return false;
        }
    }

    /** Corrections not yet confirmed uploaded. */
    static synchronized JSONArray pendingCorrections(
            Context context) {
        JSONArray pending = new JSONArray();
        JSONArray all = corrections(context);
        for (int i = 0; i < all.length(); i++) {
            JSONObject row = all.optJSONObject(i);
            if (row != null && row.optLong("uploadedAt")
                    < row.optLong("updatedAt")) {
                pending.put(row);
            }
        }
        return pending;
    }

    /**
     * Mark sent corrections uploaded. A correction edited
     * again while the upload was in flight has a newer
     * updatedAt than the sent copy and stays pending.
     */
    static synchronized void markCorrectionsUploaded(
            Context context, JSONArray sent) {
        if (sent == null || sent.length() == 0) return;
        try {
            Map<String, Long> sentAt = new HashMap<>();
            for (int i = 0; i < sent.length(); i++) {
                JSONObject row = sent.optJSONObject(i);
                if (row != null) {
                    sentAt.put(row.optString("date"),
                            row.optLong("updatedAt"));
                }
            }
            JSONArray all = corrections(context);
            long now = System.currentTimeMillis();
            boolean changed = false;
            for (int i = 0; i < all.length(); i++) {
                JSONObject row = all.optJSONObject(i);
                if (row == null) continue;
                Long at = sentAt.get(row.optString("date"));
                if (at != null
                        && row.optLong("updatedAt") == at
                        && row.optLong("uploadedAt") < at) {
                    row.put("uploadedAt", now);
                    changed = true;
                }
            }
            if (!changed) return;
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            KeystoreCrypto.saveSecret(prefs, CORRECTIONS_KEY,
                    all.toString(),
                    crypto());
        } catch (Exception ignored) {
        }
    }
}
