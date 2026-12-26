package com.tarematsu.news;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.Window;
import android.view.animation.AccelerateInterpolator;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Minimal home launcher (2026-12-26 user request, chosen
 * over a widget and over basing on AOSP Launcher3 /
 * Lawnchair): home screen is Felis large in the
 * centre (mesh-avatar rig, 2026-12-27 request;
 * Sakura hidden for now) with a speech bubble;
 * the app drawer has two categories, よく使う and
 * あまり使わない, and the rare category stays hidden
 * until its header is tapped. Long-press an app to move
 * it between categories. No icon placement / widget
 * hosting by design.
 */
public class LauncherActivity extends Activity {

    static final String PREFS = "launcher";
    static final String KEY_RARE = "rarePackages";
    private static final int BG_TOP = 0xFF2B1B33;
    private static final int BG_BOTTOM = 0xFF4A2438;
    private static final int CARD = 0x33FFFFFF;
    private static final int TEXT = 0xFFFFFFFF;
    private static final int MUTED = 0xCCFFFFFF;
    private static final int FELIS_BUBBLE = 0xFFF7DCE4;
    private static final int SAKURA_BUBBLE = 0xFF2E2440;
    // Sakura hidden on home for now (2026-12-27):
    // Felis alone, large, mesh-rigged. Flip back by
    // restoring the pair row in showHome().
    static final boolean SAKURA_ON_HOME = false;
    static final String MESH_HOME_URL =
            "file:///android_asset/mesh-home/index.html";

    private final Handler handler =
            new Handler(Looper.getMainLooper());
    private TextView clockView;
    private TextView dateView;
    private TextView felisBubble;
    private TextView sakuraBubble;
    private boolean drawerOpen;
    private float homeDownX;
    private float homeDownY;
    private boolean homeSwipeHandled;
    private boolean rareExpanded;
    private String query = "";
    private ImageView sakuraAvatar;
    private ImageView felisAvatar;
    private WebView meshView;
    private boolean meshReady;
    private final java.util.List<ObjectAnimator>
            breathing = new ArrayList<>();
    private boolean resumed;
    // One stage holds home + drawer stacked, so moving
    // between them animates (drawer slides over home and
    // back down) instead of swapping content views, which
    // also flashed the window background at the bottom
    // edge (2026-12-26 user request).
    private FrameLayout stage;
    private View homeView;
    private View drawerView;
    private LinearLayout drawerBody;
    private LinearLayout dockRow;
    private boolean transitioning;
    // 5 dock slots, icons only, no app names shown
    // (2026-12-26 user request). Labels remain for the
    // long-press picker and accessibility description.
    static final int DOCK_SLOTS = 5;
    static final String[] DOCK_ACTIONS = {
            "action:dial", "action:camera",
            "action:browser", "action:felis",
            "action:mail"};
    static final String[] DOCK_LABELS = {
            "電話", "カメラ", "ブラウザ", "フェリス",
            "メール"};

    /** Stored dock value for a slot, defaulting per slot. */
    static String dockValue(String stored, int slot) {
        return stored == null || stored.isEmpty()
                ? DOCK_ACTIONS[slot] : stored;
    }

    static boolean isDockAction(String value) {
        return value != null && value.startsWith("action:");
    }

    private final Runnable clockTick = new Runnable() {
        @Override public void run() {
            updateClock();
            handler.postDelayed(this, 10000);
        }
    };


    // ---- home voice input (2026-12-27 user request) ----
    // Recognition is active only on the chat tab or this
    // home screen; background always-on was dropped.
    // Same gates as the chat tab: on-device first,
    // biasing words, candidate re-ranking, correction,
    // >=2 chars, 1.2s silence auto-send, yield to calls /
    // video / own read-aloud. Recognized text shows in
    // Felis's bubble and sends as a chat message.
    private android.speech.SpeechRecognizer homeRecognizer;
    // On-device first, flipped on network/language
    // errors (same rule as the chat tab, so home voice
    // also works on mobile data).
    private boolean homePreferOnDevice = true;
    private boolean homeRecognizerOnDevice;
    private boolean homeListening;
    // Same flapping guards as the chat tab (2026-12-27):
    // gate respects backoff, yield hysteresis, intentional
    // cancel suppresses its onError, watchdog reset.
    private long homeNextRestartAt;
    private long homeYieldClearSince;
    private long homeLastCallbackAt;
    private boolean homeCancelExpected;
    private boolean homeVoiceShowing;
    private int homeErrorStreak;
    private static boolean homeMicAsked;
    private final StringBuilder homeBuffer =
            new StringBuilder();
    private String homePartial = "";
    private final Runnable homeSilenceSend =
            this::flushHomeVoice;
    private final Runnable homeRestart = () -> {
        if (resumed && !drawerOpen) startHomeListening();
    };
    private final Runnable homeGateTick = new Runnable() {
        @Override public void run() {
            if (!resumed || drawerOpen) return;
            long now = System.currentTimeMillis();
            if (homeYieldActive()
                    || FelisInbox.isXxxOpen()) {
                homeYieldClearSince = 0;
                if (homeListening) {
                    homePartial = "";
                    cancelHomeExpected();
                }
            } else {
                if (homeYieldClearSince == 0) {
                    homeYieldClearSince = now;
                }
                if (homeListening
                        && homeLastCallbackAt > 0
                        && now - homeLastCallbackAt
                                > MuseChatViewer
                                        .VOICE_WATCHDOG_MS) {
                    cancelHomeExpected();
                    scheduleHomeRestart(1_500);
                } else if (!homeListening
                        && MuseChatViewer.voiceGateMayStart(
                                now, homeNextRestartAt,
                                homeYieldClearSince)) {
                    startHomeListening();
                }
            }
            handler.postDelayed(this, 250);
        }
    };

    private void scheduleHomeRestart(long delayMs) {
        handler.removeCallbacks(homeRestart);
        homeNextRestartAt = System.currentTimeMillis()
                + delayMs;
        handler.postDelayed(homeRestart, delayMs);
    }

    private void cancelHomeExpected() {
        homeListening = false;
        if (homeRecognizer != null) {
            homeCancelExpected = true;
            try { homeRecognizer.cancel(); }
            catch (Throwable ignored) {}
        }
    }

    private boolean homeYieldActive() {
        android.media.AudioManager am = getSystemService(
                android.media.AudioManager.class);
        if (am == null) return FelisInbox.voiceBusy();
        return MuseChatViewer.voiceShouldYield(
                am.getMode(), am.isMusicActive(),
                FelisInbox.voiceBusy());
    }

    private void startHomeVoice() {
        if (checkSelfPermission(
                android.Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            if (!homeMicAsked) {
                homeMicAsked = true;
                requestPermissions(new String[]{
                        android.Manifest.permission
                                .RECORD_AUDIO},
                        MuseChatViewer.REQUEST_MIC);
            }
            return;
        }
        homeNextRestartAt = 0;
        homeCancelExpected = false;
        homeYieldClearSince = System.currentTimeMillis()
                - MuseChatViewer.VOICE_YIELD_STABLE_MS;
        handler.removeCallbacks(homeGateTick);
        handler.post(homeGateTick);
    }

    private void stopHomeVoice() {
        handler.removeCallbacks(homeGateTick);
        handler.removeCallbacks(homeRestart);
        handler.removeCallbacks(homeSilenceSend);
        homeListening = false;
        homeBuffer.setLength(0);
        homePartial = "";
        homeNextRestartAt = 0;
        homeYieldClearSince = 0;
        homeCancelExpected = false;
        if (homeRecognizer != null) {
            try { homeRecognizer.destroy(); }
            catch (Throwable ignored) {}
            homeRecognizer = null;
        }
    }

    private void showHomeVoice(String text) {
        if (felisBubble == null) return;
        homeVoiceShowing = true;
        felisBubble.setText(text);
    }

    private void scheduleHomeSilenceSend() {
        handler.removeCallbacks(homeSilenceSend);
        handler.postDelayed(homeSilenceSend,
                MuseChatViewer.VOICE_SILENCE_SEND_MS);
    }

    private void flushHomeVoice() {
        String text = (homeBuffer.toString()
                + homePartial).trim();
        homeBuffer.setLength(0);
        homePartial = "";
        if (!resumed || drawerOpen) return;
        if (MuseChatViewer.voiceShouldSend(text)) {
            if (homeRecognizer != null) {
                cancelHomeExpected();
                scheduleHomeRestart(350);
            }
            MuseChatViewer.voiceMarkSent(text);
            showHomeVoice(text);
            new Thread(() -> {
                String detail = FelisInbox
                        .postReplyStatus(this, text);
                handler.post(() -> {
                    showHomeVoice(detail.isEmpty()
                            ? "送ったよ、ゆうき"
                            : "送信できなかったよ");
                    handler.postDelayed(() -> {
                        homeVoiceShowing = false;
                        refreshBubbles();
                    }, 3000);
                });
            }, "home-voice-send").start();
        } else if (!text.isEmpty()) {
            homeVoiceShowing = false;
            refreshBubbles();
        }
    }

    private void startHomeListening() {
        if (!resumed || drawerOpen || homeListening) return;
        if (homeYieldActive()
                || FelisInbox.isXxxOpen()) {
            homeYieldClearSince = 0;
            return;
        }
        long now = System.currentTimeMillis();
        if (homeYieldClearSince == 0) {
            homeYieldClearSince = now;
        }
        if (!MuseChatViewer.voiceGateMayStart(now,
                homeNextRestartAt, homeYieldClearSince)) {
            return;
        }
        if (homeRecognizer == null) {
          try {
            boolean onDeviceAvailable =
                    android.os.Build.VERSION.SDK_INT >= 31
                    && android.speech.SpeechRecognizer
                            .isOnDeviceRecognitionAvailable(
                                    this);
            boolean defaultAvailable = android.speech
                    .SpeechRecognizer
                    .isRecognitionAvailable(this);
            if (homePreferOnDevice && onDeviceAvailable) {
                homeRecognizer = android.speech
                        .SpeechRecognizer
                        .createOnDeviceSpeechRecognizer(
                                getApplicationContext());
                homeRecognizerOnDevice = true;
            } else if (defaultAvailable) {
                homeRecognizer = android.speech
                        .SpeechRecognizer
                        .createSpeechRecognizer(
                                getApplicationContext());
                homeRecognizerOnDevice = false;
            } else if (onDeviceAvailable) {
                homeRecognizer = android.speech
                        .SpeechRecognizer
                        .createOnDeviceSpeechRecognizer(
                                getApplicationContext());
                homeRecognizerOnDevice = true;
            }
            if (homeRecognizer == null) return;
            homeRecognizer.setRecognitionListener(
                    new android.speech
                            .RecognitionListener() {
                @Override public void onReadyForSpeech(
                        Bundle params) {
                    homeLastCallbackAt =
                            System.currentTimeMillis();
                }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(
                        float db) {}
                @Override public void onBufferReceived(
                        byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onPartialResults(
                        Bundle partial) {
                    homeLastCallbackAt =
                            System.currentTimeMillis();
                    java.util.ArrayList<String> list =
                            partial == null ? null
                            : partial.getStringArrayList(
                                    android.speech
                                            .SpeechRecognizer
                                            .RESULTS_RECOGNITION);
                    String text = list == null
                            || list.isEmpty()
                            || list.get(0) == null
                            ? "" : list.get(0).trim();
                    if (homeBuffer.length() == 0) {
                        text = MuseChatViewer
                                .voiceDedupIncoming(text);
                    }
                    if (text.isEmpty()
                            || text.equals(homePartial)) {
                        return;
                    }
                    homePartial = text;
                    homeErrorStreak = 0;
                    showHomeVoice(homeBuffer.toString()
                            + homePartial);
                    scheduleHomeSilenceSend();
                }
                @Override public void onResults(
                        Bundle results) {
                    homeLastCallbackAt =
                            System.currentTimeMillis();
                    homeListening = false;
                    String text = MuseChatViewer
                            .voiceCorrect(MuseChatViewer
                                    .voicePickBest(
                                            results == null
                                                    ? null
                                                    : results
                                                            .getStringArrayList(
                                                                    android.speech
                                                                            .SpeechRecognizer
                                                                            .RESULTS_RECOGNITION),
                                            results == null
                                                    ? null
                                                    : results
                                                            .getFloatArray(
                                                                    android.speech
                                                                            .SpeechRecognizer
                                                                            .CONFIDENCE_SCORES)));
                    homePartial = "";
                    if (homeBuffer.length() == 0) {
                        text = MuseChatViewer
                                .voiceDedupIncoming(text);
                    }
                    if (!text.isEmpty()) {
                        String merged = MuseChatViewer
                                .voiceMergeBuffer(
                                        homeBuffer.toString(),
                                        text);
                        homeBuffer.setLength(0);
                        homeBuffer.append(merged);
                        homeErrorStreak = 0;
                        showHomeVoice(
                                homeBuffer.toString());
                        scheduleHomeSilenceSend();
                    }
                    scheduleHomeRestart(100);
                }
                @Override public void onError(int error) {
                    homeLastCallbackAt =
                            System.currentTimeMillis();
                    if (homeCancelExpected) {
                        homeCancelExpected = false;
                        return;
                    }
                    homeListening = false;
                    if (!resumed || drawerOpen) return;
                    long delay;
                    switch (error) {
                        case android.speech.SpeechRecognizer
                                .ERROR_NO_MATCH:
                        case android.speech.SpeechRecognizer
                                .ERROR_SPEECH_TIMEOUT:
                            if (homeBuffer.length() > 0) {
                                scheduleHomeSilenceSend();
                            }
                            delay = MuseChatViewer
                                    .voiceRestartDelay(
                                            homeErrorStreak++);
                            break;
                        case android.speech.SpeechRecognizer
                                .ERROR_RECOGNIZER_BUSY:
                            delay = 900;
                            break;
                        case android.speech.SpeechRecognizer
                                .ERROR_INSUFFICIENT_PERMISSIONS:
                            return;
                        default:
                            if (MuseChatViewer
                                    .voiceShouldSwitchRecognizer(
                                            error)) {
                                homePreferOnDevice =
                                        !homeRecognizerOnDevice;
                                if (homeRecognizer != null) {
                                    try {
                                        homeRecognizer
                                                .destroy();
                                    } catch (Throwable ignored) {
                                    }
                                    homeRecognizer = null;
                                }
                                delay = Math.min(3_000L,
                                        500L * (homeErrorStreak++
                                                + 1));
                            } else {
                                delay = 3_000;
                            }
                            break;
                    }
                    scheduleHomeRestart(delay);
                }
                @Override public void onEvent(int type,
                        Bundle params) {}
            });
          } catch (Throwable e) {
            // Dead recognizer service: back off, no crash.
            if (homeRecognizer != null) {
                try { homeRecognizer.destroy(); }
                catch (Throwable ignored) {}
                homeRecognizer = null;
            }
            scheduleHomeRestart(3_000);
            return;
          }
        }
        if (homeRecognizer == null) return;
        Intent intent = new Intent(android.speech
                .RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_LANGUAGE_MODEL, android.speech
                .RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_LANGUAGE, "ja-JP");
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_MAX_RESULTS, 5);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_PREFER_OFFLINE,
                homeRecognizerOnDevice);
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            intent.putExtra(android.speech
                    .RecognizerIntent
                    .EXTRA_BIASING_STRINGS,
                    MuseChatViewer.VOICE_BIAS_WORDS);
            intent.putExtra(android.speech
                    .RecognizerIntent
                    .EXTRA_ENABLE_FORMATTING,
                    android.speech.RecognizerIntent
                            .FORMATTING_OPTIMIZE_QUALITY);
        }
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS,
                MuseChatViewer.VOICE_COMPLETE_SILENCE_MS);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS,
                MuseChatViewer
                        .VOICE_POSSIBLY_COMPLETE_SILENCE_MS);
        intent.putExtra(android.speech.RecognizerIntent
                .EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS,
                0L);
        try {
            homeRecognizer.startListening(intent);
            homeListening = true;
            homeLastCallbackAt =
                    System.currentTimeMillis();
        } catch (Throwable e) {
            homeListening = false;
            scheduleHomeRestart(1_500);
        }
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        CrashLog.install(this);
        Window window = getWindow();
        window.setStatusBarColor(Color.TRANSPARENT);
        // Transparent nav bar + layout behind it: the home
        // background and the drawer gradient both run to
        // the very bottom edge, so no strip of the other
        // screen's background shows there.
        window.setNavigationBarColor(Color.TRANSPARENT);
        window.setBackgroundDrawable(gradient());
        window.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        stage = new FrameLayout(this);
        stage.setBackground(gradient());
        setContentView(stage);
        showHome();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // HOME press while already running: back to home.
        if (drawerOpen) closeDrawer();
        else {
            updateClock();
            fillDock();
        }
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        handler.removeCallbacks(clockTick);
        handler.post(clockTick);
        startBreathing();
        scheduleBlink();
        setMeshPaused(drawerOpen);
        if (!drawerOpen) startHomeVoice();
    }

    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        // The home activity stays alive; under real
        // pressure drop the mesh renderer (static
        // fallback stays) instead of being the process
        // the system kills (2026-12-27 crash audit).
        if (level >= TRIM_MEMORY_RUNNING_CRITICAL
                && meshView != null) {
            WebView web = meshView;
            meshView = null;
            meshReady = false;
            android.view.ViewParent parent =
                    web.getParent();
            if (parent instanceof android.view.ViewGroup) {
                ((android.view.ViewGroup) parent)
                        .removeView(web);
            }
            try { web.destroy(); }
            catch (Throwable ignored) {}
        } else if (level >= TRIM_MEMORY_RUNNING_LOW) {
            setMeshPaused(true);
        }
    }

    @Override protected void onPause() {
        resumed = false;
        stopHomeVoice();
        handler.removeCallbacks(clockTick);
        handler.removeCallbacks(blinkTick);
        stopBreathing();
        setMeshPaused(true);
        super.onPause();
    }

    // ---- home animations (2026-12-26): transform-only,
    // foreground-only, cancelled on pause / drawer ----

    private void startBreathing() {
        stopBreathing();
        if (!resumed || drawerOpen) return;
        breathe(sakuraAvatar, 0);
        breathe(felisAvatar, 700);
    }

    private void breathe(View view, long delayMs) {
        if (view == null) return;
        view.setPivotY(view.getHeight() > 0
                ? view.getHeight() : 1);
        ObjectAnimator scale = ObjectAnimator.ofFloat(
                view, View.SCALE_Y, 1f, 1.012f);
        scale.setDuration(2600);
        scale.setStartDelay(delayMs);
        scale.setRepeatMode(ValueAnimator.REVERSE);
        scale.setRepeatCount(ValueAnimator.INFINITE);
        scale.start();
        breathing.add(scale);
        ObjectAnimator lift = ObjectAnimator.ofFloat(
                view, View.TRANSLATION_Y, 0f, -dp(3));
        lift.setDuration(2600);
        lift.setStartDelay(delayMs);
        lift.setRepeatMode(ValueAnimator.REVERSE);
        lift.setRepeatCount(ValueAnimator.INFINITE);
        lift.start();
        breathing.add(lift);
    }

    private void stopBreathing() {
        for (ObjectAnimator animator : breathing) {
            animator.cancel();
        }
        breathing.clear();
        for (View view : new View[]{
                sakuraAvatar, felisAvatar}) {
            if (view != null) {
                view.setScaleY(1f);
                view.setTranslationY(0f);
            }
        }
    }

    // Blink-like dip: a brief gentle squish, random
    // 2.8-5.6s apart per girl, only while home is shown.
    private final Runnable blinkTick = new Runnable() {
        @Override public void run() {
            if (!resumed || drawerOpen) return;
            blink(sakuraAvatar);
            scheduleBlink();
        }
    };

    private void scheduleBlink() {
        handler.removeCallbacks(blinkTick);
        if (resumed && !drawerOpen) {
            handler.postDelayed(blinkTick,
                    2800 + (long) (Math.random() * 2800));
        }
    }

    private void blink(View view) {
        if (view == null) return;
        view.animate().scaleY(0.994f).setDuration(70)
                .withEndAction(() -> view.animate()
                        .scaleY(1f).setDuration(110)
                        .start())
                .start();
    }

    private void popIn(View view, long delayMs) {
        if (view == null) return;
        view.setAlpha(0f);
        view.setTranslationY(dp(14));
        view.setScaleX(0.92f);
        view.setScaleY(0.92f);
        view.animate().alpha(1f).translationY(0f)
                .scaleX(1f).scaleY(1f)
                .setStartDelay(delayMs)
                .setDuration(320)
                .setInterpolator(
                        new OvershootInterpolator(1.4f))
                .start();
    }

    private void tapBounce(View view, Runnable action) {
        view.animate().scaleX(0.95f).scaleY(0.95f)
                .setDuration(80)
                .withEndAction(() -> view.animate()
                        .scaleX(1f).scaleY(1f)
                        .setDuration(180)
                        .setInterpolator(
                                new OvershootInterpolator(
                                        2.2f))
                        .start())
                .start();
        handler.postDelayed(action, 150);
    }

    /** Stagger delay for drawer cells, capped so a long
     *  grid never feels slow (unit-tested). */
    static long cellStaggerMs(int index) {
        return Math.min(index, 20) * 14L;
    }

    @Override public void onBackPressed() {
        if (drawerOpen) closeDrawer();
        // On the home screen back does nothing (launcher).
    }

    private void closeDrawer() {
        if (!drawerOpen || transitioning) return;
        transitioning = true;
        drawerOpen = false;
        setMeshPaused(false);
        startHomeVoice();
        rareExpanded = false;
        query = "";
        updateClock();
        fillDock();
        View drawer = drawerView;
        if (drawer == null) {
            transitioning = false;
            startBreathing();
            scheduleBlink();
            return;
        }
        // Drawer slides back down, home revealed beneath.
        drawer.animate()
                .translationY(stage.getHeight())
                .setDuration(280)
                .setInterpolator(
                        new AccelerateInterpolator(1.2f))
                .withEndAction(() -> {
                    stage.removeView(drawer);
                    if (drawerView == drawer) {
                        drawerView = null;
                        drawerBody = null;
                    }
                    transitioning = false;
                    startBreathing();
                    scheduleBlink();
                })
                .start();
    }

    // ---- home screen ----

    private void showHome() {
        drawerOpen = false;
        FrameLayout frame = new FrameLayout(this);
        frame.setBackground(gradient());
        ImageView bgView = new ImageView(this);
        bgView.setScaleType(
                ImageView.ScaleType.CENTER_CROP);
        frame.addView(bgView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        View scrim = new View(this);
        scrim.setBackgroundColor(0x33000000);
        frame.addView(scrim, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(56), dp(20), dp(28));

        clockView = text("", 56, TEXT, true);
        clockView.setGravity(Gravity.CENTER);
        root.addView(clockView);
        dateView = text("", 16, MUTED, false);
        dateView.setGravity(Gravity.CENTER);
        root.addView(dateView);
        updateClock();

        // One bubble, Felis alone and large below it
        // (Sakura hidden for now, 2026-12-27 request).
        LinearLayout bubbles = row();
        bubbles.setPadding(0, dp(28), 0, dp(8));
        sakuraBubble = null;
        felisBubble = bubble(FELIS_BUBBLE, 0xFF4A2438);
        bubbles.addView(felisBubble, weight());
        root.addView(bubbles);
        refreshBubbles();

        sakuraAvatar = null;
        root.addView(meshStage(), new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        TextView hint = text("上にスワイプでアプリ一覧",
                13, MUTED, false);
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(0, dp(6), 0, dp(10));
        hint.setOnClickListener(v -> showDrawer());
        root.addView(hint);

        root.addView(dock());
        frame.addView(root, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        if (homeView != null) stage.removeView(homeView);
        homeView = frame;
        stage.addView(frame, 0, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        loadHomeBackground(bgView);
        // Entrance: bubbles pop, pair rises gently.
        popIn(felisBubble, 180);
        popIn(felisAvatar, 0);
        handler.postDelayed(this::startBreathing, 450);
        scheduleBlink();
    }

    // Tablet daily background (2026-12-26): cached per JST
    // day, fetched as a paired device; gradient fallback
    // when unpaired / offline / not yet synced.
    private void loadHomeBackground(ImageView bgView) {
        String today = new SimpleDateFormat("yyyy-MM-dd",
                Locale.JAPAN).format(new java.util.Date());
        File cache = new File(getFilesDir(), "home-bg.img");
        SharedPreferences prefs = getSharedPreferences(
                PREFS, MODE_PRIVATE);
        if (cache.exists()) {
            // Decode off the main thread: this ran inline
            // on every home build and an OOM here (an
            // Error, uncaught) killed the launcher with
            // no record (2026-12-27 crash audit).
            new Thread(() -> {
                Bitmap cached = decodeSampled(
                        cache.getAbsolutePath(), null);
                if (cached != null) {
                    handler.post(() -> bgView
                            .setImageBitmap(cached));
                }
            }).start();
            if (today.equals(
                    prefs.getString("homeBgDate", ""))) {
                return;
            }
        }
        new Thread(() -> {
            try {
                String token = Pairing.bearer(this);
                if (token.isEmpty()) return;
                HttpURLConnection conn = (HttpURLConnection)
                        new URL(Routes.homeBgUrl())
                                .openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("Authorization",
                        "Bearer " + token);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(15000);
                if (conn.getResponseCode() != 200) return;
                ByteArrayOutputStream out =
                        new ByteArrayOutputStream();
                try (InputStream in = conn.getInputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        if (out.size() > 4 * 1024 * 1024) {
                            return;
                        }
                    }
                }
                byte[] bytes = out.toByteArray();
                Bitmap bitmap = decodeSampled(null, bytes);
                if (bitmap == null) return;
                try (FileOutputStream fos =
                        new FileOutputStream(cache)) {
                    fos.write(bytes);
                }
                String date = conn.getHeaderField(
                        "X-Home-Bg-Date");
                prefs.edit().putString("homeBgDate",
                        date != null && !date.isEmpty()
                                ? date : today).apply();
                handler.post(() -> {
                    if (!drawerOpen) {
                        bgView.setImageBitmap(bitmap);
                    }
                });
            } catch (Exception e) {
                // Offline / unpaired: keep gradient or cache.
            }
        }).start();
    }

    /** Sampled decode capped at 1080px wide: the daily
     *  background is 1920x1080 (~8MB decoded) and the
     *  cached copy decoded on the main thread, adding OOM
     *  pressure on every home press. */
    private static Bitmap decodeSampled(String path,
            byte[] bytes) {
        BitmapFactory.Options bounds =
                new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        if (path != null) {
            BitmapFactory.decodeFile(path, bounds);
        } else {
            BitmapFactory.decodeByteArray(
                    bytes, 0, bytes.length, bounds);
        }
        BitmapFactory.Options options =
                new BitmapFactory.Options();
        options.inSampleSize = bgSampleSize(
                bounds.outWidth, bounds.outHeight);
        try {
            return path != null
                    ? BitmapFactory.decodeFile(path, options)
                    : BitmapFactory.decodeByteArray(
                            bytes, 0, bytes.length, options);
        } catch (Throwable e) {
            // OOM is an Error: catch(Exception) upstream
            // never saw it and the process died.
            return null;
        }
    }

    /** Pure (unit-tested): sample so neither edge nor
     *  total pixels blow up; width-only capping let a
     *  tall image decode unbounded. */
    static int bgSampleSize(int width, int height) {
        int sample = 1;
        while (width / sample > 1080
                || (long) (width / sample)
                        * (height / sample)
                        > 2_000_000L) {
            sample *= 2;
        }
        return sample;
    }


    /** Large mesh-rigged Felis (2026-12-27 request):
     *  static bust shows instantly (cache-first, no
     *  flicker), the WebView mesh fades in over it only
     *  after the element reports load; on error the
     *  static picture simply stays. Idle motion gives
     *  blink / breathing / hair sway / head turns, and
     *  the element pauses itself off-screen; we also
     *  pause it on drawer cover and activity pause for
     *  battery. Touch follows head/gaze and pets her;
     *  it does not open the app (2026-12-27). */
    private FrameLayout meshStage() {
        FrameLayout stageView = new FrameLayout(this);
        felisAvatar = avatar(R.drawable.felis_mesh_fallback,
                "フェリス");
        stageView.addView(felisAvatar,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT));
        meshReady = false;
        WebView web = new WebView(this);
        meshView = web;
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setAlpha(0f);
        web.setContentDescription("フェリス");
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportZoom(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean onRenderProcessGone(
                    WebView view,
                    android.webkit.RenderProcessGoneDetail d) {
                // Renderer died: keep the static picture.
                meshReady = false;
                if (meshView == view) meshView = null;
                android.view.ViewParent parent =
                        view.getParent();
                if (parent instanceof android.view.ViewGroup) {
                    ((android.view.ViewGroup) parent)
                            .removeView(view);
                }
                view.destroy();
                return true;
            }
        });
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void ready() {
                handler.post(() -> {
                    if (meshView != web) return;
                    meshReady = true;
                    web.animate().alpha(1f)
                            .setDuration(350).start();
                });
            }
            @JavascriptInterface public void failed() {
                handler.post(() -> {
                    if (meshView == web) meshReady = false;
                });
            }
        }, "AndroidMesh");
        web.loadUrl(MESH_HOME_URL);
        stageView.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        return stageView;
    }

    private void setMeshPaused(boolean paused) {
        WebView web = meshView;
        if (web == null) return;
        if (paused) {
            web.evaluateJavascript(
                    "window.meshPause&&window.meshPause()",
                    null);
            web.onPause();
        } else {
            web.onResume();
            web.evaluateJavascript(
                    "window.meshResume&&window.meshResume()",
                    null);
        }
    }

    private ImageView avatar(int res, String name) {
        ImageView view = new ImageView(this);
        view.setImageResource(res);
        view.setScaleType(ImageView.ScaleType.FIT_CENTER);
        view.setContentDescription(name);
        // No click-to-open (2026-12-27): touching Felis
        // is follow + petting, handled in the mesh page.
        return view;
    }

    private TextView bubble(int bg, int fg) {
        TextView view = text("", 15, fg, false);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(14), dp(10), dp(14), dp(10));
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(bg);
        shape.setCornerRadius(dp(18));
        view.setBackground(shape);
        return view;
    }

    private void refreshBubbles() {
        int hour = Calendar.getInstance()
                .get(Calendar.HOUR_OF_DAY);
        if (felisBubble != null && !homeVoiceShowing) {
            felisBubble.setText(felisGreeting(hour));
        }
        if (sakuraBubble != null) {
            sakuraBubble.setText(sakuraGreeting(hour));
        }
    }

    static String felisGreeting(int hour) {
        if (hour >= 5 && hour < 11) {
            return "おはよう、ゆうき。今日もそばにいるよ";
        }
        if (hour >= 11 && hour < 17) {
            return "ゆっくり休んでね、ゆうき";
        }
        if (hour >= 17 && hour < 21) {
            return "そろそろ起きる頃かな、ゆうき";
        }
        return "お仕事おつかれさま、ゆうき。今夜も一緒だよ";
    }

    static String sakuraGreeting(int hour) {
        if (hour >= 5 && hour < 11) return "朝だね。無理しないで";
        if (hour >= 11 && hour < 17) return "寝てる間に見てるから";
        if (hour >= 17 && hour < 21) return "起きたら水飲みな";
        return "夜更かしはほどほどに";
    }

    private void updateClock() {
        if (clockView == null) return;
        Calendar now = Calendar.getInstance();
        clockView.setText(new SimpleDateFormat("H:mm",
                Locale.JAPAN).format(now.getTime()));
        dateView.setText(new SimpleDateFormat(
                "M月d日 EEEE", Locale.JAPAN)
                .format(now.getTime()));
        refreshBubbles();
    }

    private LinearLayout dock() {
        dockRow = row();
        dockRow.setPadding(dp(8), dp(8), dp(8), dp(8));
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(CARD);
        shape.setCornerRadius(dp(28));
        dockRow.setBackground(shape);
        fillDock();
        return dockRow;
    }

    /** Dock slots are customizable (2026-12-26 request):
     *  long-press a slot to pick any app, or one of the
     *  built-in actions. Stored per slot in prefs. */
    private void fillDock() {
        if (dockRow == null) return;
        dockRow.removeAllViews();
        for (int slot = 0; slot < DOCK_SLOTS; slot++) {
            String value = dockValue(prefs().getString(
                    "dock_" + slot, ""), slot);
            dockRow.addView(dockCell(slot, value), weight());
        }
    }

    private View dockCell(int slot, String value) {
        String label = value;
        Drawable icon = null;
        if (isDockAction(value)) {
            for (int i = 0; i < DOCK_ACTIONS.length; i++) {
                if (DOCK_ACTIONS[i].equals(value)) {
                    label = DOCK_LABELS[i];
                }
            }
        } else {
            try {
                PackageManager pm = getPackageManager();
                label = String.valueOf(pm.getApplicationLabel(
                        pm.getApplicationInfo(value, 0)));
                icon = pm.getApplicationIcon(value);
            } catch (Exception e) {
                label = value;
            }
        }
        if (icon == null) icon = dockActionIcon(value);
        TextView view = text("", 14, TEXT, true);
        view.setContentDescription(label);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(2), dp(6), dp(2), dp(6));
        if (icon != null) {
            icon.setBounds(0, 0, dp(40), dp(40));
            view.setCompoundDrawables(
                    null, icon, null, null);
        }
        view.setOnClickListener(
                v -> tapBounce(v, () -> launchDock(value)));
        view.setOnLongClickListener(v -> {
            pickDock(slot);
            return true;
        });
        return view;
    }

    private Drawable dockActionIcon(String value) {
        int res;
        if ("action:dial".equals(value)) {
            res = android.R.drawable.sym_action_call;
        } else if ("action:camera".equals(value)) {
            res = android.R.drawable.ic_menu_camera;
        } else if ("action:browser".equals(value)) {
            res = android.R.drawable.ic_menu_compass;
        } else if ("action:mail".equals(value)) {
            res = android.R.drawable.ic_menu_send;
        } else if ("action:felis".equals(value)) {
            res = R.drawable.felis_face;
        } else {
            return null;
        }
        try {
            return getDrawable(res);
        } catch (Exception e) {
            return null;
        }
    }

    private void launchDock(String value) {
        if ("action:dial".equals(value)) {
            launch(new Intent(Intent.ACTION_DIAL));
        } else if ("action:camera".equals(value)) {
            launch(new Intent(
                    MediaStore.ACTION_IMAGE_CAPTURE));
        } else if ("action:browser".equals(value)) {
            launch(new Intent(Intent.ACTION_VIEW,
                    Uri.parse("https://")));
        } else if ("action:felis".equals(value)) {
            openFelis();
        } else if ("action:mail".equals(value)) {
            launch(new Intent(Intent.ACTION_SENDTO,
                    Uri.parse("mailto:")));
        } else {
            Intent intent = getPackageManager()
                    .getLaunchIntentForPackage(value);
            if (intent == null) {
                Toast.makeText(this,
                        "起動できなかったよ。長押しで変更できるよ",
                        Toast.LENGTH_SHORT).show();
                return;
            }
            prefs().edit().putInt("count_" + value,
                    prefs().getInt("count_" + value, 0) + 1)
                    .apply();
            launch(intent);
        }
    }

    private void pickDock(int slot) {
        List<AppEntry> apps = loadApps();
        List<String> labels = new ArrayList<>();
        List<String> values = new ArrayList<>();
        for (int i = 0; i < DOCK_ACTIONS.length; i++) {
            labels.add(DOCK_LABELS[i]);
            values.add(DOCK_ACTIONS[i]);
        }
        for (AppEntry app : apps) {
            labels.add(app.label);
            values.add(app.pkg);
        }
        new AlertDialog.Builder(this)
                .setTitle("ドックに入れるアプリ")
                .setItems(labels.toArray(new String[0]),
                        (dialog, which) -> {
                            prefs().edit().putString(
                                    "dock_" + slot,
                                    values.get(which)).apply();
                            fillDock();
                            Toast.makeText(this,
                                    labels.get(which)
                                            + "をドックに入れたよ",
                                    Toast.LENGTH_SHORT).show();
                        })
                .show();
    }

    private void openFelis() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(intent);
    }

    private void launch(Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "開けるアプリがないよ",
                    Toast.LENGTH_SHORT).show();
        }
    }

    // Swipe-up is detected at the window level, before
    // children: the avatars and dock cover most of the home
    // screen and consume touches, so a listener on the root
    // layout alone never saw the gesture (2026-12-26 fix).
    // Plain taps still reach the avatars/dock unchanged.
    // In the drawer swipe-down returns home
    // (2026-12-26 request); its threshold is larger so
    // short drags can still scroll the app list. One
    // gesture toggles at most once via homeSwipeHandled.
    @Override public boolean dispatchTouchEvent(
            MotionEvent event) {
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                homeDownX = event.getX();
                homeDownY = event.getY();
                homeSwipeHandled = false;
                break;
            case MotionEvent.ACTION_MOVE:
                if (!homeSwipeHandled && (drawerOpen
                        ? isSwipeDown(
                                event.getX() - homeDownX,
                                event.getY() - homeDownY,
                                dp(80))
                        : isSwipeUp(
                                event.getX() - homeDownX,
                                homeDownY - event.getY(),
                                dp(56)))) {
                    homeSwipeHandled = true;
                    if (drawerOpen) closeDrawer();
                    else showDrawer();
                    return true;
                }
                break;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                if (homeSwipeHandled) {
                    homeSwipeHandled = false;
                    return true;
                }
                break;
            default:
                break;
        }
        return super.dispatchTouchEvent(event);
    }

    /** Upward travel past threshold, mostly vertical. */
    static boolean isSwipeUp(float dx, float dyUp,
            float thresholdPx) {
        return dyUp > thresholdPx
                && dyUp > Math.abs(dx) * 1.5f;
    }

    /** Downward travel past threshold, mostly vertical. */
    static boolean isSwipeDown(float dx, float dyDown,
            float thresholdPx) {
        return isSwipeUp(dx, dyDown, thresholdPx);
    }

    // ---- app drawer: two categories ----

    private void showDrawer() {
        if (drawerOpen || transitioning) return;
        transitioning = true;
        drawerOpen = true;
        setMeshPaused(true);
        stopHomeVoice();
        stopBreathing();
        handler.removeCallbacks(blinkTick);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        // Opaque, full-bleed: covers home to the bottom
        // edge while sliding, nothing mixes through.
        root.setBackground(gradient());
        root.setPadding(dp(16), dp(48), dp(16), dp(28));

        EditText search = new EditText(this);
        search.setHint("アプリを検索");
        search.setTextColor(TEXT);
        search.setHintTextColor(MUTED);
        search.setSingleLine(true);
        search.setText(query);
        search.setSelection(query.length());
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(CARD);
        shape.setCornerRadius(dp(24));
        search.setBackground(shape);
        search.setPadding(dp(18), dp(10), dp(18), dp(10));
        root.addView(search);

        ScrollView scroll = new ScrollView(this);
        drawerBody = new LinearLayout(this);
        drawerBody.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(drawerBody);
        root.addView(scroll, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        fillDrawer(drawerBody);

        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(
                    CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(
                    CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(
                    Editable s) {
                query = s.toString().trim();
                fillDrawer(drawerBody);
            }
        });
        drawerView = root;
        root.setVisibility(View.INVISIBLE);
        stage.addView(root, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        // Drawer slides up over the home screen from the
        // bottom edge; closeDrawer slides it back down.
        root.post(() -> {
            root.setTranslationY(stage.getHeight());
            root.setVisibility(View.VISIBLE);
            root.animate().translationY(0f)
                    .setDuration(320)
                    .setInterpolator(
                            new DecelerateInterpolator(1.4f))
                    .withEndAction(
                            () -> transitioning = false)
                    .start();
        });
    }

    private void fillDrawer(LinearLayout body) {
        body.removeAllViews();
        List<AppEntry> apps = loadApps();
        List<AppEntry> common = new ArrayList<>();
        List<AppEntry> rare = new ArrayList<>();
        for (AppEntry app : apps) {
            if (!matchesQuery(app.label, query)) continue;
            (app.rare ? rare : common).add(app);
        }
        body.addView(sectionHeader("よく使う", common.size(),
                true));
        body.addView(appGrid(common));
        // Rare category stays hidden until tapped
        // (2026-12-26 user request); searching reveals it.
        boolean showRare = rareExpanded || !query.isEmpty();
        TextView rareHeader = sectionHeader(
                (showRare ? "▾ " : "▸ ") + "あまり使わない",
                rare.size(), false);
        rareHeader.setOnClickListener(v -> {
            rareExpanded = !rareExpanded;
            fillDrawer(body);
        });
        body.addView(rareHeader);
        if (showRare) body.addView(appGrid(rare));
        TextView note = text(
                "長押しでカテゴリを移動できるよ。ドックも長押しで変更できるよ",
                12, MUTED, false);
        note.setGravity(Gravity.CENTER);
        note.setPadding(0, dp(16), 0, dp(8));
        body.addView(note);
    }

    private TextView sectionHeader(String title, int count,
            boolean first) {
        TextView view = text(title + "（" + count + "）",
                16, TEXT, true);
        view.setPadding(dp(4), dp(first ? 18 : 26),
                dp(4), dp(10));
        return view;
    }

    private GridLayout appGrid(List<AppEntry> apps) {
        GridLayout grid = new GridLayout(this);
        grid.setColumnCount(4);
        int index = 0;
        for (AppEntry app : apps) {
            LinearLayout cell = appCell(app);
            // Staggered fade-rise, capped (cellStaggerMs).
            cell.setAlpha(0f);
            cell.setTranslationY(dp(18));
            cell.animate().alpha(1f).translationY(0f)
                    .setStartDelay(cellStaggerMs(index++))
                    .setDuration(220)
                    .setInterpolator(
                            new DecelerateInterpolator())
                    .start();
            grid.addView(cell,
                    new GridLayout.LayoutParams(
                            GridLayout.spec(
                                    GridLayout.UNDEFINED, 1f),
                            GridLayout.spec(
                                    GridLayout.UNDEFINED, 1f)));
        }
        return grid;
    }

    private LinearLayout appCell(AppEntry app) {
        LinearLayout cell = new LinearLayout(this);
        cell.setOrientation(LinearLayout.VERTICAL);
        cell.setGravity(Gravity.CENTER_HORIZONTAL);
        cell.setPadding(dp(4), dp(10), dp(4), dp(10));
        ImageView icon = new ImageView(this);
        icon.setImageDrawable(app.info.loadIcon(
                getPackageManager()));
        cell.addView(icon, new LinearLayout.LayoutParams(
                dp(52), dp(52)));
        TextView label = text(app.label, 12, TEXT, false);
        label.setGravity(Gravity.CENTER);
        label.setMaxLines(2);
        label.setPadding(0, dp(4), 0, 0);
        cell.addView(label);
        cell.setOnClickListener(
                v -> tapBounce(v, () -> launchApp(app)));
        cell.setOnLongClickListener(v -> {
            toggleRare(app);
            return true;
        });
        return cell;
    }

    private void launchApp(AppEntry app) {
        SharedPreferences prefs = prefs();
        prefs.edit().putInt("count_" + app.pkg,
                prefs.getInt("count_" + app.pkg, 0) + 1)
                .apply();
        Intent intent = new Intent(Intent.ACTION_MAIN);
        intent.addCategory(Intent.CATEGORY_LAUNCHER);
        intent.setComponent(new ComponentName(app.pkg,
                app.info.activityInfo.name));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        try {
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "起動できなかったよ",
                    Toast.LENGTH_SHORT).show();
        }
    }

    private void toggleRare(AppEntry app) {
        Set<String> rare = new HashSet<>(
                prefs().getStringSet(KEY_RARE,
                        new HashSet<>()));
        boolean nowRare;
        if (rare.contains(app.pkg)) {
            rare.remove(app.pkg);
            nowRare = false;
        } else {
            rare.add(app.pkg);
            nowRare = true;
        }
        prefs().edit().putStringSet(KEY_RARE, rare).apply();
        Toast.makeText(this, app.label + "を「"
                + (nowRare ? "あまり使わない" : "よく使う")
                + "」へ移したよ", Toast.LENGTH_SHORT).show();
        if (drawerBody != null) fillDrawer(drawerBody);
    }

    static boolean matchesQuery(String label, String query) {
        if (query == null || query.isEmpty()) return true;
        return label.toLowerCase(Locale.JAPAN).contains(
                query.toLowerCase(Locale.JAPAN));
    }

    private List<AppEntry> loadApps() {
        PackageManager pm = getPackageManager();
        Intent intent = new Intent(Intent.ACTION_MAIN);
        intent.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> resolved = pm.queryIntentActivities(
                intent, 0);
        Set<String> rare = prefs().getStringSet(KEY_RARE,
                new HashSet<>());
        List<AppEntry> apps = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ResolveInfo info : resolved) {
            String pkg = info.activityInfo.packageName;
            if (!seen.add(pkg)) continue;
            AppEntry app = new AppEntry();
            app.info = info;
            app.pkg = pkg;
            app.label = String.valueOf(info.loadLabel(pm));
            app.rare = rare.contains(pkg);
            app.count = prefs().getInt("count_" + pkg, 0);
            apps.add(app);
        }
        apps.sort(Comparator
                .comparingInt((AppEntry a) -> -a.count)
                .thenComparing(a -> a.label));
        return apps;
    }

    private static final class AppEntry {
        ResolveInfo info;
        String pkg;
        String label;
        boolean rare;
        int count;
    }

    // ---- small view helpers ----

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private int dp(float value) {
        return Math.round(value * getResources()
                .getDisplayMetrics().density);
    }

    private TextView text(String value, float sizeSp,
            int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private LinearLayout row() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        return row;
    }

    private LinearLayout.LayoutParams weight() {
        return new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
    }

    private View spacer(int width) {
        View view = new View(this);
        view.setLayoutParams(new LinearLayout.LayoutParams(
                width, 1));
        return view;
    }

    private GradientDrawable gradient() {
        return new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{BG_TOP, BG_BOTTOM});
    }
}
