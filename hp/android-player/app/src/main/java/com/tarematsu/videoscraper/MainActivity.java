package com.tarematsu.videoscraper;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.text.InputType;
import android.view.Gravity;
import android.view.Surface;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;
import java.util.concurrent.Executor;

@SuppressWarnings("deprecation")
public final class MainActivity extends Activity {
    private static final String PREFS = "videoscraper_app";
    private static final String KEY_BASE_URL = "base_url";
    private static final String DEFAULT_URL = "https://example.workers.dev";

    // Manga tabs 1-4 (manga4-v1). Only one manga
    // WebView exists at a time; opening a tab destroys the previous one.
    private static final String[] MANGA_URLS = {
            "https://nhentai.net/language/japanese/?sort=popular-week",
            "https://www.mangalear.blog/",
            "https://momon-ga.la/popularity/",
            "https://hitomi.la/popular/week-all.html"
    };
    private static final String[] MANGA_HOSTS = {
            "nhentai.net", "mangalear.blog", "momon-ga.la",
            "hitomi.la"
    };
    // Injected into manga2 (mangalear): scrolling after load triggers an
    // unwanted ad redirect. Neutralise popups/meta-refresh and remove
    // full-screen click overlays; navigation interception in the client
    // blocks any remaining off-site main-frame navigation.
    private static final String MANGA2_GUARD_JS =
            "(function(){if(window.__hpGuard)return;window.__hpGuard=1;"
            + "window.open=function(){return null};"
            + "document.querySelectorAll('meta[http-equiv=\"refresh\" i]').forEach(m=>m.remove());"
            + "function sweep(){document.querySelectorAll('a,div,iframe').forEach(el=>{"
            + "var st=getComputedStyle(el);var r=el.getBoundingClientRect();"
            + "if((st.position==='fixed'||st.position==='absolute')"
            + "&&r.width>=innerWidth*0.9&&r.height>=innerHeight*0.9"
            + "&&!el.querySelector('img,video'))el.remove();});}"
            + "sweep();new MutationObserver(sweep).observe(document.documentElement,{childList:true,subtree:true});"
            + "document.addEventListener('submit',function(e){"
            + "try{if(new URL(e.target.action,location.href).host!==location.host)e.preventDefault();}catch(_){}},true);})()";
    // Injected into nhentai pages (APK only; cross-origin blocks this on web):
    // hide ads/header/footer, 2-column large-thumbnail grid, fit-width reader,
    // tap left/right edges for prev/next page.
    private static final String MANGA_INJECT_JS =
            "(function(){if(window.__hpManga)return;window.__hpManga=1;"
            + "var css='nav,footer,.advertisement,iframe,[class*=\"ad-\"],#sidebar{display:none!important}"
            + "body{background:#111!important;margin:0!important}"
            + ".container{width:100%!important;max-width:none!important;padding:4px!important;box-sizing:border-box}"
            + ".index-container{display:grid!important;grid-template-columns:1fr 1fr;gap:8px}"
            + ".gallery{width:auto!important;margin:0!important}"
            + ".gallery .cover img{width:100%!important;height:auto!important}"
            + ".gallery .caption{font-size:13px!important;line-height:1.3!important}"
            + ".thumb-container{width:32%!important;margin:0.5%!important}"
            + ".thumb-container img{width:100%!important;height:auto!important}"
            + "#image-container{padding:0!important;margin:0!important}"
            + "#image-container img{width:100vw!important;max-width:none!important;height:auto!important;display:block}"
            + "#content{padding:0!important}';"
            + "function apply(){if(!document.getElementById('hp-manga-style')){"
            + "var st=document.createElement('style');st.id='hp-manga-style';st.textContent=css;"
            + "(document.head||document.documentElement).appendChild(st);}}"
            + "apply();new MutationObserver(apply).observe(document.documentElement,{childList:true,subtree:true});"
            + "document.addEventListener('click',function(e){"
            + "var m=location.pathname.match(/^\\/g\\/(\\d+)\\/(\\d+)\\/?$/);if(!m)return;"
            + "var x=e.clientX/innerWidth;if(x>0.35&&x<0.65)return;"
            + "e.preventDefault();e.stopPropagation();"
            + "var page=parseInt(m[2],10)+(x<=0.35?-1:1);if(page<1)return;"
            + "location.href='/g/'+m[1]+'/'+page+'/';},true);})()";

    private WebView webView;
    private WebView mangaView;
    private LinearLayout mangaTabBar;
    private TextView mangaTabHandle;
    private final Runnable hideMangaTabBar = this::hideMangaTabBarNow;
    private int mangaPage;
    private boolean mangaGuardArmed;
    private FrameLayout rootLayout;
    private View privacyOverlay;
    private AlertDialog urlDialog;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private CancellationSignal cancellationSignal;
    private boolean authenticated;
    private boolean authPromptActive;
    private boolean foreground;
    private boolean clearHistoryAfterLoad;
    private boolean playerLoaded;
    private long mangaRendererGoneAt;
    // Player-tab orientation; portrait at startup, landscape only after
    // the user selects the horizontal/anime tab.
    private volatile int playerOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
    private volatile boolean landscape;
    private volatile int displayRotationDegrees;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        refreshNativeOrientation();
        // Black recents/app-switcher thumbnail (also blocks screenshots).
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowManager.LayoutParams p = getWindow().getAttributes();
        p.screenBrightness = 1.0f;
        getWindow().setAttributes(p);
        setupWebView();
        hideSystemUi();
    }

    private void setupWebView() {
        webView = new WebView(this);
        webView.setBackgroundColor(0xff000000);
        webView.setFilterTouchesWhenObscured(true);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setSaveFormData(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSafeBrowsingEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);
        WebView.setWebContentsDebuggingEnabled(false);
        webView.addJavascriptInterface(new NativeBridge(), "VideoPlayerNative");
        webView.setWebViewClient(new Client());
        webView.setWebChromeClient(new Chrome());
        FrameLayout root = new FrameLayout(this);
        rootLayout = root;
        root.setBackgroundColor(0xff000000);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        // Black lock overlay: shown until authentication succeeds and again
        // immediately on pause, so returning from another app never reveals
        // the previous video behind/before the biometric prompt.
        privacyOverlay = new View(this);
        privacyOverlay.setBackgroundColor(0xff000000);
        privacyOverlay.setClickable(true);
        privacyOverlay.setFocusable(true);
        root.addView(privacyOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        webView.requestFocus();
    }

    private WebView createMangaView(int page) {
        WebView view = new WebView(this);
        view.setBackgroundColor(0xff111111);
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        // Cache and cookies may persist; only browsing history is wiped
        // (on close/pause, in destroyMangaView).
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(false);
        s.setSaveFormData(false);
        s.setSupportMultipleWindows(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                // Same-site browsing is allowed; off-site main-frame
                // navigation (the scroll-triggered ad redirect on
                // manga2, ad links elsewhere) is blocked. Subframe
                // loads are left to the page.
                if (!request.isForMainFrame()) return false;
                return !isMangaNavigation(page, request.getUrl().toString());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !isMangaNavigation(page, url);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (v == mangaView) bringMangaTabBarToFront();
                if (page == 1) v.evaluateJavascript(MANGA_INJECT_JS, null);
                if (page == 2) {
                    mangaGuardArmed = true;
                    v.evaluateJavascript(MANGA2_GUARD_JS, null);
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                if (v == mangaView) {
                    // Renderer death must not silently drop the user back
                    // to the video tab: reopen the same manga page once.
                    // A second death within 10s closes manga instead of
                    // looping.
                    long now = System.currentTimeMillis();
                    int target = mangaPage;
                    destroyMangaView();
                    if (target >= 1 && now - mangaRendererGoneAt > 10000) {
                        mangaRendererGoneAt = now;
                        v.post(() -> showManga(target));
                    } else {
                        mangaPage = 0;
                    }
                }
                return true;
            }
        });
        return view;
    }

    private static boolean isMangaNavigation(int page, String value) {
        if ("about:blank".equalsIgnoreCase(value)) return true;
        if (!validHttps(value)) return false;
        String host = Uri.parse(value).getHost();
        if (host == null || page < 1 || page > MANGA_HOSTS.length) return false;
        host = host.toLowerCase(Locale.ROOT);
        String allowed = MANGA_HOSTS[page - 1];
        return host.equals(allowed) || host.endsWith("." + allowed);
    }

    private void showManga(int page) {
        if (!authenticated || isFinishing() || isDestroyed()) return;
        // Stop player playback and sound while reading manga; on return the
        // video stays paused and muted until the user acts.
        if (webView != null) {
            webView.evaluateJavascript(
                    "document.querySelectorAll('video,audio').forEach(v=>{v.muted=true;v.pause()})",
                    null);
        }
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        // Memory care: close the previous manga page before opening the
        // next; only one manga WebView is ever alive.
        destroyMangaView();
        mangaPage = page;
        mangaGuardArmed = false;
        mangaView = createMangaView(page);
        rootLayout.addView(mangaView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        mangaView.loadUrl(MANGA_URLS[page - 1]);
        mangaView.setVisibility(View.VISIBLE);
        mangaView.bringToFront();
        showMangaTabBar(page);
        setPrivacyOverlayVisible(false);
        mangaView.requestFocus();
    }

    // Bottom-right tab switcher overlaid on every manga page, mirroring
    // the player filter menu without NG (縦/横/アニメ/漫画1-4) so the
    // user can jump straight back to a player tab or another manga page.
    // The current manga tab is highlighted. Kept unobtrusive: small,
    // semi-transparent, and auto-hides after a few seconds, leaving only
    // a faint handle at the bottom-right edge; tapping it re-shows the bar.
    private void showMangaTabBar(int currentPage) {
        removeMangaTabBar();
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setBackgroundColor(0x66111111);
        int pad = dp(2);
        bar.setPadding(pad, pad, pad, pad);
        String[] labels = {"縦", "横", "アニメ", "漫画1", "漫画2", "漫画3", "漫画4"};
        for (int i = 0; i < labels.length; i++) {
            final int index = i;
            TextView tab = new TextView(this);
            tab.setText(labels[i]);
            tab.setTextSize(11);
            tab.setGravity(Gravity.CENTER);
            tab.setPadding(dp(6), dp(3), dp(6), dp(3));
            boolean current = index >= 3 && index <= 6 && index - 2 == currentPage;
            tab.setTextColor(current ? 0xddffffff : 0xaacccccc);
            tab.setBackgroundColor(current ? 0x992563eb : 0x00000000);
            tab.setClickable(true);
            tab.setFocusable(true);
            tab.setOnClickListener(v -> {
                scheduleMangaTabBarHide();
                onMangaTabSelected(index);
            });
            bar.addView(tab, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.BOTTOM | Gravity.END;
        lp.setMargins(dp(6), dp(6), dp(6), dp(10));
        mangaTabBar = bar;
        rootLayout.addView(bar, lp);
        bar.bringToFront();
        // Faint edge handle shown only while the bar is auto-hidden.
        TextView handle = new TextView(this);
        handle.setText("≡");
        handle.setTextSize(14);
        handle.setGravity(Gravity.CENTER);
        handle.setTextColor(0xccffffff);
        handle.setBackgroundColor(0x88111111);
        handle.setPadding(dp(10), dp(6), dp(10), dp(6));
        handle.setClickable(true);
        handle.setFocusable(true);
        handle.setVisibility(View.GONE);
        handle.setOnClickListener(v -> revealMangaTabBar());
        FrameLayout.LayoutParams hp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hp.gravity = Gravity.BOTTOM | Gravity.END;
        hp.setMargins(dp(6), dp(6), dp(6), dp(10));
        mangaTabHandle = handle;
        rootLayout.addView(handle, hp);
        scheduleMangaTabBarHide();
    }

    private void scheduleMangaTabBarHide() {
        if (mangaTabBar == null) return;
        mangaTabBar.removeCallbacks(hideMangaTabBar);
        mangaTabBar.postDelayed(hideMangaTabBar, 3500);
    }

    private void hideMangaTabBarNow() {
        LinearLayout bar = mangaTabBar;
        if (bar == null || bar.getVisibility() != View.VISIBLE) return;
        bar.animate().alpha(0f).setDuration(250).withEndAction(() -> {
            if (mangaTabBar != bar) return;
            bar.setVisibility(View.GONE);
            bar.setAlpha(1f);
            if (mangaTabHandle != null) {
                mangaTabHandle.setVisibility(View.VISIBLE);
                mangaTabHandle.bringToFront();
            }
        }).start();
    }

    private void revealMangaTabBar() {
        if (mangaTabBar == null) return;
        if (mangaTabHandle != null) mangaTabHandle.setVisibility(View.GONE);
        mangaTabBar.animate().cancel();
        mangaTabBar.setAlpha(1f);
        mangaTabBar.setVisibility(View.VISIBLE);
        mangaTabBar.bringToFront();
        scheduleMangaTabBarHide();
    }

    private void bringMangaTabBarToFront() {
        if (mangaTabBar != null && mangaTabBar.getVisibility() == View.VISIBLE) {
            mangaTabBar.bringToFront();
        } else if (mangaTabHandle != null
                && mangaTabHandle.getVisibility() == View.VISIBLE) {
            mangaTabHandle.bringToFront();
        }
    }

    // After returning from background/auth, stay on the manga page the
    // user was reading instead of falling back to the video tab.
    private void restoreMangaAfterAuth() {
        if (mangaPage < 1) return;
        if (mangaView == null) {
            showManga(mangaPage);
            return;
        }
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        mangaView.setVisibility(View.VISIBLE);
        mangaView.bringToFront();
        if (mangaTabBar == null) showMangaTabBar(mangaPage);
        else revealMangaTabBar();
        setPrivacyOverlayVisible(false);
        mangaView.requestFocus();
    }

    private void removeMangaTabBar() {
        if (mangaTabBar != null) {
            mangaTabBar.removeCallbacks(hideMangaTabBar);
            mangaTabBar.animate().cancel();
            if (mangaTabBar.getParent() instanceof ViewGroup) {
                ((ViewGroup) mangaTabBar.getParent()).removeView(mangaTabBar);
            }
            mangaTabBar = null;
        }
        if (mangaTabHandle != null) {
            if (mangaTabHandle.getParent() instanceof ViewGroup) {
                ((ViewGroup) mangaTabHandle.getParent()).removeView(mangaTabHandle);
            }
            mangaTabHandle = null;
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void onMangaTabSelected(int index) {
        if (index >= 3 && index <= 6) {
            // Another manga page; showManga destroys the previous
            // manga WebView first (memory care).
            if (index - 2 != mangaPage) showManga(index - 2);
            return;
        }
        // Player tabs: close manga (destroying its WebView and this tab
        // bar), then drive the web filter menu. NG is not shown here.
        playerOrientation = index == 0
                ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                : ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE;
        closeManga();
        if (webView == null) return;
        String orientation = index == 0 ? "vertical" : index == 1 ? "horizontal" : "anime";
        // Orientation rules per tab, applied natively as well in case
        // the web side is already on that tab (its click handler then
        // skips re-locking).
        setRequestedOrientation(playerOrientation);
        String script = "document.querySelector('[data-orientation=\"" + orientation + "\"]')?.click()";
        webView.evaluateJavascript(script, null);
    }

    private void closeManga() {
        mangaPage = 0;
        destroyMangaView();
        // Back to the player tab's orientation (portrait by default,
        // landscape only if horizontal/anime was selected).
        setRequestedOrientation(playerOrientation);
        if (webView != null) webView.requestFocus();
    }

    // Clear the manga browsing history and destroy its WebView. Cache and
    // cookies are intentionally kept.
    private void destroyMangaView() {
        removeMangaTabBar();
        if (mangaView == null) return;
        WebView view = mangaView;
        mangaView = null;
        view.stopLoading();
        view.loadUrl("about:blank");
        view.clearHistory();
        if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
        view.destroy();
    }


    private void setPrivacyOverlayVisible(boolean visible) {
        if (privacyOverlay == null) return;
        privacyOverlay.setVisibility(visible ? View.VISIBLE : View.GONE);
        if (visible) privacyOverlay.bringToFront();
    }

    private void showAuthenticationPrompt() {
        if (!foreground || authenticated || authPromptActive || isFinishing() || isDestroyed()) return;
        authPromptActive = true;
        cancellationSignal = new CancellationSignal();
        Executor executor = getMainExecutor();
        BiometricPrompt.Builder b = new BiometricPrompt.Builder(this)
                .setTitle("認証");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            b.setDeviceCredentialAllowed(true);
        } else {
            b.setNegativeButton(getString(android.R.string.cancel), executor, (d, w) -> finish());
        }
        try {
            b.build().authenticate(cancellationSignal, executor, new AuthCallback());
        } catch (RuntimeException e) {
            authPromptActive = false;
            finish();
        }
    }

    private void loadConfiguredUrl() {
        String url = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_BASE_URL, DEFAULT_URL);
        url = url == null ? "" : url.trim();
        if (!validHttps(url) || DEFAULT_URL.equals(url)) {
            showUrlDialog();
            return;
        }
        clearHistoryAfterLoad = true;
        playerLoaded = true;
        webView.loadUrl(url);
    }

    private void showUrlDialog() {
        if (!foreground || isFinishing() || isDestroyed()) return;
        if (urlDialog != null && urlDialog.isShowing()) return;
        String current = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_BASE_URL, DEFAULT_URL);
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("HTTPS");
        input.setText(current == null ? "" : current);
        input.selectAll();
        urlDialog = new AlertDialog.Builder(this)
                .setTitle("VideoPlayer URL")
                .setMessage("HTTPS URL")
                .setView(input)
                .setCancelable(false)
                .setPositiveButton(android.R.string.ok, (d, w) -> {
                    String value = input.getText().toString().trim();
                    if (!validHttps(value)) {
                        Toast.makeText(this, "HTTPS URL", Toast.LENGTH_SHORT).show();
                        webView.post(this::showUrlDialog);
                        return;
                    }
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_BASE_URL, value).apply();
                    clearHistoryAfterLoad = true;
                    webView.loadUrl(value);
                })
                .setNegativeButton(android.R.string.cancel, (d, w) -> {
                    String saved = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_BASE_URL, DEFAULT_URL);
                    if (!validHttps(saved) || DEFAULT_URL.equals(saved)) finish();
                })
                .create();
        urlDialog.show();
    }

    private static boolean validHttps(String value) {
        if (value == null || value.trim().isEmpty()) return false;
        Uri u = Uri.parse(value.trim());
        return "https".equalsIgnoreCase(u.getScheme()) && u.getHost() != null && !u.getHost().trim().isEmpty();
    }

    private boolean isAllowedNavigation(String value) {
        if ("about:blank".equalsIgnoreCase(value)) return true;
        if (!validHttps(value)) return false;
        String configured = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_BASE_URL, DEFAULT_URL);
        if (!validHttps(configured)) return false;
        Uri target = Uri.parse(value);
        Uri base = Uri.parse(configured);
        String th = target.getHost();
        String bh = base.getHost();
        if (th == null || bh == null || !th.toLowerCase(Locale.ROOT).equals(bh.toLowerCase(Locale.ROOT))) return false;
        int tp = target.getPort() < 0 ? 443 : target.getPort();
        int bp = base.getPort() < 0 ? 443 : base.getPort();
        return tp == bp;
    }

    private void showCustomView(View view, WebChromeClient.CustomViewCallback callback) {
        if (customView != null) {
            callback.onCustomViewHidden();
            return;
        }
        customView = view;
        customViewCallback = callback;
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        view.setBackgroundColor(0xff000000);
        decor.addView(view, lp);
        webView.setVisibility(View.INVISIBLE);
        hideSystemUi();
    }

    private void hideCustomView() {
        if (customView == null) return;
        if (customView.getParent() instanceof ViewGroup) ((ViewGroup) customView.getParent()).removeView(customView);
        customView = null;
        if (webView != null) webView.setVisibility(View.VISIBLE);
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
        hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY |
                View.SYSTEM_UI_FLAG_FULLSCREEN |
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION |
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    private int readDisplayRotationDegrees() {
        int rotation = getWindowManager().getDefaultDisplay().getRotation();
        if (rotation == Surface.ROTATION_90) return 90;
        if (rotation == Surface.ROTATION_180) return 180;
        if (rotation == Surface.ROTATION_270) return 270;
        return 0;
    }

    private void refreshNativeOrientation() {
        displayRotationDegrees = readDisplayRotationDegrees();
        landscape = displayRotationDegrees == 90 || displayRotationDegrees == 270;
    }

    private void notifyWebOrientationChanged() {
        if (webView == null) return;
        webView.post(() -> {
            if (webView == null) return;
            webView.requestLayout();
            webView.invalidate();
            webView.evaluateJavascript("window.dispatchEvent(new Event('resize'))", null);
        });
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        refreshNativeOrientation();
        hideSystemUi();
        notifyWebOrientationChanged();
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = true;
        if (!authenticated) setPrivacyOverlayVisible(true);
        refreshNativeOrientation();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
        }
        if (mangaView != null) mangaView.onResume();
        hideSystemUi();
        showAuthenticationPrompt();
    }

    @Override
    protected void onPause() {
        // Cover the video before anything else so the recents thumbnail and
        // the pre-authentication return screen are black.
        setPrivacyOverlayVisible(true);
        hideCustomView();
        foreground = false;
        authenticated = false;
        authPromptActive = false;
        if (cancellationSignal != null) {
            cancellationSignal.cancel();
            cancellationSignal = null;
        }
        if (webView != null) {
            webView.evaluateJavascript("javascript:(()=>{document.querySelectorAll('video,audio').forEach(v=>v.pause())})()", null);
            webView.onPause();
            webView.pauseTimers();
        }
        // Keep the manga WebView across pause (the privacy overlay
        // covers it); destroying it here bounced the user back to the
        // video tab on every return. History is still wiped.
        if (mangaView != null) {
            mangaView.clearHistory();
            mangaView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        // Fully backgrounded: release WebView in-memory caches so
        // parallel apps on low-spec devices get the RAM back. Disk
        // cache/cookies (manga) are kept; history was already wiped
        // with the manga view in onPause.
        if (webView != null) webView.clearCache(false);
        super.onStop();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= TRIM_MEMORY_RUNNING_LOW) {
            // Shed in-memory web caches. The manga WebView is only
            // destroyed while backgrounded: destroying it in use
            // (low-spec devices trim often) dropped the user back to
            // the video tab and removed the tab menu. mangaPage is
            // kept either way so auth return reopens the same page.
            if (!foreground) destroyMangaView();
            if (webView != null) webView.clearCache(false);
            if (mangaView != null) mangaView.clearCache(false);
        }
    }

    @Override
    public void onBackPressed() {
        if (customView != null) {
            hideCustomView();
        } else if (mangaView != null && mangaView.getVisibility() == View.VISIBLE) {
            if (mangaView.canGoBack()) mangaView.goBack();
            else closeManga();
        } else {
            finish();
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            refreshNativeOrientation();
            hideSystemUi();
            notifyWebOrientationChanged();
            if (foreground && !authenticated) showAuthenticationPrompt();
        }
    }

    @Override
    protected void onDestroy() {
        if (urlDialog != null) urlDialog.dismiss();
        if (cancellationSignal != null) cancellationSignal.cancel();
        hideCustomView();
        if (webView != null) {
            webView.stopLoading();
            webView.loadUrl("about:blank");
            webView.clearHistory();
            if (webView.getParent() instanceof ViewGroup) ((ViewGroup) webView.getParent()).removeView(webView);
            webView.destroy();
            webView = null;
        }
        destroyMangaView();
        super.onDestroy();
    }

    private final class NativeBridge {
        @JavascriptInterface
        public boolean isLandscape() {
            return landscape;
        }

        @JavascriptInterface
        public int getDisplayRotationDegrees() {
            return displayRotationDegrees;
        }

        @JavascriptInterface
        public boolean usesPortraitFixedTouchAxes() {
            return true;
        }

        @JavascriptInterface
        public void openManga() {
            runOnUiThread(() -> MainActivity.this.showManga(1));
        }

        @JavascriptInterface
        public void openMangaPage(int page) {
            int target = page < 1 || page > MANGA_URLS.length ? 1 : page;
            runOnUiThread(() -> MainActivity.this.showManga(target));
        }

        @JavascriptInterface
        public void lockOrientation(String orientation) {
            // No explicit lock means the portrait default, never sensor
            // rotation: landscape requires selecting horizontal/anime.
            int requested = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
            if ("landscape".equals(orientation)) {
                requested = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE;
            }
            playerOrientation = requested;
            int target = requested;
            runOnUiThread(() -> {
                // Manga stays portrait; the recorded player orientation
                // is restored by closeManga().
                if (!isFinishing() && !isDestroyed() && mangaView == null) {
                    setRequestedOrientation(target);
                }
            });
        }
    }

    private final class AuthCallback extends BiometricPrompt.AuthenticationCallback {
        @Override
        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
            authPromptActive = false;
            cancellationSignal = null;
            authenticated = true;
            if (!foreground || isFinishing() || isDestroyed()) return;
            if (mangaPage >= 1) {
                restoreMangaAfterAuth();
            } else {
                setPrivacyOverlayVisible(false);
                // Reloading on every return reset the player tab; only
                // the first authentication loads the configured URL.
                if (!playerLoaded) loadConfiguredUrl();
            }
        }

        @Override
        public void onAuthenticationFailed() {
        }

        @Override
        public void onAuthenticationError(int code, CharSequence message) {
            authPromptActive = false;
            cancellationSignal = null;
            if (!authenticated && foreground && !isFinishing()) finish();
        }
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !isAllowedNavigation(request.getUrl().toString());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return !isAllowedNavigation(url);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (clearHistoryAfterLoad) {
                view.clearHistory();
                clearHistoryAfterLoad = false;
            }
            notifyWebOrientationChanged();
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view != null) view.destroy();
            webView = null;
            recreate();
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            showCustomView(view, callback);
        }

        @Override
        public void onHideCustomView() {
            hideCustomView();
        }
    }
}
