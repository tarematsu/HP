package com.tarematsu.news;

import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.audiofx.LoudnessEnhancer;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.function.BooleanSupplier;

/**
 * Realtime Felis reception + read-aloud only
 * (2026-12-28 user request): long-poll the cloud
 * inbox for NEW messages after the saved cursor
 * (no chat history loaded), speaks each with bundled
 *  on-device chibi-tts. No chat tab/history or notifications.
 */
final class FelisInbox {
    private static final String PREFS = "felis-inbox";
    private static final String KEY_LAST_SEQ = "lastSeq";
    static final String KEY_ENABLED = "enabled";
    static final String KEY_VOICE = "voice";
    private static final String KEY_VOICE_VOLUME_OFFSET =
            "voiceVolumeOffset";
    static final int VOICE_VOLUME_OFFSET_MIN = -10;
    static final int VOICE_VOLUME_OFFSET_MAX = 10;
    private static final String KEY_LAST_VOICE_SEQ =
            "lastVoiceSeq";
    // local-inbox-env-v1: LAN mailbox cursors are a
    // separate seq namespace from the cloud; delivered
    // ids dedupe across routes.
    private static final String KEY_LAST_SEQ_LOCAL =
            "lastSeqLocal";
    private static final String KEY_LAST_VOICE_SEQ_LOCAL =
            "lastVoiceSeqLocal";
    private static final String KEY_LOCAL_EPOCH =
            "localEpoch";
    private static final String KEY_LAST_VOICE_ERROR =
            "lastVoiceError";
    private static final String TAG = "FelisInbox";
    // Reply outbox: persisted before sending
    // so a failed/killed attempt retries with the same id
    // (cloud dedupes) from the resident poll loop. A JSON
    // queue (not a single slot) so rapid replies cannot
    // overwrite each other; the pre-1.8.219 single-slot
    // keys are migrated on read.
    private static final String KEY_OUTBOX_QUEUE = "outboxQueue";
    private static final String KEY_OUTBOX_ID = "outboxId";
    private static final String KEY_OUTBOX_TEXT = "outboxText";
    // Last queued-reply outcome for diagnostics.
    private static final String KEY_LAST_REPLY_STATUS =
            "lastReplyStatus";
    private static final String KEY_DELIVERED_IDS =
            "delivered_notif_ids";
    // muse-notif-local-v1: phone-only Muse-notification
    // read-aloud. Only body hashes (never bodies) are kept
    // for cross-route dedupe.
    private static final String KEY_MUSE_NOTIF =
            "museNotifLocal";
    private static final String KEY_MUSE_NOTIF_DIAG =
            "museNotifDiag";
    private static final String KEY_SPOKEN_HASHES =
            "spokenHashes";
    private static volatile long localNotifSpokenAt;

    static void recordReplyStatus(Context context,
            String status) {
        prefs(context).edit().putString(
                KEY_LAST_REPLY_STATUS, status).apply();
    }

    static String lastReplyStatus(Context context) {
        return prefs(context).getString(
                KEY_LAST_REPLY_STATUS, "");
    }

 
    static final String CHANNEL_ID = "felis-inbox";
    static final int NOTIFICATION_ID = 4400;
    static final int SUMMARY_ID = 4399;
    private static final long POLL_MS = 1_000;
    // XXX tab open: no automatic speech at all
    // (2026-12-26 user request). Set by MainActivity
    // on XXX entry/exit; volatile, read on poll thread.
    private static volatile boolean xxxOpen;

    static boolean isXxxOpen() {
        return xxxOpen;
    }

    static void setXxxOpen(boolean open) {
        xxxOpen = open;
        // Entering XXX also abandons whatever is
        // playing/queued right now.
        if (open) interruptVoice();
    }
    // tts-stale-drop-v1: 60s of silence after one poll
    // failure turned into a late batch read aloud; recover
    // in 10s, and anything still stale then is discarded
    // by voiceFresh below instead of spoken.
    private static final long BACKOFF_MS = 10_000;

    private FelisInbox() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(
                PREFS, Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context) {
        return prefs(context).getBoolean(KEY_ENABLED, true);
    }

    /** Raw user setting, gate-free: the settings toggle
     *  displays and flips this. (2027-01-02 report: the
     *  toggle showed/flipped the gated voiceEnabled(),
     *  so on 4G it was OFF-fixed and unchangeable.) */
    static boolean voicePrefEnabled(Context context) {
        return prefs(context).getBoolean(KEY_VOICE, true);
    }

    static boolean voiceEnabled(Context context) {
        // Automatic read-aloud is Wi-Fi only: a trusted
        // SSID once one is registered, any Wi-Fi before
        // that, never mobile data (2026-12-27 report:
        // voice heard on 4G). The settings voice test
        // is manual and exempt.
        return !xxxOpen
                && voicePrefEnabled(context)
                && TrustedWifi.speechAllowed(context);
    }

    static void setEnabled(Context context, boolean value) {
        prefs(context).edit().putBoolean(KEY_ENABLED, value)
                .apply();
    }

    /** Main thread: read-aloud playing or queued. */
    static boolean voiceBusy() {
        return voicePlaying || currentPlayer != null
                || !voiceQueue.isEmpty();
    }

    static boolean museNotifEnabled(Context context) {
        return prefs(context).getBoolean(KEY_MUSE_NOTIF, true);
    }

    static void setMuseNotifEnabled(Context context,
            boolean value) {
        prefs(context).edit()
                .putBoolean(KEY_MUSE_NOTIF, value).apply();
    }

    /** Diagnostics without the body: length/source/result
     *  plus time, shown in settings so the user can see
     *  whether Muse notifications carry a full body. */
    static void recordMuseNotifDiag(Context context,
            String diag) {
        String stamp = new java.text.SimpleDateFormat(
                "HH:mm:ss", java.util.Locale.US).format(
                new java.util.Date());
        prefs(context).edit().putString(KEY_MUSE_NOTIF_DIAG,
                stamp + " " + diag).apply();
    }

    static String museNotifDiag(Context context) {
        return prefs(context).getString(
                KEY_MUSE_NOTIF_DIAG, "");
    }

    static String textHash(String text) {
        try {
            byte[] digest = java.security.MessageDigest
                    .getInstance("SHA-256").digest(
                    text.getBytes(
                            StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder();
            for (int i = 0; i < 8; i++) {
                out.append(String.format(
                        java.util.Locale.US, "%02x",
                        digest[i]));
            }
            return out.toString();
        } catch (Exception e) {
            return Integer.toHexString(text.hashCode());
        }
    }

    /** Cross-route dedupe, consume-once: returns true when
     *  the other route already spoke this exact text (the
     *  entry is consumed, so a legit repeat later still
     *  speaks). Otherwise records this route and returns
     *  false. Entries expire after 10 minutes. */
    static synchronized boolean consumeSpokenHash(
            Context context, String hash, String source) {
        long now = System.currentTimeMillis();
        String raw = prefs(context).getString(
                KEY_SPOKEN_HASHES, "");
        StringBuilder kept = new StringBuilder();
        boolean consumed = false;
        for (String line : raw.split("\n")) {
            String[] p = line.split("\\|");
            if (p.length != 3) continue;
            long expiry;
            try {
                expiry = Long.parseLong(p[1]);
            } catch (Exception e) {
                continue;
            }
            if (expiry <= now) continue;
            if (!consumed && p[0].equals(hash)
                    && !p[2].equals(source)) {
                consumed = true;
                continue;
            }
            if (p[0].equals(hash)
                    && p[2].equals(source)) continue;
            if (kept.length() > 0) kept.append("\n");
            kept.append(line);
        }
        if (!consumed) {
            if (kept.length() > 0) kept.append("\n");
            kept.append(hash).append("|")
                    .append(now + 600_000L).append("|")
                    .append(source);
        }
        prefs(context).edit().putString(KEY_SPOKEN_HASHES,
                kept.toString()).apply();
        return consumed;
    }

    /** muse-notif-local-v1 entry: Muse app notification
     *  body -> existing read-aloud. Same gates as the
     *  cloud route (enabled, voice, trusted Wi-Fi, XXX,
     *  90s freshness). Returns a diagnostic result word. */
    static String deliverLocalNotification(Context context,
            String rawText, long postTime) {
        if (!enabled(context) || !museNotifEnabled(context)) {
            return "skip-disabled";
        }
        String text = displayText(rawText);
        if (text.isEmpty() || isAudioOnly(rawText)) {
            return "skip-empty";
        }
        long ts = postTime > 0 ? postTime
                : System.currentTimeMillis();
        if (!voiceFresh(ts, System.currentTimeMillis())) {
            return "skip-stale";
        }
        if (!voiceEnabled(context)) return "skip-voice-gate";
        // Cloud/LAN stream already speaking: let that route
        // finish; its final text dedupes against this one.
        if (voiceBusy()) return "skip-voice-busy";
        String hash = textHash(text);
        if (consumeSpokenHash(context, hash, "local")) {
            return "skip-duplicate";
        }
        localNotifSpokenAt = System.currentTimeMillis();
        speakFinalText(context, "muse-notif-" + hash
                + "-" + ts, text, true, ts);
        return "spoken";
    }

    static void setVoiceEnabled(Context context, boolean value) {
        prefs(context).edit().putBoolean(KEY_VOICE, value)
                .apply();
    }

    static int clampVoiceVolumeOffset(int value) {
        return Math.max(VOICE_VOLUME_OFFSET_MIN,
                Math.min(VOICE_VOLUME_OFFSET_MAX, value));
    }

    static double voiceOffsetDb(int offset) {
        return clampVoiceVolumeOffset(offset) * 2.0;
    }

    static float voiceOffsetGain(int offset) {
        return (float) Math.pow(10.0,
                voiceOffsetDb(offset) / 20.0);
    }

    static int voiceVolumeOffset(Context context) {
        return clampVoiceVolumeOffset(prefs(context).getInt(
                KEY_VOICE_VOLUME_OFFSET, 0));
    }

    static void setVoiceVolumeOffset(Context context, int value) {
        int offset = clampVoiceVolumeOffset(value);
        prefs(context).edit().putInt(KEY_VOICE_VOLUME_OFFSET,
                offset).apply();
        Runnable apply = () -> {
            MediaPlayer player = currentPlayer;
            if (player != null) applyVoiceVolume(player, offset);
        };
        if (Looper.myLooper() == Looper.getMainLooper()) {
            apply.run();
        } else {
            MAIN.post(apply);
        }
    }

    /** Poll loop; run on its own thread from the resident
     *  service. Returns when keepRunning goes false. */
    static void pollLoop(Context context,
            BooleanSupplier keepRunning) {
        clearLegacyChatNotifications(context);
        while (keepRunning.getAsBoolean()) {
            long waitMs = POLL_MS;
            try {
                if (Pairing.isPaired(context)
                        && enabled(context)) {
                    pollOnce(context);
                }
                if (Pairing.isPaired(context)) {
                    drainOutbox(context);
                }
            } catch (Throwable e) {
                // An Error must not kill the poll thread and
                // silently end reception + read-aloud.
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
     *  stopping. Also drains the reply outbox: without
     *  this, a reply queued while the process was dead
     *  waited for the next app open (2026-12-25 report).
     *  No-op while unpaired; reception stays gated on
     *  the enabled toggle, reply sending does not. */
    static void checkOnce(Context context) {
        clearLegacyChatNotifications(context);
        try {
            if (Pairing.isPaired(context)) {
                if (enabled(context)) {
                    pollOnce(context, 0);
                }
                drainOutbox(context);
            }
        } catch (Exception ignored) {
        }
    }

    // load-reduction-v1: Wi-Fi holds the long-poll 50s
    // (~71 wakeups/hour instead of ~138 at 25s+1s sleep);
    // cellular keeps 25s, since carrier NAT idle drops
    // would otherwise become 60s-backoff cycles.
    static int pollWaitSeconds(boolean cellular) {
        return cellular ? 25 : 50;
    }

    // tts-stale-drop-v1: read-aloud is realtime only. A
    // message/chunk whose ts is older than this when it
    // reaches the phone (poll failure + backoff, fallback
    // job, process restart) is too late; the
    // voice is discarded, never read late. Missing ts
    // (legacy payload) cannot prove staleness and plays;
    // small future skew (tablet/server clock) plays too.
    static final long VOICE_FRESH_MS = 90_000;
    // notif-fresh-drop-v1 (2026-12-30 user request):
    // delayed messages arrived in a batch. Anything
    // outside the realtime window is abandoned entirely
    // instead of being read aloud late. The cursor
    // still advances and the id is marked delivered,
    // so neither route can resurrect it. History /
    // archive keep the text; realtime voice is skipped.
    // Missing ts cannot prove freshness
    // and is abandoned too (every current producer
    // stamps ts; continuation updates it).
    static final long NOTIF_FRESH_MS = 180_000;

    static boolean notificationFresh(long ts, long now) {
        return ts > 0 && now - ts <= NOTIF_FRESH_MS;
    }

    static boolean voiceFresh(long ts, long now) {
        if (ts <= 0) return false;
        long age = now - ts;
        return age <= VOICE_FRESH_MS && age >= -30_000;
    }

    private static int cloudCheckCounter;

    /** Remove Felis chat notices and their old channel; other
     *  app notifications are unaffected. */
    private static void clearLegacyChatNotifications(
            Context context) {
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager == null) return;
        manager.cancel(NOTIFICATION_ID);
        manager.cancel(SUMMARY_ID);
        manager.deleteNotificationChannel(CHANNEL_ID);
        prefs(context).edit()
                .remove("lastNotifText")
                .remove("last_notif_stamp")
                .remove("pending_notif_stamp")
                .remove("pending_notif_stamp_at")
                .remove("pending_notif_image")
                .remove("pending_notif_window")
                .remove("last_notif_id")
                .remove("lastNotifAt")
                .apply();
    }

    private static void pollOnce(Context context)
            throws Exception {
        // Load the chibi model ahead of the first
        // chunk while speech is allowed here, so the
        // first sentence does not pay model load inside
        // its freshness window. Cheap no-op otherwise.
        if (voiceEnabled(context)) {
            ChibiTts.maybeWarmUp(context);
        }
        pollOnce(context, pollWaitSeconds(
                TrustedWifi.isActiveCellular(context)));
    }

    private static void pollOnce(Context context,
            int waitSeconds) throws Exception {
        // local-inbox-env-v1 poll: at home (trusted
        // Wi-Fi) the tablet bridge LAN mailbox is the
        // route; any LAN failure falls back to the
        // cloud long-poll in the same cycle. Outside
        // home Wi-Fi: cloud only, as before.
        if (LocalDirect.eligible(context)) {
            try {
                boolean epochReset = pollOnceRouted(
                        context, waitSeconds, true);
                // sync-strict-v1: LAN success must not
                // strand cloud-only rows forever. On
                // epoch reset, and every ~10th cycle,
                // also drain the cloud mailbox (short
                // wait); delivered-id dedupe makes the
                // overlap harmless.
                cloudCheckCounter++;
                if (epochReset
                        || cloudCheckCounter % 10 == 0) {
                    try {
                        pollOnceRouted(context, 0, false);
                    } catch (Exception ignored) {
                    }
                }
                return;
            } catch (Exception e) {
                LocalDirect.markDown();
            }
        }
        pollOnceRouted(context, waitSeconds, false);
    }

    private static boolean pollOnceRouted(Context context,
            int waitSeconds, boolean local)
            throws Exception {
        String seqKey = local ? KEY_LAST_SEQ_LOCAL
                : KEY_LAST_SEQ;
        String voiceSeqKey = local
                ? KEY_LAST_VOICE_SEQ_LOCAL
                : KEY_LAST_VOICE_SEQ;
        long lastSeq = prefs(context).getLong(seqKey, -1);
        long lastVoiceSeq = prefs(context).getLong(
                voiceSeqKey, -1);
        String query = "?after=" + Math.max(0, lastSeq)
                + "&vafter=" + Math.max(0, lastVoiceSeq)
                + "&wait=" + waitSeconds;
        JSONObject result;
        if (local) {
            byte[] bytes = LocalDirect.request(context,
                    "GET", "/v1/felis-inbox" + query, null,
                    2 * 1024 * 1024,
                    (waitSeconds + 15) * 1000);
            result = new JSONObject(new String(bytes,
                    StandardCharsets.UTF_8));
        } else {
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(Routes.felisInboxUrl() + query)
                            .openConnection();
            try {
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("User-Agent",
                        NewsStore.UA);
                conn.setRequestProperty("Authorization",
                        "Bearer "
                                + Pairing.bearer(context));
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(
                        (waitSeconds + 15) * 1000);
                if (conn.getResponseCode() != 200) {
                    throw new IllegalStateException(
                            "inbox HTTP "
                                    + conn.getResponseCode());
                }
                String json;
                try (InputStream in =
                             conn.getInputStream()) {
                    json = new String(
                            NewsStore.readAll(in,
                                    2 * 1024 * 1024),
                            StandardCharsets.UTF_8);
                }
                result = new JSONObject(json);
            } finally {
                conn.disconnect();
            }
        }
        long seq = result.optLong("seq", 0);
        long voiceSeq = result.optLong("voiceSeq", 0);
        if (local) {
            // Bridge mailbox wiped/rebuilt: reset to the
            // tip instead of replaying or wedging on a
            // cursor past the end. The cloud cursor is
            // untouched, so anything missed still lands
            // via the cloud route.
            String epoch = result.optString("epoch", "");
            String known = prefs(context).getString(
                    KEY_LOCAL_EPOCH, "");
            if (!epoch.isEmpty() && !epoch.equals(known)) {
                prefs(context).edit()
                        .putString(KEY_LOCAL_EPOCH, epoch)
                        .putLong(seqKey, seq)
                        .putLong(voiceSeqKey, voiceSeq)
                        .apply();
                return true;
            }
        }
        if (lastSeq < 0) {
            // First run: do not replay history.
            prefs(context).edit()
                    .putLong(seqKey, seq)
                    .putLong(voiceSeqKey, voiceSeq)
                    .apply();
            return false;
        }
        if (lastVoiceSeq < 0 && result.has("voiceSeq")) {
            prefs(context).edit().putLong(
                    voiceSeqKey, voiceSeq).apply();
            lastVoiceSeq = voiceSeq;
        }
        // Streaming voice chunks first: sentences
        // synthesized during generation start playing
        // before the final text lands; the final then
        // merges via its chunk total.
        JSONArray voice = result.optJSONArray("voice");
        long maxVoiceSeq = lastVoiceSeq;
        if (voice != null) {
            // tts-stale-drop-v1: a recovered poll can carry
            // chunks for several replies; latest wins, the
            // rest are discarded without downloading.
            long now = System.currentTimeMillis();
            String liveStreamId;
            synchronized (FelisInbox.class) {
                liveStreamId = streamId;
            }
            String lastChunkId = "";
            for (int i = 0; i < voice.length(); i++) {
                JSONObject chunk = voice.optJSONObject(i);
                if (chunk != null && voiceFresh(
                        chunk.optLong("ts", 0), now)
                        && (!seenDelivered(context,
                                chunk.optString("id", ""))
                            || chunk.optString("id", "")
                                    .equals(liveStreamId))) {
                    lastChunkId = chunk.optString("id", "");
                }
            }
            for (int i = 0; i < voice.length(); i++) {
                JSONObject chunk = voice.optJSONObject(i);
                if (chunk == null) continue;
                maxVoiceSeq = Math.max(maxVoiceSeq,
                        chunk.optLong("vseq", 0));
                boolean speak = voiceFresh(
                        chunk.optLong("ts", 0), now)
                        && lastChunkId.equals(
                                chunk.optString("id", ""));
                handleVoiceChunk(context, chunk, local,
                        speak);
            }
        }
        if (maxVoiceSeq != lastVoiceSeq) {
            prefs(context).edit().putLong(
                    voiceSeqKey, maxVoiceSeq).apply();
        }
        JSONArray messages = result.optJSONArray("messages");
        long maxSeq = lastSeq;
        // tts-stale-drop-v1: in a recovered batch only the
        // last fresh speakable message reads aloud; older
        // earlier rows skip speech instead of each
        // interrupting the previous clip in turn.
        int lastSpeakable = -1;
        if (messages != null) {
            long now = System.currentTimeMillis();
            for (int i = 0; i < messages.length(); i++) {
                JSONObject m = messages.optJSONObject(i);
                if (m == null) continue;
                if (m.optInt("voiceChunks", 0) > 0
                        && !m.optString("text", "").isEmpty()
                        && !seenDelivered(context,
                                m.optString("id", ""))
                        && !m.optBoolean("renotify", false)
                        && voiceFresh(m.optLong("ts", 0), now)
                        && !"sakura".equals(
                                m.optString("speaker"))
                        && !"alt-sakura".equals(
                                m.optString("speaker"))) {
                    lastSpeakable = i;
                }
            }
        }
        if (messages != null) {
            for (int i = 0; i < messages.length(); i++) {
                JSONObject message =
                        messages.optJSONObject(i);
                if (message == null) continue;
                maxSeq = Math.max(maxSeq,
                        message.optLong("seq", 0));
                String text = message.optString("text", "");
                if (!text.isEmpty()
                        && !notificationFresh(
                                message.optLong("ts", 0),
                                System.currentTimeMillis())) {
                    // notif-fresh-drop-v1: abandoned.
                    // Mark delivered so the other route
                    // (LAN/cloud) cannot resurrect it;
                    // maxSeq above advances the cursor.
                    markDelivered(context,
                            message.optString("id", ""));
                } else if (!text.isEmpty()) {
                    if (!"sakura".equals(message
                                    .optString("speaker"))
                            && !"alt-sakura".equals(message
                                    .optString("speaker"))) {
                        String mid = message.optString(
                                "id", "");
                        boolean renotify = message
                                .optBoolean("renotify",
                                        false);
                        if (renotify
                                && seenDelivered(
                                        context, mid)) {
                            // The row was already read;
                            // advance the cursor silently.
                        } else if (!renotify
                                && !mid.isEmpty()
                                && seenDelivered(
                                        context, mid)) {
                            // Same message already
                            // delivered via the other
                            // route (LAN/cloud): advance
                            // the cursor only.
                        } else {
                            boolean speak = voiceFresh(
                                    message.optLong("ts", 0),
                                    System.currentTimeMillis())
                                    && i >= lastSpeakable;
                            deliver(context, mid, text,
                                    message.optInt(
                                            "voiceChunks", 0),
                                    routeForSpeaker(
                                            message.optString(
                                                    "speaker")),
                                    local, speak,
                                    message.optLong("ts", 0));
                            markDelivered(context, mid);
                        }
                    }
                }
            }
        }
        if (maxSeq != lastSeq) {
            prefs(context).edit()
                    .putLong(seqKey, maxSeq).apply();
        }
        return false;
    }



    /** Reply destination for queued replies: Workers AI
     *  messages (irregular chatter) reply to Workers AI,
     *  everything else to the main chat (2026-12-29). */
    static String routeForSpeaker(String speaker) {
        return "workers".equals(speaker)
                || "alt-workers".equals(speaker)
                ? "workers" : "main";
    }

    /** Last delivered message ids (bounded), so a cloud
     *  renotify of an already-heard reply does not re-read,
     *  while a renotify whose original never reached the
     *  phone is treated as a fresh delivery. Persisted: survives restart. */
    static boolean seenDelivered(Context context,
            String id) {
        if (id == null || id.isEmpty()) return false;
        String ids = prefs(context).getString(
                KEY_DELIVERED_IDS, "");
        for (String one : ids.split("\n")) {
            if (one.equals(id)) return true;
        }
        return false;
    }

    private static void markDelivered(Context context,
            String id) {
        if (id == null || id.isEmpty()
                || seenDelivered(context, id)) return;
        String ids = prefs(context).getString(
                KEY_DELIVERED_IDS, "");
        String[] parts = ids.isEmpty()
                ? new String[0] : ids.split("\n");
        StringBuilder out = new StringBuilder(id);
        // sync-strict-v1: keep 64 ids so a route-switch
        // backlog never re-notifies/re-reads old rows.
        for (int i = 0; i < parts.length && i < 63; i++) {
            out.append("\n").append(parts[i]);
        }
        prefs(context).edit()
                .putString(KEY_DELIVERED_IDS, out.toString())
                .commit();
    }

    private static void deliver(Context context, String id,
            String rawText, int voiceChunks) {
        deliver(context, id, rawText, voiceChunks,
                "main", false);
    }

    private static void deliver(Context context, String id,
            String rawText, int voiceChunks,
            String route) {
        deliver(context, id, rawText, voiceChunks,
                route, false);
    }

    private static void deliver(Context context, String id,
            String rawText, int voiceChunks,
            String route, boolean localAudio) {
        deliver(context, id, rawText, voiceChunks,
                route, localAudio, true, 0);
    }

    private static void deliver(Context context, String id,
            String rawText, int voiceChunks,
            String route, boolean localAudio, boolean speak,
            long ts) {
        if (isAudioOnly(rawText)) return;
        String text = displayText(rawText);
        // A stream that started fresh keeps playing even
        // if its final lands late; merge before the stale
        // gate. Stale/superseded rows never interrupt a
        // fresh clip.
        if (voiceChunks > 0 && mergeStreamedVoice(
                id, voiceChunks)) {
            return;
        }
        if (!speak || !voiceEnabled(context)) return;
        // muse-notif-local-v1: already read aloud from the
        // Muse app notification on this phone.
        if (consumeSpokenHash(context, textHash(text),
                "cloud")) {
            return;
        }
        // chibi voice: chunks missed entirely (app
        // off / route switch) still read aloud: split
        // the final text here and synthesize each piece
        // on device, same stream queue as bridge chunks.
        speakFinalText(context, id, text, localAudio, ts);
    }

    /** Final-text read-aloud when no bridge chunk
     *  stream is live: sentence-split locally (bridge
     *  chunks remain the primary path) and feed the
     *  same ordered chibi stream. */
    private static void speakFinalText(Context context,
            String id, String text, boolean local,
            long ts) {
        java.util.List<String> pieces =
                splitSpoken(text);
        for (int i = 0; i < pieces.size(); i++) {
            try {
                JSONObject chunk = new JSONObject()
                        .put("id", id).put("idx", i)
                        .put("text", pieces.get(i))
                        .put("ts", ts > 0 ? ts
                                : System.currentTimeMillis());
                handleVoiceChunk(context, chunk, local,
                        true);
            } catch (Exception ignored) {
                return;
            }
        }
        if (pieces.isEmpty()) interruptVoice();
    }

    /** Sentence pieces for final-text synthesis:
     *  split on sentence ends, cap each piece so one
     *  synthesis never runs away. */
    static java.util.List<String> splitSpoken(
            String text) {
        java.util.List<String> out =
                new java.util.ArrayList<>();
        String rest = text == null ? "" : text.trim();
        while (!rest.isEmpty()) {
            int cut = -1;
            for (int i = 0; i < rest.length()
                    && i < 160; i++) {
                char c = rest.charAt(i);
                if (c == '。' || c == '！' || c == '？'
                        || c == '\n') {
                    cut = i + 1;
                    break;
                }
            }
            if (cut < 0) {
                cut = Math.min(160, rest.length());
            }
            String piece = rest.substring(0, cut).trim();
            if (!piece.isEmpty()) out.add(piece);
            rest = rest.substring(cut).trim();
        }
        return out;
    }

    static boolean isAudioOnly(String raw) {
        if (raw == null || !displayText(raw).isEmpty()) {
            return false;
        }
        return raw.contains("[audio:")
                || raw.matches("(?s).*\\.(mp3|wav|ogg|m4a|aac|flac)\\b.*");
    }

    static String displayText(String raw) {
        String text = raw == null ? "" : raw;
        boolean image = text.contains("[image:")
                || text.matches("(?s).*\\.(png|jpe?g|gif|webp)\\b.*");
        boolean video = text.contains("[video:")
                || text.matches("(?s).*\\.(mp4|webm|mov|m4v)\\b.*");
        boolean file = text.contains("[file:")
                || text.contains("[document:");
        text = text.replaceAll(
                        "\\[(image|video|audio|file|document)"
                                + ":[^\\]]*\\]", "")
                .replaceAll("!\\[[^\\]]*\\]\\([^)]*\\)", "")
                .replaceAll("\\[([^\\]]+)\\]"
                        + "\\((?:https?|sandbox)://[^)]*\\)",
                        "$1")
                .replaceAll("sandbox://[^\\s<>\")）]+", "")
                .replaceAll("\\[\\[felis-options:.*?\\]\\]", "")
                .replaceAll("\\[\\[hatch_widget:[^\\]]+\\]\\]", "")
                .replaceAll("\\n{3,}", "\n\n")
                .trim();
        if (!text.isEmpty()) return text;
        if (image) return "画像が届いたよ";
        if (video) return "動画が届いたよ";
        if (file) return "ファイルが届いたよ";
        return "";
    }

    // Chibi playback queue. Synthesis runs on the
    // voice executor, play on the main Looper as
    // USAGE_MEDIA speech with transient audio focus.
    // Latest wins (2026-12-25 user request): a new
    // message abandons the clip playing and anything
    // queued, and reads the new one instead of waiting
    // its turn. Playback/download failure is a silent
    // skip; there is no platform-TTS fallback
    // (2026-12-26 user request).
    private static final Handler MAIN =
            new Handler(Looper.getMainLooper());
    private static final java.util.ArrayDeque<Runnable>
            voiceQueue = new java.util.ArrayDeque<>();
    private static boolean voicePlaying;
    // Rooted player (2026-12-25 bug check): the player was
    // a local variable whose listeners captured it in an
    // unrooted cycle, so GC could release it mid-clip;
    // neither completion nor error fired, voicePlaying
    // stayed true forever, and every later clip (voice
    // test included) queued behind the wedge in silence.
    private static MediaPlayer currentPlayer;
    private static LoudnessEnhancer currentEnhancer;
    // Cleanup of the clip now playing (main thread only),
    // so a new message can abandon it mid-playback.
    private static Runnable currentDone;
    private static final java.util.Set<Runnable> activeDone =
            java.util.Collections.newSetFromMap(
                    new java.util.IdentityHashMap<>());
    // Bumped on every new utterance; a download that
    // finishes after a newer message arrived is stale
    // and must not play over it.
    private static volatile int voiceGeneration;
    // Streaming voice state (2026-12-25): one message
    // streams at a time; chunks play strictly in idx
    // order, out-of-order arrivals wait in streamPending,
    // and a chunk for a different id is a new message --
    // it abandons the current stream exactly like the
    // latest-wins interrupt for whole clips.
    private static String streamId = "";
    private static int streamGen;
    private static int streamNextIdx;
    private static int streamTotal = -1;
    private static final java.util.TreeMap<Integer, Runnable>
            streamPending = new java.util.TreeMap<>();
    // Idxs accepted for the live stream, including ones
    // still synthesizing/downloading off the poll thread
    // (chibi path): duplicates must drop even before
    // their play runnable reaches streamPending.
    private static final java.util.TreeSet<Integer>
            streamSeen = new java.util.TreeSet<>();
    // On-device chibi synthesis runs here, never on
    // the poll thread: one
    // sentence at a time, in arrival order, so sentence
    // N+1 synthesizes while N plays (pipeline) and the
    // order queue below still decides playback.
    private static final java.util.concurrent.ExecutorService
            chibiExecutor =
            java.util.concurrent.Executors
                    .newSingleThreadExecutor(r -> {
                        Thread t = new Thread(r,
                                "chibi-voice");
                        t.setDaemon(true);
                        return t;
                    });
    // tts-stale-drop-v1: idxs discarded as stale; the
    // drain must step over them or every later chunk of
    // the stream wedges behind the gap forever.
    private static final java.util.TreeSet<Integer>
            streamSkipped = new java.util.TreeSet<>();
    // Last interrupted stream id: its late chunks are
    // superseded and must not restart as a new stream.
    private static String streamDeadId = "";

    /** Pure ordering core, unit-tested: given the next
     *  expected idx and the pending idx set, which idxs
     *  may play now, in order? */
    static java.util.List<Integer> streamDrainOrder(
            int nextIdx, java.util.Set<Integer> pending) {
        java.util.List<Integer> out =
                new java.util.ArrayList<>();
        int idx = nextIdx;
        while (pending.contains(idx)) {
            out.add(idx);
            idx++;
        }
        return out;
    }

    private static void handleVoiceChunk(
            Context context, JSONObject chunk,
            boolean localAudio, boolean speak) {
        String id = chunk.optString("id", "");
        int idx = chunk.optInt("idx", -1);
        String text = chunk.optString("text", "");
        if (id.isEmpty() || idx < 0 || text.isEmpty()) return;
        if (!speak) {
            // Stale/superseded chunk: discard without
            // interrupting whatever is playing; step the
            // live stream over the gap if it is ours.
            skipStreamChunk(id, idx);
            return;
        }
        // muse-notif-local-v1: bridge chunks for the same
        // reply landing right after a phone-local read must
        // not restart it. 15s window; the final text still
        // arrives via deliver() and dedupes by hash.
        if (!id.startsWith("muse-notif-")
                && System.currentTimeMillis()
                        - localNotifSpokenAt < 15_000L) {
            skipStreamChunk(id, idx);
            return;
        }
        if (!voiceEnabled(context)) {
            // Voice off / XXX / off Wi-Fi mid-stream: clear
            // the stream instead of leaving an idx gap that
            // wedges the next reply.
            interruptVoice();
            synchronized (FelisInbox.class) {
                streamDeadId = id;
            }
            return;
        }
        synchronized (FelisInbox.class) {
            if (id.equals(streamDeadId)
                    && !id.equals(streamId)) {
                return;  // superseded stream, late chunk
            }
        }
        // local-inbox-env-v1: chunks redelivered via the
        // other route after the final already landed
        // must not re-read the reply. A continuation of
        // the live stream (same streamId) still plays.
        synchronized (FelisInbox.class) {
            if (!id.equals(streamId)
                    && seenDelivered(context, id)) {
                return;
            }
        }
        final int gen;
        synchronized (FelisInbox.class) {
            if (!id.equals(streamId)) {
                // New message: abandon whatever is playing
                // or queued, same as a whole-clip arrival.
                gen = interruptVoice();
                streamId = id;
                streamGen = gen;
                streamNextIdx = 0;
                streamTotal = -1;
                streamPending.clear();
                streamSkipped.clear();
                streamSeen.clear();
            } else {
                gen = streamGen;
            }
            if (idx < streamNextIdx
                    || streamSeen.contains(idx)) {
                return;  // duplicate / already played
            }
            streamSeen.add(idx);
        }
        long vseq = chunk.optLong("vseq", 0);
        long ts = chunk.optLong("ts", 0);
        Context app = context.getApplicationContext();
        if (!ChibiTts.cleanSpoken(text).isEmpty()
                && ChibiTts.available(context)) {
            chibiExecutor.execute(() -> resolveChibiChunk(
                    app, id, idx, gen, vseq, ts, text));
        } else {
            registerStreamPlay(app, id, idx, gen, vseq,
                    null);
        }
    }
    /**
     * Chibi chunk resolution on the voice executor:
     * on-device synthesis only; failure/timeout/stale
     * is a silent in-order skip.
     */
    private static void resolveChibiChunk(Context app,
            String id, int idx, int gen, long vseq, long ts,
            String text) {
        if (gen != voiceGeneration) return;  // superseded
        long deadline = ts + VOICE_FRESH_MS;
        java.io.File file =
                ChibiTts.synthesize(app, text, deadline);
        // Synthesis that dragged past the freshness
        // window is discarded, not read late.
        if (file != null && !voiceFresh(ts,
                System.currentTimeMillis())) {
            file.delete();
            file = null;
        }
        registerStreamPlay(app, id, idx, gen, vseq, file);
    }
    /** Put one resolved chunk (file, or null = silent
     *  skip) into the ordered stream queue. */
    private static void registerStreamPlay(Context app,
            String id, int idx, int gen, long vseq,
            java.io.File file) {
        Runnable play = () -> {
            if (gen != voiceGeneration) {
                if (file != null) file.delete();
                runNextVoice();
                return;
            }
            if (file != null) {
                playVoiceNow(app, vseq, file, gen);
            } else {
                // Synthesis failed (or went stale)
                // for this sentence: skip it silently, in
                // order, and move on to the next chunk.
                runNextVoice();
            }
        };
        java.util.List<Runnable> ready;
        synchronized (FelisInbox.class) {
            if (gen != streamGen || !id.equals(streamId)) {
                if (file != null) file.delete();
                return;  // superseded while resolving
            }
            streamPending.put(idx, play);
            ready = collectReadyLocked();
        }
        for (Runnable runnable : ready) {
            enqueueStreamVoice(runnable, gen);
        }
    }

    /** Caller holds FelisInbox.class: contiguous ready
     *  chunks from streamNextIdx, stepping over skipped
     *  (stale-discarded) idxs. */
    private static java.util.List<Runnable>
            collectReadyLocked() {
        java.util.List<Runnable> ready =
                new java.util.ArrayList<>();
        for (;;) {
            if (streamSkipped.remove(streamNextIdx)) {
                streamNextIdx++;
            } else if (streamPending.containsKey(
                    streamNextIdx)) {
                ready.add(streamPending.remove(
                        streamNextIdx));
                streamNextIdx++;
            } else {
                return ready;
            }
        }
    }

    /** Discard one chunk idx of the live stream (stale
     *  arrival) and drain whatever was waiting behind it. */
    private static void skipStreamChunk(String id, int idx) {
        java.util.List<Runnable> ready;
        int gen;
        synchronized (FelisInbox.class) {
            if (!id.equals(streamId)
                    || idx < streamNextIdx
                    || streamSeen.contains(idx)) {
                return;
            }
            streamSeen.add(idx);
            streamSkipped.add(idx);
            gen = streamGen;
            ready = collectReadyLocked();
        }
        for (Runnable runnable : ready) {
            enqueueStreamVoice(runnable, gen);
        }
    }

    /** Final text arrived: if its chunks are the stream
     *  we are playing, record the total and merge (no
     *  re-read). False = chunks were missed entirely
     *  (app off / voice toggled), caller uses the
     *  whole-clip path instead. */
    private static boolean mergeStreamedVoice(
            String id, int voiceChunks) {
        synchronized (FelisInbox.class) {
            if (!id.isEmpty() && id.equals(streamId)) {
                streamTotal = voiceChunks;
                return true;
            }
            return false;
        }
    }

    private static void enqueueStreamVoice(
            Runnable play, int gen) {
        MAIN.post(() -> {
            if (gen != voiceGeneration) return;
            synchronized (voiceQueue) {
                if (voicePlaying) {
                    voiceQueue.add(play);
                    return;
                }
                voicePlaying = true;
            }
            play.run();
        });
    }

    /** Abandon current/queued speech for a newer message.
     *  Returns the generation the caller now owns. The
     *  player stop is posted to the main Looper (where
     *  playback callbacks live); callers enqueue their
     *  own clip after this, so FIFO order on MAIN stops
     *  the old clip before the new one starts. */
    private static int interruptVoice() {
        int gen;
        synchronized (FelisInbox.class) {
            gen = ++voiceGeneration;
            // No stale stream may merge into, or wedge,
            // the next reply after an interrupt.
            if (!streamId.isEmpty()) {
                streamDeadId = streamId;
            }
            streamId = "";
            streamGen = gen;
            streamNextIdx = 0;
            streamTotal = -1;
            streamPending.clear();
            streamSkipped.clear();
            streamSeen.clear();
        }
        // Discard an in-flight chibi synthesis for the
        // abandoned stream; idle worker stays resident.
        ChibiTts.abandonInFlight();
        MAIN.post(() -> {
            synchronized (voiceQueue) {
                voiceQueue.clear();
            }
            stopActiveVoice();
        });
        return gen;
    }





 
    /** Main thread only. */
 
    /** Main thread only: stop every active clip (Felis
     *  Each cleanup advances the queue. */
    private static void stopActiveVoice() {
        currentDone = null;
        for (Runnable done :
                new java.util.ArrayList<>(activeDone)) {
            done.run();
        }
    }


    private static void enqueueVoice(Context context, long seq,
            java.io.File file, int gen, boolean manual) {
        if (gen != voiceGeneration) {
            file.delete();
            return;
        }
        // Latest wins even if the interrupt post has not
        // run yet: drop queued clips and stop the current
        // one synchronously (we are on the main Looper).
        synchronized (voiceQueue) {
            voiceQueue.clear();
            voicePlaying = true;
        }
        stopActiveVoice();
        synchronized (voiceQueue) {
            voicePlaying = true;
        }
        playVoiceNow(context, seq, file, gen, manual);
    }

    private static void runNextVoice() {
        Runnable next;
        synchronized (voiceQueue) {
            next = voiceQueue.poll();
        }
        if (next != null) {
            next.run();
            return;
        }
        synchronized (voiceQueue) {
            voicePlaying = false;
        }
    }

    private static void playVoiceNow(Context context, long seq,
            java.io.File file, int gen) {
        playVoiceNow(context, seq, file, gen, false);
    }

    private static void playVoiceNow(Context context, long seq,
            java.io.File file, int gen, boolean manual) {
        if (gen != voiceGeneration) {
            file.delete();
            runNextVoice();
            return;
        }
        // Gate at clip start too (2026-12-27 report): a
        // clip queued/streamed while on Wi-Fi must not
        // start after switching to mobile data, and XXX
        // entry silences queued clips the same way. Only
        // the start is checked; a clip already playing
        // is not cut off. Manual = settings voice test.
        if (!manual && (xxxOpen
                || !prefs(context).getBoolean(KEY_VOICE, true)
                || !TrustedWifi.speechAllowed(context))) {
            file.delete();
            runNextVoice();
            return;
        }
        AudioManager audioManager = context.getSystemService(
                AudioManager.class);
        AudioFocusRequest focus = null;
        MediaPlayer playerRef = null;
        Runnable doneRef = null;
        try {
            // Read-aloud volume follows the device media
            // volume (2026-12-25 user request): always
            // USAGE_MEDIA, never reroute to the
            // notification/alarm stream when media is
            // muted. The optional relative offset defaults
            // to zero and never changes the media stream.
            // Media volume 0 = silent read-aloud, by
            // design, same as any media playback.
            AudioAttributes attrs = voiceAttributes();
            if (audioManager != null) {
                focus = new AudioFocusRequest.Builder(
                        AudioManager
                                .AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                        .setAudioAttributes(attrs)
                        .build();
                int focusResult =
                        audioManager.requestAudioFocus(focus);
                if (focusResult != AudioManager
                        .AUDIOFOCUS_REQUEST_GRANTED) {
                    Log.w(TAG, "voice focus not granted: "
                            + focusResult);
                }
            }
            MediaPlayer player = new MediaPlayer();
            playerRef = player;
            currentPlayer = player;
            releaseCurrentEnhancer();
            player.setAudioAttributes(attrs);
            player.setDataSource(file.getAbsolutePath());
            AudioFocusRequest held = focus;
            java.util.concurrent.atomic.AtomicBoolean
                    finished =
                    new java.util.concurrent.atomic
                            .AtomicBoolean();
            Runnable[] thisDone = new Runnable[1];
            Runnable done = () -> {
                if (!finished.compareAndSet(false, true)) {
                    return;
                }
                MAIN.removeCallbacks(thisDone[0]);
                activeDone.remove(thisDone[0]);
                if (currentPlayer == player) {
                    currentPlayer = null;
                    releaseCurrentEnhancer();
                }
                if (currentDone == thisDone[0]) {
                    currentDone = null;
                }
                // currentDone is cleared by whoever
                // interrupts/enqueues next; a stale done
                // re-run is a no-op via `finished`.
                try { player.release(); } catch (Exception ignored) {}
                file.delete();
                if (audioManager != null && held != null) {
                    audioManager.abandonAudioFocusRequest(held);
                }
                runNextVoice();
            };
            thisDone[0] = done;
            doneRef = done;
            activeDone.add(done);
            currentDone = done;
            player.setOnCompletionListener(mp -> done.run());
            player.setOnErrorListener((mp, what, extra) -> {
                // Abandoned by a newer message: release
                // already ran done; do not speak the old
                // text over the new message.
                if (finished.get()) return true;
                done.run();
                return true;
            });
            player.prepare();
            // Apply after prepare: getAudioSessionId() is
            // 0 before prepare, and LoudnessEnhancer(0)
            // would attach to the global output mix.
            applyVoiceVolume(player, voiceVolumeOffset(context));
            if (player.getDuration() <= 0) {
                done.run();
                return;
            }
            player.start();
            if (!player.isPlaying()) {
                done.run();
                return;
            }
            // Watchdog: if completion/error never fire
            // (route change, focus stall, native release),
            // unwedge the queue instead of going silent
            // for the life of the process.
            MAIN.postDelayed(done,
                    player.getDuration() + 5000L);
        } catch (Exception e) {
            Log.w(TAG, "voice play seq=" + seq
                    + " failed: " + e);
            prefs(context).edit().putString(
                    KEY_LAST_VOICE_ERROR,
                    String.valueOf(e)).apply();
            if (doneRef != null) activeDone.remove(doneRef);
            if (currentPlayer == playerRef) {
                currentPlayer = null;
                releaseCurrentEnhancer();
            }
            if (currentDone == doneRef) currentDone = null;
            file.delete();
            if (audioManager != null && focus != null) {
                audioManager.abandonAudioFocusRequest(focus);
            }
            runNextVoice();
        }
    }

    /** Settings voice test:
     *  synthesize a fixed sentence on device with
     *  chibi and play it. The old test replayed the
     *  last stored clip, which silently did nothing
     *  when no clip existed / it was stale / it lived
     *  on the other route. Manual: bypasses the
     *  Wi-Fi/XXX start gate like before; a missing
     *  model records the reason in settings instead
     *  of silence. */
    static void testVoice(Context context) {
        Context app = context.getApplicationContext();
        int gen = interruptVoice();
        chibiExecutor.execute(() -> {
            java.io.File file = ChibiTts.synthesize(
                    app, ChibiTts.testText(),
                    System.currentTimeMillis()
                            + 600_000L);
            if (file == null) {
                String error =
                        ChibiTts.lastErrorText(app);
                prefs(app).edit().putString(
                        KEY_LAST_VOICE_ERROR,
                        "chibiテスト失敗: "
                                + (!error.isEmpty() ? error
                                        : ChibiTts
                                                .statusText(
                                                        app)))
                        .apply();
                Log.w(TAG, "voice test: no synthesis");
                return;
            }
            MAIN.post(() -> enqueueVoice(
                    app, 0, file, gen, true));
        });
    }

    private static void applyVoiceVolume(MediaPlayer player,
            int rawOffset) {
        int offset = clampVoiceVolumeOffset(rawOffset);
        releaseCurrentEnhancer();
        try {
            player.setVolume(1f, 1f);
            if (offset < 0) {
                player.setVolume(voiceOffsetGain(offset),
                        voiceOffsetGain(offset));
            } else if (offset > 0
                    && player.getAudioSessionId() != 0) {
                LoudnessEnhancer enhancer =
                        new LoudnessEnhancer(
                                player.getAudioSessionId());
                try {
                    enhancer.setTargetGain(offset * 200);
                    enhancer.setEnabled(true);
                    currentEnhancer = enhancer;
                } catch (Exception e) {
                    try { enhancer.release(); }
                    catch (Exception ignored) {}
                    throw e;
                }
            } else {
                player.setVolume(1f, 1f);
            }
        } catch (Exception e) {
            Log.w(TAG, "voice volume offset apply failed: " + e);
        }
    }

    private static void releaseCurrentEnhancer() {
        LoudnessEnhancer enhancer = currentEnhancer;
        currentEnhancer = null;
        if (enhancer != null) {
            try { enhancer.setEnabled(false); }
            catch (Exception ignored) {}
            try { enhancer.release(); }
            catch (Exception ignored) {}
        }
    }

    /** Read-aloud attributes: USAGE_MEDIA speech, so
     *  the chibi clip follows the device media volume
     *  exactly
     *  (2026-12-25 user request). No notification/alarm
     *  reroute; relative offset defaults to zero. */
    static AudioAttributes voiceAttributes() {
        return new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(
                        AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();
    }

    static String lastVoiceError(Context context) {
        return prefs(context).getString(
                KEY_LAST_VOICE_ERROR, "");
    }


 
 

    /** Stamp bundled with the app (2026-12-28): a chat
     *  message carrying felis-stamps/<name>.webp shows
     *  that stamp in the notification together with the
     *  text right before it. Unknown names: no stamp. */
    static String stampName(String raw) {
        if (raw == null) return null;
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("felis-stamps/([a-z]+(?:-[2-5])?)\\.webp")
                .matcher(raw);
        String found = null;
        while (m.find()) {
            if (stampRes(m.group(1)) != 0) {
                found = m.group(1);
            }
        }
        return found;
    }

    private static int stampRes(String name) {
        if (name == null) return 0;
        switch (name) {
            case "hello": return R.drawable.felis_stamp_hello;
            case "love": return R.drawable.felis_stamp_love;
            case "thanks": return R.drawable.felis_stamp_thanks;
            case "morning": return R.drawable.felis_stamp_morning;
            case "goodnight": return R.drawable.felis_stamp_goodnight;
            case "eating": return R.drawable.felis_stamp_eating;
            case "cheer": return R.drawable.felis_stamp_cheer;
            case "ok": return R.drawable.felis_stamp_ok;
            case "shy": return R.drawable.felis_stamp_shy;
            case "surprised": return R.drawable.felis_stamp_surprised;
            case "sleepy": return R.drawable.felis_stamp_sleepy;
            case "worried": return R.drawable.felis_stamp_worried;
            case "working": return R.drawable.felis_stamp_working;
            case "done": return R.drawable.felis_stamp_done;
            case "thinking": return R.drawable.felis_stamp_thinking;
            case "goodbye": return R.drawable.felis_stamp_goodbye;
            case "hello-2": return R.drawable.felis_stamp_hello_2;
            case "hello-3": return R.drawable.felis_stamp_hello_3;
            case "hello-4": return R.drawable.felis_stamp_hello_4;
            case "hello-5": return R.drawable.felis_stamp_hello_5;
            case "love-2": return R.drawable.felis_stamp_love_2;
            case "love-3": return R.drawable.felis_stamp_love_3;
            case "love-4": return R.drawable.felis_stamp_love_4;
            case "love-5": return R.drawable.felis_stamp_love_5;
            case "thanks-2": return R.drawable.felis_stamp_thanks_2;
            case "thanks-3": return R.drawable.felis_stamp_thanks_3;
            case "thanks-4": return R.drawable.felis_stamp_thanks_4;
            case "thanks-5": return R.drawable.felis_stamp_thanks_5;
            case "morning-2": return R.drawable.felis_stamp_morning_2;
            case "morning-3": return R.drawable.felis_stamp_morning_3;
            case "morning-4": return R.drawable.felis_stamp_morning_4;
            case "morning-5": return R.drawable.felis_stamp_morning_5;
            case "goodnight-2": return R.drawable.felis_stamp_goodnight_2;
            case "goodnight-3": return R.drawable.felis_stamp_goodnight_3;
            case "goodnight-4": return R.drawable.felis_stamp_goodnight_4;
            case "goodnight-5": return R.drawable.felis_stamp_goodnight_5;
            case "eating-2": return R.drawable.felis_stamp_eating_2;
            case "eating-3": return R.drawable.felis_stamp_eating_3;
            case "eating-4": return R.drawable.felis_stamp_eating_4;
            case "eating-5": return R.drawable.felis_stamp_eating_5;
            case "cheer-2": return R.drawable.felis_stamp_cheer_2;
            case "cheer-3": return R.drawable.felis_stamp_cheer_3;
            case "cheer-4": return R.drawable.felis_stamp_cheer_4;
            case "cheer-5": return R.drawable.felis_stamp_cheer_5;
            case "ok-2": return R.drawable.felis_stamp_ok_2;
            case "ok-3": return R.drawable.felis_stamp_ok_3;
            case "ok-4": return R.drawable.felis_stamp_ok_4;
            case "ok-5": return R.drawable.felis_stamp_ok_5;
            case "shy-2": return R.drawable.felis_stamp_shy_2;
            case "shy-3": return R.drawable.felis_stamp_shy_3;
            case "shy-4": return R.drawable.felis_stamp_shy_4;
            case "shy-5": return R.drawable.felis_stamp_shy_5;
            case "surprised-2": return R.drawable.felis_stamp_surprised_2;
            case "surprised-3": return R.drawable.felis_stamp_surprised_3;
            case "surprised-4": return R.drawable.felis_stamp_surprised_4;
            case "surprised-5": return R.drawable.felis_stamp_surprised_5;
            case "sleepy-2": return R.drawable.felis_stamp_sleepy_2;
            case "sleepy-3": return R.drawable.felis_stamp_sleepy_3;
            case "sleepy-4": return R.drawable.felis_stamp_sleepy_4;
            case "sleepy-5": return R.drawable.felis_stamp_sleepy_5;
            case "worried-2": return R.drawable.felis_stamp_worried_2;
            case "worried-3": return R.drawable.felis_stamp_worried_3;
            case "worried-4": return R.drawable.felis_stamp_worried_4;
            case "worried-5": return R.drawable.felis_stamp_worried_5;
            case "working-2": return R.drawable.felis_stamp_working_2;
            case "working-3": return R.drawable.felis_stamp_working_3;
            case "working-4": return R.drawable.felis_stamp_working_4;
            case "working-5": return R.drawable.felis_stamp_working_5;
            case "done-2": return R.drawable.felis_stamp_done_2;
            case "done-3": return R.drawable.felis_stamp_done_3;
            case "done-4": return R.drawable.felis_stamp_done_4;
            case "done-5": return R.drawable.felis_stamp_done_5;
            case "thinking-2": return R.drawable.felis_stamp_thinking_2;
            case "thinking-3": return R.drawable.felis_stamp_thinking_3;
            case "thinking-4": return R.drawable.felis_stamp_thinking_4;
            case "thinking-5": return R.drawable.felis_stamp_thinking_5;
            case "goodbye-2": return R.drawable.felis_stamp_goodbye_2;
            case "goodbye-3": return R.drawable.felis_stamp_goodbye_3;
            case "goodbye-4": return R.drawable.felis_stamp_goodbye_4;
            case "goodbye-5": return R.drawable.felis_stamp_goodbye_5;
            default: return 0;
        }
    }

    // Legacy notification entry points are inert. Keeping these signatures
    // lets the delivery and compatibility paths stay independent of UI.
    private static void notifyMessage(Context context, String rawText) {}

    private static void notifyMessage(Context context, String rawText,
            String route) {}

    private static void notifyMessage(Context context, String rawText,
            String route, boolean updateOnly) {}

    private static void notifyMessage(Context context, String rawText,
            String route, boolean updateOnly, String messageId) {}

    static void notifySending(Context context) {}

    static void notifySendFailed(Context context, String text) {}

    static void notifySendFailed(Context context, String text,
            String detail) {}

    /** Persist a queued reply before sending it. */
    static synchronized void enqueueReply(
            Context context, String text) {
        enqueueReply(context, text, "main");
    }

    static synchronized void enqueueReply(
            Context context, String text, String route) {
        java.util.List<String[]> queue = readOutbox(context);
        queue.add(new String[] {
                "notif-" + System.currentTimeMillis()
                        + "-" + (int) (Math.random()
                                * 1_000_000),
                text,
                "workers".equals(route)
                        ? "workers" : "main"});
        writeOutbox(context, queue);
    }

    /** Queued outbox entries as {id, text} pairs, oldest
     *  first; migrates the pre-1.8.219 single slot. */
    private static java.util.List<String[]> readOutbox(
            Context context) {
        java.util.List<String[]> queue =
                new java.util.ArrayList<>();
        try {
            JSONArray array = new JSONArray(prefs(context)
                    .getString(KEY_OUTBOX_QUEUE, "[]"));
            for (int i = 0; i < array.length(); i++) {
                JSONObject entry = array.optJSONObject(i);
                if (entry == null) continue;
                String id = entry.optString("id", "");
                String text = entry.optString("text", "");
                if (!id.isEmpty() && !text.isEmpty()) {
                    queue.add(new String[] {id, text,
                            "workers".equals(entry
                                    .optString("route"))
                                    ? "workers" : "main"});
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "outbox read failed: " + e);
        }
        String legacyId = prefs(context)
                .getString(KEY_OUTBOX_ID, "");
        String legacyText = prefs(context)
                .getString(KEY_OUTBOX_TEXT, "");
        if (!legacyId.isEmpty() && !legacyText.isEmpty()
                && queue.stream().noneMatch(
                        e -> e[0].equals(legacyId))) {
            queue.add(0, new String[] {
                    legacyId, legacyText, "main"});
        }
        return queue;
    }

    private static void writeOutbox(Context context,
            java.util.List<String[]> queue) {
        try {
            JSONArray array = new JSONArray();
            for (String[] entry : queue) {
                array.put(new JSONObject()
                        .put("id", entry[0])
                        .put("text", entry[1])
                        .put("route", entry.length > 2
                                ? entry[2] : "main"));
            }
            prefs(context).edit()
                    .putString(KEY_OUTBOX_QUEUE,
                            array.toString())
                    .remove(KEY_OUTBOX_ID)
                    .remove(KEY_OUTBOX_TEXT)
                    .commit();
        } catch (Exception e) {
            Log.w(TAG, "outbox write failed: " + e);
        }
    }

    /** Queued reply texts, oldest first (test/diagnosis). */
    static synchronized java.util.List<String>
            pendingOutboxTexts(Context context) {
        java.util.List<String> texts =
                new java.util.ArrayList<>();
        for (String[] entry : readOutbox(context)) {
            texts.add(entry[1]);
        }
        return texts;
    }

    /** Queued reply routes, oldest first (test). */
    static synchronized java.util.List<String>
            pendingOutboxRoutes(Context context) {
        java.util.List<String> routes =
                new java.util.ArrayList<>();
        for (String[] entry : readOutbox(context)) {
            routes.add(entry.length > 2
                    ? entry[2] : "main");
        }
        return routes;
    }

    /** Post every queued outbox reply in order, removing
     *  each as it lands; stops at the first failure so
     *  order is preserved for the next retry. Returns ""
     *  when the queue is empty, else the failure detail. */
    static synchronized String drainOutbox(Context context) {
        java.util.List<String[]> queue = readOutbox(context);
        while (!queue.isEmpty()) {
            String[] head = queue.get(0);
            String detail = postReplyStatus(
                    context, head[0], head[1],
                    head.length > 2 ? head[2] : "main");
            if (!detail.isEmpty()) {
                writeOutbox(context, queue);
                return detail;
            }
            queue.remove(0);
            writeOutbox(context, queue);
        }
        return "";
    }

    /** Drain queued replies asynchronously and record status. */
    static Thread drainOutboxAsync(Context context) {
        Context app = context.getApplicationContext();
        Thread thread = new Thread(() -> {
            String detail = drainOutbox(app);
            recordReplyStatus(app, detail.isEmpty()
                    ? "返信を送信した"
                    : "返信の送信に失敗: " + detail);
        }, "felis-reply");
        thread.start();
        return thread;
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
        return postReplyStatus(context, id, text, "main");
    }

    static String postReplyStatus(
            Context context, String id, String text,
            String route) {
        if (!Pairing.isPaired(context)) return "未ペアリング";
        try {
            JSONObject body = new JSONObject();
            body.put("id", id);
            body.put("text", text);
            if ("workers".equals(route)) {
                body.put("origin", "workers");
            }
            // local-inbox-env-v1: at home the bridge
            // takes the reply over the LAN and store-
            // forwards it to the same cloud reply queue
            // (origin routing + archive unchanged, cloud
            // dedupes by id if this ack is ever lost).
            if (LocalDirect.eligible(context)) {
                try {
                    LocalDirect.request(context, "POST",
                            "/v1/felis-inbox/reply",
                            body.toString().getBytes(
                                    StandardCharsets.UTF_8),
                            64 * 1024, 8000);
                    return "";
                } catch (Exception e) {
                    LocalDirect.markDown();
                }
            }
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


}
