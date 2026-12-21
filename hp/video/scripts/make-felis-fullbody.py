#!/usr/bin/env python3
"""Build public/felis/felis-full.webp from a generated full-body Felis.

The source is an image-model extension of the avatar illustration
(public/felis/felis.webp) on a flat magenta (#FF00FF) background.
This script chroma-keys the magenta out, despills the edges, crops
to the figure and downscales to the panel sprite size.

Usage: python3 scripts/make-felis-fullbody.py <source-image>
Requires Pillow and numpy (build-time only; nothing ships to the panel).
"""
import os
import sys

import numpy as np
from PIL import Image

WIDTH = 360


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    rgb = np.array(Image.open(sys.argv[1]).convert("RGB")).astype(np.int16)
    red, green, blue = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    # Magenta-ness: high only on the flat background, low on skin,
    # blonde hair, cream ribbon and the teal dress alike.
    magenta = np.minimum(red, blue) - green
    alpha = 255 - np.clip((magenta - 35) / (170 - 35), 0, 1) * 255
    out = np.dstack([rgb, alpha]).astype(np.uint8)
    # Despill semi-transparent edge pixels toward the green channel.
    edge = (alpha < 250) & (magenta > 10)
    cap = out[:, :, 1].astype(int) + 35
    out[edge, 0] = np.minimum(out[edge, 0], cap[edge])
    out[edge, 2] = np.minimum(out[edge, 2], cap[edge])

    img = Image.fromarray(out, "RGBA")
    bbox = img.getchannel("A").getbbox()
    pad = 10
    img = img.crop((
        max(0, bbox[0] - pad), max(0, bbox[1] - pad),
        min(img.width, bbox[2] + pad), min(img.height, bbox[3] + pad),
    ))
    img = img.resize((WIDTH, round(img.height * WIDTH / img.width)),
                     Image.LANCZOS)
    dest = os.path.join(os.path.dirname(__file__), "..", "public",
                        "felis", "felis-full.webp")
    img.save(dest, quality=84, alpha_quality=92, method=6)
    print(f"{dest}: {img.width}x{img.height}, {os.path.getsize(dest)} bytes")


if __name__ == "__main__":
    main()
