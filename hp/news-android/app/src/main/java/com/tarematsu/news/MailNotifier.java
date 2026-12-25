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

    // Code keywords seen in real mail (surveyed 2026-12-25:
    // ワンタイムパスワード：…, 認証コード(Verification Code):
    // on its own line, Google's G-…, ネットショッピング認証
    // コード, チケプラ ログイン認証コード) plus the other
    // common Japanese/English labels.
    private static final String CODE_KEYWORD =
            "(?:認証番号|認証コード|確認番号|確認コード|暗証番号"
            + "|ワンタイムパスワード|ワンタイムコード|ワンタイム"
            + "|セキュリティコード|パスコード|ログインコード"
            + "|one[- ]?time\\s*(?:password|passcode|code)?"
            + "|verification\\s*code|security\\s*code"
            + "|passcode|otp|コード)";
    // A code is 4-8 digits, optionally grouped (123 456 /
    // 123-456) or Google-prefixed (G-123456); the digits are
    // what the user types, so grouping/prefix are stripped.
    private static final String CODE_DIGITS =
            "(?:G[- ]?)?([0-9]{3,4}[- ][0-9]{3,4}|[0-9]{4,8})"
            + "(?![0-9])";
    // Labels whose number is not a code. Checked per
    // candidate, not per mail: a code mail that also mentions
    // e.g. a reference/order number must still yield its code.
    private static final String[] NON_CODE_LABELS = {
        "注文番号", "伝票番号", "会員番号", "電話番号",
        "予約番号", "お客様番号", "reference", "金額",
    };

    /**
     * Extract a verification code from subject + body, or
     * null. The full body is searched (not just the 140-char
     * snippet): real code mails put the code after a greeting
     * and explanation, past the snippet head.
     */
    static String extractCode(String subject, String body) {
        String text = normalizeText(
                (subject == null ? "" : subject) + "\n"
                        + (body == null ? "" : body));
        String[] patterns = {
            // Keyword, optional "(Verification Code)"-style
            // parenthetical, separators/particles, then code:
            // ワンタイムパスワード：123456 /
            // 認証コード(Verification Code):\n123456 /
            // 認証番号は 123456 です / code is 123456
            CODE_KEYWORD
                    + "(?:\\s*[（(][^）)]{0,40}[）)])?"
                    + "(?:(?!(?:注文番号|伝票番号|会員番号|電話番号"
                    + "|予約番号|reference|有効期限|金額))"
                    + "[^0-9]){0,40}?"
                    + "(?<![0-9])" + CODE_DIGITS,
            // Code first, keyword after: 123456 が認証コード /
            // 123456 is your verification code
            "(?<![0-9])" + CODE_DIGITS
                    + "(?:[^0-9]{0,24}?)" + CODE_KEYWORD,
        };
        for (String regex : patterns) {
            Matcher matcher = Pattern.compile(regex,
                    Pattern.CASE_INSENSITIVE).matcher(text);
            while (matcher.find()) {
                String code = cleanCode(matcher.group(1));
                if (code != null && !nearNonCodeLabel(text,
                        matcher.start(1))) {
                    return code;
                }
            }
        }
        if (!looksLikeCodeMail(subject, body)) return null;
        // Alphanumeric code right after a keyword colon:
        // 認証コード：AB12CD (must mix letters and digits).
        Matcher alnum = Pattern.compile(CODE_KEYWORD
                + "(?:\\s*[（(][^）)]{0,40}[）)])?\\s*[:：=]\\s*"
                + "([A-Za-z0-9]{4,10})(?![A-Za-z0-9])",
                Pattern.CASE_INSENSITIVE).matcher(text);
        while (alnum.find()) {
            String value = alnum.group(1);
            if (value.matches(".*[0-9].*")
                    && value.matches(".*[A-Za-z].*")
                    && !nearNonCodeLabel(text, alnum.start(1))) {
                return value.toUpperCase(java.util.Locale.ROOT);
            }
        }
        // Google style anywhere in a code mail: G-123456.
        Matcher google = Pattern.compile(
                "(?<![A-Za-z0-9])G-([0-9]{4,8})(?![0-9])")
                .matcher(text);
        if (google.find()) return google.group(1);
        // Code alone on its own line (チケプラ style), only
        // in a mail that already looks like a code mail.
        Matcher alone = Pattern.compile(
                "(?m)^[ \\t\\[【「『]*([0-9]{4,8})"
                + "[ \\t\\]】」』]*$").matcher(text);
        while (alone.find()) {
            String code = alone.group(1);
            // Skip date-like 8-digit lines (20261225).
            if (code.length() == 8
                    && (code.startsWith("19")
                        || code.startsWith("20"))) {
                continue;
            }
            if (!nearNonCodeLabel(text, alone.start(1))) {
                return code;
            }
        }
        return null;
    }

    private static String cleanCode(String raw) {
        if (raw == null) return null;
        String digits = raw.replaceAll("[^0-9]", "");
        return digits.length() >= 4 && digits.length() <= 8
                ? digits : null;
    }

    /** True when a non-code label sits just before a match. */
    private static boolean nearNonCodeLabel(String text,
            int matchStart) {
        String before = text.substring(
                Math.max(0, matchStart - 24), matchStart)
                .toLowerCase(java.util.Locale.ROOT);
        for (String label : NON_CODE_LABELS) {
            if (before.contains(label)) return true;
        }
        return false;
    }

    // Strong code phrases only. A bare 認証 / ワンタイム in
    // the body is boilerplate in ordinary bank mail (e.g.
    // 【三井住友銀行】口座引き落としの事前お知らせ, whose
    // body mentions authentication) and must not turn the
    // notification into a code-mail one (2026-12-26 report:
    // title said 認証番号のメールが届きました over a debit
    // notice). The subject, or a body phrase that actually
    // presents a code (keyword + colon/は, or 入力 prompt),
    // is required.
    private static final String CODE_PHRASE =
            "(?:認証番号|認証コード|確認番号|確認コード|暗証番号"
            + "|ワンタイムパスワード|ワンタイムコード"
            + "|パスコード|セキュリティコード|ログインコード"
            + "|verification\\s*code|security\\s*code"
            + "|passcode|otp"
            + "|one[- ]?time\\s*(?:password|passcode|code)?)";

    /** Subject itself announces a verification code. */
    static boolean isCodeMailSubject(String subject) {
        if (subject == null) return false;
        return Pattern.compile(CODE_PHRASE,
                Pattern.CASE_INSENSITIVE)
                .matcher(subject).find();
    }

    static boolean looksLikeCodeMail(String subject, String body) {
        if (isCodeMailSubject(subject)) return true;
        String head = body == null ? ""
                : body.substring(0, Math.min(2000, body.length()));
        return Pattern.compile(CODE_PHRASE
                        + "(?:\\s*[（(][^）)]{0,40}[）)])?"
                        + "\\s*[:：は]"
                        + "|" + CODE_PHRASE
                        + "[^。\\n]{0,30}入力",
                Pattern.CASE_INSENSITIVE).matcher(head).find();
    }

    /** Full-width alphanumerics to ASCII, drop zero-widths. */
    private static String normalizeText(String text) {
        StringBuilder out = new StringBuilder(text.length());
        for (char c : text.toCharArray()) {
            if (c >= '０' && c <= '９') {
                out.append((char) ('0' + c - '０'));
            } else if (c >= 'Ａ' && c <= 'Ｚ') {
                out.append((char) ('A' + c - 'Ａ'));
            } else if (c >= 'ａ' && c <= 'ｚ') {
                out.append((char) ('a' + c - 'ａ'));
            } else if (c == '　') {
                out.append(' ');
            } else if (c == '​' || c == '‌' || c == '‍'
                    || c == '﻿') {
                // zero-width: skip
            } else {
                out.append(c);
            }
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
        // Full body, not the snippet: the code often sits
        // past the snippet head (2026-12-25 user request).
        String code = extractCode(subject,
                mail.body == null || mail.body.isEmpty()
                        ? snippet : mail.body);
        String title;
        String text;
        if (code != null) {
            // Digits first so they are readable at a glance
            // in the shade (2026-12-25 user request).
            title = code + " 認証番号";
            text = subject.isEmpty() ? sender : subject;
            if (!sender.isEmpty() && !subject.isEmpty()) {
                text += "\n" + sender;
            }
        } else if (isCodeMailSubject(subject)) {
            // Title, body text and sender all come from this
            // same mail; only a subject that itself announces
            // a code earns the code-mail title. A code found
            // in the body already took the digits-first branch
            // above, so body boilerplate cannot relabel an
            // ordinary mail here.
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
                .setSmallIcon(R.drawable.ic_stat_mail_m)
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
                        .setSmallIcon(R.drawable.ic_stat_mail_m)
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
                            .setSmallIcon(R.drawable.ic_stat_mail_m)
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
