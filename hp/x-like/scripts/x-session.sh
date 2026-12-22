#!/bin/sh
# One scheduled X session, mimicking the native HomePanel:
# TwiVideo collection in its small window first, then the
# X auto-like small window (Following, 2-minute cap).
# Scheduled by systemd user timer at 6/12/18/20h with a
# random delay inside the hour.
set -u
"$HOME/.local/bin/twivideo-window.sh" || true
exec "$HOME/.local/bin/x-like-window.sh"
