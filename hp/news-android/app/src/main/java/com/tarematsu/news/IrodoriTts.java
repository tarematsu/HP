package com.tarematsu.news;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.StatFs;
import android.util.Base64;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

/**
 * On-device Irodori-TTS synthesis (2026-12-31 user
 * request): the tablet bridge attaches an emotion
 * prompt to each voice chunk and this class renders
 * it with the bundled irodori-cpu engine
 * (jniLibs/arm64-v8a/libirodori.so, exec'd from
 * nativeLibraryDir as a resident worker speaking
 * JSON Lines, same protocol as afjk/irodori-android).
 *
 * The 1.65 GB Q8_0 model is NOT in the APK: it is
 * downloaded once over Wi-Fi into
 * filesDir/irodori/model.gguf with size + SHA-256
 * verification (resumable via Range). Felis's voice
 * file is generated on device on first use from the
 * bundled reference WAV (assets/irodori/felis-ref.wav)
 * with the engine's `voice` command; a prebuilt
 * assets/irodori/voice.gguf, if ever bundled, is
 * preferred and skips generation. Generating on
 * device was chosen over bundling a prebuilt voice
 * file: no engine binary is available at build time
 * to produce one, and the reference WAV (1.3 MB) is
 * small enough to ship.
 *
 * Every failure returns null and the caller stays
 * silent (irodori-only-v1); no other TTS is used.
 * The model URL never reaches UI or logs.
 */
final class IrodoriTts {
    private static final String TAG = "IrodoriTts";
    private static final String PREFS = "irodori-tts";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_LAST_ERROR = "lastError";
    private static final String KEY_LAST_SYNTH_ERROR =
            "lastSynthError";

    // Irodori-TTS v5-Small-MF Q8_0 GGUF, pinned
    // revision (same model afjk/irodori-android uses).
    static final long MODEL_BYTES = 1647491296L;
    private static final String MODEL_SHA256 =
            "4f490910588f6ca63165a397c822f7435d438830bbcbb"
                    + "68b36682c96b163d507";
    private static final String MODEL_URL =
            "https://huggingface.co/sakasegawa/"
                    + "Irodori-TTS-v5-Small-MF-GGUF/resolve/"
                    + "6b7f6db8ff613a2c176af66abca74abef3164246/"
                    + "Irodori-TTS-1.3B-MF-v5-Q8_0.gguf";

    private static final int MAX_TEXT_CHARS = 500;
    private static final int MAX_CAPTION_CHARS = 500;
    // Worker start = model load; generous, but the
    // caller's freshness deadline still caps it.
    private static final long WORKER_START_MS = 60_000;
    private static final long VOICE_GEN_MS = 180_000;
    // After a worker/voice failure, fall back fast
    // instead of paying the load cost per sentence.
    private static final long WORKER_FAIL_COOLDOWN_MS =
            60_000;
    private static final long VOICE_FAIL_COOLDOWN_MS =
            600_000;
    // Resident model RAM is returned when idle.
    private static final long IDLE_STOP_MS = 600_000;
    private static final int MAX_PCM_SECONDS = 60;

    enum ModelState { MISSING, DOWNLOADING, READY, ERROR }

    /** Parsed emotion prompt from a voice chunk. */
    static final class Prompt {
        final String taggedText;
        final String styleCaption;
        final double speed;
        final String emotion;
        final double intensity;

        Prompt(String taggedText, String styleCaption,
                double speed, String emotion,
                double intensity) {
            this.taggedText = taggedText;
            this.styleCaption = styleCaption;
            this.speed = speed;
            this.emotion = emotion;
            this.intensity = intensity;
        }
    }

    private IrodoriTts() {}

    // ---- pure logic (unit-tested) ----

    static double clampSpeed(double speedDelta) {
        if (Double.isNaN(speedDelta)) return 1.0;
        return Math.max(0.5, Math.min(2.0,
                1.0 + speedDelta));
    }

    static double clampIntensity(double intensity) {
        if (Double.isNaN(intensity)) return 0.0;
        return Math.max(0.0, Math.min(1.0, intensity));
    }

    /** Synthesis budget by sentence length, capped. */
    static long timeoutMs(int textChars) {
        long ms = 8_000L + Math.max(0, textChars) * 150L;
        return Math.max(10_000L, Math.min(20_000L, ms));
    }

    /**
     * Parse the chunk's "irodori" object
     * {emotion,intensity,style_caption,tagged_text,
     * speed_delta}. Null when absent/unusable, which
     * means the caller builds a plainPrompt. tagged_text
     * falls back to the chunk's plain text; the style
     * caption is optional (emotion already rides in
     * the tagged text).
     */
    static Prompt parsePrompt(JSONObject chunk) {
        if (chunk == null) return null;
        JSONObject irodori = chunk.optJSONObject("irodori");
        if (irodori == null) return null;
        String tagged = irodori.optString(
                "tagged_text", "").trim();
        if (tagged.isEmpty()) {
            tagged = chunk.optString("text", "").trim();
        }
        if (tagged.isEmpty()) return null;
        if (tagged.length() > MAX_TEXT_CHARS) {
            tagged = tagged.substring(0, MAX_TEXT_CHARS);
        }
        String caption = irodori.optString(
                "style_caption", "").trim();
        if (caption.length() > MAX_CAPTION_CHARS) {
            caption = caption.substring(0, MAX_CAPTION_CHARS);
        }
        return new Prompt(tagged, caption,
                clampSpeed(irodori.optDouble(
                        "speed_delta", 0.0)),
                irodori.optString("emotion", ""),
                clampIntensity(irodori.optDouble(
                        "intensity", 0.0)));
    }

    /**
     * Pure decision, unit-tested: synthesize on device
     * only when the toggle is on and engine + model are
     * present. Anything else is silence (irodori-only-v1:
     * there is no other voice route).
     */
    static boolean shouldSynthesize(boolean enabled,
            boolean enginePresent, boolean modelReady) {
        return enabled && enginePresent && modelReady;
    }

    /** Prompt for a sentence that arrived without a
     *  bridge plan (legacy chunk / voice test): calm
     *  delivery, still Irodori. Null on empty text. */
    static Prompt plainPrompt(String text) {
        String tagged = text == null ? "" : text.trim();
        if (tagged.isEmpty()) return null;
        if (tagged.length() > MAX_TEXT_CHARS) {
            tagged = tagged.substring(0, MAX_TEXT_CHARS);
        }
        // irodori-rich-v1: plan-less sentences still
        // get a warm, smiling, expressive delivery.
        String rich = tagged.startsWith("[")
                ? tagged
                : "[warm, smiling, expressive]" + tagged;
        return new Prompt(rich,
                "自然な笑みと温かさを声に含め、"
                        + "会話らしく抑揚をつける。"
                        + "文のまとまりごとに軽く息を置き、"
                        + "語尾まで明瞭に届ける。",
                1.0, "calm", 0.55);
    }

    /**
     * Temp voice output name. Must end in .gguf: the
     * engine's `voice` command rejects any other suffix
     * before loading the model, which is exactly how
     * the old .part name failed on device every time
     * (irodori-voice-v1, 2026-12-31).
     */
    /**
     * irodori-h7n5b-v1 adoption (2026-12-31): H7n5b is a
     * zero-shot reference voice; no training was done.
     * Versioning this cache name invalidates the old
     * voice.gguf generated from the previous reference.
     */
    static String voiceFileName() {
        return "voice-h7n5b.gguf";
    }

    static String voiceTmpName() {
        return "voice-h7n5b.part.gguf";
    }

    /**
     * Last non-empty engine output line, paths stripped
     * and capped, for the settings error line. Empty
     * when the engine said nothing.
     */
    static String engineTail(String raw) {
        if (raw == null) return "";
        String last = "";
        for (String line : raw.split("\\n")) {
            String trimmed = line.trim();
            if (!trimmed.isEmpty()) last = trimmed;
        }
        last = last.replaceAll("/[^\\s]+", "<path>");
        return last.length() > 80
                ? last.substring(last.length() - 80) : last;
    }

    /**
     * irodori-rich-v1: delivery caption with the plan's
     * intensity folded in. Bridge v2 captions already
     * carry a strength phrase; older/plain plans get
     * one here so intensity is never parsed-and-ignored.
     */
    static String effectiveCaption(Prompt prompt) {
        String caption = prompt.styleCaption == null
                ? "" : prompt.styleCaption.trim();
        if (caption.isEmpty()) {
            caption = "自然な笑みと温かさを声に含め、"
                    + "会話らしく抑揚をつけて話す。";
        }
        if (caption.contains("感情を")) return caption;
        if ("serious".equals(prompt.emotion)) {
            return caption
                    + " 温かさを保ち、要点を明瞭に強調する。";
        }
        if (prompt.intensity >= 0.85) {
            return caption + " 感情を強く豊かに表し、"
                    + "抑揚・息遣い・間の変化をはっきり付ける。";
        }
        if (prompt.intensity >= 0.65) {
            return caption + " 感情を豊かに表し、"
                    + "抑揚と間を自然に付ける。";
        }
        if (prompt.intensity <= 0.45) {
            return caption
                    + " 強く押し出さず、自然な控えめさで。";
        }
        return caption + " 温かさと表情を自然に含める。";
    }

    /**
     * irodori-rich-v1: speed delta scaled by intensity
     * (strong feeling moves tempo more), bounded to a
     * range that stays intelligible on device.
     */
    static double effectiveSpeed(Prompt prompt) {
        double delta = (prompt.speed - 1.0)
                * (0.75 + 0.55 * prompt.intensity);
        return Math.max(0.84, Math.min(1.16, 1.0 + delta));
    }

    static int progressPercent(long done, long total) {
        if (total <= 0 || done <= 0) return 0;
        return (int) Math.min(100, done * 100 / total);
    }

    /** Fixed phrase for the settings voice test, so
     *  the test exercises the real emotion-prompt
     *  synthesis path instead of replaying an old
     *  Irodori clip (2026-12-31 silent-test report). */
    static Prompt testPrompt() {
        return new Prompt(
                "[bright, affectionate, smiling, "
                        + "very expressive]こんにちは、ゆうき。"
                        + "フェリスだよ。読み上げテストだよ。",
                "笑みのある明るい声で、近くで話しかける"
                        + "ように弾ませて伝える。感情を強く"
                        + "豊かに表し、抑揚・息遣い・間の"
                        + "変化をはっきり付ける。",
                0.99, "joy", 0.95);
    }

    /** Last synthesis/worker/voice failure, short and
     *  path-free, for the settings screen. Empty when
     *  the last synthesis succeeded (or none ran). */
    static String lastErrorText(Context context) {
        return prefs(context).getString(
                KEY_LAST_SYNTH_ERROR, "");
    }

    private static void recordError(Context app,
            String stage, Exception e) {
        String detail = e == null ? ""
                : e.getClass().getSimpleName()
                        + (e.getMessage() == null ? ""
                                : ": " + e.getMessage());
        // Never surface file paths in settings/logs.
        detail = detail.replaceAll("/[^\\s]+", "<path>");
        if (detail.length() > 120) {
            detail = detail.substring(0, 120);
        }
        prefs(app).edit().putString(KEY_LAST_SYNTH_ERROR,
                stage + " " + detail).apply();
    }

    // ---- prefs / paths ----

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(
                PREFS, Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context) {
        return prefs(context).getBoolean(KEY_ENABLED, true);
    }

    static void setEnabled(Context context, boolean value) {
        prefs(context).edit()
                .putBoolean(KEY_ENABLED, value).apply();
        if (!value) stopWorker();
    }

    private static File dir(Context context) {
        File dir = new File(context.getFilesDir(), "irodori");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    static File modelFile(Context context) {
        return new File(dir(context), "model.gguf");
    }

    private static File voiceFile(Context context) {
        return new File(dir(context), voiceFileName());
    }

    private static File engineFile(Context context) {
        return new File(context.getApplicationInfo()
                .nativeLibraryDir, "libirodori.so");
    }

    static boolean modelReady(Context context) {
        return modelFile(context).length() == MODEL_BYTES;
    }

    static boolean enginePresent(Context context) {
        File engine = engineFile(context);
        return engine.isFile() && engine.canExecute();
    }

    /** Cheap gate for the chunk path; no IO beyond
     *  two stat calls, safe on the poll thread. */
    static boolean available(Context context) {
        return shouldSynthesize(enabled(context),
                enginePresent(context), modelReady(context));
    }

    // ---- model download ----

    private static volatile boolean downloading;
    private static volatile long downloadDone;
    private static volatile String downloadError = "";

    static ModelState modelState(Context context) {
        if (modelReady(context)) return ModelState.READY;
        if (downloading) return ModelState.DOWNLOADING;
        if (!downloadError.isEmpty()
                || !prefs(context).getString(
                        KEY_LAST_ERROR, "").isEmpty()) {
            return ModelState.ERROR;
        }
        return ModelState.MISSING;
    }

    /** Settings line; never contains the URL. */
    static String statusText(Context context) {
        if (!enginePresent(context)) {
            return "Irodoriエンジン: 未同梱"
                    + "（アプリ更新で直るよ）";
        }
        switch (modelState(context)) {
            case READY: {
                String error = lastErrorText(context);
                return "Irodoriモデル: 利用可能"
                        + (error.isEmpty() ? ""
                                : "（直近エラー: " + error
                                        + "）");
            }
            case DOWNLOADING:
                return "Irodoriモデル: 取得中 "
                        + progressPercent(downloadDone,
                                MODEL_BYTES) + "%";
            case ERROR:
                return "Irodoriモデル: 取得失敗"
                        + "（Wi-Fiで再取得できるよ）";
            default:
                return "Irodoriモデル: 未取得（約1.65GB）";
        }
    }

    /**
     * Start the one-time model download. Returns null
     * when started (or already ready/downloading), or
     * a short user-facing reason it cannot start.
     * Wi-Fi only: a connected Wi-Fi whose traffic is
     * not on cellular; re-checked during the transfer
     * so leaving Wi-Fi aborts instead of billing the
     * mobile plan. The partial file is kept and the
     * next attempt resumes with Range.
     */
    static String startDownload(Context context) {
        Context app = context.getApplicationContext();
        if (modelReady(app)) return null;
        if (downloading) return null;
        if (!wifiDownloadAllowed(app)) {
            return "Wi-Fi接続のときだけ取得できるよ";
        }
        long free = new StatFs(app.getFilesDir().getPath())
                .getAvailableBytes();
        long have = partFile(app).length();
        if (free < (MODEL_BYTES - have) + 200_000_000L) {
            return "空き容量が足りないよ（約1.9GB必要）";
        }
        synchronized (IrodoriTts.class) {
            if (downloading) return null;
            downloading = true;
        }
        downloadError = "";
        prefs(app).edit().remove(KEY_LAST_ERROR).apply();
        Thread thread = new Thread(
                () -> downloadModel(app), "irodori-download");
        thread.setDaemon(true);
        thread.start();
        return null;
    }

    private static boolean wifiDownloadAllowed(
            Context context) {
        return TrustedWifi.isOnWifi(context)
                && !TrustedWifi.isActiveCellular(context);
    }

    private static File partFile(Context context) {
        return new File(dir(context), "model.gguf.part");
    }

    private static void downloadModel(Context app) {
        File part = partFile(app);
        try {
            MessageDigest digest =
                    MessageDigest.getInstance("SHA-256");
            long size = 0;
            if (part.isFile() && part.length() > 0
                    && part.length() < MODEL_BYTES) {
                // Resume: hash what is already on disk so
                // the final SHA covers the whole file.
                try (InputStream in = new BufferedInputStream(
                        new FileInputStream(part))) {
                    byte[] buffer = new byte[1024 * 1024];
                    for (int n; (n = in.read(buffer)) != -1;) {
                        digest.update(buffer, 0, n);
                        size += n;
                    }
                }
            } else if (part.exists()) {
                part.delete();
            }
            downloadDone = size;
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(MODEL_URL).openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(30_000);
            conn.setReadTimeout(60_000);
            if (size > 0) {
                conn.setRequestProperty(
                        "Range", "bytes=" + size + "-");
            }
            int code = conn.getResponseCode();
            if (size > 0 && code == 200) {
                // Server ignored Range: start over.
                part.delete();
                digest.reset();
                size = 0;
                downloadDone = 0;
            } else if (code != 200 && code != 206) {
                throw new IllegalStateException(
                        "HTTP " + code);
            }
            long lastWifiCheck = System.currentTimeMillis();
            try (InputStream in = new BufferedInputStream(
                            conn.getInputStream());
                    OutputStream out = new BufferedOutputStream(
                            new FileOutputStream(part, size > 0))) {
                byte[] buffer = new byte[1024 * 1024];
                for (int n; (n = in.read(buffer)) != -1;) {
                    size += n;
                    if (size > MODEL_BYTES) {
                        throw new IllegalStateException(
                                "size mismatch");
                    }
                    digest.update(buffer, 0, n);
                    out.write(buffer, 0, n);
                    downloadDone = size;
                    long now = System.currentTimeMillis();
                    if (now - lastWifiCheck > 5_000) {
                        lastWifiCheck = now;
                        if (!wifiDownloadAllowed(app)) {
                            throw new IllegalStateException(
                                    "wifi lost");
                        }
                    }
                }
            } finally {
                conn.disconnect();
            }
            StringBuilder hash = new StringBuilder();
            for (byte b : digest.digest()) {
                hash.append(Character.forDigit(
                        (b & 0xff) >> 4, 16));
                hash.append(Character.forDigit(b & 0xf, 16));
            }
            if (size != MODEL_BYTES
                    || !MODEL_SHA256.contentEquals(hash)) {
                part.delete();
                throw new IllegalStateException(
                        "verify mismatch");
            }
            File model = modelFile(app);
            if (model.exists()) model.delete();
            if (!part.renameTo(model)) {
                throw new IllegalStateException(
                        "install failed");
            }
            Log.i(TAG, "model installed");
            // Voice file + worker warm-up off this thread
            // so settings progress settles immediately.
            maybeWarmUp(app);
        } catch (Exception e) {
            // No URL / no detail beyond the failure class.
            Log.w(TAG, "model download failed: "
                    + e.getClass().getSimpleName() + " "
                    + e.getMessage());
            downloadError = "failed";
            prefs(app).edit().putString(
                    KEY_LAST_ERROR, "failed").apply();
        } finally {
            downloading = false;
            downloadDone = 0;
        }
    }

    // ---- worker ----

    private static final ReentrantLock synthLock =
            new ReentrantLock();
    private static final ScheduledExecutorService watchdog =
            Executors.newSingleThreadScheduledExecutor(r -> {
                Thread t = new Thread(r, "irodori-watchdog");
                t.setDaemon(true);
                return t;
            });
    private static Process worker;
    private static BufferedReader workerOut;
    private static BufferedWriter workerIn;
    private static int sampleRate;
    private static int requestSeq;
    private static volatile boolean synthesizing;
    private static volatile long lastUsedAt;
    private static volatile long workerFailAt;
    private static volatile long voiceFailAt;
    private static volatile boolean warmingUp;

    /**
     * Load the model ahead of the first chunk (called
     * from the poll loop while speech is allowed and
     * after model install / toggle-on) so the first
     * sentence does not pay model load inside its
     * freshness window. No-op unless everything is
     * present; failures cool down inside ensureWorker.
     */
    static void maybeWarmUp(Context context) {
        Context app = context.getApplicationContext();
        if (warmingUp || synthesizing || workerAlive()
                || !available(app)) {
            return;
        }
        if (System.currentTimeMillis() - workerFailAt
                < WORKER_FAIL_COOLDOWN_MS) {
            return;
        }
        synchronized (IrodoriTts.class) {
            if (warmingUp) return;
            warmingUp = true;
        }
        Thread thread = new Thread(() -> {
            try {
                synthLock.lock();
                try {
                    ensureWorker(app, System.currentTimeMillis()
                            + WORKER_START_MS + VOICE_GEN_MS);
                } finally {
                    synthLock.unlock();
                }
            } catch (Exception ignored) {
                // Fallback path reports nothing; the
                // cooldown keeps this from spinning.
            } finally {
                warmingUp = false;
            }
        }, "irodori-warmup");
        thread.setDaemon(true);
        thread.start();
    }

    private static boolean workerAlive() {
        Process process = worker;
        return process != null && process.isAlive();
    }

    /** Caller holds synthLock. */
    private static void stopWorkerLocked() {
        Process process = worker;
        worker = null;
        workerOut = null;
        workerIn = null;
        if (process != null) process.destroy();
    }

    static void stopWorker() {
        // Destroy without the lock: a synthesis blocked
        // reading stdout must wake up (EOF) and unwind
        // through its own error path.
        Process process = worker;
        worker = null;
        workerOut = null;
        workerIn = null;
        if (process != null) process.destroy();
    }

    /**
     * Latest-wins interrupt: abandon an in-flight
     * synthesis. The protocol has no cancel, so the
     * worker is destroyed and the blocked reader sees
     * EOF and discards the result; the next sentence
     * restarts the worker (model reload) instead of
     * queueing behind stale speech. No-op when idle,
     * so the resident model survives normal message
     * turnover.
     */
    static void abandonInFlight() {
        if (synthesizing) stopWorker();
    }

    /** Caller holds synthLock. True when ready. */
    private static boolean ensureWorker(Context app,
            long deadlineMs) throws Exception {
        if (workerAlive()) {
            lastUsedAt = System.currentTimeMillis();
            return true;
        }
        stopWorkerLocked();
        if (System.currentTimeMillis() - workerFailAt
                < WORKER_FAIL_COOLDOWN_MS) {
            return false;
        }
        if (!enginePresent(app) || !modelReady(app)) {
            return false;
        }
        File voice = ensureVoice(app, deadlineMs);
        if (voice == null) {
            // Throttle warm-up retries; the voice
            // cooldown itself is longer.
            workerFailAt = System.currentTimeMillis();
            return false;
        }
        Process process = null;
        try {
            process = new ProcessBuilder(
                    engineFile(app).getPath(),
                    "worker", modelFile(app).getPath(),
                    "--threads", "4",
                    "--precision", "int8",
                    "--add-voice", "felis=" + voice.getPath())
                    .redirectError(new File(app.getCacheDir(),
                            "irodori-worker.log"))
                    .start();
            worker = process;
            workerOut = new BufferedReader(
                    new InputStreamReader(
                            process.getInputStream(),
                            StandardCharsets.UTF_8));
            workerIn = new BufferedWriter(
                    new OutputStreamWriter(
                            process.getOutputStream(),
                            StandardCharsets.UTF_8));
            ScheduledFuture<?> kill = scheduleKill(
                    process, deadlineMs);
            JSONObject ready;
            try {
                String line = workerOut.readLine();
                if (line == null) {
                    throw new IllegalStateException(
                            "worker exited");
                }
                ready = new JSONObject(line);
            } finally {
                kill.cancel(false);
            }
            if (!"ready".equals(ready.optString("type"))) {
                throw new IllegalStateException(
                        "worker not ready");
            }
            sampleRate = ready.getJSONObject("model")
                    .getInt("sample_rate");
            if (sampleRate <= 0) {
                throw new IllegalStateException(
                        "bad sample rate");
            }
            lastUsedAt = System.currentTimeMillis();
            scheduleIdleStop();
            Log.i(TAG, "worker ready rate=" + sampleRate);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "worker start failed: "
                    + e.getClass().getSimpleName());
            recordError(app, "worker", e);
            workerFailAt = System.currentTimeMillis();
            stopWorkerLocked();
            if (process != null) process.destroy();
            return false;
        }
    }

    private static ScheduledFuture<?> scheduleKill(
            Process process, long deadlineMs) {
        long delay = Math.max(0,
                deadlineMs - System.currentTimeMillis());
        return watchdog.schedule(process::destroy,
                delay, TimeUnit.MILLISECONDS);
    }

    private static void scheduleIdleStop() {
        watchdog.schedule(() -> {
            if (!synthesizing && workerAlive()
                    && System.currentTimeMillis() - lastUsedAt
                            >= IDLE_STOP_MS) {
                Log.i(TAG, "worker idle stop");
                stopWorker();
            } else if (workerAlive()) {
                scheduleIdleStop();
            }
        }, IDLE_STOP_MS, TimeUnit.MILLISECONDS);
    }

    /**
     * Felis voice file: existing file, else bundled
     * prebuilt asset, else generate from the bundled
     * reference WAV with the engine `voice` command.
     * Caller holds synthLock. Null on failure (cooled
     * down so a broken voice does not retry per chunk).
     */
    private static File ensureVoice(Context app,
            long deadlineMs) {
        File voice = voiceFile(app);
        if (voice.isFile() && voice.length() > 1024) {
            return voice;
        }
        if (System.currentTimeMillis() - voiceFailAt
                < VOICE_FAIL_COOLDOWN_MS) {
            return null;
        }
        try {
            if (copyAsset(app, "irodori/voice.gguf", voice)) {
                return voice;
            }
            File ref = new File(dir(app), "felis-ref.wav");
            if (!copyAsset(app, "irodori/felis-ref.wav", ref)) {
                throw new IllegalStateException(
                        "reference missing");
            }
            File tmp = new File(dir(app), voiceTmpName());
            if (tmp.exists()) tmp.delete();
            Process process = new ProcessBuilder(
                    engineFile(app).getPath(),
                    "voice", "--model",
                    modelFile(app).getPath(),
                    ref.getPath(), tmp.getPath())
                    .redirectErrorStream(true)
                    .start();
            // Drain output so the engine cannot block on
            // a full pipe; keep only a capped tail so a
            // failure names its reason in settings
            // (paths stripped in engineTail/recordError).
            StringBuilder engineLog = new StringBuilder();
            Thread drain = new Thread(() -> {
                try (InputStream in =
                        process.getInputStream()) {
                    byte[] buffer = new byte[8192];
                    for (int n; (n = in.read(buffer)) != -1;) {
                        synchronized (engineLog) {
                            engineLog.append(new String(
                                    buffer, 0, n,
                                    StandardCharsets.UTF_8));
                            if (engineLog.length() > 4096) {
                                engineLog.delete(0,
                                        engineLog.length()
                                                - 4096);
                            }
                        }
                    }
                } catch (Exception ignored) {
                }
            }, "irodori-voice-drain");
            drain.setDaemon(true);
            drain.start();
            long waitMs = Math.max(1_000, Math.min(
                    VOICE_GEN_MS,
                    deadlineMs - System.currentTimeMillis()));
            boolean done = process.waitFor(
                    waitMs, TimeUnit.MILLISECONDS);
            if (!done) process.destroyForcibly();
            drain.join(1_000);
            if (!done || process.exitValue() != 0
                    || !isGguf(tmp)) {
                tmp.delete();
                String tail;
                synchronized (engineLog) {
                    tail = engineTail(engineLog.toString());
                }
                throw new IllegalStateException(
                        "voice generation failed rc="
                                + (done ? process.exitValue()
                                        : "timeout")
                                + (tail.isEmpty() ? ""
                                        : " " + tail));
            }
            if (voice.exists()) voice.delete();
            if (!tmp.renameTo(voice)) {
                tmp.delete();
                throw new IllegalStateException(
                        "voice install failed");
            }
            // Best-effort cleanup of the pre-H7n5b cache.
            new File(dir(app), "voice.gguf").delete();
            ref.delete();
            Log.i(TAG, "voice file generated");
            return voice;
        } catch (Exception e) {
            Log.w(TAG, "voice ensure failed: "
                    + e.getClass().getSimpleName());
            recordError(app, "voice", e);
            voiceFailAt = System.currentTimeMillis();
            return null;
        }
    }

    private static boolean copyAsset(Context app,
            String asset, File dest) {
        try (InputStream in = app.getAssets().open(asset);
                OutputStream out = new BufferedOutputStream(
                        new FileOutputStream(dest))) {
            byte[] buffer = new byte[8192];
            for (int n; (n = in.read(buffer)) != -1;) {
                out.write(buffer, 0, n);
            }
            return dest.length() > 1024;
        } catch (Exception e) {
            dest.delete();
            return false;
        }
    }

    private static boolean isGguf(File file) {
        if (!file.isFile() || file.length() <= 1024) {
            return false;
        }
        try (InputStream in = new FileInputStream(file)) {
            byte[] magic = new byte[4];
            return in.read(magic) == 4
                    && magic[0] == 'G' && magic[1] == 'G'
                    && magic[2] == 'U' && magic[3] == 'F';
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Synthesize one sentence to a temp WAV in cache.
     * Blocks the caller (the dedicated voice executor,
     * never the poll or main thread); at most one
     * synthesis runs at a time. Null on any failure /
     * timeout / abandon, meaning silent skip. The
     * deadline caps worker start + synthesis together
     * so a stale sentence is never rendered late; on
     * timeout the worker is destroyed because the
     * protocol stream would otherwise desync.
     */
    static File synthesize(Context context, Prompt prompt,
            long deadlineMs) {
        Context app = context.getApplicationContext();
        if (prompt == null) return null;
        if (!available(app)) {
            // Record which gate closed so settings can
            // say why instead of silent (engine missing
            // shipped once via the manual APK pipeline).
            recordError(app, "unavailable",
                    new IllegalStateException(
                            !enabled(app) ? "toggle off"
                            : !enginePresent(app)
                                    ? "engine missing"
                                    : "model missing"));
            return null;
        }
        long budget = Math.min(deadlineMs,
                System.currentTimeMillis()
                        + timeoutMs(prompt.taggedText.length())
                        // Cold worker load rides on top of
                        // the synthesis budget, still inside
                        // the caller's freshness deadline.
                        + (workerAlive() ? 0 : WORKER_START_MS
                                + (voiceFile(app).isFile()
                                        ? 0 : VOICE_GEN_MS)));
        boolean locked;
        try {
            locked = synthLock.tryLock(Math.max(0,
                    budget - System.currentTimeMillis()),
                    TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        }
        if (!locked) return null;
        File wav = null;
        try {
            if (!ensureWorker(app, budget)) return null;
            synthesizing = true;
            String id = Integer.toString(++requestSeq);
            JSONObject request = new JSONObject()
                    .put("type", "synthesize")
                    .put("id", id)
                    .put("text", prompt.taggedText)
                    .put("voice", "felis")
                    .put("language", "ja")
                    .put("speed", effectiveSpeed(prompt));
            // irodori-rich-v1: instructions always ride,
            // with intensity folded into the caption.
            request.put("instructions",
                    effectiveCaption(prompt));
            long start = System.currentTimeMillis();
            workerIn.write(request.toString());
            workerIn.newLine();
            workerIn.flush();
            wav = File.createTempFile(
                    "felis-irodori-", ".wav", app.getCacheDir());
            long pcmBytes = 0;
            long maxPcm = (long) MAX_PCM_SECONDS
                    * sampleRate * 2;
            ScheduledFuture<?> kill = scheduleKill(
                    worker, budget);
            try (RandomAccessFile out =
                    new RandomAccessFile(wav, "rw")) {
                out.setLength(0);
                out.seek(44);
                for (;;) {
                    String line = workerOut.readLine();
                    if (line == null) {
                        throw new IllegalStateException(
                                "worker exited");
                    }
                    JSONObject message = new JSONObject(line);
                    if (!id.equals(message.optString("id"))) {
                        throw new IllegalStateException(
                                "response mismatch");
                    }
                    String type = message.optString("type");
                    if ("chunk".equals(type)) {
                        byte[] pcm = Base64.decode(
                                message.getString("pcm"),
                                Base64.DEFAULT);
                        pcmBytes += pcm.length;
                        if (pcmBytes > maxPcm) {
                            throw new IllegalStateException(
                                    "audio too long");
                        }
                        out.write(pcm);
                    } else if ("end".equals(type)) {
                        long samples =
                                message.optLong("samples", -1);
                        if (samples <= 0
                                || pcmBytes != samples * 2) {
                            throw new IllegalStateException(
                                    "audio incomplete");
                        }
                        writeWavHeader(out, pcmBytes,
                                sampleRate);
                        break;
                    } else {
                        throw new IllegalStateException(
                                "worker error");
                    }
                }
            } finally {
                kill.cancel(false);
            }
            lastUsedAt = System.currentTimeMillis();
            prefs(app).edit()
                    .remove(KEY_LAST_SYNTH_ERROR).apply();
            Log.i(TAG, "synthesized chars="
                    + prompt.taggedText.length()
                    + " ms=" + (System.currentTimeMillis()
                            - start)
                    + " audioMs=" + (pcmBytes / 2 * 1000
                            / sampleRate));
            File result = wav;
            wav = null;
            return result;
        } catch (Exception e) {
            Log.w(TAG, "synthesize failed: "
                    + e.getClass().getSimpleName());
            recordError(app, "synthesize", e);
            // Stream state unknown after any failure;
            // restart clean next time (cooldown applies
            // only to start failures, so a one-off synth
            // error does not silence the next sentence).
            stopWorkerLocked();
            return null;
        } finally {
            synthesizing = false;
            if (wav != null) wav.delete();
            synthLock.unlock();
        }
    }

    private static void writeWavHeader(RandomAccessFile out,
            long pcmBytes, int rate) throws Exception {
        out.seek(0);
        out.writeBytes("RIFF");
        out.writeInt(Integer.reverseBytes(
                (int) (pcmBytes + 36)));
        out.writeBytes("WAVEfmt ");
        out.writeInt(Integer.reverseBytes(16));
        out.writeShort(Short.reverseBytes((short) 1));
        out.writeShort(Short.reverseBytes((short) 1));
        out.writeInt(Integer.reverseBytes(rate));
        out.writeInt(Integer.reverseBytes(rate * 2));
        out.writeShort(Short.reverseBytes((short) 2));
        out.writeShort(Short.reverseBytes((short) 16));
        out.writeBytes("data");
        out.writeInt(Integer.reverseBytes((int) pcmBytes));
    }
}
