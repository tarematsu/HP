package com.tarematsu.news;

import android.app.Activity;
import android.app.NotificationManager;
import android.app.RemoteInput;
import android.content.Intent;
import android.os.Bundle;

/**
 * Notification reply for the Felis inbox (2026-12-24 user
 * request): text typed into the notification's RemoteInput
 * lands here as an activity PendingIntent, is persisted to
 * the outbox, and is posted to the cloud reply queue; the
 * tablet bridge forwards it into the main chat.
 * Not exported: only this app's PendingIntent reaches it.
 *
 * This activity MUST finish() synchronously in onCreate.
 * Its theme is Theme.NoDisplay, and Android throws
 * IllegalStateException ("did not call finish() prior to
 * onResume() completing") for a NoDisplay activity that is
 * still alive at onResume — crashing the whole process.
 * The 1.8.212 rework spawned the post on a thread and
 * finished from runOnUiThread after the network round
 * trip, so every notification reply crashed the app
 * (killing the post thread and the resident poll loop
 * with it), left a stuck "送信中…" notification, and the
 * queued reply only drained when the app was next opened
 * (2026-12-25 "通知送信はできないね" report). So: persist,
 * hand the post to FelisInbox.drainOutboxAsync (plus the
 * resident service / 15-minute job as retry), finish now.
 */
public final class FelisReplyActivity extends Activity {
    static final String ACTION_REPLY =
            "com.tarematsu.news.FELIS_REPLY";
    static final String KEY_REPLY_TEXT = "felis_reply_text";
    static final String KEY_ROUTE = "felis_reply_route";

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handle(intent);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CrashLog.install(this);
        handle(getIntent());
    }

    private void handle(Intent intent) {
        Bundle results = intent == null ? null
                : RemoteInput.getResultsFromIntent(intent);
        CharSequence typed = results == null ? null
                : results.getCharSequence(KEY_REPLY_TEXT);
        String text = typed == null ? "" : typed.toString().trim();
        if (text.isEmpty()) {
            FelisInbox.recordReplyStatus(this,
                    "通知返信を受信したが本文が空だった");
            NotificationManager manager = getSystemService(
                    NotificationManager.class);
            if (manager != null) {
                manager.cancel(FelisInbox.NOTIFICATION_ID);
                manager.cancel(FelisInbox.SUMMARY_ID);
            }
            finish();
            return;
        }
        // Persist first: even if this process dies before
        // the post lands, the resident loop / job retries
        // it with the same id (the cloud dedupes).
        String route = intent == null ? "main"
                : intent.getStringExtra(KEY_ROUTE);
        FelisInbox.enqueueReply(this, text,
                "workers".equals(route)
                        ? "workers" : "main");
        FelisInbox.notifySending(this);
        // Make sure a retry loop exists even if the resident
        // service was dead; starting it from this foreground
        // activity is allowed, and it is a no-op if already
        // running or not wanted.
        MailIdleService.start(this);
        FelisInbox.drainOutboxAsync(this);
        finish();
    }
}
