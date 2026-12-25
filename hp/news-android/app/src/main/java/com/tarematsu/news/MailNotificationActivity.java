package com.tarematsu.news;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/**
 * Non-exported trampoline for new-mail notification taps.
 *
 * MainActivity must stay exported for the launcher, so it
 * must not trust an "openMail" extra on its own intent: any
 * app could send one and steer the UI (including out of the
 * locked XXX tab). Notification PendingIntents land here
 * instead; this activity records the tapped UID in private
 * prefs and forwards to MainActivity with no extras, and
 * MainActivity only honours a fresh record written here.
 */
public final class MailNotificationActivity extends Activity {
    static final String PREFS = "mail-notification";
    static final String KEY_UID = "pendingUid";
    static final String KEY_AT = "pendingAt";
    static final long MAX_AGE_MS = 5L * 60 * 1000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CrashLog.install(this);
        long uid = getIntent() == null ? 0
                : getIntent().getLongExtra("mailUid", 0);
        getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putLong(KEY_UID, uid)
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

    /**
     * Consumes a fresh notification record, returning the
     * tapped mail UID (0 = open the mail tab only), or -1
     * when there is no fresh record.
     */
    static long consumePending(Context context, long now) {
        android.content.SharedPreferences prefs =
                context.getSharedPreferences(
                        PREFS, Context.MODE_PRIVATE);
        long at = prefs.getLong(KEY_AT, 0);
        long uid = prefs.getLong(KEY_UID, 0);
        if (at <= 0) return -1;
        prefs.edit().remove(KEY_UID).remove(KEY_AT).apply();
        if (now < at || now - at > MAX_AGE_MS) return -1;
        return uid;
    }
}
