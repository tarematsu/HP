#!/bin/sh
# Headless Chromium for TwiVideo collection.
# Starts the loopback relay, opens twivideo.net trending;
# the extension walks trending -> ranking -> like and posts
# the gathered links to the relay, which imports to cloud.
# Browser closes when the relay finishes (or after 5 min).
# Headless (2026-12-23): no window, so nothing steals focus
# from the kiosk panel and no keep-below hack is needed.
# New headless runs extensions like a normal browser.
# --password-store=basic is required: without it, after a
# reboot Chromium blocks on the locked GNOME Keyring
# dialog and the page never loads (relay 5-min timeout;
# 2026-12-24 12:31/18:35/20:09 runs). Same as kiosk/x-like.
set -u
RELAY="$HOME/.local/share/felis-twivideo/scripts/collect-relay.py"
python3 "$RELAY" &
relay_pid=$!
chromium --password-store=basic \
  --headless=new \
  --user-data-dir="$HOME/.config/twivideo-chromium" \
  --load-extension="$HOME/.local/share/felis-twivideo/extension" \
  --window-size=420,700 \
  --user-agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36" \
  --no-first-run --disable-dev-shm-usage --mute-audio \
  --blink-settings=imagesEnabled=false \
  "https://twivideo.net/?trending" &
browser_pid=$!
# Relay is one-shot: it exits after one collect (5-min cap).
wait "$relay_pid"
kill "$browser_pid" 2>/dev/null
wait "$browser_pid" 2>/dev/null
exit 0
