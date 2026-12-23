#!/usr/bin/env python3
"""Build the front-facing layered Felis sprite for the Web panel.

Input is the generated full-body illustration on a plain white
background (2026-12-23), or with --already-cropped the previous
924x2048 transparent composite. The script mattes the white
background out (including white enclosed by hair loops, which
edge-connected flood fill left as opaque white blobs), crops to
the figure, then separates
the illustration into fine named layers (tail, back hair, legs,
shoes, skirt, torso, upper arms, forearms, sleeves, chest bow,
cream strands, face, ears, bangs, side locks, eyes, brows,
mouth, hair ribbon) plus an inpainted body-base underlay that
plugs gaps when a part rotates. Each layer is a cropped
lossless transparent PNG (2026-12-23 user request: WebP ringing
and alpha bleed read as low precision);
manifest.json records its placement and joint in normalized
sprite coordinates, mirrored by FELIS2D_LAYERS in felis2d.js.

Usage:
  build-felis-layered.py <source> [output-dir] [--already-cropped]
Default output: hp/video/public/felis/layers/
Also writes ../felis-layered.png (flat composite / fallback).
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
      (0.745, 0.525), (0.725, 0.475)], []),
    ("tail", (0.615, 0.605),
     [(0.585, 0.585), (0.70, 0.565), (0.815, 0.575), (0.86, 0.615),
      (0.845, 0.675), (0.755, 0.70), (0.65, 0.68), (0.585, 0.63)],
     []),
    ("hairBackL", (0.36, 0.10),
     [(0.335, 0.07), (0.27, 0.12), (0.225, 0.22), (0.20, 0.33),
      (0.175, 0.43), (0.20, 0.485), (0.27, 0.46), (0.33, 0.38),
      (0.36, 0.28), (0.39, 0.18), (0.40, 0.10)],
     []),
    ("hairBackR", (0.60, 0.10),
     [(0.585, 0.07), (0.665, 0.12), (0.72, 0.22), (0.765, 0.33),
      (0.79, 0.43), (0.755, 0.48), (0.68, 0.45), (0.62, 0.37),
      (0.585, 0.27), (0.555, 0.17), (0.54, 0.10)],
     ["hairRibbon"]),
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
     []),
    ("torso", (0.48, 0.375),
     [(0.345, 0.235), (0.615, 0.235), (0.645, 0.32), (0.625, 0.39),
      (0.335, 0.39), (0.32, 0.315)],
     ["chestBow"]),
    ("armL", (0.355, 0.265),
     [(0.325, 0.25), (0.395, 0.255), (0.375, 0.345), (0.335, 0.40),
      (0.285, 0.395), (0.295, 0.315)], []),
    ("armR", (0.605, 0.265),
     [(0.565, 0.255), (0.64, 0.25), (0.67, 0.315), (0.675, 0.395),
      (0.625, 0.40), (0.59, 0.345)], []),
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
      (0.185, 0.525), (0.20, 0.465), (0.255, 0.41)], []),
    ("foreR", (0.65, 0.39),
     [(0.62, 0.385), (0.68, 0.375), (0.71, 0.41), (0.765, 0.465),
      (0.78, 0.53), (0.72, 0.54), (0.67, 0.475)], []),
    ("chestBow", (0.475, 0.29),
     [(0.39, 0.262), (0.56, 0.262), (0.565, 0.315), (0.505, 0.345),
      (0.475, 0.325), (0.44, 0.345), (0.385, 0.315)], []),
    ("face", (0.465, 0.205),
     [(0.35, 0.115), (0.40, 0.085), (0.53, 0.085), (0.58, 0.12),
      (0.575, 0.175), (0.54, 0.215), (0.535, 0.245),
      (0.40, 0.245), (0.39, 0.21), (0.355, 0.17)],
     ["eyeL", "eyeR", "mouth", "browL", "browR"]),
    ("bangs", (0.465, 0.075),
     [(0.335, 0.13), (0.35, 0.07), (0.42, 0.045), (0.52, 0.045),
      (0.585, 0.075), (0.60, 0.135), (0.555, 0.125), (0.525, 0.155),
      (0.485, 0.125), (0.45, 0.15), (0.415, 0.12), (0.375, 0.145)],
     ["hairRibbon"]),
    ("lockL", (0.36, 0.09),
     [(0.325, 0.075), (0.395, 0.09), (0.39, 0.19), (0.375, 0.30),
      (0.325, 0.335), (0.29, 0.20), (0.305, 0.115)], []),
    ("lockR", (0.575, 0.09),
     [(0.545, 0.09), (0.615, 0.075), (0.635, 0.115), (0.645, 0.21),
      (0.625, 0.335), (0.565, 0.30), (0.55, 0.19)],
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
    # Irises are colour-segmented out of the eye layers
    # (2026-12-23: a drawn ellipse over the painted eye read
    # as a second, saturated iris). The polygon only bounds
    # the segmentation; alpha comes from the blue-grey paint.
    ("irisL", (0.413, 0.162),
     [(0.390, 0.148), (0.413, 0.142), (0.436, 0.148),
      (0.438, 0.164), (0.424, 0.178), (0.402, 0.178),
      (0.388, 0.164)], []),
    ("irisR", (0.507, 0.147),
     [(0.484, 0.133), (0.507, 0.127), (0.530, 0.133),
      (0.532, 0.149), (0.518, 0.163), (0.496, 0.163),
      (0.482, 0.149)], []),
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
    """Precise alpha matte from a plain-white background.

    Edge-connected flood fill alone left white enclosed by
    hair loops / between arm and torso as opaque white blobs
    (visible on the dark room background). So near-white
    components are removed wherever they are, as long as they
    are large enough to be background rather than a lace or
    skin highlight: components touching the edge, or at
    least 250px. Alpha then ramps by distance from white in
    a narrow band around the removed area, and edge colours
    are decontaminated (un-multiplied from white) so no pale
    halo survives on dark backgrounds.
    """
    a = np.asarray(im).astype(np.int16)
    mn = a.min(axis=2)
    sat = a.max(axis=2) - mn
    near_white = (mn > 242) & (sat < 22)
    labels, n = ndimage.label(near_white)
    remove = np.zeros_like(near_white)
    if n:
        sizes = ndimage.sum(near_white, labels, range(1, n + 1))
        edge = set(np.unique(np.concatenate(
            [labels[0], labels[-1], labels[:, 0],
             labels[:, -1]]))) - {0}
        big = {i + 1 for i, sz in enumerate(sizes) if sz >= 90}
        remove = np.isin(labels, list(edge | big))
    # Alpha: 0 in removed white, ramping up as pixels get
    # less white within a 5px band; opaque elsewhere.
    whiteness = np.clip((252 - mn) / 14.0, 0, 1)  # 1 = not white
    band = ndimage.binary_dilation(remove, iterations=8) & ~remove
    alpha = np.ones(mn.shape, np.float32)
    alpha[remove] = 0
    alpha[band] = np.clip(whiteness[band] * 1.6 - 0.15, 0, 1)
    # Decontaminate: observed = fg*a + white*(1-a).
    rgb = np.asarray(im).astype(np.float32)
    safe = np.maximum(alpha, 0.08)[:, :, None]
    fg = np.clip((rgb - 255 * (1 - alpha[:, :, None])) / safe, 0, 255)
    rgb = np.where((alpha < 0.999)[:, :, None], fg, rgb)
    out = np.dstack([rgb, alpha * 255]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


SS = 4  # mask supersampling for sub-pixel polygon edges


def poly_mask(size, poly, crop=CROP):
    """Rasterize a polygon at 4x and box-downsample.

    The old 1x raster + GaussianBlur(1.6) bled every part
    ~2px into its neighbours, so moving parts dragged a
    ghost rim. Supersampling keeps the edge where the
    polygon says, with a ~0.6px feather.
    """
    w, h = size
    pts = [((x - crop[0]) / (crop[2] - crop[0]) * w * SS,
            (y - crop[1]) / (crop[3] - crop[1]) * h * SS)
           for x, y in poly]
    mask = Image.new("L", (w * SS, h * SS), 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)
    mask = mask.resize(size, Image.BOX)
    return mask.filter(ImageFilter.GaussianBlur(0.6))


def inpaint(rgba, erase_mask):
    """Fill erased RGB by normalized-convolution diffusion.

    Alpha is kept, so the filled area remains as an underlay
    plug when the part above it moves. Multi-scale diffusion
    (rather than nearest-colour + blur) follows the local
    gradient instead of smearing one flat colour.
    """
    arr = np.asarray(rgba).astype(np.float32)
    rgb, alpha = arr[:, :, :3], arr[:, :, 3]
    hole = (np.asarray(erase_mask) > 40) & (alpha > 40)
    known = ((alpha > 40) & ~hole).astype(np.float32)
    if not hole.any() or not known.any():
        return rgba
    fill = np.zeros_like(rgb)
    weight = np.zeros(alpha.shape, np.float32)
    for sigma in (2, 5, 12, 28):
        k = ndimage.gaussian_filter(known, sigma)
        c = np.stack([ndimage.gaussian_filter(
            rgb[:, :, i] * known, sigma) for i in range(3)], axis=2)
        est = c / np.maximum(k, 1e-4)[:, :, None]
        wgt = np.clip(k, 0, 1) * (1 - weight)
        fill += est * wgt[:, :, None]
        weight += wgt
    fill /= np.maximum(weight, 1e-4)[:, :, None]
    # Far from any known pixel the diffusion weight vanishes;
    # fall back to nearest known colour there, never black.
    far = weight < 0.02
    if far.any():
        _, idx = ndimage.distance_transform_edt(
            known == 0, return_indices=True)
        fill[far] = rgb[idx[0][far], idx[1][far]]
    blend = ndimage.gaussian_filter(hole.astype(np.float32), 2)
    rgb = rgb * (1 - blend[:, :, None]) + fill * blend[:, :, None]
    return Image.fromarray(
        np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8), "RGBA")


def cut_subtract(img, subtract, size, crop):
    """Cut front parts out of a back layer's alpha.

    The old code inpainted the subtracted area opaque, so a
    moving front part revealed a smeared duplicate of itself
    in the layer behind. Cutting alpha (eroded 3px so a rim
    stays tucked under the front part at rest) lets the
    body-base underlay plug the gap instead.
    """
    erase = Image.new("L", size, 0)
    for sub in subtract:
        m = poly_mask(size, POLYS[sub], crop)
        erase = Image.fromarray(np.maximum(
            np.asarray(erase), np.asarray(m)))
    core = ndimage.binary_erosion(
        np.asarray(erase) > 128, iterations=6)
    core = ndimage.gaussian_filter(core.astype(np.float32), 1.2)
    arr = np.asarray(img).astype(np.float32)
    arr[:, :, 3] *= (1 - np.clip(core, 0, 1))
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGBA")



def clean_white_margin(rgba):
    """Kill the pale halo the user saw on the dark room.

    Two sources: (1) near-white pixels within 3px of
    transparency are mostly background bleed, so their
    alpha is scaled by how non-white they are and their
    colour is pushed away from white; (2) near-white
    components touching transparency (gaps enclosed by
    hair strands) are removed outright. Interior lace,
    which does not touch transparency and is cream rather
    than neutral white, is left alone.
    """
    arr = np.asarray(rgba).astype(np.float32)
    rgb, alpha = arr[:, :, :3], arr[:, :, 3]
    mn = rgb.min(axis=2)
    sat = rgb.max(axis=2) - mn
    near = (mn > 240) & (sat < 24) & (alpha > 200)
    transp = alpha < 40
    adj = ndimage.binary_dilation(transp, iterations=2)
    labels, n = ndimage.label(near)
    if n:
        touch = set(np.unique(labels[adj & near])) - {0}
        if touch:
            alpha = np.where(np.isin(labels, list(touch)),
                             0, alpha)
    # Only near-neutral pale pixels are background bleed;
    # coloured pixels (pale blue iris, peach hair) must not
    # be un-multiplied or they saturate cyan/orange.
    band = ndimage.binary_dilation(alpha < 40, iterations=3) \
        & (alpha >= 40) & (sat < 42) & (mn > 215)
    whiteness = np.clip((250 - mn) / 26.0, 0, 1)
    alpha = np.where(band, alpha * (0.25 + 0.75 * whiteness),
                     alpha)
    # Decontaminate band colours away from white.
    a01 = np.clip(alpha / 255.0, 0.08, 1)[:, :, None]
    fg = np.clip((rgb - 255 * (1 - a01)) / a01, 0, 255)
    rgb = np.where(band[:, :, None], fg, rgb)
    return Image.fromarray(
        np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8),
        "RGBA")


def iris_alpha(rgba, poly_mask_img):
    """Alpha for the painted iris inside its polygon.

    Blue-grey paint (B clearly above R) plus the darker
    pupil near the centre; holes (catchlights) are filled
    so the highlight travels with the iris.
    """
    arr = np.asarray(rgba).astype(np.int16)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    # Painted iris is pale blue-grey: R-B is near zero,
    # unlike skin/lash/hair where R-B is large. Eye white
    # is excluded by the brightness cap.
    blue = ((r - b) < 45) & (b > 90) & (arr.min(axis=2) < 252)
    mask = (np.asarray(poly_mask_img) > 128) & blue
    mask = ndimage.binary_closing(mask, iterations=2)
    mask = ndimage.binary_fill_holes(mask)
    # Drop specks; the iris may split around catchlights.
    labels, n = ndimage.label(mask)
    if n > 1:
        sizes = ndimage.sum(mask, labels, range(1, n + 1))
        keep = [i + 1 for i, sz in enumerate(sizes) if sz >= 30]
        mask = np.isin(labels, keep)
    soft = ndimage.gaussian_filter(mask.astype(np.float32), 1.0)
    return np.clip(soft, 0, 1)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    already = "--already-cropped" in sys.argv
    src = Path(args[0])
    here = Path(__file__).resolve().parent
    out_dir = Path(args[1]) if len(args) > 1 else \
        here.parent / "public" / "felis" / "layers"
    out_dir.mkdir(parents=True, exist_ok=True)
    crop = (0.0, 0.0, 1.0, 1.0) if already else CROP
    # Polygons are traced in original-source coordinates;
    # for an already-cropped composite, remap them into
    # cropped-sprite coordinates once.
    polys = POLYS
    layers = LAYERS
    if already:
        def remap(poly):
            return [((x - CROP[0]) / (CROP[2] - CROP[0]),
                     (y - CROP[1]) / (CROP[3] - CROP[1]))
                    for x, y in poly]
        polys = {k: remap(v) for k, v in POLYS.items()}
        layers = [(name,
                   ((joint[0] - CROP[0]) / (CROP[2] - CROP[0]),
                    (joint[1] - CROP[1]) / (CROP[3] - CROP[1])),
                   remap(poly), subtract)
                  for name, joint, poly, subtract in LAYERS]
        globals()["POLYS"] = polys

    raw = Image.open(src).convert("RGBA")
    # Flatten on white so the matte sees the same plain
    # background whether the source is the white-bg original
    # or the previous transparent composite.
    flat = Image.new("RGBA", raw.size, (255, 255, 255, 255))
    flat.alpha_composite(raw)
    rgba = remove_white_background(flat.convert("RGB"))
    if not already:
        w, h = rgba.size
        box = (round(CROP[0] * w), round(CROP[1] * h),
               round(CROP[2] * w), round(CROP[3] * h))
        rgba = rgba.crop(box)
        out_w = round(rgba.width * OUT_H / rgba.height)
        rgba = rgba.resize((out_w, OUT_H), Image.LANCZOS)
    rgba = clean_white_margin(rgba)
    size = rgba.size
    print("sprite", size)

    # Flat composite (fallback + preload), lossless PNG.
    rgba.save(out_dir.parent / "felis-layered.png",
              optimize=True, compress_level=9)

    # Body-base underlay: erase every moving part, inpaint.
    erase = Image.new("L", size, 0)
    for name, _, poly, _ in layers:
        if name in ("legL", "legR", "shoeL", "shoeR"):
            continue  # legs stay: skirt sway reveals them
        m = poly_mask(size, poly, crop)
        erase = Image.fromarray(np.maximum(np.asarray(erase),
                                           np.asarray(m)))
    # Erase only polygon cores (eroded 6px): the remaining
    # boundary ring gives diffusion each part's own colours
    # to fill from, instead of smearing in distant legs.
    core = ndimage.binary_erosion(
        np.asarray(erase) > 128, iterations=6)
    base = inpaint(rgba, Image.fromarray(
        (core * 255).astype(np.uint8)))

    manifest = []
    total = 0

    def emit(name, img, joint, order):
        nonlocal total
        alpha = np.asarray(img)[:, :, 3]
        ys, xs = np.where(alpha > 8)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        pad = 3
        x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
        x1, y1 = min(size[0], x1 + pad), min(size[1], y1 + pad)
        crop_img = img.crop((x0, y0, x1, y1))
        path = out_dir / f"{name}.png"
        crop_img.save(path, optimize=True, compress_level=9)
        total += path.stat().st_size
        jx = (joint[0] - crop[0]) / (crop[2] - crop[0])
        jy = (joint[1] - crop[1]) / (crop[3] - crop[1])
        manifest.append({
            "name": name, "file": f"{name}.png", "order": order,
            "x": round(x0 / size[0], 4), "y": round(y0 / size[1], 4),
            "w": round((x1 - x0) / size[0], 4),
            "h": round((y1 - y0) / size[1], 4),
            "joint": [round(jx, 4), round(jy, 4)],
        })
        print(f"{name:12s} {crop_img.size} "
              f"{path.stat().st_size // 1024}KB")

    # The underlay inpaints toward lace/skin highlights, so
    # at full brightness it read as a white glow around the
    # hair on the dark room (2026-12-23 user report). Shade
    # it warm-dark so gaps read as shadow behind the part,
    # erode 5px so it never pokes past the real outline,
    # and cap alpha below opaque.
    base_arr = np.asarray(base).astype(np.float32)
    base_arr[:, :, 0] *= 0.97
    base_arr[:, :, 1] *= 0.94
    base_arr[:, :, 2] *= 0.92
    # Restrict the underlay to the torso/skirt/leg core.
    # A full-silhouette underlay leaves a ghost head/ears/
    # tail behind whenever the head turns +-30deg or hair
    # sways (white glow before, dark ghost after shading).
    yy, xx = np.mgrid[0:size[1], 0:size[0]]
    core = ((xx > size[0] * 0.15) & (xx < size[0] * 0.74)
            & (yy > size[1] * 0.215) & (yy < size[1] * 0.99))
    # Neck plug: face polygon ends above the torso, so the
    # underlay must still cover the neck or a dark gap
    # opens under the chin when the head turns.
    neck_w = size[0] * (0.034 + 0.045 * np.clip(
        (yy - size[1] * 0.17) / (size[1] * 0.075), 0, 1))
    neck = ((np.abs(xx - size[0] * 0.45) < neck_w)
            & (yy > size[1] * 0.168) & (yy < size[1] * 0.248))
    core = core | neck
    core = ndimage.gaussian_filter(core.astype(np.float32), 40)
    base_arr[:, :, 3] *= np.clip(core, 0, 1)
    # Neck plug in sampled skin colour, near-opaque: the
    # inpaint there diffuses from hair/ribbon and went
    # dark brown, reading as a black collar.
    neck_soft = ndimage.gaussian_filter(neck.astype(np.float32), 5)
    # Shadow under the chin grading to skin at the chest.
    grad = np.clip((yy - size[1] * 0.17) / (size[1] * 0.08), 0, 1)
    skin = (np.array([226, 172, 140], np.float32) * (1 - grad[:, :, None])
            + np.array([252, 210, 178], np.float32) * grad[:, :, None])
    base_arr[:, :, :3] = (base_arr[:, :, :3] * (1 - neck_soft[:, :, None])
                          + skin * neck_soft[:, :, None])
    eroded = ndimage.binary_erosion(
        base_arr[:, :, 3] > 40, iterations=8)
    base_arr[:, :, 3] = np.where(
        eroded, np.minimum(base_arr[:, :, 3], 42), 0)
    # Neck plug stays near-opaque after the cap.
    base_arr[:, :, 3] = np.maximum(
        base_arr[:, :, 3], neck_soft * 235)
    base_arr = base_arr.clip(0, 255).astype(np.uint8)
    emit("bodyBase", Image.fromarray(base_arr, "RGBA"),
         (0.505, 0.60) if not already else
         ((0.505 - CROP[0]) / (CROP[2] - CROP[0]),
          (0.60 - CROP[1]) / (CROP[3] - CROP[1])), 0)
    alpha = np.asarray(rgba)[:, :, 3].astype(np.float32) / 255
    for order, (name, joint, poly, subtract) in enumerate(layers, 1):
        mask = np.asarray(
            poly_mask(size, poly, crop)).astype(np.float32) / 255
        layer = np.asarray(rgba).copy()
        layer[:, :, 3] = (alpha * mask * 255).astype(np.uint8)
        img = Image.fromarray(layer, "RGBA")
        if name.startswith("iris"):
            ia = iris_alpha(rgba, poly_mask(size, poly, crop))
            la = np.asarray(img).astype(np.float32)
            la[:, :, 3] *= ia
            img = Image.fromarray(
                la.clip(0, 255).astype(np.uint8), "RGBA")
        elif name in ("eyeL", "eyeR"):
            # Socket: inpaint the iris away so the separated
            # iris can travel without a ghost underneath.
            iris_poly = polys["iris" + name[-1]]
            img = inpaint(img, poly_mask(size, iris_poly, crop))
        if subtract:
            img = cut_subtract(img, subtract, size, crop)
        emit(name, img, joint, order)

    (out_dir / "manifest.json").write_text(
        json.dumps({"sprite": list(size), "layers": manifest},
                   indent=1) + "\n")
    print(f"{len(manifest)} layers, {total // 1024}KB total")


if __name__ == "__main__":
    main()
