package com.tarematsu.news;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * lan-home-v1: signed LAN client for the tablet bridge
 * (same channel as llm-local-direct-v1). Home only:
 * callers gate on {@link #homeWifi}; requests are HMAC
 * signed with a single-use nonce (key = SHA-256 of the
 * pairing secret, which never crosses the LAN) and
 * responses are verified against the bridge signature
 * before use, so a fake tablet cannot feed updates or
 * appliance state. The bridge address is never shown
 * in the UI.
 */
final class LanDirect {
    private LanDirect() {
    }

    static boolean homeWifi(Context context) {
        try {
            // sync-strict-v1: same home gate as every
            // other LAN route (trusted Wi-Fi connected,
            // even if cellular is the default network).
            return TrustedWifi.homeLanAllowed(context)
                    && !Pairing.localKeyHex(context).isEmpty()
                    && !LocalDirect.breakerOpen();
        } catch (Exception e) {
            return false;
        }
    }

    /** Bridge origin derived from the LLM mailbox route. */
    static String origin() {
        String url = Routes.localDirectUrl();
        String suffix = "/v1/local-llm";
        return url.endsWith(suffix)
                ? url.substring(0, url.length() - suffix.length())
                : url;
    }

    static boolean validTargetAction(String target,
            String action) {
        return ("tv".equals(target)
                || "tablet".equals(target)
                || "pc".equals(target))
                && ("on".equals(action)
                        || "off".equals(action));
    }

    static String stateLabel(String value) {
        return "on".equals(value) ? "オン"
                : "off".equals(value) ? "オフ" : "不明";
    }

    /** Signed request; verified response body. */
    static byte[] request(Context context, String method,
            String path, byte[] body, int cap)
            throws Exception {
        Signed signed = open(context, method, path, body);
        try {
            InputStream in = signed.status >= 200
                    && signed.status < 300
                    ? signed.conn.getInputStream()
                    : signed.conn.getErrorStream();
            byte[] bytes = in == null ? new byte[0]
                    : NewsStore.readAll(in, cap);
            verify(context, signed, path, sha256Hex(bytes));
            if (signed.status < 200 || signed.status >= 300) {
                throw new IllegalStateException(
                        "HTTP " + signed.status);
            }
            LocalDirect.markUp();
            return bytes;
        } finally {
            signed.conn.disconnect();
        }
    }

    static JSONObject requestJson(Context context,
            String method, String path, JSONObject body)
            throws Exception {
        byte[] bytes = request(context, method, path,
                body == null ? null
                        : body.toString().getBytes(
                                StandardCharsets.UTF_8),
                64 * 1024);
        return new JSONObject(
                new String(bytes, StandardCharsets.UTF_8));
    }

    /**
     * Signed streaming download to a file (APK). The
     * response signature is verified over the sha256 of
     * what actually arrived; callers still verify the
     * manifest sha256 and the APK signer afterwards.
     */
    static void download(Context context, String path,
            File dest, int maxBytes, long deadlineMs)
            throws Exception {
        Signed signed = open(context, "GET", path, null);
        long deadline = System.currentTimeMillis()
                + deadlineMs;
        try {
            if (signed.status < 200 || signed.status >= 300) {
                throw new IllegalStateException(
                        "HTTP " + signed.status);
            }
            MessageDigest digest =
                    MessageDigest.getInstance("SHA-256");
            try (InputStream in =
                         signed.conn.getInputStream();
                 FileOutputStream out =
                         new FileOutputStream(dest)) {
                byte[] buf = new byte[65536];
                long total = 0;
                int n;
                while (true) {
                    long remaining = deadline
                            - System.currentTimeMillis();
                    if (remaining <= 0) {
                        throw new java.io.IOException(
                                "download deadline");
                    }
                    signed.conn.setReadTimeout((int) Math.min(
                            30_000, remaining));
                    n = in.read(buf);
                    if (n <= 0) break;
                    out.write(buf, 0, n);
                    digest.update(buf, 0, n);
                    total += n;
                    if (total > maxBytes) {
                        throw new java.io.IOException(
                                "response over " + maxBytes
                                        + " bytes");
                    }
                }
                out.getFD().sync();
            }
            verify(context, signed, path,
                    hex(digest.digest()));
        } finally {
            signed.conn.disconnect();
        }
    }

    private static final class Signed {
        HttpURLConnection conn;
        int status;
        String nonce;
        String sig;
    }

    private static Signed open(Context context,
            String method, String path, byte[] body)
            throws Exception {
        if (!TrustedWifi.homeLanAllowed(context)
                || Pairing.localKeyHex(context).isEmpty()) {
            throw new IllegalStateException("not home");
        }
        String base = origin();
        JSONObject challenge = new JSONObject(new String(
                raw(context, "GET",
                        base + "/v1/local-llm/challenge",
                        null, null, 64 * 1024, 3_000),
                StandardCharsets.UTF_8));
        String nonce = challenge.optString("nonce", "");
        if (nonce.isEmpty()) {
            throw new IllegalStateException("challenge");
        }
        String keyHex = Pairing.localKeyHex(context);
        java.util.Map<String, String> headers =
                new java.util.HashMap<>();
        headers.put("X-Felis-Device",
                Pairing.deviceId(context));
        headers.put("X-Felis-Nonce", nonce);
        headers.put("X-Felis-Sig", sign(keyHex, nonce,
                method, path,
                sha256Hex(body == null ? new byte[0] : body)));
        Signed signed = new Signed();
        signed.nonce = nonce;
        signed.conn = connect(context, method, base + path,
                body, headers, 30_000);
        signed.status = signed.conn.getResponseCode();
        signed.sig = signed.conn.getHeaderField("X-Felis-Sig");
        return signed;
    }

    private static void verify(Context context,
            Signed signed, String path, String bodyHashHex)
            throws Exception {
        String expect = sign(Pairing.localKeyHex(context),
                signed.nonce,
                String.valueOf(signed.status), path,
                bodyHashHex);
        if (!expect.equals(signed.sig)) {
            throw new IllegalStateException("bad sig");
        }
    }

    private static byte[] raw(Context context, String method,
            String url, byte[] body,
            java.util.Map<String, String> headers, int cap,
            int readTimeoutMs) throws Exception {
        HttpURLConnection conn = connect(context, method,
                url, body, headers, readTimeoutMs);
        try {
            int status = conn.getResponseCode();
            InputStream in = status >= 200 && status < 300
                    ? conn.getInputStream()
                    : conn.getErrorStream();
            byte[] bytes = in == null ? new byte[0]
                    : NewsStore.readAll(in, cap);
            if (status < 200 || status >= 300) {
                throw new IllegalStateException(
                        "HTTP " + status);
            }
            return bytes;
        } finally {
            conn.disconnect();
        }
    }

    private static HttpURLConnection connect(Context context,
            String method, String url, byte[] body,
            java.util.Map<String, String> headers,
            int readTimeoutMs) throws Exception {
        android.net.Network wifi =
                TrustedWifi.wifiNetwork(context);
        URL target = new URL(url);
        if (wifi == null) {
            throw new IllegalStateException("no wifi");
        }
        HttpURLConnection conn = (HttpURLConnection)
                wifi.openConnection(target);
        conn.setInstanceFollowRedirects(false);
        conn.setRequestMethod(method);
        conn.setRequestProperty("User-Agent", NewsStore.UA);
        conn.setConnectTimeout(1500);
        conn.setReadTimeout(readTimeoutMs);
        if (headers != null) {
            for (java.util.Map.Entry<String, String> e
                    : headers.entrySet()) {
                conn.setRequestProperty(e.getKey(),
                        e.getValue());
            }
        }
        if (body != null) {
            conn.setRequestProperty("Content-Type",
                    "application/json");
            conn.setDoOutput(true);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(body);
            }
        }
        return conn;
    }

    static String sign(String keyHex, String nonce,
            String methodOrStatus, String path,
            String bodyHashHex) {
        try {
            return signOrThrow(keyHex, nonce,
                    methodOrStatus, path, bodyHashHex);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String signOrThrow(String keyHex,
            String nonce, String methodOrStatus,
            String path, String bodyHashHex)
            throws Exception {
        byte[] key = new byte[keyHex.length() / 2];
        for (int i = 0; i < key.length; i++) {
            key[i] = (byte) Integer.parseInt(
                    keyHex.substring(i * 2, i * 2 + 2), 16);
        }
        String msg = nonce + "\n" + methodOrStatus
                + "\n" + path + "\n" + bodyHashHex;
        javax.crypto.Mac mac = javax.crypto.Mac
                .getInstance("HmacSHA256");
        mac.init(new javax.crypto.spec.SecretKeySpec(
                key, "HmacSHA256"));
        return hex(mac.doFinal(
                msg.getBytes(StandardCharsets.UTF_8)));
    }

    static String sha256Hex(byte[] data) {
        try {
            return hex(MessageDigest.getInstance("SHA-256")
                    .digest(data));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String hex(byte[] data) {
        StringBuilder out = new StringBuilder();
        for (byte b : data) {
            out.append(String.format(
                    java.util.Locale.ROOT, "%02x", b));
        }
        return out.toString();
    }
}
