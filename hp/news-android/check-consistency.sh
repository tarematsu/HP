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
check "audible stream pick" "audibleUsage" FelisInbox.java present
# Latest-wins voice (2026-12-25): new message abandons
# the playing clip; TTS flushes instead of queueing.
check "voice interrupt" "interruptVoice" FelisInbox.java present
check "tts flush" "QUEUE_FLUSH" FelisInbox.java present
check "no tts queue-add" "QUEUE_ADD" FelisInbox.java absent
# Notification taps go through non-exported trampolines.
check "felis trampoline" "FelisNotificationActivity" FelisInbox.java present
check "no openMuse extra trust" "EXTRA_OPEN_MUSE, true" FelisInbox.java absent
# History 200/side needs a read cap that fits it.
check "history read cap 8MB" "8 \* 1024 \* 1024" MuseChatViewer.java present
echo "empty-catch: $(grep -rn 'catch.*ignored' "$src" --include='*.java' | wc -l)"
echo "version: $(grep -E 'versionName' app/build.gradle | tr -s ' ')"
[ "$fail" -eq 0 ] && echo "consistency: OK" || echo "consistency: FAIL"
exit "$fail"
