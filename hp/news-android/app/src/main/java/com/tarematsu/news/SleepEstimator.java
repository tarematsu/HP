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
import java.util.List;
import java.util.TimeZone;

/**
 * On-device sleep estimation for the 睡眠 tab. Composite
 * materials, because no single signal separates sleep from
 * lying in bed on the phone (user report 2026-12-20: the
 * CO2-only estimate found 布団時間 12:30-20:15 while actual
 * sleep was ~14:00-19:xx):
 *
 *  - CO2 rise rate: activity ~+237ppm/h, sleep ~+69ppm/h,
 *    absence a steep fall. The quiet-rise band is the main
 *    in-bed signal.
 *  - Ventilation: a steep CO2 fall with temperature /
 *    humidity dropping too is 換気, not waking or leaving;
 *    such buckets stay inside the in-bed run (capped) and
 *    are reported, instead of splitting the day.
 *  - Temperature / humidity slopes: a fast joint rise is
 *    activity (cooking, shower), not sleep, even when the
 *    CO2 slope looks quiet.
 *  - Phone screen on/off + unlock (USER_PRESENT): trims
 *    布団スマホ time off both ends of the in-bed run to get
 *    睡眠時間. Brief wakes (notifications) under 3 minutes
 *    are ignored. Events are recorded by a receiver kept
 *    alive by the mail resident service / the activity and
 *    stored Keystore-encrypted on device only; no usage-
 *    stats permission is needed for screen state.
 *  - Time-of-day prior: the user is on night shift and
 *    sleeps roughly 12:00-20:00, so runs overlapping that
 *    band score higher.
 *
 * Environment history comes from homepanel-cloud (paired
 * device read, archive kept indefinitely); estimation runs
 * entirely on device, so Muse being down changes nothing.
 */
final class SleepEstimator {
    private SleepEstimator() {}

    static final TimeZone JST = TimeZone.getTimeZone("Asia/Tokyo");
    private static final long SLOT_MS = 15L * 60_000;
    private static final long DAY_MS = 24L * 3600_000;
    // Search window for the daytime sleep of a night-shift
    // schedule; generous around the usual 12:00-20:00.
    private static final int WINDOW_START_HOUR = 9;
    private static final int WINDOW_END_MINUTES = 23 * 60 + 30;

    static final class Point {
        final long t;
        final double co2;        // NaN when missing
        final double temperature;
        final double humidity;

        Point(long t, double co2, double temperature,
                double humidity) {
            this.t = t;
            this.co2 = co2;
            this.temperature = temperature;
            this.humidity = humidity;
        }
    }

    static final class DayEstimate {
        long dateStartMs;      // JST midnight of the sleep day
        boolean found;
        long inBedStart;
        long inBedEnd;
        long sleepStart;
        long sleepEnd;
        int ventMinutes;
        int coveragePercent;
        boolean screenTrimmed;
        boolean provisional;   // still in bed at fetch time
        String confidence = "低";

        long sleepMinutes() {
            return found ? (sleepEnd - sleepStart) / 60_000 : 0;
        }

        long inBedMinutes() {
            return found ? (inBedEnd - inBedStart) / 60_000 : 0;
        }
    }

    private static final int UNKNOWN = 0;
    private static final int QUIET = 1;
    private static final int VENT = 2;
    private static final int ACTIVE = 3;
    private static final int ABSENT = 4;

    /**
     * Estimate one JST day. {@code points} may span several
     * days; {@code screenOn} holds [start,end] phone-in-use
     * intervals (may be empty when tracking just started).
     */
    static DayEstimate estimateDay(List<Point> points,
            List<long[]> screenOn, long dateStartMs, long now) {
        DayEstimate out = new DayEstimate();
        out.dateStartMs = dateStartMs;
        long windowStart = dateStartMs
                + WINDOW_START_HOUR * 3600_000L;
        long windowEnd = dateStartMs
                + WINDOW_END_MINUTES * 60_000L;
        int slots = (int) ((windowEnd - windowStart) / SLOT_MS);
        int[] state = new int[slots];
        int known = 0;
        for (int i = 0; i < slots; i++) {
            long slotAt = windowStart + i * SLOT_MS;
            state[i] = classify(points, slotAt);
            if (state[i] != UNKNOWN) known++;
        }
        if (known < slots / 4) return out;

        // Best run of QUIET/VENT slots. Short gaps (<=2
        // slots of anything else) are bridged; ventilation
        // stretches longer than 1.5h end the run, because
        // that reads as absence, not ventilated sleep.
        int bestStart = -1;
        int bestEnd = -1;
        double bestScore = 0;
        int i = 0;
        while (i < slots) {
            if (state[i] != QUIET) {
                i++;
                continue;
            }
            int start = i;
            int lastQuiet = i;
            int quiet = 0;
            int vent = 0;
            int ventRun = 0;
            int gap = 0;
            int j = i;
            while (j < slots) {
                if (state[j] == QUIET) {
                    quiet++;
                    lastQuiet = j;
                    ventRun = 0;
                    gap = 0;
                } else if (state[j] == VENT) {
                    vent++;
                    ventRun++;
                    gap = 0;
                    if (ventRun > 6) break;
                } else {
                    gap++;
                    if (gap > 2) break;
                }
                j++;
            }
            int span = lastQuiet - start + 1;
            if (quiet >= 8 && span >= 10) {
                long runStart = windowStart + start * SLOT_MS;
                long runEnd = windowStart
                        + (lastQuiet + 1) * SLOT_MS;
                double score = quiet * 15.0 - vent * 7.5;
                // Night-shift prior: overlap with 11:30-20:30.
                long priorStart = dateStartMs
                        + (11 * 60 + 30) * 60_000L;
                long priorEnd = dateStartMs
                        + (20 * 60 + 30) * 60_000L;
                long overlap = Math.max(0,
                        Math.min(runEnd, priorEnd)
                                - Math.max(runStart, priorStart));
                score += overlap / 60_000.0 * 0.25;
                if (score > bestScore) {
                    bestScore = score;
                    bestStart = start;
                    bestEnd = lastQuiet;
                }
            }
            i = Math.max(i + 1, lastQuiet + 1);
        }
        if (bestStart < 0) return out;

        out.found = true;
        out.inBedStart = windowStart + bestStart * SLOT_MS;
        out.inBedEnd = windowStart + (bestEnd + 1) * SLOT_MS;
        int vent = 0;
        int knownInRun = 0;
        for (int k = bestStart; k <= bestEnd; k++) {
            if (state[k] == VENT) vent++;
            if (state[k] != UNKNOWN) knownInRun++;
        }
        out.ventMinutes = vent * 15;
        out.coveragePercent = (int) Math.round(
                100.0 * knownInRun / (bestEnd - bestStart + 1));
        out.provisional = now < out.inBedEnd + 30 * 60_000L
                && now >= out.inBedStart
                && dateStartMs + DAY_MS > now;

        // Trim 布団スマホ time with screen-on intervals.
        long sleepStart = out.inBedStart;
        long sleepEnd = out.inBedEnd;
        boolean trimmed = false;
        for (long[] interval : screenOn) {
            long start = interval[0];
            long end = interval[1];
            if (end - start < 3 * 60_000L) continue;
            // Phone use overlapping the run-up / first part
            // of the in-bed run pushes sleep start later.
            if (end > out.inBedStart - 30 * 60_000L
                    && start < out.inBedStart + 150 * 60_000L
                    && end > sleepStart
                    && end < out.inBedEnd - 120 * 60_000L) {
                sleepStart = end;
                trimmed = true;
            }
            // Phone use resuming near the end pulls sleep
            // end earlier (woke up, still in bed).
            if (start > out.inBedEnd - 150 * 60_000L
                    && start < out.inBedEnd + 30 * 60_000L
                    && start < sleepEnd
                    && start > out.inBedStart + 120 * 60_000L) {
                sleepEnd = start;
                trimmed = true;
            }
        }
        if (!trimmed) {
            // No screen evidence: assume some phone-in-bed
            // time at both ends rather than reporting the
            // whole in-bed span as sleep.
            sleepStart = out.inBedStart + 45 * 60_000L;
            sleepEnd = out.inBedEnd - 45 * 60_000L;
        }
        if (sleepEnd - sleepStart < 60 * 60_000L) {
            sleepStart = out.inBedStart;
            sleepEnd = out.inBedEnd;
            trimmed = false;
        }
        out.sleepStart = sleepStart;
        out.sleepEnd = sleepEnd;
        out.screenTrimmed = trimmed;
        boolean screenEvidence = trimmed;
        out.confidence = screenEvidence
                && out.coveragePercent >= 80 ? "高"
                : out.coveragePercent >= 60 ? "中" : "低";
        return out;
    }

    /** Classify one 15-minute slot from composite slopes. */
    private static int classify(List<Point> points, long slotAt) {
        Point center = nearest(points, slotAt + SLOT_MS / 2);
        if (center == null || Double.isNaN(center.co2)) {
            return UNKNOWN;
        }
        double co2Slope = slopePerHour(points, slotAt, true);
        if (Double.isNaN(co2Slope)) {
            // Isolated point: level alone cannot tell sleep
            // from absence; treat mid levels as quiet only
            // inside the usual sleep band.
            int hour = jstHour(slotAt);
            return center.co2 >= 700 && hour >= 11 && hour < 21
                    ? QUIET : UNKNOWN;
        }
        double tempSlope = slopePerHour(points, slotAt, false);
        double humiditySlope = humiditySlopePerHour(
                points, slotAt);
        boolean ventLike = co2Slope < -180
                && (co2Slope < -300
                        || tempSlope < -0.3
                        || humiditySlope < -3);
        if (ventLike) return VENT;
        if (center.co2 < 620 && co2Slope <= 20) return ABSENT;
        if (co2Slope > 135) return ACTIVE;
        if (co2Slope < -180) return ABSENT;
        // Fast joint temperature+humidity rise is activity
        // (cooking / shower / heating up the room awake).
        if (tempSlope > 1.2 && humiditySlope > 6) return ACTIVE;
        if (center.co2 < 620) return ABSENT;
        return QUIET;
    }

    private static Point nearest(List<Point> points, long at) {
        Point best = null;
        long bestDiff = Long.MAX_VALUE;
        for (Point point : points) {
            long diff = Math.abs(point.t - at);
            if (diff < bestDiff) {
                bestDiff = diff;
                best = point;
            }
        }
        return bestDiff <= SLOT_MS ? best : null;
    }

    /** Slope over the hour centered on the slot. */
    private static double slopePerHour(List<Point> points,
            long slotAt, boolean co2) {
        return slope(points, slotAt, co2 ? 0 : 1);
    }

    private static double humiditySlopePerHour(
            List<Point> points, long slotAt) {
        return slope(points, slotAt, 2);
    }

    private static double slope(List<Point> points, long slotAt,
            int field) {
        long from = slotAt - 30 * 60_000L;
        long to = slotAt + SLOT_MS + 30 * 60_000L;
        Point first = null;
        Point last = null;
        for (Point point : points) {
            if (point.t < from || point.t > to) continue;
            double value = field == 0 ? point.co2
                    : field == 1 ? point.temperature
                            : point.humidity;
            if (Double.isNaN(value)) continue;
            if (first == null) first = point;
            last = point;
        }
        if (first == null || last == null || first == last
                || last.t - first.t < 30 * 60_000L) {
            return Double.NaN;
        }
        double firstValue = field == 0 ? first.co2
                : field == 1 ? first.temperature : first.humidity;
        double lastValue = field == 0 ? last.co2
                : field == 1 ? last.temperature : last.humidity;
        return (lastValue - firstValue)
                / ((last.t - first.t) / 3600_000.0);
    }

    static int jstHour(long at) {
        Calendar calendar = Calendar.getInstance(JST);
        calendar.setTimeInMillis(at);
        return calendar.get(Calendar.HOUR_OF_DAY);
    }

    static long jstMidnight(long at) {
        Calendar calendar = Calendar.getInstance(JST);
        calendar.setTimeInMillis(at);
        calendar.set(Calendar.HOUR_OF_DAY, 0);
        calendar.set(Calendar.MINUTE, 0);
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);
        return calendar.getTimeInMillis();
    }

    /** Parse the cloud history payload into points. */
    static List<Point> parseHistory(JSONObject payload) {
        List<Point> points = new ArrayList<>();
        JSONArray history = payload == null ? null
                : payload.optJSONArray("history");
        if (history == null) return points;
        for (int i = 0; i < history.length(); i++) {
            JSONObject row = history.optJSONObject(i);
            if (row == null) continue;
            long t = row.optLong("t", 0);
            if (t <= 0) continue;
            points.add(new Point(t,
                    row.isNull("co2") ? Double.NaN
                            : row.optDouble("co2", Double.NaN),
                    row.isNull("temperature") ? Double.NaN
                            : row.optDouble("temperature",
                                    Double.NaN),
                    row.isNull("humidity") ? Double.NaN
                            : row.optDouble("humidity",
                                    Double.NaN)));
        }
        points.sort((a, b) -> Long.compare(a.t, b.t));
        return points;
    }

    // ---- screen on/off recording (device only, encrypted) ----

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
