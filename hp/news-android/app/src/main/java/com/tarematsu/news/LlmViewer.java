package com.tarematsu.news;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;

/**
 * LLM tab (2026-12-29 user request): chat with the
 * gaming-PC local LLM and operate its power, through the
 * tablet bridge, with no Muse agent in the loop.
 * The phone only talks to the paired cloud mailbox
 * (Routes.localLlmUrl); the bridge drives WoL / SSH /
 * llama-server at home. Chat text never goes to an
 * external AI. History is not persisted on device: it is
 * re-read from the mailbox while the tab is open and
 * dropped when leaving. No notifications, no read-aloud.
 */
final class LlmViewer {
    static final String SOURCE = "LLM";

    private static final int BG = Color.rgb(17, 20, 24);
    private static final int BG2 = Color.rgb(27, 31, 38);
    private static final int INK = Color.rgb(242, 244, 247);
    private static final int GRAY = Color.rgb(154, 163, 175);
    private static final int BORDER = Color.rgb(52, 56, 64);
    private static final int BLUE = Color.rgb(66, 165, 245);
    private static final int BLUE_DARK =
            Color.rgb(33, 120, 200);
    private static final int GREEN = Color.rgb(102, 187, 106);
    private static final int RED = Color.rgb(239, 83, 80);

    private final Activity activity;
    private final Supplier<View> bottomNav;
    private final ExecutorService executor =
            Executors.newSingleThreadExecutor();
    private final Handler handler =
            new Handler(Looper.getMainLooper());

    private boolean open;
    private long seq;
    private JSONArray messages = new JSONArray();
    private JSONObject power = new JSONObject();
    private LinearLayout list;
    private ScrollView scroll;
    private TextView powerLine;
    private TextView statusLine;
    private TextView sendButton;
    private boolean localPending;
    private EditText input;
    private boolean polling;
    private String model = "qwen";
    private Boolean lastBusy;
    private String lastMessagesSignature;
    private TextView qwenChip;
    private TextView llmjpChip;
    private TextView qwen35Chip;
    private TextView glimmerChip;

    // Realtime status only while this tab is open:
    // poll 1.5s + watch heartbeat 15s, both stop in
    // close(); nothing runs in the background.
    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (!open) return;
            fetch();
            handler.postDelayed(this, 1500);
        }
    };
    private final Runnable watch = new Runnable() {
        @Override public void run() {
            if (!open) return;
            postWatch();
            handler.postDelayed(this, 15000);
        }
    };

    LlmViewer(Activity activity, Supplier<View> bottomNav) {
        this.activity = activity;
        this.bottomNav = bottomNav;
    }

    private int dp(float value) {
        return Math.round(value * activity.getResources()
                .getDisplayMetrics().density);
    }

    private TextView tv(String text, float size, int color,
                        boolean bold) {
        TextView view = new TextView(activity);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private GradientDrawable rounded(int color, int radius) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radius));
        return d;
    }

    void show() {
        open = true;
        lastBusy = null;
        lastMessagesSignature = null;
        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);

        LinearLayout header = new LinearLayout(activity);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(16), dp(12), dp(16), dp(8));
        TextView title = tv("LLM", 19, INK, true);
        header.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        powerLine = tv("PC … / LLM …", 12, GRAY, false);
        header.addView(powerLine);
        root.addView(header);
        LinearLayout powerRow = new LinearLayout(activity);
        powerRow.setOrientation(LinearLayout.HORIZONTAL);
        powerRow.setPadding(dp(16), 0, dp(16), dp(8));
        powerRow.addView(powerButton("電源オン", "on"),
                weight());
        powerRow.addView(spacer());
        powerRow.addView(powerButton("電源オフ", "off"),
                weight());
        root.addView(powerRow);

        LinearLayout modelRow = new LinearLayout(activity);
        modelRow.setOrientation(LinearLayout.HORIZONTAL);
        modelRow.setPadding(dp(16), 0, dp(16), dp(8));
        model = activity.getSharedPreferences(
                "llm-tab", android.content.Context.MODE_PRIVATE)
                .getString("model", "qwen");
        qwenChip = modelChip("Qwen3-8B", "qwen");
        llmjpChip = modelChip("LLM-jp", "llm-jp");
        qwen35Chip = modelChip("Qwen4-35B (Strata)", "qwen35");
        glimmerChip = modelChip("Muse-Glimmer-30B (8GB)", "glimmer");
        modelRow.addView(qwenChip, weight());
        modelRow.addView(spacer());
        modelRow.addView(llmjpChip, weight());
        modelRow.addView(spacer());
        modelRow.addView(qwen35Chip, weight());
        LinearLayout modelRow2 = new LinearLayout(activity);
        modelRow2.setOrientation(LinearLayout.HORIZONTAL);
        modelRow2.setPadding(dp(16), 0, dp(16), dp(8));
        modelRow2.addView(glimmerChip, weight());
        root.addView(modelRow);
        root.addView(modelRow2);
        renderModelChips();

        scroll = new ScrollView(activity);
        list = new LinearLayout(activity);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(12), dp(4), dp(12), dp(12));
        scroll.addView(list);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // llm-status-single-v1: exactly one status line,
        // directly above the input bar.
        statusLine = tv("● 確認中…", 13, GRAY, true);
        statusLine.setPadding(dp(16), dp(6), dp(16), dp(2));
        root.addView(statusLine);

        LinearLayout bar = new LinearLayout(activity);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(12), dp(8), dp(12), dp(8));
        bar.setBackgroundColor(BG2);
        input = new EditText(activity);
        input.setHint("ローカルAIに話しかける");
        input.setTextColor(INK);
        input.setHintTextColor(GRAY);
        input.setTextSize(15);
        input.setBackground(rounded(BG, 18));
        input.setPadding(dp(14), dp(10), dp(14), dp(10));
        input.setInputType(InputType.TYPE_CLASS_TEXT
                | InputType.TYPE_TEXT_VARIATION_NORMAL
                | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        // Keep the IME in Japanese: without a hint locale
        // Gboard can flip this field to English on focus.
        input.setImeHintLocales(android.os.LocaleList.forLanguageTags("ja-JP"));
        input.setImeOptions(EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        input.setImportantForAutofill(
                View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setContentDescription("ローカルAIにメッセージ");
        input.setMaxLines(4);
        bar.addView(input, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView send = tv("送信", 15, INK, true);
        sendButton = send;
        send.setGravity(Gravity.CENTER);
        send.setBackground(rounded(BLUE_DARK, 18));
        send.setPadding(dp(18), dp(10), dp(18), dp(10));
        LinearLayout.LayoutParams sendLp =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        sendLp.leftMargin = dp(8);
        send.setOnClickListener(v -> sendChat());
        bar.addView(send, sendLp);
        root.addView(bar);

        root.addView(bottomNav.get());
        activity.setContentView(root);
        render();
        fetch();
        if (!polling) {
            polling = true;
            handler.postDelayed(poll, 1500);
            handler.post(watch);
        }
    }

    void close() {
        open = false;
        polling = false;
        handler.removeCallbacks(poll);
        handler.removeCallbacks(watch);
        // No on-device history: drop the in-memory copy.
        messages = new JSONArray();
        seq = 0;
    }

    private LinearLayout.LayoutParams weight() {
        return new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
    }

    private View spacer() {
        View v = new View(activity);
        v.setLayoutParams(new LinearLayout.LayoutParams(
                dp(8), dp(1)));
        return v;
    }

    private TextView powerButton(String label, String action) {
        TextView button = tv(label, 13, INK, true);
        button.setGravity(Gravity.CENTER);
        button.setBackground(rounded(BG2, 14));
        button.setPadding(dp(8), dp(9), dp(8), dp(9));
        button.setOnClickListener(v -> {
            boolean off = "off".equals(action);
            new AlertDialog.Builder(activity)
                    .setMessage(off ? "PCの電源をオフにする？"
                            : "PCの電源をオンにする？")
                    .setPositiveButton(off ? "オフにする"
                                    : "オンにする",
                            (d, w) -> post("power", "",
                                    action))
                    .setNegativeButton("やめる", null)
                    .show();
        });
        return button;
    }

    private TextView modelChip(String label, String value) {
        TextView chip = tv(label, 13, INK, true);
        chip.setGravity(Gravity.CENTER);
        chip.setPadding(dp(8), dp(9), dp(8), dp(9));
        chip.setOnClickListener(v -> {
            if (value.equals(model)) return;
            new AlertDialog.Builder(activity)
                    .setMessage(label + "に切り替える？")
                    .setPositiveButton("切り替える", (d, w) -> {
                        model = value;
                        activity.getSharedPreferences("llm-tab",
                                android.content.Context.MODE_PRIVATE)
                                .edit().putString("model", model)
                                .apply();
                        renderModelChips();
                        // Immediately stop the old model and
                        // start the new one (bridge job);
                        // optimistic top-left status until
                        // the bridge phase posts arrive.
                        localPending = true;
                        try {
                            power.put("phase", "stopping");
                            power.put("model", model);
                            power.put("detail",
                                    "切り替え中");
                            power.put("ts",
                                    System.currentTimeMillis());
                        } catch (Exception ignored) {
                        }
                        render();
                        post("power", "", "switch");
                    })
                    .setNegativeButton("やめる", null)
                    .show();
        });
        return chip;
    }

    private void renderModelChips() {
        if (qwenChip == null) return;
        qwenChip.setBackground(rounded(
                "qwen".equals(model) ? BLUE_DARK : BG2, 14));
        llmjpChip.setBackground(rounded(
                "llm-jp".equals(model) ? BLUE_DARK : BG2, 14));
        if (qwen35Chip != null) qwen35Chip.setBackground(
                rounded("qwen35".equals(model)
                        ? BLUE_DARK : BG2, 14));
        if (glimmerChip != null) glimmerChip.setBackground(
                rounded("glimmer".equals(model)
                        ? BLUE_DARK : BG2, 14));
    }

    private boolean busy() {
        if (localPending) return true;
        String phase = power.optString("phase", "");
        if ("responding".equals(phase)
                || "starting".equals(phase)
                || "stopping".equals(phase)) return true;
        for (int i = 0; i < messages.length(); i++) {
            JSONObject m = messages.optJSONObject(i);
            if (m != null && "pending".equals(
                    m.optString("status", ""))) return true;
        }
        return false;
    }

    private void sendChat() {
        if (busy()) return;
        String text = input.getText().toString().trim();
        if (text.isEmpty()) return;
        input.setText("");
        localPending = true;
        render();
        post("chat", text, "");
    }

    private void postWatch() {
        String bearer = Pairing.bearer(activity);
        if (bearer.isEmpty()) return;
        executor.execute(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("id", "watch");
                body.put("kind", "watch");
                request("POST", Routes.localLlmUrl(), bearer,
                        body.toString());
            } catch (Exception ignored) {
            }
        });
    }

    private void post(String kind, String text,
                      String action) {
        String bearer = Pairing.bearer(activity);
        if (bearer.isEmpty()) {
            Toast.makeText(activity,
                    "ペアリングが必要です",
                    Toast.LENGTH_SHORT).show();
            return;
        }
        executor.execute(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("id", "llm-"
                        + UUID.randomUUID().toString());
                body.put("kind", kind);
                body.put("model", model);
                if (!text.isEmpty()) body.put("text", text);
                if (!action.isEmpty()) {
                    body.put("action", action);
                }
                request("POST", Routes.localLlmUrl(), bearer,
                        body.toString());
                handler.post(this::fetch);
            } catch (Exception e) {
                handler.post(() -> Toast.makeText(activity,
                        "送信できなかったよ",
                        Toast.LENGTH_SHORT).show());
            }
        });
    }

    private void fetch() {
        String bearer = Pairing.bearer(activity);
        if (bearer.isEmpty()) {
            if (powerLine != null) {
                powerLine.setText("ペアリングが必要です");
            }
            return;
        }
        executor.execute(() -> {
            try {
                // Full window each poll (<=200 small rows):
                // pending -> done flips on old rows too.
                String json = request("GET",
                        Routes.localLlmUrl() + "?after=0",
                        bearer, null);
                JSONObject result = new JSONObject(json);
                JSONArray fresh =
                        result.optJSONArray("messages");
                if (fresh != null) messages = fresh;
                seq = Math.max(seq, result.optLong("seq", seq));
                JSONObject p = result.optJSONObject("power");
                if (p != null) power = p;
                boolean anyPending = false;
                for (int i = 0; i < messages.length(); i++) {
                    JSONObject m = messages.optJSONObject(i);
                    if (m != null && "pending".equals(
                            m.optString("status", ""))) {
                        anyPending = true;
                    }
                }
                if (!anyPending && !"responding".equals(
                        power.optString("phase", ""))
                        && !"starting".equals(
                        power.optString("phase", ""))) {
                    localPending = false;
                }
                handler.post(() -> {
                    if (open) render();
                });
            } catch (Exception ignored) {
                // Next poll retries; keep showing last state.
            }
        });
    }

    private String request(String method, String url,
                           String bearer, String body)
            throws Exception {
        HttpURLConnection conn = (HttpURLConnection)
                new URL(url).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod(method);
            conn.setRequestProperty("User-Agent",
                    NewsStore.UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + bearer);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            if (body != null) {
                conn.setRequestProperty("Content-Type",
                        "application/json");
                conn.setDoOutput(true);
                try (OutputStream out =
                             conn.getOutputStream()) {
                    out.write(body.getBytes(
                            StandardCharsets.UTF_8));
                }
            }
            int status = conn.getResponseCode();
            InputStream in = status >= 200 && status < 300
                    ? conn.getInputStream()
                    : conn.getErrorStream();
            String json = in == null ? ""
                    : new String(NewsStore.readAll(
                            in, 1024 * 1024),
                            StandardCharsets.UTF_8);
            if (status < 200 || status >= 300) {
                throw new IllegalStateException(
                        "HTTP " + status);
            }
            return json;
        } finally {
            conn.disconnect();
        }
    }

    private String powerLabel(String key) {
        String value = power.optString(key, "unknown");
        return "on".equals(value) ? "オン"
                : "off".equals(value) ? "オフ" : "不明";
    }

    private void render() {
        if (list == null) return;
        String detail = power.optString("detail", "");
        powerLine.setText("PC " + powerLabel("pc")
                + " / LLM " + powerLabel("llm"));
        if (statusLine != null) {
            String phase = power.optString("phase", "");
            String label;
            int color;
            switch (phase) {
                case "responding": {
                    long started = power.optLong("ts", 0);
                    long secs = started > 0 ? Math.max(0,
                            (System.currentTimeMillis()
                                    - started) / 1000) : 0;
                    label = "思考中…（" + secs + "秒）";
                    color = BLUE; break;
                }
                case "starting":
                    label = "起動中"; color = GREEN; break;
                case "checking":
                    label = "確認中（試行中）";
                    color = GRAY; break;
                case "stopping":
                    label = "停止中"; color = RED; break;
                case "error":
                    label = "エラー"; color = RED; break;
                case "idle":
                    label = "待機中"; color = GREEN; break;
                case "off":
                    label = "オフ"; color = GRAY; break;
                default:
                    label = "確認中…"; color = GRAY; break;
            }
            String m = power.optString("model", "");
            String modelLabel = "llm-jp".equals(m)
                    ? "LLM-jp" : "glimmer".equals(m)
                    ? "Muse-Glimmer-30B (8GB)" : "qwen35".equals(m)
                    ? "Qwen4-35B (Strata)" : "qwen".equals(m)
                    ? "Qwen3-8B" : "";
            long ts = power.optLong("ts", 0);
            long age = ts > 0 ? Math.max(0,
                    (System.currentTimeMillis() - ts)
                            / 1000) : -1;
            statusLine.setTextColor(color);
            statusLine.setText("● " + label
                    + (modelLabel.isEmpty() ? ""
                            : " · " + modelLabel)
                    + (detail.isEmpty() ? ""
                            : "（" + detail + "）")
                    + (age >= 0 && !"responding".equals(phase)
                            ? " · " + age + "秒前" : ""));
        }
        boolean busy = busy();
        // Touch the input only on a busy transition: poking
        // enabled/hint on every 1.5s poll churns the IME
        // connection and flips Japanese to alphabetic.
        if (lastBusy == null || lastBusy != busy) {
            if (input != null) {
                input.setEnabled(!busy);
                input.setAlpha(busy ? 0.45f : 1f);
                input.setHint(busy
                        ? "思考中…応答を待ってね"
                        : "ローカルAIに話しかける");
            }
            if (sendButton != null) {
                sendButton.setEnabled(!busy);
                sendButton.setAlpha(busy ? 0.45f : 1f);
            }
            lastBusy = busy;
            // llm-no-auto-keyboard-v1: after a reply the
            // keyboard stays down; tapping input opens it.
        }
        // Rebuild bubbles only when messages actually
        // change; rebuilding every poll also recreated
        // focusable selectable views under the IME.
        String signature = messages.toString();
        if (signature.equals(lastMessagesSignature)) return;
        lastMessagesSignature = signature;
        list.removeAllViews();
        if (messages.length() == 0) {
            TextView empty = tv(
                    "まだ何もないよ。話しかけてみてね。",
                    14, GRAY, false);
            empty.setGravity(Gravity.CENTER);
            empty.setPadding(0, dp(32), 0, 0);
            list.addView(empty);
            return;
        }
        for (int i = 0; i < messages.length(); i++) {
            JSONObject m = messages.optJSONObject(i);
            if (m == null) continue;
            String role = m.optString("role", "");
            boolean mine = "user".equals(role);
            boolean system = "system".equals(role);
            LinearLayout row = new LinearLayout(activity);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(system ? Gravity.CENTER
                    : mine ? Gravity.END : Gravity.START);
            String text = m.optString("text", "");
            boolean pending = mine && "pending".equals(
                    m.optString("status", ""));
            TextView bubble = tv(text, system ? 12 : 15,
                    system ? GRAY : INK, false);
            bubble.setBackground(rounded(
                    system ? BG : mine ? BLUE_DARK : BG2, 16));
            bubble.setPadding(dp(12), dp(9), dp(12), dp(9));
            bubble.setTextIsSelectable(true);
            // Selectable text is focusable in touch
            // mode; a bubble taking focus restarts the
            // IME and flips Japanese to alphabetic
            // (same class as 1.8.225). Long-press
            // selection still works without focus.
            bubble.setFocusable(false);
            bubble.setFocusableInTouchMode(false);
            LinearLayout.LayoutParams lp =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.topMargin = dp(6);
            if (mine) lp.leftMargin = dp(48);
            else if (!system) lp.rightMargin = dp(48);
            if (pending) {
                // Outside the bubble frame, left of it.
                TextView sending = tv("送信中...", 11,
                        GRAY, false);
                LinearLayout.LayoutParams slp =
                        new LinearLayout.LayoutParams(
                                ViewGroup.LayoutParams
                                        .WRAP_CONTENT,
                                ViewGroup.LayoutParams
                                        .WRAP_CONTENT);
                slp.topMargin = dp(6);
                slp.rightMargin = dp(6);
                slp.gravity = Gravity.BOTTOM;
                row.addView(sending, slp);
            }
            row.addView(bubble, lp);
            list.addView(row);
        }
        // Never fullScroll(FOCUS_DOWN): it hands focus
        // to the bottommost bubble, stealing it from the
        // input and restarting the IME (alphabetic flip).
        scroll.post(() -> {
            if (scroll.getChildCount() > 0) {
                scroll.scrollTo(0,
                        scroll.getChildAt(0).getHeight());
            }
        });
    }
}
