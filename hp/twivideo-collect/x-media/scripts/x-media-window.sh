#!/bin/sh
# Headless Chromium for the adult_witch media backfill.
# Reuses the logged-in x-like profile; run manually, not on a
# timer, and not while an x-like session is running (profile
# lock). Relay imports through the TwiVideo endpoint and exits.
set -u
RELAY="$HOME/.local/share/felis-twivideo/x-media/scripts/x-media-relay.py"
python3 "$RELAY" &
relay_pid=$!
chromium --password-store=basic \
  --headless=new \
  --user-data-dir="$HOME/.config/x-like-chromium" \
  --load-extension="$HOME/.local/share/felis-twivideo/x-media/extension" \
  --window-size=420,700 \
  --user-agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36" \
  --no-first-run --disable-dev-shm-usage --mute-audio \
  --disable-features=BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults \
  "https://x.com/adult_witch/media" &
browser_pid=$!
wait "$relay_pid"
kill "$browser_pid" 2>/dev/null
wait "$browser_pid" 2>/dev/null
exit 0
