package com.tarematsu.news;

import android.content.Context;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/** Bundled on-device chibi-tts in an isolated, asset-only WebView. */
final class ChibiTts {
    private static final String PREFS = "chibi-tts";
    private static final String ORIGIN = "https://felis-chibi.local/";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final AtomicLong IDS = new AtomicLong();
    private static volatile WebView web;
    private static volatile boolean ready;
    private static volatile boolean broken;
    private static volatile String lastError = "";
    private static volatile long generation;
    private static volatile boolean assetsChecked;
    private static volatile boolean assetsOk;
    private static final java.util.concurrent.ConcurrentHashMap<String, Result> pending = new java.util.concurrent.ConcurrentHashMap<>();
    private static final class Result {
        final CountDownLatch latch = new CountDownLatch(1);
        volatile int rate;
        volatile byte[] pcm;
        volatile String error = "";
    }
    private ChibiTts() {}

    static boolean enabled(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("enabled", true); }
    static void setEnabled(Context c, boolean value) { c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("enabled", value).apply(); }
    static boolean available(Context c) { return enabled(c) && assetsPresent(c); }
    static String statusText(Context c) {
        if (!enabled(c)) return "chibi読み上げ: OFF";
        if (!assetsPresent(c)) return "chibiモデル: 同梱データなし";
        if (!lastError.isEmpty()) return "chibiモデル: 読み込みエラー";
        return ready ? "chibiモデル: 準備完了" : "chibiモデル: 読み込み中";
    }
    static String lastErrorText() { return lastError; }
    static String lastErrorText(Context c) { return lastError; }
    static String testText() { return "こんにちは。読み上げのテストです。"; }

    static boolean assetsPresent(Context c) {
        if (!assetsChecked) synchronized (ChibiTts.class) {
            if (!assetsChecked) {
                try {
                    for (String name : new String[] { "chibi/tts.html", "chibi/voice/chibi-tts-felis-int4.gguf", "chibi/models/chibi-yomi/chibi-runtime/chibi-yomi-int4.gguf", "chibi/models/chibi-yomi/words.tsv" }) c.getAssets().open(name).close();
                    assetsOk = true;
                } catch (Exception ignored) { assetsOk = false; }
                assetsChecked = true;
            }
        }
        return assetsOk;
    }

    static void maybeWarmUp(Context c) {
        // One-time cleanup: the previous engine kept a
        // ~1.65GB downloaded model + generated voice in
        // filesDir; chibi is fully bundled, so reclaim it.
        deleteTree(new File(c.getFilesDir(), "irodori"));
        if (!enabled(c) || !assetsPresent(c) || (ready && !broken)) return;
        Context app = c.getApplicationContext();
        MAIN.post(() -> ensureWeb(app));
    }
    private static void ensureWeb(Context app) {
        if (web != null && !broken) return;
        WebView old = web; web = null; ready = false; broken = false;
        if (old != null) old.destroy();
        WebView w = new WebView(app);
        w.getSettings().setJavaScriptEnabled(true);
        w.getSettings().setDomStorageEnabled(false);
        w.getSettings().setAllowFileAccess(false);
        w.getSettings().setAllowContentAccess(false);
        // No setBlockNetworkLoads: it can also block the
        // intercepted asset origin. shouldInterceptRequest
        // below serves only felis-chibi.local from assets
        // and 404s everything else, so no network load
        // can succeed.
        w.addJavascriptInterface(new Bridge(), "ChibiBridge");
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return !url.startsWith(ORIGIN); }
            @Override public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) { return !request.getUrl().toString().startsWith(ORIGIN); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                if (!url.startsWith(ORIGIN)) return response(404, "text/plain", new byte[0]);
                String path = url.substring(ORIGIN.length()).split("[?#]", 2)[0];
                if (path.isEmpty() || path.contains("..") || path.startsWith("/")) return response(404, "text/plain", new byte[0]);
                try (InputStream in = app.getAssets().open("chibi/" + path); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] b = new byte[32768]; int n; while ((n = in.read(b)) >= 0) out.write(b, 0, n);
                    String mime = path.endsWith(".html") ? "text/html" : path.endsWith(".js") || path.endsWith(".mjs") ? "text/javascript" : path.endsWith(".wasm") ? "application/wasm" : path.endsWith(".tsv") ? "text/plain" : "application/octet-stream";
                    return response(200, mime, out.toByteArray());
                } catch (Exception e) { return response(404, "text/plain", new byte[0]); }
            }
            @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                broken = true; ready = false; web = null;
                for (Result r : pending.values()) { r.error = "WebViewを再起動します"; r.latch.countDown(); }
                return true;
            }
        });
        web = w; w.loadUrl(ORIGIN + "tts.html");
    }
    private static WebResourceResponse response(int code, String mime, byte[] data) {
        return new WebResourceResponse(mime, "UTF-8", code, code == 200 ? "OK" : "Not Found", java.util.Collections.singletonMap("Access-Control-Allow-Origin", "*"), new java.io.ByteArrayInputStream(data));
    }
    private static final class Bridge {
        @JavascriptInterface public void onReady() { ready = true; lastError = ""; }
        @JavascriptInterface public void onError(String id, String message) {
            lastError = "音声合成を完了できません";
            if ("0".equals(id)) {
                ready = false; broken = true;
                for (Result waiting : pending.values()) {
                    waiting.error = lastError;
                    waiting.latch.countDown();
                }
                return;
            }
            Result r = pending.get(id); if (r != null) { r.error = lastError; r.latch.countDown(); }
        }
        @JavascriptInterface public void onResult(String id, int rate, String base64) {
            Result r = pending.get(id); if (r == null) return;
            try { r.rate = rate; r.pcm = android.util.Base64.decode(base64, android.util.Base64.DEFAULT); }
            catch (Exception e) { r.error = "音声データを読み込めません"; }
            r.latch.countDown();
        }
    }
    static void abandonInFlight() { generation++; for (Result r : pending.values()) { r.error = "中断しました"; r.latch.countDown(); } pending.clear(); }

    static File synthesize(Context c, String text, long deadlineMs) {
        String clean = cleanSpoken(text); if (clean.isEmpty() || !available(c)) return null;
        long gen = generation; String id = Long.toString(IDS.incrementAndGet()); Result result = new Result(); pending.put(id, result);
        maybeWarmUp(c);
        long wait = Math.min(Math.max(0, deadlineMs - System.currentTimeMillis()), timeoutMs(clean.length()));
        if (wait <= 0) { pending.remove(id); failTimeout(); return null; }
        long until = System.currentTimeMillis() + wait;
        while (!ready && System.currentTimeMillis() < until && gen == generation) {
            try { result.latch.await(Math.min(250, until - System.currentTimeMillis()), TimeUnit.MILLISECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); pending.remove(id); return null; }
            if (!result.error.isEmpty()) break;
        }
        if (ready && gen == generation) {
            WebView w = web;
            if (w != null) MAIN.post(() -> w.evaluateJavascript("window.chibiSpeak(" + JSONObject.quote(id) + "," + JSONObject.quote(clean) + ")", null));
            else result.error = "WebViewが利用できません";
        }
        try { if (result.pcm == null && result.error.isEmpty()) result.latch.await(Math.max(1, until - System.currentTimeMillis()), TimeUnit.MILLISECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        pending.remove(id);
        if (gen != generation) return null;
        if (result.pcm == null) {
            if (result.error.isEmpty()) failTimeout();
            return null;
        }
        try {
            File f = File.createTempFile("chibi-voice-", ".wav", c.getCacheDir());
            try (FileOutputStream out = new FileOutputStream(f)) { out.write(wav(result.pcm, result.rate)); }
            lastError = ""; return f;
        } catch (Exception e) { lastError = "音声ファイルを作成できません"; return null; }
    }
    private static void deleteTree(File f) {
        try {
            if (f == null || !f.exists()) return;
            File[] kids = f.listFiles();
            if (kids != null) for (File kid : kids) deleteTree(kid);
            f.delete();
        } catch (Exception ignored) {}
    }
    private static void failTimeout() { lastError = "合成がタイムアウトしました"; ready = false; broken = true; }
    static int timeoutMs(int chars) { return Math.max(10_000, Math.min(90_000, 10_000 + Math.max(0, chars) * 50)); }
    static String cleanSpoken(String text) {
        if (text == null) return "";
        String s = text.replaceAll("(?i)\\[(?:love|joy|cheer|praise|relief|worry|sad|apology|surprise|shy|playful|sleepy|serious|calm|angry|anger|surprised|fear|disgust|neutral|whisper|sorrow|thinking)\\]", "");
        s = s.replaceAll("!\\[([^]]*)\\]\\([^)]*\\)", "$1").replaceAll("\\[([^]]+)\\]\\([^)]*\\)", "$1");
        s = s.replaceAll("[*_`~]", "").replaceAll("(?m)^\\s{0,3}#{1,6}\\s*", "").replaceAll("\\s+", " ").trim();
        return s.length() > 500 ? s.substring(0, 500) : s;
    }
    static byte[] pcm16(float[] samples) {
        byte[] b = new byte[samples.length * 2]; for (int i=0;i<samples.length;i++) { float v=Math.max(-1f,Math.min(1f,samples[i])); int n=(int)(v < 0 ? v*32768 : v*32767); b[i*2]=(byte)n; b[i*2+1]=(byte)(n>>>8); } return b;
    }
    static byte[] wav(byte[] pcm, int rate) {
        byte[] b = new byte[44 + pcm.length]; put(b,0,"RIFF"); le32(b,4,36+pcm.length); put(b,8,"WAVEfmt "); le32(b,16,16); le16(b,20,1); le16(b,22,1); le32(b,24,rate); le32(b,28,rate*2); le16(b,32,2); le16(b,34,16); put(b,36,"data"); le32(b,40,pcm.length); System.arraycopy(pcm,0,b,44,pcm.length); return b;
    }
    private static void put(byte[] b,int p,String s){ for(int i=0;i<s.length();i++) b[p+i]=(byte)s.charAt(i); }
    private static void le16(byte[] b,int p,int n){ b[p]=(byte)n;b[p+1]=(byte)(n>>>8); }
    private static void le32(byte[] b,int p,int n){ for(int i=0;i<4;i++) b[p+i]=(byte)(n >>> (8*i)); }
}
