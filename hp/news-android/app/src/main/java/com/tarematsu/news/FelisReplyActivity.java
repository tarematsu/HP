package com.tarematsu.news;

import android.app.Activity;
import android.app.NotificationManager;
import android.app.RemoteInput;
import android.content.Intent;
import android.os.Bundle;

/**
 * Notification reply for the Felis inbox (2026-12-24 user
 * request; reworked 2026-12-25 after "通知から送信できない"):
 * text typed into the notification's RemoteInput lands
 * here directly as an activity PendingIntent instead of a
 * manifest BroadcastReceiver. The receiver path silently
 * failed on the real device (background broadcast + a
 * goAsync thread racing process/network restrictions), so
 * the reply now (1) persists to an outbox synchronously,
 * (2) posts while this no-display activity keeps the
 * process foreground, and (3) stays in the outbox for the
 * resident poll loop to retry with the same id (the cloud
 * dedupes by id) if the immediate post fails.
 * Not exported: only this app's PendingIntent reaches it.
 */
public final class FelisReplyActivity extends Activity {
    static final String ACTION_REPLY =
            "com.tarematsu.news.FELIS_REPLY";
    static final String KEY_REPLY_TEXT = "felis_reply_text";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        Bundle results = intent == null ? null
                : RemoteInput.getResultsFromIntent(intent);
        CharSequence typed = results == null ? null
                : results.getCharSequence(KEY_REPLY_TEXT);
        String text = typed == null ? "" : typed.toString().trim();
        NotificationManager manager = getSystemService(
                NotificationManager.class);
        if (text.isEmpty()) {
            if (manager != null) {
                manager.cancel(FelisInbox.NOTIFICATION_ID);
                manager.cancel(FelisInbox.SUMMARY_ID);
            }
            finish();
            return;
        }
        // Persist first: even if this process dies before
        // the post lands, the resident loop retries it.
        FelisInbox.enqueueReply(this, text);
        FelisInbox.notifySending(this);
        new Thread(() -> {
            String detail = FelisInbox.drainOutbox(this);
            runOnUiThread(() -> {
                if (manager != null) {
                    if (detail.isEmpty()) {
                        manager.cancel(
                                FelisInbox.NOTIFICATION_ID);
                        manager.cancel(FelisInbox.SUMMARY_ID);
                    } else {
                        FelisInbox.notifySendFailed(
                                this, text, detail);
                    }
                }
                finish();
            });
        }, "felis-reply").start();
    }
}
