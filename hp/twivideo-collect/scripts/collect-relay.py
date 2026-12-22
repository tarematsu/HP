#!/usr/bin/env python3
"""Local relay for TwiVideo collection on the tablet.

The Chromium extension (../extension) gathers /api/video.php
links from twivideo.net and POSTs them here on loopback.
This relay resolves each API link's redirect to the final
video.twimg.com URL (30-day cache, like the native
collector), then imports up to 200 URLs to the cloud
endpoint with the paired-device secret stored in
~/.config/felis/twivideo-pairing.txt (mode 600; registered
through the pairing flow, never embedded in code).

One-shot: exits after one /collect or a 5-minute timeout.
Result is written to ~/.local/state/felis-twivideo/last.json
and printed. Stdlib only.
"""
import json
import os
import sys
import time
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlparse

PORT = 17331
IMPORT_URL = "https://homepanel-cloud.tarematsu.workers.dev/v1/native/twivideo-import"
SECRET_FILE = Path.home() / ".config/felis/twivideo-pairing.txt"
STATE_DIR = Path.home() / ".local/state/felis-twivideo"
CACHE_FILE = STATE_DIR / "resolved-cache.tsv"
RESULT_FILE = STATE_DIR / "last.json"
MAX_IMPORT = 200
CACHE_TTL_MS = 30 * 24 * 3600 * 1000
ALLOWED_REDIRECT_HOSTS = {"twivideo.net", "www.twivideo.net", "video.twimg.com"}
USER_AGENT = "Mozilla/5.0 (Android 12; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def resolve_api_url(api_url):
    current = api_url
    for _ in range(5):
        host = urlparse(current).hostname or ""
        if host not in ALLOWED_REDIRECT_HOSTS:
            return None
        request = urllib.request.Request(
            current, method="GET", headers={"User-Agent": USER_AGENT})
        try:
            with OPENER.open(request, timeout=15) as response:
                final = response.geturl()
        except urllib.error.HTTPError as error:
            location = error.headers.get("Location") if error.headers else None
            if error.code not in (301, 302, 303, 307, 308) or not location:
                return None
            final = urllib.request.urljoin(current, location)
        except Exception:
            return None
        final_host = urlparse(final).hostname or ""
        if final_host == "video.twimg.com":
            return final
        if final == current:
            return None
        current = final
    return None


def load_cache(now_ms):
    cache = {}
    try:
        for line in CACHE_FILE.read_text().splitlines():
            parts = line.split("\t")
            if len(parts) == 3 and int(parts[0]) > now_ms:
                cache[parts[1]] = parts[2]
    except Exception:
        pass
    return cache


def save_cache(cache, now_ms):
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    lines = [f"{now_ms + CACHE_TTL_MS}\t{api}\t{final}"
             for api, final in sorted(cache.items())]
    CACHE_FILE.write_text("\n".join(lines) + ("\n" if lines else ""))


def collect(api_urls, direct_urls, pages=None):
    now_ms = int(time.time() * 1000)
    cache = load_cache(now_ms)
    resolved = []
    pending = []
    for api_url in api_urls:
        if api_url in cache:
            resolved.append(cache[api_url])
        else:
            pending.append(api_url)
    failed = 0
    if pending:
        with ThreadPoolExecutor(max_workers=8) as pool:
            for api_url, final in zip(pending, pool.map(resolve_api_url, pending)):
                if final:
                    cache[api_url] = final
                    resolved.append(final)
                else:
                    failed += 1
    save_cache(cache, now_ms)
    final_urls = []
    for url in resolved + direct_urls:
        if url not in final_urls and len(final_urls) < MAX_IMPORT:
            final_urls.append(url)
    result = {
        "at": now_ms, "apiUrls": len(api_urls),
        "resolved": len(resolved), "failed": failed,
        "direct": len(direct_urls), "importing": len(final_urls),
        # Per-page scroll diagnostics from the extension
        # (steps / scrollTop / scrollHeight / atBottom) so
        # a run that leaves a page mid-scroll is visible.
        "pages": pages or [],
    }
    if not final_urls:
        result["ok"] = False
        result["error"] = "no-video-urls"
        return result
    secret = SECRET_FILE.read_text().strip()
    body = json.dumps({
        "sourceUrl": "https://twivideo.net/?trending",
        "urls": final_urls,
    }).encode()
    request = urllib.request.Request(
        IMPORT_URL, data=body, method="POST",
        headers={"Content-Type": "application/json",
                 # Cloudflare rejects the default Python UA
                 # (error 1010); present as a browser.
                 "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) "
                               "AppleWebKit/537.36 (KHTML, like Gecko) "
                               "Chrome/156.0 Safari/537.36",
                 "Authorization": "Bearer " + secret})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            payload = response.read().decode(errors="ignore")[:500]
            result["ok"] = 200 <= response.status < 300
            result["status"] = response.status
            result["response"] = payload
    except urllib.error.HTTPError as error:
        result["ok"] = False
        result["status"] = error.code
        result["response"] = error.read().decode(errors="ignore")[:500]
    except Exception as error:
        result["ok"] = False
        result["error"] = str(error)[:300]
    return result


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_OPTIONS(self):
        # CORS / Private-Network-Access preflight from the
        # extension content script on twivideo.net.
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        if self.path != "/collect":
            self.send_response(404)
            self.end_headers()
            return
        length = min(int(self.headers.get("Content-Length") or 0), 512 * 1024)
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except Exception:
            payload = {}
        api_urls = [u for u in payload.get("apiUrls", [])
                    if isinstance(u, str)
                    and u.startswith(("https://twivideo.net/api/video.php?id=",
                                      "https://www.twivideo.net/api/video.php?id="))][:240]
        direct_urls = [u for u in payload.get("urls", [])
                       if isinstance(u, str)
                       and u.startswith(("https://video.twimg.com/",
                                         "https://pbs.twimg.com/"))][:80]
        pages = []
        for entry in payload.get("pages", [])[:3]:
            if isinstance(entry, dict):
                pages.append({
                    key: entry.get(key)
                    for key in ("page", "apiAdded", "apiTotal", "steps",
                                "scrollTop", "scrollHeight",
                                "clientHeight", "atBottom")
                    if isinstance(entry.get(key), (str, int, bool))
                })
        result = collect(api_urls, direct_urls, pages)
        STATE_DIR.mkdir(parents=True, exist_ok=True)
        RESULT_FILE.write_text(json.dumps(result, ensure_ascii=False))
        print(json.dumps(result, ensure_ascii=False), flush=True)
        body = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    server = HTTPServer(("127.0.0.1", PORT), Handler)
    server.timeout = 300
    print(f"twivideo relay listening on 127.0.0.1:{PORT}", flush=True)
    # Serve until one /collect completes (preflights and any
    # stray requests do not end the session) or 5-min timeout.
    deadline = time.time() + 300
    while time.time() < deadline:
        server.timeout = max(1, deadline - time.time())
        server.handle_request()
        if RESULT_FILE.exists() and \
                RESULT_FILE.stat().st_mtime >= deadline - 300:
            break
    return 0


if __name__ == "__main__":
    sys.exit(main())
