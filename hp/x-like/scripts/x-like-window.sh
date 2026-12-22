#!/bin/sh
# Small dedicated Chromium window for X auto-like.
# Separate profile so the login persists and the panel /
# widgets are untouched. One 2-minute session per launch;
# scheduled by the systemd user timer (6/12/18/22h).
exec chromium \
  --user-data-dir="$HOME/.config/x-like-chromium" \
  --load-extension="$HOME/.local/share/felis-x-like/extension" \
  --app=https://x.com/home \
  --window-size=420,700 --window-position=1480,40 \
  --no-first-run --disable-dev-shm-usage
