package com.tarematsu.news;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.ImageView;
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
import java.net.URLEncoder;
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
 * external AI. llm-session-log-v2: the session log
 * stays in the mailbox while the LLM / image
 * generation runs (reopening the tab re-reads it) and
 * is cleared on restart / power off. Nothing is
 * persisted on device. No notifications, no read-aloud.
 * llm-log-transition-v1: the display log survives
 * local<->cloud transitions (merged by id, carried
 * in process RAM across tab close/reopen, no disk);
 * home text is still never mirrored to the cloud.
 */
final class LlmViewer {
    static final String SOURCE = "LLM";
    // llm-voice-home-v1: process-local proof that this
    // reply follows a chat the user just sent here.
    private static volatile long lastChatSentAt;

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
    // llm-pullrefresh-v1: pull-to-refresh state.
    private android.widget.FrameLayout pullArea;
    private LinearLayout pullIndicator;
    private TextView pullSpinner;
    private TextView pullLabel;
    private boolean pullRefreshing;
    private boolean forceFetchPending;
    private boolean pullSpinRunning;
    private TextView statusLine;
    private TextView sendButton;
    private boolean localPending;
    // llm-waiting-state-v1: delivery is known, but the
    // bridge has not confirmed its responding phase yet.
    private boolean chatSending;
    private boolean chatWaiting;
    private String chatSendingId = "";
    private String lastBusyState;
    private EditText input;
    private boolean polling;
    private String model = "gemma4";
    private Boolean lastBusy;
    private String lastMessagesSignature;
    private TextView pcToggle;
    private TextView llmToggle;
    // llm-nolog-v1: model selection is ONE selection
    // button opening a list, so adding models stays a
    // one-line MODELS entry (no chip rows to grow).
    // llm-gemma-only-v1: the other chat models
    // were deleted 2026-12-30; chat is
    // Gemma-4 only. Deleted ids in prefs/mailbox
    // fall back to gemma4.
    private static final String[][] MODELS = {
            {"gemma4", "Gemma-4-26B-A4B Plato"},
    };
    // llm-anima-orig-v1: four image picker rows.
    // Unknown/deleted ids fall back to MOSS-Image.
    private static final String[][] IMAGE_MODELS = {
            // llm-moss-image-v1: MOSS-Image SFT
            {"moss-image", "MOSS-Image"},
            {"anima", "anima-cpu"},
            {"anima-orig", "Anima"},
    };
    private TextView modelSelector;
    // llm-log-transition-v1: session counters are
    // per mailbox; a bump on either route (restart /
    // power off clears both) drops the carried log.
    private long sessionLocal = -1;
    private long sessionCloud = -1;
    private String epochLocal = "";
    private String epochCloud = "";
    private long clearGenKnown = -1;
    // Process-RAM carry across tab close/reopen and
    // route switches. Never written to disk; dropped
    // with the app process.
    private static JSONArray carryMessages;
    private static long carrySessionLocal = -1;
    private static long carrySessionCloud = -1;
    private static String carryImageId;
    private static Bitmap carryBitmap;
    // llm-imgspace-v1: past generated images are
    // carried in process RAM too; a fresh viewer
    // used to refetch every one on each tab open,
    // growing rows one by one (flicker).
    private static java.util.Map<String, Bitmap>
            carryReceivedImages;
    // llm-image-gen-v1: image generation mode state
    // (in-memory only; dropped with the tab).
    private boolean imageMode;
    // llm-muse-layout-v1 + llm-seamless-v1:
    // mode follows the model
    // picker; image chips live under the model
    // selector, prompt = chat input/send.
    private LinearLayout imageControls;
    private EditText negativeInput;
    // llm-uimerge-v1: one merged resolution/steps
    // chip (was two chips in their own row).
    private TextView imageParamsChip;
    private String imageModel = "moss-image";
    private String selectedSize = "1024x1024";
    private int selectedSteps = 8;
    // llm-anima-v1: model selection installs its
    // size/steps options in applyImagePreset.
    private String[] imageSizeValues =
            {"1024x1024", "832x1216", "1216x832"};
    private int[] imageStepValues = {8, 12, 16};
    // llm-local-direct-v1: home Wi-Fi talks to the
    // tablet bridge directly over the LAN; outside (or
    // local unreachable) falls back to the cloud
    // mailbox. Same JSON shape on both routes.
    private volatile boolean localMode;
    private volatile long localRetryAt;
    private String cachedImageId;
    private String fetchingImageId;
    private Bitmap cachedBitmap;
    // llm-attach-ui-v2: every received image (max 4
    // kept by the mailbox) is cached so the chat
    // timeline can show it next to its bubble, not
    // only the latest one in the image panel.
    // llm-imgfix-v1: insertion-ordered so the
    // oldest bitmaps can be evicted (cap 6).
    private final java.util.Map<String, Bitmap>
            receivedImages =
                new java.util.LinkedHashMap<>();
    private final java.util.Set<String>
            fetchingImages = new java.util.HashSet<>();
    // llm-imgfix-v1: a failed fetch retries after a
    // backoff, never blacklisted forever (one attempt
    // during a bridge restart used to hide the image
    // for the whole process lifetime).
    private final java.util.Map<String, Long>
            failedImageRetryAt =
                new java.util.HashMap<>();
    // llm-log-transition-v1: a home-generated image
    // cannot be fetched outside (never mirrored);
    // do not retry it every poll on the same route.
    private String failedImageKey;
    // llm-attach-v1: one attached image shared by
    // chat (Gemma-4 vision) and image generation
    // (img2img init). RAM only, downscaled JPEG.
    static final int PICK_IMAGE_REQUEST = 4206;
    // llm-charref-v1: reference image picker.
    static final int PICK_CHARREF_REQUEST = 4207;
    private boolean charRefOn;
    private boolean charRefCustom;
    private Bitmap charRefBitmap;
    private String charRefBase64 = "";
    private TextView charRefToggle;
    private ImageView charRefThumb;
    private Bitmap attachBitmap;
    private String attachBase64 = "";
    private LinearLayout attachRow;
    private ImageView attachThumb;
    private TextView attachLabel;
    private LinearLayout denoiseRow;
    private TextView[] denoiseChips;
    private double selectedDenoise = 0.55;
    private static final double[] DENOISE_VALUES =
            {0.35, 0.55, 0.75};
    private final java.util.Map<String, Bitmap>
            attachThumbs = new java.util.HashMap<>();

    // Realtime status only while this tab is open:
    // active poll 1.5s, idle poll 6s, watch heartbeat
    // 15s; all stop in close().
    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (!open) return;
            fetch();
            // llm-stabilize-v1: tick render so a stale
            // lockout expires on screen even if every
            // fetch is failing.
            render();
            boolean active = busy() || chatSending
                    || chatWaiting || localPending;
            // req-budget-v1: idle tabs poll less often to
            // reduce Worker requests while the viewer stays open.
            handler.postDelayed(this, active ? 1500 : 6000);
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

    // tab-anim-v1: same fade + small rise as
    // KakuyomuViewer.animateIn.
    private void animateInTab(View view, int index) {
        if (view == null || index > 14) return;
        view.animate().cancel();
        view.setAlpha(0f);
        view.setTranslationY(dp(14));
        view.animate().alpha(1f).translationY(0)
                .setStartDelay(index * 28L)
                .setDuration(240)
                .setInterpolator(
                        new android.view.animation
                                .DecelerateInterpolator())
                .start();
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
        // llm-log-transition-v1: restore the carried
        // display log; the first fetch drops it if
        // either mailbox session moved (restart/off).
        if (messages.length() == 0
                && carryMessages != null) {
            messages = carryMessages;
            sessionLocal = carrySessionLocal;
            sessionCloud = carrySessionCloud;
            cachedImageId = carryImageId;
            cachedBitmap = carryBitmap;
            // llm-imgspace-v1: restore past images
            // so reopening shows them at once.
            if (carryReceivedImages != null) {
                receivedImages.putAll(
                        carryReceivedImages);
            }
            if (cachedBitmap != null
                    && cachedImageId != null) {
                receivedImages.put(cachedImageId,
                        cachedBitmap);
            }
        }
        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);

        // llm-header2-v1: FrameLayout header; avatar
        // and status are centered on the screen, not
        // offset by the side buttons.
        android.widget.FrameLayout header =
                new android.widget.FrameLayout(activity);
        header.setPadding(dp(10), dp(8), dp(10), dp(8));
        // Settings gear: previous plain style, same
        // as the other tabs (llm-settings-gear-v1).
        TextView settings = tv("⚙", 22, GRAY, false);
        settings.setGravity(Gravity.CENTER);
        settings.setContentDescription("設定");
        settings.setOnClickListener(v ->
                ((MainActivity) activity)
                        .showSettingsFromLlm());
        header.addView(settings,
                new android.widget.FrameLayout.LayoutParams(
                        dp(48), dp(48),
                        Gravity.TOP | Gravity.START));
        // llm-avatar-header-v1: Muse avatar centered
        // at the top (breathing animation, gif-like);
        // the "LLM" title text is gone.
        android.widget.FrameLayout avatarBox =
                new android.widget.FrameLayout(activity);
        android.widget.ImageView avatar =
                new android.widget.ImageView(activity);
        avatar.setImageResource(R.drawable.felis_avatar);
        avatar.setScaleType(
                android.widget.ImageView.ScaleType.CENTER_CROP);
        avatar.setContentDescription("フェリス");
        android.graphics.drawable.GradientDrawable clip =
                new android.graphics.drawable.GradientDrawable();
        clip.setShape(android.graphics.drawable
                .GradientDrawable.OVAL);
        clip.setColor(BG2);
        avatar.setBackground(clip);
        avatar.setClipToOutline(true);
        // llm-uimerge-v1: avatar icon 1.5x
        // (72dp -> 108dp).
        android.widget.FrameLayout.LayoutParams alp =
                new android.widget.FrameLayout.LayoutParams(
                        dp(108), dp(108),
                        Gravity.CENTER);
        avatarBox.addView(avatar, alp);
        android.animation.ObjectAnimator breathe =
                android.animation.ObjectAnimator.ofFloat(
                        avatar, "scaleY", 1f, 1.04f);
        breathe.setDuration(1600);
        breathe.setRepeatCount(
                android.animation.ValueAnimator.INFINITE);
        breathe.setRepeatMode(
                android.animation.ValueAnimator.REVERSE);
        breathe.setInterpolator(new android.view.animation
                .AccelerateDecelerateInterpolator());
        breathe.start();
        LinearLayout center = new LinearLayout(activity);
        center.setOrientation(LinearLayout.VERTICAL);
        center.setGravity(Gravity.CENTER_HORIZONTAL);
        center.addView(avatarBox,
                new LinearLayout.LayoutParams(
                        dp(108), dp(108)));
        TextView name = tv("フェリス", 16, INK, true);
        name.setGravity(Gravity.CENTER);
        center.addView(name);
        statusLine = tv("● 確認中…", 12, GRAY, true);
        statusLine.setGravity(Gravity.CENTER);
        statusLine.setBackground(rounded(BG2, 14));
        statusLine.setPadding(dp(12), dp(3),
                dp(12), dp(3));
        LinearLayout.LayoutParams statusLp =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        statusLp.topMargin = dp(2);
        center.addView(statusLine, statusLp);
        header.addView(center,
                new android.widget.FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        Gravity.CENTER_HORIZONTAL));
        attachHeaderPull(header);
        root.addView(header);
        LinearLayout powerRow = new LinearLayout(activity);
        powerRow.setOrientation(LinearLayout.HORIZONTAL);
        powerRow.setPadding(dp(16), 0, dp(16), dp(8));
        // llm-power-toggle-v1: PC power and LLM on/off
        // are separate single toggle buttons; when on,
        // the button becomes the off button.
        // llm-header2-v1: three status buttons with
        // a leading dot, green/red like the status
        // pill; each tap opens a confirm dialog.
        // llm-row-v1: PC / LLM / model share one row.
        // PC and LLM are the same minimal fixed width;
        // the model selector (added below, once prefs
        // are loaded) takes all remaining width.
        pcToggle = toggleButton(true);
        llmToggle = toggleButton(false);
        LinearLayout.LayoutParams toggleLp =
                new LinearLayout.LayoutParams(dp(72),
                        ViewGroup.LayoutParams
                                .WRAP_CONTENT);
        powerRow.addView(pcToggle, toggleLp);
        powerRow.addView(spacer());
        powerRow.addView(llmToggle,
                new LinearLayout.LayoutParams(dp(72),
                        ViewGroup.LayoutParams
                                .WRAP_CONTENT));
        powerRow.addView(spacer());

        model = activity.getSharedPreferences(
                "llm-tab", android.content.Context.MODE_PRIVATE)
                .getString("model", "gemma4");
        // llm-del3-v1: a deleted model left in prefs
        // falls back to the default instead of sending
        // a dead id.
        boolean knownModel = false;
        for (String[] m : MODELS) {
            if (m[0].equals(model)) knownModel = true;
        }
        if (!knownModel) model = "gemma4";
        // llm-moss-only-v1: image model choice
        // saved on device; anything deleted or
        // unknown falls back to MOSS-Image.
        imageModel = activity.getSharedPreferences(
                "llm-tab", android.content.Context.MODE_PRIVATE)
                .getString("imageModel",
                        "moss-image");
        boolean knownImageModel = false;
        for (String[] m : IMAGE_MODELS) {
            if (m[0].equals(imageModel)) {
                knownImageModel = true;
            }
        }
        if (!knownImageModel) {
            imageModel = "moss-image";
        }
        // llm-imgparams-v1: restore image mode (and
        // with it the saved resolution/steps).
        imageMode = activity.getSharedPreferences(
                "llm-tab",
                android.content.Context.MODE_PRIVATE)
                .getBoolean("imageMode", false);
        // llm-norestart-v1: no PC restart button.
        // llm-row-v1: model selector fills the rest
        // of the PC / LLM row.
        modelSelector = modelSelectorButton();
        powerRow.addView(modelSelector, weight());
        root.addView(powerRow);
        renderModelSelector();
        buildImageControls(root);

        scroll = new ScrollView(activity);
        list = new LinearLayout(activity);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(12), dp(4), dp(12), dp(12));
        scroll.addView(list);
        // llm-pullrefresh-v1: indicator overlay above
        // the chat list, same look as ニュース/カクヨム.
        pullArea = new android.widget.FrameLayout(activity);
        pullArea.addView(scroll,
                new android.widget.FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
        pullIndicator = new LinearLayout(activity);
        pullIndicator.setOrientation(LinearLayout.HORIZONTAL);
        pullIndicator.setGravity(Gravity.CENTER);
        pullIndicator.setBackgroundColor(BG2);
        pullSpinner = tv("↻", 20, BLUE, true);
        pullSpinner.setGravity(Gravity.CENTER);
        pullSpinner.setContentDescription("更新アニメーション");
        pullIndicator.addView(pullSpinner,
                new LinearLayout.LayoutParams(dp(28), dp(28)));
        pullLabel = tv("引っ張って更新", 13, BLUE, true);
        pullLabel.setGravity(Gravity.CENTER);
        pullIndicator.addView(pullLabel);
        pullIndicator.setVisibility(View.GONE);
        pullIndicator.setTranslationY(-dp(48));
        android.widget.FrameLayout.LayoutParams pullLp =
                new android.widget.FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        dp(48));
        pullLp.gravity = Gravity.TOP;
        pullArea.addView(pullIndicator, pullLp);
        root.addView(pullArea, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        buildAttachRow(root);
        buildNegativeInput(root);

        LinearLayout bar = new LinearLayout(activity);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(12), dp(8), dp(12), dp(8));
        bar.setBackground(rounded(BG2, 28));
        input = new EditText(activity);
        input.setHint("メッセージ");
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
        bar.addView(attachButton());
        bar.addView(input, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView send = tv("↑", 18, INK, true);
        send.setContentDescription("送信");
        sendButton = send;
        send.setGravity(Gravity.CENTER);
        send.setBackground(rounded(BLUE_DARK, 22));
        send.setPadding(dp(18), dp(10), dp(18), dp(10));
        LinearLayout.LayoutParams sendLp =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        sendLp.leftMargin = dp(8);
        // llm-seamless-v1: one send button;
        // image model selected = generate.
        send.setOnClickListener(v -> {
            if (imageMode) sendImage();
            else sendChat();
        });
        bar.addView(send, sendLp);
        root.addView(bar);

        root.addView(bottomNav.get());
        // tab-anim-v1: Kakuyomu-style entrance for the
        // LLM tab too; bottom nav stays still.
        animateInTab(header, 0);
        animateInTab(powerRow, 1);
        animateInTab(scroll, 2);
        animateInTab(bar, 3);
        activity.setContentView(root);
        renderMode();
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
        // llm-log-transition-v1: no on-device history,
        // but the display log is carried in process
        // RAM so reopening (home or outside) keeps it
        // while the session runs. The mailbox re-read
        // on reopen merges in and a session bump on
        // either route drops the carried copy.
        carryMessages = messages;
        carrySessionLocal = sessionLocal;
        carrySessionCloud = sessionCloud;
        carryImageId = cachedImageId;
        carryBitmap = cachedBitmap;
        // llm-imgspace-v1
        carryReceivedImages =
                new java.util.LinkedHashMap<>(
                        receivedImages);
        messages = new JSONArray();
        seq = 0;
        sessionLocal = -1;
        sessionCloud = -1;
        cachedImageId = null;
        fetchingImageId = null;
        cachedBitmap = null;
        failedImageKey = null;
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

    private TextView toggleButton(boolean pc) {
        TextView button = tv(pc ? "●PC" : "●LLM",
                13, INK, true);
        button.setGravity(Gravity.CENTER);
        button.setBackground(rounded(BG2, 14));
        button.setPadding(dp(8), dp(9), dp(8), dp(9));
        button.setOnClickListener(v -> {
            boolean on = "on".equals(power.optString(
                    pc ? "pc" : "llm", ""));
            String action = pc
                    ? (on ? "pc-off" : "pc-on")
                    : (on ? "llm-off" : "llm-on");
            new AlertDialog.Builder(activity)
                    .setMessage(pc
                            ? (on ? "PCの電源をオフにする？"
                                    : "PCの電源をオンにする？")
                            : (on ? "LLMをオフにする？"
                                    + "（PCはそのまま）"
                                    : "LLMをオンにする？"))
                    .setPositiveButton(on ? "オフにする"
                                    : "オンにする",
                            (d, w) -> {
                                // Optimistic status until
                                // bridge phases arrive.
                                JSONObject before =
                                        snapshotPower();
                                localPending = true;
                                try {
                                    power.put("phase", on
                                            ? "stopping"
                                            : "starting");
                                    power.put("detail", pc
                                            ? (on
                                                ? "シャットダウン中"
                                                : "PCを起こしてる")
                                            : (on
                                                ? "LLMを終了中"
                                                : "LLMサーバー起動中"));
                                    if (!pc) {
                                        power.put("model",
                                                model);
                                    }
                                    power.put("ts", System
                                            .currentTimeMillis());
                                } catch (Exception ignored) {
                                }
                                render();
                                post("power", "", action,
                                        "", null,
                                        optimisticRollback(
                                                before,
                                                null));
                            })
                    .setNegativeButton("やめる", null)
                    .show();
        });
        return button;
    }

    // llm-header2-v1: leading dot colored green
    // (on) / red (off), same colors as status pill.
    private CharSequence dotLabel(String label,
            boolean on) {
        android.text.SpannableString text =
                new android.text.SpannableString(
                        "●" + label);
        text.setSpan(new android.text.style
                .ForegroundColorSpan(on ? GREEN : RED),
                0, 1,
                android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return text;
    }

    private void renderToggles() {
        boolean pcOn = "on".equals(
                power.optString("pc", ""));
        boolean llmOn = "on".equals(
                power.optString("llm", ""));
        if (pcToggle != null) {
            pcToggle.setText(dotLabel("PC", pcOn));
            pcToggle.setBackground(rounded(BG2, 20));
            pcToggle.setContentDescription("PC "
                    + powerLabel("pc") + " · "
                    + (localMode ? "ローカル"
                            : "クラウド"));
        }
        if (llmToggle != null) {
            llmToggle.setText(dotLabel("LLM", llmOn));
            llmToggle.setBackground(rounded(BG2, 20));
        }
    }

    private String modelLabel(String value) {
        for (String[] m : MODELS) {
            if (m[0].equals(value)) return m[1];
        }
        return value;
    }

    private TextView modelSelectorButton() {
        TextView button = tv("", 13, INK, true);
        button.setGravity(Gravity.CENTER);
        button.setBackground(rounded(BG2, 14));
        button.setPadding(dp(8), dp(9), dp(8), dp(9));
        button.setFocusable(false);
        button.setContentDescription("モデル選択");
        button.setOnClickListener(v -> showModelPicker());
        return button;
    }

    private void showModelPicker() {
        // llm-seamless-v1: ONE list - chat model(s)
        // first, then image models. Picking an image
        // model switches to image generation in
        // place; picking Gemma switches back. No
        // separate mode button, no confirm dialog.
        int total = MODELS.length
                + IMAGE_MODELS.length;
        String[] labels = new String[total];
        int checked = 0;
        for (int i = 0; i < total; i++) {
            boolean image = i >= MODELS.length;
            String[] m = image
                    ? IMAGE_MODELS[i - MODELS.length]
                    : MODELS[i];
            labels[i] = m[1];
            if (image == imageMode && m[0].equals(
                    image ? imageModel : model)) {
                checked = i;
            }
        }
        new AlertDialog.Builder(activity)
                .setTitle("モデルを選ぶ")
                .setSingleChoiceItems(labels, checked,
                        (dialog, which) -> {
                            dialog.dismiss();
                            boolean image = which
                                    >= MODELS.length;
                            String[] m = image
                                    ? IMAGE_MODELS[which
                                            - MODELS.length]
                                    : MODELS[which];
                            pickModel(m[0], m[1],
                                    image);
                        })
                .setNegativeButton("やめる", null)
                .show();
    }

    private void pickModel(String value,
                           String label,
                           boolean image) {
        // llm-seamless-v1: reflect immediately.
        // llm-imgparams-v1: mode survives relaunch.
        activity.getSharedPreferences("llm-tab",
                android.content.Context.MODE_PRIVATE)
                .edit().putBoolean("imageMode", image)
                .apply();
        if (image) {
            imageMode = true;
            // llm-moss-only-v1: always persist
            // the pick so a deleted id left in
            // prefs is overwritten.
            boolean changed =
                    !value.equals(imageModel);
            imageModel = value;
            activity.getSharedPreferences(
                    "llm-tab",
                    android.content.Context
                            .MODE_PRIVATE)
                    .edit()
                    .putString("imageModel",
                            imageModel)
                    .apply();
            if (changed) applyImagePreset();
            renderMode();
            render();
            return;
        }
        imageMode = false;
        if (!value.equals(model)) {
            model = value;
            activity.getSharedPreferences("llm-tab",
                    android.content.Context.MODE_PRIVATE)
                    .edit().putString("model", model)
                    .apply();
        }
        renderMode();
        render();
    }

    private String imageModelLabel() {
        for (String[] m : IMAGE_MODELS) {
            if (m[0].equals(imageModel)) return m[1];
        }
        return IMAGE_MODELS[0][1];
    }

    // llm-anima-orig-v1 + llm-image-preset-v1:
    // per-model image presets.
    private void applyImagePreset() {
        switch (imageModel) {
            case "anima":
                imageSizeValues = new String[]{
                        "832x1216", "1024x1024",
                        "1216x832"};
                imageStepValues = new int[]{4, 6, 8};
                selectedSize = "832x1216";
                selectedSteps = 4;
                break;
            case "anima-orig":
                imageSizeValues = new String[]{
                        "832x1216", "1024x1024",
                        "1216x832"};
                imageStepValues = new int[]{8, 10, 12};
                selectedSize = "832x1216";
                selectedSteps = 8;
                break;
            case "moss-image":
                // llm-moss-speed-v1: DMD turbo
                // preset 1024x1024 / 8 steps.
                imageSizeValues = new String[]{
                        "1024x1024", "832x1216",
                        "1216x832"};
                imageStepValues =
                        new int[]{8, 12, 16};
                selectedSize = "1024x1024";
                selectedSteps = 8;
                break;
            default:
                imageSizeValues = new String[]{
                        "1024x1024", "832x1216",
                        "1216x832"};
                imageStepValues =
                        new int[]{8, 12, 16};
                selectedSize = "1024x1024";
                selectedSteps = 8;
                break;
        }
        // llm-charref-v1 + llm-anima-v1:
        // per-model guided reference defaults.
        if (charRefOn) {
            if ("anima".equals(imageModel)
                    || "anima-orig".equals(imageModel)) {
                selectedSize = "832x1216";
                selectedSteps = "anima-orig".equals(imageModel)
                        ? 8 : 4;
            } else {
                selectedSize = "672x896";
                selectedSteps = 25;
            }
        }
        // llm-imgparams-v1: saved free choice wins
        // over the preset, across launches.
        loadImageParams();
        rebuildImageChips();
    }

    // ---- llm-charref-v1: MOSS CharRef ----
    // Character-reference LoRA on the PC: the
    // reference image (default: bundled Felis
    // avatar = current Muse avatar) plus a scene
    // prompt redraws the same character. The
    // on/off choice lives in prefs and the picked
    // image in app-private storage (cache), so
    // both survive relaunch. The reference rides
    // the attachment channel with a charRef flag;
    // img2img attach is not combined with it.
    private java.io.File charRefFile() {
        return new java.io.File(
                activity.getFilesDir(),
                "charref-ref.jpg");
    }

    private void loadCharRefState() {
        android.content.SharedPreferences prefs =
                activity.getSharedPreferences(
                        "llm-tab",
                        android.content.Context
                                .MODE_PRIVATE);
        charRefOn = prefs.getBoolean(
                "charRefOn", false);
        charRefCustom = prefs.getBoolean(
                "charRefCustom", false);
        executor.execute(() -> {
            try {
                Bitmap bmp = null;
                java.io.File cached = charRefFile();
                if (charRefCustom && cached.exists()) {
                    bmp = BitmapFactory.decodeFile(
                            cached.getAbsolutePath());
                }
                if (bmp == null) {
                    charRefCustom = false;
                    bmp = BitmapFactory.decodeResource(
                            activity.getResources(),
                            R.drawable.felis_avatar);
                }
                if (bmp == null) return;
                Bitmap flat = flattenOnWhite(bmp);
                String b64 = encodeJpegBase64(flat);
                handler.post(() -> {
                    charRefBitmap = flat;
                    charRefBase64 = b64;
                    renderCharRefRow();
                });
            } catch (Exception ignored) {
            }
        });
    }

    private Bitmap flattenOnWhite(Bitmap bmp) {
        int max = Math.max(bmp.getWidth(),
                bmp.getHeight());
        if (max > 1024) {
            float s = 1024f / max;
            bmp = Bitmap.createScaledBitmap(bmp,
                    Math.max(1, Math.round(
                            bmp.getWidth() * s)),
                    Math.max(1, Math.round(
                            bmp.getHeight() * s)),
                    true);
        }
        Bitmap flat = Bitmap.createBitmap(
                bmp.getWidth(), bmp.getHeight(),
                Bitmap.Config.ARGB_8888);
        android.graphics.Canvas canvas =
                new android.graphics.Canvas(flat);
        canvas.drawColor(Color.WHITE);
        canvas.drawBitmap(bmp, 0, 0, null);
        return flat;
    }

    private String encodeJpegBase64(Bitmap flat) {
        java.io.ByteArrayOutputStream out =
                new java.io.ByteArrayOutputStream();
        flat.compress(Bitmap.CompressFormat.JPEG,
                90, out);
        return android.util.Base64.encodeToString(
                out.toByteArray(),
                android.util.Base64.NO_WRAP);
    }

    private void setCharRefOn(boolean on) {
        if (on == charRefOn) return;
        // Each mode keeps its own saved size/steps.
        saveImageParams();
        charRefOn = on;
        activity.getSharedPreferences("llm-tab",
                android.content.Context.MODE_PRIVATE)
                .edit().putBoolean("charRefOn", on)
                .apply();
        if (on) {
            // Reference replaces img2img attach.
            clearAttachment();
            if ("anima".equals(imageModel)
                    || "anima-orig".equals(imageModel)) {
                selectedSize = "832x1216";
                selectedSteps = "anima-orig".equals(imageModel)
                        ? 8 : 4;
            } else {
                selectedSize = "672x896";
                selectedSteps = 25;
            }
        } else if ("anima".equals(imageModel)
                || "anima-orig".equals(imageModel)) {
            selectedSize = "832x1216";
            selectedSteps = "anima-orig".equals(imageModel)
                    ? 8 : 4;
        } else {
            selectedSize = "1024x1024";
            selectedSteps = 8;
        }
        loadImageParams();
        rebuildImageChips();
        renderCharRefRow();
        renderAttachRow();
    }

    private void pickCharRefImage() {
        if (busy()) return;
        android.content.Intent intent =
                new android.content.Intent(
                        android.content.Intent
                                .ACTION_GET_CONTENT);
        intent.setType("image/*");
        intent.addCategory(android.content.Intent
                .CATEGORY_OPENABLE);
        try {
            activity.startActivityForResult(intent,
                    PICK_CHARREF_REQUEST);
        } catch (Exception e) {
            Toast.makeText(activity,
                    "画像を選べなかったよ",
                    Toast.LENGTH_SHORT).show();
        }
    }

    void onCharRefPicked(android.net.Uri uri) {
        if (uri == null) return;
        executor.execute(() -> {
            try {
                Bitmap bmp;
                try (InputStream in = activity
                        .getContentResolver()
                        .openInputStream(uri)) {
                    bmp = BitmapFactory.decodeStream(in);
                }
                if (bmp == null) {
                    throw new IllegalStateException(
                            "decode");
                }
                Bitmap flat = flattenOnWhite(bmp);
                // App cache: private file, reused on
                // every launch until replaced.
                try (java.io.FileOutputStream fos =
                        new java.io.FileOutputStream(
                                charRefFile())) {
                    flat.compress(
                            Bitmap.CompressFormat.JPEG,
                            90, fos);
                }
                String b64 = encodeJpegBase64(flat);
                handler.post(() -> {
                    charRefBitmap = flat;
                    charRefBase64 = b64;
                    charRefCustom = true;
                    activity.getSharedPreferences(
                            "llm-tab",
                            android.content.Context
                                    .MODE_PRIVATE)
                            .edit()
                            .putBoolean(
                                    "charRefCustom",
                                    true)
                            .apply();
                    renderCharRefRow();
                    Toast.makeText(activity,
                            "参照画像を保存したよ",
                            Toast.LENGTH_SHORT).show();
                });
            } catch (Exception e) {
                handler.post(() -> Toast.makeText(
                        activity,
                        "画像を読み込めなかったよ",
                        Toast.LENGTH_SHORT).show());
            }
        });
    }

    private void renderCharRefRow() {
        if (charRefToggle != null) {
            charRefToggle.setText("キャラ参照 "
                    + (charRefOn ? "ON" : "OFF"));
            charRefToggle.setBackground(rounded(
                    charRefOn ? BLUE_DARK : BG2, 14));
        }
        if (charRefThumb != null
                && charRefBitmap != null) {
            charRefThumb.setImageBitmap(
                    charRefBitmap);
        }
        // llm-uimerge-v1: no pick button; tapping
        // the thumbnail re-picks the reference
        // (the thumbnail itself shows which image
        // is current, saved or the default avatar).
    }


    // llm-imgparams-v1: free resolution / steps
    // dialog; saved per image model and reused on
    // the next launch.
    private void saveImageParams() {
        activity.getSharedPreferences("llm-tab",
                android.content.Context.MODE_PRIVATE)
                .edit()
                // llm-charref-v1: charref keeps its
                // own saved size/steps preset.
                .putString("imgSize_" + imageModel
                        + (charRefOn ? "_charref" : ""),
                        selectedSize)
                .putInt("imgSteps_" + imageModel
                        + (charRefOn ? "_charref" : ""),
                        selectedSteps)
                .apply();
    }

    private void loadImageParams() {
        android.content.SharedPreferences prefs =
                activity.getSharedPreferences(
                        "llm-tab",
                        android.content.Context
                                .MODE_PRIVATE);
        String size = prefs.getString(
                "imgSize_" + imageModel
                        + (charRefOn ? "_charref" : ""),
                "");
        if (size != null && size.matches(
                "\\d+x\\d+")) {
            selectedSize = size;
        }
        int steps = prefs.getInt(
                "imgSteps_" + imageModel
                        + (charRefOn ? "_charref" : ""),
                0);
        if (steps >= 1 && steps <= 100) {
            selectedSteps = steps;
        }
        // llm-moss-speed-v1: one-time migration
        // of the old saved defaults (30 -> 8
        // turbo, CharRef 50 -> 25). A value the
        // user sets afterwards is kept as-is.
        if (!prefs.getBoolean(
                "mossSpeedMigrated", false)) {
            if (!charRefOn && selectedSteps == 30) {
                selectedSteps = 8;
            }
            if (charRefOn && selectedSteps == 50) {
                selectedSteps = 25;
            }
            prefs.edit().putBoolean(
                    "mossSpeedMigrated", true)
                    .apply();
            saveImageParams();
        }
    }

    private EditText numberField(String label,
                                 int value) {
        EditText field = new EditText(activity);
        field.setText(String.valueOf(value));
        field.setHint(label);
        field.setContentDescription(label);
        field.setInputType(
                InputType.TYPE_CLASS_NUMBER);
        field.setSelectAllOnFocus(true);
        return field;
    }

    private int parseClamped(EditText field, int fallback,
                             int min, int max,
                             boolean multipleOf8) {
        int value;
        try {
            value = Integer.parseInt(field.getText()
                    .toString().trim());
        } catch (Exception e) {
            value = fallback;
        }
        value = Math.max(min, Math.min(max, value));
        if (multipleOf8) {
            value = Math.max(min,
                    Math.round(value / 8f) * 8);
        }
        return value;
    }

    private void showImageParamsDialog() {
        String[] wh = selectedSize.split("x");
        int curW = 832;
        int curH = 1216;
        try {
            curW = Integer.parseInt(wh[0]);
            curH = Integer.parseInt(wh[1]);
        } catch (Exception ignored) {
        }
        final int fallbackW = curW;
        final int fallbackH = curH;
        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(8), dp(20), 0);
        EditText widthField = numberField("幅", curW);
        EditText heightField = numberField("高さ", curH);
        EditText stepsField = numberField(
                "ステップ", selectedSteps);
        box.addView(tv("幅（8の倍数・256〜2048）",
                13, GRAY, false));
        box.addView(widthField);
        box.addView(tv("高さ（8の倍数・256〜2048）",
                13, GRAY, false));
        box.addView(heightField);
        box.addView(tv("ステップ（1〜100）",
                13, GRAY, false));
        box.addView(stepsField);
        // Preset shortcuts fill the fields.
        LinearLayout presets = new LinearLayout(
                activity);
        presets.setOrientation(
                LinearLayout.HORIZONTAL);
        presets.setPadding(0, dp(10), 0, 0);
        for (String value : imageSizeValues) {
            TextView chip = optionChip(value, () -> {
                String[] p = value.split("x");
                widthField.setText(p[0]);
                heightField.setText(p[1]);
            });
            presets.addView(chip, weight());
            presets.addView(spacer());
        }
        box.addView(presets);
        new AlertDialog.Builder(activity)
                .setTitle("解像度・ステップ")
                .setView(box)
                .setPositiveButton("保存", (dialog, w) -> {
                    int width = parseClamped(
                            widthField, fallbackW,
                            256, 2048, true);
                    int height = parseClamped(
                            heightField, fallbackH,
                            256, 2048, true);
                    selectedSize = width + "x" + height;
                    selectedSteps = parseClamped(
                            stepsField, selectedSteps,
                            1, 100, false);
                    saveImageParams();
                    renderImageChips();
                })
                .setNegativeButton("やめる", null)
                .show();
    }

    private void rebuildImageChips() {
        // llm-imgparams-v1: free resolution/steps
        // dialog, saved per model/mode.
        // llm-uimerge-v1: the single merged chip is
        // built in the CharRef row (see
        // buildImageControls); rebuilding is just
        // re-rendering its label.
        renderImageChips();
    }

    private void renderModelSelector() {
        if (modelSelector == null) return;
        modelSelector.setText("モデル: "
                + (imageMode ? imageModelLabel()
                        : modelLabel(model))
                + " ▾");
    }

    // llm-stabilize-v1: ts = publish freshness,
    // phaseSince = scene start. A lockout label whose
    // evidence is stale is not a lockout: maintenance/
    // checking expire after 90s without a fresh
    // publish (a live bridge republishes every ~1-10s
    // while watched), an active job phase after 20min
    // (longest generation ~5min). This is the app-side
    // half of never freezing on アップデート中 etc.
    private String effectivePhase() {
        String phase = power.optString("phase", "");
        long now = System.currentTimeMillis();
        long ts = power.optLong("ts", 0);
        long since = power.optLong("phaseSince", ts);
        if (("maintenance".equals(phase)
                || "checking".equals(phase))
                && ts > 0 && now - ts > 90_000) {
            return "";
        }
        if (("starting".equals(phase)
                || "stopping".equals(phase)
                || "responding".equals(phase)
                || "generating".equals(phase))
                && since > 0
                && now - since > 20 * 60_000) {
            return "";
        }
        return phase;
    }

    // llm-maintenance-v1: tuning etc. lockout.
    private boolean maintenance() {
        return "maintenance".equals(effectivePhase());
    }

    // llm-lockout-v2: every inoperable scene locks
    // every control: tuning/update (maintenance),
    // PC/model starting, stopping (shutdown/
    // restart), responding, generating, checking,
    // and a send in flight.
    private boolean lockout() {
        if (maintenance() || localPending
                || chatSending || chatWaiting) {
            return true;
        }
        String phase = effectivePhase();
        return "starting".equals(phase)
                || "stopping".equals(phase)
                || "responding".equals(phase)
                || "generating".equals(phase)
                || "checking".equals(phase);
    }

    // llm-lockout-v2: name the scene, not just
    // 起動中/停止中 (再起動中, シャットダウン中,
    // PC起動中, アップデート中, ...).
    private String lockoutLabel() {
        String phase = effectivePhase();
        String detail = power.optString("detail", "");
        if ("maintenance".equals(phase)) {
            return detail.isEmpty()
                    ? "チューニング中" : detail;
        }
        if ("starting".equals(phase)) {
            if (detail.contains("PCを起こしてる")) {
                return "PC起動中";
            }
            return detail.isEmpty()
                    || detail.contains("試行中")
                    ? "起動中" : detail;
        }
        if ("stopping".equals(phase)) {
            return detail.isEmpty()
                    ? "停止中" : detail;
        }
        if ("responding".equals(phase)) return "思考中";
        if ("generating".equals(phase)) return "生成中";
        if ("checking".equals(phase)) {
            if (chatSending) return "送信中";
            if (chatWaiting) return "送信済み・応答待ち";
            return "確認中";
        }
        if ("error".equals(phase)) return "PC側エラー";
        if (chatSending) return "送信中";
        if (chatWaiting) return "送信済み・応答待ち";
        return "";
    }

    private boolean busy() {
        if (localPending) return true;
        if (maintenance()) return true;
        String phase = effectivePhase();
        if ("responding".equals(phase)
                || "starting".equals(phase)
                || "generating".equals(phase)
                || "stopping".equals(phase)) return true;
        for (int i = 0; i < messages.length(); i++) {
            JSONObject m = messages.optJSONObject(i);
            // llm-log-transition-v1: a pending row from
            // the other route completes in that mailbox
            // only; it must not block sending here. It
            // flips to done when that route is read.
            // llm-stabilize-v1: bridge expires pending
            // after 30min; an older row must not wedge
            // busy() forever.
            long rowTs = m == null ? 0
                    : m.optLong("ts", 0);
            if (m != null && "pending".equals(
                    m.optString("status", ""))
                    && (rowTs == 0 || System
                        .currentTimeMillis() - rowTs
                        < 35 * 60_000)
                    && (localMode ? "local" : "cloud")
                        .equals(m.optString(
                            "_route", "cloud"))) {
                return true;
            }
        }
        return false;
    }

    // llm-senderr-rollback-v1: optimistic UI state
    // is only a loan until the POST lands. A send
    // error means nothing reached the bridge, so
    // restore the pre-tap state verbatim; leaving
    // phase=stopping/starting behind wedged busy()
    // and locked every button, and the optimistic
    // power.ts made fetch() reject the bridge's
    // authoritative snapshot as stale.
    private JSONObject snapshotPower() {
        try {
            return new JSONObject(power.toString());
        } catch (Exception e) {
            return power;
        }
    }

    private Runnable optimisticRollback(
            JSONObject before, String beforeModel) {
        return () -> {
            power = before;
            if (beforeModel != null
                    && !beforeModel.equals(model)) {
                model = beforeModel;
                activity.getSharedPreferences("llm-tab",
                        android.content.Context
                                .MODE_PRIVATE)
                        .edit().putString("model", model)
                        .apply();
                renderModelSelector();
            }
        };
    }

    private void sendChat() {
        if (busy()) return;
        String text = input.getText().toString().trim();
        // llm-attach-v1: image-only send is allowed.
        String attach = attachBase64;
        Bitmap attachBmp = attachBitmap;
        if (text.isEmpty() && attach.isEmpty()) return;
        if (text.isEmpty()) {
            text = "この画像について教えて";
        }
        input.setText("");
        clearAttachment();
        lastChatSentAt = System.currentTimeMillis();
        // Warm the on-device model before the local answer
        // arrives so its first sentence does not wait.
        if (TrustedWifi.homeLanAllowed(activity)
                && FelisInbox.voiceEnabled(activity)) {
            IrodoriTts.maybeWarmUp(activity);
        }
        localPending = true;
        // llm-waiting-state-v1: show the bubble at once as
        // 送信中...; the same job id dedups it in
        // mergeMessages once the mailbox row arrives,
        // and the label flips to 送信済み・応答待ち on delivery.
        chatSending = true;
        chatWaiting = false;
        chatSendingId = "llm-" + UUID.randomUUID();
        try {
            JSONObject mine = new JSONObject();
            mine.put("id", chatSendingId);
            mine.put("role", "user");
            mine.put("text", text);
            mine.put("status", "pending");
            mine.put("ts", System.currentTimeMillis());
            mine.put("_route",
                    localMode ? "local" : "cloud");
            if (!attach.isEmpty()) {
                mine.put("hasAttach", true);
                if (attachBmp != null) {
                    attachThumbs.put(
                            chatSendingId, attachBmp);
                }
            }
            messages.put(mine);
        } catch (Exception ignored) {
        }
        render();
        post("chat", text, "", attach, attachBmp);
    }

    private void dropOptimisticChat() {
        JSONArray next = new JSONArray();
        for (int i = 0; i < messages.length(); i++) {
            JSONObject m = messages.optJSONObject(i);
            if (m != null && !chatSendingId.equals(
                    m.optString("id", ""))) {
                next.put(m);
            }
        }
        messages = next;
    }


    // ---- llm-image-gen-v1: image generation mode ----
    // Same mailbox, kind="image": the bridge stops the
    // LLM models, runs ComfyUI on the PC, and the PNG
    // comes back through R2. In-memory only, no
    // notification / read-aloud, nothing in settings.

    private EditText imageField(String hint, String desc,
                                int lines) {
        EditText field = new EditText(activity);
        field.setHint(hint);
        field.setTextColor(INK);
        field.setHintTextColor(GRAY);
        field.setTextSize(15);
        field.setBackground(rounded(BG2, 14));
        field.setPadding(dp(14), dp(10), dp(14), dp(10));
        field.setInputType(InputType.TYPE_CLASS_TEXT
                | InputType.TYPE_TEXT_VARIATION_NORMAL
                | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        field.setImeHintLocales(
                android.os.LocaleList
                        .forLanguageTags("ja-JP"));
        field.setImeOptions(
                EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        field.setImportantForAutofill(
                View.IMPORTANT_FOR_AUTOFILL_NO);
        field.setContentDescription(desc);
        field.setMaxLines(lines);
        field.setMinLines(lines);
        field.setGravity(Gravity.TOP);
        return field;
    }

    private TextView optionChip(String label,
                                Runnable action) {
        TextView chip = tv(label, 13, INK, true);
        chip.setGravity(Gravity.CENTER);
        chip.setPadding(dp(6), dp(9), dp(6), dp(9));
        chip.setFocusable(false);
        chip.setOnClickListener(v -> action.run());
        return chip;
    }

    // llm-seamless-v1: image buttons continue
    // directly under the model selector.
    private void buildImageControls(
            LinearLayout root) {
        imageControls = new LinearLayout(activity);
        imageControls.setOrientation(
                LinearLayout.VERTICAL);
        imageControls.setPadding(dp(16), 0,
                dp(16), dp(8));
        // llm-imgrow-v1 superseded by
        // llm-uimerge-v1: no separate resolution/
        // steps row; the merged chip sits in the
        // CharRef row below.
        // llm-charref-v1: thumbnail (tap to
        // re-pick) + ON/OFF toggle + merged
        // resolution/steps chip, one row.
        loadCharRefState();
        LinearLayout charRefRow = new LinearLayout(
                activity);
        charRefRow.setOrientation(
                LinearLayout.HORIZONTAL);
        charRefRow.setGravity(Gravity.CENTER_VERTICAL);
        charRefRow.setPadding(0, 0, 0, 0);
        charRefThumb = new ImageView(activity);
        charRefThumb.setScaleType(
                ImageView.ScaleType.CENTER_CROP);
        charRefThumb.setContentDescription(
                "キャラ参照の参照画像");
        charRefThumb.setOnClickListener(
                v -> pickCharRefImage());
        charRefRow.addView(charRefThumb,
                new LinearLayout.LayoutParams(
                        dp(44), dp(44)));
        charRefRow.addView(spacer());
        charRefToggle = optionChip("キャラ参照 OFF",
                () -> setCharRefOn(!charRefOn));
        charRefToggle.setContentDescription(
                "キャラ参照のオンオフ");
        charRefRow.addView(charRefToggle, weight());
        charRefRow.addView(spacer());
        // llm-uimerge-v1: merged resolution/steps
        // chip where the reference pick button
        // was; tap opens the free dialog.
        imageParamsChip = optionChip(
                "解像度・ステップ ▾", () ->
                        showImageParamsDialog());
        charRefRow.addView(imageParamsChip, weight());
        imageControls.addView(charRefRow);
        renderCharRefRow();
        // llm-attach-v1: img2img change strength,
        // shown only while an image is attached.
        denoiseRow = new LinearLayout(activity);
        denoiseRow.setOrientation(
                LinearLayout.HORIZONTAL);
        denoiseRow.setPadding(0, dp(8), 0, 0);
        String[] denoiseNames = {
                "変化小", "変化中", "変化大"};
        denoiseChips = new TextView[
                DENOISE_VALUES.length];
        for (int i = 0; i < DENOISE_VALUES.length;
                i++) {
            double value = DENOISE_VALUES[i];
            denoiseChips[i] = optionChip(
                    denoiseNames[i], () -> {
                        selectedDenoise = value;
                        renderDenoiseChips();
                    });
            if (i > 0) denoiseRow.addView(spacer());
            denoiseRow.addView(denoiseChips[i],
                    weight());
        }
        denoiseRow.setVisibility(View.GONE);
        imageControls.addView(denoiseRow);
        renderDenoiseChips();
        applyImagePreset();
        imageControls.setVisibility(View.GONE);
        root.addView(imageControls);
    }

    // llm-seamless-v1: NG field above the chat
    // input bar, red text on a dark-red ground.
    private void buildNegativeInput(
            LinearLayout root) {
        negativeInput = imageField(
                "ネガティブ（NG・任意）",
                "画像生成ネガティブ", 1);
        negativeInput.setTextColor(RED);
        negativeInput.setHintTextColor(
                Color.rgb(198, 110, 108));
        negativeInput.setBackground(rounded(
                Color.rgb(58, 24, 24), 18));
        negativeInput.setMaxLines(2);
        LinearLayout.LayoutParams lp =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams
                                .MATCH_PARENT,
                        ViewGroup.LayoutParams
                                .WRAP_CONTENT);
        lp.leftMargin = dp(12);
        lp.rightMargin = dp(12);
        lp.bottomMargin = dp(8);
        negativeInput.setVisibility(View.GONE);
        root.addView(negativeInput, lp);
    }

    private void renderImageChips() {
        // llm-imgparams-v1: tap opens the free
        // dialog; llm-uimerge-v1: one merged chip,
        // current values in the description.
        if (imageParamsChip != null) {
            imageParamsChip.setText(
                    "解像度・ステップ ▾");
            imageParamsChip.setContentDescription(
                    "解像度・ステップを選ぶ（"
                    + selectedSize.replace("x", "×")
                    + "、ステップ" + selectedSteps
                    + "）");
            imageParamsChip.setBackground(
                    rounded(BG2, 14));
        }
    }

    private void renderMode() {
        // llm-seamless-v1: timeline and input bar
        // never swap; only the image chips (under
        // the model name) and NG field appear.
        if (imageControls != null) {
            imageControls.setVisibility(imageMode
                    ? View.VISIBLE : View.GONE);
        }
        if (negativeInput != null) {
            negativeInput.setVisibility(imageMode
                    ? View.VISIBLE : View.GONE);
        }
        if (input != null && !busy()) {
            input.setHint(imageMode
                    ? "プロンプト（英語タグ推奨）"
                    : "メッセージ");
        }
        renderModelSelector();
        renderAttachRow();
    }

    private void sendImage() {
        if (busy()) return;
        String prompt = input.getText().toString()
                .trim();
        // llm-charref-v1: ON sends the cached
        // reference image as the attachment with
        // the charRef flag; img2img is not mixed.
        boolean useCharRef = charRefOn
                && !charRefBase64.isEmpty();
        if (charRefOn && !useCharRef) {
            Toast.makeText(activity,
                    "参照画像を読み込み中だよ",
                    Toast.LENGTH_SHORT).show();
            return;
        }
        String attach = useCharRef
                ? charRefBase64 : attachBase64;
        Bitmap attachBmp = useCharRef
                ? charRefBitmap : attachBitmap;
        if (prompt.isEmpty() && attach.isEmpty()) return;
        if (prompt.isEmpty()) {
            prompt = "same subject, high quality, "
                    + "detailed";
        }
        input.setText("");
        // llm-charref-v1: the cached reference is
        // kept for the next generation.
        if (!useCharRef) clearAttachment();
        // llm-attach-ui-v2: keep the attached image
        // in RAM keyed by the job id so the chat
        // timeline shows what was sent.
        final String imageJobId = "llm-"
                + UUID.randomUUID().toString();
        if (!attach.isEmpty() && attachBmp != null) {
            attachThumbs.put(imageJobId, attachBmp);
        }
        String promptFinal = prompt;
        String negative = negativeInput.getText()
                .toString().trim();
        JSONObject before = snapshotPower();
        Runnable rollback =
                optimisticRollback(before, null);
        localPending = true;
        try {
            power.put("phase", "starting");
            power.put("model", imageModel);
            power.put("detail", "画像生成を起動中");
            power.put("ts", System.currentTimeMillis());
        } catch (Exception ignored) {
        }
        render();
        String bearer = Pairing.bearer(activity);
        if (bearer.isEmpty()) {
            localPending = false;
            rollback.run();
            Toast.makeText(activity,
                    "送信エラー：ペアリングが必要です",
                    Toast.LENGTH_SHORT).show();
            render();
            return;
        }
        String[] wh = selectedSize.split("x");
        executor.execute(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("id", imageJobId);
                body.put("kind", "image");
                body.put("imageModel", imageModel);
                body.put("text", promptFinal);
                body.put("negative", negative);
                body.put("width",
                        Integer.parseInt(wh[0]));
                body.put("height",
                        Integer.parseInt(wh[1]));
                body.put("steps", selectedSteps);
                // llm-attach-v1: img2img init image.
                // llm-charref-v1: same channel carries
                // the character reference when ON.
                if (!attach.isEmpty()) {
                    JSONObject att = new JSONObject();
                    att.put("dataBase64", attach);
                    att.put("contentType", "image/jpeg");
                    body.put("attachment", att);
                    if (useCharRef) {
                        body.put("charRef", true);
                    } else {
                        body.put("denoise",
                                selectedDenoise);
                    }
                }
                requestRouted("POST", "", body.toString());
                handler.post(this::fetch);
            } catch (Exception e) {
                handler.post(() -> {
                    localPending = false;
                    rollback.run();
                    // llm-attach-v1: restore for retry.
                    // llm-charref-v1: reference stays
                    // cached, nothing to restore.
                    if (!useCharRef
                            && !attach.isEmpty()
                            && attachBase64.isEmpty()) {
                        attachBase64 = attach;
                        attachBitmap = attachBmp;
                        renderAttachRow();
                    }
                    Toast.makeText(activity,
                            "送信エラー：送信できなかったよ",
                            Toast.LENGTH_SHORT).show();
                    render();
                    // Reconcile with the bridge in
                    // case the job actually landed.
                    fetch();
                });
            }
        });
    }

    // llm-imgfull-v1: tap a generated image for
    // true fullscreen (immersive, tap to close).
    private void showImageFullscreen(Bitmap bitmap) {
        if (bitmap == null) return;
        android.app.Dialog dialog =
                new android.app.Dialog(activity,
                        android.R.style
                                .Theme_Black_NoTitleBar_Fullscreen);
        ImageView full = new ImageView(activity);
        full.setImageBitmap(bitmap);
        full.setScaleType(
                ImageView.ScaleType.FIT_CENTER);
        full.setBackgroundColor(
                android.graphics.Color.BLACK);
        full.setContentDescription(
                "全画面画像（タップで閉じる）");
        full.setOnClickListener(v -> dialog.dismiss());
        dialog.setContentView(full,
                new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams
                                .MATCH_PARENT));
        dialog.show();
        android.view.Window window = dialog.getWindow();
        if (window != null) {
            window.setLayout(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT);
            window.setBackgroundDrawable(
                    new android.graphics.drawable
                            .ColorDrawable(
                                    android.graphics
                                            .Color.BLACK));
            window.getDecorView()
                    .setSystemUiVisibility(
                            android.view.View
                                    .SYSTEM_UI_FLAG_FULLSCREEN
                            | android.view.View
                                    .SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | android.view.View
                                    .SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | android.view.View
                                    .SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | android.view.View
                                    .SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | android.view.View
                                    .SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    private JSONObject latestImageMessage() {
        for (int i = messages.length() - 1; i >= 0; i--) {
            JSONObject m = messages.optJSONObject(i);
            if (m != null && !m.optString("imageId", "")
                    .isEmpty()) {
                return m;
            }
        }
        return null;
    }


    // llm-imgspace-v1: reserve the exact image
    // box before the bitmap lands. Aspect ratios
    // (dimensions only, id hashed) persist in
    // prefs; unknown images fall back to the
    // selected generation size, then square.
    private float[] imageAspect(String imageId) {
        try {
            String saved = activity
                    .getSharedPreferences("llm-tab",
                        android.content.Context
                                .MODE_PRIVATE)
                    .getString("imgAspect:"
                            + Integer.toHexString(
                                imageId.hashCode()), "");
            String[] p = saved.split("x");
            if (p.length == 2) {
                float w = Float.parseFloat(p[0]);
                float h = Float.parseFloat(p[1]);
                if (w > 0 && h > 0) {
                    return new float[]{w, h};
                }
            }
        } catch (Exception ignored) {
        }
        try {
            String[] p = selectedSize.split("x");
            float w = Float.parseFloat(p[0]);
            float h = Float.parseFloat(p[1]);
            if (w > 0 && h > 0) {
                return new float[]{w, h};
            }
        } catch (Exception ignored) {
        }
        return new float[]{1f, 1f};
    }

    private void rememberImageAspect(String imageId,
                                     Bitmap bitmap) {
        try {
            activity.getSharedPreferences("llm-tab",
                    android.content.Context
                            .MODE_PRIVATE)
                    .edit()
                    .putString("imgAspect:"
                            + Integer.toHexString(
                                imageId.hashCode()),
                            bitmap.getWidth() + "x"
                                    + bitmap.getHeight())
                    .apply();
        } catch (Exception ignored) {
        }
    }

    private int imageBoxWidth(boolean mine) {
        return mine ? dp(120) : Math.max(dp(240),
                activity.getResources()
                        .getDisplayMetrics().widthPixels
                        - dp(96));
    }

    private int imageBoxHeight(int width, float aw,
                               float ah) {
        return Math.max(dp(48),
                Math.round(width * ah / aw));
    }

    private void maybeFetchImage() {
        // llm-attach-ui-v2: fetch every received
        // image still missing from the RAM cache so
        // chat rows and the image panel both render.
        String bearer = Pairing.bearer(activity);
        if (bearer.isEmpty()) return;
        for (int i = 0; i < messages.length(); i++) {
            JSONObject m = messages.optJSONObject(i);
            if (m == null) continue;
            final String imageId =
                    m.optString("imageId", "");
            if (imageId.isEmpty()
                    || receivedImages.containsKey(imageId)
                    || fetchingImages.contains(imageId)) {
                continue;
            }
            final String imageRoute = m.optString(
                    "_route", localMode ? "local" : "cloud");
            final String imageKey =
                    imageId + "@" + imageRoute;
            Long retryAt =
                    failedImageRetryAt.get(imageKey);
            if (retryAt != null && System
                    .currentTimeMillis() < retryAt) {
                continue;
            }
            fetchingImages.add(imageId);
            fetchingImageId = imageId;
            executor.execute(() -> {
                try {
                    // sync-strict-v1: fetch from the
                    // mailbox the image lives in; fall
                    // back to the other route only on
                    // failure.
                    byte[] bytes;
                    try {
                        bytes = requestBytesForRoute(
                                imageRoute,
                                "/image?id=" + URLEncoder
                                        .encode(imageId,
                                                "UTF-8"));
                    } catch (Exception first) {
                        bytes = requestBytesForRoute(
                                "local".equals(imageRoute)
                                        ? "cloud" : "local",
                                "/image?id=" + URLEncoder
                                        .encode(imageId,
                                                "UTF-8"));
                    }
                    Bitmap bitmap = BitmapFactory
                            .decodeByteArray(bytes, 0,
                                    bytes.length);
                    if (bitmap == null) {
                        throw new IllegalStateException(
                                "decode");
                    }
                    handler.post(() -> {
                        fetchingImages.remove(imageId);
                        failedImageRetryAt.remove(imageKey);
                        receivedImages.put(imageId, bitmap);
                        // llm-imgspace-v1
                        rememberImageAspect(imageId,
                                bitmap);
                        // llm-imgfix-v1: cap bitmap RAM.
                        while (receivedImages.size() > 6) {
                            String eldest = receivedImages
                                    .keySet().iterator()
                                    .next();
                            if (eldest.equals(imageId)) {
                                break;
                            }
                            receivedImages.remove(eldest);
                        }
                        // Latest image still drives the
                        // image-mode panel.
                        JSONObject latest =
                                latestImageMessage();
                        if (latest != null && imageId.equals(
                                latest.optString(
                                        "imageId", ""))) {
                            cachedImageId = imageId;
                            cachedBitmap = bitmap;
                        }
                                        render();
                    });
                } catch (Exception e) {
                    // llm-imgfix-v1: retry in 15s (the
                    // 1.5s poll re-runs maybeFetchImage);
                    // force-refresh clears the backoff.
                    handler.post(() -> {
                        fetchingImages.remove(imageId);
                        failedImageRetryAt.put(imageKey,
                                System.currentTimeMillis()
                                        + 15_000);
                        failedImageKey = imageKey;
                        render();
                    });
                }
            });
        }
    }

    private byte[] requestBytes(String url, String bearer)
            throws Exception {
        HttpURLConnection conn = (HttpURLConnection)
                new URL(url).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent",
                    NewsStore.UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + bearer);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(30000);
            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                throw new IllegalStateException(
                        "HTTP " + status);
            }
            return NewsStore.readAll(
                    conn.getInputStream(),
                    16 * 1024 * 1024);
        } finally {
            conn.disconnect();
        }
    }

    private void mergeMessages(JSONArray fresh,
                               String route) {
        java.util.Map<String, JSONObject> byId =
                new java.util.LinkedHashMap<>();
        for (int i = 0; i < messages.length(); i++) {
            JSONObject m = messages.optJSONObject(i);
            if (m != null) {
                byId.put(m.optString("id", ""), m);
            }
        }
        for (int i = 0; i < fresh.length(); i++) {
            JSONObject m = fresh.optJSONObject(i);
            if (m != null
                    && !m.optString("id", "").isEmpty()) {
                try {
                    m.put("_route", route);
                } catch (Exception ignored) {
                }
                JSONObject old = byId.get(
                        m.optString("id", ""));
                // sync-strict-v1: status is monotonic;
                // a stale pending copy from the other
                // route never rewinds a done/error row.
                if (old != null
                        && "pending".equals(
                            m.optString("status", ""))
                        && !"pending".equals(
                            old.optString("status", ""))) {
                    continue;
                }
                byId.put(m.optString("id", ""), m);
            }
        }
        java.util.List<JSONObject> merged =
                new java.util.ArrayList<>(byId.values());
        // seq namespaces differ per mailbox; ts is the
        // shared clock, seq only breaks ties.
        merged.sort(java.util.Comparator
                .comparingLong(
                    (JSONObject m) -> m.optLong("ts", 0))
                .thenComparingLong(
                    m -> m.optLong("seq", 0)));
        if (merged.size() > 200) {
            merged = merged.subList(
                    merged.size() - 200, merged.size());
        }
        JSONArray next = new JSONArray();
        for (JSONObject m : merged) next.put(m);
        messages = next;
    }

    private void postWatch() {
        String bearer = Pairing.bearer(activity);
        if (bearer.isEmpty()) return;
        executor.execute(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("id", "watch");
                body.put("kind", "watch");
                requestRouted("POST", "", body.toString());
            } catch (Exception ignored) {
            }
        });
    }

    private void post(String kind, String text,
                      String action) {
        post(kind, text, action, "", null);
    }

    private void post(String kind, String text,
                      String action, String attach,
                      Bitmap attachBmp) {
        post(kind, text, action, attach, attachBmp,
                null);
    }

    private void post(String kind, String text,
                      String action, String attach,
                      Bitmap attachBmp,
                      Runnable rollback) {
        String bearer = Pairing.bearer(activity);
        if (bearer.isEmpty()) {
            if ("chat".equals(kind)) {
                // llm-waiting-state-v1: never sent; drop
                // the optimistic bubble.
                chatSending = false;
                chatWaiting = false;
                dropOptimisticChat();
            }
            localPending = false;
            if (rollback != null) rollback.run();
            if ("chat".equals(kind) && input != null
                    && input.getText().toString()
                        .trim().isEmpty()) {
                input.setText(text);
            }
            if (!attach.isEmpty()
                    && attachBase64.isEmpty()) {
                attachBase64 = attach;
                attachBitmap = attachBmp;
                renderAttachRow();
            }
            Toast.makeText(activity,
                    "送信エラー：ペアリングが必要です",
                    Toast.LENGTH_SHORT).show();
            render();
            return;
        }
        executor.execute(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("id", "chat".equals(kind)
                        && !chatSendingId.isEmpty()
                        ? chatSendingId
                        : "llm-" + UUID.randomUUID()
                                .toString());
                body.put("kind", kind);
                body.put("model", model);
                if (!text.isEmpty()) body.put("text", text);
                if (!action.isEmpty()) {
                    body.put("action", action);
                }
                // llm-attach-v1: chat vision input.
                if (!attach.isEmpty()) {
                    JSONObject att = new JSONObject();
                    att.put("dataBase64", attach);
                    att.put("contentType", "image/jpeg");
                    body.put("attachment", att);
                }
                // llm-log-transition-v1: chat/power go
                // through the same route as fetch (home
                // = LAN only, never the cloud mailbox).
                requestRouted("POST", "", body.toString());
                handler.post(() -> {
                    if ("chat".equals(kind)) {
                        // llm-waiting-state-v1: accepted by
                        // the POST; wait for bridge responding.
                        chatSending = false;
                        chatWaiting = true;
                        render();
                    }
                    fetch();
                });
            } catch (Exception e) {
                handler.post(() -> {
                    if ("chat".equals(kind)) {
                        chatSending = false;
                        chatWaiting = false;
                        dropOptimisticChat();
                    }
                    // sync-strict-v1: never wedge busy;
                    // restore the chat text for retry.
                    // llm-senderr-rollback-v1: state
                    // back to exactly pre-tap, then
                    // reconcile in case it landed.
                    localPending = false;
                    if (rollback != null) rollback.run();
                    if ("chat".equals(kind)
                            && input != null
                            && input.getText().toString()
                                .trim().isEmpty()) {
                        input.setText(text);
                    }
                    if (!attach.isEmpty()
                            && attachBase64.isEmpty()) {
                        attachBase64 = attach;
                        attachBitmap = attachBmp;
                        renderAttachRow();
                    }
                    Toast.makeText(activity,
                            "送信エラー：送信できなかったよ",
                            Toast.LENGTH_SHORT).show();
                    render();
                    fetch();
                });
            }
        });
    }

    private void fetch() {
        String bearer = Pairing.bearer(activity);
        if (bearer.isEmpty()) {
            if (statusLine != null) {
                statusLine.setText("● ペアリングが必要です");
            }
            endPullRefresh();
            return;
        }
        // sync-strict-v1: coalesce polls; a slow route
        // never queues stale fetches ahead of sends.
        if (!fetchInFlight.compareAndSet(false, true)) {
            // llm-pullrefresh-v1: a forced refresh is
            // queued, never dropped behind a poll.
            if (pullRefreshing) forceFetchPending = true;
            return;
        }
        executor.execute(() -> {
            try {
                // Full window each poll (<=200 small rows):
                // pending -> done flips on old rows too.
                String json = requestRouted("GET",
                        "?after=0", null);
                JSONObject result = new JSONObject(json);
                JSONArray fresh =
                        result.optJSONArray("messages");
                // llm-log-transition-v1: merge into the
                // carried display log; switching route
                // no longer drops it. Session counters
                // are per mailbox, and a clear on either
                // route clears both mailboxes, so a bump
                // on the route just read (restart / power
                // off) drops the carried copy.
                boolean viaLocal = lastRouteLocal;
                long known = viaLocal
                        ? sessionLocal : sessionCloud;
                long freshSession =
                        result.optLong("session", known);
                // sync-strict-v1: epoch/clearGen change
                // (bridge restart, clear on the other
                // route) drops the carried log even on
                // first read of this route.
                String epochKey = viaLocal
                        ? "epochLocal" : "epochCloud";
                String freshEpoch =
                        result.optString("epoch", "");
                long freshClearGen =
                        result.optLong("clearGen", -1);
                // llm-keep-log-v1: epoch/session
                // changes never drop the log.
                if (viaLocal) {
                    sessionLocal = freshSession;
                    if (!freshEpoch.isEmpty()) {
                        epochLocal = freshEpoch;
                    }
                } else {
                    sessionCloud = freshSession;
                    if (!freshEpoch.isEmpty()) {
                        epochCloud = freshEpoch;
                    }
                }
                if (freshClearGen >= 0) {
                    clearGenKnown = Math.max(
                            clearGenKnown, freshClearGen);
                }
                // sync-strict-v1: mailbox selection is
                // authoritative across routes.
                String sel = result.optString(
                        "selectedModel", "");
                if ("gemma4".equals(sel) && !busy()) {
                    model = sel;
                }
                String selImg = result.optString(
                        "selectedImageModel", "");
                // llm-anima-orig-v1: accept known mailbox image ids.
                if (!busy()) {
                    boolean knownImageModel = false;
                    for (String[] knownImg : IMAGE_MODELS) {
                        if (knownImg[0].equals(selImg)) {
                            imageModel = selImg;
                            knownImageModel = true;
                            break;
                        }
                    }
                    if (!selImg.isEmpty() && !knownImageModel) {
                        imageModel = "moss-image";
                    }
                }
                if (fresh != null) {
                    mergeMessages(fresh,
                            viaLocal ? "local" : "cloud");
                    // Only rows in this LAN response can
                    // speak; merged history is never replayed.
                    if (viaLocal) {
                        long sentAt = lastChatSentAt;
                        boolean home = TrustedWifi
                                .homeLanAllowed(activity);
                        long now = System.currentTimeMillis();
                        for (int i = 0; i < fresh.length(); i++) {
                            JSONObject row =
                                    fresh.optJSONObject(i);
                            if (row == null
                                    || !"assistant".equals(
                                        row.optString("role", ""))
                                    || !"chat".equals(
                                        row.optString("kind", ""))) {
                                continue;
                            }
                            long replyTs = row.optLong("ts", 0);
                            if (FelisInbox.llmVoiceAllowed(
                                    sentAt, replyTs, now, true,
                                    home, FelisInbox.voiceEnabled(
                                            activity))) {
                                FelisInbox.speakLocalLlm(
                                        activity, row, home, sentAt);
                            }
                        }
                    }
                }
                seq = Math.max(seq, result.optLong("seq", seq));
                JSONObject p = result.optJSONObject("power");
                // pc-power-strict-v1: ignore stale
                // snapshots (route switch / replay);
                // bridge reconcile ts is authoritative.
                // llm-stabilize-v1: clamp future ts so
                // an optimistic loan never rejects the
                // bridge's authoritative snapshot.
                if (p != null && p.optLong("ts", 0)
                        > System.currentTimeMillis()
                                + 60_000) {
                    try {
                        p.put("ts", System
                                .currentTimeMillis());
                    } catch (Exception ignored2) {
                    }
                }
                // llm-stabilize-v1: clamp future ts so
                // an optimistic loan never rejects the
                // bridge's authoritative snapshot.
                if (p != null && p.optLong("ts", 0)
                        > System.currentTimeMillis()
                                + 60_000) {
                    try {
                        p.put("ts", System
                                .currentTimeMillis());
                    } catch (Exception ignored2) {
                    }
                }
                if (p != null && p.optLong("ts", 0)
                        >= power.optLong("ts", 0) - 2000) {
                    power = p;
                }
                boolean anyPending = false;
                for (int i = 0; i < messages.length(); i++) {
                    JSONObject m = messages.optJSONObject(i);
                    if (m != null && "pending".equals(
                            m.optString("status", ""))
                            && (viaLocal ? "local" : "cloud")
                                .equals(m.optString(
                                    "_route", "cloud"))) {
                        anyPending = true;
                    }
                }
                // llm-waiting-state-v1: our pending row
                // means accepted even if POST response was lost.
                for (int i = 0; i < messages.length(); i++) {
                    JSONObject m = messages.optJSONObject(i);
                    if (m != null && chatSendingId.equals(
                            m.optString("id", ""))
                            && "pending".equals(m.optString(
                                    "status", ""))) {
                        chatSending = false;
                        chatWaiting = true;
                    }
                }
                if (!anyPending && !"responding".equals(
                        power.optString("phase", ""))
                        && !"starting".equals(
                        power.optString("phase", ""))
                        && !"generating".equals(
                        power.optString("phase", ""))) {
                    localPending = false;
                    if (!chatSending) chatWaiting = false;
                }
                handler.post(() -> {
                    if (open) {
                        render();
                        maybeFetchImage();
                    }
                });
            } catch (Exception ignored) {
                // Next poll retries; keep showing last state.
            } finally {
                fetchInFlight.set(false);
                handler.post(() -> {
                    if (forceFetchPending) {
                        forceFetchPending = false;
                        fetch();
                    } else {
                        endPullRefresh();
                    }
                });
            }
        });
    }

    // llm-pullrefresh-v1: forced status refresh.
    // Unlike the 1.5s poll this also clears the LAN
    // circuit breaker (bridge retried immediately,
    // not after its 30s backoff) and posts a watch
    // heartbeat so the bridge re-probes PC/LLM now.
    private void forceRefreshStatus() {
        if (!open) return;
        pullRefreshing = true;
        showPullIndicator(dp(48), true);
        // llm-imgfix-v1
        failedImageRetryAt.clear();
        LocalDirect.markUp();
        postWatch();
        handler.removeCallbacks(poll);
        handler.postDelayed(poll, 1500);
        fetch();
    }

    private void showPullIndicator(float offset,
                                   boolean refreshing) {
        if (pullIndicator == null) return;
        pullIndicator.animate().cancel();
        pullIndicator.setVisibility(View.VISIBLE);
        pullIndicator.setTranslationY(offset - dp(48));
        boolean armed = offset >= dp(56);
        pullLabel.setText(refreshing ? "更新中…"
                : armed ? "離して更新" : "引っ張って更新");
        if (refreshing) {
            if (!pullSpinRunning) {
                pullSpinRunning = true;
                pullSpinner.setRotation(0);
                pullSpinner.animate().rotationBy(3600f)
                        .setDuration(7000)
                        .setInterpolator(
                                new android.view.animation
                                        .LinearInterpolator())
                        .withEndAction(() -> {
                            pullSpinRunning = false;
                            if (pullRefreshing) {
                                showPullIndicator(
                                        dp(48), true);
                            }
                        }).start();
            }
        } else {
            pullSpinner.animate().cancel();
            float progress = Math.min(1f,
                    offset / (float) dp(56));
            pullSpinner.setRotation(progress * 270f);
        }
    }

    private void endPullRefresh() {
        if (!pullRefreshing && pullIndicator == null) return;
        pullRefreshing = false;
        pullSpinRunning = false;
        if (scroll != null) {
            scroll.animate().translationY(0)
                    .setDuration(180).start();
        }
        if (pullIndicator != null) {
            pullSpinner.animate().cancel();
            pullIndicator.animate()
                    .translationY(-dp(48))
                    .setDuration(180)
                    .withEndAction(() ->
                            pullIndicator.setVisibility(
                                    View.GONE))
                    .start();
        }
    }

    // Dragging down on the fixed header (top area)
    // forces a refresh. The chat list is untouched,
    // so scrolling back through the log always
    // works. Buttons keep their taps; only
    // unconsumed header touches land here.
    private void attachHeaderPull(View header) {
        final float[] start = new float[2];
        final boolean[] armed = new boolean[1];
        header.setOnTouchListener((v, e) -> {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    start[0] = e.getX();
                    start[1] = e.getY();
                    armed[0] = false;
                    return true;
                case MotionEvent.ACTION_MOVE: {
                    float dy = e.getY() - start[1];
                    float dx = e.getX() - start[0];
                    if (dy > dp(10)
                            && dy >= Math.abs(dx) * 0.6f) {
                        armed[0] = dy * 0.6f >= dp(56);
                        showPullIndicator(
                                Math.min(dp(96), dy * 0.6f),
                                false);
                    }
                    return true;
                }
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    if (armed[0]) {
                        forceRefreshStatus();
                    } else if (!pullRefreshing) {
                        endPullRefresh();
                    }
                    armed[0] = false;
                    return true;
                default:
                    return false;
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


    // ---- llm-local-direct-v1 routing ----
    // Home (trusted Wi-Fi, not cellular): try the
    // tablet bridge on the LAN first with a short
    // timeout; any failure falls back to the cloud
    // mailbox and local is retried after 30s. Outside
    // home Wi-Fi: cloud only. LAN requests are HMAC
    // signed (key = SHA-256 of the pairing secret,
    // single-use nonce) and responses are verified, so
    // the secret never crosses the LAN and a fake
    // tablet cannot feed answers. Works with the
    // internet line down: Wi-Fi association + LAN only.
    private boolean homeWifi() {
        try {
            // sync-strict-v1: unified home gate.
            return TrustedWifi.homeLanAllowed(activity);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean localEligible() {
        return homeWifi()
                && !LocalDirect.breakerOpen()
                && !Pairing.localKeyHex(activity).isEmpty();
    }

    // sync-strict-v1: route actually used by the last
    // requestRouted call (never guessed from a flag).
    private volatile boolean lastRouteLocal;
    private final java.util.concurrent.atomic.AtomicBoolean fetchInFlight =
            new java.util.concurrent.atomic.AtomicBoolean();

    private String requestRouted(String method,
            String suffix, String body) throws Exception {
        String bearer = Pairing.bearer(activity);
        boolean nonIdempotent = "POST".equals(method)
                && body != null
                && !body.contains("\"kind\":\"watch\"")
                && !body.contains("\"kind\": \"watch\"");
        if (localEligible()) {
            try {
                String json = localRequest(method, suffix,
                        body == null ? null
                                : body.getBytes(
                                        StandardCharsets.UTF_8),
                        1024 * 1024);
                localMode = true;
                lastRouteLocal = true;
                LocalDirect.markUp();
                return json;
            } catch (Exception e) {
                LocalDirect.markDown();
                // sync-strict-v1: a home POST whose LAN
                // outcome is unknown is NEVER re-sent to
                // the cloud (home text leak + double
                // execution). Caller surfaces the error;
                // the job id dedupes a manual retry.
                if (nonIdempotent) throw e;
                localMode = false;
            }
        } else if (!homeWifi()) {
            localMode = false;
        }
        lastRouteLocal = false;
        return request(method,
                Routes.localLlmUrl() + suffix, bearer, body);
    }

    private byte[] requestBytesForRoute(String route,
            String suffix) throws Exception {
        String bearer = Pairing.bearer(activity);
        if ("local".equals(route)) {
            if (!localEligible()) {
                throw new IllegalStateException("not home");
            }
            byte[] bytes = localRequestBytes("GET",
                    suffix, null, 16 * 1024 * 1024);
            LocalDirect.markUp();
            return bytes;
        }
        return requestBytes(
                Routes.localLlmUrl() + suffix, bearer);
    }

    private byte[] requestBytesRouted(String suffix)
            throws Exception {
        String bearer = Pairing.bearer(activity);
        if (localEligible()) {
            try {
                byte[] bytes = localRequestBytes("GET",
                        suffix, null, 16 * 1024 * 1024);
                localMode = true;
                lastRouteLocal = true;
                LocalDirect.markUp();
                return bytes;
            } catch (Exception e) {
                LocalDirect.markDown();
                localMode = false;
            }
        } else if (!homeWifi()) {
            localMode = false;
        }
        lastRouteLocal = false;
        return requestBytes(
                Routes.localLlmUrl() + suffix, bearer);
    }

    private String localRequest(String method,
            String suffix, byte[] body, int cap)
            throws Exception {
        return new String(localRequestBytes(method,
                suffix, body, cap), StandardCharsets.UTF_8);
    }

    private byte[] localRequestBytes(String method,
            String suffix, byte[] body, int cap)
            throws Exception {
        String base = Routes.localDirectUrl();
        String path = "/v1/local-llm" + suffix;
        // 1) single-use nonce from the bridge.
        JSONObject challenge = new JSONObject(new String(
                localRaw("GET", base + "/challenge",
                        null, null, 64 * 1024),
                StandardCharsets.UTF_8));
        String nonce = challenge.optString("nonce", "");
        if (nonce.isEmpty()) {
            throw new IllegalStateException("challenge");
        }
        // 2) signed request; verify signed response.
        String keyHex = Pairing.localKeyHex(activity);
        String sig = localSign(keyHex, nonce, method,
                path, body);
        java.util.Map<String, String> headers =
                new java.util.HashMap<>();
        headers.put("X-Felis-Device",
                Pairing.deviceId(activity));
        headers.put("X-Felis-Nonce", nonce);
        headers.put("X-Felis-Sig", sig);
        LocalResponse resp = localRawFull(method,
                base + suffix, body, headers, cap);
        String expect = localSign(keyHex, nonce,
                String.valueOf(resp.status), path,
                resp.bytes);
        if (!expect.equals(resp.sig)) {
            throw new IllegalStateException("bad sig");
        }
        if (resp.status < 200 || resp.status >= 300) {
            throw new IllegalStateException(
                    "HTTP " + resp.status);
        }
        return resp.bytes;
    }

    private static final class LocalResponse {
        int status;
        byte[] bytes;
        String sig;
    }

    private byte[] localRaw(String method, String url,
            byte[] body,
            java.util.Map<String, String> headers,
            int cap) throws Exception {
        LocalResponse resp = localRawFull(method, url,
                body, headers, cap);
        if (resp.status < 200 || resp.status >= 300) {
            throw new IllegalStateException(
                    "HTTP " + resp.status);
        }
        return resp.bytes;
    }

    private LocalResponse localRawFull(String method,
            String url, byte[] body,
            java.util.Map<String, String> headers,
            int cap) throws Exception {
        android.net.Network wifi =
                TrustedWifi.wifiNetwork(activity);
        if (wifi == null
                || !TrustedWifi.homeLanAllowed(activity)) {
            throw new IllegalStateException("not home");
        }
        URL target = new URL(url);
        HttpURLConnection conn = (HttpURLConnection)
                wifi.openConnection(target);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod(method);
            conn.setRequestProperty("User-Agent",
                    NewsStore.UA);
            conn.setConnectTimeout(1500);
            conn.setReadTimeout(8000);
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
                try (OutputStream out =
                             conn.getOutputStream()) {
                    out.write(body);
                }
            }
            LocalResponse resp = new LocalResponse();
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

    private static String localSign(String keyHex,
            String nonce, String methodOrStatus,
            String path, byte[] body) throws Exception {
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
                    java.util.Locale.ROOT, "%02x", b));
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
            hex.append(String.format(
                    java.util.Locale.ROOT, "%02x", b));
        }
        return hex.toString();
    }

    private String powerLabel(String key) {
        String value = power.optString(key, "unknown");
        return "on".equals(value) ? "オン"
                : "off".equals(value) ? "オフ" : "不明";
    }

    // ---- llm-attach-v1 helpers ----
    private TextView attachButton() {
        // llm-attach-ui-v2: ＋ button (chat + image).
        TextView button = tv("＋", 20, INK, true);
        button.setGravity(Gravity.CENTER);
        button.setBackground(rounded(BG, 18));
        button.setMinWidth(dp(44));
        button.setMinHeight(dp(44));
        button.setPadding(dp(10), dp(6),
                dp(10), dp(6));
        button.setContentDescription("画像を添付");
        LinearLayout.LayoutParams lp =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.rightMargin = dp(8);
        button.setLayoutParams(lp);
        button.setOnClickListener(v -> {
            if (busy()) return;
            android.content.Intent intent =
                    new android.content.Intent(
                            android.content.Intent
                                    .ACTION_GET_CONTENT);
            intent.setType("image/*");
            intent.addCategory(android.content.Intent
                    .CATEGORY_OPENABLE);
            try {
                activity.startActivityForResult(intent,
                        PICK_IMAGE_REQUEST);
            } catch (Exception e) {
                Toast.makeText(activity,
                        "画像を選べなかったよ",
                        Toast.LENGTH_SHORT).show();
            }
        });
        return button;
    }

    private void buildAttachRow(LinearLayout root) {
        attachRow = new LinearLayout(activity);
        attachRow.setOrientation(
                LinearLayout.HORIZONTAL);
        attachRow.setGravity(Gravity.CENTER_VERTICAL);
        attachRow.setPadding(dp(16), dp(6),
                dp(16), dp(2));
        attachThumb = new ImageView(activity);
        attachThumb.setScaleType(
                ImageView.ScaleType.FIT_CENTER);
        attachThumb.setAdjustViewBounds(true);
        attachThumb.setContentDescription(
                "送信する画像のプレビュー");
        // llm-attach-ui-v2: tap the preview to check
        // the exact image at a larger size.
        attachThumb.setOnClickListener(v -> {
            ViewGroup.LayoutParams lp =
                    attachThumb.getLayoutParams();
            boolean big = lp.width > dp(100);
            lp.width = dp(big ? 96 : 200);
            lp.height = dp(big ? 96 : 200);
            attachThumb.setLayoutParams(lp);
        });
        attachRow.addView(attachThumb,
                new LinearLayout.LayoutParams(
                        dp(96), dp(96)));
        attachLabel = tv("", 13, GRAY, false);
        attachLabel.setPadding(dp(10), 0, 0, 0);
        attachRow.addView(attachLabel, weight());
        TextView remove = tv("外す", 13, INK, true);
        remove.setGravity(Gravity.CENTER);
        remove.setBackground(rounded(BG2, 14));
        remove.setPadding(dp(14), dp(8),
                dp(14), dp(8));
        remove.setOnClickListener(v -> {
            clearAttachment();
            render();
        });
        attachRow.addView(remove);
        attachRow.setVisibility(View.GONE);
        root.addView(attachRow);
        renderAttachRow();
    }

    private void renderAttachRow() {
        if (attachRow == null) return;
        boolean has = !attachBase64.isEmpty();
        attachRow.setVisibility(
                has ? View.VISIBLE : View.GONE);
        if (has && attachBitmap != null) {
            attachThumb.setImageBitmap(attachBitmap);
        }
        if (attachLabel != null) {
            // llm-attach-ui-v2: say plainly that this
            // preview is what will be sent.
            String size = attachBitmap == null ? ""
                    : "（" + attachBitmap.getWidth()
                            + "×" + attachBitmap.getHeight()
                            + "）";
            attachLabel.setText("送信する画像" + size
                    + "\n" + (imageMode
                    ? "この画像をもとに生成するよ"
                    : "この画像を見て答えるよ"
                            + "（Gemma-4）")
                    + "\nタップで拡大");
        }
        if (denoiseRow != null) {
            // llm-charref-v1: no img2img strength
            // while character reference is on.
            denoiseRow.setVisibility(
                    has && imageMode && !charRefOn
                            ? View.VISIBLE
                            : View.GONE);
        }
    }

    private void renderDenoiseChips() {
        if (denoiseChips == null) return;
        for (int i = 0; i < denoiseChips.length; i++) {
            denoiseChips[i].setBackground(rounded(
                    DENOISE_VALUES[i] == selectedDenoise
                            ? BLUE_DARK : BG2, 14));
        }
    }

    private void clearAttachment() {
        attachBase64 = "";
        attachBitmap = null;
        renderAttachRow();
    }

    void onImagePicked(android.net.Uri uri) {
        if (uri == null) return;
        executor.execute(() -> {
            try {
                Bitmap bmp;
                try (InputStream in = activity
                        .getContentResolver()
                        .openInputStream(uri)) {
                    bmp = BitmapFactory.decodeStream(in);
                }
                if (bmp == null) {
                    throw new IllegalStateException(
                            "decode");
                }
                // Downscale to 1024 long edge: vision
                // and img2img need no more, and the
                // mailbox payload stays small.
                int max = Math.max(bmp.getWidth(),
                        bmp.getHeight());
                if (max > 1024) {
                    float s = 1024f / max;
                    bmp = Bitmap.createScaledBitmap(bmp,
                            Math.max(1, Math.round(
                                    bmp.getWidth() * s)),
                            Math.max(1, Math.round(
                                    bmp.getHeight() * s)),
                            true);
                }
                Bitmap flat = Bitmap.createBitmap(
                        bmp.getWidth(), bmp.getHeight(),
                        Bitmap.Config.ARGB_8888);
                android.graphics.Canvas canvas =
                        new android.graphics.Canvas(flat);
                canvas.drawColor(Color.WHITE);
                canvas.drawBitmap(bmp, 0, 0, null);
                java.io.ByteArrayOutputStream out =
                        new java.io.ByteArrayOutputStream();
                flat.compress(Bitmap.CompressFormat.JPEG,
                        85, out);
                String b64 = android.util.Base64
                        .encodeToString(out.toByteArray(),
                                android.util.Base64.NO_WRAP);
                Bitmap shown = flat;
                handler.post(() -> {
                    attachBitmap = shown;
                    attachBase64 = b64;
                    renderAttachRow();
                    render();
                });
            } catch (Exception e) {
                handler.post(() -> Toast.makeText(
                        activity,
                        "画像を読み込めなかったよ",
                        Toast.LENGTH_SHORT).show());
            }
        });
    }

    private void render() {
        if (list == null) return;
        String detail = power.optString("detail", "");
        renderToggles();
        if (statusLine != null) {
            // llm-stabilize-v1: stale labels render as
            // 確認中, never as a frozen lockout scene.
            String phase = effectivePhase();
            String label;
            int color;
            switch (phase) {
                case "responding":
                    // llm-thinking-label-v1: plain 思考中.
                    label = "思考中";
                    color = BLUE; break;
                case "generating": {
                    long started = power.optLong(
                            "phaseSince",
                            power.optLong("ts", 0));
                    long secs = started > 0 ? Math.max(0,
                            (System.currentTimeMillis()
                                    - started) / 1000) : 0;
                    label = "生成中…（" + secs + "秒）";
                    color = BLUE; break;
                }
                case "starting":
                    // llm-lockout-v2: name the scene.
                    label = lockoutLabel();
                    color = GREEN; break;
                case "checking":
                    // llm-status-label-v1: no （試行中）.
                    label = "確認中";
                    color = GRAY; break;
                case "stopping":
                    label = lockoutLabel();
                    color = RED; break;
                case "maintenance":
                    // llm-maintenance-v1: label is the
                    // detail (チューニング中 etc.).
                    label = detail.isEmpty()
                            ? "チューニング中" : detail;
                    color = RED; break;
                case "error":
                    label = "PC側エラー"; color = RED; break; // llm-bubble-label-v1
                case "idle":
                    label = "待機中"; color = GREEN; break;
                case "off":
                    label = "オフ"; color = GRAY; break;
                default:
                    label = "確認中…"; color = GRAY; break;
            }
            // llm-waiting-state-v1: sent-but-unconfirmed
            // outranks idle/checking/off/empty only;
            // bridge scene labels retain precedence.
            if (chatSending) {
                label = "送信中"; color = BLUE;
            } else if (chatWaiting
                    && ("idle".equals(phase)
                        || "checking".equals(phase)
                        || "off".equals(phase)
                        || phase.isEmpty())) {
                label = "送信済み・応答待ち"; color = BLUE;
            }
            // llm-status-simple-v1: no model name
            // in the status line; phase only.
            String shownDetail = "maintenance"
                    .equals(phase)
                    || "stopping".equals(phase)
                    || ("starting".equals(phase)
                        && label.equals(
                            lockoutLabel())
                        && !detail.isEmpty()) ? ""
                    : "starting".equals(phase)
                    && (detail.contains("試行中")
                        || "画像生成を起動中"
                            .equals(detail))
                    ? "" : detail;
            long ts = power.optLong("ts", 0);
            long age = ts > 0 ? Math.max(0,
                    (System.currentTimeMillis() - ts)
                            / 1000) : -1;
            statusLine.setTextColor(color);
            statusLine.setText("● " + label
                    + (shownDetail.isEmpty()
                            || "生成中".equals(shownDetail)
                            ? ""
                            : "（" + shownDetail + "）")
                    + (age >= 0 && !"responding".equals(phase)
                            && !"generating".equals(phase)
                            ? " · " + age + "秒前" : ""));
        }
        boolean busy = busy();
        // llm-maintenance-v1: every LLM control is
        // inoperable while tuning etc. (power,
        // model, mode, attach, chips);
        // input/send/generate follow busy below.
        // llm-lockout-v2: not just tuning - every
        // transitional scene disables all controls.
        boolean maint = lockout();
        for (TextView v : new TextView[]{pcToggle,
                llmToggle, modelSelector}) {
            if (v != null) {
                v.setEnabled(!maint);
                v.setAlpha(maint ? 0.45f : 1f);
            }
        }
        // llm-charref-v1 + llm-uimerge-v1: lockout
        // covers the toggle, the merged params
        // chip and the reference thumbnail (now
        // the only re-pick route).
        for (TextView v : new TextView[]{
                charRefToggle, imageParamsChip}) {
            if (v != null) {
                v.setEnabled(!maint);
                v.setAlpha(maint ? 0.45f : 1f);
            }
        }
        if (charRefThumb != null) {
            charRefThumb.setEnabled(!maint);
            charRefThumb.setAlpha(maint ? 0.45f : 1f);
        }
        // llm-waiting-state-v1: input hint follows delivery state.
        String busyState = maint
                ? "lockout:" + lockoutLabel()
                : !busy ? "idle"
                : chatSending ? "sending"
                : busy ? "thinking"
                : imageMode ? "image" : "chat";
        // Touch the input only on a busy transition: poking
        // enabled/hint on every 1.5s poll churns the IME
        // connection and flips Japanese to alphabetic.
        if (!busyState.equals(lastBusyState)) {
            if (input != null) {
                input.setEnabled(!busy);
                input.setAlpha(busy ? 0.45f : 1f);
                input.setHint(maint
                        && !lockoutLabel().isEmpty()
                        ? lockoutLabel()
                        : chatSending ? "送信中"
                        : chatWaiting && ("idle".equals(
                                effectivePhase())
                                || "checking".equals(
                                        effectivePhase())
                                || "off".equals(
                                        effectivePhase())
                                || effectivePhase().isEmpty())
                            ? "送信済み・応答待ち"
                        : busy ? "思考中"
                        : imageMode
                            ? "プロンプト（英語タグ推奨）"
                            : "メッセージ");
            }
            if (sendButton != null) {
                sendButton.setEnabled(!busy);
                sendButton.setAlpha(busy ? 0.45f : 1f);
            }
            // llm-seamless-v1: NG field follows
            // the same transition-only toggling.
            if (negativeInput != null) {
                negativeInput.setEnabled(!busy);
                negativeInput.setAlpha(busy ? 0.45f : 1f);
            }
            lastBusy = busy;
            lastBusyState = busyState;
            // llm-no-auto-keyboard-v1: after a reply the
            // keyboard stays down; tapping input opens it.
        }
        // Rebuild bubbles only when messages actually
        // change; rebuilding every poll also recreated
        // focusable selectable views under the IME.
        // llm-waiting-state-v1: label flip must rebuild.
        String signature = messages.toString()
                + "|" + chatSending + "|" + chatWaiting
                // llm-attach-ui-v2: rebuild when a
                // received image lands in the cache.
                // llm-imgfix-v1: and when its fetch
                // state flips (loading / retry line).
                + "|" + receivedImages.keySet()
                + "|" + fetchingImages
                + "|" + failedImageRetryAt.keySet();
        if (signature.equals(lastMessagesSignature)) return;
        lastMessagesSignature = signature;
        // llm-imgspace-v1: start at the bottom and
        // stay pinned there while past images land;
        // if the user scrolled up to read history,
        // preserve the position instead of yanking.
        final boolean firstRender =
                list.getChildCount() == 0;
        final int prevScrollY = scroll == null
                ? 0 : scroll.getScrollY();
        final boolean stickBottom = firstRender
                || scroll == null
                || scroll.getChildCount() == 0
                || scroll.getChildAt(0).getHeight()
                        - (prevScrollY
                                + scroll.getHeight())
                        <= dp(96);
        list.removeAllViews();
        // llm-attach-ui-v2: image jobs/results are
        // part of the chat timeline too.
        int visible = messages.length();
        if (visible == 0) {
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
            // llm-attach-ui-v2: image rows render in
            // chat as well (prompt bubble, attached
            // image, received image).
            String role = m.optString("role", "");
            boolean mine = "user".equals(role);
            boolean system = "system".equals(role);
            LinearLayout row = new LinearLayout(activity);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(system ? Gravity.CENTER
                    : mine ? Gravity.END : Gravity.START);
            String text = m.optString("text", "");
            // llm-bubble-label-v1: PC-side failures are
            // labelled by what failed, never as send errors.
            if (system && !text.isEmpty()
                    && !text.contains("エラー：")) {
                String kind = m.optString("kind", "");
                text = ("chat".equals(kind) ? "思考エラー："
                        : "image".equals(kind) ? "生成エラー："
                        : "PC側エラー：") + text;
            }
            // llm-bubble-label-v1: PC-side failures are
            // labelled by what failed, never as send errors.
            if (system && !text.isEmpty()
                    && !text.contains("エラー：")) {
                String kind = m.optString("kind", "");
                text = ("chat".equals(kind) ? "思考エラー："
                        : "image".equals(kind) ? "生成エラー："
                        : "PC側エラー：") + text;
            }
            boolean pending = mine && "pending".equals(
                    m.optString("status", ""));
            // llm-image-nobubble-v1: image result rows
            // show the image alone, no bubble and no
            // 「画像ができたよ」 text (old rows too).
            boolean imageResult = !mine && !system
                    && "image".equals(
                        m.optString("kind", ""));
            // llm-imgfix-v1: no bubble view at all
            // for image results.
            TextView bubble = imageResult ? null
                    : tv(text, system ? 12 : 15,
                            system ? GRAY : INK, false);
            if (bubble != null) {
                bubble.setBackground(rounded(
                        system ? BG
                                : mine ? BLUE_DARK : BG2,
                        16));
                bubble.setPadding(dp(12), dp(9),
                        dp(12), dp(9));
                bubble.setTextIsSelectable(true);
            }
            // Selectable text is focusable in touch
            // mode; a bubble taking focus restarts the
            // IME and flips Japanese to alphabetic
            // (same class as 1.8.225). Long-press
            // selection still works without focus.
            if (bubble != null) {
                bubble.setFocusable(false);
                bubble.setFocusableInTouchMode(false);
            }
            LinearLayout.LayoutParams lp =
                    new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.topMargin = dp(6);
            // llm-bubble-label-v1: while 送信中 the label
            // sits attached left of the bubble, so the
            // bubble drops its 48dp left margin.
            boolean sendingNow = pending && chatSending
                    && chatSendingId.equals(
                            m.optString("id", ""));
            // llm-gen-time-v1: reserve room right of
            // the assistant bubble for 思考○○秒 /
            // tok/s; otherwise the label is laid out
            // past the screen edge and never seen.
            long genMsEarly = m.optLong("genMs", 0);
            boolean speedLabel = !mine && !system
                    && genMsEarly > 0;
            if (mine && !sendingNow) lp.leftMargin = dp(48);
            else if (!system && !speedLabel) {
                lp.rightMargin = dp(48);
            }
            if (speedLabel && bubble != null) {
                int screenW = activity.getResources()
                        .getDisplayMetrics().widthPixels;
                bubble.setMaxWidth(Math.max(dp(160),
                        screenW - dp(150)));
            }
            if (sendingNow) {
                // llm-bubble-label-v1: 送信中... only,
                // attached left of the bubble. Once
                // delivered （思考中） no bubble-side
                // label; status line carries 思考中.
                TextView sending = tv("送信中...",
                        11, GRAY, false);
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
            // llm-attach-ui-v2: attached image (RAM
            // copy from send time) and received image
            // both show in the chat row, uncropped.
            Bitmap thumb = attachThumbs.get(
                    m.optString("id", ""));
            Bitmap received = receivedImages.get(
                    m.optString("imageId", ""));
            Bitmap shown = mine ? thumb : received;
            if (shown != null) {
                ImageView iv = new ImageView(activity);
                iv.setImageBitmap(shown);
                iv.setScaleType(
                        ImageView.ScaleType.FIT_CENTER);
                iv.setAdjustViewBounds(true);
                iv.setContentDescription(mine
                        ? "添付した画像"
                        : "受信した画像（タップで全画面）");
                // llm-imgfull-v1: tap = fullscreen.
                iv.setOnClickListener(v ->
                        showImageFullscreen(shown));
                // llm-imgfull-v1: generated image
                // fills most of the chat width (gen
                // time label tight beside it).
                // llm-imgspace-v1: exact height from
                // the bitmap aspect, same box the
                // placeholder reserved.
                int imgW = imageBoxWidth(mine);
                LinearLayout.LayoutParams ilp =
                        new LinearLayout.LayoutParams(
                                imgW, imageBoxHeight(imgW,
                                        shown.getWidth(),
                                        shown.getHeight()));
                ilp.topMargin = dp(6);
                // llm-imgfix-v1: gen time sits right
                // against the image.
                ilp.rightMargin = dp(mine ? 6 : 0);
                ilp.gravity = Gravity.BOTTOM;
                row.addView(iv, ilp);
            } else if (mine
                    && m.optBoolean("hasAttach")) {
                bubble.setText("画像添付\n" + text);
            }
            // llm-imgfix-v1: image results have no
            // bubble at all (no blank bubble beside
            // the image); while the bitmap is still
            // loading / retrying, a compact plain
            // line stands in, tap retries at once.
            if (imageResult && shown == null) {
                boolean failed = failedImageRetryAt
                        .keySet().stream().anyMatch(k -> k
                            .startsWith(m.optString(
                                    "imageId", "") + "@"));
                TextView loading = tv(failed
                        ? "画像を取得できなかったよ"
                                + "（タップで再試行）"
                        : "画像を読み込み中…",
                        12, GRAY, false);
                // llm-imgspace-v1: reserve the full
                // image space up front so the row
                // never grows when the bitmap lands.
                float[] aspect = imageAspect(
                        m.optString("imageId", ""));
                int boxW = imageBoxWidth(false);
                loading.setGravity(Gravity.CENTER);
                loading.setBackground(rounded(BG2, 16));
                LinearLayout.LayoutParams blp =
                        new LinearLayout.LayoutParams(
                                boxW, imageBoxHeight(boxW,
                                        aspect[0],
                                        aspect[1]));
                blp.topMargin = dp(6);
                loading.setLayoutParams(blp);
                loading.setOnClickListener(v -> {
                    failedImageRetryAt.keySet()
                            .removeIf(k -> k.startsWith(
                                    m.optString(
                                            "imageId", "")
                                            + "@"));
                    lastMessagesSignature = null;
                    render();
                    maybeFetchImage();
                });
                row.addView(loading);
            } else if (!imageResult) {
                row.addView(bubble, lp);
            }
            // llm-speed-bubble-v1: generation time /
            // speed right of the assistant bubble,
            // bottom aligned like the sending label.
            long genMs = genMsEarly;
            if (speedLabel) {
                long genTokens = m.optLong(
                        "genTokens", 0);
                long genSteps = m.optLong(
                        "genSteps", 0);
                String label = (imageResult
                        ? "生成" : "思考")
                        + String.format(
                            java.util.Locale.US, "%.1f",
                            genMs / 1000.0) + "秒";
                if (imageResult && genSteps > 0) {
                    label += "\n" + String.format(
                            java.util.Locale.US, "%.2f",
                            genSteps * 1000.0 / genMs)
                            + " step/s";
                } else if (!imageResult
                        && genTokens > 0) {
                    label += "\n" + Math.round(
                            genTokens * 1000.0 / genMs)
                            + " tok/s";
                }
                TextView speed = tv(label, 11, GRAY,
                        false);
                LinearLayout.LayoutParams vlp =
                        new LinearLayout.LayoutParams(
                                ViewGroup.LayoutParams
                                        .WRAP_CONTENT,
                                ViewGroup.LayoutParams
                                        .WRAP_CONTENT);
                vlp.topMargin = dp(6);
                // llm-imgfix-v1: tight against the
                // image (was floating beside a blank
                // bubble / wide gap).
                vlp.leftMargin = dp(4);
                vlp.gravity = Gravity.BOTTOM;
                row.addView(speed, vlp);
            }
            list.addView(row);
        }
        // Never fullScroll(FOCUS_DOWN): it hands focus
        // to the bottommost bubble, stealing it from the
        // input and restarting the IME (alphabetic flip).
        // llm-imgspace-v1: first render starts at
        // the very bottom (reserved image boxes make
        // the height final before fetches land);
        // later rebuilds stay pinned only if the
        // user was at the bottom.
        scroll.post(() -> {
            if (scroll.getChildCount() > 0) {
                scroll.scrollTo(0, stickBottom
                        ? scroll.getChildAt(0)
                                .getHeight()
                        : prevScrollY);
            }
        });
    }
}
