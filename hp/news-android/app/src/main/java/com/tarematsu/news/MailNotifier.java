package com.tarematsu.news;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.service.notification.StatusBarNotification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;


import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * New-mail notifications. Realtime via IMAP IDLE
 * (MailIdleService) with a 15-minute periodic poll as
 * fallback; both check Gmail directly over IMAP (standalone,
 * GmailImap) and notify for unread mail
 * newer than the UID watermark. When a verification code is
 * present in the subject/snippet it is shown in the notification
 * (user request). Only the latest mail is ever shown: one
 * fixed notification slot replaces the previous mail instead
 * of stacking (2026-12-25 user request).
 */
final class MailNotifier {
    static final String CHANNEL_ID = "mail";
    // Distinct channel + group from Felis so the shade shows
    // mail and Felis in separate sections (2026-12-25 user
    // request); channels alone still auto-group by app.
    static final String GROUP_KEY = "mail";
    static final int SUMMARY_ID = 4212;
    private static final String PREFS = "news-ui";
    private static final String KEY_WATERMARK = "mailNotifiedUid";
    private static final String KEY_UID_VALIDITY = "mailUidValidity";

    private static final Object CHECK_LOCK = new Object();

    private MailNotifier() {}

    /** Forget watermark/validity (account switch or delete). */
    static void resetWatermark(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().remove(KEY_WATERMARK)
                .remove(KEY_UID_VALIDITY).apply();
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager == null) return;
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "メール",
                NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("新着メールと認証番号のお知らせ");
        manager.createNotificationChannel(channel);
    }

    static boolean canNotify(Context context) {
        if (Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission(
                        "android.permission.POST_NOTIFICATIONS")
                        != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel =
                    manager.getNotificationChannel(CHANNEL_ID);
            if (channel != null && channel.getImportance()
                    == NotificationManager.IMPORTANCE_NONE) {
                return false;
            }
        }
        return true;
    }

    /** Extract a 4-8 digit verification code, or null. */
    static String extractCode(String subject, String snippet) {
        String text = normalizeDigits(
                (subject == null ? "" : subject) + "\n"
                        + (snippet == null ? "" : snippet));
        // Order/tracking/member numbers must not be presented
        // as verification codes.
        if (text.contains("注文番号") || text.contains("伝票番号")
                || text.contains("会員番号")
                || text.contains("電話番号")
                || text.contains("予約番号")) {
            return null;
        }
        String[] patterns = {
            "(?:認証番号|認証コード|ワンタイム|確認番号|確認コード"
                    + "|セキュリティコード|verification code|otp)"
                    + "[^0-9]{0,24}([0-9]{4,8})(?![0-9])",
            "(?<![0-9])([0-9]{4,8})(?![0-9])[^0-9]{0,12}"
                    + "(?:認証|ワンタイム|verification|otp)",
        };
        for (String regex : patterns) {
            Matcher matcher = Pattern.compile(regex,
                    Pattern.CASE_INSENSITIVE).matcher(text);
            if (matcher.find()) return matcher.group(1);
        }
        return null;
    }

    static boolean looksLikeCodeMail(String subject, String snippet) {
        String text = ((subject == null ? "" : subject) + " "
                + (snippet == null ? "" : snippet)).toLowerCase();
        return text.contains("認証") || text.contains("ワンタイム")
                || text.contains("verification")
                || text.contains("otp")
                || text.contains("セキュリティコード")
                || text.contains("確認コード");
    }

    private static String normalizeDigits(String text) {
        StringBuilder out = new StringBuilder(text.length());
        for (char c : text.toCharArray()) {
            out.append(c >= '０' && c <= '９'
                    ? (char) ('0' + c - '０') : c);
        }
        return out.toString();
    }

    /**
     * Poll Gmail directly over IMAP; notify for new unread mail
     * above the UID watermark. First run only sets the
     * watermark (no flood for the existing inbox).
     */
    static void check(Context context) {
        synchronized (CHECK_LOCK) {
            checkLocked(context);
        }
    }

    private static void checkLocked(Context context) {
        try {
            if (!GmailImap.isConfigured(context)) return;
            // Do not advance the watermark while notifications
            // cannot be shown; mail arriving meanwhile is
            // notified once permission is granted.
            if (!canNotify(context)) return;
            SharedPreferences prefs = context.getSharedPreferences(
                    PREFS, Context.MODE_PRIVATE);
            long watermark = prefs.getLong(KEY_WATERMARK, 0);
            long uidValidity = prefs.getLong(KEY_UID_VALIDITY, 0);
            long[] out = new long[2];
            List<GmailImap.Message> fresh =
                    GmailImap.fetchNewUnread(context, uidValidity,
                            watermark, out);
            // Only the latest mail is shown (2026-12-25 user
            // request): drop the abolished summary (4210) and
            // any per-mail notifications stacked by older
            // versions, then post just the newest fresh mail
            // into the single fixed slot, replacing whatever
            // mail was shown before. Older fresh mails in the
            // same batch are not notified at all; the watermark
            // still advances past them below.
            NotificationManager manager = context.getSystemService(
                    NotificationManager.class);
            if (manager != null) {
                manager.cancel(4210);
                cancelStaleMailNotifications(manager);
            }
            ensureChannel(context);
            GmailImap.Message latest = latestMail(fresh);
            if (latest != null) notifyMail(context, latest);
            // Advance only after posting, with commit so a
            // process kill cannot replay or lose the batch.
            // Flag-change IDLE pushes land here with no new
            // mail and an unchanged watermark: skip the
            // synchronous disk write then.
            if (out[0] != watermark || out[1] != uidValidity) {
                prefs.edit()
                        .putLong(KEY_WATERMARK, out[0])
                        .putLong(KEY_UID_VALIDITY, out[1])
                        .commit();
            }
        } catch (Exception ignored) {
            // Next periodic run retries; mail tab cache is unaffected.
        }
    }

    /**
     * The single mail-notification slot. Every mail posts
     * under this fixed ID, so a newer mail replaces the one
     * shown before and notifications never stack (2026-12-25
     * user request: latest one only). Clear of the abolished
     * summary (4210), the old resident notification (4300)
     * and the Felis inbox notification (4400).
     */
    static final int NOTIFICATION_ID = 4211;

    static int notificationId(long uid) {
        return NOTIFICATION_ID;
    }

    /** Newest (highest-UID) mail of a batch, or null. */
    static GmailImap.Message latestMail(
            List<GmailImap.Message> fresh) {
        GmailImap.Message latest = null;
        if (fresh != null) {
            for (GmailImap.Message mail : fresh) {
                if (mail != null && (latest == null
                        || mail.uid > latest.uid)) {
                    latest = mail;
                }
            }
        }
        return latest;
    }

    /**
     * A shown notification is stale when it sits on the mail
     * channel under any ID other than the single slot: those
     * are per-mail notifications stacked by older versions.
     */
    static boolean isStaleMailNotification(String channelId,
            int id) {
        return CHANNEL_ID.equals(channelId)
                && id != NOTIFICATION_ID
                && id != SUMMARY_ID;
    }

    private static void cancelStaleMailNotifications(
            NotificationManager manager) {
        try {
            for (StatusBarNotification shown
                    : manager.getActiveNotifications()) {
                Notification notification =
                        shown.getNotification();
                if (notification != null
                        && isStaleMailNotification(
                                notification.getChannelId(),
                                shown.getId())) {
                    manager.cancel(shown.getId());
                }
            }
        } catch (Exception ignored) {
            // Best effort: the fixed slot still caps new mail
            // at one shown notification.
        }
    }

    /**
     * Notification tap opens the mail tab and, when a UID is
     * given, that message's body directly (prefetched into the
     * inbox cache by GmailImap.fetchNewUnread). The data URI
     * keeps PendingIntents for different mails distinct —
     * extras alone do not.
     */
    private static PendingIntent openMailIntent(Context context,
            int requestCode, long mailUid) {
        // Land on the non-exported trampoline, never on
        // MainActivity directly: MainActivity is exported
        // for the launcher and must not trust openMail
        // extras from arbitrary senders.
        Intent intent = new Intent(
                context, MailNotificationActivity.class);
        if (mailUid > 0) {
            intent.putExtra("mailUid", mailUid);
            intent.setData(android.net.Uri.parse(
                    "kurashi://mail/" + mailUid));
        }
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Sender display name from a From header, or "" when the
     * header carries no name. Notifications show the name and
     * subject only — never the mail address (user request),
     * so a bare address or an address-only angle bracket
     * yields "" instead of falling back to the address.
     */
    static String senderDisplayName(String from) {
        if (from == null) return "";
        String value = from.trim();
        int angle = value.indexOf('<');
        String name = angle >= 0
                ? value.substring(0, angle).trim() : value;
        name = name.replaceAll("^\"|\"$", "").trim();
        if (name.isEmpty() || name.contains("@")) return "";
        return name;
    }

    private static void notifyMail(Context context,
            GmailImap.Message mail) {
        String subject = mail.subject.trim();
        String snippet = mail.snippet().trim();
        String sender = senderDisplayName(mail.from);
        String code = extractCode(subject, snippet);
        String title;
        String text;
        if (code != null) {
            title = "認証番号: " + code;
            text = subject.isEmpty() ? sender : subject;
            if (!sender.isEmpty() && !subject.isEmpty()) {
                text += "\n" + sender;
            }
        } else if (looksLikeCodeMail(subject, snippet)) {
            title = "認証番号のメールが届きました";
            text = subject.isEmpty() ? sender : subject;
            if (!sender.isEmpty() && !subject.isEmpty()) {
                text += "\n" + sender;
            }
        } else {
            title = subject.isEmpty() ? "新着メール" : subject;
            text = (sender.isEmpty() ? "" : sender + "\n")
                    + snippet;
        }
        Notification.Builder builder = new Notification.Builder(
                context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_home)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle()
                        .bigText(text))
                .setAutoCancel(true)
                .setGroup(GROUP_KEY)
                .setGroupAlertBehavior(
                        Notification.GROUP_ALERT_CHILDREN)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(new Notification.Builder(
                        context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_home)
                        .setContentTitle("新着メール")
                        .build())
                .setContentIntent(openMailIntent(context,
                        notificationId(mail.uid), mail.uid));
        if (code != null) {
            // The code sits in the title by design; it must
            // not linger in the shade / on wearables.
            builder.setTimeoutAfter(10 * 60 * 1000L);
        }
        Notification notification = builder.build();
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager != null) {
            // Silent group summary enabling the mail section.
            manager.notify(SUMMARY_ID,
                    new Notification.Builder(context, CHANNEL_ID)
                            .setSmallIcon(R.drawable.ic_stat_home)
                            .setContentTitle("メール")
                            .setContentText("新着メール")
                            .setGroup(GROUP_KEY)
                            .setGroupSummary(true)
                            .setGroupAlertBehavior(
                                    Notification.GROUP_ALERT_CHILDREN)
                            .setAutoCancel(true)
                            .setVisibility(
                                    Notification.VISIBILITY_PRIVATE)
                            .setContentIntent(openMailIntent(
                                    context, SUMMARY_ID, 0))
                            .build());
            manager.notify(notificationId(mail.uid), notification);
        }
    }
}
