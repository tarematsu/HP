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
        JSONArray days = new JSONArray();
        long today = jstMidnight(now);
        for (int offset = count - 1; offset >= 0; offset--) {
            long dateStart = today - offset * DAY_MS;
            JSONObject judgedDay = byDate.get(jstDate(dateStart));
            JSONObject day = new JSONObject();
            day.put("dateStart", dateStart);
            boolean found = judgedDay != null
                    && judgedDay.optBoolean("found");
            day.put("found", found);
            if (found) {
                day.put("inBedStart",
                        judgedDay.optLong("inBedStart"));
                day.put("inBedEnd", judgedDay.optLong("inBedEnd"));
                day.put("sleepStart",
                        judgedDay.optLong("sleepStart"));
                day.put("sleepEnd", judgedDay.optLong("sleepEnd"));
                day.put("ventMinutes",
                        judgedDay.optInt("ventMinutes"));
                day.put("provisional",
                        judgedDay.optBoolean("provisional"));
                day.put("confidence",
                        judgedDay.optString("confidence", "低"));
                day.put("note", judgedDay.optString("note"));
            }
            days.put(day);
        }
        return days;
    }

    // ---- screen on/off recording (material, encrypted) ----

    private static final String PREFS = "sleep";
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
                    KeystoreCrypto.forAlias(ALIAS);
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
                    EVENTS_KEY, KeystoreCrypto.forAlias(ALIAS));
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
                saveSpan(context, TOUCH_KEY,
                        touchSpanStart, touchLastAt);
            }
            touchSpanStart = now;
        }
        touchLastAt = now;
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
                    KeystoreCrypto.forAlias(ALIAS);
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
                    key, KeystoreCrypto.forAlias(ALIAS));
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

    static synchronized List<long[]> touchSpans(
            Context context, long now) {
        // Close a stale open span first so it is not lost.
        if (touchSpanStart >= 0
                && now - touchLastAt > 2 * 60_000L) {
            saveSpan(context, TOUCH_KEY,
                    touchSpanStart, touchLastAt);
            touchSpanStart = -1;
        }
        return storedSpans(context, TOUCH_KEY, now,
                touchSpanStart >= 0 ? touchSpanStart : -1);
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

    /**
     * Foreground intervals per app over the last 35 days,
     * read once from the system's usage-event log at sleep
     * refresh time (never polled, so no standing power
     * cost). Returns rows of [startMs, endMs, packageName];
     * empty without usage access. Launcher / system UI
     * spans are dropped: they say nothing about use.
     */
    static List<Object[]> foregroundAppIntervals(
            Context context, long now) {
        List<Object[]> rows = new ArrayList<>();
        if (!hasUsageAccess(context)) return rows;
        try {
            UsageStatsManager manager = (UsageStatsManager)
                    context.getSystemService(
                            Context.USAGE_STATS_SERVICE);
            if (manager == null) return rows;
            UsageEvents events = manager.queryEvents(
                    now - KEEP_MS, now);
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
        } catch (Exception ignored) {
        }
        return rows;
    }
}
