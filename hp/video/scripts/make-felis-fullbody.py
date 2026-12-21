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


def defringe(rgba: np.ndarray) -> np.ndarray:
    """Remove the magenta fringe left around the silhouette.

    Edge pixels that still carry magenta (min(R, B) well above G,
    which skin, blonde hair, cream ribbon and the teal dress never
    do) get their blue capped at the green channel and red pulled
    down by most of the excess, so the outline reads as warm line
    art instead of a purple halo on the dark panel. Fully
    transparent pixels are zeroed so their magenta RGB cannot
    bleed back in when the canvas scales the sprite.
    """
    out = rgba.astype(np.int16)
    alpha = out[:, :, 3]
    # Band within 2px of anything not fully opaque.
    near = alpha < 250
    for _ in range(2):
        grown = near.copy()
        grown[1:, :] |= near[:-1, :]
        grown[:-1, :] |= near[1:, :]
        grown[:, 1:] |= near[:, :-1]
        grown[:, :-1] |= near[:, 1:]
        near = grown
    magenta = np.minimum(out[:, :, 0], out[:, :, 2]) - out[:, :, 1]
    mask = near & (magenta > 6) & (alpha > 8)
    excess = np.maximum(out[:, :, 2] - out[:, :, 1], 0)
    out[:, :, 2] = np.where(mask, out[:, :, 1], out[:, :, 2])
    out[:, :, 0] = np.where(
        mask, np.maximum(out[:, :, 0] - np.round(excess * 0.7), 0),
        out[:, :, 0])
    out[alpha <= 8, :3] = 0
    return np.clip(out, 0, 255).astype(np.uint8)


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    rgb = np.array(Image.open(sys.argv[1]).convert("RGB")).astype(np.int16)
    red, green, blue = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    # Magenta-ness: high only on the flat background, low on skin,
    # blonde hair, cream ribbon and the teal dress alike.
    magenta = np.minimum(red, blue) - green
    alpha = 255 - np.clip((magenta - 35) / (170 - 35), 0, 1) * 255
    out = defringe(np.dstack([rgb, alpha]).astype(np.uint8))

    img = Image.fromarray(out, "RGBA")
    bbox = img.getchannel("A").getbbox()
    pad = 10
    img = img.crop((
        max(0, bbox[0] - pad), max(0, bbox[1] - pad),
        min(img.width, bbox[2] + pad), min(img.height, bbox[3] + pad),
    ))
    img = img.resize((WIDTH, round(img.height * WIDTH / img.width)),
                     Image.LANCZOS)
    # Lanczos mixes edge colours again, so defringe once more at
    # the final size; this is the pass that actually ships.
    img = Image.fromarray(defringe(np.array(img)), "RGBA")
    dest = os.path.join(os.path.dirname(__file__), "..", "public",
                        "felis", "felis-full.webp")
    img.save(dest, quality=84, alpha_quality=92, method=6)
    print(f"{dest}: {img.width}x{img.height}, {os.path.getsize(dest)} bytes")


if __name__ == "__main__":
    main()
