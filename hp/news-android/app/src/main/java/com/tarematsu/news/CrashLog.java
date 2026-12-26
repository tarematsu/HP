package com.tarematsu.news;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import java.util.List;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Last-crash record (2026-12-25 user report: the app
 * died with no visible reason, and R8 obfuscation means
 * no readable stack trace reaches the user). Installs an
 * uncaught-exception handler that synchronously persists
 * a short summary (time, thread, exception chain, top
 * frames) to private prefs, then delegates to the
 * previous handler so the process still dies exactly as
 * before. Settings shows the record, so the next crash
 * is diagnosable from the device instead of guesswork.
 * No message bodies are recorded: exception messages can
 * carry user text, so only class names and frames are
 * kept.
 */
final class CrashLog {
    private static final String PREFS = "crash-log";
    private static final String KEY_LAST = "lastCrash";
    private static final String KEY_COUNT = "crashCount";
    private static final String KEY_EXIT = "lastExit";
    private static final String KEY_EXIT_TS = "lastExitTs";
    private static volatile boolean installed;

    private CrashLog() {}

    static synchronized void install(Context context) {
        if (installed) return;
        installed = true;
        Context app = context.getApplicationContext();
        Thread.UncaughtExceptionHandler previous =
                Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(
                (thread, error) -> {
                    try {
                        record(app, thread, error);
                    } catch (Throwable ignored) {
                        // Never mask the original crash.
                    }
                    if (previous != null) {
                        previous.uncaughtException(
                                thread, error);
                    } else {
                        System.exit(2);
                    }
                });
        captureExitInfo(app);
    }

    /** Exits that bypass the Java handler (native crash,
     *  ANR, low-memory kill, signal, FGS timeout) leave no
     *  record above; Android keeps the reason in
     *  ApplicationExitInfo, readable on the next launch
     *  (2026-12-26 report: dies sometimes, log empty). */
    private static void captureExitInfo(Context context) {
        if (Build.VERSION.SDK_INT < 30) return;
        try {
            ActivityManager am = (ActivityManager) context
                    .getSystemService(
                            Context.ACTIVITY_SERVICE);
            if (am == null) return;
            List<ApplicationExitInfo> exits = am
                    .getHistoricalProcessExitReasons(
                            null, 0, 5);
            SharedPreferences prefs = context
                    .getSharedPreferences(PREFS,
                            Context.MODE_PRIVATE);
            long seen = prefs.getLong(KEY_EXIT_TS, 0);
            long newest = seen;
            String pkg = context.getPackageName();
            for (ApplicationExitInfo exit : exits) {
                long ts = exit.getTimestamp();
                if (ts <= seen) continue;
                newest = Math.max(newest, ts);
                // Only the main process counts: isolated
                // secondary processes (on-device speech
                // recognizer, WebView) are reaped with
                // reason=other "isolated not needed" and
                // looked like an abnormal exit in settings
                // (2026-12-26 23:43 report; the felt
                // restart was the self-update install).
                if (!isReportableExit(exit.getReason(),
                        exit.getProcessName(), pkg,
                        exit.getDescription())) {
                    continue;
                }
                // commit(): apply() is async and a second
                // quick death loses the only evidence.
                prefs.edit()
                        .putLong(KEY_EXIT_TS, newest)
                        .putString(KEY_EXIT, formatExit(ts,
                                exit.getReason(),
                                exit.getStatus(),
                                exit.getImportance(),
                                exit.getDescription())
                                + " pss=" + exit.getPss()
                                + " rss=" + exit.getRss())
                        .commit();
                return;
            }
            if (newest > seen) {
                prefs.edit().putLong(KEY_EXIT_TS, newest)
                        .apply();
            }
        } catch (Throwable ignored) {
            // Diagnostics must never break startup.
        }
    }

    /** Pure gate (unit-tested): reportable only for the
     *  main process and reasons the user/system did not
     *  ask for (self, user-requested/stopped, package
     *  updated/state change, isolated-process reaps). */
    static boolean isReportableExit(int reason,
            String processName, String packageName,
            String description) {
        if (processName == null || packageName == null
                || !processName.equals(packageName)) {
            return false;
        }
        if (reason == 1 || reason == 10 || reason == 11
                || reason == 15 || reason == 16) {
            return false;
        }
        return description == null || !description
                .toLowerCase(Locale.ROOT)
                .contains("isolated");
    }

    static String lastExit(Context context) {
        return context.getSharedPreferences(PREFS,
                Context.MODE_PRIVATE)
                .getString(KEY_EXIT, "");
    }

    static int crashCount(Context context) {
        return context.getSharedPreferences(PREFS,
                Context.MODE_PRIVATE)
                .getInt(KEY_COUNT, 0);
    }

    /** Pure formatter (unit-tested). Description is the
     *  system's own short text, capped and flattened. */
    static String formatExit(long tsMs, int reason,
            int status, int importance, String description) {
        SimpleDateFormat stamp = new SimpleDateFormat(
                "M/d H:mm", Locale.JAPAN);
        stamp.setTimeZone(
                TimeZone.getTimeZone("Asia/Tokyo"));
        StringBuilder out = new StringBuilder();
        out.append(stamp.format(new Date(tsMs)))
                .append(' ').append(reasonName(reason))
                .append(" status=").append(status)
                .append(" importance=").append(importance);
        if (description != null
                && !description.trim().isEmpty()) {
            String flat = description.trim()
                    .replaceAll("\\s+", " ");
            if (flat.length() > 120) {
                flat = flat.substring(0, 120);
            }
            out.append(" (").append(flat).append(')');
        }
        return out.toString();
    }

    static String reasonName(int reason) {
        switch (reason) {
            case 0: return "unknown";
            case 1: return "exit-self";
            case 2: return "signaled";
            case 3: return "low-memory";
            case 4: return "crash";
            case 5: return "crash-native";
            case 6: return "anr";
            case 7: return "init-failure";
            case 8: return "permission-change";
            case 9: return "excessive-resource";
            case 10: return "user-requested";
            case 11: return "user-stopped";
            case 12: return "dependency-died";
            case 13: return "other";
            case 14: return "freezer";
            case 15: return "package-state-change";
            case 16: return "package-updated";
            default: return "reason-" + reason;
        }
    }

    private static void record(Context context,
            Thread thread, Throwable error) {
        SharedPreferences prefs = context
                .getSharedPreferences(PREFS,
                        Context.MODE_PRIVATE);
        int count = prefs.getInt(KEY_COUNT, 0) + 1;
        // commit(), not apply(): the process is about to
        // die, so the record must reach disk now.
        prefs.edit()
                .putInt(KEY_COUNT, count)
                .putString(KEY_LAST, format(
                        System.currentTimeMillis(),
                        thread == null ? "?"
                                : thread.getName(),
                        error))
                .commit();
    }

    /** Non-fatal startup failure worth surfacing the same
     *  way (e.g. a legacy-storage migration throwing on
     *  every launch would otherwise crash-loop silently
     *  or vanish into a catch). */
    static void recordNonFatal(Context context,
            String label, Throwable error) {
        try {
            context.getSharedPreferences(PREFS,
                    Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_LAST, format(
                            System.currentTimeMillis(),
                            label, error))
                    .apply();
        } catch (Throwable ignored) {
        }
    }

    static String lastCrash(Context context) {
        return context.getSharedPreferences(PREFS,
                Context.MODE_PRIVATE)
                .getString(KEY_LAST, "");
    }

    /** Pure formatter (unit-tested): time + thread +
     *  exception chain classes + top frames, capped. */
    static String format(long nowMs, String threadName,
            Throwable error) {
        SimpleDateFormat stamp = new SimpleDateFormat(
                "M/d H:mm", Locale.JAPAN);
        stamp.setTimeZone(
                TimeZone.getTimeZone("Asia/Tokyo"));
        StringBuilder out = new StringBuilder();
        out.append(stamp.format(new Date(nowMs)))
                .append(" [").append(threadName).append("] ");
        Throwable current = error;
        int depth = 0;
        while (current != null && depth < 3) {
            if (depth > 0) out.append(" <- ");
            out.append(current.getClass().getName());
            StackTraceElement[] frames =
                    current.getStackTrace();
            int shown = Math.min(frames.length, 4);
            for (int i = 0; i < shown; i++) {
                out.append("\n  at ")
                        .append(frames[i].getClassName())
                        .append('.')
                        .append(frames[i].getMethodName())
                        .append(':')
                        .append(frames[i].getLineNumber());
            }
            current = current.getCause();
            depth++;
        }
        String text = out.toString();
        return text.length() > 2000
                ? text.substring(0, 2000) : text;
    }
}
