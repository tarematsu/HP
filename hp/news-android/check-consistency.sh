#!/bin/bash
# Static consistency checks for the kurashi app
# (2026-12-25 bug check: script repeatable checks,
# report result lines only). Exits non-zero on a
# known-bad pattern so publish can gate on it.
set -uo pipefail
cd "$(dirname "$0")"
src=app/src/main/java/com/tarematsu/news
fail=0
check() { # label, grep-pattern, file, want: present|absent
  local hits
  hits=$(grep -c "$2" "$src/$3" 2>/dev/null || true)
  hits=${hits:-0}
  if [ "$4" = present ] && [ "$hits" -eq 0 ]; then
    echo "FAIL $1: missing in $3"; fail=1
  elif [ "$4" = absent ] && [ "$hits" -gt 0 ]; then
    echo "FAIL $1: $hits hit(s) in $3"; fail=1
  else
    echo "ok   $1"
  fi
}
# Long-press copy dies if bubbles are not touch-focusable
# or LinkMovementMethod eats the touch (1.8.233 bug).
# Muse app handoff button (2026-12-26): secure-card /
# browser scenes open the Muse app from the bubble.
# Attachment order/resolution (2026-12-26): segments in
# appearance order, 2048px decode, ref-preserving merge.
# TTS queue wedge: player must be rooted + watchdog.
# lan-home-v1: LAN update + appliance control stay
# signed, home-gated and confirmation-guarded.
check "lan signed client" "X-Felis-Sig" LanDirect.java present
check "lan home gate" "homeWifi" LanDirect.java present
check "lan update route" "/v1/home/update/manifest" AppUpdater.java present
check "home panel" "homeControlPanel" MainActivity.java present
check "home confirm dialog" "confirmHomeAction" MainActivity.java present
# myhome-v1: read-only LAN and paired cloud home status.
check "myhome tab" "MyHomeViewer.SOURCE" MainActivity.java present
check "myhome cloud route" '"/v1/myhome"' MyHomeViewer.java present
check "myhome polling stops" "myhome-poll-stop-v1" MyHomeViewer.java present
check "myhome motion last detection" "myhome-motion-last-v1" MyHomeViewer.java present
check "rooted voice player" "static MediaPlayer currentPlayer" FelisInbox.java present
check "voice watchdog" "postDelayed(done" FelisInbox.java present
# Read-aloud volume = device media volume (2026-12-25):
# always USAGE_MEDIA, no notification/alarm reroute when
# media is muted; a configured relative offset may adjust
# player gain without changing the media stream itself.
check "voice media usage" "USAGE_MEDIA" FelisInbox.java present
check "no audible reroute" "audibleUsage" FelisInbox.java absent
check "no notification usage voice" "USAGE_NOTIFICATION" FelisInbox.java absent
check "no alarm usage voice" "USAGE_ALARM" FelisInbox.java absent
check "voice offset volume control" \
  "player.setVolume(voiceOffsetGain(offset)" FelisInbox.java present
check "voice loudness enhancement" \
  "new LoudnessEnhancer(" FelisInbox.java present
# Latest-wins voice (2026-12-25): new message abandons
# the playing clip instead of queueing behind it.
check "voice interrupt" "interruptVoice" FelisInbox.java present
# Irodori only (2026-12-31 user request, irodori-only-v1):
# no platform TTS and no stored-clip voice route anywhere
# in read-aloud; missing/failed synthesis is a silent skip,
# streaming chunks included. These gates keep a parallel
# publish from resurrecting the deleted route.
check "irodori-only no clip download" "downloadAudio" FelisInbox.java absent
check "irodori-only no clip play" "playAudio" FelisInbox.java absent
check "irodori-only no audio_b64" "audio_b64" FelisInbox.java absent
check "irodori-only plain prompt" "plainPrompt" IrodoriTts.java present
# irodori-voice-v1: engine voice output must end in .gguf;
# voice.gguf.part was rejected before model load.
check "irodori voice tmp gguf" "voice-h7n5b.part.gguf" IrodoriTts.java present
check "irodori voice no part suffix" "voice.gguf.part" IrodoriTts.java absent
# irodori-rich-v1: intensity must reach synthesis.
check "irodori rich caption" "effectiveCaption" IrodoriTts.java present
check "irodori rich speed" "effectiveSpeed" IrodoriTts.java present
# irodori-h7n5b-v1: adopted reference voice cache filename.
check "irodori H7n5b voice cache" "voice-h7n5b.gguf" IrodoriTts.java present
# irodori-cpu-apk-v1: manual publish pipeline must pack
# jniLibs and gate the signed APK, or the engine silently
# never reaches the device again.
for needle in 'lib/arm64-v8a/libirodori.so' 'ZIP_STORED' \
    'jniLibs' 'apk gate: libirodori.so'; do
  if grep -qF "$needle" publish-update.sh; then
    echo "ok   irodori apk pack: $needle"
  else
    echo "FAIL irodori apk pack: $needle missing in publish-update.sh"
    fail=1
  fi
done
check "no platform tts import" "android.speech.tts" FelisInbox.java absent
check "no platform tts class" "TextToSpeech" FelisInbox.java absent
check "no platform tts queue" "QUEUE_FLUSH|QUEUE_ADD" FelisInbox.java absent
# Streaming voice (2026-12-25): sentence chunks play in
# idx order during generation and merge into the final.
check "voice stream chunks" "handleVoiceChunk" FelisInbox.java present
check "voice stream order" "streamDrainOrder" FelisInbox.java present
check "voice stream merge" "mergeStreamedVoice" FelisInbox.java present
check "voice stream vafter" "vafter" FelisInbox.java present
# Notification taps go through non-exported trampolines.
check "felis trampoline" "FelisNotificationActivity" FelisInbox.java present
check "no openMuse extra trust" "EXTRA_OPEN_MUSE, true" FelisInbox.java absent
# Notification reply path (2026-12-25: reply dead through
# 1.8.236 because R8 renamed FelisReplyActivity /
# FelisNotificationActivity -- no keep rules -- while the
# manifest still named them; cloud queue had zero notif-
# posts). Every manifest component needs a keep rule;
# publish-update.sh also gates on the names in the dex.
for component in $(grep -oP 'android:name="\.\K[A-Za-z0-9_]+' \
    app/src/main/AndroidManifest.xml | sort -u); do
  if grep -q "^-keep class com.tarematsu.news.$component " \
      app/proguard-rules.pro; then
    echo "ok   keep rule $component"
  else
    echo "FAIL keep rule $component: missing in proguard-rules.pro"
    fail=1
  fi
done
# Audio attachments (2026-12-25: mp3 samples had no
# player in the tab) must parse as audio and render a
# play button wired to the player.
# Crash visibility (2026-12-25 abnormal exit): handler
# installed at every entry point, settings shows it.
check "crash handler main" "CrashLog.install" MainActivity.java present
check "crash handler service" "CrashLog.install" MailIdleService.java present
check "crash shown in settings" "直近の異常終了" MainActivity.java present
check "crash commit not apply" ".commit()" CrashLog.java present
# Notification tap must reach the Felis tab at once:
# singleTask Main + NEW_TASK trampoline, onResume
# consumes a tap that missed onNewIntent, and the tab
# renders the latest slice before the full history.
check "main singleTask" "singleTask" ../../../../AndroidManifest.xml present
check "trampoline new task" "FLAG_ACTIVITY_NEW_TASK" FelisNotificationActivity.java present
check "resume consumes felis tap" "FelisNotificationActivity.consumePending" MainActivity.java present
# Matcher StringBuilder overloads are API 34+ and
# legal since minSdk 34 (2026-12-28); the old
# StringBuffer-only check is retired. The API-level
# gate below still catches API 35+ calls.
echo "ok   matcher stringbuilder (minSdk 34)"
# History 200/side needs a read cap that fits it.
# API-level gate (2026-12-25): no unguarded call to an
# API newer than minSdk. Compiles the app the same way
# publish-update.sh does and checks every bytecode
# reference against the SDK api-versions database.
# Self-test first: an unguarded API 35 call must be
# caught at minSdk 34, or the gate is blind.
SDK="${ANDROID_SDK:-$HOME/workspace/tools/android-sdk}"
BT="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
export JAVA_HOME="${JAVA_HOME:-$HOME/workspace/tools/jdk-17.0.21.1+2}"
export PATH="$JAVA_HOME/bin:$BT:$PATH"
API_WORK=$(mktemp -d)
trap 'rm -rf "$API_WORK"' EXIT
mkdir -p "$API_WORK/selftest"
cat > "$API_WORK/selftest/Api35Probe.java" <<'EOF'
import android.view.View;
class Api35Probe {
    void run(View view) {
        // View.setRequestedFrameRate is API 35+.
        view.setRequestedFrameRate(120f);
    }
}
EOF
javac -cp "$ANDROID_JAR" -d "$API_WORK/selftest" \
  "$API_WORK/selftest/Api35Probe.java" 2>/dev/null
if python3 check-api-level.py "$API_WORK/selftest" \
    --min-sdk 34 \
    --api-versions "$SDK/platforms/android-35/data/api-versions.xml" \
    --javap "$JAVA_HOME/bin/javap" > /dev/null 2>&1; then
  echo "FAIL api-level self-test: API 35 call not caught"
  fail=1
else
  echo "ok   api-level self-test (API 35 probe caught)"
fi
"$BT/aapt2" compile --dir app/src/main/res \
  -o "$API_WORK/res.zip" 2>/dev/null
"$BT/aapt2" link -o "$API_WORK/base.apk" -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml \
  --java "$API_WORK/gen" \
  --min-sdk-version 34 --target-sdk-version 35 \
  "$API_WORK/res.zip" 2>/dev/null
mkdir -p "$API_WORK/classes"
find app/src/main/java "$API_WORK/gen" -name '*.java' \
  > "$API_WORK/sources.txt"
if javac -encoding UTF-8 -source 17 -target 17 \
    -cp "$ANDROID_JAR" -d "$API_WORK/classes" \
    @"$API_WORK/sources.txt" 2>/dev/null; then
  python3 check-api-level.py "$API_WORK/classes" \
    --min-sdk 34 \
    --api-versions "$SDK/platforms/android-35/data/api-versions.xml" \
    --javap "$JAVA_HOME/bin/javap" || fail=1
else
  echo "FAIL api-level: app does not compile"
  fail=1
fi
# Markdown bubbles + choice buttons (2026-12-25):
# **bold** renders, felis-options markers become buttons,
# raw hatch_widget tokens never show, copy keeps source.
# Audio-only messages post no notification (2026-12-26
# user request: delete the audio-arrived notification).
check "audio-only no notify" "isAudioOnly(rawText)" FelisInbox.java present
# Enter = newline, send button only; notifications strip
# bracketed instructions + emphasis (2026-12-26 request).
# Weekly token bar in the Felis tab header (2026-12-26):
# percent + horizontal bar, paired R2 payload, stale hides.
# Three-row token header (2026-12-26): title /
# horizontal 100%-scale bar / reset date left + percent right.
# Resident room label: env cache key bumped so the old
# one-char 室 line cannot survive an update (2026-12-26).
check "env summary cache v5" "environmentSummaryTextV5" NewsStore.java present
check "env summary no v4" "environmentSummaryTextV4" NewsStore.java absent
# Resident notification labels (2026-12-26): 気温/室温, no mark.
check "resident temp label" "\"気温\"" NewsStore.java present
check "resident room label" "\"室温\"" NewsStore.java present
check "resident no weather mark" "weatherMark" NewsStore.java absent
# Sakura bubbles (2026-12-26 user request): Felis rose,
# Sakura black-purple, sakura clip queues behind Felis.
# Sakura overlaps Felis's tail by ~0.4s (2026-12-26 user
# request): parallel players, distinct cache file, and an
# interrupt stops every active clip.
# Mail code title (2026-12-26 report): a bank debit notice
# was titled 認証番号のメールが届きました because its body
# mentions 認証 boilerplate. Only a subject announcing a
# code earns that title; bare 認証 body match stays out.
check "mail code title subject-only" "isCodeMailSubject(subject)" MailNotifier.java present
check "mail no bare auth body" 'contains("認証")' MailNotifier.java absent
check "mail code digits first" 'code + " 認証番号"' MailNotifier.java present
# Scroll pin (2026-12-26 report): bottom view drifted up
# untouched; pinned layout changes re-pin, history rebuild
# restores position.
# Trusted Wi-Fi speech + button (2026-12-26): speech only
# on trusted Wi-Fi once registered; SSID scan covers
# non-active Wi-Fi so the register button cannot vanish.
check "speech trusted gate" "TrustedWifi.speechAllowed(context)" FelisInbox.java present
# Wi-Fi-only speech (2026-12-27 report: voice on 4G):
# unregistered is Wi-Fi-only too, no stale WifiManager
# SSID fallback, gate re-checked at every clip start.
check "speech no wifi-manager fallback" "wifiManagerSsid" TrustedWifi.java absent
check "speech gate clip start" "Gate at clip start" FelisInbox.java present
check "speech unregistered wifi only" "未登録の間はWi-Fi接続時のみ発話" MainActivity.java present
# No speech recognition (2026-12-27 user request):
# chat/home/AI-search voice input removed entirely;
# read-aloud (chibi-tts) is unaffected.
check "no asr main" "RecognizerIntent" MainActivity.java absent
check "no mic fgs" "setVoiceInputWanted" MailIdleService.java absent
check "wifi scan all networks" "getAllNetworks" TrustedWifi.java present
check "wifi button fallback" "Wi-Fiに接続してから登録" MainActivity.java present
# Background speech (2026-12-26 report): SSID redacted in
# background pull reads; callback tracking + verified
# connection cache + location-type resident service.
check "ssid callback flag" "FLAG_INCLUDE_LOCATION_INFO" TrustedWifi.java present
check "ssid verified cache" "speechAllowedCached" TrustedWifi.java present
check "ssid tracking resident" "ensureSsidTracking" MailIdleService.java present
# Chat time inside the bubble frame, bottom-right
# (2026-12-27 user request; no outside time column).
check "no llmjp mode send" "llmjpMode" FelisInbox.java absent
# Old name label above bubble removed (2026-12-26 report: duplicated name); mini bubble only.
# Used choice group disabled whole + persisted
# (2026-12-26 user request).
# Mail realtime: 9-min IDLE round bounds silent
# socket death; FGS promotion before SSID tracking.
check "idle round 9min" "IDLE_ROUND_MS = 9L" GmailImap.java present
check "no 25min idle round" "25L \* 60 \* 1000" GmailImap.java absent
check "fgs throwable fallback" "catch (Throwable e)" MailIdleService.java present

# ニュース is Yahoo! only, no categories (2026-12-28)
check "yahoo only services" 'NEWS_SERVICES = {YAHOO_SOURCE}' MainActivity.java present
check "no service row" "serviceTabs()" MainActivity.java absent
check "external news gone" '"5chまとめ", "Gigazine"' NewsStore.java absent
# Crash-exit visibility (2026-12-26): exits bypassing the
# Java handler must surface via ApplicationExitInfo, and
# every WebView client handles renderer death.
check "exit info capture" "getHistoricalProcessExitReasons" CrashLog.java present
check "exit reason settings" "lastExit" MainActivity.java present
check "popup renderer gone" "ai-search-popup-renderer" MainActivity.java present
# Home animations (2026-12-26): breathing foreground-only,
# drawer slide, tap bounce; transform-only properties.
# Android 14 only (2026-12-28): minSdk 34 everywhere,
# predictive back opted in + dispatcher registered in
# both activities, fastest refresh rate requested, and
# no SDK_INT compatibility branch left behind.
check "minSdk 34 gradle" "minSdk 34" ../../../../../../build.gradle present
check "predictive back manifest" "enableOnBackInvokedCallback" ../../../../AndroidManifest.xml present
check "predictive back main" "registerOnBackInvokedCallback" MainActivity.java present
check "high refresh rate" "preferredRefreshRate" MainActivity.java present
if grep -rn "SDK_INT" "$src" --include='*.java' > /dev/null; then
  echo "FAIL sdk-int branch left: $(grep -rn SDK_INT "$src" --include='*.java' | head -3)"
  fail=1
else
  echo "ok   no SDK_INT branches"
fi
# Felis tab = Muse app button; chat + launcher deleted
# (2026-12-28): realtime poll + read-aloud only, no
# history load, no sending, no HOME activity.
check "muse app package" "com.facebook.aura" MainActivity.java present
check "felis tab button" "openMuseApp()" MainActivity.java present
check "no chat viewer" "MuseChatViewer" MainActivity.java absent
check "no chat preload" "preloadChatCache" MainActivity.java absent
check "reply send" "postReplyStatus" FelisInbox.java present
check "reply outbox drain" "drainOutbox" FelisInbox.java present
check "realtime poll" "pollOnce(context)" FelisInbox.java present
check "voice stream vafter2" "vafter" FelisInbox.java present
check "audio-only no notify2" "isAudioOnly(rawText)" FelisInbox.java present
check "notification plain text" "notificationText" FelisInbox.java present
check "notification reply action" "replyAction(context" FelisInbox.java present
check "notification reply outbox" "drainOutbox" FelisInbox.java present
check "notification reply activity" "FelisReplyActivity" FelisInbox.java present
if grep -q "category.HOME" app/src/main/AndroidManifest.xml; then
  echo "FAIL launcher HOME still present"; fail=1
else
  echo "ok   no launcher HOME"
fi
for gone in MuseChatViewer.java LauncherActivity.java ChatAttachments.java ChatMarkdown.java; do
  if [ -e "$src/$gone" ]; then echo "FAIL deleted file present $gone"; fail=1; else echo "ok   deleted $gone"; fi
done
# ニュース widget (2026-12-29): cached headlines only,
# no periodic wakeup, provider kept by name.
check "news widget provider" "class NewsWidgetProvider" NewsWidgetProvider.java present
check "news widget no fetch" "HttpURLConnection" NewsWidgetProvider.java absent
check "news widget manifest" "NewsWidgetProvider" ../../../../AndroidManifest.xml present
check "news widget keep" "NewsWidgetProvider" ../../../../../../proguard-rules.pro present
check "news widget update hook" "NewsWidgetProvider.updateAll" NewsStore.java present
if grep -q 'updatePeriodMillis="0"' app/src/main/res/xml/news_widget_info.xml; then
  echo "ok   news widget no periodic update"
else
  echo "FAIL news widget periodic update"; fail=1
fi
check "news widget rows by height" "rowsForHeight" NewsWidgetProvider.java present
check "news widget article tap" "EXTRA_OPEN_ARTICLE_URL" MainActivity.java present
check "news widget thumb" "thumbBitmap" NewsWidgetProvider.java present
check "news widget portrait height" "heightFromOptions" NewsWidgetProvider.java present
check "news widget headline inline" "widget-headline-v2" ../../../../res/layout/widget_news.xml present
check "news widget row fit" "widget-rowfit-v1" NewsWidgetProvider.java present
check "news widget transparent" "widget-transparent-v1" ../../../../res/layout/widget_news.xml present
check "news widget no card bg" "widget_news_bg" ../../../../res/layout/widget_news.xml absent
# 時計・フェリス widget (2026-12-30): TextClock only,
# no periodic wakeup; clock tap = stock clock app,
# avatar tap = Muse.
check "clock widget provider" "class ClockWidgetProvider" ClockWidgetProvider.java present
check "clock widget no fetch" "HttpURLConnection" ClockWidgetProvider.java absent
check "clock widget manifest" "ClockWidgetProvider" ../../../../AndroidManifest.xml present
check "clock widget keep" "ClockWidgetProvider" ../../../../../../proguard-rules.pro present
check "clock widget stock clock tap" "ACTION_SHOW_ALARMS" ClockWidgetProvider.java present
check "clock widget muse tap" "MUSE_APP_PACKAGE" ClockWidgetProvider.java present
check "clock widget avatar" "felis_avatar_anim_00" ../../../../res/layout/widget_clock.xml present
if grep -q 'updatePeriodMillis="0"' app/src/main/res/xml/clock_widget_info.xml; then
  echo "ok   clock widget no periodic update"
else
  echo "FAIL clock widget periodic update"; fail=1
fi
check "clock widget flipper" "ViewFlipper" ../../../../res/layout/widget_clock.xml present
check "clock widget autostart" "autoStart" ../../../../res/layout/widget_clock.xml present
check "clock widget no fade" "inAnimation" ../../../../res/layout/widget_clock.xml absent
check "clock widget center aligned" "center_horizontal" ../../../../res/layout/widget_clock.xml present
check "llm settings gear" "showSettingsFromLlm" MainActivity.java present
check "xxx rename old vertical" "旧縦" XxxPlayer.java present
check "xxx no past vertical label" "過去縦" XxxPlayer.java absent
check "xxx anime renamed to a" "\"ア\"," XxxPlayer.java present
check "manga no intervention" "MANGA_CLEAN_JS|MANGA_INJECT_JS|MANGA2_GUARD_JS|hp-manga-clean|hp-manga-style" XxxPlayer.java absent
check "xxx black watchdog" "probePlayerReady" XxxPlayer.java present
check "xxx black load error" "onReceivedError" XxxPlayer.java present
check "xxx black recovery" "reloadPlayerManually" XxxPlayer.java present
check "xxx black recovery view absent" "recoveryView" XxxPlayer.java absent
check "xxx black reload label absent" "再読み込み" XxxPlayer.java absent
check "xxx black reload background absent" "0x882563eb" XxxPlayer.java absent
check "gemma only models" "llm-gemma-only-v1" LlmViewer.java present
check "qwen deleted" "qwen35" LlmViewer.java absent
check "neutrino deleted" "neutrino2" LlmViewer.java absent
check "llm thinking label plain" "思考中…" LlmViewer.java absent
check "llm waiting state" "llm-waiting-state-v1" LlmViewer.java present
check "llm delivered waiting label" "送信済み・応答待ち" LlmViewer.java present
if grep -qF "delivered-idle wait label"     app/src/test/java/com/tarematsu/news/MainActivityLayoutTest.java; then
  echo "ok   llm waiting Robolectric coverage"
else
  echo "FAIL llm waiting Robolectric coverage"; fail=1
fi
# llm-voice-home-v1: only LAN LLM replies enter Irodori.
check "llm local voice inbox" "speakLocalLlm" FelisInbox.java present
check "llm local voice viewer" "speakLocalLlm" LlmViewer.java present
check "llm local voice stream id" "llm-local:" FelisInbox.java present
check "llm send state labels" "送信中..." LlmViewer.java present
check "llm pull refresh" "llm-pullrefresh-v1" LlmViewer.java present
check "llm pull refresh force" "forceRefreshStatus" LlmViewer.java present
check "llm image preset" "llm-image-preset-v1" LlmViewer.java present
check "llm moss image" "llm-moss-image-v1" LlmViewer.java present
check "llm anima" "llm-anima-v1" LlmViewer.java present
check "llm anima original" "llm-anima-orig-v1" LlmViewer.java present
check "moss only image" "llm-moss-only-v1" LlmViewer.java present
check "moss speed" "llm-moss-speed-v1" LlmViewer.java present
check "llm charref" "llm-charref-v1" LlmViewer.java present
check "llm charref picker" "PICK_CHARREF_REQUEST" LlmViewer.java present
check "llm charref cache" "charref-ref.jpg" LlmViewer.java present
check "noobai deleted" "NoobAI" LlmViewer.java absent
check "realistic deleted" "realistic-vision" LlmViewer.java absent
check "cyberrealistic deleted" "cyberrealistic" LlmViewer.java absent
check "chroma deleted" "\"chroma\"" LlmViewer.java absent
check "llm status no model" "imageModelLabelFor" LlmViewer.java absent
check "load reduction long poll" "load-reduction-v1" FelisInbox.java present
check "load reduction sync flex" "load-reduction-v1" MainActivity.java present
check "tts stale drop" "tts-stale-drop-v1" FelisInbox.java present
check "notif fresh drop" "notif-fresh-drop-v1" FelisInbox.java present
check "notif fresh gate" "notificationFresh" FelisInbox.java present
check "notif fresh window" "NOTIF_FRESH_MS = 180_000" FelisInbox.java present
check "tts voice fresh gate" "voiceFresh" FelisInbox.java present
check "qwen old name gone" "Qwen4-35B (Strata)" LlmViewer.java absent
check "llm speed bubble" "llm-speed-bubble-v1" LlmViewer.java present
check "llm image nobubble" "llm-image-nobubble-v1" LlmViewer.java present
check "llm imgfix retry" "llm-imgfix-v1" LlmViewer.java present
check "llm img space reserve" "llm-imgspace-v1" LlmViewer.java present
check "llm img carry cache" "carryReceivedImages" LlmViewer.java present
check "llm img fullscreen" "llm-imgfull-v1" LlmViewer.java present
check "llm imgparams dialog" "llm-imgparams-v1" LlmViewer.java present
check "llm uimerge" "llm-uimerge-v1" LlmViewer.java present
check "llm uimerge avatar 108" "dp(108), dp(108)" LlmViewer.java present
check "llm uimerge merged chip" "解像度・ステップ ▾" LlmViewer.java present
check "llm uimerge no pick button" "参照画像を選ぶ" LlmViewer.java absent
check "llm uimerge no charRefPick" "charRefPick" LlmViewer.java absent
check "llm uimerge no size chips" "sizeChips" LlmViewer.java absent
check "llm uimerge no steps chips" "stepsChips" LlmViewer.java absent
check "llm uimerge no size row" "sizeRow" LlmViewer.java absent
check "llm uimerge thumb picker" "charRefThumb.setOnClickListener" LlmViewer.java present
check "llm img one row" "llm-imgrow-v1" LlmViewer.java present
check "llm img no steps row" "stepsRow" LlmViewer.java absent
check "llm img one row" "llm-imgrow-v1" LlmViewer.java present
check "llm img no steps row" "stepsRow" LlmViewer.java absent
check "manga no intervention" "MANGA_CLEAN_JS|MANGA_INJECT_JS|MANGA2_GUARD_JS|hp-manga-clean|hp-manga-style" XxxPlayer.java absent
check "xxx anime renamed to a" "\"ア\"," XxxPlayer.java present
check "xxx anime renamed to a" "\"ア\"," XxxPlayer.java present
check "xxx anime renamed to a" "\"ア\"," XxxPlayer.java present
check "sync strict post no cloud resend" "sync-strict-v1" LlmViewer.java present
check "sync strict unified breaker" "breakerOpen" LocalDirect.java present
check "sync strict home gate lan" "homeLanAllowed" LanDirect.java present
check "sync strict cloud drain" "cloudCheckCounter" FelisInbox.java present
check "llm avatar header" "llm-avatar-header-v1" LlmViewer.java present
check "llm muse layout" "llm-muse-layout-v1" LlmViewer.java present
check "llm header2" "llm-header2-v1" LlmViewer.java present
check "llm one row" "llm-row-v1" LlmViewer.java present
check "llm pc label short" "●PC電源" LlmViewer.java absent
check "llm one row" "llm-row-v1" LlmViewer.java present
check "llm pc label short" "●PC電源" LlmViewer.java absent
check "llm one row" "llm-row-v1" LlmViewer.java present
check "llm pc label short" "●PC電源" LlmViewer.java absent
check "llm one row" "llm-row-v1" LlmViewer.java present
check "llm pc label short" "●PC電源" LlmViewer.java absent
check "llm seamless" "llm-seamless-v1" LlmViewer.java present
check "llm seamless no mode button" "modeToggleButton" LlmViewer.java absent
check "tab anim main" "tab-anim-v1" MainActivity.java present
check "tab anim llm" "tab-anim-v1" LlmViewer.java present
check "llm senderr rollback" "llm-senderr-rollback-v1" LlmViewer.java present
check "llm status simple" "llm-status-simple-v1" LlmViewer.java present
check "llm no restart button" "llm-norestart-v1" LlmViewer.java present
check "llm restart label gone" "PC再起動" LlmViewer.java absent
echo "empty-catch: $(grep -rn 'catch.*ignored' "$src" --include='*.java' | wc -l)"
echo "version: $(grep -E 'versionName' app/build.gradle | tr -s ' ')"
[ "$fail" -eq 0 ] && echo "consistency: OK" || echo "consistency: FAIL"
exit "$fail"
check "llm bubble label" "llm-bubble-label-v1" LlmViewer.java present
check "llm attach" "llm-attach-v1" LlmViewer.java present
check "llm attach picker" "PICK_IMAGE_REQUEST" MainActivity.java present
check "llm attach plus button" "llm-attach-ui-v2: ＋ button" LlmViewer.java present
check "llm attach preview" "送信する画像のプレビュー" LlmViewer.java present
check "llm received image in chat" "受信した画像" LlmViewer.java present
check "llm send error label" "送信エラー：" LlmViewer.java present
check "llm thinking error label" "思考エラー：" LlmViewer.java present
check "llm no thinking bubble label" "\"思考中...\"" LlmViewer.java absent
check "llm gen time" "llm-gen-time-v1" LlmViewer.java present
check "llm maintenance" "llm-maintenance-v1" LlmViewer.java present
check "llm lockout" "llm-lockout-v2" LlmViewer.java present
check "llm stabilize" "llm-stabilize-v1" LlmViewer.java present
check "llm stabilize" "llm-stabilize-v1" LlmViewer.java present
