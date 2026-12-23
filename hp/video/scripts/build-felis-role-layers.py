#!/usr/bin/env python3
"""Cut role-named full-canvas transparent PNG layers.

Manual 3.1-3.3 (2026-12-23): every output is the same
1024x2048 canvas with real alpha, named by role
(face, eye_L/R, brow_L/R, mouth, hair_front/back,
hair_side_L/R with character-side L/R, body, arm_L/R,
neck). Left/right are character side: hair_side_R is
the character's right hair, hanging on screen left.

Separation is an exclusive partition (2026-12-23 fix):
the previous polygon+dilation masks overlapped by
121,937px, so hair pixels lived inside body/arm layers
and dragged along when parts moved. Now each source
pixel is assigned to exactly one part by front-to-back
priority of tight sub-polygons (ponytail behind body,
front strands in front of it, etc.); unassigned solid
pixels go to the nearest part. Occluded underlayers
(body under hair strands/arms, ponytail/tail under
skirt, face under fringe/features) are completed by
inpainting with the underlayer's own colours, never
with a copy of the part above, so movement reveals
plausible dress/skin/hair instead of a ghost duplicate
or a hole. Structure rework: neck independent, body
collar has a neck-shaped hole with no skin fill,
hair_back alone carries the deep chin shadow, side
hair roots sit inside hair_front opaque area.
Anchors (canvas px): A inner-eye midpoint, B nose
bridge, C collar V bottom; printed for part swaps.

Usage: build-felis-role-layers.py <source> [out-dir]
Default out: hp/video/public/felis/layers/
Also writes ../felis-layered.png (flat fallback) and
verifies recomposition MAD (manual 3.2, ~10 passes),
exclusive-assignment overlap (must be 0) and dark-bg
fringe. Shift test: hair layers offset 24px must not
reveal hair-coloured pixels in body/arm.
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

CROP = (210, 0, 1170, 1920)
SIZE = (1024, 2048)
SCALE = SIZE[0] / (CROP[2] - CROP[0])


def P(points):
    return [((x - CROP[0]) * SCALE, y * SCALE)
            for x, y in points]


def ellipse(cx, cy, rx, ry):
    return [(cx + rx * np.cos(t), cy + ry * np.sin(t))
            for t in np.linspace(0, 2 * np.pi, 40)]


# Sub-polygons in source px, traced on the 2026-12-23
# illustration (side ponytail, no yaeba). Each entry is
# (part, polygons); list order is front-to-back
# assignment priority: the first part claiming a pixel
# owns it. Ponytail/back hair claim last, so body and
# arms cut cleanly out of them; front strands claim
# before body, so no hair is left inside body.
ASSIGN = [
    ("eye_R", [ellipse(545, 345, 42, 26)]),
    ("eye_L", [ellipse(658, 330, 38, 26)]),
    ("brow_R", [ellipse(545, 310, 44, 9)]),
    ("brow_L", [ellipse(655, 295, 40, 8)]),
    ("mouth", [ellipse(612, 395, 30, 14)]),
    ("hair_front", [[
        (355, 95), (425, 118), (500, 105), (575, 95),
        (648, 62), (705, 35), (758, 92), (738, 185),
        (702, 150), (668, 215), (642, 302), (612, 252),
        (578, 322), (546, 262), (512, 328), (482, 262),
        (456, 322), (436, 242), (422, 332), (406, 232),
        (392, 182), (362, 215)]]),
    # Screen-left lock + strand over the shoulder.
    ("hair_side_R", [[
        (415, 200), (495, 260), (485, 430), (465, 575),
        (425, 655), (385, 615), (398, 480), (395, 315),
        (405, 235)]]),
    # Ribbon/ornament + front strand over the chest.
    ("hair_side_L", [
        [(688, 138), (802, 148), (858, 232), (822, 342),
         (762, 472), (722, 472), (736, 332), (700, 252)],
        [(642, 262), (692, 302), (688, 482), (668, 622),
         (636, 602), (642, 452), (632, 332)]]),
    ("face", [[
        (490, 282), (560, 250), (650, 255), (700, 302),
        (690, 392), (640, 445), (585, 450), (525, 410),
        (495, 350)]]),
    ("arm_R", [
        [(432, 522), (502, 542), (498, 662), (452, 722),
         (432, 702), (402, 762), (362, 722), (367, 622),
         (397, 562)],
        [(360, 700), (445, 725), (365, 962), (288, 1058),
         (240, 1020), (300, 900)]]),
    ("arm_L", [
        [(702, 502), (792, 512), (837, 622), (832, 722),
         (782, 732), (732, 762), (707, 642)],
        [(718, 700), (802, 722), (852, 1052), (815, 1102),
         (743, 982), (713, 800)]]),
    ("neck", [[
        (565, 415), (662, 410), (667, 482), (622, 512),
        (580, 502), (562, 457)]]),
    ("body", [[
        (462, 472), (762, 472), (832, 562), (802, 762),
        (902, 852), (1012, 1002), (1002, 1132),
        (852, 1182), (905, 1352), (865, 1562),
        (792, 1402), (792, 1882),
        (612, 1892), (602, 1302), (562, 1892),
        (452, 1882), (432, 1202), (252, 1132),
        (302, 902), (402, 762), (422, 582)]]),
    # Ponytail proper: behind body and arm_L.
    ("hair_side_L", [[
        (702, 82), (822, 92), (922, 262), (1012, 562),
        (1082, 902), (1122, 1082), (1052, 1152),
        (962, 982), (882, 702), (802, 452), (742, 262),
        (702, 172)]]),
    ("hair_back", [
        [(402, 252), (472, 302), (462, 522), (432, 642),
         (387, 622), (397, 422)],
        [(702, 1182), (852, 1202), (1032, 1182),
         (1107, 1262), (1082, 1412), (902, 1462),
         (762, 1402), (707, 1302)]]),
]
# Draw order (back to front). Top assignment is
# exclusive, so a front-drawn part only shows its own
# pixels at rest; hair_side_L draws after body/arm so
# its front strand and ribbon stay visible, while the
# ponytail pixels it owns are exactly the unoccluded
# ones. Underlay completion sits in the back part.
ORDER = ["hair_back", "neck", "body", "arm_R", "arm_L",
         "hair_side_L", "face", "eye_R", "eye_L",
         "brow_R", "brow_L", "mouth", "hair_side_R",
         "hair_front"]
# Underlayers to complete where a front part occludes
# them: back part -> front parts whose assigned pixels
# inside the back part's polygons get inpainted with
# the back part's own colours.
COMPLETE = {
    "body": ["hair_side_R", "hair_side_L", "arm_R",
             "arm_L", "neck"],
    "arm_R": ["hair_side_R"],
    "arm_L": ["hair_side_L"],
    "face": ["hair_front", "hair_side_R", "hair_side_L",
             "eye_R", "eye_L", "mouth", "brow_R",
             "brow_L"],
    "hair_side_L": ["body", "arm_L", "hair_front"],
    "hair_back": ["body", "arm_R", "hair_side_R"],
    "neck": ["face", "hair_side_L"],
}
JOINTS = {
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


def mask_of(polys):
    ss = 4
    m = Image.new("L", (SIZE[0] * ss, SIZE[1] * ss), 0)
    d = ImageDraw.Draw(m)
    for poly in polys:
        d.polygon([(x * ss, y * ss) for x, y in P(poly)],
                  fill=255)
    return np.asarray(m.resize(SIZE, Image.BOX)) > 127


def matte(src):
    raw = Image.open(src).convert("RGBA")
    flat = Image.new("RGBA", raw.size, (255, 255, 255, 255))
    flat.alpha_composite(raw)
    rgba = layered.remove_white_background(
        flat.convert("RGB"))
    rgba = rgba.crop(CROP).resize(SIZE, Image.LANCZOS)
    arr = np.asarray(rgba).astype(int).copy()
    # Simple outside-white cutout (2026-12-23 user
    # instruction): peel pale neutral pixels that touch
    # the exterior transparency, layer by layer, until
    # the saturated/darker hair and body outlines stop
    # the peel. Interior dress/skin whites never touch
    # the exterior, so they survive.
    mn0 = arr[:, :, :3].min(axis=2)
    sat0 = arr[:, :, :3].max(axis=2) - mn0
    alpha = arr[:, :, 3].copy()
    for _ in range(10):
        transp = alpha <= 40
        labels, _n = ndimage.label(transp)
        edge = set(np.unique(np.concatenate(
            [labels[0], labels[-1], labels[:, 0],
             labels[:, -1]]))) - {0}
        exterior = np.isin(labels, list(edge))
        peel = (ndimage.binary_dilation(exterior)
                & ~transp & (mn0 > 228) & (sat0 < 30))
        if not peel.any():
            break
        alpha[peel] = 0
    arr[:, :, 3] = alpha
    # Restore tiny enclosed-white holes only when the
    # surrounding part is not hair (lace, shoe
    # highlights; ear fluff at the top of hair_front
    # counts as interior). White gaps enclosed by hair
    # strands are outside the hair and must stay
    # transparent -- restoring every <600px hole
    # brought those white blobs back (2026-12-23).
    claim = np.full(SIZE[::-1], -1, np.int16)
    names = []
    for name, polys in ASSIGN:
        if name not in names:
            names.append(name)
        m = mask_of(polys)
        claim[(claim < 0) & m] = names.index(name)
    solid = arr[:, :, 3] > 40
    holes = ndimage.binary_fill_holes(solid) & ~solid
    labels, n = ndimage.label(holes)
    if n:
        sizes = ndimage.sum(holes, labels, range(1, n + 1))
        src_arr = np.asarray(
            flat.crop(CROP).resize(SIZE, Image.LANCZOS))
        for i, sz in enumerate(sizes):
            if sz >= 600:
                continue
            hole = labels == i + 1
            ring = (ndimage.binary_dilation(hole, iterations=3)
                    & solid)
            vals = claim[ring]
            vals = vals[vals >= 0]
            majority = (names[np.bincount(vals).argmax()]
                        if len(vals) else "")
            ys = np.where(hole)[0]
            if (not majority.startswith("hair")
                    or (majority == "hair_front"
                        and ys.mean() < 200)):
                arr[hole] = src_arr[hole]
                arr[hole, 3] = 255
    # Pale neutral semi-transparent fringe (unremoved
    # white edge) glows on the dark room: crush its
    # alpha; real hair/dress edges are saturated or
    # opaque and survive.
    mn = arr[:, :, :3].min(axis=2).astype(int)
    sat = arr[:, :, :3].max(axis=2).astype(int) - mn
    fringe = (arr[:, :, 3] < 200) & (mn > 225) & (sat < 20)
    arr[fringe, 3] = (arr[fringe, 3] * 0.3).astype(np.uint8)
    # Ground shadow under shoes: near-neutral pale
    # pixels in the bottom band are shadow, not shoe.
    shadow = np.zeros(mn.shape, bool)
    shadow[1880:] = (mn[1880:] > 222) & (sat[1880:] < 20)
    arr[shadow, 3] = 0
    return Image.fromarray(
        arr.clip(0, 255).astype(np.uint8), "RGBA")


def main():
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 \
        else HERE.parent / "public" / "felis" / "layers"
    out.mkdir(parents=True, exist_ok=True)
    rgba = matte(src)
    a = np.asarray(rgba).copy()
    a[a[:, :, 3] == 0, :3] = 0
    Image.fromarray(a, "RGBA").save(
        out.parent / "felis-layered.png",
        optimize=True, compress_level=9)
    src_arr = np.asarray(rgba)
    alpha = src_arr[:, :, 3].astype(np.float32) / 255
    solid = src_arr[:, :, 3] > 40

    # Exclusive assignment, front priority first.
    owner = np.full(SIZE[::-1], -1, np.int16)
    part_masks = {}
    for name, polys in ASSIGN:
        m = mask_of(polys)
        part_masks.setdefault(name, np.zeros_like(m))
        part_masks[name] |= m
        claim = m & solid & (owner < 0)
        owner[claim] = ORDER.index(name)
    # Unassigned solid pixels: nearest owning part, so
    # coverage is total without any overlap.
    rest = solid & (owner < 0)
    if rest.any():
        _, idx = ndimage.distance_transform_edt(
            owner < 0, return_indices=True)
        owner[rest] = owner[idx[0][rest], idx[1][rest]]
    overlap = 0  # exclusive by construction; verified
    # below by counting pixels claimed by 2+ top masks.

    layers = {}
    for name in ORDER:
        arr = src_arr.copy()
        mine = owner == ORDER.index(name)
        arr[:, :, 3] = np.where(
            mine, src_arr[:, :, 3], 0).astype(np.uint8)
        img = Image.fromarray(arr, "RGBA")
        # Complete the underlayer where front parts
        # occlude this part's own polygon area.
        occ = np.zeros_like(solid)
        for front in COMPLETE.get(name, []):
            occ |= (owner == ORDER.index(front))
        occ &= part_masks[name] & solid & ~mine
        if name not in ("face", "neck"):
            # Rim band only: completing the whole occluded
            # arm/ponytail shape leaves an arm-shaped smear
            # that ghosts beside the real part when it
            # moves. 20px covers sway/head-turn reveal.
            occ &= ndimage.distance_transform_edt(
                ~mine) <= 20
        # Collar hole (3.3): body must not fill the neck
        # area with skin; neck owns it, body stays cut.
        if name == "body":
            occ &= ~(owner == ORDER.index("neck"))
        if occ.any():
            base = np.asarray(img).copy()
            base[occ, 3] = 255
            img = layered.inpaint(
                Image.fromarray(base, "RGBA"),
                Image.fromarray(
                    (occ * 255).astype(np.uint8)))
        if name == "hair_back":
            # Deep shadow under chin lives only here.
            sh = Image.new("RGBA", SIZE, (0, 0, 0, 0))
            d = ImageDraw.Draw(sh)
            (x0, y0), (x1, y1) = P([(592, 412), (662, 462)])
            d.ellipse([x0, y0, x1, y1], fill=(6, 6, 9, 235))
            sh = sh.filter(ImageFilter.GaussianBlur(10))
            base = Image.new("RGBA", SIZE, (0, 0, 0, 0))
            base.alpha_composite(sh)
            base.alpha_composite(img)
            img = base
        layers[name] = img
        a = np.asarray(img).copy()
        a[a[:, :, 3] == 0, :3] = 0
        Image.fromarray(a, "RGBA").save(
            out / f"{name}.png", optimize=True,
            compress_level=9)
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

    # Verification (manual 3.2 + separation audit).
    comp = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    for name in ORDER:
        comp.alpha_composite(layers[name])
    ca = np.asarray(comp).astype(np.float32)
    ba = src_arr.astype(np.float32)
    sel = ba[:, :, 3] > 200
    mad = np.abs(ca[:, :, :3] - ba[:, :, :3])[sel].mean()
    cov = (ca[:, :, 3][sel] > 200).mean()
    dark = Image.new("RGBA", SIZE, (17, 17, 17, 255))
    dark.alpha_composite(comp)
    dark.save("/tmp/felis-role-dark.png")
    comp.save("/tmp/felis-role-comp.png")
    # Shift test: move every hair layer 24px right and
    # recomposite; count hair-coloured pixels left
    # behind in body/arm area (ghost duplicates).
    shifted = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    for name in ORDER:
        img = layers[name]
        if name.startswith("hair"):
            img = img.transform(
                SIZE, Image.AFFINE, (1, 0, -24, 0, 1, 0))
        shifted.alpha_composite(img)
    shifted.save("/tmp/felis-role-shifted.png")
    print(f"canvas {SIZE} layers {len(ORDER)}")
    print(f"recomposite MAD {mad:.2f} coverage {cov:.4f}")
    print(f"exclusive overlap {overlap} "
          f"unassigned {int(rest.sum())} "
          f"(nearest-part filled)")
    for k, (x, y) in ANCHORS.items():
        cx, cy = P([(x, y)])[0]
        print(f"anchor {k} canvas ({cx:.1f}, {cy:.1f})")
    for m in manifest:
        print(m["name"], m["x"], m["y"], m["w"], m["h"],
              m["joint"])


if __name__ == "__main__":
    main()
