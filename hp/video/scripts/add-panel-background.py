#!/usr/bin/env python3
"""Save a generated anime background onto the tablet.

Usage: add-panel-background.py <image> [YYYY-MM-DD] [slug]

Backgrounds are stored on the tablet itself
(/home/felis-gadget/panel-bg/), never in the repo
(2026-12-24 user instruction). The image is converted to
a 1920px-wide WebP locally, copied to the tablet over
SSH, and installed there; the conversation bridge serves
the pool to the panel on loopback. Entries are never
removed: every generated background stays forever, and
panel.js draws one per JST day by a date-seeded hash
(random across the saved pool long-term). Re-running for
the same date+slug overwrites that file only.
"""
import re
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from PIL import Image

TABLET_SSH = Path.home() / "workspace/ssh/tablet.sh"
POOL_DIR = "/home/felis-gadget/panel-bg"


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    source = Path(sys.argv[1]).expanduser()
    date = sys.argv[2] if len(sys.argv) > 2 else datetime.now(
        ZoneInfo("Asia/Tokyo")).strftime("%Y-%m-%d")
    slug = sys.argv[3] if len(sys.argv) > 3 else "anime-room"
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
        raise SystemExit(f"bad date: {date}")
    slug = re.sub(r"[^a-z0-9-]+", "-", slug.lower()).strip("-") or "anime-room"
    name = f"{date}-{slug}.webp"
    with tempfile.TemporaryDirectory() as tmp:
        local = Path(tmp) / name
        with Image.open(source) as image:
            image = image.convert("RGB")
            if image.width > 1920:
                height = round(image.height * 1920 / image.width)
                image = image.resize((1920, height), Image.LANCZOS)
            image.save(local, "WEBP", quality=82, method=6)
        data = local.read_bytes()
    # Stream over the tablet SSH helper; install as
    # felis-gadget so the bridge (ProtectHome=read-only)
    # can serve it. Existing pool files are untouched.
    remote = (
        f"sudo -n install -d -o felis-gadget -g felis-gadget {POOL_DIR} && "
        f"cat > /tmp/{name} && "
        f"sudo -n install -o felis-gadget -g felis-gadget -m 644 "
        f"/tmp/{name} {POOL_DIR}/{name} && rm /tmp/{name} && "
        f"sudo -n ls {POOL_DIR} | wc -l")
    result = subprocess.run(
        [str(TABLET_SSH), remote], input=data,
        capture_output=True, check=True)
    pool = result.stdout.decode().strip().splitlines()[-1]
    print(f"saved tablet:{POOL_DIR}/{name} ({len(data)} bytes), pool={pool}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
