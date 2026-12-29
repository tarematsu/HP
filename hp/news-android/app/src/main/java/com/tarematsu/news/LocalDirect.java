package com.tarematsu.news;

import android.content.Context;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * lan-sync-v1: shared HMAC client for the tablet bridge
 * on the home LAN (same challenge/sign scheme as the LLM
 * tab, llm-local-direct-v1). Home trusted Wi-Fi only;
 * any failure throws and the caller falls back to the
 * cloud route unchanged. Responses are signature-
 * verified, so a fake tablet cannot feed finance
 * numbers or feed items. Nothing here is logged or
 * shown in UI.
 */
final class LocalDirect {
    private static volatile long retryAt;

    private LocalDirect() {}

    static boolean homeLan(Context context) {
        try {
            return TrustedWifi.homeLanAllowed(context)
                    && !Pairing.localKeyHex(context).isEmpty()
                    && System.currentTimeMillis() >= retryAt;
        } catch (Exception e) {
            return false;
        }
    }

    /** Signed GET of a bridge path (query included). */
    static byte[] get(Context context, String path, int cap)
            throws Exception {
        return get(context, path, cap, 8000);
    }

    // xxx-reset-v1: the XXX feed intercept blocks the
    // player's fetch while it runs; a hung bridge must
    // fall back to cloud in seconds, not ~19s.
    static byte[] get(Context context, String path, int cap,
            int readTimeoutMs) throws Exception {
        if (!homeLan(context)) {
            throw new IllegalStateException("not home");
        }
        try {
            String base = Routes.localDirectBase();
            JSONObject challenge = new JSONObject(new String(
                    raw(context, base + "/v1/local-llm/challenge",
                            null, 64 * 1024, readTimeoutMs),
                    StandardCharsets.UTF_8));
            String nonce = challenge.optString("nonce", "");
            if (nonce.isEmpty()) {
                throw new IllegalStateException("challenge");
            }
            String keyHex = Pairing.localKeyHex(context);
            Map<String, String> headers = new HashMap<>();
            headers.put("X-Felis-Device",
                    Pairing.deviceId(context));
            headers.put("X-Felis-Nonce", nonce);
            headers.put("X-Felis-Sig",
                    sign(keyHex, nonce, "GET", path, null));
            Response resp = rawFull(context, base + path,
                    headers, cap, "GET", null,
                    readTimeoutMs);
            String expect = sign(keyHex, nonce,
                    String.valueOf(resp.status), path,
                    resp.bytes);
            if (!expect.equals(resp.sig)) {
                throw new IllegalStateException("bad sig");
            }
            if (resp.status < 200 || resp.status >= 300) {
                throw new IllegalStateException(
                        "HTTP " + resp.status);
            }
            markUp();
            return resp.bytes;
        } catch (Exception e) {
            markDown();
            throw e;
        }
    }

    // local-inbox-env-v1: inbox/env route gate +
    // signed request with body / long-poll timeout.
    static boolean eligible(Context context) {
        return homeLan(context);
    }

    static void markDown() {
        retryAt = System.currentTimeMillis() + 30_000;
    }

    // sync-strict-v1: one shared circuit breaker for
    // every LAN client; any success proves the bridge
    // is back and clears it for all routes at once.
    static void markUp() {
        retryAt = 0;
    }

    static boolean breakerOpen() {
        return System.currentTimeMillis() < retryAt;
    }

    static byte[] request(Context context, String method,
            String path, byte[] body, int cap,
            int readTimeoutMs) throws Exception {
        // sync-strict-v1: gate inside the client, not
        // only at call sites (Wi-Fi can drop between).
        if (!TrustedWifi.homeLanAllowed(context)
                || Pairing.localKeyHex(context).isEmpty()) {
            throw new IllegalStateException("not home");
        }
        try {
        String base = Routes.localDirectBase();
        JSONObject challenge = new JSONObject(new String(
                raw(context, base + "/v1/local-llm/challenge",
                        null, 64 * 1024),
                StandardCharsets.UTF_8));
        String nonce = challenge.optString("nonce", "");
        if (nonce.isEmpty()) {
            throw new IllegalStateException("challenge");
        }
        String keyHex = Pairing.localKeyHex(context);
        Map<String, String> headers = new HashMap<>();
        headers.put("X-Felis-Device",
                Pairing.deviceId(context));
        headers.put("X-Felis-Nonce", nonce);
        headers.put("X-Felis-Sig",
                sign(keyHex, nonce, method, path, body));
        Response resp = rawFull(context, base + path,
                headers, cap, method, body, readTimeoutMs);
        String expect = sign(keyHex, nonce,
                String.valueOf(resp.status), path,
                resp.bytes);
        if (!expect.equals(resp.sig)) {
            throw new IllegalStateException("bad sig");
        }
        if (resp.status < 200 || resp.status >= 300) {
            throw new IllegalStateException(
                    "HTTP " + resp.status);
        }
        markUp();
        return resp.bytes;
        } catch (Exception e) {
            markDown();
            throw e;
        }
    }

    private static Response rawFull(Context context,
            String url, Map<String, String> headers,
            int cap, String method, byte[] body,
            int readTimeoutMs) throws Exception {
        android.net.Network wifi =
                TrustedWifi.wifiNetwork(context);
        URL target = new URL(url);
        // sync-strict-v1: never fall back to the
        // default (cellular/other Wi-Fi) network for
        // the home bridge address.
        if (wifi == null) {
            throw new IllegalStateException("no wifi");
        }
        HttpURLConnection conn = (HttpURLConnection)
                wifi.openConnection(target);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod(method);
            conn.setRequestProperty("User-Agent",
                    NewsStore.UA);
            conn.setConnectTimeout(1500);
            conn.setReadTimeout(readTimeoutMs);
            if (headers != null) {
                for (Map.Entry<String, String> e
                        : headers.entrySet()) {
                    conn.setRequestProperty(e.getKey(),
                            e.getValue());
                }
            }
            if (body != null) {
                conn.setRequestProperty("Content-Type",
                        "application/json");
                conn.setDoOutput(true);
                try (OutputStream out =
                             conn.getOutputStream()) {
                    out.write(body);
                }
            }
            Response resp = new Response();
            resp.status = conn.getResponseCode();
            InputStream in = resp.status >= 200
                    && resp.status < 300
                    ? conn.getInputStream()
                    : conn.getErrorStream();
            resp.bytes = in == null ? new byte[0]
                    : NewsStore.readAll(in, cap);
            resp.sig = conn.getHeaderField("X-Felis-Sig");
            return resp;
        } finally {
            conn.disconnect();
        }
    }

    private static final class Response {
        int status;
        byte[] bytes;
        String sig;
    }

    private static byte[] raw(Context context, String url,
            Map<String, String> headers, int cap)
            throws Exception {
        return raw(context, url, headers, cap, 8000);
    }

    private static byte[] raw(Context context, String url,
            Map<String, String> headers, int cap,
            int readTimeoutMs) throws Exception {
        Response resp = rawFull(context, url, headers, cap,
                "GET", null, readTimeoutMs);
        if (resp.status < 200 || resp.status >= 300) {
            throw new IllegalStateException(
                    "HTTP " + resp.status);
        }
        return resp.bytes;
    }

    private static Response rawFull(Context context,
            String url, Map<String, String> headers, int cap)
            throws Exception {
        android.net.Network wifi =
                TrustedWifi.wifiNetwork(context);
        URL target = new URL(url);
        // sync-strict-v1: never fall back to the
        // default (cellular/other Wi-Fi) network for
        // the home bridge address.
        if (wifi == null) {
            throw new IllegalStateException("no wifi");
        }
        HttpURLConnection conn = (HttpURLConnection)
                wifi.openConnection(target);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent",
                    NewsStore.UA);
            conn.setConnectTimeout(1500);
            conn.setReadTimeout(8000);
            if (headers != null) {
                for (Map.Entry<String, String> e
                        : headers.entrySet()) {
                    conn.setRequestProperty(e.getKey(),
                            e.getValue());
                }
            }
            Response resp = new Response();
            resp.status = conn.getResponseCode();
            InputStream in = resp.status >= 200
                    && resp.status < 300
                    ? conn.getInputStream()
                    : conn.getErrorStream();
            resp.bytes = in == null ? new byte[0]
                    : NewsStore.readAll(in, cap);
            resp.sig = conn.getHeaderField("X-Felis-Sig");
            return resp;
        } finally {
            conn.disconnect();
        }
    }

    private static String sign(String keyHex, String nonce,
            String methodOrStatus, String path, byte[] body)
            throws Exception {
        byte[] key = new byte[keyHex.length() / 2];
        for (int i = 0; i < key.length; i++) {
            key[i] = (byte) Integer.parseInt(
                    keyHex.substring(i * 2, i * 2 + 2), 16);
        }
        byte[] bodyHash = java.security.MessageDigest
                .getInstance("SHA-256").digest(
                        body == null ? new byte[0] : body);
        StringBuilder hashHex = new StringBuilder();
        for (byte b : bodyHash) {
            hashHex.append(String.format(
                    Locale.ROOT, "%02x", b));
        }
        String msg = nonce + "\n" + methodOrStatus
                + "\n" + path + "\n" + hashHex;
        javax.crypto.Mac mac = javax.crypto.Mac
                .getInstance("HmacSHA256");
        mac.init(new javax.crypto.spec.SecretKeySpec(
                key, "HmacSHA256"));
        byte[] out = mac.doFinal(
                msg.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder();
        for (byte b : out) {
            hex.append(String.format(Locale.ROOT, "%02x", b));
        }
        return hex.toString();
    }
}
