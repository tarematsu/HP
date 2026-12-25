package com.tarematsu.news;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.method.LinkMovementMethod;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * フェリス tab (2026-12-25 user request, renamed from
 * Muse the same day): reproduces the main
 * chat inside くらし. History is the merged cloud record
 * (Felis replies the bridge posts + user messages, both
 * phone-typed and main-chat-observed; last 50 kept per side
 * in R2, paired-device reads only). Sending reuses the
 * reply queue, so a message typed here lands in the main
 * chat and the answer returns through the same history.
 * While the tab is visible it long-polls the history
 * endpoint, so new replies appear without a manual refresh;
 * the resident notification/voice path is unchanged.
 * Privacy: history lives in memory only (never written to
 * disk on the phone), and FLAG_SECURE is on while the tab
 * is shown so the chat stays out of recents/screenshots.
 */
final class MuseChatViewer {
    static final String SOURCE = "フェリス";

    private static final int BG = Color.rgb(17, 20, 24);
    private static final int BG2 = Color.rgb(27, 31, 38);
    private static final int INK = Color.rgb(242, 244, 247);
    private static final int GRAY = Color.rgb(154, 163, 175);
    private static final int FAINT = Color.rgb(110, 119, 130);
    private static final int BORDER = Color.rgb(44, 50, 59);
    private static final int BLUE = Color.rgb(84, 150, 235);
    private static final int USER_BG = Color.rgb(31, 78, 140);

    static final class Message {
        final String role;
        final String text;
        final long ts;
        final boolean pending;
        final boolean partial;

        Message(String role, String text, long ts,
                boolean pending) {
            this(role, text, ts, pending, false);
        }

        Message(String role, String text, long ts,
                boolean pending, boolean partial) {
            this.role = role;
            this.text = text;
            this.ts = ts;
            this.pending = pending;
            this.partial = partial;
        }
    }

    private final Activity activity;
    private final Supplier<LinearLayout> bottomNav;
    private final Runnable openSettings;
    private final Handler handler =
            new Handler(Looper.getMainLooper());

    // Cache-first: the last fetched history renders instantly
    // on re-entry while a fresh long-poll runs behind it.
    private final List<Message> messages = new ArrayList<>();
    private String knownStamp = "";
    private boolean loaded;
    private boolean visible;
    private int generation;
    private ScrollView scroll;
    private LinearLayout bubbleColumn;
    private TextView statusView;
    private EditText input;
    private boolean sending;
    // Render diffing: rebuilding every bubble on each poll
    // (partials land every ~300ms while generating) made
    // the tab flicker, worst with the keyboard up resizing
    // the viewport (2026-12-25 report). Unchanged history
    // skips the rebuild; a streaming partial updates only
    // the last bubble's text in place.
    private String renderedSignature = null;
    private int renderedCount = -1;
    private TextView lastBodyView;
    private TextView lastMetaView;

    MuseChatViewer(Activity activity,
            Supplier<LinearLayout> bottomNav,
            Runnable openSettings) {
        this.activity = activity;
        this.bottomNav = bottomNav;
        this.openSettings = openSettings;
    }

    private int dp(float value) {
        return Math.round(value * activity.getResources()
                .getDisplayMetrics().density);
    }

    private TextView tv(String text, float sizeSp, int color,
            boolean bold) {
        TextView view = new TextView(activity);
        view.setText(text);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private LinearLayout col() {
        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.HORIZONTAL);
        return layout;
    }

    private GradientDrawable bubbleBg(int fill) {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(fill);
        bg.setCornerRadius(dp(16));
        return bg;
    }

    void show() {
        visible = true;
        activity.getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout root = col();
        root.setBackgroundColor(BG);

        LinearLayout bar = row();
        bar.setPadding(dp(10), dp(8), dp(10), dp(8));
        TextView settings = tv("⚙", 22, GRAY, false);
        settings.setGravity(Gravity.CENTER);
        settings.setContentDescription("設定");
        settings.setOnClickListener(v -> {
            hide();
            openSettings.run();
        });
        bar.addView(settings, new LinearLayout.LayoutParams(
                dp(48), ViewGroup.LayoutParams.MATCH_PARENT));
        LinearLayout title = col();
        title.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView titleMain = tv("フェリス", 19, INK, true);
        titleMain.setGravity(Gravity.CENTER);
        title.addView(titleMain);
        TextView titleSub = tv("メインチャット", 11,
                FAINT, false);
        titleSub.setGravity(Gravity.CENTER);
        title.addView(titleSub);
        bar.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        View balance = new View(activity);
        bar.addView(balance, new LinearLayout.LayoutParams(
                dp(48), dp(1)));
        root.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(56)));

        statusView = tv("", 11, FAINT, false);
        statusView.setPadding(dp(14), 0, dp(14), 0);
        statusView.setGravity(Gravity.CENTER_VERTICAL);
        statusView.setSingleLine(true);
        root.addView(statusView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(24)));
        View line = new View(activity);
        line.setBackgroundColor(BORDER);
        root.addView(line, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 1));

        scroll = new ScrollView(activity);
        scroll.setBackgroundColor(BG);
        scroll.setFillViewport(true);
        bubbleColumn = col();
        bubbleColumn.setPadding(dp(12), dp(12), dp(12), dp(12));
        scroll.addView(bubbleColumn,
                new ScrollView.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout inputRow = row();
        inputRow.setPadding(dp(10), dp(8), dp(10), dp(8));
        inputRow.setBackgroundColor(BG2);
        inputRow.setGravity(Gravity.BOTTOM);
        input = new EditText(activity);
        input.setHint("フェリスにメッセージ");
        input.setTextColor(INK);
        input.setHintTextColor(FAINT);
        input.setTextSize(15);
        input.setMaxLines(4);
        input.setImeOptions(EditorInfo.IME_ACTION_SEND);
        input.setContentDescription("フェリスにメッセージ");
        input.setBackground(bubbleBg(BG));
        input.setPadding(dp(14), dp(10), dp(14), dp(10));
        input.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_SEND) {
                send();
                return true;
            }
            return false;
        });
        inputRow.addView(input, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView sendButton = tv("送信", 15, Color.WHITE, true);
        sendButton.setGravity(Gravity.CENTER);
        sendButton.setPadding(dp(18), dp(10), dp(18), dp(10));
        sendButton.setBackground(bubbleBg(BLUE));
        sendButton.setContentDescription("送信");
        sendButton.setOnClickListener(v -> send());
        LinearLayout.LayoutParams sendParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        sendParams.leftMargin = dp(8);
        inputRow.addView(sendButton, sendParams);
        root.addView(inputRow);

        root.addView(bottomNav.get(),
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        dp(62)));
        // Edge-to-edge (targetSdk 35): the window does not
        // resize for the keyboard, so pad by the IME inset
        // here; without it the keyboard overlays the input
        // row and the layout jumps as it animates.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets bars = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars());
            android.graphics.Insets ime = insets.getInsets(
                    android.view.WindowInsets.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right,
                    Math.max(bars.bottom, ime.bottom));
            return insets;
        });
        activity.setContentView(root);
        root.requestApplyInsets();
        renderedSignature = null;
        renderedCount = -1;
        render(true);
        startPolling();
    }

    /** Leaving the tab: stop polling, drop the secure flag. */
    void hide() {
        visible = false;
        generation++;
        activity.getWindow().clearFlags(
                WindowManager.LayoutParams.FLAG_SECURE);
    }

    void destroy() {
        hide();
        handler.removeCallbacksAndMessages(null);
    }

    private void setStatus(String text) {
        if (statusView != null
                && !text.contentEquals(statusView.getText())) {
            statusView.setText(text);
        }
    }

    private String messagesSignature() {
        StringBuilder out = new StringBuilder();
        out.append(Pairing.isPaired(activity)).append('|')
                .append(loaded);
        for (Message m : messages) {
            out.append('\n').append(m.role).append('|')
                    .append(m.ts).append('|')
                    .append(m.pending).append('|')
                    .append(m.partial).append('|').append(m.text);
        }
        return out.toString();
    }

    private void render(boolean scrollToBottom) {
        if (bubbleColumn == null) return;
        String signature = messagesSignature();
        if (signature.equals(renderedSignature)) return;
        // Streaming partial: only the last bubble's text
        // changed. Update it in place instead of rebuilding
        // the whole column (the flicker source).
        if (renderedSignature != null && lastBodyView != null
                && messages.size() == renderedCount
                && !messages.isEmpty()
                && signature.startsWith(
                        renderedSignature.substring(0,
                                Math.max(0,
                                        renderedSignature
                                                .lastIndexOf('|'))))) {
            Message last = messages.get(messages.size() - 1);
            if (!last.text.contentEquals(lastBodyView.getText())) {
                lastBodyView.setText(last.text);
                linkify(lastBodyView);
            }
            if (lastMetaView != null) {
                lastMetaView.setText(timeLabel(last.ts)
                        + (last.pending ? " 送信中…" : "")
                        + (last.partial ? " 生成中…" : ""));
            }
            renderedSignature = signature;
            renderedCount = messages.size();
            if (scrollToBottom && scroll != null) {
                scroll.post(() -> scroll.fullScroll(
                        View.FOCUS_DOWN));
            }
            return;
        }
        renderedSignature = signature;
        renderedCount = messages.size();
        lastBodyView = null;
        lastMetaView = null;
        bubbleColumn.removeAllViews();
        if (!Pairing.isPaired(activity)) {
            TextView note = tv(
                    "未ペアリングだよ。設定からペアリングすると"
                            + "メインチャットがここに出るね。",
                    14, GRAY, false);
            note.setGravity(Gravity.CENTER);
            note.setPadding(dp(24), dp(48), dp(24), dp(24));
            bubbleColumn.addView(note);
            setStatus("");
            return;
        }
        if (messages.isEmpty()) {
            TextView note = tv(loaded
                    ? "まだ履歴がないよ。下から送ってみてね。"
                    : "読み込み中…", 14, GRAY, false);
            note.setGravity(Gravity.CENTER);
            note.setPadding(dp(24), dp(48), dp(24), dp(24));
            bubbleColumn.addView(note);
        }
        String lastDay = "";
        for (Message message : messages) {
            String day = dayLabel(message.ts);
            if (!day.equals(lastDay)) {
                lastDay = day;
                TextView dayView = tv(day, 11, FAINT, false);
                dayView.setGravity(Gravity.CENTER);
                dayView.setPadding(0, dp(10), 0, dp(6));
                bubbleColumn.addView(dayView);
            }
            bubbleColumn.addView(bubble(message));
        }
        if (scrollToBottom && scroll != null) {
            scroll.post(() -> scroll.fullScroll(
                    View.FOCUS_DOWN));
        }
    }

    private View bubble(Message message) {
        boolean user = "user".equals(message.role);
        LinearLayout wrap = col();
        // Full width, or the wrap shrinks to the bubble and
        // sits at the left edge: the user's bubble and its
        // time label then never reach the right edge
        // (2026-12-25 user report).
        wrap.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        wrap.setGravity(user ? Gravity.END : Gravity.START);
        if (!user) {
            TextView name = tv("フェリス", 11, FAINT, false);
            name.setPadding(dp(6), dp(8), 0, dp(2));
            wrap.addView(name);
        }
        TextView body = tv(message.text, 15, INK, false);
        body.setTextIsSelectable(true);
        linkify(body);
        body.setPadding(dp(14), dp(10), dp(14), dp(10));
        body.setBackground(bubbleBg(user ? USER_BG : BG2));
        body.setMaxWidth(dp(300));
        LinearLayout.LayoutParams bodyParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        bodyParams.gravity = user ? Gravity.END : Gravity.START;
        bodyParams.topMargin = dp(user ? 8 : 0);
        bodyParams.leftMargin = dp(user ? 56 : 0);
        bodyParams.rightMargin = dp(user ? 0 : 56);
        wrap.addView(body, bodyParams);
        TextView meta = tv(timeLabel(message.ts)
                + (message.pending ? " 送信中…" : "")
                + (message.partial ? " 生成中…" : ""),
                10, FAINT, false);
        meta.setPadding(dp(6), dp(2), dp(6), 0);
        LinearLayout.LayoutParams metaParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        metaParams.gravity = user ? Gravity.END : Gravity.START;
        wrap.addView(meta, metaParams);
        lastBodyView = body;
        lastMetaView = meta;
        return wrap;
    }

    private static final Pattern LINK = Pattern.compile(
            "https?://[^\\s<>\"'）)]+");

    /** Plain-text bubbles with tappable http(s) links only. */
    private void linkify(TextView body) {
        String text = body.getText().toString();
        Matcher matcher = LINK.matcher(text);
        if (!matcher.find()) return;
        android.text.SpannableString span =
                new android.text.SpannableString(text);
        matcher.reset();
        while (matcher.find()) {
            span.setSpan(new android.text.style.URLSpan(
                    matcher.group()), matcher.start(),
                    matcher.end(),
                    android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        body.setText(span);
        body.setLinkTextColor(BLUE);
        body.setMovementMethod(
                LinkMovementMethod.getInstance());
    }

    private String dayLabel(long ts) {
        if (ts <= 0) return "";
        SimpleDateFormat format = new SimpleDateFormat(
                "yyyy年M月d日 (E)", Locale.JAPAN);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Tokyo"));
        return format.format(new Date(ts));
    }

    private String timeLabel(long ts) {
        if (ts <= 0) return "";
        SimpleDateFormat format = new SimpleDateFormat(
                "H:mm", Locale.JAPAN);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Tokyo"));
        return format.format(new Date(ts));
    }

    private void send() {
        if (sending || input == null) return;
        String text = input.getText().toString().trim();
        if (text.isEmpty()) return;
        sending = true;
        input.setText("");
        Message optimistic = new Message("user", text,
                System.currentTimeMillis(), true);
        messages.add(optimistic);
        render(true);
        setStatus("送信中…");
        new Thread(() -> {
            String detail =
                    FelisInbox.postReplyStatus(activity, text);
            handler.post(() -> {
                sending = false;
                if (!visible) return;
                if (detail.isEmpty()) {
                    setStatus("フェリス考え中…");
                    // The queued message comes back through
                    // history; drop the optimistic copy then.
                    refreshNow();
                } else {
                    messages.remove(optimistic);
                    render(false);
                    setStatus("送信できなかった (" + detail + ")");
                    if (input != null
                            && input.getText().length() == 0) {
                        input.setText(text);
                    }
                }
            });
        }, "muse-chat-send").start();
    }

    private void refreshNow() {
        knownStamp = "";
        startPolling();
    }

    /** Long-poll loop while visible; each cycle holds up to
     *  25s server-side and returns as soon as either side
     *  advances, so replies appear in about a second. */
    private void startPolling() {
        final int gen = ++generation;
        if (!Pairing.isPaired(activity)) {
            setStatus("未ペアリング");
            return;
        }
        new Thread(() -> {
            while (visible && gen == generation) {
                try {
                    fetchHistory(gen);
                } catch (Exception e) {
                    handler.post(() -> {
                        if (visible && gen == generation) {
                            setStatus(loaded
                                    ? "再接続中…" : "読み込めなかった");
                        }
                    });
                    sleepQuietly(5_000);
                }
            }
        }, "muse-chat-poll").start();
    }

    private void fetchHistory(int gen) throws Exception {
        String url = Routes.felisInboxUrl() + "/history"
                + "?wait=25&known=" + knownStamp;
        HttpURLConnection conn = (HttpURLConnection)
                new URL(url).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", NewsStore.UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + Pairing.bearer(activity));
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(40000);
            if (conn.getResponseCode() != 200) {
                throw new IllegalStateException(
                        "history HTTP " + conn.getResponseCode());
            }
            String json;
            try (InputStream in = conn.getInputStream()) {
                json = new String(
                        NewsStore.readAll(in, 512 * 1024),
                        StandardCharsets.UTF_8);
            }
            JSONObject result = new JSONObject(json);
            String partialId = result.optString("partialId", "");
            String stamp = result.optLong("felisSeq", 0)
                    + ":" + result.optLong("userSeq", 0) + ":"
                    + (partialId.isEmpty() ? ""
                        : partialId + "@"
                            + result.optLong("partialRev", 0));
            JSONArray array = result.optJSONArray("messages");
            List<Message> fetched = new ArrayList<>();
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    JSONObject item = array.optJSONObject(i);
                    if (item == null) continue;
                    String text = item.optString("text", "");
                    if (text.isEmpty()) continue;
                    fetched.add(new Message(
                            item.optString("role", "felis"),
                            text, item.optLong("ts", 0),
                            false,
                            item.optBoolean("partial", false)));
                }
            }
            handler.post(() -> {
                if (!visible || gen != generation) return;
                knownStamp = stamp;
                loaded = true;
                boolean atBottom = isNearBottom();
                messages.clear();
                messages.addAll(fetched);
                boolean streaming = false;
                for (Message m : fetched) {
                    if (m.partial) streaming = true;
                }
                setStatus(streaming ? "生成中…" : "");
                render(atBottom);
            });
        } finally {
            conn.disconnect();
        }
    }

    private boolean isNearBottom() {
        if (scroll == null || bubbleColumn == null) return true;
        int viewport = scroll.getHeight();
        int content = bubbleColumn.getHeight();
        return content - (scroll.getScrollY() + viewport)
                < dp(160);
    }

    private static void sleepQuietly(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }
}
