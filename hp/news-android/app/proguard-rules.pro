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
-keep class com.tarematsu.news.ApkProvider { *; }
-keep class com.tarematsu.news.RefreshJobService { *; }
-keep class com.tarematsu.news.MailIdleService { *; }
-keep class com.tarematsu.news.BootReceiver { *; }
# XXX WebView JS bridge: called from JavaScript by name
# (isLandscape / getDisplayRotationDegrees /
# usesPortraitFixedTouchAxes / openManga /
# openMangaPage / openNovel / lockOrientation).
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
# Enum values()/valueOf(String) are looked up by name
# (KakuyomuViewer.Page state restore).
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}
