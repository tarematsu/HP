// HomePanel desktop widgets for Linux (Tauri + WebKitGTK).
//
// Three frameless windows on the desktop, each loading the
// same cloud panel page in a widget mode
// (?widget=felis|cards|media, see hp/video/public/panel.js):
//   felis -- transparent, always on top, she stands on the
//            desktop itself
//   cards -- weather / room / energy / Stationhead cards
//   media -- video-only slot rotating YouTube / TVer / X
//            the way the native panel did
// Panel content updates itself from the cloud; this binary
// only owns window placement (persisted under
// ~/.config/homepanel-widget/layout.json) and a drag strip
// injected into each window. Works on any Linux desktop
// with WebKitGTK 4.1 (Debian/Ubuntu/Arch/...), X11 or
// Wayland; transparency/always-on-top are best-effort on
// Wayland compositors that restrict them.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const PANEL_URL: &str = "https://homepanel-cloud.tarematsu.workers.dev/panel";

// Injected into every widget window: a thin drag strip at
// the top edge (frameless windows have no title bar to
// grab). It stays invisible until hovered so the widgets
// read as part of the desktop.
const DRAG_STRIP: &str = r#"
(() => {
  const add = () => {
    if (document.getElementById('hp-drag-strip')) return;
    const strip = document.createElement('div');
    strip.id = 'hp-drag-strip';
    strip.setAttribute('data-tauri-drag-region', '');
    strip.style.cssText = 'position:fixed;left:0;right:0;top:0;height:14px;'
      + 'z-index:99999;cursor:move;background:transparent;'
      + 'transition:background .2s;';
    strip.addEventListener('mouseenter', () => {
      strip.style.background = 'rgba(94,200,230,.35)';
    });
    strip.addEventListener('mouseleave', () => {
      strip.style.background = 'transparent';
    });
    document.body.appendChild(strip);
  };
  if (document.body) add();
  else document.addEventListener('DOMContentLoaded', add);
})();
"#;

#[derive(Serialize, Deserialize, Clone, Copy)]
struct Geometry {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

fn layout_path() -> PathBuf {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
        .unwrap_or_else(|| PathBuf::from(".config"));
    base.join("homepanel-widget").join("layout.json")
}

fn load_layout() -> HashMap<String, Geometry> {
    std::fs::read_to_string(layout_path())
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save_layout(app: &tauri::AppHandle) {
    let mut layout = HashMap::new();
    for (label, window) in app.webview_windows() {
        if let (Ok(pos), Ok(size)) = (window.outer_position(), window.outer_size()) {
            layout.insert(
                label,
                Geometry {
                    x: pos.x,
                    y: pos.y,
                    width: size.width,
                    height: size.height,
                },
            );
        }
    }
    let path = layout_path();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(text) = serde_json::to_string_pretty(&layout) {
        let _ = std::fs::write(path, text);
    }
}

struct Widget {
    label: &'static str,
    title: &'static str,
    // Fractions of the primary monitor for the first run:
    // (x, y, width, height).
    place: (f64, f64, f64, f64),
    transparent: bool,
    always_on_top: bool,
}

const WIDGETS: &[Widget] = &[
    Widget {
        label: "cards",
        title: "HomePanel cards",
        place: (0.01, 0.04, 0.20, 0.92),
        transparent: false,
        always_on_top: false,
    },
    Widget {
        label: "media",
        title: "HomePanel media",
        place: (0.63, 0.04, 0.36, 0.55),
        transparent: false,
        always_on_top: true,
    },
    Widget {
        label: "felis",
        title: "Felis",
        place: (0.38, 0.10, 0.24, 0.88),
        transparent: true,
        always_on_top: true,
    },
];

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let layout = load_layout();
            let monitor = app
                .primary_monitor()?
                .map(|m| (*m.size(), *m.position()))
                .unwrap_or((tauri::PhysicalSize::new(1920, 1280), Default::default()));
            let (screen, origin) = monitor;
            for widget in WIDGETS {
                let saved = layout.get(widget.label).copied();
                let geometry = saved.unwrap_or(Geometry {
                    x: origin.x + (screen.width as f64 * widget.place.0) as i32,
                    y: origin.y + (screen.height as f64 * widget.place.1) as i32,
                    width: (screen.width as f64 * widget.place.2) as u32,
                    height: (screen.height as f64 * widget.place.3) as u32,
                });
                let url = format!("{PANEL_URL}?widget={}", widget.label)
                    .parse()
                    .expect("panel url");
                WebviewWindowBuilder::new(app, widget.label, WebviewUrl::External(url))
                    .title(widget.title)
                    .inner_size(geometry.width as f64, geometry.height as f64)
                    .position(geometry.x as f64, geometry.y as f64)
                    .decorations(false)
                    .transparent(widget.transparent)
                    .always_on_top(widget.always_on_top)
                    .skip_taskbar(true)
                    .resizable(true)
                    .initialization_script(DRAG_STRIP)
                    .build()?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
                save_layout(window.app_handle());
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running HomePanel widgets");
}
