#!/bin/sh
# Small dedicated Chromium window for TwiVideo collection.
# Starts the loopback relay, opens twivideo.net trending;
# the extension walks trending -> ranking -> like and posts
# the gathered links to the relay, which imports to cloud.
# Window closes when the relay finishes (or after 5 min).
# The window always runs behind the kiosk panel
# (keep-below.py lowers it / sets _NET_WM_STATE_BELOW).
set -u
RELAY="$HOME/.local/share/felis-twivideo/scripts/collect-relay.py"
python3 "$RELAY" &
relay_pid=$!
python3 "$HOME/.local/share/felis-twivideo/scripts/keep-below.py" 330 &
keeper_pid=$!
chromium \
  --user-data-dir="$HOME/.config/twivideo-chromium" \
  --load-extension="$HOME/.local/share/felis-twivideo/extension" \
  --app="https://twivideo.net/?trending" \
  --window-size=420,700 --window-position=1040,40 \
  --no-first-run --disable-dev-shm-usage \
  --blink-settings=imagesEnabled=false &
browser_pid=$!
# Relay is one-shot: it exits after one collect (5-min cap).
wait "$relay_pid"
kill "$keeper_pid" "$browser_pid" 2>/dev/null
wait "$browser_pid" 2>/dev/null
exit 0
