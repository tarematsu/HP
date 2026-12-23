#!/usr/bin/env python3
"""Build public/felis/felis-full.webp from a generated full-body Felis.

The source is an image-model extension of the avatar illustration
(public/felis/felis.webp) on a flat magenta (#FF00FF) background.
This script chroma-keys the magenta out, despills the edges, crops
to the figure and downscales to the panel sprite size.

Usage: python3 scripts/make-felis-fullbody.py <source-image>
       python3 scripts/make-felis-fullbody.py --sheet <turnaround-sheet>

--sheet slices a five-view turnaround sheet (front, side,
back, from-above, from-below in one row on magenta) into
felis-full.webp plus felis-side/back/top/bottom.webp, all
at one scale so her height matches across views.
Requires Pillow and numpy (build-time only; nothing ships to the panel).
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

WIDTH = 720
TARGET_RATIO = 360 / 1124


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
    # Band within 4px of anything not fully opaque
    # (the high-res sprite carries a wider fringe).
    near = alpha < 250
    for _ in range(4):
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


def keyed(path: str) -> Image.Image:
    rgb = np.array(Image.open(path).convert("RGB")).astype(np.int16)
    magenta = np.minimum(rgb[:, :, 0], rgb[:, :, 2]) - rgb[:, :, 1]
    alpha = 255 - np.clip((magenta - 35) / (170 - 35), 0, 1) * 255
    return Image.fromarray(
        defringe(np.dstack([rgb, alpha]).astype(np.uint8)), "RGBA")


def save_sprite(img: Image.Image, name: str, scale: float) -> None:
    img = img.resize((round(img.width * scale),
                      round(img.height * scale)), Image.LANCZOS)
    img = Image.fromarray(defringe(np.array(img)), "RGBA")
    dest = os.path.join(os.path.dirname(__file__), "..", "public",
                        "felis", name)
    img.save(dest, quality=90, alpha_quality=95, method=6)
    print(f"{dest}: {img.width}x{img.height}, "
          f"{os.path.getsize(dest)} bytes")


def sheet(path: str) -> None:
    img = keyed(path)
    alpha = np.array(img)[:, :, 3] > 40
    cols = alpha.any(axis=0)
    runs, i = [], 0
    while i < len(cols):
        if cols[i]:
            j = i
            while j < len(cols) and cols[j]:
                j += 1
            runs.append((i, j))
            i = j
        else:
            i += 1
    names = ["felis-full.webp", "felis-side.webp", "felis-back.webp",
             "felis-top.webp", "felis-bottom.webp"]
    if len(runs) != len(names):
        raise SystemExit(f"expected {len(names)} figures, got {len(runs)}")
    crops = []
    for a, b in runs:
        sub = img.crop((max(0, a - 6), 0, min(img.width, b + 6),
                        img.height))
        bbox = sub.getchannel("A").getbbox()
        crops.append(sub.crop((
            max(0, bbox[0] - 6), max(0, bbox[1] - 6),
            min(sub.width, bbox[2] + 6),
            min(sub.height, bbox[3] + 6))))
    # One scale for every view (front lands at WIDTH) so her
    # height does not jump when she turns.
    scale = WIDTH / crops[0].width
    for crop, name in zip(crops, names):
        save_sprite(crop, name, scale)


def upscale_views() -> None:
    """Double the turnaround views already in public/felis.

    The front sprite is regenerated at WIDTH from a high-res
    source; the side/back/top/bottom views only exist at the
    old size, so they are Lanczos-doubled with a mild unsharp
    mask to sit at the same scale without a redraw changing
    the design. Idempotent: views already tall are skipped.
    """
    base = os.path.join(os.path.dirname(__file__), "..", "public", "felis")
    for name in ["felis-side.webp", "felis-back.webp",
                 "felis-top.webp", "felis-bottom.webp"]:
        dest = os.path.join(base, name)
        img = Image.open(dest).convert("RGBA")
        if img.height >= 2000:
            print(f"{dest}: already {img.width}x{img.height}")
            continue
        img = img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
        img = img.filter(ImageFilter.UnsharpMask(radius=2, percent=65, threshold=2))
        img = Image.fromarray(defringe(np.array(img)), "RGBA")
        img.save(dest, quality=84, alpha_quality=92, method=6)
        print(f"{dest}: {img.width}x{img.height}, {os.path.getsize(dest)} bytes")


def main() -> None:
    if len(sys.argv) == 2 and sys.argv[1] == "--upscale-views":
        upscale_views()
        return
    if len(sys.argv) == 3 and sys.argv[1] == "--sheet":
        sheet(sys.argv[2])
        return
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
    # Pad (never stretch) to the sprite aspect the panel's
    # part polygons were measured in.
    target_w = round(img.height * TARGET_RATIO)
    if target_w > img.width:
        padded = Image.new("RGBA", (target_w, img.height))
        padded.alpha_composite(img, ((target_w - img.width) // 2, 0))
        img = padded
    img = img.resize((WIDTH, round(img.height * WIDTH / img.width)),
                     Image.LANCZOS)
    # Lanczos mixes edge colours again, so defringe once more at
    # the final size; this is the pass that actually ships.
    img = Image.fromarray(defringe(np.array(img)), "RGBA")
    dest = os.path.join(os.path.dirname(__file__), "..", "public",
                        "felis", "felis-full.webp")
    img.save(dest, quality=90, alpha_quality=95, method=6)
    print(f"{dest}: {img.width}x{img.height}, {os.path.getsize(dest)} bytes")


if __name__ == "__main__":
    main()
