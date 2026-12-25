package com.tarematsu.news;

import android.content.Context;
import android.content.SharedPreferences;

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
