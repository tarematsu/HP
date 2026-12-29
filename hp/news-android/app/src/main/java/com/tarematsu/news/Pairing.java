package com.tarematsu.news;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Device pairing for cloud reads (資産 / クレカ / 室温CO2 /
 * クラウド経由メール). The APK ships no long-term secret:
 * the user types a one-time code issued by Muse into
 * settings, the cloud returns a per-device secret, and it is
 * kept here Keystore-encrypted (alias kurashi-pairing).
 * Reads then authenticate as pair.&lt;deviceId&gt;.&lt;secret&gt;.
 * Until pairing completes there is no cloud-read credential
 * at all (cached data still displays).
 */
final class Pairing {
    private static final String PREFS = "pairing";
    private static final String ALIAS = "kurashi-pairing";
    private static final String KEY_DEVICE_ID = "deviceId";
    private static final String KEY_SECRET = "secret";
    private static final String KEY_PAIRED_AT = "pairedAt";

    private Pairing() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(
                PREFS, Context.MODE_PRIVATE);
    }

    static boolean isPaired(Context context) {
        return !deviceId(context).isEmpty()
                && !secret(context).isEmpty();
    }

    static String deviceId(Context context) {
        Object value = prefs(context).getAll().get(KEY_DEVICE_ID);
        return value instanceof String ? (String) value : "";
    }

    private static String secret(Context context) {
        return KeystoreCrypto.loadSecret(prefs(context),
                KEY_SECRET, KeystoreCrypto.forAlias(ALIAS));
    }

    /** settings-backup-v1: secret for the passphrase-
     *  encrypted tablet backup. Never logged or shown. */
    static String secretForBackup(Context context) {
        return secret(context);
    }

    /** settings-backup-v1: restore a backed-up pairing
     *  (same Keystore-encrypted storage as register). */
    static boolean restore(Context context, String id,
            String secret, long pairedAt) {
        if (id == null || id.isEmpty()
                || secret == null || secret.isEmpty()) {
            return false;
        }
        boolean saved = KeystoreCrypto.saveSecret(
                prefs(context), KEY_SECRET, secret,
                KeystoreCrypto.forAlias(ALIAS));
        if (!saved) return false;
        prefs(context).edit()
                .putString(KEY_DEVICE_ID, id)
                .putLong(KEY_PAIRED_AT, pairedAt > 0
                        ? pairedAt
                        : System.currentTimeMillis())
                .apply();
        return true;
    }

    static long pairedAt(Context context) {
        try {
            return prefs(context).getLong(KEY_PAIRED_AT, 0);
        } catch (Exception e) {
            return 0;
        }
    }

    /**
     * Bearer credential for cloud reads: the paired device
     * secret, or empty when unpaired (no embedded fallback).
     */
    static String bearer(Context context) {
        String id = deviceId(context);
        String secret = secret(context);
        if (!id.isEmpty() && !secret.isEmpty()) {
            return "pair." + id + "." + secret;
        }
        return "";
    }

    /**
     * llm-local-direct-v1: HMAC key for LAN requests to
     * the tablet bridge: SHA-256 hex of the device
     * secret. The secret itself never crosses the LAN;
     * the bridge verifies with the same hash it fetched
     * from the cloud. Empty when unpaired.
     */
    static String localKeyHex(Context context) {
        String secret = secret(context);
        if (secret.isEmpty()) return "";
        try {
            byte[] digest = java.security.MessageDigest
                    .getInstance("SHA-256").digest(
                            secret.getBytes(
                                    StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder();
            for (byte b : digest) {
                out.append(String.format(
                        java.util.Locale.ROOT, "%02x", b));
            }
            return out.toString();
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * Exchange a one-time pairing code for this device's
     * secret and store it encrypted. Returns an error message
     * for display, or null on success. Call off the UI thread.
     */
    static String register(Context context, String code) {
        String normalized = code == null ? ""
                : code.trim().toUpperCase(java.util.Locale.ROOT);
        if (normalized.replaceAll("[^A-Z0-9]", "").length() != 8) {
            return "コードは8文字です（例: XXXX-XXXX）";
        }
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(
                    Routes.pairingRegisterUrl()).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("User-Agent", NewsStore.UA);
            conn.setRequestProperty("Content-Type",
                    "application/json");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            conn.setDoOutput(true);
            JSONObject body = new JSONObject();
            body.put("code", normalized);
            body.put("label", "フェリス");
            try (OutputStream out = conn.getOutputStream()) {
                out.write(body.toString()
                        .getBytes(StandardCharsets.UTF_8));
            }
            int status = conn.getResponseCode();
            if (status == 401 || status == 400) {
                return "コードが違うか期限切れです。"
                        + "新しいコードをもらってください";
            }
            if (status < 200 || status >= 300) {
                return "ペアリングに失敗しました（HTTP "
                        + status + "）";
            }
            String json;
            try (InputStream in = conn.getInputStream()) {
                json = new String(NewsStore.readAll(in, 64 * 1024),
                        StandardCharsets.UTF_8);
            }
            JSONObject result = new JSONObject(json);
            String id = result.optString("deviceId", "");
            String secret = result.optString("secret", "");
            if (id.isEmpty() || secret.isEmpty()) {
                return "ペアリング応答が不正です";
            }
            boolean saved = KeystoreCrypto.saveSecret(
                    prefs(context), KEY_SECRET, secret,
                    KeystoreCrypto.forAlias(ALIAS));
            if (!saved) {
                return "鍵の保存に失敗しました";
            }
            prefs(context).edit()
                    .putString(KEY_DEVICE_ID, id)
                    .putLong(KEY_PAIRED_AT,
                            System.currentTimeMillis())
                    .apply();
            return null;
        } catch (Exception e) {
            return "通信に失敗しました。接続を確認してください";
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
