#!/usr/bin/env python3
"""Keep the small X / TwiVideo Chromium windows behind the
kiosk panel: repeatedly set _NET_WM_STATE_BELOW (plus
skip-taskbar/pager) and lower every small Chromium window
(<=520x820, i.e. the 420x700 session windows, never the
fullscreen HomePanel kiosk). Stdlib ctypes + libX11 only;
xdotool here has no windowlower/windowstate and python-xlib
is not installed.

Usage: keep-below.py [seconds]   (default 330)
Keep the copy in hp/x-like/scripts/ in sync.
"""
import ctypes
import sys
import time

X11 = ctypes.CDLL("libX11.so.6")
X11.XOpenDisplay.restype = ctypes.c_void_p
X11.XDefaultRootWindow.restype = ctypes.c_ulong
X11.XInternAtom.restype = ctypes.c_ulong


class XClientMessageData(ctypes.Union):
    _fields_ = [("l", ctypes.c_long * 5)]


class XClientMessageEvent(ctypes.Structure):
    _fields_ = [
        ("type", ctypes.c_int),
        ("serial", ctypes.c_ulong),
        ("send_event", ctypes.c_int),
        ("display", ctypes.c_void_p),
        ("window", ctypes.c_ulong),
        ("message_type", ctypes.c_ulong),
        ("format", ctypes.c_int),
        ("data", XClientMessageData),
    ]


class XWindowAttributes(ctypes.Structure):
    _fields_ = [
        ("x", ctypes.c_int), ("y", ctypes.c_int),
        ("width", ctypes.c_int), ("height", ctypes.c_int),
        ("border_width", ctypes.c_int), ("depth", ctypes.c_int),
        ("visual", ctypes.c_void_p), ("root", ctypes.c_ulong),
        ("class_", ctypes.c_int), ("bit_gravity", ctypes.c_int),
        ("win_gravity", ctypes.c_int), ("backing_store", ctypes.c_int),
        ("backing_planes", ctypes.c_ulong),
        ("backing_pixel", ctypes.c_ulong),
        ("save_under", ctypes.c_int),
        ("colormap", ctypes.c_ulong),
        ("map_installed", ctypes.c_int),
        ("map_state", ctypes.c_int),
        ("all_event_masks", ctypes.c_long),
        ("your_event_mask", ctypes.c_long),
        ("do_not_propagate_mask", ctypes.c_long),
        ("override_redirect", ctypes.c_int),
        ("screen", ctypes.c_void_p),
    ]


def atom(display, name):
    return X11.XInternAtom(display, name.encode(), False)


def client_windows(display, root, client_list_atom):
    actual_type = ctypes.c_ulong()
    actual_format = ctypes.c_int()
    count = ctypes.c_ulong()
    after = ctypes.c_ulong()
    data = ctypes.POINTER(ctypes.c_ulong)()
    status = X11.XGetWindowProperty(
        display, root, client_list_atom, 0, 4096, False, 33,  # XA_WINDOW
        ctypes.byref(actual_type), ctypes.byref(actual_format),
        ctypes.byref(count), ctypes.byref(after), ctypes.byref(data))
    if status != 0 or not data:
        return []
    windows = [data[i] for i in range(count.value)]
    X11.XFree(data)
    return windows


def window_class(display, window):
    # WM_CLASS is two NUL-separated strings; read raw bytes.
    actual_type = ctypes.c_ulong()
    actual_format = ctypes.c_int()
    count = ctypes.c_ulong()
    after = ctypes.c_ulong()
    data = ctypes.POINTER(ctypes.c_ubyte)()
    status = X11.XGetWindowProperty(
        display, window, atom(display, "WM_CLASS"), 0, 256, False, 0,
        ctypes.byref(actual_type), ctypes.byref(actual_format),
        ctypes.byref(count), ctypes.byref(after), ctypes.byref(data))
    if status != 0 or not data:
        return ""
    raw = bytes(bytearray(data[i] for i in range(count.value)))
    X11.XFree(data)
    return raw.decode("utf-8", "ignore").lower()


def active_window(display, root, active_atom):
    actual_type = ctypes.c_ulong()
    actual_format = ctypes.c_int()
    count = ctypes.c_ulong()
    after = ctypes.c_ulong()
    data = ctypes.POINTER(ctypes.c_ulong)()
    status = X11.XGetWindowProperty(
        display, root, active_atom, 0, 1, False, 33,  # XA_WINDOW
        ctypes.byref(actual_type), ctypes.byref(actual_format),
        ctypes.byref(count), ctypes.byref(after), ctypes.byref(data))
    if status != 0 or not data or count.value == 0:
        return 0
    window = data[0]
    X11.XFree(data)
    return window


def send_state(display, root, window, state_atom, value_atom):
    event = XClientMessageEvent()
    event.type = 33  # ClientMessage
    event.display = display
    event.window = window
    event.message_type = state_atom
    event.format = 32
    event.data.l[0] = 1  # _NET_WM_STATE_ADD
    event.data.l[1] = value_atom
    event.data.l[2] = 0
    event.data.l[3] = 1  # source: application
    # SubstructureRedirectMask | SubstructureNotifyMask
    X11.XSendEvent(display, root, False, (1 << 20) | (1 << 19),
                   ctypes.byref(event))


def main():
    seconds = float(sys.argv[1]) if len(sys.argv) > 1 else 330
    display = X11.XOpenDisplay(None)
    if not display:
        return 1
    root = X11.XDefaultRootWindow(display)
    client_list = atom(display, "_NET_CLIENT_LIST")
    state = atom(display, "_NET_WM_STATE")
    below = atom(display, "_NET_WM_STATE_BELOW")
    skip_taskbar = atom(display, "_NET_WM_STATE_SKIP_TASKBAR")
    skip_pager = atom(display, "_NET_WM_STATE_SKIP_PAGER")
    active_atom = atom(display, "_NET_ACTIVE_WINDOW")
    deadline = time.time() + seconds
    while time.time() < deadline:
        kiosk = 0
        small = []
        for window in client_windows(display, root, client_list):
            attrs = XWindowAttributes()
            if not X11.XGetWindowAttributes(
                    display, window, ctypes.byref(attrs)):
                continue
            if attrs.map_state != 2:  # IsViewable
                continue
            if "chromium" not in window_class(display, window):
                continue
            # The fullscreen kiosk (1920x1280) must never be
            # lowered; remember it to hand focus back.
            if attrs.width > 520 or attrs.height > 820:
                kiosk = window
                continue
            small.append(window)
            send_state(display, root, window, state, below)
            send_state(display, root, window, state, skip_taskbar)
            send_state(display, root, window, state, skip_pager)
            X11.XLowerWindow(display, window)
        # Session windows steal focus on launch/navigation;
        # give it straight back to the kiosk panel.
        if kiosk and active_window(display, root, active_atom) in small:
            event = XClientMessageEvent()
            event.type = 33  # ClientMessage
            event.display = display
            event.window = kiosk
            event.message_type = active_atom
            event.format = 32
            event.data.l[0] = 1  # source: application
            event.data.l[1] = 0  # timestamp: CurrentTime
            X11.XSendEvent(display, root, False,
                           (1 << 20) | (1 << 19), ctypes.byref(event))
            X11.XRaiseWindow(display, kiosk)
        X11.XFlush(display)
        time.sleep(0.5)
    X11.XCloseDisplay(display)
    return 0


if __name__ == "__main__":
    sys.exit(main())
