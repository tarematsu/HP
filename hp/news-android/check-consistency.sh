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
check "bubble selectable" "setTextIsSelectable(true)" MuseChatViewer.java present
check "long-press focus grant" "setOnLongClickListener" MuseChatViewer.java present
check "no LinkMovementMethod" "method.LinkMovementMethod" MuseChatViewer.java absent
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
# the playing clip; TTS flushes instead of queueing.
check "voice interrupt" "interruptVoice" FelisInbox.java present
check "tts flush" "QUEUE_FLUSH" FelisInbox.java present
check "no tts queue-add" "QUEUE_ADD" FelisInbox.java absent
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
echo "empty-catch: $(grep -rn 'catch.*ignored' "$src" --include='*.java' | wc -l)"
echo "version: $(grep -E 'versionName' app/build.gradle | tr -s ' ')"
[ "$fail" -eq 0 ] && echo "consistency: OK" || echo "consistency: FAIL"
exit "$fail"
