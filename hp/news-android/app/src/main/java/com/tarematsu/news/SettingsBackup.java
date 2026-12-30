package com.tarematsu.news;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import android.webkit.CookieManager;

import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * settings-backup-v1: app settings backup on the tablet,
 * restorable over the home LAN only (works with the
 * internet line down, and on a fresh install before
 * pairing).
 *
 * The payload -- pairing secret, mail app password,
 * Kakuyomu session cookie + reading position, and an
 * allowlist of plain settings -- is encrypted on the
 * phone with a user passphrase (PBKDF2-HmacSHA256 +
 * AES-256-GCM) before it leaves the device. The tablet
 * bridge only ever stores the ciphertext (0600, one
 * previous generation kept); the passphrase is never
 * sent anywhere, so a fake tablet cannot harvest it and
 * a downloaded blob is useless without it. Upload
 * requires the signed LAN channel (paired + trusted
 * home Wi-Fi, see LanDirect); restore download is
 * LAN-only and unauthenticated by design -- a fresh
 * install has no pairing secret yet -- because the
 * blob itself is passphrase-encrypted and GCM
 * authentication rejects a fake/corrupt blob before
 * anything is applied. Caches, histories and XXX /
 * novel private data are never included.
 */
final class SettingsBackup {
    private static final int ITERATIONS = 310_000;
    private static final int MIN_PASSPHRASE = 10;
    private static final int MAX_BLOB_BYTES = 256 * 1024;
    private static final String PATH =
            "/v1/home/settings-backup";

    private SettingsBackup() {}

    static boolean passphraseOk(String passphrase) {
        return passphrase != null
                && passphrase.length() >= MIN_PASSPHRASE;
    }

    // ---------- collect / apply ----------

    static JSONObject collect(Context context)
            throws Exception {
        JSONObject root = new JSONObject();
        root.put("v", 1);
        root.put("createdAt", System.currentTimeMillis());
        JSONObject pairing = new JSONObject();
        pairing.put("deviceId", Pairing.deviceId(context));
        pairing.put("secret", Pairing.secretForBackup(context));
        pairing.put("pairedAt", Pairing.pairedAt(context));
        root.put("pairing", pairing);
        JSONObject mail = new JSONObject();
        mail.put("email", GmailImap.email(context));
        String password = GmailImap.passwordForBackup(context);
        mail.put("password", password == null ? "" : password);
        root.put("mail", mail);
        JSONObject kakuyomu = new JSONObject();
        kakuyomu.put("cookie", kakuyomuCookie());
        SharedPreferences kp = context.getSharedPreferences(
                "kakuyomu", Context.MODE_PRIVATE);
        String cont = KeystoreCrypto.loadSecret(kp, "continue",
                KeystoreCrypto.forAlias("kurashi-kakuyomu"));
        // Reading position only; cap so the blob stays
        // small (account caches refetch after login).
        kakuyomu.put("continue",
                cont.length() <= 32 * 1024 ? cont : "");
        kakuyomu.put("rankingGenre",
                kp.getString("rankingGenre", ""));
        kakuyomu.put("textSizeSp", kp.getInt("textSizeSp", 0));
        kakuyomu.put("lineSpacing",
                (double) kp.getFloat("lineSpacing", 0f));
        root.put("kakuyomu", kakuyomu);
        JSONObject prefs = new JSONObject();
        SharedPreferences ui = context.getSharedPreferences(
                "news-ui", Context.MODE_PRIVATE);
        prefs.put("fontScale",
                (double) ui.getFloat("fontScale", 1f));
        prefs.put("syncCycleHours",
                ui.getInt("syncCycleHours", 3));
        prefs.put("trustedWifiSsids",
                ui.getString("trustedWifiSsids", ""));
        SharedPreferences inbox = context.getSharedPreferences(
                "felis-inbox", Context.MODE_PRIVATE);
        prefs.put("inboxEnabled",
                inbox.getBoolean("enabled", true));
        prefs.put("inboxVoice",
                inbox.getBoolean("voice", true));
        prefs.put("inboxVoiceVolumeOffset",
                FelisInbox.voiceVolumeOffset(context));
        SharedPreferences llm = context.getSharedPreferences(
                "llm-tab", Context.MODE_PRIVATE);
        prefs.put("llmModel", llm.getString("model", ""));
        prefs.put("llmImageModel",
                llm.getString("imageModel", ""));
        root.put("prefs", prefs);
        return root;
    }

    /** Apply a decrypted payload. Returns a short summary. */
    static String apply(Context context, JSONObject root)
            throws Exception {
        if (root == null || root.optInt("v", 0) != 1) {
            throw new IllegalStateException("bad backup");
        }
        StringBuilder summary = new StringBuilder();
        JSONObject pairing = root.optJSONObject("pairing");
        if (pairing != null
                && !pairing.optString("deviceId").isEmpty()
                && !pairing.optString("secret").isEmpty()) {
            if (!Pairing.restore(context,
                    pairing.optString("deviceId"),
                    pairing.optString("secret"),
                    pairing.optLong("pairedAt", 0))) {
                throw new IllegalStateException(
                        "ペアリングの復元に失敗したよ");
            }
            summary.append("ペアリング済み");
        }
        JSONObject mail = root.optJSONObject("mail");
        if (mail != null
                && !mail.optString("email").isEmpty()
                && !mail.optString("password").isEmpty()) {
            GmailImap.saveCredentials(context,
                    mail.optString("email"),
                    mail.optString("password"));
            if (summary.length() > 0) summary.append("・");
            summary.append("メール設定済み");
        }
        JSONObject kakuyomu = root.optJSONObject("kakuyomu");
        if (kakuyomu != null) {
            String cookie = kakuyomu.optString("cookie");
            if (!cookie.isEmpty() && cookie.length() <= 8192) {
                restoreKakuyomuCookie(cookie);
                if (summary.length() > 0) summary.append("・");
                summary.append("カクヨムログイン済み");
            }
            SharedPreferences kp =
                    context.getSharedPreferences(
                            "kakuyomu", Context.MODE_PRIVATE);
            String cont = kakuyomu.optString("continue");
            if (!cont.isEmpty() && cont.length() <= 32 * 1024) {
                KeystoreCrypto.saveSecret(kp, "continue", cont,
                        KeystoreCrypto.forAlias(
                                "kurashi-kakuyomu"));
            }
            SharedPreferences.Editor ke = kp.edit();
            String genre = kakuyomu.optString("rankingGenre");
            if (!genre.isEmpty() && genre.length() <= 64) {
                ke.putString("rankingGenre", genre);
            }
            int textSize = kakuyomu.optInt("textSizeSp", 0);
            if (textSize >= 10 && textSize <= 40) {
                ke.putInt("textSizeSp", textSize);
            }
            double spacing = kakuyomu.optDouble(
                    "lineSpacing", 0);
            if (spacing >= 1.0 && spacing <= 3.0) {
                ke.putFloat("lineSpacing", (float) spacing);
            }
            ke.apply();
        }
        JSONObject prefs = root.optJSONObject("prefs");
        if (prefs != null) {
            SharedPreferences ui =
                    context.getSharedPreferences(
                            "news-ui", Context.MODE_PRIVATE);
            SharedPreferences.Editor ue = ui.edit();
            double fontScale = prefs.optDouble("fontScale", 0);
            if (fontScale >= 0.5 && fontScale <= 2.0) {
                ue.putFloat("fontScale", (float) fontScale);
            }
            int sync = prefs.optInt("syncCycleHours", -1);
            if (sync == 0 || sync == 1 || sync == 3
                    || sync == 6 || sync == 12) {
                ue.putInt("syncCycleHours", sync);
            }
            String ssids = prefs.optString("trustedWifiSsids");
            if (!ssids.isEmpty() && ssids.length() <= 2048) {
                ue.putString("trustedWifiSsids", ssids);
            }
            ue.apply();
            SharedPreferences.Editor inboxEdit = context
                    .getSharedPreferences(
                            "felis-inbox", Context.MODE_PRIVATE)
                    .edit()
                    .putBoolean("enabled",
                            prefs.optBoolean(
                                    "inboxEnabled", true))
                    .putBoolean("voice",
                            prefs.optBoolean(
                                    "inboxVoice", true));
            if (prefs.has("inboxVoiceVolumeOffset")) {
                inboxEdit.putInt("voiceVolumeOffset",
                        FelisInbox.clampVoiceVolumeOffset(
                                prefs.optInt(
                                        "inboxVoiceVolumeOffset")));
            }
            inboxEdit.apply();
            SharedPreferences.Editor le =
                    context.getSharedPreferences(
                            "llm-tab", Context.MODE_PRIVATE)
                            .edit();
            String model = prefs.optString("llmModel");
            // llm-gemma-only-v1: deleted ids in an
            // old backup restore as gemma4.
            if ("gemma4".equals(model)) {
                le.putString("model", model);
            }
            // llm-moss-only-v1: deleted image ids
            // in an old backup restore as
            // moss-image.
            le.putString("imageModel", "moss-image");
            le.apply();
        }
        return summary.length() == 0
                ? "設定を復元したよ" : summary.toString();
    }

    private static String kakuyomuCookie() {
        try {
            String cookie = CookieManager.getInstance()
                    .getCookie("https://kakuyomu.jp");
            return cookie == null ? "" : cookie;
        } catch (Exception e) {
            return "";
        }
    }

    private static void restoreKakuyomuCookie(String cookie) {
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        for (String pair : cookie.split(";")) {
            String trimmed = pair.trim();
            int eq = trimmed.indexOf('=');
            if (eq <= 0) continue;
            String name = trimmed.substring(0, eq).trim();
            if (!name.matches("[A-Za-z0-9_.-]+")) continue;
            cookies.setCookie("https://kakuyomu.jp",
                    trimmed + "; Path=/; Secure; HttpOnly");
        }
        cookies.flush();
    }

    // ---------- passphrase encryption ----------

    static JSONObject encrypt(String passphrase,
            JSONObject plain) throws Exception {
        return encrypt(passphrase, plain, ITERATIONS);
    }

    static JSONObject encrypt(String passphrase,
            JSONObject plain, int iterations) throws Exception {
        SecureRandom random = new SecureRandom();
        byte[] salt = new byte[16];
        byte[] iv = new byte[12];
        random.nextBytes(salt);
        random.nextBytes(iv);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,
                deriveKey(passphrase, salt, iterations),
                new GCMParameterSpec(128, iv));
        byte[] ct = cipher.doFinal(plain.toString()
                .getBytes(StandardCharsets.UTF_8));
        JSONObject blob = new JSONObject();
        blob.put("v", 1);
        blob.put("kdf", "PBKDF2-HmacSHA256");
        blob.put("iter", iterations);
        blob.put("salt", Base64.encodeToString(
                salt, Base64.NO_WRAP));
        blob.put("iv", Base64.encodeToString(
                iv, Base64.NO_WRAP));
        blob.put("ct", Base64.encodeToString(
                ct, Base64.NO_WRAP));
        blob.put("createdAt", plain.optLong("createdAt",
                System.currentTimeMillis()));
        return blob;
    }

    static JSONObject decrypt(String passphrase,
            JSONObject blob) throws Exception {
        if (blob == null || blob.optInt("v", 0) != 1
                || !"PBKDF2-HmacSHA256".equals(
                        blob.optString("kdf"))) {
            throw new IllegalStateException("bad backup");
        }
        int iterations = blob.optInt("iter", 0);
        if (iterations < 100_000 || iterations > 2_000_000) {
            throw new IllegalStateException("bad backup");
        }
        byte[] salt = Base64.decode(
                blob.optString("salt"), Base64.NO_WRAP);
        byte[] iv = Base64.decode(
                blob.optString("iv"), Base64.NO_WRAP);
        byte[] ct = Base64.decode(
                blob.optString("ct"), Base64.NO_WRAP);
        if (salt.length != 16 || iv.length != 12
                || ct.length == 0
                || ct.length > MAX_BLOB_BYTES) {
            throw new IllegalStateException("bad backup");
        }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,
                deriveKey(passphrase, salt, iterations),
                new GCMParameterSpec(128, iv));
        // AEADBadTagException on a wrong passphrase or a
        // fake/corrupt blob: nothing is applied.
        byte[] plain = cipher.doFinal(ct);
        return new JSONObject(
                new String(plain, StandardCharsets.UTF_8));
    }

    private static SecretKeySpec deriveKey(String passphrase,
            byte[] salt, int iterations) throws Exception {
        PBEKeySpec spec = new PBEKeySpec(
                passphrase.toCharArray(), salt, iterations, 256);
        try {
            byte[] key = SecretKeyFactory
                    .getInstance("PBKDF2WithHmacSHA256")
                    .generateSecret(spec).getEncoded();
            return new SecretKeySpec(key, "AES");
        } finally {
            spec.clearPassword();
        }
    }

    // ---------- tablet transfer (LAN only) ----------

    /** Upload via the signed LAN channel. Home only. */
    static long backup(Context context, String passphrase)
            throws Exception {
        if (!passphraseOk(passphrase)) {
            throw new IllegalStateException(
                    "パスフレーズは10文字以上にしてね");
        }
        if (!LanDirect.homeWifi(context)) {
            throw new IllegalStateException(
                    "家の中（家のWi-Fi）でだけ"
                            + "バックアップできるよ");
        }
        JSONObject blob = encrypt(passphrase, collect(context));
        byte[] body = blob.toString()
                .getBytes(StandardCharsets.UTF_8);
        if (body.length > MAX_BLOB_BYTES) {
            throw new IllegalStateException(
                    "バックアップが大きすぎるよ");
        }
        byte[] response = LanDirect.request(context, "POST",
                PATH, body, 64 * 1024);
        JSONObject result = new JSONObject(
                new String(response, StandardCharsets.UTF_8));
        if (!result.optBoolean("ok")) {
            throw new IllegalStateException(
                    "タブレットに保存できなかったよ");
        }
        return result.optLong("createdAt",
                blob.optLong("createdAt", 0));
    }

    /**
     * Download the ciphertext over the LAN and apply it.
     * No pairing needed (fresh install); the passphrase
     * never leaves the phone. Bound to the Wi-Fi network
     * so a cellular fallback cannot route it outside.
     */
    static String restore(Context context, String passphrase)
            throws Exception {
        if (!passphraseOk(passphrase)) {
            throw new IllegalStateException(
                    "パスフレーズは10文字以上だよ");
        }
        android.net.Network wifi =
                TrustedWifi.wifiNetwork(context);
        if (wifi == null) {
            throw new IllegalStateException(
                    "家の中（家のWi-Fi）でだけ復元できるよ");
        }
        URL target = new URL(LanDirect.origin() + PATH);
        HttpURLConnection conn = (HttpURLConnection)
                wifi.openConnection(target);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", NewsStore.UA);
            conn.setConnectTimeout(3000);
            conn.setReadTimeout(15000);
            int status = conn.getResponseCode();
            if (status == 404) {
                throw new IllegalStateException(
                        "タブレットにバックアップがまだないよ");
            }
            if (status < 200 || status >= 300) {
                throw new IllegalStateException(
                        "タブレットから取得できなかったよ"
                                + "（HTTP " + status + "）");
            }
            byte[] bytes;
            try (InputStream in = conn.getInputStream()) {
                bytes = NewsStore.readAll(in, MAX_BLOB_BYTES);
            }
            JSONObject blob = new JSONObject(
                    new String(bytes, StandardCharsets.UTF_8));
            JSONObject plain;
            try {
                plain = decrypt(passphrase, blob);
            } catch (javax.crypto.AEADBadTagException e) {
                throw new IllegalStateException(
                        "パスフレーズが違うみたい");
            }
            return apply(context, plain);
        } finally {
            conn.disconnect();
        }
    }

    /** Last backup time on the tablet, or 0. Signed, home. */
    static long lastBackupAt(Context context) {
        try {
            if (!LanDirect.homeWifi(context)) return 0;
            JSONObject result = LanDirect.requestJson(context,
                    "GET", PATH + "/status", null);
            return result.optLong("createdAt", 0);
        } catch (Exception e) {
            return 0;
        }
    }
}
