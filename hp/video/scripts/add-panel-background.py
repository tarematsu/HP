#!/usr/bin/env python3
"""Save a generated anime background into the panel pool.

Usage: add-panel-background.py <image> [YYYY-MM-DD] [slug]

Converts the image to a 1920px-wide WebP under
public/panel-bg/ and appends it to manifest.json. Entries
are never removed: every generated background stays in the
pool forever, and panel.js draws one per JST day by a
date-seeded hash (random across the saved pool long-term).
Re-running for the same date+slug overwrites that file and
does not duplicate the manifest entry.
"""
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "public"
POOL_DIR = PUBLIC / "panel-bg"
MANIFEST = POOL_DIR / "manifest.json"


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
    POOL_DIR.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as image:
        image = image.convert("RGB")
        if image.width > 1920:
            height = round(image.height * 1920 / image.width)
            image = image.resize((1920, height), Image.LANCZOS)
        image.save(POOL_DIR / name, "WEBP", quality=82, method=6)
    manifest = {"images": ["/panel-bg.svg"]}
    if MANIFEST.exists():
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    entry = f"/panel-bg/{name}"
    if entry not in manifest["images"]:
        manifest["images"].append(entry)
    MANIFEST.write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    size = (POOL_DIR / name).stat().st_size
    print(f"saved {entry} ({size} bytes), pool={len(manifest['images'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
