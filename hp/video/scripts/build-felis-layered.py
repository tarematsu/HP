#!/usr/bin/env python3
"""Build the front-facing layered Felis sprite for the Web panel.

Input is the generated full-body illustration on a plain white
background (2026-12-23). The script removes the background by
edge-connected flood fill, crops to the figure, then separates
the illustration into fine named layers (tail, back hair, legs,
shoes, skirt, torso, upper arms, forearms, sleeves, chest bow,
cream strands, face, ears, bangs, side locks, eyes, brows,
mouth, hair ribbon) plus an inpainted body-base underlay that
plugs gaps when a part rotates. Each layer is a cropped WebP;
manifest.json records its placement and joint in normalized
sprite coordinates, mirrored by FELIS2D_LAYERS in felis2d.js.

Usage:
  build-felis-layered.py <source.webp> [output-dir]
Default output: hp/video/public/felis/layers/
Also writes ../felis-layered.webp (flat composite / fallback).
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

# Crop in source-normalized coordinates: figure bbox plus a
# small margin, centred on the body axis (x=0.505).
CROP = (0.11, 0.015, 0.90, 1.0)
OUT_H = 2048

# Layer polygons in SOURCE-normalized coordinates, traced on
# the generated illustration. `joint` is the rotation pivot,
# `order` the draw order (back to front), `subtract` lists
# polygons erased from this layer so a moving neighbour does
# not leave a duplicate ghost behind.
LAYERS = [
    # name, joint, polygon, subtract
    ("tailUpper", (0.63, 0.60),
     [(0.72, 0.405), (0.775, 0.40), (0.83, 0.455), (0.815, 0.515),
      (0.745, 0.525), (0.725, 0.475)], ["skirt", "strandR"]),
    ("tail", (0.615, 0.605),
     [(0.585, 0.585), (0.70, 0.565), (0.815, 0.575), (0.86, 0.615),
      (0.845, 0.675), (0.755, 0.70), (0.65, 0.68), (0.585, 0.63)],
     ["skirt"]),
    ("hairBackL", (0.36, 0.10),
     [(0.335, 0.07), (0.27, 0.12), (0.225, 0.22), (0.20, 0.33),
      (0.175, 0.43), (0.20, 0.485), (0.27, 0.46), (0.33, 0.38),
      (0.36, 0.28), (0.39, 0.18), (0.40, 0.10)],
     ["armL", "foreL", "sleeveL", "torso", "skirt"]),
    ("hairBackR", (0.60, 0.10),
     [(0.585, 0.07), (0.665, 0.12), (0.72, 0.22), (0.765, 0.33),
      (0.79, 0.43), (0.755, 0.48), (0.68, 0.45), (0.62, 0.37),
      (0.585, 0.27), (0.555, 0.17), (0.54, 0.10)],
     ["armR", "foreR", "sleeveR", "torso", "skirt"]),
    ("legL", (0.42, 0.605),
     [(0.365, 0.60), (0.475, 0.60), (0.465, 0.73), (0.455, 0.865),
      (0.385, 0.865), (0.375, 0.73)], []),
    ("legR", (0.545, 0.605),
     [(0.495, 0.60), (0.60, 0.60), (0.59, 0.73), (0.58, 0.865),
      (0.51, 0.865), (0.50, 0.73)], []),
    ("shoeL", (0.42, 0.86),
     [(0.36, 0.845), (0.47, 0.845), (0.475, 0.99), (0.355, 0.99)], []),
    ("shoeR", (0.545, 0.86),
     [(0.495, 0.845), (0.60, 0.845), (0.605, 0.99), (0.49, 0.99)], []),
    ("skirt", (0.48, 0.37),
     [(0.325, 0.36), (0.635, 0.36), (0.72, 0.44), (0.79, 0.545),
      (0.735, 0.615), (0.55, 0.63), (0.32, 0.625), (0.175, 0.60),
      (0.155, 0.535), (0.235, 0.435), (0.225, 0.66), (0.275, 0.68),
      (0.29, 0.60)],
     ["foreL", "foreR", "strandL", "strandR"]),
    ("torso", (0.48, 0.375),
     [(0.345, 0.235), (0.615, 0.235), (0.645, 0.32), (0.625, 0.39),
      (0.335, 0.39), (0.32, 0.315)],
     ["chestBow", "strandL", "strandR", "armL", "armR"]),
    ("armL", (0.355, 0.265),
     [(0.325, 0.25), (0.395, 0.255), (0.375, 0.345), (0.335, 0.40),
      (0.285, 0.395), (0.295, 0.315)], ["sleeveL"]),
    ("armR", (0.605, 0.265),
     [(0.565, 0.255), (0.64, 0.25), (0.67, 0.315), (0.675, 0.395),
      (0.625, 0.40), (0.59, 0.345)], ["sleeveR"]),
    ("sleeveL", (0.355, 0.27),
     [(0.295, 0.255), (0.40, 0.25), (0.42, 0.315), (0.395, 0.365),
      (0.30, 0.36), (0.285, 0.305)], []),
    ("sleeveR", (0.605, 0.27),
     [(0.56, 0.25), (0.665, 0.255), (0.685, 0.305), (0.665, 0.36),
      (0.565, 0.365), (0.545, 0.315)], []),
    ("strandL", (0.34, 0.275),
     [(0.325, 0.27), (0.365, 0.275), (0.355, 0.42), (0.335, 0.52),
      (0.315, 0.515), (0.32, 0.40)], []),
    ("strandR", (0.575, 0.14),
     [(0.56, 0.135), (0.60, 0.14), (0.595, 0.34), (0.58, 0.535),
      (0.555, 0.53), (0.555, 0.33)], []),
    ("foreL", (0.31, 0.39),
     [(0.285, 0.375), (0.345, 0.385), (0.295, 0.475), (0.24, 0.535),
      (0.185, 0.525), (0.20, 0.465), (0.255, 0.41)], ["strandL"]),
    ("foreR", (0.65, 0.39),
     [(0.62, 0.385), (0.68, 0.375), (0.71, 0.41), (0.765, 0.465),
      (0.78, 0.53), (0.72, 0.54), (0.67, 0.475)], ["strandR"]),
    ("chestBow", (0.475, 0.29),
     [(0.39, 0.262), (0.56, 0.262), (0.565, 0.315), (0.505, 0.345),
      (0.475, 0.325), (0.44, 0.345), (0.385, 0.315)], []),
    ("face", (0.465, 0.205),
     [(0.35, 0.115), (0.40, 0.085), (0.53, 0.085), (0.58, 0.12),
      (0.575, 0.175), (0.515, 0.205), (0.465, 0.212), (0.405, 0.20),
      (0.355, 0.17)],
     ["eyeL", "eyeR", "mouth", "browL", "browR", "bangs",
      "lockL", "lockR", "hairRibbon"]),
    ("bangs", (0.465, 0.075),
     [(0.335, 0.13), (0.35, 0.07), (0.42, 0.045), (0.52, 0.045),
      (0.585, 0.075), (0.60, 0.135), (0.555, 0.125), (0.525, 0.155),
      (0.485, 0.125), (0.45, 0.15), (0.415, 0.12), (0.375, 0.145)],
     ["hairRibbon"]),
    ("lockL", (0.36, 0.09),
     [(0.325, 0.075), (0.385, 0.09), (0.375, 0.19), (0.355, 0.285),
      (0.315, 0.30), (0.295, 0.20), (0.305, 0.115)], []),
    ("lockR", (0.575, 0.09),
     [(0.55, 0.09), (0.615, 0.075), (0.635, 0.115), (0.64, 0.21),
      (0.615, 0.30), (0.575, 0.285), (0.56, 0.19)],
     ["hairRibbon"]),
    ("earL", (0.355, 0.105),
     [(0.295, 0.062), (0.345, 0.045), (0.395, 0.075), (0.40, 0.115),
      (0.345, 0.13), (0.31, 0.105)], []),
    ("earR", (0.575, 0.09),
     [(0.525, 0.065), (0.565, 0.032), (0.615, 0.055), (0.625, 0.10),
      (0.57, 0.12), (0.53, 0.10)], ["hairRibbon"]),
    ("eyeL", (0.405, 0.153),
     [(0.378, 0.14), (0.405, 0.133), (0.432, 0.14), (0.43, 0.162),
      (0.405, 0.168), (0.38, 0.162)], []),
    ("eyeR", (0.53, 0.148),
     [(0.503, 0.135), (0.53, 0.128), (0.557, 0.135), (0.555, 0.157),
      (0.53, 0.163), (0.505, 0.157)], []),
    ("browL", (0.405, 0.136),
     [(0.378, 0.132), (0.432, 0.13), (0.432, 0.14), (0.378, 0.142)], []),
    ("browR", (0.53, 0.131),
     [(0.503, 0.127), (0.557, 0.125), (0.557, 0.135), (0.503, 0.137)], []),
    ("mouth", (0.47, 0.183),
     [(0.445, 0.175), (0.495, 0.175), (0.49, 0.192), (0.45, 0.192)], []),
    ("hairRibbon", (0.61, 0.105),
     [(0.545, 0.082), (0.615, 0.075), (0.675, 0.09), (0.67, 0.13),
      (0.615, 0.155), (0.595, 0.13), (0.555, 0.125)], []),
]
POLYS = {name: poly for name, _, poly, _ in LAYERS}


def remove_white_background(im):
    """Alpha from edge-connected near-white flood fill."""
    a = np.asarray(im).astype(np.int16)
    near_white = (a.min(axis=2) > 242) & (a.max(axis=2) - a.min(axis=2) < 14)
    labels, _ = ndimage.label(near_white)
    edge = set(np.unique(np.concatenate(
        [labels[0], labels[-1], labels[:, 0], labels[:, -1]]))) - {0}
    bg = np.isin(labels, list(edge))
    # Soft edge: alpha ramps with distance from white near bg.
    dist = 255 - a.min(axis=2)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    band = ndimage.binary_dilation(bg, iterations=3) & ~bg
    alpha[band] = np.clip(dist[band] * 14, 0, 255).astype(np.uint8)
    out = np.dstack([np.asarray(im), alpha])
    return Image.fromarray(out, "RGBA")


def poly_mask(size, poly_src):
    """Rasterize a source-normalized polygon in cropped space."""
    w, h = size
    pts = [((x - CROP[0]) / (CROP[2] - CROP[0]) * w,
            (y - CROP[1]) / (CROP[3] - CROP[1]) * h) for x, y in poly_src]
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(1.6))


def inpaint(rgba, erase_mask):
    """Fill erased RGB by nearest known colour, then soften.

    Alpha is kept, so the filled area remains as an underlay
    plug when the part above it moves. Nearest-colour
    extension (rather than diffusion) avoids transparent
    black pixels outside the silhouette darkening the fill.
    """
    arr = np.asarray(rgba).astype(np.float32)
    rgb, alpha = arr[:, :, :3], arr[:, :, 3]
    hole = (np.asarray(erase_mask) > 40) & (alpha > 40)
    known = (alpha > 40) & ~hole
    if not hole.any() or not known.any():
        return rgba
    _, indices = ndimage.distance_transform_edt(
        ~known, return_indices=True)
    filled = rgb[indices[0], indices[1]]
    soft = np.asarray(Image.fromarray(filled.astype(np.uint8))
                      .filter(ImageFilter.GaussianBlur(6))).astype(np.float32)
    blend = ndimage.gaussian_filter(hole.astype(np.float32), 3)
    rgb = rgb * (1 - blend[:, :, None]) + soft * blend[:, :, None]
    return Image.fromarray(
        np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8), "RGBA")


def main():
    src = Path(sys.argv[1])
    here = Path(__file__).resolve().parent
    out_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else \
        here.parent / "public" / "felis" / "layers"
    out_dir.mkdir(parents=True, exist_ok=True)

    im = Image.open(src).convert("RGB")
    rgba = remove_white_background(im)
    w, h = im.size
    box = (round(CROP[0] * w), round(CROP[1] * h),
           round(CROP[2] * w), round(CROP[3] * h))
    rgba = rgba.crop(box)
    out_w = round(rgba.width * OUT_H / rgba.height)
    rgba = rgba.resize((out_w, OUT_H), Image.LANCZOS)
    size = rgba.size
    print("sprite", size)

    # Flat composite (fallback + preload).
    rgba.save(out_dir.parent / "felis-layered.webp", quality=88, method=6)

    # Body-base underlay: erase every moving part, inpaint.
    erase = Image.new("L", size, 0)
    for name, _, poly, _ in LAYERS:
        if name in ("legL", "legR", "shoeL", "shoeR"):
            continue  # legs stay: skirt sway reveals them
        m = poly_mask(size, poly)
        erase = Image.fromarray(np.maximum(np.asarray(erase),
                                           np.asarray(m)))
    base = inpaint(rgba, erase)

    manifest = []
    total = 0

    def emit(name, img, joint_src, order):
        nonlocal total
        alpha = np.asarray(img)[:, :, 3]
        ys, xs = np.where(alpha > 8)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        pad = 3
        x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
        x1, y1 = min(size[0], x1 + pad), min(size[1], y1 + pad)
        crop = img.crop((x0, y0, x1, y1))
        path = out_dir / f"{name}.webp"
        crop.save(path, quality=90, method=6)
        total += path.stat().st_size
        jx = (joint_src[0] - CROP[0]) / (CROP[2] - CROP[0])
        jy = (joint_src[1] - CROP[1]) / (CROP[3] - CROP[1])
        manifest.append({
            "name": name, "file": f"{name}.webp", "order": order,
            "x": round(x0 / size[0], 4), "y": round(y0 / size[1], 4),
            "w": round((x1 - x0) / size[0], 4),
            "h": round((y1 - y0) / size[1], 4),
            "joint": [round(jx, 4), round(jy, 4)],
        })
        print(f"{name:12s} {crop.size} {path.stat().st_size // 1024}KB")

    # Erode the underlay silhouette a touch so its pale
    # inpaint never halos outside the real outline.
    base_arr = np.asarray(base).copy()
    eroded = ndimage.binary_erosion(
        base_arr[:, :, 3] > 40, iterations=2)
    base_arr[:, :, 3] = np.where(
        eroded, base_arr[:, :, 3], 0).astype(np.uint8)
    emit("bodyBase", Image.fromarray(base_arr, "RGBA"),
         (0.505, 0.60), 0)
    alpha = np.asarray(rgba)[:, :, 3].astype(np.float32) / 255
    for order, (name, joint, poly, subtract) in enumerate(LAYERS, 1):
        mask = np.asarray(poly_mask(size, poly)).astype(np.float32) / 255
        layer = np.asarray(rgba).copy()
        layer[:, :, 3] = (alpha * mask * 255).astype(np.uint8)
        img = Image.fromarray(layer, "RGBA")
        if subtract:
            erase = Image.new("L", size, 0)
            for sub in subtract:
                m = poly_mask(size, POLYS[sub])
                erase = Image.fromarray(np.maximum(
                    np.asarray(erase), np.asarray(m)))
            img = inpaint(img, erase)
        emit(name, img, joint, order)

    (out_dir / "manifest.json").write_text(
        json.dumps({"sprite": list(size), "layers": manifest},
                   indent=1) + "\n")
    print(f"{len(manifest)} layers, {total // 1024}KB total")


if __name__ == "__main__":
    main()
