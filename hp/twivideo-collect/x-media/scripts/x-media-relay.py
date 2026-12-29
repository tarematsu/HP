#!/usr/bin/env python3
"""Loopback relay for the adult_witch media backfill on the tablet.

The extension POSTs playable video.twimg.com URLs in batches and a
final /done with stats. This relay dedups, then imports in chunks
of 200 through the existing TwiVideo import endpoint with the
paired-device secret (same file as collect-relay.py). No
classification 'anime' is sent (whole account goes to the anime feed; HD+ retention applies)
apply. Result: ~/.local/state/felis-twivideo/
x-media-adult-witch-last.json. Stdlib only.
"""
import json
import re
import sys
import time
import urllib.request
import urllib.error
from collections import Counter
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

PORT = 17332
IMPORT_URL = "https://homepanel-cloud.tarematsu.workers.dev/v1/native/twivideo-import"
SOURCE_URL = "https://x.com/adult_witch/media"
SECRET_FILE = Path.home() / ".config/felis/twivideo-pairing.txt"
STATE_DIR = Path.home() / ".local/state/felis-twivideo"
RESULT_FILE = STATE_DIR / "x-media-adult-witch-last.json"
CHUNK = 200
TIMEOUT_SEC = 1800

urls = []
seen = set()
state = {"done": False, "stats": None, "progress": None}


def import_chunk(chunk):
    secret = SECRET_FILE.read_text().strip()
    body = json.dumps({
        "sourceUrl": SOURCE_URL,
        "sourceAccount": "adult_witch",
        "classification": "anime",
        "urls": chunk,
    }).encode()
    request = urllib.request.Request(
        IMPORT_URL, data=body, method="POST",
        headers={"Content-Type": "application/json",
                 "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) "
                               "AppleWebKit/537.36 (KHTML, like Gecko) "
                               "Chrome/156.0 Safari/537.36",
                 "Authorization": "Bearer " + secret})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return {"status": response.status,
                    "response": response.read().decode(errors="ignore")[:500]}
    except urllib.error.HTTPError as error:
        return {"status": error.code,
                "response": error.read().decode(errors="ignore")[:500]}
    except Exception as error:
        return {"status": None, "error": str(error)[:300]}


def finish():
    dims = Counter()
    for url in urls:
        m = re.search(r"/(\d{2,5}x\d{2,5})/", url)
        dims[m.group(1) if m else "nodim"] += 1
    # Persist collected URLs (600) so a failed import (e.g. cloud
    # deploy not finished) can be retried without re-scraping.
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    urls_file = STATE_DIR / "x-media-adult-witch-urls.txt"
    urls_file.write_text("\n".join(urls) + ("\n" if urls else ""))
    urls_file.chmod(0o600)
    imports = []
    for i in range(0, len(urls), CHUNK):
        imports.append(import_chunk(urls[i:i + CHUNK]))
        print(f"import chunk {i // CHUNK + 1}: {imports[-1]}", flush=True)
    result = {
        "at": int(time.time() * 1000),
        "sourceUrl": SOURCE_URL,
        "collectedUrls": len(urls),
        "dims": dict(dims.most_common()),
        "stats": state["stats"],
        "imports": imports,
        "ok": bool(urls) and all(
            200 <= (item.get("status") or 0) < 300 for item in imports),
    }
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    RESULT_FILE.write_text(json.dumps(result, ensure_ascii=False))
    print(json.dumps(result, ensure_ascii=False), flush=True)
    return result


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        length = min(int(self.headers.get("Content-Length") or 0), 512 * 1024)
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except Exception:
            payload = {}
        if self.path == "/batch":
            added = 0
            for url in payload.get("urls", []):
                if (isinstance(url, str)
                        and url.startswith("https://video.twimg.com/")
                        and url not in seen):
                    seen.add(url)
                    urls.append(url)
                    added += 1
            print(f"batch +{added} total={len(urls)}", flush=True)
        elif self.path == "/progress":
            state["progress"] = payload
            print(f"progress {json.dumps(payload, ensure_ascii=False)}",
                  flush=True)
        elif self.path == "/done":
            state["stats"] = payload
            state["done"] = True
        else:
            self.send_response(404)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"ok")


def main():
    server = HTTPServer(("127.0.0.1", PORT), Handler)
    print(f"x-media relay listening on 127.0.0.1:{PORT}", flush=True)
    deadline = time.time() + TIMEOUT_SEC
    while time.time() < deadline and not state["done"]:
        server.timeout = max(1, min(30, deadline - time.time()))
        server.handle_request()
    if not state["done"]:
        state["stats"] = {"errors": ["relay-timeout"],
                          "progress": state["progress"]}
    finish()
    return 0


if __name__ == "__main__":
    sys.exit(main())
