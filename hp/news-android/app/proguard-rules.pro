# R8 keep rules for the manual publish pipeline
# (publish-update.sh). Obfuscation is on: measured
# 2026-12-20 at dex 490,668 -> 471,148 bytes (-4.0%,
# ~7.2KB after deflate), which is also the self-update
# download. The cost is unreadable stack traces (the
# manual pipeline emits no mapping file). Everything
# reached by name is kept below; the codebase has no
# reflection, Serializable or name-based component
# lookup (ComponentName uses Class objects, the one
# getIdentifier call is for an android resource, and
# ObjectAnimator "rotation" is a framework property).
# AndroidManifest components are instantiated by the
# framework by name.
-keep class com.tarematsu.news.MainActivity { *; }
-keep class com.tarematsu.news.MailNotificationActivity { *; }
# Felis notification trampoline + RemoteInput reply
# activity: added 1.8.212/1.8.234 without keep rules, so
# R8 renamed them in the dex while the manifest still
# named them -- the framework could not instantiate
# either, and notification reply (and tap) silently did
# nothing on device through 1.8.236 (2026-12-25 report;
# cloud reply queue held zero notif- posts). The publish
# script now gates on every manifest component name
# surviving in the dex.
-keep class com.tarematsu.news.FelisNotificationActivity { *; }
-keep class com.tarematsu.news.FelisReplyActivity { *; }
-keep class com.tarematsu.news.ApkProvider { *; }
-keep class com.tarematsu.news.RefreshJobService { *; }
-keep class com.tarematsu.news.MailIdleService { *; }
-keep class com.tarematsu.news.BootReceiver { *; }
# ニュース widget provider: instantiated by the
# framework by name from the manifest.
-keep class com.tarematsu.news.NewsWidgetProvider { *; }
-keep class com.tarematsu.news.ClockWidgetProvider { *; }
# XXX WebView JS bridge: called from JavaScript by name
# (isLandscape / getDisplayRotationDegrees /
# usesPortraitFixedTouchAxes / openManga /
# openMangaPage / openNovel / lockOrientation).
# Keeping the method names is NOT enough: WebView only
# exposes methods carrying the @JavascriptInterface
# annotation at runtime, and R8 strips runtime
# annotations unless the attribute is kept. Without
# -keepattributes the bridge object exists in JS but
# has no methods, so manga / novel / orientation lock
# silently die (1.8.130-1.8.148 regression).
-keepattributes RuntimeVisibleAnnotations
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
# Enum values()/valueOf(String) are looked up by name
# (KakuyomuViewer.Page state restore); keep the
# constant names too so name()/valueOf() round-trips
# survive obfuscation.
-keepclassmembers enum * {
    <fields>;
    public static **[] values();
    public static ** valueOf(java.lang.String);
}
