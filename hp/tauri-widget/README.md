# HomePanel Widget (Tauri)

Desktop-widget form of HomePanel for Linux: Felis stands
transparent on the desktop, information cards and a
video-only media slot (YouTube / TVer / X rotating like the
native panel) float as frameless windows. Built with Tauri
(WebKitGTK) so it stays light on the 4GB Surface Go and runs
on other Linux desktops too (Debian/Ubuntu/Arch/Fedora,
X11 or Wayland; transparency and always-on-top are
best-effort where the compositor restricts them).

Each window loads the cloud panel in a widget mode
(`https://homepanel-cloud.tarematsu.workers.dev/panel?widget=felis|cards|media`),
so panel improvements ship without rebuilding this binary.
First run asks for a pairing code in the cards window
(issue one with `POST /v1/pairing/code`); the paired secret
stays in the WebKit data directory. Drag a widget by its
top edge strip; position/size persist in
`~/.config/homepanel-widget/layout.json`.

## Build / install / update

```sh
# Debian/Ubuntu build deps:
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev \
  libayatana-appindicator3-dev librsvg2-dev libssl-dev \
  build-essential curl wget file libxdo-dev
hp/tauri-widget/scripts/install.sh
```

Installs `~/.local/bin/homepanel-widget` and an autostart
entry. Re-running the script after a `git pull` is the
update path for the binary. The Chromium kiosk panel stays
as the fallback until the widgets are proven on the device.

Known limits: WebKitGTK video (YouTube/TVer) compatibility
must be checked per device; X stays link-first because the
syndication embed rate-limits by IP; speech recognition
(Web Speech API) is unavailable in WebKitGTK, so voice
input remains a Chromium-kiosk feature.
