package com.tarematsu.news;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * New-mail notifications. A 15-minute periodic job (any network,
 * unlike the Wi-Fi-only news refresh) polls the cloud mail
 * snapshot's meta form (no bodies) and notifies for unread mail
 * newer than the last watermark. When a verification code is
 * present in the subject/snippet it is shown in the notification
 * (user request); note the Gmail connector may redact codes to a
 * placeholder before they ever reach the snapshot, in which case
 * the notification just says a code mail arrived.
 */
final class MailNotifier {
    static final String CHANNEL_ID = "mail";
    private static final String PREFS = "news-ui";
    private static final String KEY_WATERMARK = "mailNotifiedWatermarkMs";

    private MailNotifier() {}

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
        return manager != null && manager.areNotificationsEnabled();
    }

    /** Extract a 4-8 digit verification code, or null. */
    static String extractCode(String subject, String snippet) {
        String text = normalizeDigits(
                (subject == null ? "" : subject) + "\n"
                        + (snippet == null ? "" : snippet));
        String[] patterns = {
            "(?:認証|ワンタイム|確認|セキュリティ|verification|otp|code|コード|番号)"
                    + "[^0-9]{0,24}([0-9]{4,8})(?![0-9])",
            "(?<![0-9])([0-9]{4,8})(?![0-9])[^0-9]{0,12}"
                    + "(?:認証|ワンタイム|コード|verification|otp)",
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

    /** Poll meta snapshot; notify for new unread mail. */
    static void check(Context context) {
        try {
            String token = AssetsSecret.token();
            if (token == null || token.trim().isEmpty()) return;
            HttpURLConnection conn = (HttpURLConnection) new URL(
                    NewsStore.MAIL_URL + "?meta=1").openConnection();
            conn.setRequestProperty("Authorization",
                    "Bearer " + token.trim());
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            JSONArray messages;
            try {
                if (conn.getResponseCode() != 200) return;
                String json;
                try (InputStream in = conn.getInputStream()) {
                    json = new String(NewsStore.readAll(in,
                            2 * 1024 * 1024), StandardCharsets.UTF_8);
                }
                messages = new JSONObject(json)
                        .optJSONArray("messages");
            } finally {
                conn.disconnect();
            }
            if (messages == null || messages.length() == 0) return;
            SharedPreferences prefs = context.getSharedPreferences(
                    PREFS, Context.MODE_PRIVATE);
            long watermark = prefs.getLong(KEY_WATERMARK, 0);
            long newest = watermark;
            List<JSONObject> fresh = new ArrayList<>();
            for (int i = 0; i < messages.length(); i++) {
                JSONObject mail = messages.optJSONObject(i);
                if (mail == null) continue;
                long dateMs = mail.optLong("dateMs", 0);
                if (dateMs > newest) newest = dateMs;
                if (watermark > 0 && dateMs > watermark
                        && mail.optBoolean("unread", false)) {
                    fresh.add(mail);
                }
            }
            // First run only sets the watermark (no flood for the
            // existing inbox).
            prefs.edit().putLong(KEY_WATERMARK, newest).apply();
            if (fresh.isEmpty() || !canNotify(context)) return;
            ensureChannel(context);
            int shown = 0;
            for (JSONObject mail : fresh) {
                if (shown >= 3) break;
                notifyMail(context, mail, shown);
                shown++;
            }
            if (fresh.size() > shown) {
                notifySummary(context, fresh.size() - shown);
            }
        } catch (Exception ignored) {
            // Next periodic run retries; mail tab cache is unaffected.
        }
    }

    private static PendingIntent openMailIntent(Context context,
            int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.putExtra("openMail", true);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void notifyMail(Context context, JSONObject mail,
            int slot) {
        String subject = mail.optString("subject").trim();
        String snippet = mail.optString("snippet").trim();
        String from = mail.optString("from").trim();
        String code = extractCode(subject, snippet);
        String title;
        String text;
        if (code != null) {
            title = "認証番号: " + code;
            text = (subject.isEmpty() ? from : subject)
                    + (from.isEmpty() ? "" : "\n" + from);
        } else if (looksLikeCodeMail(subject, snippet)) {
            title = "認証番号のメールが届きました";
            text = subject.isEmpty() ? from : subject;
        } else {
            title = subject.isEmpty() ? "新着メール" : subject;
            text = (from.isEmpty() ? "" : from + "\n") + snippet;
        }
        Notification notification = new Notification.Builder(
                context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.sym_def_app_icon)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle()
                        .bigText(text))
                .setAutoCancel(true)
                .setContentIntent(openMailIntent(context, 100 + slot))
                .build();
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager != null) {
            manager.notify(4200 + slot, notification);
        }
    }

    private static void notifySummary(Context context, int rest) {
        Notification notification = new Notification.Builder(
                context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.sym_def_app_icon)
                .setContentTitle("新着メールが他に" + rest + "件")
                .setAutoCancel(true)
                .setContentIntent(openMailIntent(context, 110))
                .build();
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager != null) manager.notify(4210, notification);
    }
}
