#!/bin/sh
# Build and install the HomePanel Tauri widgets on a Linux
# desktop (Debian/Ubuntu shown; on Arch use
# webkit2gtk-4.1 gtk3 base-devel, on Fedora
# webkit2gtk4.1-devel gtk3-devel). Panel content itself
# updates from the cloud, so this is only needed for the
# binary. Re-running rebuilds and reinstalls (update path).
set -eu
cd "$(dirname "$0")/.."

if ! command -v cargo >/dev/null 2>&1; then
  echo "Installing Rust (rustup, minimal profile)..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
    | sh -s -- -y --profile minimal
  . "$HOME/.cargo/env"
fi

# Low-memory friendly: the Surface Go has 4GB RAM.
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}"
cargo build --release --manifest-path src-tauri/Cargo.toml

install -Dm755 src-tauri/target/release/homepanel-widget \
  "$HOME/.local/bin/homepanel-widget"

mkdir -p "$HOME/.config/autostart"
cat > "$HOME/.config/autostart/homepanel-widget.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=HomePanel Widget
Exec=$HOME/.local/bin/homepanel-widget
X-GNOME-Autostart-enabled=true
EOF
echo "Installed: ~/.local/bin/homepanel-widget (autostart on login)"
