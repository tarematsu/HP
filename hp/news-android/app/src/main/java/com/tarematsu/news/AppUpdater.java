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
 * R2-managed self-update: on launch, fetch the manifest from
 * homepanel-cloud (served from R2, paired devices only), and
 * when it advertises a newer versionCode, open Chrome with
 * the manifest's short-lived signed downloadUrl so Chrome
 * downloads the APK and the user installs from its download
 * notification (2026-12-25: on the AQUOS R7 the in-app
 * installer prompt is silently cancelled, while a Chrome
 * download installs fine). Without a valid signed URL the
 * app falls back to downloading and verifying itself.
 * Nothing is served from the public repository
 * (moved 2026-12-25).
 *
 * Publishing a release = bump versionCode/versionName in
 * app/build.gradle and run publish-update.sh (builds the APK
 * and uploads APK + manifest to R2). Installed paired apps
 * pick it up on next launch.
 */
final class AppUpdater {
    // Obfuscated in Routes: the update route must not sit
    // in the APK as a plaintext string.
    private static final String MANIFEST_URL =
            Routes.manifestUrl();
    static final String AUTHORITY = "com.tarematsu.news.apkprovider";
    // Set only once the outcome is settled for this process:
    // already up to date, or a verified APK handed to the
    // installer / waiting on the install-permission setting
    // (resumePendingInstall owns that retry). A failed fetch
    // or download leaves it false so the next launch check
    // retries instead of giving up for the whole process.
    private static volatile boolean checked;
    // Verified APK whose install prompt was diverted to the
    // "install unknown apps" setting; re-prompted by
    // resumePendingInstall() when the user comes back.
    private static volatile File pendingInstallFile;
    private static final java.util.concurrent.atomic.AtomicBoolean
            RUNNING = new java.util.concurrent.atomic.AtomicBoolean();

    private AppUpdater() {
    }

    static synchronized void checkOnLaunch(Activity activity) {
        if (checked || RUNNING.get()
                || pendingInstallFile != null) {
            return;
        }
        new Thread(() -> check(activity, false), "app-update").start();
    }

    /**
     * Re-prompt for a downloaded update after returning from
     * the install-permission setting. The host calls this from
     * Activity.onResume(); it is a no-op unless a prompt was
     * diverted there and the permission has since been granted
     * (still ungranted: stays pending, no prompt loop; APK
     * gone: pending state dropped).
     */
    static void resumePendingInstall(Activity activity) {
        File file = pendingInstallFile;
        if (file == null || activity.isFinishing()
                || activity.isDestroyed()) {
            return;
        }
        if (!file.exists()) {
            pendingInstallFile = null;
            return;
        }
        if (Build.VERSION.SDK_INT >= 26
                && !activity.getPackageManager()
                        .canRequestPackageInstalls()) {
            return;
        }
        pendingInstallFile = null;
        promptInstall(activity, file);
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
            String bearer = Pairing.bearer(activity);
            if (bearer.isEmpty()) {
                if (manual) {
                    toast(activity,
                            "ペアリング後に更新確認できるよ");
                }
                return;
            }
            JSONObject manifest = new JSONObject(new String(
                    fetch(MANIFEST_URL, bearer,
                            64 * 1024, 20_000),
                    "UTF-8"));
            long latest = manifest.getLong("versionCode");
            String versionName = manifest.optString("versionName", "");
            String apkUrl = manifest.getString("apkUrl");
            String sha256 = manifest.optString("sha256", "");
            // The manifest is unsigned, so its claims are
            // pinned down: the APK must come from the same
            // fixed location as the manifest itself, and a
            // sha256 must always be present and match.
            if (!isAllowedApkUrl(apkUrl, MANIFEST_URL, latest)
                    || !isSha256Hex(sha256)) {
                if (manual) {
                    toast(activity,
                            "アップデートの検証に失敗しました"
                                    + "（マニフェスト）");
                }
                return;
            }
            long current = activity.getPackageManager()
                    .getPackageInfo(activity.getPackageName(), 0)
                    .getLongVersionCode();
            File dir = new File(activity.getCacheDir(), "updates");
            if (!dir.exists()) dir.mkdirs();
            // Clear APKs from previous updates (installed or
            // superseded) so downloads never accumulate.
            cleanupOldApks(dir, current,
                    latest > current ? latest : 0);
            if (latest <= current) {
                checked = true;
                if (manual) {
                    toast(activity, "最新版です（" + versionName + "）");
                }
                return;
            }
            // Chrome handoff: the signed URL is pinned to the
            // same authenticated route and exact version, and
            // expires in minutes, so opening it in Chrome
            // leaks neither the pairing bearer nor a durable
            // public link. Android enforces signer continuity
            // when the downloaded APK replaces this app.
            String downloadUrl =
                    manifest.optString("downloadUrl", "");
            if (isAllowedDownloadUrl(
                    downloadUrl, MANIFEST_URL, latest)) {
                // checked only once Chrome actually opens
                // (bug check 2026-12-25): a failed handoff
                // must re-prompt on the next launch check,
                // not give up for the whole process.
                activity.runOnUiThread(() -> {
                    if (!activity.isFinishing()
                            && !activity.isDestroyed()
                            && openInChrome(activity,
                                    downloadUrl,
                                    versionName)) {
                        checked = true;
                    }
                });
                return;
            }

            File file = new File(dir, "News-" + latest + ".apk");
            // Reuse an already-downloaded APK (install was
            // cancelled last time) when it verifies.
            if (!file.exists()
                    || !sha256.equalsIgnoreCase(
                            sha256Hex(file))) {
                toast(activity, "アップデート " + versionName
                        + " をダウンロード中…");
                File tmp = new File(dir,
                        "News-" + latest + ".apk.tmp");
                try {
                    // R2 via the Worker is no-store, so no CDN
                    // cache-bust is needed (the old raw-GitHub
                    // route served manifest and APK from
                    // independent 5-minute caches and failed
                    // sha256 verification). Retry once on
                    // mismatch anyway.
                    boolean verified = false;
                    for (int attempt = 0; attempt < 2
                            && !verified; attempt++) {
                        fetchToFile(apkUrl, bearer,
                                tmp, 64 * 1024 * 1024,
                                120_000);
                        verified = sha256.equalsIgnoreCase(
                                sha256Hex(tmp));
                    }
                    if (!verified) {
                        tmp.delete();
                        toast(activity,
                                "アップデートの検証に失敗しました"
                                        + "（ダウンロード）");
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
            // The APK itself must be this app, at the claimed
            // version, signed with the installed app's key --
            // never trust the manifest's word alone.
            if (!verifyArchive(activity, file, latest)) {
                file.delete();
                toast(activity,
                        "アップデートの検証に失敗しました"
                                + "（署名）");
                return;
            }
            // Verified APK is on disk: from here the installer
            // prompt (or resumePendingInstall after the
            // permission setting) owns the outcome, so launch
            // checks need not re-fetch/re-download.
            checked = true;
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

    /**
     * APK must be the versioned object beside the manifest on
     * the authenticated R2 route, for exactly the advertised
     * versionCode. Anything else (other host, other version,
     * query tricks) is rejected before download.
     */
    static boolean isAllowedApkUrl(String apkUrl,
            String manifestUrl, long versionCode) {
        if (apkUrl == null || manifestUrl == null
                || versionCode <= 0) return false;
        String suffix = "/manifest";
        if (!manifestUrl.endsWith(suffix)) return false;
        String expected = manifestUrl.substring(0,
                manifestUrl.length() - suffix.length())
                + "/apk/News-" + versionCode + ".apk";
        return apkUrl.equals(expected);
    }

    /**
     * Signed Chrome-download URL must be exactly the allowed
     * APK URL plus exp/sig query parameters -- no other host,
     * path, version, or extra parameters.
     */
    static boolean isAllowedDownloadUrl(String downloadUrl,
            String manifestUrl, long versionCode) {
        if (downloadUrl == null) return false;
        String suffix = "/manifest";
        if (manifestUrl == null
                || !manifestUrl.endsWith(suffix)
                || versionCode <= 0) return false;
        String prefix = manifestUrl.substring(0,
                manifestUrl.length() - suffix.length())
                + "/apk/News-" + versionCode + ".apk?exp=";
        if (!downloadUrl.startsWith(prefix)) return false;
        String rest = downloadUrl.substring(prefix.length());
        return rest.matches("[0-9]{1,12}&sig=[0-9a-f]{64}");
    }

    private static boolean openInChrome(Activity activity,
            String downloadUrl, String versionName) {
        Toast.makeText(activity,
                "アップデート " + versionName
                        + " をChromeでダウンロードするよ。"
                        + "完了したら通知をタップして"
                        + "インストールしてね",
                Toast.LENGTH_LONG).show();
        Intent intent = new Intent(Intent.ACTION_VIEW,
                Uri.parse(downloadUrl));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        // Chrome specifically: its download-then-install
        // path is the one verified on the R7. Fall back to
        // the default browser when Chrome is absent.
        intent.setPackage("com.android.chrome");
        try {
            activity.startActivity(intent);
            return true;
        } catch (Exception e) {
            intent.setPackage(null);
            try {
                activity.startActivity(intent);
                return true;
            } catch (Exception e2) {
                Toast.makeText(activity,
                        "ブラウザを開けませんでした",
                        Toast.LENGTH_SHORT).show();
                return false;
            }
        }
    }

    static boolean isSha256Hex(String value) {
        return value != null
                && value.matches("[0-9a-fA-F]{64}");
    }

    private static boolean verifyArchive(Activity activity,
            File file, long expectedVersionCode) {
        try {
            android.content.pm.PackageManager pm =
                    activity.getPackageManager();
            int flags = android.content.pm.PackageManager
                    .GET_SIGNING_CERTIFICATES;
            android.content.pm.PackageInfo archive =
                    pm.getPackageArchiveInfo(
                            file.getAbsolutePath(), flags);
            if (archive == null
                    || !activity.getPackageName().equals(
                            archive.packageName)
                    || archive.getLongVersionCode()
                            != expectedVersionCode) {
                return false;
            }
            android.content.pm.PackageInfo installed =
                    pm.getPackageInfo(
                            activity.getPackageName(), flags);
            android.content.pm.Signature[] a =
                    signersOf(pm, archive, file);
            android.content.pm.Signature[] b =
                    signersOf(pm, installed, null);
            if (a == null || b == null || a.length != b.length) {
                return false;
            }
            java.util.Set<String> digests =
                    new java.util.HashSet<>();
            for (android.content.pm.Signature sig : b) {
                digests.add(sha256Hex(sig.toByteArray()));
            }
            for (android.content.pm.Signature sig : a) {
                if (!digests.contains(
                        sha256Hex(sig.toByteArray()))) {
                    return false;
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Signer certificates of a package, or null. The archive
     * variant re-reads with the legacy GET_SIGNATURES flag
     * when signingInfo is absent (seen on some Android
     * versions for getPackageArchiveInfo), instead of
     * failing verification on a correctly signed APK.
     */
    @SuppressWarnings("deprecation")
    private static android.content.pm.Signature[] signersOf(
            android.content.pm.PackageManager pm,
            android.content.pm.PackageInfo info, File archiveFile)
            throws Exception {
        if (info.signingInfo != null) {
            return info.signingInfo.getApkContentsSigners();
        }
        if (archiveFile != null) {
            android.content.pm.PackageInfo legacy =
                    pm.getPackageArchiveInfo(
                            archiveFile.getAbsolutePath(),
                            android.content.pm.PackageManager
                                    .GET_SIGNATURES);
            return legacy == null ? null : legacy.signatures;
        }
        android.content.pm.PackageInfo legacy =
                pm.getPackageInfo(info.packageName,
                        android.content.pm.PackageManager
                                .GET_SIGNATURES);
        return legacy.signatures;
    }

    private static String sha256Hex(byte[] data)
            throws Exception {
        byte[] digest = java.security.MessageDigest
                .getInstance("SHA-256").digest(data);
        StringBuilder out = new StringBuilder();
        for (byte value : digest) {
            out.append(String.format("%02x", value & 0xff));
        }
        return out.toString();
    }

    private static void promptInstall(Activity activity, File file) {
        if (Build.VERSION.SDK_INT >= 26
                && !activity.getPackageManager().canRequestPackageInstalls()) {
            // Remember the APK: coming back from the setting
            // must re-prompt (resumePendingInstall), since the
            // launch check is already marked done.
            pendingInstallFile = file;
            Toast.makeText(activity,
                    "アップデートのインストールを許可してください",
                    Toast.LENGTH_LONG).show();
            try {
                activity.startActivity(new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:"
                                + activity.getPackageName())));
            } catch (Exception e) {
                Toast.makeText(activity,
                        "設定画面を開けませんでした",
                        Toast.LENGTH_SHORT).show();
            }
            return;
        }
        pendingInstallFile = null;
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

    /**
     * Bound connect/read waits by the time left until the
     * overall deadline. A fixed 60s read timeout let a stalled
     * manifest read block far past its 20s deadline (the loop
     * only re-checks the deadline after a read returns), so
     * re-apply this before every read.
     */
    private static void applyTimeouts(HttpURLConnection conn,
            long deadline) throws java.io.IOException {
        long remaining = deadline - System.currentTimeMillis();
        if (remaining <= 0) {
            throw new java.io.IOException(
                    "fetch deadline exceeded");
        }
        conn.setConnectTimeout(
                (int) Math.min(10_000, remaining));
        conn.setReadTimeout(
                (int) Math.min(60_000, remaining));
    }

    private static byte[] fetch(String url, String bearer, int maxBytes,
            long deadlineMs) throws Exception {
        long deadline = System.currentTimeMillis() + deadlineMs;
        HttpURLConnection conn =
                (HttpURLConnection) new URL(url).openConnection();
        applyTimeouts(conn, deadline);
        conn.setRequestProperty("Cache-Control", "no-cache");
        conn.setRequestProperty("Accept-Encoding", "identity");
        conn.setRequestProperty("Authorization",
                "Bearer " + bearer);
        try {
            applyTimeouts(conn, deadline);
            try (InputStream in = conn.getInputStream();
                 ByteArrayOutputStream out =
                         new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while (true) {
                    applyTimeouts(conn, deadline);
                    n = in.read(buf);
                    if (n <= 0) break;
                    out.write(buf, 0, n);
                    if (out.size() > maxBytes) {
                        throw new java.io.IOException(
                                "response over " + maxBytes
                                        + " bytes");
                    }
                }
                return out.toByteArray();
            }
        } finally {
            conn.disconnect();
        }
    }

    /** Stream the APK to disk (never whole-file in memory). */
    private static void fetchToFile(String url, String bearer, File dest,
            int maxBytes, long deadlineMs) throws Exception {
        long deadline = System.currentTimeMillis() + deadlineMs;
        HttpURLConnection conn =
                (HttpURLConnection) new URL(url).openConnection();
        applyTimeouts(conn, deadline);
        conn.setRequestProperty("Cache-Control", "no-cache");
        conn.setRequestProperty("Accept-Encoding", "identity");
        conn.setRequestProperty("Authorization",
                "Bearer " + bearer);
        try {
            applyTimeouts(conn, deadline);
            try (InputStream in = conn.getInputStream();
                 FileOutputStream out =
                         new FileOutputStream(dest)) {
                byte[] buf = new byte[8192];
                long total = 0;
                int n;
                while (true) {
                    applyTimeouts(conn, deadline);
                    n = in.read(buf);
                    if (n <= 0) break;
                    out.write(buf, 0, n);
                    total += n;
                    if (total > maxBytes) {
                        throw new java.io.IOException(
                                "response over " + maxBytes
                                        + " bytes");
                    }
                }
                out.getFD().sync();
            }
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
