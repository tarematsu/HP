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
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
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
    private static final String KEY_LAST_AUDIO_SEQ =
            "lastAudioSeq";
    private static final String KEY_LAST_VOICE_SEQ =
            "lastVoiceSeq";
    private static final String KEY_LAST_VOICE_ERROR =
            "lastVoiceError";
    private static final String TAG = "FelisInbox";
    // Notification-reply outbox: persisted before posting
    // so a failed/killed attempt retries with the same id
    // (cloud dedupes) from the resident poll loop. A JSON
    // queue (not a single slot) so rapid replies cannot
    // overwrite each other; the pre-1.8.219 single-slot
    // keys are migrated on read.
    private static final String KEY_OUTBOX_QUEUE = "outboxQueue";
    private static final String KEY_OUTBOX_ID = "outboxId";
    private static final String KEY_OUTBOX_TEXT = "outboxText";
    // Set while a "送信できなかった" notification is up, so
    // a later successful retry dismisses exactly that
    // notification instead of leaving a stale failure (or
    // cancelling a fresh Felis message).
    private static final String KEY_OUTBOX_FAILED =
            "outboxFailedShown";
    // Last notification-reply outcome, shown in settings
    // so a dead reply path is diagnosable on device
    // instead of silent (2026-12-25: reply was dead for
    // versions with no visible trace anywhere).
    private static final String KEY_LAST_REPLY_STATUS =
            "lastReplyStatus";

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
    // Distinct channel + group from mail so the shade shows
    // Felis and mail in separate sections (2026-12-25 user
    // request); channels alone still auto-group by app.
    static final String GROUP_KEY = "felis";
    // Notification tap opens the フェリス tab (2026-12-25).
    static final String EXTRA_OPEN_MUSE = "openMuse";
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
    private static final long BACKOFF_MS = 60_000;

    private FelisInbox() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(
                PREFS, Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context) {
        return prefs(context).getBoolean(KEY_ENABLED, true);
    }

    static boolean voiceEnabled(Context context) {
        // Automatic read-aloud is Wi-Fi only: a trusted
        // SSID once one is registered, any Wi-Fi before
        // that, never mobile data (2026-12-27 report:
        // voice heard on 4G). The settings voice test
        // is manual and exempt.
        return !xxxOpen
                && prefs(context).getBoolean(KEY_VOICE, true)
                && TrustedWifi.speechAllowed(context);
    }

    static void setEnabled(Context context, boolean value) {
        prefs(context).edit().putBoolean(KEY_ENABLED, value)
                .apply();
    }

    /** Main thread: read-aloud playing or queued. The
     *  chat tab's always-on voice input pauses while
     *  this holds so Felis/Sakura never transcribe
     *  themselves (tablet chibi-asr does the same). */
    static boolean voiceBusy() {
        return voicePlaying || currentPlayer != null
                || !voiceQueue.isEmpty()
                || !sakuraQueue.isEmpty();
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
                if (Pairing.isPaired(context)) {
                    // Replies drain even when reception is
                    // disabled: the user typed them, sending
                    // must not depend on the inbox toggle.
                    drainOutbox(context);
                    if (enabled(context)) pollOnce(context);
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
     *  stopping. Also drains the reply outbox: without
     *  this, a reply queued while the process was dead
     *  waited for the next app open (2026-12-25 report).
     *  No-op while unpaired; reception stays gated on
     *  the enabled toggle, reply sending does not. */
    static void checkOnce(Context context) {
        try {
            if (Pairing.isPaired(context)) {
                drainOutbox(context);
                if (enabled(context)) pollOnce(context, 0);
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
        long lastVoiceSeq = prefs(context).getLong(
                KEY_LAST_VOICE_SEQ, -1);
        String url = Routes.felisInboxUrl()
                + "?after=" + Math.max(0, lastSeq)
                + "&vafter=" + Math.max(0, lastVoiceSeq)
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
                        NewsStore.readAll(in, 2 * 1024 * 1024),
                        StandardCharsets.UTF_8);
            }
            JSONObject result = new JSONObject(json);
            long seq = result.optLong("seq", 0);
            long voiceSeq = result.optLong("voiceSeq", 0);
            if (lastSeq < 0) {
                // First run: do not replay history.
                prefs(context).edit()
                        .putLong(KEY_LAST_SEQ, seq)
                        .putLong(KEY_LAST_VOICE_SEQ, voiceSeq)
                        .apply();
                return;
            }
            if (lastVoiceSeq < 0 && result.has("voiceSeq")) {
                // App updated before/after the cloud voice
                // endpoint landed: start chunk tracking at
                // the current tip without skipping unread
                // final messages.
                prefs(context).edit().putLong(
                        KEY_LAST_VOICE_SEQ, voiceSeq).apply();
                lastVoiceSeq = voiceSeq;
            }
            // Streaming voice chunks first (2026-12-25):
            // sentences synthesized during generation start
            // playing before the final text lands; the
            // final then merges via its chunk total instead
            // of re-reading the whole reply.
            JSONArray voice = result.optJSONArray("voice");
            long maxVoiceSeq = lastVoiceSeq;
            if (voice != null) {
                for (int i = 0; i < voice.length(); i++) {
                    JSONObject chunk = voice.optJSONObject(i);
                    if (chunk == null) continue;
                    maxVoiceSeq = Math.max(maxVoiceSeq,
                            chunk.optLong("vseq", 0));
                    handleVoiceChunk(context, chunk);
                }
            }
            if (maxVoiceSeq != lastVoiceSeq) {
                prefs(context).edit().putLong(
                        KEY_LAST_VOICE_SEQ, maxVoiceSeq)
                        .apply();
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
                        boolean hasAudio =
                                message.optBoolean("audio", false)
                                        || message.optInt("audio", 0)
                                                == 1;
                        long audioSeq = hasAudio
                                ? message.optLong("seq", 0) : 0;
                        if (audioSeq > 0) {
                            prefs(context).edit().putLong(
                                    KEY_LAST_AUDIO_SEQ, audioSeq)
                                    .apply();
                        }
                        deliver(context,
                                message.optString("id", ""),
                                text, audioSeq,
                                message.optInt(
                                        "voiceChunks", 0),
                                "sakura".equals(message
                                        .optString("speaker")));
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

    private static void deliver(Context context, String id,
            String rawText, long audioSeq, int voiceChunks,
            boolean sakura) {
        // Audio-only messages get no notification and no
        // TTS (2026-12-26 user request: delete the
        // 「音声が届いたよ」 notification). The bubble
        // still appears in the フェリス tab history.
        if (ChatAttachments.isAudioOnly(rawText)) return;
        // Attachment refs ([image:...], sandbox links) are
        // for the フェリス tab; notification/TTS get clean
        // text with a short placeholder for media-only mail.
        String text = ChatAttachments.displayText(rawText);
        if (text.isEmpty()) text = "新しいメッセージ";
        notifyMessage(context, text, sakura);
        if (!voiceEnabled(context)) return;
        if (sakura) {
            // Sakura's tsukkomi queues BEHIND Felis instead
            // of interrupting her (2026-12-26): her own
            // chibi-tts clip (Tsukuyomi teacher, model on
            // the tablet) plays after Felis finishes,
            // never Felis-voiced, never Android TTS. No
            // clip attached means bubble/notification only.
            if (audioSeq > 0) {
                playAudioAppend(context, audioSeq, text);
            }
            return;
        }
        if (voiceChunks > 0 && mergeStreamedVoice(
                id, voiceChunks)) {
            // Sentences already streamed (or are queued
            // in order); the final text must not be read
            // again from the top.
            return;
        }
        // Chibi-tts only (2026-12-26 user request: no
        // platform-TTS fallback). No synthesized audio,
        // or a failed download, means silent skip.
        if (audioSeq > 0) {
            playAudio(context, audioSeq);
        } else {
            // Latest wins even in silence: do not keep
            // reading the previous message aloud.
            interruptVoice();
        }
    }

    // Chibi-tts playback queue. Download (one retry) on
    // the poll thread, play on the main Looper as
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
    // Cleanup of the clip now playing (main thread only),
    // so a new message can abandon it mid-playback.
    private static Runnable currentDone;
    // Sakura starts over Felis's tail (2026-12-26 user
    // request: her start slightly overlaps Felis's end),
    // so two clips can be active at once; activeDone
    // roots every playing clip's cleanup and an interrupt
    // stops all of them, not just the latest.
    static final long SAKURA_OVERLAP_MS = 400;
    private static final java.util.Set<Runnable> activeDone =
            java.util.Collections.newSetFromMap(
                    new java.util.IdentityHashMap<>());
    private static boolean currentIsSakura;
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
    // Sakura clips waiting for Felis to finish (2026-12-26):
    // appending straight to voiceQueue let her land between
    // Felis sentences whose chunks had not arrived yet, so
    // she waits here until the Felis stream is complete and
    // the queue is idle. Main thread only.
    private static final java.util.ArrayDeque<Runnable>
            sakuraQueue = new java.util.ArrayDeque<>();
    private static long sakuraWaitingSince;
    private static Runnable sakuraRecheck;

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
            Context context, JSONObject chunk) {
        String id = chunk.optString("id", "");
        int idx = chunk.optInt("idx", -1);
        String text = chunk.optString("text", "");
        if (id.isEmpty() || idx < 0 || text.isEmpty()) return;
        if (!voiceEnabled(context)) return;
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
            } else {
                gen = streamGen;
            }
            if (idx < streamNextIdx
                    || streamPending.containsKey(idx)) {
                return;  // duplicate / already played
            }
        }
        long vseq = chunk.optLong("vseq", 0);
        boolean hasAudio = chunk.optBoolean("audio", false)
                || chunk.optInt("audio", 0) == 1;
        byte[] wav = null;
        if (hasAudio && vseq > 0) {
            wav = downloadAudio(context, "/audio?voice="
                    + vseq, "voice=" + vseq);
            if (wav == null) {
                try { Thread.sleep(500); }
                catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                wav = downloadAudio(context, "/audio?voice="
                        + vseq, "voice=" + vseq);
            }
        }
        Context app = context.getApplicationContext();
        byte[] audio = wav;
        Runnable play = () -> {
            if (gen != voiceGeneration) {
                runNextVoice();
                return;
            }
            if (audio != null) {
                playVoiceNow(app, vseq, audio, gen);
            } else {
                // Synthesis/download failed for this
                // sentence: skip it silently, in order,
                // and move on to the next chunk.
                runNextVoice();
            }
        };
        java.util.List<Runnable> ready =
                new java.util.ArrayList<>();
        synchronized (FelisInbox.class) {
            if (gen != streamGen || !id.equals(streamId)) {
                return;  // superseded while downloading
            }
            streamPending.put(idx, play);
            for (int readyIdx : streamDrainOrder(
                    streamNextIdx, streamPending.keySet())) {
                ready.add(streamPending.remove(readyIdx));
                streamNextIdx = readyIdx + 1;
            }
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
            if (!id.isEmpty() && id.equals(streamId)
                    && streamNextIdx > 0) {
                streamTotal = voiceChunks;
                // Sakura may be waiting on this total.
                MAIN.post(FelisInbox::tryDrainSakura);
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
        int gen = ++voiceGeneration;
        MAIN.post(() -> {
            synchronized (voiceQueue) {
                voiceQueue.clear();
            }
            // A newer Felis message abandons a waiting
            // Sakura clip too (latest wins).
            sakuraQueue.clear();
            cancelSakuraRecheck();
            stopActiveVoice();
        });
        return gen;
    }

    private static boolean playAudio(
            Context context, long seq) {
        return playAudio(context, seq, false);
    }

    private static boolean playAudio(
            Context context, long seq, boolean manual) {
        // Stop the previous clip now, not after the
        // download: the new message takes over at once.
        int gen = interruptVoice();
        byte[] wav = downloadAudio(context,
                "/audio?seq=" + seq, "seq=" + seq);
        if (wav == null) {
            // One retry for a transient fetch failure.
            try { Thread.sleep(1000); }
            catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            wav = downloadAudio(context,
                    "/audio?seq=" + seq, "seq=" + seq);
        }
        if (wav == null) {
            // Stale: a newer message already took over.
            return gen != voiceGeneration;
        }
        if (gen != voiceGeneration) return true;
        Context app = context.getApplicationContext();
        byte[] audio = wav;
        MAIN.post(() -> enqueueVoice(
                app, seq, audio, gen, manual));
        return true;
    }

    /** Sakura clip (2026-12-26): her own chibi-tts voice,
     *  queued behind Felis -- never interrupting, never
     *  Felis-voiced, no platform-TTS fallback. She waits
     *  in sakuraQueue until Felis's streamed sentences
     *  have all landed and played; a newer Felis message
     *  still abandons her via interruptVoice. */
    private static void playAudioAppend(
            Context context, long seq, String text) {
        byte[] wav = downloadAudio(context,
                "/audio?seq=" + seq, "sakura seq=" + seq);
        if (wav == null) {
            // One retry, same as the Felis whole-clip path.
            try { Thread.sleep(1000); }
            catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            wav = downloadAudio(context,
                    "/audio?seq=" + seq, "sakura seq=" + seq);
        }
        if (wav == null) return;
        Context app = context.getApplicationContext();
        int gen = voiceGeneration;
        byte[] audio = wav;
        MAIN.post(() -> {
            if (gen != voiceGeneration) return;
            if (sakuraQueue.isEmpty()) {
                sakuraWaitingSince =
                        System.currentTimeMillis();
            }
            sakuraQueue.add(() -> {
                if (gen == voiceGeneration) {
                    playVoiceNow(app, seq, audio, gen, true);
                } else {
                    runNextVoice();
                }
            });
            tryDrainSakura();
        });
    }

    /** Felis's stream is complete (or never started): all
     *  chunks enqueued, so a playing clip with an empty
     *  queue is her final one. A stream whose final never
     *  lands stops blocking Sakura after 20s. */
    static boolean sakuraStreamDone(int streamNextIdx,
            int streamTotal, long waitedMs) {
        if (streamNextIdx == 0) return true;
        if (streamTotal >= 0) {
            return streamNextIdx >= streamTotal;
        }
        return waitedMs >= 20_000;
    }

    /** Pure gate, unit-tested: Sakura may start when idle,
     *  or over the tail of Felis's final clip -- remaining
     *  <= SAKURA_OVERLAP_MS -- so the two voices overlap
     *  slightly in parallel (2026-12-26 user request).
     *  remainingMs < 0 = no Felis clip to overlap (idle,
     *  or Sakura herself is the one playing). */
    static boolean sakuraMayPlay(boolean playing,
            boolean queueEmpty, int streamNextIdx,
            int streamTotal, long waitedMs,
            long remainingMs) {
        if (!queueEmpty) return false;
        if (!sakuraStreamDone(streamNextIdx, streamTotal,
                waitedMs)) {
            return false;
        }
        if (!playing) return true;
        return remainingMs >= 0
                && remainingMs <= SAKURA_OVERLAP_MS;
    }

    /** Main thread only: ms left in the Felis clip now
     *  playing, or -1 when none / Sakura is playing. */
    private static long felisRemainingMs() {
        MediaPlayer player = currentPlayer;
        if (player == null || currentIsSakura) return -1;
        try {
            int duration = player.getDuration();
            int position = player.getCurrentPosition();
            if (duration <= 0) return -1;
            return Math.max(0, duration - position);
        } catch (Exception e) {
            return -1;
        }
    }

    private static void cancelSakuraRecheck() {
        if (sakuraRecheck != null) {
            MAIN.removeCallbacks(sakuraRecheck);
            sakuraRecheck = null;
        }
    }

    /** Main thread only. */
    private static void tryDrainSakura() {
        if (sakuraQueue.isEmpty()) return;
        boolean queueEmpty;
        synchronized (voiceQueue) {
            queueEmpty = voiceQueue.isEmpty();
        }
        int nextIdx;
        int total;
        synchronized (FelisInbox.class) {
            nextIdx = streamNextIdx;
            total = streamTotal;
        }
        long waited = System.currentTimeMillis()
                - sakuraWaitingSince;
        long remaining = felisRemainingMs();
        if (!sakuraMayPlay(voicePlaying, queueEmpty,
                nextIdx, total, waited, remaining)) {
            // Wake exactly when Felis's final clip enters
            // the overlap window; otherwise poll, since
            // chunks/final may land without touching the
            // queue. Rescheduling on every call keeps the
            // wake precise when the final clip starts.
            long delay = 1000;
            if (voicePlaying && queueEmpty && remaining
                    > SAKURA_OVERLAP_MS
                    && sakuraStreamDone(nextIdx, total,
                            waited)) {
                delay = remaining - SAKURA_OVERLAP_MS;
            }
            cancelSakuraRecheck();
            sakuraRecheck = () -> {
                sakuraRecheck = null;
                tryDrainSakura();
            };
            MAIN.postDelayed(sakuraRecheck, delay);
            return;
        }
        cancelSakuraRecheck();
        Runnable next = sakuraQueue.poll();
        if (next == null) return;
        if (!sakuraQueue.isEmpty()) {
            sakuraWaitingSince = System.currentTimeMillis();
        }
        synchronized (voiceQueue) {
            voicePlaying = true;
        }
        next.run();
    }

    /** Main thread only: stop every active clip (Felis
     *  plus an overlapping Sakura). Each cleanup removes
     *  itself from activeDone and advances the queue. */
    private static void stopActiveVoice() {
        currentDone = null;
        for (Runnable done :
                new java.util.ArrayList<>(activeDone)) {
            done.run();
        }
    }

    private static byte[] downloadAudio(
            Context context, String path, String label) {
        try {
            String url = Routes.felisInboxUrl() + path;
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(url).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", NewsStore.UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + Pairing.bearer(context));
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(30000);
            int code = conn.getResponseCode();
            if (code != 200) {
                Log.w(TAG, "voice download " + label
                        + " HTTP " + code);
                conn.disconnect();
                return null;
            }
            byte[] wav;
            try (InputStream in = conn.getInputStream()) {
                wav = NewsStore.readAll(in, 8 * 1024 * 1024);
            } finally {
                conn.disconnect();
            }
            if (!isWav(wav)) {
                Log.w(TAG, "voice download " + label
                        + " not WAV (" + wav.length + "B)");
                return null;
            }
            return wav;
        } catch (Exception e) {
            Log.w(TAG, "voice download " + label
                    + " failed: " + e);
            return null;
        }
    }

    private static void enqueueVoice(Context context, long seq,
            byte[] wav, int gen, boolean manual) {
        if (gen != voiceGeneration) return;
        // Latest wins even if the interrupt post has not
        // run yet: drop queued clips and stop the current
        // one synchronously (we are on the main Looper).
        synchronized (voiceQueue) {
            voiceQueue.clear();
            voicePlaying = true;
        }
        sakuraQueue.clear();
        cancelSakuraRecheck();
        stopActiveVoice();
        synchronized (voiceQueue) {
            voicePlaying = true;
        }
        playVoiceNow(context, seq, wav, gen, false, manual);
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
        if (!activeDone.isEmpty()) {
            // The other voice is still playing (Sakura over
            // Felis's tail): stay busy until she finishes,
            // and do not start a second Sakura over her.
            return;
        }
        synchronized (voiceQueue) {
            voicePlaying = false;
        }
        // Felis finished: a waiting Sakura clip goes.
        tryDrainSakura();
    }

    private static void playVoiceNow(Context context, long seq,
            byte[] wav, int gen) {
        playVoiceNow(context, seq, wav, gen, false, false);
    }

    private static void playVoiceNow(Context context, long seq,
            byte[] wav, int gen, boolean sakura) {
        playVoiceNow(context, seq, wav, gen, sakura, false);
    }

    private static void playVoiceNow(Context context, long seq,
            byte[] wav, int gen, boolean sakura,
            boolean manual) {
        // Gate at clip start too (2026-12-27 report): a
        // clip queued/streamed while on Wi-Fi must not
        // start after switching to mobile data, and XXX
        // entry silences queued clips the same way. Only
        // the start is checked; a clip already playing
        // is not cut off. Manual = settings voice test.
        if (!manual && (xxxOpen
                || !TrustedWifi.speechAllowed(context))) {
            runNextVoice();
            return;
        }
        // Distinct cache names: Sakura overlaps Felis's
        // tail, so her file must not truncate Felis's.
        java.io.File file = new java.io.File(
                context.getCacheDir(),
                (sakura ? "sakura-voice-" : "felis-voice-")
                        + seq + ".wav");
        AudioManager audioManager = context.getSystemService(
                AudioManager.class);
        AudioFocusRequest focus = null;
        MediaPlayer playerRef = null;
        Runnable doneRef = null;
        try {
            java.nio.file.Files.write(file.toPath(), wav);
            // Read-aloud volume follows the device media
            // volume (2026-12-25 user request): always
            // USAGE_MEDIA, never reroute to the
            // notification/alarm stream when media is
            // muted, and never override the volume.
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
            currentIsSakura = sakura;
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
                activeDone.remove(thisDone[0]);
                if (currentPlayer == player) {
                    currentPlayer = null;
                    currentIsSakura = false;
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
            // A waiting Sakura wakes at this clip's tail
            // (remaining = SAKURA_OVERLAP_MS), not on the
            // 1s poll she may have scheduled earlier.
            if (!sakura && !sakuraQueue.isEmpty()) {
                tryDrainSakura();
            }
        } catch (Exception e) {
            Log.w(TAG, "voice play seq=" + seq
                    + " failed: " + e);
            prefs(context).edit().putString(
                    KEY_LAST_VOICE_ERROR,
                    String.valueOf(e)).apply();
            if (doneRef != null) activeDone.remove(doneRef);
            if (currentPlayer == playerRef) {
                currentPlayer = null;
                currentIsSakura = false;
            }
            if (currentDone == doneRef) currentDone = null;
            file.delete();
            if (audioManager != null && focus != null) {
                audioManager.abandonAudioFocusRequest(focus);
            }
            runNextVoice();
        }
    }

    /** Settings voice test (2026-12-25): replay the most
     *  recent chibi-tts clip so the user can verify the
     *  tablet voice actually sounds on this phone.
     *  Chibi path only; no clip yet means silence
     *  (2026-12-26 user request). Runs the download off
     *  the UI thread. */
    static void testVoice(Context context) {
        Context app = context.getApplicationContext();
        new Thread(() -> {
            long seq = prefs(app).getLong(
                    KEY_LAST_AUDIO_SEQ, 0);
            if (seq <= 0) {
                seq = prefs(app).getLong(KEY_LAST_SEQ, 0);
            }
            if (seq > 0) playAudio(app, seq, true);
        }, "felis-voice-test").start();
    }

    /** Read-aloud attributes: USAGE_MEDIA speech, so
     *  the chibi clip follows the device media volume
     *  exactly
     *  (2026-12-25 user request). No notification/alarm
     *  reroute and no app-side volume override. */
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

    /** RIFF/WAVE header check: an error body served with
     *  HTTP 200 is rejected (silent skip), not played. */
    static boolean isWav(byte[] bytes) {
        return bytes != null && bytes.length > 44
                && bytes[0] == 'R' && bytes[1] == 'I'
                && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'A'
                && bytes[10] == 'V' && bytes[11] == 'E';
    }

    private static void notifyMessage(
            Context context, String rawText) {
        notifyMessage(context, rawText, false);
    }

    private static void notifyMessage(
            Context context, String rawText,
            boolean sakura) {
        // Notification shows plain text only: bracketed
        // instructions and Markdown emphasis symbols are
        // stripped here, the body stays as-is in the tab
        // (2026-12-26 user request).
        String text = ChatMarkdown.notificationText(rawText);
        if (text.isEmpty()) text = "新しいメッセージ";
        ensureChannel(context);
        Intent open = new Intent(context,
                FelisNotificationActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                context, 4401, open,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(
                context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_message)
                .setContentTitle(sakura ? "サクラ" : "フェリス")
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle()
                        .bigText(text))
                .addAction(replyAction(context, "child"))
                .setAutoCancel(true)
                .setGroup(GROUP_KEY)
                .setGroupAlertBehavior(
                        Notification.GROUP_ALERT_CHILDREN)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(new Notification.Builder(
                        context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_message)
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

    /** Silent group summary enabling the Felis section.
     *  It carries the same reply action and tap target as
     *  the child: collapsed, the summary is what the shade
     *  shows, and a reply button that only exists after
     *  expanding reads as "cannot reply" (2026-12-25). */
    private static void postGroupSummary(
            Context context, NotificationManager manager) {
        Intent open = new Intent(context,
                FelisNotificationActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        manager.notify(SUMMARY_ID,
                new Notification.Builder(context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_message)
                        .setContentTitle("フェリス")
                        .setContentText("新しいメッセージ")
                        .addAction(replyAction(context, "summary"))
                        .setContentIntent(PendingIntent.getActivity(
                                context, 4401, open,
                                PendingIntent.FLAG_UPDATE_CURRENT
                                        | PendingIntent
                                                .FLAG_IMMUTABLE))
                        .setGroup(GROUP_KEY)
                        .setGroupSummary(true)
                        .setGroupAlertBehavior(
                                Notification.GROUP_ALERT_CHILDREN)
                        .setAutoCancel(true)
                        .setTimeoutAfter(30 * 60 * 1000L)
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
            Context context, String surface) {
        Intent reply = new Intent(
                context, FelisReplyActivity.class);
        reply.setAction(FelisReplyActivity.ACTION_REPLY);
        // Unique identity per surface: PendingIntent
        // equality ignores extras, so child/summary/failed
        // sharing one PI let the RemoteInput fill-in land
        // on the wrong (already-consumed) intent and the
        // typed reply never arrived (2026-12-25 report,
        // still failing after the NoDisplay fix).
        reply.setData(android.net.Uri.parse(
                "felis://reply/" + surface));
        reply.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int requestCode = "summary".equals(surface) ? 4403
                : "failed".equals(surface) ? 4404 : 4402;
        PendingIntent pending = PendingIntent.getActivity(
                context, requestCode, reply,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_MUTABLE);
        RemoteInput input = new RemoteInput.Builder(
                FelisReplyActivity.KEY_REPLY_TEXT)
                .setLabel("フェリスに返信")
                .setAllowFreeFormInput(true)
                .build();
        return new Notification.Action.Builder(
                R.drawable.ic_stat_message, "返信", pending)
                .addRemoteInput(input)
                .setAllowGeneratedReplies(false)
                .setSemanticAction(Notification.Action
                        .SEMANTIC_ACTION_REPLY)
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
                        .setSmallIcon(R.drawable.ic_stat_message)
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
                        .setSmallIcon(R.drawable.ic_stat_message)
                        .setContentTitle("フェリス")
                        .setContentText("送信できなかった"
                                + (detail.isEmpty() ? ""
                                        : " (" + detail + ")")
                                + ": " + text)
                        .addAction(replyAction(context, "failed"))
                        .setGroup(GROUP_KEY)
                        .setGroupAlertBehavior(
                                Notification.GROUP_ALERT_CHILDREN)
                        .setVisibility(
                                Notification.VISIBILITY_PRIVATE)
                        .build());
    }

    /** Persist a notification reply before posting it.
     *  The id prefix is "notif-" (in-app sends use
     *  "reply-") so the cloud queue shows which path a
     *  message actually took when diagnosing. */
    static synchronized void enqueueReply(
            Context context, String text) {
        java.util.List<String[]> queue = readOutbox(context);
        queue.add(new String[] {
                "notif-" + System.currentTimeMillis()
                        + "-" + (int) (Math.random()
                                * 1_000_000),
                text});
        writeOutbox(context, queue);
        prefs(context).edit()
                .remove(KEY_OUTBOX_FAILED).commit();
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
                    queue.add(new String[] {id, text});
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
            queue.add(0, new String[] {legacyId, legacyText});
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
                        .put("text", entry[1]));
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

    /** Post every queued outbox reply in order, removing
     *  each as it lands; stops at the first failure so
     *  order is preserved for the next retry. Returns ""
     *  when the queue is empty, else the failure detail. */
    static synchronized String drainOutbox(Context context) {
        java.util.List<String[]> queue = readOutbox(context);
        while (!queue.isEmpty()) {
            String[] head = queue.get(0);
            String detail = postReplyStatus(
                    context, head[0], head[1]);
            if (!detail.isEmpty()) {
                writeOutbox(context, queue);
                return detail;
            }
            queue.remove(0);
            writeOutbox(context, queue);
        }
        if (prefs(context).getBoolean(KEY_OUTBOX_FAILED,
                false)) {
            prefs(context).edit()
                    .remove(KEY_OUTBOX_FAILED).commit();
            NotificationManager manager =
                    context.getSystemService(
                            NotificationManager.class);
            if (manager != null) {
                manager.cancel(NOTIFICATION_ID);
                manager.cancel(SUMMARY_ID);
            }
        }
        return "";
    }

    /** Drain on a fresh thread and settle the shade
     *  notification with the result: dismissed on success,
     *  "送信できなかった (detail)" on failure (the entry
     *  stays queued for the poll-loop/job retry, whose
     *  eventual success dismisses the failure notice).
     *  The reply activity must finish synchronously (see
     *  FelisReplyActivity), so the post cannot live there;
     *  this thread plus the persisted queue is the path. */
    static Thread drainOutboxAsync(Context context) {
        Context app = context.getApplicationContext();
        Thread thread = new Thread(() -> {
            java.util.List<String> pending =
                    pendingOutboxTexts(app);
            String detail = drainOutbox(app);
            recordReplyStatus(app, detail.isEmpty()
                    ? "通知返信を送信した"
                    : "通知返信の送信に失敗: " + detail);
            NotificationManager manager =
                    app.getSystemService(
                            NotificationManager.class);
            if (manager == null) return;
            if (detail.isEmpty()) {
                manager.cancel(NOTIFICATION_ID);
                manager.cancel(SUMMARY_ID);
            } else {
                prefs(app).edit()
                        .putBoolean(KEY_OUTBOX_FAILED, true)
                        .commit();
                notifySendFailed(app,
                        pending.isEmpty() ? ""
                                : pending.get(0),
                        detail);
            }
        }, "felis-reply");
        thread.start();
        return thread;
    }

    /** Post one typed reply; returns "" on success or a
     *  short failure detail (HTTP code / exception) so the
     *  UI can show why (2026-12-25 reply failure report:
     *  queue stayed empty with no visible reason). */
    /** Responder mode: false = Museモード
     *  (default), true = LLM-jpモード. Read at send
     *  time, so chat tab, voice input, launcher and
     *  notification replies all follow the toggle. */
    static boolean llmjpMode(Context context) {
        return prefs(context).getBoolean(
                "llmjp-mode", false);
    }

    static void setLlmjpMode(Context context,
            boolean on) {
        prefs(context).edit()
                .putBoolean("llmjp-mode", on).apply();
    }

    static String modeLabel(boolean llmjp) {
        return llmjp ? "LLM-jpモード" : "Museモード";
    }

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
            // LLM-jpモード (2026-12-27): bridge answers
            // with local LLM-jp instead of forwarding
            // to the Muse main chat. History shared.
            if (llmjpMode(context)) {
                body.put("mode", "llmjp");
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

}
