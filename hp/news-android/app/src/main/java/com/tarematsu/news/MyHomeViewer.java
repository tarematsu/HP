package com.tarematsu.news;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Locale;
import java.util.function.Supplier;

/** myhome-cloud-state-v1: read-only LAN + cloud home and SwitchBot status. */
final class MyHomeViewer {
    static final String SOURCE = "マイホーム";
    private static final int BG = Color.rgb(17, 20, 24), CARD = Color.rgb(27, 31, 38);
    private static final int INK = Color.rgb(242, 244, 247), GRAY = Color.rgb(154, 163, 175);
    private final Activity activity;
    private final Supplier<View> bottomNav;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final java.util.concurrent.ExecutorService executor =
            java.util.concurrent.Executors.newSingleThreadExecutor();
    private boolean open;
    private boolean busy;
    private long generation;
    private JSONObject lan, cloud;
    private LinearLayout content;

    MyHomeViewer(Activity activity, Supplier<View> bottomNav) {
        this.activity = activity;
        this.bottomNav = bottomNav;
    }

    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (!open) return;
            refresh();
            handler.postDelayed(this, 5000);
        }
    };

    void show() {
        open = true;
        SharedPreferences prefs = activity.getSharedPreferences("myhome-v1", 0);
        try { if (lan == null && prefs.contains("lan")) lan = new JSONObject(prefs.getString("lan", "{}")); } catch (Exception ignored) { }
        try { if (cloud == null && prefs.contains("cloud")) cloud = new JSONObject(prefs.getString("cloud", "{}")); } catch (Exception ignored) { }
        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);
        ScrollView scroll = new ScrollView(activity);
        content = new LinearLayout(activity);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(14), dp(12), dp(14), dp(14));
        scroll.addView(content);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        root.addView(bottomNav.get());
        activity.setContentView(root);
        render();
        refresh();
        handler.removeCallbacks(poll);
        handler.postDelayed(poll, 5000);
    }

    void close() {
        // myhome-poll-stop-v1: leaving the tab or pausing stops polling.
        open = false;
        generation++;
        handler.removeCallbacks(poll);
    }

    private void refresh() {
        if (busy || !open) return;
        busy = true;
        final long request = generation;
        executor.execute(() -> {
            JSONObject nextLan = null, nextCloud = null;
            try {
                if (LanDirect.homeWifi(activity)) nextLan = LanDirect.requestJson(activity, "GET", "/v1/home/state", null);
            } catch (Exception ignored) { }
            try {
                String bearer = Pairing.bearer(activity);
                if (!bearer.isEmpty()) {
                    String[] paths = {"/v1/myhome", "/v1/myhome/backup"};
                    for (int pathIndex = 0; pathIndex < paths.length && nextCloud == null; pathIndex++) {
                        // myhome-backup-v1: only request the D1-free route after the primary route fails.
                        HttpURLConnection conn = null;
                        try {
                            conn = (HttpURLConnection) new URL(Routes.cloudBase() + paths[pathIndex]).openConnection();
                            conn.setRequestMethod("GET");
                            conn.setRequestProperty("Authorization", "Bearer " + bearer);
                            conn.setConnectTimeout(6000); conn.setReadTimeout(6000);
                            if (conn.getResponseCode() == 200) {
                                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                                    byte[] b = new byte[4096]; int n;
                                    while ((n = in.read(b)) >= 0) out.write(b, 0, n);
                                    nextCloud = new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
                                }
                            }
                        } catch (Exception ignored) {
                            // Continue to the D1-free route if the primary request throws.
                        } finally { if (conn != null) conn.disconnect(); }
                    }
                }
            } catch (Exception ignored) { }
            final JSONObject l = nextLan, c = nextCloud;
            activity.runOnUiThread(() -> {
                busy = false;
                if (!open || request != generation) return;
                SharedPreferences.Editor edit = activity.getSharedPreferences("myhome-v1", 0).edit();
                if (l != null) { lan = l; edit.putString("lan", l.toString()); }
                if (c != null) { cloud = c; edit.putString("cloud", c.toString()); }
                edit.apply();
                render();
            });
        });
    }

    private void render() {
        if (content == null) return;
        content.removeAllViews();
        JSONObject local = lan == null ? new JSONObject() : lan;
        JSONObject remote = cloud == null ? new JSONObject() : cloud;
        JSONObject cloudHome = remote.optJSONObject("home");
        long lanAt = local.optLong("updatedAt", 0), cloudAt = cloudHome == null ? 0 : cloudHome.optLong("updatedAt", 0);
        boolean useCloudHome = cloudHome != null && cloudAt > lanAt;
        JSONObject home = useCloudHome ? cloudHome : (lan == null ? null : local);
        long homeAt = home == null ? 0 : home.optLong("updatedAt", 0);
        String homeSource = useCloudHome ? "クラウド" : "家の中（LAN）";
        boolean homeOld = homeAt > 0 && System.currentTimeMillis() - homeAt > 10 * 60 * 1000L;
        card("状態");
        if (home != null) row("在宅", presence(home.optString("presence", "unknown")) + freshness(homeAt) + " ・ " + homeSource);
        else row("在宅", presence(remote.optString("presence", "unknown")) + freshness(remote.optLong("observedAt", 0)) + " ・ クラウド");
        JSONObject sleep = home == null ? null : home.optJSONObject("sleep");
        row("睡眠", window(sleep, "11:00", "20:00"));
        card("機器");
        row("テレビ", homeState(home, "tv", homeOld));
        row("タブレット画面", homeState(home, "tablet", homeOld));
        row("PC", homeState(home, "pc", homeOld));
        row("LLM", homeState(home, "llm", homeOld));
        row("ドア", remote.optBoolean("doorOpen") ? "開" : remote.has("doorOpen") ? "閉" : "不明");
        row("動体", remote.has("motion") ? (remote.optBoolean("motion") ? "検知" : "なし") : "不明");
        // myhome-motion-last-v1: combine LAN seconds and cloud milliseconds.
        row("人感最終検出", lastMotion(home == null ? new JSONObject() : home, remote));
        JSONArray devices = remote.optJSONArray("devices");
        if (devices != null) for (int i = 0; i < devices.length(); i++) {
            JSONObject d = devices.optJSONObject(i); if (d == null) continue;
            String value = d.optString("workingStatus", "");
            if (value.isEmpty() || "null".equals(value)) value = state(d.optString("power", "unknown"));
            String watts = d.isNull("watts") ? "―" : d.optString("watts") + "W";
            String battery = d.isNull("battery") ? "―" : d.optString("battery") + "%";
            row(d.optString("name", "機器"), value + " ・ " + watts + " ・ 電池 " + battery);
        }
        card("消費電力");
        row("消費電力（プラグ計測分）", remote.isNull("totalPlugWatts") ? "―" : remote.optString("totalPlugWatts") + "W");
        if (devices != null) for (int i = 0; i < devices.length(); i++) {
            JSONObject d = devices.optJSONObject(i);
            if (d != null && d.optString("type", "").toLowerCase().contains("plug"))
                row(d.optString("name", "プラグ"), d.isNull("watts") ? "―" : d.optString("watts") + "W");
        }
        row("更新", "SwitchBot更新は約5分ごと ・ " + freshness(remote.optLong("lastPowerPollAt", 0)));
        card("室内");
        JSONObject env = home == null ? null : home.optJSONObject("env");
        row("室温", number(env, "temperature", "℃"));
        row("湿度", number(env, "humidity", "%"));
        row("CO2", number(env, "co2", "ppm"));
    }

    private void card(String title) {
        TextView t = new TextView(activity); t.setText(title); t.setTextColor(INK); t.setTextSize(17); t.setTypeface(null, 1);
        t.setPadding(dp(12), dp(10), dp(12), dp(4));
        LinearLayout box = new LinearLayout(activity); box.setOrientation(LinearLayout.VERTICAL); box.setPadding(dp(8), dp(5), dp(8), dp(7));
        GradientDrawable bg = new GradientDrawable(); bg.setColor(CARD); bg.setCornerRadius(dp(12)); box.setBackground(bg);
        box.addView(t); content.addView(box, new LinearLayout.LayoutParams(-1, -2));
        LinearLayout.LayoutParams margin = (LinearLayout.LayoutParams) box.getLayoutParams(); margin.bottomMargin = dp(10); box.setLayoutParams(margin);
        current = box;
    }
    private LinearLayout current;
    private void row(String label, String value) {
        if (current == null) return;
        LinearLayout line = new LinearLayout(activity); line.setGravity(Gravity.CENTER_VERTICAL);
        TextView a = new TextView(activity); a.setText(label); a.setTextColor(GRAY); a.setTextSize(13);
        TextView b = new TextView(activity); b.setText(value); b.setTextColor(INK); b.setTextSize(13); b.setGravity(Gravity.RIGHT);
        line.addView(a, new LinearLayout.LayoutParams(0, -2, 1)); line.addView(b, new LinearLayout.LayoutParams(0, -2, 1));
        line.setPadding(dp(4), dp(4), dp(4), dp(4)); current.addView(line);
    }
    private String window(JSONObject w, String start, String end) {
        if (w == null) return "不明";
        return w.optInt("start", -1) + ":00〜" + w.optInt("end", -1) + ":00 " + (w.optBoolean("active") ? "有効" : "無効");
    }
    private static String lastMotion(JSONObject local, JSONObject remote) {
        long localSeconds = local.optLong("lastMotionAt", 0), remoteMillis = remote.optLong("lastMotionDetectedAt", 0);
        long millis = Math.max(localSeconds > 0 ? localSeconds * 1000 : 0, Math.max(0, remoteMillis));
        if (millis <= 0) return "不明";
        long ageMinutes = Math.max(0, (System.currentTimeMillis() - millis) / 60000);
        String age = ageMinutes < 1 ? "たった今" : ageMinutes < 60 ? ageMinutes + "分前"
                : ageMinutes < 1440 ? (ageMinutes / 60) + "時間前" : (ageMinutes / 1440) + "日前";
        return new java.text.SimpleDateFormat("M/d H:mm", Locale.JAPAN).format(new Date(millis)) + "（" + age + "）";
    }
    private static String presence(String v) { return "home".equals(v) ? "在宅" : "away".equals(v) ? "外出" : "checking".equals(v) ? "確認中" : "不明"; }
    private static String state(String v) { return "on".equalsIgnoreCase(v) ? "オン" : "off".equalsIgnoreCase(v) ? "オフ" : v.isEmpty() || "unknown".equals(v) ? "不明" : v; }
    private static String homeState(JSONObject home, String key, boolean old) {
        String value = state(home == null ? "unknown" : home.optString(key, "unknown"));
        return old ? value + "（古い情報）" : value;
    }
    private static String number(JSONObject o, String key, String suffix) { return o == null || o.isNull(key) ? "―" : o.optString(key) + suffix; }
    private static String freshness(long millis) { if (millis <= 0) return "・時刻不明"; long sec = Math.max(0, (System.currentTimeMillis() - millis) / 1000); return "・" + (sec < 60 ? sec + "秒前" : java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT).format(new java.util.Date(millis))); }
    private int dp(int n) { return Math.round(n * activity.getResources().getDisplayMetrics().density); }
}
