
package com.tarematsu.news;

import android.app.Activity;
import android.content.Context;
import android.content.pm.ActivityInfo;
import android.content.res.ColorStateList;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.CancellationSignal;
import android.view.Gravity;
import android.view.Surface;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebStorage;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.Locale;
import java.util.concurrent.Executor;

/**
 * XXX tab: the former standalone video-player APK (web player with
 * 縦/横/ア/NG filter menu and swipe gestures, plus 漫画1-4)
 * embedded in くらし. Authentication is required only when entering
 * the tab; leaving it (or backgrounding the app while inside) locks
 * it again: the player WebView is destroyed (renderer memory
 * freed, history gone), manga closes, and a black overlay covers
 * the tab. Re-entry recreates the player and reloads it after
 * authentication. The host adds FLAG_SECURE while the tab is
 * selected.
 */
@SuppressWarnings("deprecation")
final class XxxPlayer {
    interface Host {
        void setXxxOrientation(int orientation);
        void onXxxAuthCancelled();
    }

    // Obfuscated in Routes (XXX destination).
    static final String DEFAULT_URL = Routes.xxxUrl();

    // Manga tabs 1-4 (manga4-v1). Only one manga
    // WebView exists at a time; opening a tab destroys the previous one.
    private static final String[] MANGA_URLS =
            Routes.mangaUrls();
    private static final String[] MANGA_HOSTS =
            Routes.mangaHosts();
    // Injected into manga2 (mangalear): scrolling after load triggers an
    // unwanted ad redirect. Neutralise popups/meta-refresh and remove
    // full-screen click overlays; navigation interception in the client
    // blocks any remaining off-site main-frame navigation.
    // Differential sweep: the observer used to rescan
    // every a/div/iframe (computed style + rect = forced
    // layout) on every DOM mutation while reading. Now
    // only added subtrees are checked, coalesced per
    // animation frame; the initial full sweep stays.
    static final String MANGA2_GUARD_JS =
            "(function(){if(window.__hpGuard)return;window.__hpGuard=1;"
            + "window.open=function(){return null};"
            + "document.querySelectorAll('meta[http-equiv=\"refresh\" i]').forEach(m=>m.remove());"
            + "function check(el){if(!el||el.nodeType!==1)return;"
            + "var tag=el.tagName;if(tag!=='A'&&tag!=='DIV'&&tag!=='IFRAME')return;"
            + "var st=getComputedStyle(el);"
            + "if(st.position!=='fixed'&&st.position!=='absolute')return;"
            + "var r=el.getBoundingClientRect();"
            + "if(r.width>=innerWidth*0.9&&r.height>=innerHeight*0.9"
            + "&&!el.querySelector('img,video'))el.remove();}"
            + "function sweep(root){check(root);"
            + "if(root.querySelectorAll)root.querySelectorAll('a,div,iframe').forEach(check);}"
            + "sweep(document.documentElement);"
            + "var pending=[];var scheduled=false;"
            + "function flush(){scheduled=false;var nodes=pending;pending=[];"
            + "nodes.forEach(function(n){if(n.isConnected)sweep(n);});}"
            + "new MutationObserver(function(muts){"
            + "muts.forEach(function(m){m.addedNodes.forEach(function(n){pending.push(n);});});"
            + "if(pending.length&&!scheduled){scheduled=true;requestAnimationFrame(flush);}})"
            + ".observe(document.documentElement,{childList:true,subtree:true});"
            + "document.addEventListener('submit',function(e){"
            + "try{if(new URL(e.target.action,location.href).host!==location.host)e.preventDefault();}catch(_){}},true);})()";
    // Injected into all manga tabs 1-4 (manga-clean-v1):
    // strip in-page clutter (header/footer/nav/aside, ads,
    // banners, popups, cookie/social bars, fixed bars) and
    // blank lines (empty blocks, stacked <br>), tighten
    // margins so covers/pages fill the width. Content,
    // links, search forms and pagination stay. Sweep is
    // differential (added subtrees only, rAF-coalesced)
    // like the manga2 guard; initial sweep is full.
    static final String MANGA_CLEAN_JS =
            "(function(){if(window.__hpMangaClean)return;"
            + "window.__hpMangaClean=1;"
            + "var css='header,footer,nav,aside,iframe,hr,"
            + "[class*=\"advert\" i],[id*=\"advert\" i],"
            + "[class*=\"banner\" i],[id*=\"banner\" i],"
            + "[class*=\"popup\" i],[id*=\"popup\" i],"
            + "[class*=\"cookie\" i],[id*=\"cookie\" i],"
            + "[class*=\"sidebar\" i],[id*=\"sidebar\" i],"
            + "[class*=\"social\" i],[class*=\"share\" i],"
            + "[class*=\"newsletter\" i],[class*=\"breadcrumb\" i],"
            + "[class*=\"ad-\" i],[class*=\"-ad\" i],"
            + "[id*=\"ad-\" i],[id*=\"-ad\" i],"
            + "p:empty,div:empty,li:empty,span:empty,section:empty"
            + "{display:none!important}"
            + "html,body{margin:0!important;padding:0!important}"
            + "body{overflow-x:hidden!important}"
            + "main,.container,.content,#content,#main,.wrapper,"
            + ".inner{width:100%!important;max-width:none!important;"
            + "margin:0 auto!important;padding:4px!important;"
            + "box-sizing:border-box!important}"
            + "img{max-width:100%!important;height:auto!important}"
            + "h1,h2,h3{margin:6px 0!important}"
            + "p{margin:4px 0!important}"
            + "ul,ol{margin:4px 0!important;padding-left:18px!important}"
            + "table{margin:4px 0!important}';"
            + "function style(){if(!document.getElementById('hp-manga-clean')){"
            + "var st=document.createElement('style');"
            + "st.id='hp-manga-clean';st.textContent=css;"
            + "(document.head||document.documentElement).appendChild(st);}}"
            + "function blank(el){"
            + "if(el.querySelector('img,video,input,button,a,select,textarea,canvas'))return false;"
            + "return !el.textContent.trim();}"
            + "function sweep(root){"
            + "if(!root||root.nodeType!==1)return;"
            + "var nodes=[root];"
            + "if(root.querySelectorAll)root.querySelectorAll("
            + "'p,div,li,section,span,br').forEach(function(n){nodes.push(n);});"
            + "nodes.forEach(function(el){"
            + "if(!el.isConnected)return;"
            + "if(el.tagName==='BR'){var p=el.previousSibling;"
            + "while(p&&p.nodeType===3&&!p.textContent.trim())p=p.previousSibling;"
            + "if(!p||(p.nodeType===1&&p.tagName==='BR'))el.remove();return;}"
            + "if(el!==document.body&&blank(el))el.remove();});"
            + "if(root.querySelectorAll)root.querySelectorAll('*')"
            + ".forEach(function(el){"
            + "var st=getComputedStyle(el);"
            + "if((st.position==='fixed'||st.position==='sticky')"
            + "&&!el.querySelector('img,video,input')){"
            + "var r=el.getBoundingClientRect();"
            + "if(r.height>0&&r.height<innerHeight*0.3)"
            + "el.style.setProperty('display','none','important');}});}"
            + "function apply(){style();sweep(document.body||document.documentElement);}"
            + "apply();"
            + "var pending=[];var scheduled=false;"
            + "function flush(){scheduled=false;var nodes=pending;pending=[];"
            + "style();nodes.forEach(function(n){if(n.isConnected)sweep(n);});}"
            + "new MutationObserver(function(muts){"
            + "muts.forEach(function(m){m.addedNodes.forEach("
            + "function(n){pending.push(n);});});"
            + "if(pending.length&&!scheduled){scheduled=true;"
            + "requestAnimationFrame(flush);}})"
            + ".observe(document.documentElement,{childList:true,subtree:true});})()";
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
            + "apply();var queued=false;"
            + "new MutationObserver(function(){if(queued)return;queued=true;"
            + "requestAnimationFrame(function(){queued=false;apply();});})"
            + ".observe(document.head||document.documentElement,{childList:true});"
            + "document.addEventListener('click',function(e){"
            + "var m=location.pathname.match(/^\\/g\\/(\\d+)\\/(\\d+)\\/?$/);if(!m)return;"
            + "var x=e.clientX/innerWidth;if(x>0.35&&x<0.65)return;"
            + "e.preventDefault();e.stopPropagation();"
            + "var page=parseInt(m[2],10)+(x<=0.35?-1:1);if(page<1)return;"
            + "location.href='/g/'+m[1]+'/'+page+'/';},true);})()";

    private final Activity activity;
    private final Host host;
    private FrameLayout root;
    private WebView webView;
    private WebView mangaView;
    private ProgressBar mangaProgressBar;
    private LinearLayout mangaTabBar;
    private TextView mangaTabHandle;
    private final Runnable hideMangaTabBar = this::hideMangaTabBarNow;
    private int mangaPage;
    private boolean mangaGuardArmed;
    // 小説 (ノクターンノベルズ) native viewer, shown like a
    // manga page (portrait, tab switcher overlay) but rendered
    // natively instead of a WebView.
    private NovelViewer novelViewer;
    private boolean novelOpen;
    private View privacyOverlay;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private CancellationSignal cancellationSignal;
    private boolean authenticated;
    private boolean authPromptActive;
    private long authPromptStartedAt;
    // Generation of the current authentication attempt. lock() /
    // onPause() bump it, so a success/error callback delivered
    // after the user already left (or after a newer prompt
    // started) is recognised as stale and ignored instead of
    // unlocking behind the overlay or cancelling the new prompt.
    private int authGeneration;
    // WebView.pauseTimers() is global to every WebView in the
    // process, not just this player: remember that we paused so
    // resumeTimers() can undo it from any screen.
    private boolean timersPaused;
    private boolean foreground = true;
    private boolean clearHistoryAfterLoad;
    private boolean playerLoaded;
    // xxx-black-v1: black-screen self-recovery. The
    // watchdog probes page readiness while the player
    // shows; bounded auto-reloads, then a native reload
    // button instead of a dead black tab.
    private TextView recoveryView;
    private int playerReloadAttempts;
    private int playerNotReadyStreak;
    private double lastProbeVideoTime = -1;
    private final Runnable playerWatchdog =
            this::probePlayerReady;
    private long mangaRendererGoneAt;
    private volatile int playerOrientation =
            ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
    private volatile boolean landscape;
    private volatile int displayRotationDegrees;

    XxxPlayer(Activity activity, Host host) {
        this.activity = activity;
        this.host = host;
    }

    boolean isAuthenticated() {
        return authenticated;
    }

    /** Attaches (or re-attaches) the player into the tab container. */
    void attach(FrameLayout container) {
        // xxx-black-v1: attach only happens on tab entry
        // in the foreground; a stale foreground=false
        // (destroy()) made authenticate() a silent no-op
        // behind the black overlay.
        foreground = true;
        if (root == null) build();
        // lock() destroyed the player WebView to free its
        // renderer while other tabs are in use; recreate it
        // (unloaded, behind the black overlay) for this
        // entry. It only loads after authentication.
        ensurePlayerView();
        if (root.getParent() instanceof ViewGroup) {
            ((ViewGroup) root.getParent()).removeView(root);
        }
        container.addView(root, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        refreshNativeOrientation();
    }

    private void build() {
        root = new FrameLayout(activity);
        root.setBackgroundColor(0xff000000);
        createPlayerView();
        privacyOverlay = new View(activity);
        privacyOverlay.setBackgroundColor(0xff000000);
        privacyOverlay.setClickable(true);
        privacyOverlay.setFocusable(true);
        // xxx-black-v1: tapping the black overlay is an
        // escape hatch, never a dead end: re-authenticate
        // when locked, reload the player when unlocked.
        privacyOverlay.setOnClickListener(v -> {
            if (!authenticated && !authPromptActive) {
                authenticate();
            } else if (authenticated
                    && mangaPage < 1 && !novelOpen) {
                reloadPlayerManually();
            }
        });
        root.addView(privacyOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        recoveryView = new TextView(activity);
        recoveryView.setText("再読み込み");
        recoveryView.setTextSize(15);
        recoveryView.setTextColor(0xddffffff);
        recoveryView.setGravity(Gravity.CENTER);
        recoveryView.setBackgroundColor(0x882563eb);
        recoveryView.setPadding(dp(28), dp(14), dp(28), dp(14));
        recoveryView.setClickable(true);
        recoveryView.setFocusable(true);
        recoveryView.setVisibility(View.GONE);
        recoveryView.setOnClickListener(
                v -> reloadPlayerManually());
        FrameLayout.LayoutParams recoveryLp =
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        recoveryLp.gravity = Gravity.CENTER;
        root.addView(recoveryView, recoveryLp);
    }

    // ---- xxx-black-v1: black-screen self-recovery ----

    private void reloadPlayerManually() {
        playerReloadAttempts = 0;
        playerNotReadyStreak = 0;
        hideRecovery();
        reloadPlayer();
    }

    private void reloadPlayer() {
        if (!ensurePlayerView() || root == null) return;
        hideRecovery();
        setPrivacyOverlayVisible(false);
        webView.setVisibility(View.VISIBLE);
        webView.bringToFront();
        webView.onResume();
        webView.stopLoading();
        clearHistoryAfterLoad = true;
        playerLoaded = true;
        lastProbeVideoTime = -1;
        webView.loadUrl(playerUrl());
        webView.requestFocus();
        schedulePlayerWatchdog();
    }

    private void hideRecovery() {
        if (recoveryView != null) {
            recoveryView.setVisibility(View.GONE);
        }
    }

    private void showRecovery() {
        if (recoveryView == null || root == null) return;
        recoveryView.setVisibility(View.VISIBLE);
        recoveryView.bringToFront();
    }

    private void schedulePlayerWatchdog() {
        if (root == null) return;
        root.removeCallbacks(playerWatchdog);
        root.postDelayed(playerWatchdog, 10_000);
    }

    private void cancelPlayerWatchdog() {
        if (root != null) {
            root.removeCallbacks(playerWatchdog);
        }
        playerNotReadyStreak = 0;
        lastProbeVideoTime = -1;
        hideRecovery();
    }

    /**
     * Probe whether the player page is actually usable:
     * token gate showing, an error message showing, or
     * an active video with frames / advancing time all
     * count as ready (the user sees something and can
     * act). Anything else for two consecutive probes
     * (~20s) auto-reloads, bounded; after that the
     * native reload button appears. Never runs while
     * manga / novel / fullscreen custom view shows.
     */
    private void probePlayerReady() {
        if (!authenticated || !foreground || root == null
                || webView == null || mangaPage >= 1
                || novelOpen || customView != null
                || activity.isFinishing()
                || activity.isDestroyed()) {
            return;
        }
        final WebView view = webView;
        view.evaluateJavascript(
                "(function(){var b=document.body;"
                + "if(!b||b.classList.contains("
                + "'is-auth-pending'))return 'pending';"
                + "var g=document.querySelector('#authGate');"
                + "if(g&&!g.hidden){var gs=getComputedStyle(g);"
                + "if(gs.display!=='none'"
                + "&&gs.visibility!=='hidden')return 'gate';}"
                + "var m=document.querySelector('#message');"
                + "var msg=m&&!m.hidden"
                + "&&m.textContent.trim()?'1':'0';"
                + "var l=document.querySelector('#loader');"
                + "var load=l&&!l.hidden?'1':'0';"
                + "var v=document.querySelector("
                + "'video.is-active');"
                + "if(!v)return 'novideo:'+msg+':'+load;"
                + "return 'video:'+v.readyState+':'"
                + "+v.currentTime+':'+msg+':'+load})()",
                value -> onPlayerProbe(view, value));
        schedulePlayerWatchdog();
    }

    private void onPlayerProbe(WebView view, String raw) {
        if (view != webView || !authenticated
                || !foreground || mangaPage >= 1
                || novelOpen || customView != null) {
            return;
        }
        String state = raw == null ? ""
                : raw.replace("\"", "").trim();
        boolean ready = false;
        String[] stateParts = state.split(":");
        boolean messageShown = stateParts.length >= 2
                && (state.startsWith("novideo:")
                        ? stateParts[1].equals("1")
                        : stateParts.length >= 4
                                && stateParts[3].equals("1"));
        boolean loaderShown = state.endsWith(":1")
                && !messageShown;
        if (state.equals("gate")) {
            ready = true;
        } else if (state.startsWith("video:")) {
            String[] parts = state.split(":");
            try {
                int readyState = Integer.parseInt(parts[1]);
                double time = Double.parseDouble(parts[2]);
                ready = readyState >= 2
                        || (lastProbeVideoTime >= 0
                                && time > lastProbeVideoTime
                                        + 0.1);
                lastProbeVideoTime = time;
            } catch (RuntimeException ignored) {
            }
        }
        if (ready) {
            playerNotReadyStreak = 0;
            playerReloadAttempts = 0;
            hideRecovery();
            return;
        }
        // An error message is visible UI, not black:
        // leave it (swipe / category tap / message tap
        // recover in-page) instead of reload-looping.
        if (messageShown) {
            playerNotReadyStreak = 0;
            return;
        }
        playerNotReadyStreak++;
        // A visible loader means work is in flight
        // (feed fetch, first-video search): give it
        // ~40s before reloading, ~20s otherwise.
        if (playerNotReadyStreak < (loaderShown ? 4 : 2)) {
            return;
        }
        playerNotReadyStreak = 0;
        if (playerReloadAttempts < 2) {
            playerReloadAttempts++;
            reloadPlayer();
        } else {
            showRecovery();
        }
    }

    /** Main-frame load failure: bounded retry, then UI. */
    private void onPlayerLoadError() {
        if (!authenticated || !foreground
                || mangaPage >= 1 || novelOpen) {
            return;
        }
        if (playerReloadAttempts < 2) {
            playerReloadAttempts++;
            if (root != null) {
                root.postDelayed(() -> {
                    if (authenticated && foreground
                            && mangaPage < 1 && !novelOpen) {
                        reloadPlayer();
                    }
                }, 1500);
            }
        } else {
            showRecovery();
        }
    }

    /** Recreate the player view if lock/background freed it. */
    private boolean ensurePlayerView() {
        if (root != null && webView == null) {
            createPlayerView();
        }
        return webView != null;
    }

    /** (Re)create the player WebView under the overlay. */
    private void createPlayerView() {
        webView = new WebView(activity);
        if (timersPaused) {
            // A renderer crash left the global timer pause in
            // place with no instance to lift it; do it now.
            webView.resumeTimers();
            timersPaused = false;
        }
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
        webView.addJavascriptInterface(new NativeBridge(),
                "VideoPlayerNative");
        webView.setWebViewClient(new Client());
        webView.setWebChromeClient(new Chrome());
        // Index 0: always under the privacy overlay (and
        // under any manga / novel view added later).
        root.addView(webView, 0, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
    }

    /**
     * Destroy the player WebView and forget the loaded
     * page: leaving XXX must not keep a video renderer
     * (tens of MB, decoded frames, JS heap) alive behind
     * the other tabs. Re-entry recreates it in attach()
     * and reloads after authentication, which also means
     * playback / filter state resets on every entry --
     * the same fresh start the manga views already had.
     */
    private void destroyPlayerView() {
        if (webView == null) return;
        WebView view = webView;
        webView = null;
        playerLoaded = false;
        clearHistoryAfterLoad = false;
        view.stopLoading();
        view.loadUrl("about:blank");
        view.clearHistory();
        view.clearCache(true);
        if (view.getParent() instanceof ViewGroup) {
            ((ViewGroup) view.getParent()).removeView(view);
        }
        view.destroy();
    }

    private String playerUrl() {
        return DEFAULT_URL;
    }

    static boolean validHttps(String value) {
        if (value == null || value.trim().isEmpty()) return false;
        Uri u = Uri.parse(value.trim());
        return "https".equalsIgnoreCase(u.getScheme())
                && u.getHost() != null && !u.getHost().trim().isEmpty();
    }

    /** Entry gate: biometric / device credential, title only. */
    void authenticate() {
        // xxx-reset-v1: a prompt whose callback never
        // arrived (system cancel without delivery) left
        // authPromptActive set forever and the tab could
        // never prompt again. Reset a stale prompt and
        // issue a fresh one.
        if (authPromptActive
                && System.currentTimeMillis()
                        - authPromptStartedAt > 90_000) {
            authGeneration++;
            authPromptActive = false;
            if (cancellationSignal != null) {
                cancellationSignal.cancel();
                cancellationSignal = null;
            }
        }
        if (!foreground || authPromptActive
                || activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        if (authenticated) {
            // xxx-black-v1: already unlocked but the
            // overlay / view state may have desynced
            // (permanent black). Repair instead of
            // silently returning.
            ensurePlayerView();
            if (mangaPage < 1 && !novelOpen
                    && webView != null) {
                setPrivacyOverlayVisible(false);
                webView.setVisibility(View.VISIBLE);
                webView.onResume();
                if (!playerLoaded) {
                    clearHistoryAfterLoad = true;
                    playerLoaded = true;
                    webView.loadUrl(playerUrl());
                }
                schedulePlayerWatchdog();
            }
            return;
        }
        // Backgrounding destroyed the player view; rebuild
        // it (still unloaded, under the overlay) so the
        // success callback has somewhere to load into,
        // including the manga/novel restore paths that
        // later close back to the player.
        ensurePlayerView();
        setPrivacyOverlayVisible(true);
        authPromptActive = true;
        authPromptStartedAt = System.currentTimeMillis();
        final int generation = ++authGeneration;
        cancellationSignal = new CancellationSignal();
        Executor executor = activity.getMainExecutor();
        BiometricPrompt.Builder b = new BiometricPrompt.Builder(activity)
                .setTitle("認証")
                .setConfirmationRequired(true);
        b.setDeviceCredentialAllowed(true);
        try {
            b.build().authenticate(cancellationSignal, executor,
                    new AuthCallback(generation));
        } catch (RuntimeException e) {
            if (generation == authGeneration) {
                authPromptActive = false;
                cancellationSignal = null;
                host.onXxxAuthCancelled();
            }
        }
    }

    private final class AuthCallback
            extends BiometricPrompt.AuthenticationCallback {
        private final int generation;

        AuthCallback(int generation) {
            this.generation = generation;
        }

        @Override
        public void onAuthenticationSucceeded(
                BiometricPrompt.AuthenticationResult result) {
            // Stale attempt (locked / backgrounded / superseded
            // by a newer prompt while this one was in flight):
            // touch nothing, least of all authenticated, or the
            // tab would unlock without a fresh prompt.
            if (generation != authGeneration
                    || !authPromptActive) {
                return;
            }
            authPromptActive = false;
            cancellationSignal = null;
            // Confirm foreground before unlocking: setting
            // authenticated here and bailing out afterwards left
            // the black overlay up with authenticate() refusing
            // to run again (already authenticated).
            // xxx-reset-v1: rebuild a freed player view
            // instead of giving up, and if unlocking is
            // still impossible leave the tab cleanly --
            // silently returning left a black screen with
            // no prompt and no way back in.
            ensurePlayerView();
            if (!foreground || activity.isFinishing()
                    || activity.isDestroyed()
                    || root == null || webView == null) {
                if (!activity.isFinishing()
                        && !activity.isDestroyed()) {
                    host.onXxxAuthCancelled();
                }
                return;
            }
            authenticated = true;
            host.setXxxOrientation(mangaPage >= 1 || novelOpen
                    ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                    : playerOrientation);
            if (novelOpen) {
                restoreNovelAfterAuth();
            } else if (mangaPage >= 1) {
                restoreMangaAfterAuth();
            } else {
                setPrivacyOverlayVisible(false);
                webView.setVisibility(View.VISIBLE);
                webView.onResume();
                playerReloadAttempts = 0;
                playerNotReadyStreak = 0;
                if (!playerLoaded) {
                    clearHistoryAfterLoad = true;
                    playerLoaded = true;
                    webView.loadUrl(playerUrl());
                } else {
                    // Volume defaults OFF on every entry.
                    muteAndPause();
                }
                webView.requestFocus();
                schedulePlayerWatchdog();
            }
        }

        @Override
        public void onAuthenticationFailed() {
        }

        @Override
        public void onAuthenticationError(int code, CharSequence msg) {
            // Includes the error delivered for our own cancel in
            // lock() / onPause(): that attempt is already
            // invalidated, so it must not clear a newer prompt's
            // state or report a cancellation nobody asked for.
            if (generation != authGeneration
                    || !authPromptActive) {
                return;
            }
            authPromptActive = false;
            cancellationSignal = null;
            if (!authenticated && foreground
                    && !activity.isFinishing()
                    && !activity.isDestroyed()) {
                host.onXxxAuthCancelled();
            }
        }
    }

    private void muteAndPause() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "document.querySelectorAll('video,audio')"
                            + ".forEach(v=>{v.muted=true;v.pause()})",
                    null);
        }
    }

    /** Leaving the tab: lock everything behind the black overlay. */
    void lock() {
        // Invalidate any in-flight prompt first: its success
        // callback may still be delivered after the cancel.
        authGeneration++;
        authenticated = false;
        authPromptActive = false;
        if (cancellationSignal != null) {
            cancellationSignal.cancel();
            cancellationSignal = null;
        }
        hideCustomView();
        cancelPlayerWatchdog();
        playerReloadAttempts = 0;
        // Leaving the tab destroys the player outright:
        // page JS and the bridge die with it (no audio can
        // restart behind other tabs), history is gone, and
        // the renderer memory returns to the process.
        // attach() recreates it on the next entry.
        destroyPlayerView();
        mangaPage = 0;
        destroyMangaView();
        destroyNovel();
        setPrivacyOverlayVisible(true);
        host.setXxxOrientation(
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
    }

    void onPause() {
        // Cover before anything else; return requires re-auth.
        cancelPlayerWatchdog();
        setPrivacyOverlayVisible(true);
        hideCustomView();
        foreground = false;
        // A prompt still in flight must not unlock on return.
        authGeneration++;
        authenticated = false;
        authPromptActive = false;
        if (cancellationSignal != null) {
            cancellationSignal.cancel();
            cancellationSignal = null;
        }
        if (webView != null) {
            muteAndPause();
            webView.onPause();
            // Global to all WebViews in the process; undone by
            // resumeTimers(), which the host calls on every
            // Activity resume regardless of the visible screen.
            webView.pauseTimers();
            timersPaused = true;
        }
        // Backgrounding locks XXX (re-auth on return), so
        // free the player renderer the same way lock()
        // does; authenticate() recreates it on return.
        // Manga / novel stay paused for their restore
        // paths, as before.
        destroyPlayerView();
        if (mangaView != null) {
            mangaView.clearHistory();
            mangaView.onPause();
        }
    }

    /**
     * Undo the global WebView timer pause from onPause(). The
     * host must call this from Activity.onResume() on every
     * screen, not only while XXX is selected: backgrounding in
     * XXX and returning to another tab (auth cancelled, renderer
     * gone) otherwise left every WebView in the app (ニュース /
     * カクヨム included) with frozen timers. Never authenticates
     * or uncovers the player; it only marks the activity
     * foreground again so a later tab entry can prompt.
     */
    void resumeTimers() {
        foreground = true;
        if (!timersPaused) return;
        WebView any = webView != null ? webView : mangaView;
        if (any == null && !activity.isDestroyed()) {
            // Both views are gone (renderer crash) but the
            // global pause is still in effect; any instance
            // can lift it.
            try {
                any = new WebView(activity);
                any.resumeTimers();
                any.destroy();
                timersPaused = false;
            } catch (RuntimeException ignored) {
                // Keep timersPaused: build() retries on the
                // next tab entry.
            }
            return;
        }
        if (any != null) {
            any.resumeTimers();
            timersPaused = false;
        }
    }

    void onResume() {
        foreground = true;
        refreshNativeOrientation();
        resumeTimers();
        if (webView != null) webView.onResume();
        if (mangaView != null) mangaView.onResume();
        if (!authenticated) authenticate();
    }

    void onStop() {
        if (webView != null) webView.clearCache(false);
    }

    void onTrimMemory(boolean foregroundNow) {
        if (!foregroundNow) {
            destroyMangaView();
            // Locked player (other tab / backgrounded):
            // its renderer is the biggest single holder.
            if (!authenticated) destroyPlayerView();
        } else if (webView != null) {
            // Foreground video playback under memory pressure:
            // ask the player page to shed its offscreen preload
            // buffer and stop fetching ahead on the active video.
            // Playback itself continues; the next swipe reloads.
            webView.evaluateJavascript(
                    "window.dispatchEvent(new Event("
                            + "'videoscraper:memory-pressure'))",
                    null);
        }
        if (webView != null) webView.clearCache(false);
        if (mangaView != null) mangaView.clearCache(false);
    }

    /** @return true when the back press was consumed inside XXX. */
    boolean onBackPressed() {
        if (customView != null) {
            hideCustomView();
            return true;
        }
        if (novelOpen && novelViewer != null) {
            if (novelViewer.onBackPressed()) return true;
            closeManga();
            return true;
        }
        if (mangaView != null
                && mangaView.getVisibility() == View.VISIBLE) {
            if (mangaView.canGoBack()) mangaView.goBack();
            else closeManga();
            return true;
        }
        return false;
    }

    void onConfigurationChanged() {
        refreshNativeOrientation();
        if (webView != null) {
            webView.post(() -> {
                if (webView == null) return;
                webView.requestLayout();
                webView.invalidate();
                webView.evaluateJavascript(
                        "window.dispatchEvent(new Event('resize'))", null);
            });
        }
    }

    /** xxx-reset-v1: forget the in-memory XXX session
     *  (auth, manga/novel position, orientation) and free
     *  every XXX view, so the next entry starts fresh. */
    void resetSession() {
        lock();
        playerOrientation =
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        mangaRendererGoneAt = 0;
    }

    /**
     * xxx-reset-v1: erase XXX device state only --
     * player-origin DOM storage (admin token, category
     * choice, playback bags, recent list, pending NG,
     * blocked keys) and its token cookie, manga / novel
     * site DOM storage and cookies, and the novel
     * viewer's SharedPreferences. Other tabs' storage,
     * pairing, mail and news state are untouched. No
     * destination is shown anywhere; this only deletes.
     */
    static void resetDeviceState(Context context) {
        java.util.LinkedHashSet<String> origins =
                new java.util.LinkedHashSet<>();
        origins.add(originOf(DEFAULT_URL));
        for (String url : MANGA_URLS) {
            origins.add(originOf(url));
        }
        for (String url : Routes.novelFallbackOrigins()) {
            origins.add(originOf(url));
        }
        try {
            WebStorage storage = WebStorage.getInstance();
            for (String origin : origins) {
                if (origin != null) {
                    storage.deleteOrigin(origin);
                }
            }
        } catch (RuntimeException ignored) {
        }
        try {
            CookieManager cookies =
                    CookieManager.getInstance();
            // Player origin is shared with the cloud API:
            // expire only the player's token cookie there.
            expireCookie(cookies, DEFAULT_URL,
                    "video_scraper_admin_token");
            for (String url : MANGA_URLS) {
                expireAllCookies(cookies, url);
            }
            for (String url
                    : Routes.novelFallbackOrigins()) {
                expireAllCookies(cookies, url);
            }
            cookies.flush();
        } catch (RuntimeException ignored) {
        }
        NovelViewer.resetStoredState(context);
        clearDomStorage(context, origins);
    }

    /**
     * xxx-reset-token-v1: WebStorage.deleteOrigin() does
     * not clear localStorage (AppCache / WebSQL /
     * IndexedDB only), so the player's localStorage
     * admin token survived the reset and no re-entry
     * was asked. Clear each XXX origin's DOM storage
     * from JS in a throwaway WebView whose blank page
     * carries that origin as its base URL; other tabs'
     * storage is untouched. The views are never shown
     * and destroy themselves once cleared.
     */
    private static void clearDomStorage(Context context,
            java.util.Collection<String> origins) {
        for (String origin : origins) {
            if (origin == null) continue;
            try {
                WebView view = new WebView(context);
                WebSettings settings = view.getSettings();
                settings.setJavaScriptEnabled(true);
                settings.setDomStorageEnabled(true);
                view.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(
                            WebView finished, String url) {
                        finished.evaluateJavascript(
                                "try{localStorage.clear();"
                                        + "sessionStorage.clear()"
                                        + "}catch(e){}",
                                value -> {
                                    finished.stopLoading();
                                    finished.destroy();
                                });
                    }
                });
                view.loadDataWithBaseURL(origin + "/",
                        "<html></html>", "text/html",
                        "utf-8", null);
            } catch (RuntimeException ignored) {
            }
        }
    }

    private static String originOf(String url) {
        try {
            Uri uri = Uri.parse(url);
            if (uri.getScheme() == null
                    || uri.getHost() == null) {
                return null;
            }
            return uri.getScheme() + "://" + uri.getHost()
                    + (uri.getPort() >= 0
                            ? ":" + uri.getPort() : "");
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static void expireCookie(CookieManager cookies,
            String url, String name) {
        String host = Uri.parse(url).getHost();
        if (host == null || name == null
                || name.trim().isEmpty()) {
            return;
        }
        String expired = name.trim()
                + "=; Path=/; Max-Age=0; Secure";
        cookies.setCookie(url, expired);
        cookies.setCookie(url,
                expired + "; Domain=" + host);
    }

    private static void expireAllCookies(
            CookieManager cookies, String url) {
        String header = cookies.getCookie(url);
        if (header == null) return;
        for (String part : header.split(";")) {
            int eq = part.indexOf('=');
            if (eq > 0) {
                expireCookie(cookies, url,
                        part.substring(0, eq));
            }
        }
    }

    void destroy() {
        authGeneration++;
        authenticated = false;
        authPromptActive = false;
        if (cancellationSignal != null) {
            cancellationSignal.cancel();
            cancellationSignal = null;
        }
        cancelPlayerWatchdog();
        // Never leave the process-wide timer pause behind.
        resumeTimers();
        foreground = false;
        hideCustomView();
        destroyPlayerView();
        destroyMangaView();
        destroyNovel();
    }

    // ---- Manga (漫画1-4), one WebView at a time ----

    private WebView createMangaView(int page) {
        WebView view = new WebView(activity);
        view.setBackgroundColor(0xff111111);
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        // No disk cache: browsing traces must not outlive
        // the tab. Cookies/DOM storage stay for site login
        // state the reader itself manages.
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(false);
        s.setSaveFormData(false);
        s.setSupportMultipleWindows(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSafeBrowsingEnabled(true);
        CookieManager.getInstance()
                .setAcceptThirdPartyCookies(view, false);
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView v,
                    int newProgress) {
                if (v == mangaView) {
                    updateMangaProgress(newProgress);
                }
            }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v,
                    WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                return !isMangaNavigation(page,
                        request.getUrl().toString());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v,
                    String url) {
                return !isMangaNavigation(page, url);
            }

            @Override
            public void onPageStarted(WebView v, String url,
                    android.graphics.Bitmap favicon) {
                // POST navigations never reach
                // shouldOverrideUrlLoading; stop them here.
                if (!isMangaNavigation(page, url)) {
                    v.stopLoading();
                    v.loadUrl("about:blank");
                    return;
                }
                if (v == mangaView) {
                    updateMangaProgress(0);
                    bringMangaTabBarToFront();
                }
            }

            @Override
            public void onPageCommitVisible(WebView v,
                    String url) {
                v.evaluateJavascript(MANGA_CLEAN_JS, null);
                if (page == 1) {
                    v.evaluateJavascript(MANGA_INJECT_JS, null);
                }
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (v == mangaView) {
                    updateMangaProgress(100);
                    bringMangaTabBarToFront();
                }
                v.evaluateJavascript(MANGA_CLEAN_JS, null);
                if (page == 1) {
                    v.evaluateJavascript(MANGA_INJECT_JS, null);
                }
                if (page == 2) {
                    mangaGuardArmed = true;
                    v.evaluateJavascript(MANGA2_GUARD_JS, null);
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView v,
                    RenderProcessGoneDetail detail) {
                if (v == mangaView) {
                    long now = System.currentTimeMillis();
                    int target = mangaPage;
                    destroyMangaView();
                    if (target >= 1
                            && now - mangaRendererGoneAt > 10000) {
                        mangaRendererGoneAt = now;
                        // Post through the activity, not the
                        // just-destroyed (and detached) manga
                        // view: View.post on it never runs, so
                        // the re-show silently never happened.
                        // Re-check state when it runs in case
                        // the user locked / closed manga /
                        // opened another page meanwhile.
                        activity.runOnUiThread(() -> {
                            if (mangaPage == target
                                    && mangaView == null
                                    && authenticated
                                    && foreground) {
                                showManga(target);
                            }
                        });
                    } else {
                        mangaPage = 0;
                        host.setXxxOrientation(playerOrientation);
                        if (webView != null) {
                            webView.requestFocus();
                        }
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
        if (host == null || page < 1 || page > MANGA_HOSTS.length) {
            return false;
        }
        host = host.toLowerCase(Locale.ROOT);
        String allowed = MANGA_HOSTS[page - 1];
        return host.equals(allowed) || host.endsWith("." + allowed);
    }

    private void showManga(int page) {
        if (!authenticated || activity.isFinishing()
                || activity.isDestroyed()) return;
        cancelPlayerWatchdog();
        muteAndPause();
        destroyNovel();
        host.setXxxOrientation(
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        destroyMangaView();
        mangaPage = page;
        mangaGuardArmed = false;
        mangaView = createMangaView(page);
        root.addView(mangaView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        mangaProgressBar = new ProgressBar(activity, null,
                android.R.attr.progressBarStyleHorizontal);
        mangaProgressBar.setMax(100);
        mangaProgressBar.setProgress(0);
        mangaProgressBar.setProgressTintList(
                ColorStateList.valueOf(0xff42a5f5));
        mangaProgressBar.setProgressBackgroundTintList(
                ColorStateList.valueOf(0x55333333));
        FrameLayout.LayoutParams progressLp =
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        dp(3));
        progressLp.gravity = Gravity.TOP;
        root.addView(mangaProgressBar, progressLp);
        mangaProgressBar.bringToFront();
        mangaView.loadUrl(MANGA_URLS[page - 1]);
        mangaView.setVisibility(View.VISIBLE);
        mangaView.bringToFront();
        // The loading bar sits on the very top edge, above
        // the manga surface it reports on.
        mangaProgressBar.bringToFront();
        showMangaTabBar(page);
        setPrivacyOverlayVisible(false);
        mangaView.requestFocus();
    }

    private void showMangaTabBar(int currentPage) {
        removeMangaTabBar();
        LinearLayout bar = new LinearLayout(activity);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setBackgroundColor(0x99111111);
        // Stay above the manga WebView surface even while it
        // is still loading / repainting underneath.
        bar.setElevation(dp(8));
        int pad = dp(2);
        bar.setPadding(pad, pad, pad, pad);
        // Mirrors the player filter menu without NG (hidden on manga).
        String[] labels = {"縦", "横", "旧縦", "旧横", "ア",
                "漫1", "漫2", "漫3", "漫4", "小説"};
        for (int i = 0; i < labels.length; i++) {
            final int index = i;
            TextView tab = new TextView(activity);
            tab.setText(labels[i]);
            tab.setTextSize(12);
            tab.setGravity(Gravity.CENTER);
            // Full-size tap targets: at the old ~20dp height a
            // tap on 小説 easily missed and landed on the
            // manga page instead (漫画1 turns the page on a
            // right-edge tap, so the button looked dead).
            tab.setMinWidth(dp(36));
            tab.setMinHeight(dp(44));
            tab.setPadding(dp(6), dp(10), dp(6), dp(10));
            boolean current = index >= 5 && index - 4 == currentPage;
            tab.setTextColor(current ? 0xddffffff : 0xaacccccc);
            tab.setBackgroundColor(current ? 0x992563eb : 0x00000000);
            tab.setClickable(true);
            tab.setFocusable(true);
            tab.setOnClickListener(v -> {
                scheduleMangaTabBarHide();
                onMangaTabSelected(index);
            });
            bar.addView(tab, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.BOTTOM | Gravity.END;
        lp.setMargins(dp(6), dp(6), dp(6), dp(10));
        mangaTabBar = bar;
        root.addView(bar, lp);
        bar.bringToFront();
        TextView handle = new TextView(activity);
        handle.setText("≡");
        handle.setTextSize(14);
        handle.setGravity(Gravity.CENTER);
        handle.setTextColor(0xccffffff);
        handle.setBackgroundColor(0x88111111);
        handle.setElevation(dp(8));
        handle.setMinWidth(dp(44));
        handle.setMinHeight(dp(44));
        handle.setPadding(dp(10), dp(10), dp(10), dp(10));
        handle.setClickable(true);
        handle.setFocusable(true);
        handle.setVisibility(View.GONE);
        handle.setOnClickListener(v -> revealMangaTabBar());
        FrameLayout.LayoutParams hp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        hp.gravity = Gravity.BOTTOM | Gravity.END;
        hp.setMargins(dp(6), dp(6), dp(6), dp(10));
        mangaTabHandle = handle;
        root.addView(handle, hp);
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
        if (mangaTabHandle != null) {
            mangaTabHandle.setVisibility(View.GONE);
        }
        mangaTabBar.animate().cancel();
        mangaTabBar.setAlpha(1f);
        mangaTabBar.setVisibility(View.VISIBLE);
        mangaTabBar.bringToFront();
        scheduleMangaTabBarHide();
    }

    private void updateMangaProgress(int progress) {
        if (mangaProgressBar == null) return;
        if (progress >= 100) {
            mangaProgressBar.setVisibility(View.GONE);
            return;
        }
        mangaProgressBar.setProgress(Math.max(0, progress));
        mangaProgressBar.setVisibility(View.VISIBLE);
        mangaProgressBar.bringToFront();
    }

    private void bringMangaTabBarToFront() {
        if (mangaProgressBar != null
                && mangaProgressBar.getVisibility()
                        == View.VISIBLE) {
            mangaProgressBar.bringToFront();
        }
        if (mangaTabBar != null
                && mangaTabBar.getVisibility() == View.VISIBLE) {
            mangaTabBar.bringToFront();
        } else if (mangaTabHandle != null
                && mangaTabHandle.getVisibility() == View.VISIBLE) {
            mangaTabHandle.bringToFront();
        }
    }

    private void restoreMangaAfterAuth() {
        if (mangaPage < 1) return;
        if (mangaView == null) {
            showManga(mangaPage);
            return;
        }
        host.setXxxOrientation(
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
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
                ((ViewGroup) mangaTabBar.getParent())
                        .removeView(mangaTabBar);
            }
            mangaTabBar = null;
        }
        if (mangaTabHandle != null) {
            if (mangaTabHandle.getParent() instanceof ViewGroup) {
                ((ViewGroup) mangaTabHandle.getParent())
                        .removeView(mangaTabHandle);
            }
            mangaTabHandle = null;
        }
    }

    private int dp(int value) {
        return Math.round(value
                * activity.getResources().getDisplayMetrics().density);
    }

    private void onMangaTabSelected(int index) {
        // manga4-v1: 小説 moved one slot right.
        if (index == 9) {
            boolean novelVisible = novelOpen && novelViewer != null
                    && novelViewer.root().getVisibility()
                            == View.VISIBLE
                    && novelViewer.root().getParent() != null;
            if (!novelVisible) showNovel();
            else revealMangaTabBar();
            return;
        }
        if (index >= 5) {
            if (index - 4 != mangaPage || mangaView == null
                    || novelOpen) {
                showManga(index - 4);
            } else {
                revealMangaTabBar();
            }
            return;
        }
        playerOrientation = index == 0 || index == 2
                ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                : ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE;
        closeManga();
        if (webView == null) return;
        String orientation = index == 0 ? "vertical"
                : index == 1 ? "horizontal"
                : index == 2 ? "vertical-past"
                : index == 3 ? "horizontal-past" : "anime";
        host.setXxxOrientation(playerOrientation);
        webView.evaluateJavascript(
                "document.querySelector('[data-orientation=\""
                        + orientation + "\"]')?.click()", null);
    }

    private void closeManga() {
        mangaPage = 0;
        destroyMangaView();
        destroyNovel();
        host.setXxxOrientation(playerOrientation);
        setPrivacyOverlayVisible(false);
        // The player may have been freed while manga /
        // novel was open (background lock, then re-auth
        // restored manga first): rebuild and load it
        // instead of showing a blank view.
        if (ensurePlayerView()) {
            webView.setVisibility(View.VISIBLE);
            webView.bringToFront();
            if (authenticated && !playerLoaded) {
                clearHistoryAfterLoad = true;
                playerLoaded = true;
                webView.loadUrl(playerUrl());
            }
            webView.requestFocus();
            if (authenticated) schedulePlayerWatchdog();
        }
    }

    private void destroyMangaView() {
        removeMangaTabBar();
        if (mangaProgressBar != null) {
            if (mangaProgressBar.getParent()
                    instanceof ViewGroup) {
                ((ViewGroup) mangaProgressBar.getParent())
                        .removeView(mangaProgressBar);
            }
            mangaProgressBar = null;
        }
        if (mangaView == null) return;
        WebView view = mangaView;
        mangaView = null;
        view.stopLoading();
        view.loadUrl("about:blank");
        view.clearHistory();
        view.clearCache(true);
        if (view.getParent() instanceof ViewGroup) {
            ((ViewGroup) view.getParent()).removeView(view);
        }
        view.destroy();
    }

    // ---- 小説 (ノクターンノベルズ) native viewer ----

    private void showNovel() {
        if (!authenticated || activity.isFinishing()
                || activity.isDestroyed()) return;
        cancelPlayerWatchdog();
        muteAndPause();
        host.setXxxOrientation(
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        destroyMangaView();
        mangaPage = 0;
        destroyNovel();
        novelViewer = new NovelViewer(activity);
        novelOpen = true;
        novelViewer.root().setVisibility(View.VISIBLE);
        root.addView(novelViewer.root(), new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        novelViewer.root().bringToFront();
        showMangaTabBar(5);
        bringMangaTabBarToFront();
        setPrivacyOverlayVisible(false);
        novelViewer.show();
    }

    private void restoreNovelAfterAuth() {
        if (novelViewer == null) {
            showNovel();
            return;
        }
        host.setXxxOrientation(
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        novelViewer.root().setVisibility(View.VISIBLE);
        novelViewer.root().bringToFront();
        if (mangaTabBar == null) showMangaTabBar(5);
        else revealMangaTabBar();
        setPrivacyOverlayVisible(false);
    }

    private void destroyNovel() {
        novelOpen = false;
        if (novelViewer == null) return;
        NovelViewer viewer = novelViewer;
        novelViewer = null;
        viewer.destroy();
        if (viewer.root().getParent() instanceof ViewGroup) {
            ((ViewGroup) viewer.root().getParent())
                    .removeView(viewer.root());
        }
    }

    private void setPrivacyOverlayVisible(boolean visible) {
        if (privacyOverlay == null) return;
        privacyOverlay.setVisibility(
                visible ? View.VISIBLE : View.GONE);
        if (visible) privacyOverlay.bringToFront();
    }

    private boolean isAllowedNavigation(String value) {
        if ("about:blank".equalsIgnoreCase(value)) return true;
        if (!validHttps(value)) return false;
        Uri target = Uri.parse(value);
        Uri base = Uri.parse(playerUrl());
        String th = target.getHost();
        String bh = base.getHost();
        if (th == null || bh == null || !th.toLowerCase(Locale.ROOT)
                .equals(bh.toLowerCase(Locale.ROOT))) return false;
        int tp = target.getPort() < 0 ? 443 : target.getPort();
        int bp = base.getPort() < 0 ? 443 : base.getPort();
        return tp == bp;
    }

    private void showCustomView(View view,
            WebChromeClient.CustomViewCallback callback) {
        if (customView != null) {
            callback.onCustomViewHidden();
            return;
        }
        customView = view;
        customViewCallback = callback;
        view.setBackgroundColor(0xff000000);
        root.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setVisibility(View.INVISIBLE);
    }

    private void hideCustomView() {
        if (customView == null) return;
        if (customView.getParent() instanceof ViewGroup) {
            ((ViewGroup) customView.getParent()).removeView(customView);
        }
        customView = null;
        if (webView != null) webView.setVisibility(View.VISIBLE);
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
    }

    private void refreshNativeOrientation() {
        int rotation = activity.getWindowManager()
                .getDefaultDisplay().getRotation();
        displayRotationDegrees = rotation == Surface.ROTATION_90 ? 90
                : rotation == Surface.ROTATION_180 ? 180
                : rotation == Surface.ROTATION_270 ? 270 : 0;
        landscape = displayRotationDegrees == 90
                || displayRotationDegrees == 270;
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

        // The bridge is reachable from every frame, so
        // actions re-check authentication + foreground
        // instead of trusting the calling page.
        private boolean bridgeAllowed() {
            return authenticated && foreground;
        }

        @JavascriptInterface
        public void openManga() {
            if (!bridgeAllowed()) return;
            activity.runOnUiThread(() -> showManga(1));
        }

        @JavascriptInterface
        public void openMangaPage(int page) {
            if (!bridgeAllowed()) return;
            int target = page < 1 || page > MANGA_URLS.length ? 1 : page;
            activity.runOnUiThread(() -> showManga(target));
        }

        @JavascriptInterface
        public void openNovel() {
            if (!bridgeAllowed()) return;
            activity.runOnUiThread(() -> showNovel());
        }

        @JavascriptInterface
        public void lockOrientation(String orientation) {
            if (!bridgeAllowed()) return;
            int requested = "landscape".equals(orientation)
                    ? ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                    : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
            playerOrientation = requested;
            activity.runOnUiThread(() -> {
                if (bridgeAllowed()
                        && !activity.isFinishing() && !activity.isDestroyed()
                        && mangaView == null) {
                    host.setXxxOrientation(requested);
                }
            });
        }
    }

    private final class Client extends WebViewClient {
        // lan-sync-v1: at home, the feed list comes from
        // the tablet bridge over the LAN (HMAC verified,
        // same {items,nextCursor} shape, same category /
        // resolution filtering bridge-side); video bodies
        // still stream from their external hosts. Any
        // failure returns null and the cloud route runs
        // exactly as before. Nothing is logged, cached
        // on disk, or shown outside the player.
        @Override
        public WebResourceResponse shouldInterceptRequest(
                WebView view, WebResourceRequest request) {
            try {
                if (!authenticated || !foreground
                        || !"GET".equals(request.getMethod())) {
                    return null;
                }
                Uri url = request.getUrl();
                if (!"/api/videos".equals(url.getPath())) {
                    return null;
                }
                String host = url.getHost();
                String baseHost = Uri.parse(playerUrl())
                        .getHost();
                if (host == null || baseHost == null
                        || !host.equalsIgnoreCase(baseHost)) {
                    return null;
                }
                String orientation = url.getQueryParameter(
                        "orientation");
                if (orientation == null) orientation = "both";
                switch (orientation) {
                    case "both": case "vertical":
                    case "horizontal": case "anime":
                    case "vertical-past":
                    case "horizontal-past":
                        break;
                    default:
                        return null;
                }
                byte[] body = LocalDirect.get(activity,
                        "/v1/xxx/feed?orientation="
                                + orientation,
                        4 * 1024 * 1024, 4000);
                JSONObject parsed = new JSONObject(
                        new String(body,
                                java.nio.charset
                                        .StandardCharsets
                                        .UTF_8));
                // xxx-reset-v1: an empty/invalid LAN body
                // must fall back to cloud, not be served
                // as a valid empty feed that stops the
                // player with "not found".
                org.json.JSONArray items =
                        parsed.optJSONArray("items");
                if (items == null || items.length() == 0) {
                    return null;
                }
                java.util.Map<String, String> headers =
                        new java.util.HashMap<>();
                headers.put("Cache-Control",
                        "private, no-store");
                return new WebResourceResponse(
                        "application/json", "utf-8", 200,
                        "OK", headers,
                        new java.io.ByteArrayInputStream(
                                body));
            } catch (Exception e) {
                return null;
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view,
                WebResourceRequest request) {
            return !isAllowedNavigation(request.getUrl().toString());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view,
                String url) {
            return !isAllowedNavigation(url);
        }

        @Override
        public void onPageStarted(WebView view, String url,
                android.graphics.Bitmap favicon) {
            // POST navigations bypass shouldOverrideUrlLoading;
            // the bridge must never end up on a foreign origin.
            if (!isAllowedNavigation(url)) {
                view.stopLoading();
                view.loadUrl("about:blank");
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (clearHistoryAfterLoad) {
                view.clearHistory();
                clearHistoryAfterLoad = false;
            }
            onConfigurationChanged();
        }

        // xxx-black-v1: a failed main-frame load used to
        // strand the tab on the black WebView background
        // with playerLoaded already true. Retry bounded,
        // then show the native reload button.
        @Override
        public void onReceivedError(WebView view,
                WebResourceRequest request,
                android.webkit.WebResourceError error) {
            if (request != null && request.isForMainFrame()
                    && !"about:blank".equals(
                            String.valueOf(request.getUrl()))) {
                onPlayerLoadError();
            }
        }

        @Override
        public void onReceivedHttpError(WebView view,
                WebResourceRequest request,
                WebResourceResponse response) {
            if (request != null && request.isForMainFrame()
                    && response != null
                    && response.getStatusCode() >= 400) {
                onPlayerLoadError();
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view,
                RenderProcessGoneDetail detail) {
            // Invalidate any in-flight prompt and drop every
            // view hanging off the old root, so the rebuild on
            // next entry starts clean and locked. timersPaused
            // is kept: build() lifts the global pause then.
            authGeneration++;
            authenticated = false;
            authPromptActive = false;
            if (cancellationSignal != null) {
                cancellationSignal.cancel();
                cancellationSignal = null;
            }
            hideCustomView();
            destroyMangaView();
            destroyNovel();
            mangaPage = 0;
            if (view != null) {
                if (view.getParent() instanceof ViewGroup) {
                    ((ViewGroup) view.getParent())
                            .removeView(view);
                }
                view.destroy();
            }
            if (webView == view) webView = null;
            cancelPlayerWatchdog();
            privacyOverlay = null;
            recoveryView = null;
            playerLoaded = false;
            root = null;
            // Rebuild on next entry; leave the tab now.
            host.onXxxAuthCancelled();
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public void onShowCustomView(View view,
                CustomViewCallback callback) {
            showCustomView(view, callback);
        }

        @Override
        public void onHideCustomView() {
            hideCustomView();
        }
    }
}
