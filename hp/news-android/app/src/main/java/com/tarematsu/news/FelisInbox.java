package com.tarematsu.news;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.speech.tts.TextToSpeech;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.BooleanSupplier;

/**
 * Felis main-chat inbox (2026-12-24 user request): the
 * resident mail service also polls the cloud inbox that the
 * tablet bridge fills with finished main-chat replies, and
 * each new reply is notified + spoken on the phone.
 * Authenticated as the paired device; no secret in the APK.
 * Lock-screen content stays generic (VISIBILITY_PRIVATE
 * with a public version that carries no message text).
 * Long polling: one GET held up to 25s server-side returns
 * as soon as a reply lands (2026-12-24 lag reduction);
 * failures back off to 1 minute. Runs on
 * mobile data too (2026-12-24 user request): unlike the
 * Wi-Fi-only auto-refresh, inbox reception is not gated
 * on an unmetered/trusted network.
 */
final class FelisInbox {
    private static final String PREFS = "felis-inbox";
    private static final String KEY_LAST_SEQ = "lastSeq";
    static final String KEY_ENABLED = "enabled";
    static final String KEY_VOICE = "voice";
    // Notification-reply outbox: persisted before posting
    // so a failed/killed attempt retries with the same id
    // (cloud dedupes) from the resident poll loop.
    private static final String KEY_OUTBOX_ID = "outboxId";
    private static final String KEY_OUTBOX_TEXT = "outboxText";
    static final String CHANNEL_ID = "felis-inbox";
    // Distinct channel + group from mail so the shade shows
    // Felis and mail in separate sections (2026-12-25 user
    // request); channels alone still auto-group by app.
    static final String GROUP_KEY = "felis";
    // Notification tap opens the フェリス tab (2026-12-25).
    static final String EXTRA_OPEN_MUSE = "openMuse";
    static final int NOTIFICATION_ID = 4400;
    static final int SUMMARY_ID = 4399;
    private static final long POLL_MS = 1_000;
    private static final long BACKOFF_MS = 60_000;

    private static TextToSpeech tts;
    private static volatile boolean ttsReady;
    // Speech requested before TTS finished initializing:
    // the first fallback utterance used to be dropped
    // silently (2026-12-25 voice-gone report).
    private static final java.util.ArrayDeque<String>
            pendingSpeech = new java.util.ArrayDeque<>();

    private FelisInbox() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(
                PREFS, Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context) {
        return prefs(context).getBoolean(KEY_ENABLED, true);
    }

    static boolean voiceEnabled(Context context) {
        return prefs(context).getBoolean(KEY_VOICE, true);
    }

    static void setEnabled(Context context, boolean value) {
        prefs(context).edit().putBoolean(KEY_ENABLED, value)
                .apply();
    }

    static void setVoiceEnabled(Context context, boolean value) {
        prefs(context).edit().putBoolean(KEY_VOICE, value)
                .apply();
    }

    /** Poll loop; run on its own thread from the resident
     *  service. Returns when keepRunning goes false. */
    static void pollLoop(Context context,
            BooleanSupplier keepRunning) {
        while (keepRunning.getAsBoolean()) {
            long waitMs = POLL_MS;
            try {
                if (enabled(context)
                        && Pairing.isPaired(context)) {
                    drainOutbox(context);
                    pollOnce(context);
                }
            } catch (Throwable e) {
                // An Error must not kill the poll thread and
                // silently end notification+voice reception.
                waitMs = BACKOFF_MS;
            }
            try {
                Thread.sleep(waitMs);
            } catch (InterruptedException e) {
                return;
            }
        }
    }

    /** One immediate check (no long-poll hold) for the
     *  15-minute job when the resident service is dead, so
     *  Felis reception degrades to job cadence instead of
     *  stopping. No-op while disabled/unpaired. */
    static void checkOnce(Context context) {
        try {
            if (enabled(context) && Pairing.isPaired(context)) {
                pollOnce(context, 0);
            }
        } catch (Exception ignored) {
        }
    }

    private static void pollOnce(Context context)
            throws Exception {
        pollOnce(context, 25);
    }

    private static void pollOnce(Context context,
            int waitSeconds) throws Exception {
        long lastSeq = prefs(context).getLong(KEY_LAST_SEQ, -1);
        String url = Routes.felisInboxUrl()
                + "?after=" + Math.max(0, lastSeq)
                + "&wait=" + waitSeconds;
        HttpURLConnection conn = (HttpURLConnection)
                new URL(url).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", NewsStore.UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + Pairing.bearer(context));
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(40000);
            if (conn.getResponseCode() != 200) {
                throw new IllegalStateException(
                        "inbox HTTP " + conn.getResponseCode());
            }
            String json;
            try (InputStream in = conn.getInputStream()) {
                json = new String(
                        NewsStore.readAll(in, 256 * 1024),
                        StandardCharsets.UTF_8);
            }
            JSONObject result = new JSONObject(json);
            long seq = result.optLong("seq", 0);
            if (lastSeq < 0) {
                // First run: do not replay history.
                prefs(context).edit()
                        .putLong(KEY_LAST_SEQ, seq).apply();
                return;
            }
            JSONArray messages = result.optJSONArray("messages");
            long maxSeq = lastSeq;
            if (messages != null) {
                for (int i = 0; i < messages.length(); i++) {
                    JSONObject message =
                            messages.optJSONObject(i);
                    if (message == null) continue;
                    maxSeq = Math.max(maxSeq,
                            message.optLong("seq", 0));
                    String text = message.optString("text", "");
                    if (!text.isEmpty()) {
                        deliver(context, text,
                                message.optBoolean("audio", false)
                                        ? message.optLong("seq", 0)
                                        : 0);
                    }
                }
            }
            if (maxSeq != lastSeq) {
                prefs(context).edit()
                        .putLong(KEY_LAST_SEQ, maxSeq).apply();
            }
        } finally {
            conn.disconnect();
        }
    }

    private static void deliver(
            Context context, String rawText, long audioSeq) {
        // Attachment refs ([image:...], sandbox links) are
        // for the フェリス tab; notification/TTS get clean
        // text with a short placeholder for media-only mail.
        String text = ChatAttachments.displayText(rawText);
        if (text.isEmpty()) text = "新しいメッセージ";
        notifyMessage(context, text);
        if (!voiceEnabled(context)) return;
        // Same chibi-tts voice as the tablet panel when the
        // bridge synthesized audio (2026-12-24 user request);
        // Android TTS is only the fallback.
        if (audioSeq > 0
                && playAudio(context, audioSeq, text)) {
            return;
        }
        speak(context, text);
    }

    private static boolean playAudio(
            Context context, long seq, String fallbackText) {
        try {
            String url = Routes.felisInboxUrl()
                    + "/audio?seq=" + seq;
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(url).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", NewsStore.UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + Pairing.bearer(context));
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(30000);
            if (conn.getResponseCode() != 200) return false;
            byte[] wav;
            try (InputStream in = conn.getInputStream()) {
                wav = NewsStore.readAll(in, 8 * 1024 * 1024);
            } finally {
                conn.disconnect();
            }
            if (!isWav(wav)) return false;
            java.io.File file = new java.io.File(
                    context.getCacheDir(),
                    "felis-voice-" + seq + ".wav");
            java.nio.file.Files.write(file.toPath(), wav);
            MediaPlayer player = new MediaPlayer();
            player.setAudioAttributes(
                    new AudioAttributes.Builder()
                            .setUsage(AudioAttributes
                                    .USAGE_ASSISTANT)
                            .setContentType(AudioAttributes
                                    .CONTENT_TYPE_SPEECH)
                            .build());
            player.setDataSource(file.getAbsolutePath());
            player.setOnCompletionListener(mp -> {
                mp.release();
                file.delete();
            });
            player.setOnErrorListener((mp, what, extra) -> {
                // Playback died after prepare: fall back to
                // Android TTS instead of staying silent.
                mp.release();
                file.delete();
                speak(context, fallbackText);
                return true;
            });
            player.prepare();
            if (player.getDuration() <= 0) {
                player.release();
                file.delete();
                return false;
            }
            player.start();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** RIFF/WAVE header check: an error body served with
     *  HTTP 200 must fall back to TTS, not to silence. */
    static boolean isWav(byte[] bytes) {
        return bytes != null && bytes.length > 44
                && bytes[0] == 'R' && bytes[1] == 'I'
                && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'A'
                && bytes[10] == 'V' && bytes[11] == 'E';
    }

    private static void notifyMessage(
            Context context, String text) {
        ensureChannel(context);
        Intent open = new Intent(context, MainActivity.class);
        open.putExtra(EXTRA_OPEN_MUSE, true);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                context, 4401, open,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(
                context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_home)
                .setContentTitle("フェリス")
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle()
                        .bigText(text))
                .addAction(replyAction(context))
                .setAutoCancel(true)
                .setGroup(GROUP_KEY)
                .setGroupAlertBehavior(
                        Notification.GROUP_ALERT_CHILDREN)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(new Notification.Builder(
                        context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_home)
                        .setContentTitle("フェリス")
                        .setContentText("新しいメッセージ")
                        .build())
                .setContentIntent(pending)
                .build();
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager != null) {
            postGroupSummary(context, manager);
            manager.notify(NOTIFICATION_ID, notification);
        }
    }

    /** Silent group summary enabling the Felis section. */
    private static void postGroupSummary(
            Context context, NotificationManager manager) {
        manager.notify(SUMMARY_ID,
                new Notification.Builder(context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_home)
                        .setContentTitle("フェリス")
                        .setContentText("新しいメッセージ")
                        .setGroup(GROUP_KEY)
                        .setGroupSummary(true)
                        .setGroupAlertBehavior(
                                Notification.GROUP_ALERT_CHILDREN)
                        .setAutoCancel(true)
                        .setVisibility(
                                Notification.VISIBILITY_PRIVATE)
                        .build());
    }

    /** Notification reply (2026-12-24 user request): type
     *  into the notification, the text goes to the cloud
     *  reply queue and the tablet bridge posts it into the
     *  main chat. The PendingIntent must be mutable for
     *  RemoteInput results to be filled in. It targets an
     *  activity, not a broadcast receiver: the receiver
     *  path silently failed to send on the real device
     *  (2026-12-25 report). */
    private static Notification.Action replyAction(
            Context context) {
        Intent reply = new Intent(
                context, FelisReplyActivity.class);
        reply.setAction(FelisReplyActivity.ACTION_REPLY);
        reply.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                context, 4402, reply,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_MUTABLE);
        RemoteInput input = new RemoteInput.Builder(
                FelisReplyActivity.KEY_REPLY_TEXT)
                .setLabel("フェリスに返信")
                .setAllowFreeFormInput(true)
                .build();
        return new Notification.Action.Builder(
                R.drawable.ic_stat_home, "返信", pending)
                .addRemoteInput(input)
                .setAllowGeneratedReplies(false)
                .build();
    }

    static void notifySending(Context context) {
        ensureChannel(context);
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager == null) return;
        postGroupSummary(context, manager);
        manager.notify(NOTIFICATION_ID,
                new Notification.Builder(context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_home)
                        .setContentTitle("フェリス")
                        .setContentText("送信中…")
                        .setGroup(GROUP_KEY)
                        .setGroupAlertBehavior(
                                Notification.GROUP_ALERT_CHILDREN)
                        .setVisibility(
                                Notification.VISIBILITY_PRIVATE)
                        .build());
    }

    static void notifySendFailed(Context context, String text) {
        notifySendFailed(context, text, "");
    }

    static void notifySendFailed(
            Context context, String text, String detail) {
        ensureChannel(context);
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager == null) return;
        postGroupSummary(context, manager);
        manager.notify(NOTIFICATION_ID,
                new Notification.Builder(context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_home)
                        .setContentTitle("フェリス")
                        .setContentText("送信できなかった"
                                + (detail.isEmpty() ? ""
                                        : " (" + detail + ")")
                                + ": " + text)
                        .addAction(replyAction(context))
                        .setGroup(GROUP_KEY)
                        .setGroupAlertBehavior(
                                Notification.GROUP_ALERT_CHILDREN)
                        .setVisibility(
                                Notification.VISIBILITY_PRIVATE)
                        .build());
    }

    /** Persist a notification reply before posting it. */
    static void enqueueReply(Context context, String text) {
        String id = "reply-" + System.currentTimeMillis()
                + "-" + (int) (Math.random() * 1_000_000);
        prefs(context).edit()
                .putString(KEY_OUTBOX_ID, id)
                .putString(KEY_OUTBOX_TEXT, text)
                .commit();
    }

    /** Post the persisted outbox reply, if any; clears it
     *  on success. Returns "" when sent or nothing queued,
     *  else the failure detail (kept for the next retry). */
    static synchronized String drainOutbox(Context context) {
        String id = prefs(context).getString(KEY_OUTBOX_ID, "");
        String text = prefs(context).getString(
                KEY_OUTBOX_TEXT, "");
        if (id.isEmpty() || text.isEmpty()) return "";
        String detail = postReplyStatus(context, id, text);
        if (detail.isEmpty()) {
            prefs(context).edit()
                    .remove(KEY_OUTBOX_ID)
                    .remove(KEY_OUTBOX_TEXT)
                    .commit();
        }
        return detail;
    }

    /** Post one typed reply; returns "" on success or a
     *  short failure detail (HTTP code / exception) so the
     *  UI can show why (2026-12-25 reply failure report:
     *  queue stayed empty with no visible reason). */
    static String postReplyStatus(Context context, String text) {
        return postReplyStatus(context,
                "reply-" + System.currentTimeMillis()
                        + "-" + (int) (Math.random() * 1_000_000),
                text);
    }

    static String postReplyStatus(
            Context context, String id, String text) {
        if (!Pairing.isPaired(context)) return "未ペアリング";
        try {
            JSONObject body = new JSONObject();
            body.put("id", id);
            body.put("text", text);
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(Routes.felisInboxUrl() + "/reply")
                            .openConnection();
            try {
                conn.setInstanceFollowRedirects(false);
                conn.setRequestMethod("POST");
                conn.setRequestProperty("User-Agent", NewsStore.UA);
                conn.setRequestProperty("Authorization",
                        "Bearer " + Pairing.bearer(context));
                conn.setRequestProperty("Content-Type",
                        "application/json");
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(15000);
                conn.setDoOutput(true);
                try (java.io.OutputStream out =
                        conn.getOutputStream()) {
                    out.write(body.toString().getBytes(
                            StandardCharsets.UTF_8));
                }
                int code = conn.getResponseCode();
                return code == 200 ? "" : "HTTP " + code;
            } finally {
                conn.disconnect();
            }
        } catch (Exception e) {
            return e.getClass().getSimpleName();
        }
    }

    static boolean postReply(Context context, String text) {
        try {
            JSONObject body = new JSONObject();
            body.put("id", "reply-" + System.currentTimeMillis()
                    + "-" + (int) (Math.random() * 1_000_000));
            body.put("text", text);
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(Routes.felisInboxUrl() + "/reply")
                            .openConnection();
            try {
                conn.setInstanceFollowRedirects(false);
                conn.setRequestMethod("POST");
                conn.setRequestProperty("User-Agent", NewsStore.UA);
                conn.setRequestProperty("Authorization",
                        "Bearer " + Pairing.bearer(context));
                conn.setRequestProperty("Content-Type",
                        "application/json");
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(15000);
                conn.setDoOutput(true);
                try (java.io.OutputStream out =
                        conn.getOutputStream()) {
                    out.write(body.toString().getBytes(
                            StandardCharsets.UTF_8));
                }
                return conn.getResponseCode() == 200;
            } finally {
                conn.disconnect();
            }
        } catch (Exception e) {
            return false;
        }
    }

    private static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "フェリス",
                NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(
                "メインチャットのフェリスの返答を受信");
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(
                Notification.VISIBILITY_PRIVATE);
        manager.createNotificationChannel(channel);
    }

    private static synchronized void speak(
            Context context, String text) {
        String spoken = spokenText(text);
        if (spoken.isEmpty()) return;
        if (tts == null) {
            tts = new TextToSpeech(
                    context.getApplicationContext(), status -> {
                        synchronized (FelisInbox.class) {
                            ttsReady = status
                                    == TextToSpeech.SUCCESS;
                            if (!ttsReady || tts == null) {
                                pendingSpeech.clear();
                                return;
                            }
                            tts.setLanguage(Locale.JAPANESE);
                            String queued;
                            while ((queued =
                                    pendingSpeech.poll())
                                    != null) {
                                tts.speak(queued,
                                        TextToSpeech.QUEUE_ADD,
                                        null, "felis-inbox");
                            }
                        }
                    });
        }
        if (ttsReady) {
            tts.speak(spoken, TextToSpeech.QUEUE_ADD, null,
                    "felis-inbox");
        } else {
            // Queue (bounded) until init completes instead
            // of dropping the utterance.
            if (pendingSpeech.size() < 8) {
                pendingSpeech.add(spoken);
            }
        }
    }

    /** Strip markdown/links so speech stays natural. */
    static String spokenText(String text) {
        String out = text
                .replaceAll("!\\[[^\\]]*\\]\\([^)]*\\)", "")
                .replaceAll("\\[([^\\]]+)\\]\\([^)]*\\)", "$1")
                .replaceAll("https?://\\S+", "")
                .replaceAll("[#>*`_~|]", "")
                .replaceAll("\\s+", " ")
                .trim();
        return out.length() > 600
                ? out.substring(0, 600) : out;
    }
}
