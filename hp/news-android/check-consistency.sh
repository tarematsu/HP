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
check "muse app handoff" "needsMuseApp" MuseChatViewer.java present
check "muse app package" "com.facebook.aura" MuseChatViewer.java present
check "bubble selectable" "setTextIsSelectable(true)" MuseChatViewer.java present
check "long-press focus grant" "setOnLongClickListener" MuseChatViewer.java present
check "no LinkMovementMethod" "method.LinkMovementMethod" MuseChatViewer.java absent
# Attachment order/resolution (2026-12-26): segments in
# appearance order, 2048px decode, ref-preserving merge.
check "attachment segments" "Render segments in appearance order" MuseChatViewer.java present
check "attachment 2048 decode" "ATTACH_IMAGE_MAX_PX = 2048" MuseChatViewer.java present
check "attachment ref union" "preserveAttachmentRefs" MuseChatViewer.java present
check "no 1080 sample collapse" "outWidth / sample > 1080" MuseChatViewer.java absent
# TTS queue wedge: player must be rooted + watchdog.
check "rooted voice player" "static MediaPlayer currentPlayer" FelisInbox.java present
check "voice watchdog" "postDelayed(done" FelisInbox.java present
# Read-aloud volume = device media volume (2026-12-25):
# always USAGE_MEDIA, no notification/alarm reroute when
# media is muted, no app-side setVolume override.
check "voice media usage" "USAGE_MEDIA" FelisInbox.java present
check "no audible reroute" "audibleUsage" FelisInbox.java absent
check "no notification usage voice" "USAGE_NOTIFICATION" FelisInbox.java absent
check "no alarm usage voice" "USAGE_ALARM" FelisInbox.java absent
check "no voice setVolume" "\.setVolume(" FelisInbox.java absent
# Latest-wins voice (2026-12-25): new message abandons
# the playing clip instead of queueing behind it.
check "voice interrupt" "interruptVoice" FelisInbox.java present
# Chibi-tts only (2026-12-26 user request): no platform
# TTS fallback anywhere in read-aloud; missing/failed
# audio is a silent skip, streaming chunks included.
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
check "reply mutable pendingintent" "FLAG_MUTABLE" FelisInbox.java present
check "reply remoteinput" "addRemoteInput" FelisInbox.java present
check "reply enqueue persist" "enqueueReply" FelisReplyActivity.java present
# Audio attachments (2026-12-25: mp3 samples had no
# player in the tab) must parse as audio and render a
# play button wired to the player.
check "audio kind parse" "mp3|wav|ogg" ChatAttachments.java present
check "audio play button" "playAudio(attachment)" MuseChatViewer.java present
check "audio player prepared" "setOnPreparedListener" MuseChatViewer.java present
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
check "render window" "RENDER_WINDOW" MuseChatViewer.java present
check "audio prepared identity guard" "audioPlayer != player" MuseChatViewer.java present
# Matcher.appendReplacement/appendTail StringBuilder
# overloads are Android API 34+ only; on older devices
# they die with NoSuchMethodError (2026-12-25 crash in
# GmailImap.replaceAllWith). Every variable passed to
# them must be declared StringBuffer.
python3 - "$src" <<'PYEOF'
import pathlib, re, sys
bad = []
for f in pathlib.Path(sys.argv[1]).glob('*.java'):
    text = f.read_text()
    decls = [(m.start(), m.group(1), m.group(2))
             for m in re.finditer(
                 r'(StringBuilder|StringBuffer)\s+(\w+)\s*=',
                 text)]
    for use in re.finditer(
            r'\.append(?:Replacement|Tail)\((\w+)', text):
        prior = [d for d in decls
                 if d[2] == use.group(1)
                 and d[0] < use.start()]
        if prior and prior[-1][1] == 'StringBuilder':
            bad.append(f'{f.name}: {use.group(1)}')
if bad:
    print('FAIL matcher stringbuffer:', ', '.join(bad))
    sys.exit(1)
print('ok   matcher stringbuffer')
PYEOF
[ $? -ne 0 ] && fail=1
# History 200/side needs a read cap that fits it.
check "history read cap 8MB" "8 \* 1024 \* 1024" MuseChatViewer.java present
# API-level gate (2026-12-25): no unguarded call to an
# API newer than minSdk. Compiles the app the same way
# publish-update.sh does and checks every bytecode
# reference against the SDK api-versions database.
# Self-test first: the pre-fix Matcher StringBuilder
# call (API 34+) must be caught, or the gate is blind.
SDK="${ANDROID_SDK:-$HOME/workspace/tools/android-sdk}"
BT="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
export JAVA_HOME="${JAVA_HOME:-$HOME/workspace/tools/jdk-17.0.21.1+2}"
export PATH="$JAVA_HOME/bin:$BT:$PATH"
API_WORK=$(mktemp -d)
trap 'rm -rf "$API_WORK"' EXIT
mkdir -p "$API_WORK/selftest"
cat > "$API_WORK/selftest/OldMatcher.java" <<'EOF'
import java.util.regex.Matcher;
import java.util.regex.Pattern;
class OldMatcher {
    String run(String s) {
        Matcher m = Pattern.compile("x").matcher(s);
        StringBuilder out = new StringBuilder();
        m.appendTail(out);
        return out.toString();
    }
}
EOF
javac -cp "$ANDROID_JAR" -d "$API_WORK/selftest" \
  "$API_WORK/selftest/OldMatcher.java" 2>/dev/null
if python3 check-api-level.py "$API_WORK/selftest" \
    --min-sdk 28 \
    --api-versions "$SDK/platforms/android-35/data/api-versions.xml" \
    --javap "$JAVA_HOME/bin/javap" > /dev/null 2>&1; then
  echo "FAIL api-level self-test: API 34 Matcher call not caught"
  fail=1
else
  echo "ok   api-level self-test (old Matcher caught)"
fi
"$BT/aapt2" compile --dir app/src/main/res \
  -o "$API_WORK/res.zip" 2>/dev/null
"$BT/aapt2" link -o "$API_WORK/base.apk" -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml \
  --java "$API_WORK/gen" \
  --min-sdk-version 28 --target-sdk-version 35 \
  "$API_WORK/res.zip" 2>/dev/null
mkdir -p "$API_WORK/classes"
find app/src/main/java "$API_WORK/gen" -name '*.java' \
  > "$API_WORK/sources.txt"
if javac -encoding UTF-8 -source 17 -target 17 \
    -cp "$ANDROID_JAR" -d "$API_WORK/classes" \
    @"$API_WORK/sources.txt" 2>/dev/null; then
  python3 check-api-level.py "$API_WORK/classes" \
    --min-sdk 28 \
    --api-versions "$SDK/platforms/android-35/data/api-versions.xml" \
    --javap "$JAVA_HOME/bin/javap" || fail=1
else
  echo "FAIL api-level: app does not compile"
  fail=1
fi
# Markdown bubbles + choice buttons (2026-12-25):
# **bold** renders, felis-options markers become buttons,
# raw hatch_widget tokens never show, copy keeps source.
check "markdown render" "ChatMarkdown.render" MuseChatViewer.java present
check "options marker parse" "felis-options" ChatAttachments.java present
check "widget token strip" "hatch_widget" ChatAttachments.java present
check "option button send" "sendText(option)" MuseChatViewer.java present
check "copy raw source" "copySelection" MuseChatViewer.java present
# Audio-only messages post no notification (2026-12-26
# user request: delete the audio-arrived notification).
check "audio-only detect" "isAudioOnly" ChatAttachments.java present
check "audio-only no notify" "isAudioOnly(rawText)" FelisInbox.java present
check "no audio placeholder" 'return "音声が届いたよ"' ChatAttachments.java absent
# Enter = newline, send button only; notifications strip
# bracketed instructions + emphasis (2026-12-26 request).
check "enter newline multiline" "TYPE_TEXT_FLAG_MULTI_LINE" MuseChatViewer.java present
check "enter not send action" "IME_ACTION_SEND" MuseChatViewer.java absent
check "notification plain text" "ChatMarkdown.notificationText" FelisInbox.java present
# Weekly token bar in the Felis tab header (2026-12-26):
# percent + horizontal bar, paired R2 payload, stale hides.
check "token usage route" "tokenUsageUrl" Routes.java present
check "token percent parse" "parseWeeklyTokenPercent" MuseChatViewer.java present
check "token bar render" "renderTokenUsage" MuseChatViewer.java present
check "token label period" "parseTokenPeriodLabel" MuseChatViewer.java present
check "token label fallback" "今期" MuseChatViewer.java present
check "token label not weekly" "今週" MuseChatViewer.java absent
# Three-row token header (2026-12-26): title /
# horizontal 100%-scale bar / reset date left + percent right.
check "token three rows title" 'tv("トークン使用量"' MuseChatViewer.java present
check "token reset label" "parseTokenResetLabel" MuseChatViewer.java present
check "token reset suffix" "リセット" MuseChatViewer.java present
check "token bar fill 100 scale" "tokenBarFillPercent" MuseChatViewer.java present
check "token no daily bars" "tokenBarHeights" MuseChatViewer.java absent
check "token no period range" "parseTokenPeriodRangeLabel" MuseChatViewer.java absent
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
check "felis bubble colour" "FELIS_BG" MuseChatViewer.java present
check "sakura bubble colour" "SAKURA_BG" MuseChatViewer.java present
check "sakura name plate" '"サクラ"' MuseChatViewer.java present
check "sakura speaker parse" 'optString("speaker")' FelisInbox.java present
check "sakura append playback" "playAudioAppend" FelisInbox.java present
check "sakura waits for felis" "sakuraMayPlay" FelisInbox.java present
check "sakura queue drain" "tryDrainSakura" FelisInbox.java present
# Sakura overlaps Felis's tail by ~0.4s (2026-12-26 user
# request): parallel players, distinct cache file, and an
# interrupt stops every active clip.
check "sakura overlap window" "SAKURA_OVERLAP_MS = 400" FelisInbox.java present
check "sakura overlap gate" "remainingMs <= SAKURA_OVERLAP_MS" FelisInbox.java present
check "sakura parallel players" "activeDone" FelisInbox.java present
check "sakura own cache file" '"sakura-voice-"' FelisInbox.java present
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
check "scroll pinned field" "pinnedToBottom" MuseChatViewer.java present
check "scroll pin layout" "addOnLayoutChangeListener" MuseChatViewer.java present
check "scroll pin poll" "render(pinnedToBottom)" MuseChatViewer.java present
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
check "no expression stage" "expressionStage" MuseChatViewer.java absent
check "bubble face beside" "faceBesideBubble" MuseChatViewer.java present
check "bubble face emotion" "faceResForMessage" MuseChatViewer.java present
check "expression metadata" "optString(\"emotion\"" MuseChatViewer.java present
check "no asr chat" "SpeechRecognizer" MuseChatViewer.java absent
check "no asr home" "SpeechRecognizer" LauncherActivity.java absent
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
check "time inside bubble" "timeInsideBubble()" MuseChatViewer.java present
check "no time column" "timeBeforeBubble" MuseChatViewer.java absent
check "face beside size" "FACE_BESIDE_DP = 72" MuseChatViewer.java present
check "bubble flush on face" "FACE_BUBBLE_GAP_DP = 0" MuseChatViewer.java present
check "bubble centered on face" "faceBubbleGravity" MuseChatViewer.java present
check "defer render typing" "shouldDeferRender" MuseChatViewer.java present
check "face rounded clip" "setClipToOutline" MuseChatViewer.java present
check "chat trim cache" "museChatViewer.onTrimMemory" MainActivity.java present
check "first line indent" "indentFirstLine(" MuseChatViewer.java present
check "name plate removed" "Name plate removed" MuseChatViewer.java present
check "no name plate view" "TextView name = tv(" MuseChatViewer.java absent
check "no llmjp mode toggle" "llmjpMode" MuseChatViewer.java absent
check "no llmjp mode send" "llmjpMode" FelisInbox.java absent
check "llmjp history bubble" "LLMJ_BG" MuseChatViewer.java present
# Old name label above bubble removed (2026-12-26 report: duplicated name); mini bubble only.
check "no old name label" 'tv(sakura ? "サクラ" : "フェリス"' MuseChatViewer.java absent
# Used choice group disabled whole + persisted
# (2026-12-26 user request).
check "options group used" "groupUsed" MuseChatViewer.java present
check "options persisted" "rememberAnsweredOption" MuseChatViewer.java present
check "options history answered" "historyAnswered" MuseChatViewer.java present
# Mail realtime: 9-min IDLE round bounds silent
# socket death; FGS promotion before SSID tracking.
check "idle round 9min" "IDLE_ROUND_MS = 9L" GmailImap.java present
check "no 25min idle round" "25L \* 60 \* 1000" GmailImap.java absent
check "fgs throwable fallback" "catch (Throwable e)" MailIdleService.java present
check "felis face asset" "felis_face" MuseChatViewer.java present
check "sakura face asset" "sakura_face" MuseChatViewer.java present
check "time in bubble frame" "bubbleFrame.addView(meta" MuseChatViewer.java present
check "time not in row" "bubbleRow.addView(meta" MuseChatViewer.java absent
check "time width cap" "bubbleMaxWidthDp" MuseChatViewer.java present
check "set centered" "assistantSetGravity" MuseChatViewer.java present
check "user right edge" "userBubbleRightMarginDp" MuseChatViewer.java present
check "bubble always max width" "bubbleAlwaysMaxWidth" MuseChatViewer.java present
check "bubble fixed width" "bubbleFixedWidthDp" MuseChatViewer.java present
check "time not under bubble" "wrap.addView(meta" MuseChatViewer.java absent

# AI news category (2026-12-26)
check "ai news category" 'YAHOO_SOURCE, "AI"' MainActivity.java present
check "ai news fetch" "fetchAiNewsItems" NewsStore.java present
check "ai news route" "aiNewsUrl" Routes.java present
# Home launcher (2026-12-26): HOME category, two
# categories with rare hidden until tapped, long-press
# moves apps, no QUERY_ALL_PACKAGES.
check "launcher home category" "category.HOME" LauncherActivity.java absent
check "launcher rare hidden" "rareExpanded" LauncherActivity.java present
check "launcher long press move" "toggleRare" LauncherActivity.java present
check "launcher categories" "あまり使わない" LauncherActivity.java present
if grep -q "category.HOME" app/src/main/AndroidManifest.xml; then
  echo "ok   launcher manifest HOME"
else
  echo "FAIL launcher manifest HOME"; fail=1
fi
if grep -q "permission.QUERY_ALL_PACKAGES" app/src/main/AndroidManifest.xml; then
  echo "FAIL launcher QUERY_ALL_PACKAGES present"; fail=1
else
  echo "ok   launcher no QUERY_ALL_PACKAGES"
fi

# Crash-exit visibility (2026-12-26): exits bypassing the
# Java handler must surface via ApplicationExitInfo, and
# every WebView client handles renderer death.
check "exit info capture" "getHistoricalProcessExitReasons" CrashLog.java present
check "exit reason settings" "lastExit" MainActivity.java present
check "popup renderer gone" "ai-search-popup-renderer" MainActivity.java present
check "home bg sampled decode" "decodeSampled" LauncherActivity.java present
# Home animations (2026-12-26): breathing foreground-only,
# drawer slide, tap bounce; transform-only properties.
check "home breathing" "startBreathing" LauncherActivity.java present
check "home blink" "scheduleBlink" LauncherActivity.java present
check "drawer slide" "Drawer slides up" LauncherActivity.java present
check "tap bounce" "tapBounce" LauncherActivity.java present
echo "empty-catch: $(grep -rn 'catch.*ignored' "$src" --include='*.java' | wc -l)"
echo "version: $(grep -E 'versionName' app/build.gradle | tr -s ' ')"
[ "$fail" -eq 0 ] && echo "consistency: OK" || echo "consistency: FAIL"
exit "$fail"
