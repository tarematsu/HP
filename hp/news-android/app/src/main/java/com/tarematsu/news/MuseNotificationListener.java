package com.tarematsu.news;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.Locale;

/**
 * muse-notif-local-v1 (2027-01-02 user request): phone-only
 * read-aloud trigger. Listens ONLY to Muse app notifications
 * and feeds the extracted text into the existing FelisInbox
 * read-aloud path, so the cloud/LAN long-poll routes become
 * fallback instead of the only path. Notification bodies are
 * never logged or persisted; only length/source/result
 * diagnostics are kept (settings screen).
 */
public final class MuseNotificationListener
        extends NotificationListenerService {
    static final String MUSE_PACKAGE = "com.facebook.aura";

    /** Extracted body + where it came from. */
    static final class Extracted {
        final String text;
        final String source;
        final boolean truncated;
        Extracted(String text, String source,
                boolean truncated) {
            this.text = text;
            this.source = source;
            this.truncated = truncated;
        }
    }

    static boolean looksTruncated(String text) {
        String t = text == null ? "" : text.trim();
        return t.endsWith("\u2026") || t.endsWith("...");
    }

    /** Body extraction, most-complete field first:
     *  MessagingStyle last message, then big text, then
     *  text lines, then plain text. Title is never spoken
     *  (it is the sender/app name, not the body). */
    static Extracted extract(Notification n) {
        if (n == null || n.extras == null) return null;
        Bundle e = n.extras;
        try {
            android.os.Parcelable[] msgs =
                    e.getParcelableArray(
                            Notification.EXTRA_MESSAGES);
            if (msgs != null && msgs.length > 0) {
                Bundle last = (Bundle) msgs[msgs.length - 1];
                CharSequence text = last.getCharSequence(
                        "text");
                if (text != null && text.length() > 0) {
                    String t = text.toString().trim();
                    return new Extracted(t, "messaging",
                            looksTruncated(t));
                }
            }
        } catch (Exception ignored) {
        }
        CharSequence big = e.getCharSequence(
                Notification.EXTRA_BIG_TEXT);
        if (big != null && big.length() > 0) {
            String t = big.toString().trim();
            return new Extracted(t, "bigText",
                    looksTruncated(t));
        }
        CharSequence[] lines = e.getCharSequenceArray(
                Notification.EXTRA_TEXT_LINES);
        if (lines != null && lines.length > 0) {
            CharSequence last = lines[lines.length - 1];
            if (last != null && last.length() > 0) {
                String t = last.toString().trim();
                return new Extracted(t, "textLines",
                        looksTruncated(t));
            }
        }
        CharSequence text = e.getCharSequence(
                Notification.EXTRA_TEXT);
        if (text != null && text.length() > 0) {
            String t = text.toString().trim();
            return new Extracted(t, "text",
                    looksTruncated(t));
        }
        return null;
    }

    @Override
    public void onNotificationPosted(
            StatusBarNotification sbn) {
        try {
            if (sbn == null || !MUSE_PACKAGE.equals(
                    sbn.getPackageName())) return;
            Notification n = sbn.getNotification();
            if (n == null) return;
            // Group summaries and ongoing notifications are
            // not a new message body.
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY)
                    != 0
                    || (n.flags & Notification.FLAG_ONGOING_EVENT)
                    != 0) {
                FelisInbox.recordMuseNotifDiag(this,
                        "skip:summary/ongoing");
                return;
            }
            Extracted ex = extract(n);
            long postTime = sbn.getPostTime();
            if (ex == null || ex.text.isEmpty()) {
                FelisInbox.recordMuseNotifDiag(this,
                        "skip:no-body");
                return;
            }
            String diag = String.format(Locale.US,
                    "chars=%d source=%s truncated=%s",
                    ex.text.length(), ex.source,
                    ex.truncated);
            if (ex.truncated) {
                // Incomplete body: do not read a cut-off
                // text; the cloud/LAN fallback delivers the
                // full message.
                FelisInbox.recordMuseNotifDiag(this,
                        diag + " result=skip-truncated");
                return;
            }
            String result = FelisInbox
                    .deliverLocalNotification(this, ex.text,
                            postTime);
            FelisInbox.recordMuseNotifDiag(this,
                    diag + " result=" + result);
        } catch (Exception ignored) {
            // Never let a notification break the listener.
        }
    }
}
