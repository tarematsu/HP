package com.tarematsu.news;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Repository-managed self-update, like the native app: on launch, fetch
 * update-manifest.json from the HP repo (raw GitHub), and when it advertises
 * a newer versionCode, download the APK (also served from the repo under
 * hp/news-android/dist/) and hand it to the system package installer.
 * Android always requires the user to confirm the install itself.
 *
 * Publishing a release = bump versionCode/versionName in app/build.gradle,
 * run publish-update.sh (rebuilds dist/News.apk + update-manifest.json),
 * then push. Installed apps pick it up on next launch.
 */
final class AppUpdater {
    private static final String MANIFEST_URL =
            "https://raw.githubusercontent.com/tarematsu/HP/main/"
                    + "hp/news-android/update-manifest.json";
    static final String AUTHORITY = "com.tarematsu.news.apkprovider";
    private static boolean checked;
    private static final java.util.concurrent.atomic.AtomicBoolean
            RUNNING = new java.util.concurrent.atomic.AtomicBoolean();

    private AppUpdater() {
    }

    static synchronized void checkOnLaunch(Activity activity) {
        if (checked) return;
        new Thread(() -> check(activity, false), "app-update").start();
    }

    /**
     * Delete downloaded update APKs that are no longer needed:
     * every News-<version>.apk at or below the installed
     * version (install finished or superseded), plus any
     * partial .tmp. A newer APK is kept only when keepVersion
     * names it (installer may still need it / reuse after a
     * cancelled install). Returns deleted count.
     */
    static int cleanupOldApks(File dir, long currentVersion,
            long keepVersion) {
        int deleted = 0;
        File[] files = dir == null ? null : dir.listFiles();
        if (files == null) return 0;
        for (File file : files) {
            String name = file.getName();
            boolean remove = name.endsWith(".tmp");
            if (name.startsWith("News-")
                    && name.endsWith(".apk")) {
                try {
                    long version = Long.parseLong(name.substring(
                            5, name.length() - 4));
                    remove = version <= currentVersion
                            || (keepVersion > 0
                                    && version != keepVersion);
                } catch (NumberFormatException ignored) {
                    remove = true;
                }
            }
            if (remove && file.delete()) deleted++;
        }
        return deleted;
    }

    /** Manual check from the settings screen: always runs and
     *  reports the outcome (up to date / failure) by toast. */
    static void checkNow(Activity activity) {
        if (RUNNING.get()) {
            toast(activity, "アップデートを確認中…");
            return;
        }
        toast(activity, "アップデートを確認中…");
        new Thread(() -> check(activity, true), "app-update").start();
    }

    private static void check(Activity activity, boolean manual) {
        if (!RUNNING.compareAndSet(false, true)) return;
        try {
            // Even offline: clear APKs of already-installed
            // versions so they never accumulate.
            try {
                long installed = activity.getPackageManager()
                        .getPackageInfo(
                                activity.getPackageName(), 0)
                        .getLongVersionCode();
                cleanupOldApks(new File(activity.getCacheDir(),
                        "updates"), installed, 0);
            } catch (Exception ignored) {
            }
            JSONObject manifest = new JSONObject(new String(
                    fetch(MANIFEST_URL + "?t="
                            + System.currentTimeMillis(),
                            64 * 1024, 20_000),
                    "UTF-8"));
            long latest = manifest.getLong("versionCode");
            String versionName = manifest.optString("versionName", "");
            String apkUrl = manifest.getString("apkUrl");
            String sha256 = manifest.optString("sha256", "");
            long current = activity.getPackageManager()
                    .getPackageInfo(activity.getPackageName(), 0)
                    .getLongVersionCode();
            File dir = new File(activity.getCacheDir(), "updates");
            if (!dir.exists()) dir.mkdirs();
            // Clear APKs from previous updates (installed or
            // superseded) so downloads never accumulate.
            cleanupOldApks(dir, current,
                    latest > current ? latest : 0);
            checked = true;
            if (latest <= current) {
                if (manual) {
                    toast(activity, "最新版です（" + versionName + "）");
                }
                return;
            }

            File file = new File(dir, "News-" + latest + ".apk");
            // Reuse an already-downloaded APK (install was
            // cancelled last time) when it verifies.
            if (!file.exists() || sha256.isEmpty()
                    || !sha256.equalsIgnoreCase(
                            sha256Hex(file))) {
                toast(activity, "アップデート " + versionName
                        + " をダウンロード中…");
                File tmp = new File(dir,
                        "News-" + latest + ".apk.tmp");
                try {
                    fetchToFile(apkUrl, tmp,
                            64 * 1024 * 1024, 120_000);
                    if (!sha256.isEmpty()
                            && !sha256.equalsIgnoreCase(
                                    sha256Hex(tmp))) {
                        tmp.delete();
                        toast(activity,
                                "アップデートの検証に失敗しました");
                        return;
                    }
                    if (file.exists()) file.delete();
                    if (!tmp.renameTo(file)) {
                        tmp.delete();
                        throw new java.io.IOException(
                                "apk rename failed");
                    }
                } catch (Exception e) {
                    tmp.delete();
                    throw e;
                }
            }
            cleanupOldApks(dir, current, latest);
            activity.runOnUiThread(() -> {
                if (!activity.isFinishing()
                        && !activity.isDestroyed()) {
                    promptInstall(activity, file);
                }
            });
        } catch (Exception e) {
            // Offline or manifest unavailable: silent on launch
            // (retry next launch), reported on a manual check.
            if (manual) {
                toast(activity, "アップデート確認に失敗しました");
            }
        } finally {
            RUNNING.set(false);
        }
    }

    private static void promptInstall(Activity activity, File file) {
        if (Build.VERSION.SDK_INT >= 26
                && !activity.getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(activity,
                    "アップデートのインストールを許可してください",
                    Toast.LENGTH_LONG).show();
            activity.startActivity(new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())));
            return;
        }
        Uri uri = new Uri.Builder()
                .scheme("content")
                .authority(AUTHORITY)
                .appendPath(file.getName())
                .build();
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri,
                "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            activity.startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(activity, "インストーラを開けませんでした",
                    Toast.LENGTH_SHORT).show();
        }
    }

    private static byte[] fetch(String url, int maxBytes,
            long deadlineMs) throws Exception {
        long deadline = System.currentTimeMillis() + deadlineMs;
        HttpURLConnection conn =
                (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(60000);
        conn.setRequestProperty("Cache-Control", "no-cache");
        try (InputStream in = conn.getInputStream();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                if (out.size() > maxBytes) {
                    throw new java.io.IOException(
                            "response over " + maxBytes + " bytes");
                }
                if (System.currentTimeMillis() > deadline) {
                    throw new java.io.IOException(
                            "fetch deadline exceeded");
                }
            }
            return out.toByteArray();
        } finally {
            conn.disconnect();
        }
    }

    /** Stream the APK to disk (never whole-file in memory). */
    private static void fetchToFile(String url, File dest,
            int maxBytes, long deadlineMs) throws Exception {
        long deadline = System.currentTimeMillis() + deadlineMs;
        HttpURLConnection conn =
                (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(60000);
        conn.setRequestProperty("Cache-Control", "no-cache");
        try (InputStream in = conn.getInputStream();
             FileOutputStream out = new FileOutputStream(dest)) {
            byte[] buf = new byte[8192];
            long total = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                total += n;
                if (total > maxBytes) {
                    throw new java.io.IOException(
                            "response over " + maxBytes + " bytes");
                }
                if (System.currentTimeMillis() > deadline) {
                    throw new java.io.IOException(
                            "fetch deadline exceeded");
                }
            }
            out.getFD().sync();
        } finally {
            conn.disconnect();
        }
    }

    private static String sha256Hex(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new java.io.FileInputStream(file)) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                digest.update(buf, 0, n);
            }
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : digest.digest()) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private static void toast(Activity activity, String message) {
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing()
                    && !activity.isDestroyed()) {
                Toast.makeText(activity, message,
                        Toast.LENGTH_SHORT).show();
            }
        });
    }
}
