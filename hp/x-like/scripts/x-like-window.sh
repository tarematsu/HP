#!/bin/sh
# Small dedicated Chromium window for X auto-like.
# Separate profile so the login persists and the panel /
# widgets are untouched. One 2-minute session per launch;
# scheduled by the systemd user timer (6/12/18/20h slots,
# after TwiVideo collection; see x-session.sh). The window
# closes itself after the session; set X_LIKE_KEEP_OPEN=1
# for the first manual login.
set -u
# Always behind the kiosk panel, except the manual-login
# keep-open mode where the user must see and tap it.
keeper_pid=""
if [ "${X_LIKE_KEEP_OPEN:-}" != "1" ]; then
  python3 "$HOME/.local/share/felis-x-like/scripts/keep-below.py" 210 &
  keeper_pid=$!
fi
chromium \
  --user-data-dir="$HOME/.config/x-like-chromium" \
  --load-extension="$HOME/.local/share/felis-x-like/extension" \
  --app=https://x.com/home \
  --window-size=420,700 --window-position=1480,40 \
  --no-first-run --disable-dev-shm-usage &
browser_pid=$!
if [ "${X_LIKE_KEEP_OPEN:-}" = "1" ]; then
  wait "$browser_pid"
  exit 0
fi
sleep 180
[ -n "$keeper_pid" ] && kill "$keeper_pid" 2>/dev/null
kill "$browser_pid" 2>/dev/null
wait "$browser_pid" 2>/dev/null
exit 0
