#!/bin/sh
# One scheduled X auto-like session (Following, 2-minute cap).
# Scheduled by systemd user timer at 6/12/18/20h with a
# random delay inside the hour. TwiVideo collection runs
# separately once a day (twivideo-collect.timer, 06h slot).
set -u
exec "$HOME/.local/bin/x-like-window.sh"
