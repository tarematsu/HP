package com.tarematsu.news;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import android.app.RemoteInput;

/**
 * Notification reply for the Felis inbox (2026-12-24 user
 * request): text typed into the notification's RemoteInput
 * is posted to the cloud reply queue as the paired device;
 * the tablet bridge forwards it into the main chat.
 * Not exported: only this app's PendingIntent reaches it.
 */
public final class FelisReplyReceiver extends BroadcastReceiver {
    static final String ACTION_REPLY =
            "com.tarematsu.news.FELIS_REPLY";
    static final String KEY_REPLY_TEXT = "felis_reply_text";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ACTION_REPLY.equals(intent.getAction())) return;
        Bundle results = RemoteInput.getResultsFromIntent(intent);
        CharSequence typed = results == null ? null
                : results.getCharSequence(KEY_REPLY_TEXT);
        String text = typed == null ? "" : typed.toString().trim();
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (text.isEmpty()) {
            if (manager != null) {
                manager.cancel(FelisInbox.NOTIFICATION_ID);
                manager.cancel(FelisInbox.SUMMARY_ID);
            }
            return;
        }
        // Keep the notification up with a sending state until
        // the post finishes, then dismiss it.
        FelisInbox.notifySending(context);
        PendingResult pending = goAsync();
        new Thread(() -> {
            String detail =
                    FelisInbox.postReplyStatus(context, text);
            if (manager != null) {
                if (detail.isEmpty()) {
                    manager.cancel(FelisInbox.NOTIFICATION_ID);
                manager.cancel(FelisInbox.SUMMARY_ID);
                } else {
                    FelisInbox.notifySendFailed(
                            context, text, detail);
                }
            }
            pending.finish();
        }, "felis-reply").start();
    }
}
