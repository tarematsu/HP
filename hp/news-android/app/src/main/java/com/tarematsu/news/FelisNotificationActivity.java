package com.tarematsu.news;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/**
 * Non-exported trampoline for Felis notification taps
 * (2026-12-25 bug check): MainActivity is exported for
 * the launcher, so it must not trust an "openMuse" extra
 * on its own intent -- any app could steer the UI out
 * of the locked XXX tab. Same pattern as
 * MailNotificationActivity: record the tap in private
 * prefs, forward with no extras, and MainActivity only
 * honours a fresh record written here.
 */
public final class FelisNotificationActivity
        extends Activity {
    static final String PREFS = "felis-notification";
    static final String KEY_AT = "pendingAt";
    static final long MAX_AGE_MS = 5L * 60 * 1000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CrashLog.install(this);
        getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putLong(KEY_AT, System.currentTimeMillis())
                .commit();
        // NEW_TASK + singleTask MainActivity: reuse the
        // existing task/instance (onNewIntent) instead of
        // stacking a second MainActivity in the
        // trampoline's task, whose cold onCreate + full
        // history render made taps feel unresponsive
        // (2026-12-25 report).
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        startActivity(intent);
        finish();
    }

    static boolean consumePending(Context context, long now) {
        android.content.SharedPreferences prefs =
                context.getSharedPreferences(
                        PREFS, Context.MODE_PRIVATE);
        long at = prefs.getLong(KEY_AT, 0);
        if (at <= 0) return false;
        prefs.edit().remove(KEY_AT).apply();
        return now >= at && now - at <= MAX_AGE_MS;
    }
}
