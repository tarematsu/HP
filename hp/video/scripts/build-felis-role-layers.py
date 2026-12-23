#!/usr/bin/env python3
"""Cut role-named full-canvas transparent PNG layers.

Manual 3.1-3.3 (2026-12-23): every output is the same
1024x2048 canvas with real alpha, named by role
(face, eye_L/R, brow_L/R, mouth, hair_front/back,
hair_side_L/R with character-side L/R, body, arm_L/R,
neck). Left/right are character side: hair_side_R is
the character's right hair, hanging on screen left.
Structure rework is built in from the start: neck is an
independent part, body has a neck-shaped collar hole
with no skin fill, hair_back alone carries the deep
shadow under the chin, side-hair roots sit inside the
hair_front opaque area, hair_front keeps root margin.
Anchors (canvas px): A inner-eye midpoint, B nose
bridge, C collar V bottom; printed for part swaps.

Usage: build-felis-role-layers.py <source> [out-dir]
Default out: hp/video/public/felis/layers/
Also writes ../felis-layered.png (flat fallback) and
verifies recomposition mean abs diff (manual 3.2,
~10 passes) plus dark-background fringe.
"""
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "layered", HERE / "build-felis-layered.py")
layered = importlib.util.module_from_spec(spec)
spec.loader.exec_module(layered)

# Source 1280x1920 -> crop -> 1024x2048 (uniform scale).
CROP = (210, 0, 1170, 1920)
SIZE = (1024, 2048)
SCALE = SIZE[0] / (CROP[2] - CROP[0])

def P(points):
    return [((x - CROP[0]) * SCALE, y * SCALE)
            for x, y in points]

def ellipse(cx, cy, rx, ry):
    return [(cx + rx * np.cos(t), cy + ry * np.sin(t))
            for t in np.linspace(0, 2 * np.pi, 40)]

# Polygons in source px, traced on the 2026-12-23
# illustration (side ponytail, no yaeba).
POLYS = {
    "hair_back": [
        [(430, 250), (505, 300), (495, 500), (440, 660),
         (375, 650), (405, 450), (400, 320)],
        [(700, 1150), (850, 1200), (1020, 1180),
         (1105, 1250), (1085, 1400), (900, 1455),
         (760, 1400), (700, 1280)],
    ],
    "neck": [[(575, 405), (662, 400), (672, 475),
              (640, 510), (588, 505), (568, 455)]],
    "body": [[(470, 470), (770, 470), (905, 565),
              (885, 760), (1015, 900), (1025, 1125),
              (855, 1185), (765, 1500), (795, 1885),
              (612, 1895), (602, 1250), (562, 1895),
              (458, 1885), (432, 1200), (248, 1125),
              (332, 850), (402, 650), (432, 520)]],
    "arm_R": [[(455, 500), (542, 520), (522, 700),
               (472, 762), (392, 982), (302, 1062),
               (255, 1032), (332, 850), (392, 700),
               (380, 560)]],
    "arm_L": [[(718, 490), (852, 520), (902, 700),
               (852, 762), (882, 982), (932, 1102),
               (878, 1132), (788, 900), (738, 700)]],
    "hair_side_L": [
        [(680, 120), (805, 88), (905, 180), (982, 450),
         (1052, 800), (1122, 1080), (1062, 1165),
         (952, 952), (852, 650), (792, 420), (722, 300),
         (675, 220)],
        [(648, 250), (722, 282), (712, 522), (672, 702),
         (628, 652), (638, 420)],
    ],
    "face": [[(500, 285), (562, 252), (662, 258),
              (708, 312), (692, 392), (642, 442),
              (590, 448), (525, 408), (493, 345)]],
    "eye_R": [ellipse(545, 345, 50, 31)],
    "eye_L": [ellipse(660, 330, 50, 31)],
    "brow_R": [ellipse(545, 310, 46, 11)],
    "brow_L": [ellipse(660, 297, 46, 11)],
    "mouth": [ellipse(612, 395, 35, 17)],
    "hair_side_R": [[(448, 178), (542, 220), (532, 362),
                     (502, 522), (456, 652), (404, 622),
                     (420, 420), (413, 260)]],
    "hair_front": [[(402, 102), (502, 152), (562, 102),
                    (652, 88), (738, 42), (792, 152),
                    (762, 262), (702, 208), (662, 302),
                    (622, 252), (582, 318), (542, 258),
                    (502, 322), (464, 248), (430, 302),
                    (413, 198)]],
}
ORDER = ["hair_back", "neck", "hair_side_L", "body",
         "arm_R", "arm_L", "face", "eye_R", "eye_L",
         "brow_R", "brow_L", "mouth", "hair_side_R",
         "hair_front"]
# Front parts cut out of back layers (alpha cut, rim
# tucked under, per build-felis-layered.cut_subtract).
SUBTRACT = {
    "body": ["arm_R", "arm_L", "neck"],
    "hair_front": ["face", "eye_R", "eye_L"],
    "hair_side_R": ["eye_R"],
    "hair_side_L": ["eye_L"],
}
JOINTS = {  # source px pivots
    "hair_back": (620, 220), "neck": (620, 440),
    "hair_side_L": (760, 180), "body": (630, 760),
    "arm_R": (470, 540), "arm_L": (790, 540),
    "face": (602, 350), "eye_R": (545, 345),
    "eye_L": (660, 330), "brow_R": (545, 310),
    "brow_L": (660, 297), "mouth": (612, 395),
    "hair_side_R": (480, 220), "hair_front": (600, 160),
}
ANCHORS = {"A_inner_eye_mid": (602, 338),
           "B_nose_bridge": (605, 352),
           "C_collar_v": (618, 500)}


def mask_of(name):
    ss = 4
    m = Image.new("L", (SIZE[0] * ss, SIZE[1] * ss), 0)
    d = ImageDraw.Draw(m)
    for poly in POLYS[name]:
        d.polygon([(x * ss, y * ss) for x, y in P(poly)],
                  fill=255)
    return m.resize(SIZE, Image.BOX).filter(
        ImageFilter.GaussianBlur(0.6))


def main():
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 1 + 1 \
        else HERE.parent / "public" / "felis" / "layers"
    out.mkdir(parents=True, exist_ok=True)
    raw = Image.open(src).convert("RGBA")
    flat = Image.new("RGBA", raw.size, (255, 255, 255, 255))
    flat.alpha_composite(raw)
    rgba = layered.remove_white_background(
        flat.convert("RGB"))
    rgba = rgba.crop(CROP).resize(SIZE, Image.LANCZOS)
    # No clean_white_margin: it eats enclosed white lace
    # and shoe highlights in this white dress (black holes
    # on dark bg, 2026-12-23 sheet). Matte decontamination
    # in remove_white_background handles the fringe.
    # Restore small enclosed-white holes (lace, ear fluff,
    # shoe highlights) that the matte removed; genuine
    # gaps between limbs/hair are far larger.
    arr = np.asarray(rgba).copy()
    solid = arr[:, :, 3] > 40
    holes = ndimage.binary_fill_holes(solid) & ~solid
    labels, n = ndimage.label(holes)
    if n:
        sizes = ndimage.sum(holes, labels, range(1, n + 1))
        small = np.isin(labels, [i + 1 for i, sz in
                                 enumerate(sizes)
                                 if sz < 4000])
        src_arr = np.asarray(
            flat.crop(CROP).resize(SIZE, Image.LANCZOS))
        arr[small] = src_arr[small]
        arr[small, 3] = 255
        rgba = Image.fromarray(arr, "RGBA")
    # Ground shadow under shoes: near-neutral pale pixels
    # in the bottom band are shadow, not shoe (cream).
    arr = np.asarray(rgba).copy()
    mn = arr[:, :, :3].min(axis=2)
    sat = arr[:, :, :3].max(axis=2) - mn
    shadow = np.zeros(mn.shape, bool)
    shadow[1880:] = (mn[1880:] > 222) & (sat[1880:] < 20)
    arr[shadow, 3] = 0
    rgba = Image.fromarray(arr, "RGBA")
    a = np.asarray(rgba).copy()
    a[a[:, :, 3] == 0, :3] = 0
    Image.fromarray(a, "RGBA").save(
        out.parent / "felis-layered.png",
        optimize=True, compress_level=9)
    alpha = np.asarray(rgba)[:, :, 3].astype(np.float32) / 255
    masks = {name: mask_of(name) for name in ORDER}
    # Dilate large parts so polygon tracing gaps do not
    # leave uncovered source pixels (coverage was 0.92);
    # draw order resolves the extra overlap. Face
    # features stay tight.
    for name, it in [("hair_back", 10), ("body", 20),
                     ("arm_R", 10), ("arm_L", 10),
                     ("hair_side_L", 16),
                     ("hair_side_R", 8), ("hair_front", 6)]:
        dil = ndimage.binary_dilation(
            np.asarray(masks[name]) > 128, iterations=it)
        dil = ndimage.gaussian_filter(
            dil.astype(np.float32), 1.0)
        masks[name] = Image.fromarray(
            (np.clip(dil, 0, 1) * 255).astype(np.uint8))
    layers = {}
    for name in ORDER:
        arr = np.asarray(rgba).copy()
        m = np.asarray(masks[name]).astype(np.float32) / 255
        arr[:, :, 3] = (alpha * m * 255).astype(np.uint8)
        img = Image.fromarray(arr, "RGBA")
        if name == "face":
            # Inpaint eye/mouth/brow holes with skin so the
            # moving features reveal no white/black ghost.
            erase = Image.new("L", SIZE, 0)
            for sub in ("eye_R", "eye_L", "mouth",
                        "brow_R", "brow_L"):
                erase = Image.fromarray(np.maximum(
                    np.asarray(erase), np.asarray(masks[sub])))
            img = layered.inpaint(img, erase)
        if name == "hair_back":
            # Deep shadow under chin lives only here (3.3).
            sh = Image.new("RGBA", SIZE, (0, 0, 0, 0))
            d = ImageDraw.Draw(sh)
            (x0, y0), (x1, y1) = P([(592, 412), (662, 462)])
            d.ellipse([x0, y0, x1, y1], fill=(6, 6, 9, 235))
            sh = sh.filter(ImageFilter.GaussianBlur(10))
            base = Image.new("RGBA", SIZE, (0, 0, 0, 0))
            base.alpha_composite(sh)
            base.alpha_composite(img)
            img = base
        for sub in SUBTRACT.get(name, []):
            # Alpha-cut the front part's core (rim stays).
            core = ndimage.binary_erosion(
                np.asarray(masks[sub]) > 128, iterations=5)
            core = ndimage.gaussian_filter(
                core.astype(np.float32), 1.2)
            a = np.asarray(img).astype(np.float32)
            a[:, :, 3] *= (1 - np.clip(core, 0, 1))
            img = Image.fromarray(
                a.clip(0, 255).astype(np.uint8), "RGBA")
        layers[name] = img
        # Zero RGB under full transparency: lossless, but
        # full-canvas PNGs drop 25MB -> ~2.7MB total.
        a = np.asarray(img).copy()
        a[a[:, :, 3] == 0, :3] = 0
        Image.fromarray(a, "RGBA").save(
            out / f"{name}.png", optimize=True,
            compress_level=9)
    # Remove stale fine layers from the previous sprite.
    for old in out.glob("*.png"):
        if old.stem not in layers:
            old.unlink()
    manifest = []
    for order, name in enumerate(ORDER):
        a = np.asarray(layers[name])[:, :, 3]
        ys, xs = np.where(a > 8)
        jx, jy = P([JOINTS[name]])[0]
        manifest.append({
            "name": name, "file": f"{name}.png",
            "order": order,
            "x": round(xs.min() / SIZE[0], 4),
            "y": round(ys.min() / SIZE[1], 4),
            "w": round((xs.max() - xs.min() + 1) / SIZE[0], 4),
            "h": round((ys.max() - ys.min() + 1) / SIZE[1], 4),
            "joint": [round(jx / SIZE[0], 4),
                      round(jy / SIZE[1], 4)],
        })
    (out / "manifest.json").write_text(json.dumps(
        {"sprite": list(SIZE), "layers": manifest},
        indent=1) + "\n")
    # Verification (manual 3.2): recomposite vs source.
    comp = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    for name in ORDER:
        comp.alpha_composite(layers[name])
    a = np.asarray(comp).astype(np.float32)
    b = np.asarray(rgba).astype(np.float32)
    sel = b[:, :, 3] > 200
    mad = np.abs(a[:, :, :3] - b[:, :, :3])[sel].mean()
    cov = (a[:, :, 3][sel] > 200).mean()
    # Dark-background fringe: bright neutral edge pixels.
    dark = Image.new("RGBA", SIZE, (17, 17, 17, 255))
    dark.alpha_composite(comp)
    dark.save("/tmp/felis-role-dark.png")
    comp.save("/tmp/felis-role-comp.png")
    print(f"canvas {SIZE} layers {len(ORDER)}")
    print(f"recomposite MAD {mad:.2f} coverage {cov:.4f}")
    for k, (x, y) in ANCHORS.items():
        cx, cy = P([(x, y)])[0]
        print(f"anchor {k} canvas ({cx:.1f}, {cy:.1f})")
    for m in manifest:
        print(m["name"], m["x"], m["y"], m["w"], m["h"],
              m["joint"])


if __name__ == "__main__":
    main()
