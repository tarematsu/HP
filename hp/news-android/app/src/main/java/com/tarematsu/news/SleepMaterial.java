package com.tarematsu.news;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.os.PowerManager;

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
 * The phone's only job here is recording screen on/off +
 * unlock (USER_PRESENT) as material: no usage-stats
 * permission is needed, events stay Keystore-encrypted on
 * device and are uploaded as intervals when the sleep tab
 * refreshes.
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
}
