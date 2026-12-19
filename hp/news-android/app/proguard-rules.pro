# R8 keep rules for the manual publish pipeline
# (publish-update.sh). No obfuscation: stack traces stay
# readable and the saving is nearly the same.
-dontobfuscate
# AndroidManifest components are instantiated by the
# framework by name.
-keep class com.tarematsu.news.MainActivity { *; }
-keep class com.tarematsu.news.MailNotificationActivity { *; }
-keep class com.tarematsu.news.ApkProvider { *; }
-keep class com.tarematsu.news.RefreshJobService { *; }
-keep class com.tarematsu.news.MailIdleService { *; }
-keep class com.tarematsu.news.BootReceiver { *; }
# XXX WebView JS bridge: called from JavaScript by name.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
