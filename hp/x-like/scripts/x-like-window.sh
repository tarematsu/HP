#!/bin/sh
# Headless Chromium for X auto-like.
# Separate profile so the login persists and the panel /
# widgets are untouched. One 2-minute session per launch;
# scheduled by the systemd user timer (6/12/18/20h slots,
# after TwiVideo collection; see x-session.sh).
# Headless (2026-12-23): no window, so nothing steals focus
# from the kiosk panel and no keep-below hack is needed.
# New headless runs extensions like a normal browser; the
# UA is overridden so it does not advertise HeadlessChrome.
# --password-store=basic is required: without it, after a
# reboot Chromium blocks on the locked GNOME Keyring
# dialog (and login cookies cannot be decrypted).
# Set X_LIKE_KEEP_OPEN=1 for the first manual login /
# challenge handling: that mode opens a visible window and
# stays open until closed.
set -u
if [ "${X_LIKE_KEEP_OPEN:-}" = "1" ]; then
  chromium --password-store=basic \
    --user-data-dir="$HOME/.config/x-like-chromium" \
    --load-extension="$HOME/.local/share/felis-x-like/extension" \
    --app=https://x.com/home \
    --window-size=420,700 --window-position=1480,40 \
    --no-first-run --disable-dev-shm-usage &
  browser_pid=$!
  wait "$browser_pid"
  exit 0
fi
chromium --password-store=basic \
  --headless=new \
  --user-data-dir="$HOME/.config/x-like-chromium" \
  --load-extension="$HOME/.local/share/felis-x-like/extension" \
  --window-size=420,700 \
  --user-agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36" \
  --no-first-run --disable-dev-shm-usage --mute-audio \
  https://x.com/home &
browser_pid=$!
sleep 180
kill "$browser_pid" 2>/dev/null
wait "$browser_pid" 2>/dev/null
exit 0
