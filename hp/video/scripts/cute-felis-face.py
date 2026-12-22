#!/usr/bin/env python3
"""Make Felis's face read cuter (2026-12-23 user verdict on
the mouth/jaw render: not cute).

Self-critique of that render, measured against the model:
  * Eyes are pale pink with a tiny pupil and weak contrast,
    so the gaze reads dead even though the eyeballs are big.
  * Cheeks are flat and the jaw tapers straight from them,
    so the face reads long/narrow instead of round.
  * Blush is faint, brows/lash line wash out, and the hair
    texture's white bands blow out to white, burying the
    small face in a bright mass.
  * The resting mouth is a small dot low on a flat chin.

Fix: fuller forward cheeks with a slightly narrower jaw and
a 1.2mm shorter, rounder chin; eyeballs scaled ~1.1x and
dropped 1.2mm so more iris shows; iris repainted with a
deep-rose top, vivid pink mid, peach sparkle bottom, a
larger dark pupil and crisp highlights; lash/brow darkened;
blush strengthened and widened; hair white bands warmed to
cream so they stop clipping.  No part is copied from any
reference model; this is grading/shaping of her own assets.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 cute-felis-face.py <felis-base.glb>
"""
import io
import json
import math
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def write_glb(path, gltf, binary):
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    binary = bytes(binary)
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    return total


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    fmt = {5126: "f", 5123: "H", 5125: "I",
           5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def gauss(v, sigma):
    return math.exp(-((v / sigma) ** 2))


def shape_geometry(gltf, binary):
    mesh = next(m for m in gltf["meshes"]
                if (m.get("extras") or {}).get("targetNames"))
    prim = mesh["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    uv = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    cheeks = jaw = chin = eyes = 0
    for i, (x, y, z) in enumerate(pos):
        u, v = uv[i]
        face = 0.40 < u < 0.60 and 0.28 < v < 0.46
        if face:
            # Fuller, forward baby cheeks: widen up to ~5%
            # (~2.5mm/side) and push out 1.6mm around the
            # cheek height, fading toward nose and jaw.
            g = (gauss(y - 1.002, 0.013)
                 * smooth(0.018, 0.034, abs(x))
                 * (1.0 - smooth(0.046, 0.054, abs(x))))
            if g > 0.01 and z > 0.015:
                pos[i][0] *= 1.0 + 0.055 * g
                pos[i][2] += 0.0016 * g
                cheeks += 1
            # Slightly narrower jaw under the fuller cheek
            # so cheek -> jaw -> chin is a round taper.
            g = (gauss(y - 0.983, 0.006)
                 * smooth(0.016, 0.028, abs(x))
                 * (1.0 - smooth(0.040, 0.050, abs(x))))
            if g > 0.01:
                pos[i][0] *= 1.0 - 0.035 * g
                jaw += 1
            # Shorter, rounder chin: lift the front-centre
            # bottom 1.2mm (mouth-to-chin was a flat drop).
            g = gauss(x, 0.016) * smooth(0.982, 0.975, y)
            if g > 0.01 and z > 0.015:
                pos[i][1] += 0.0012 * g
                chin += 1
        # Bigger, lower eyes: scale each eyeball patch about
        # its centre and drop it, so more iris fills the lid
        # opening.  Morph deltas on these verts are zero.
        eye = (u < 0.14 or u > 0.79) and 0.25 < v < 0.50
        if eye:
            cx = -0.0365 if x < 0 else 0.0365
            cy = 1.0245
            pos[i][0] = cx + (x - cx) * 1.12 \
                + math.copysign(0.0005, x)
            pos[i][1] = cy + (y - cy) * 1.10 - 0.0012
            pos[i][2] += 0.0008
            eyes += 1
    # Anime-flat face normals: the lower face normals point
    # down enough that the toon step paints a grey muzzle
    # band across mouth/chin.  Blend front-face normals
    # toward the viewer so the whole face lights as one
    # soft surface (cheek shading stays via texture/blush).
    nor = accessor(gltf, binary, prim["attributes"]["NORMAL"])
    flat = 0
    for i, (x, y, z) in enumerate(pos):
        u, v = uv[i]
        face = 0.40 < u < 0.60 and 0.28 < v < 0.46
        if face and z > 0.020 and 0.970 < y < 1.035:
            wgt = (0.75 - 0.45 * smooth(1.000, 1.035, y)) \
                * (1.0 - smooth(0.030, 0.052, abs(x)) * 0.4)
            target = [x * 3.0, 0.18, 1.0]
            length = math.sqrt(sum(t * t for t in target))
            target = [t / length for t in target]
            mixed = [nor[i][k] + (target[k] - nor[i][k]) * wgt
                     for k in range(3)]
            length = math.sqrt(sum(t * t for t in mixed)) or 1.0
            nor[i] = [t / length for t in mixed]
            flat += 1
    nacc = gltf["accessors"][prim["attributes"]["NORMAL"]]
    nview = gltf["bufferViews"][nacc["bufferView"]]
    nstart = nview.get("byteOffset", 0) + nacc.get("byteOffset", 0)
    nraw = b"".join(struct.pack("<fff", *n) for n in nor)
    assert len(nraw) == nview["byteLength"]
    binary[nstart:nstart + len(nraw)] = nraw
    print(f"normals: {flat} front-face verts flattened")
    acc = gltf["accessors"][prim["attributes"]["POSITION"]]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    raw = b"".join(struct.pack("<fff", *p) for p in pos)
    assert len(raw) == view["byteLength"]
    binary[start:start + len(raw)] = raw
    acc["min"] = [min(p[k] for p in pos) for k in range(3)]
    acc["max"] = [max(p[k] for p in pos) for k in range(3)]
    print(f"geometry: cheeks {cheeks}, jaw {jaw}, "
          f"chin {chin}, eyes {eyes} verts")


def grade_eye(img, cx, cy, r):
    """Repaint one iris island: deep top, vivid mid, sparkle
    bottom, dark pupil, crisp highlights.  The island is a
    sphere unwrap; the front pole sits near (cx, cy)."""
    a = np.asarray(img).astype(np.float32) / 255.0
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dx = (xx - cx) / r
    dy = (yy - cy) / r
    d = np.sqrt(dx * dx + dy * dy)
    inside = d < 1.02
    if not inside.any():
        return img
    # Vertical gradient in island space (top = upper iris).
    t = np.clip((dy + 0.55) / 1.1, 0, 1)[..., None]
    top = np.array([0.52, 0.16, 0.30], np.float32)
    mid = np.array([0.98, 0.45, 0.60], np.float32)
    bot = np.array([1.00, 0.72, 0.66], np.float32)
    grad = np.where(t < 0.5, top + (mid - top) * (t / 0.5),
                    mid + (bot - mid) * ((t - 0.5) / 0.5))
    # Keep some of the painted detail, but let the grade win.
    lum = a.mean(axis=2, keepdims=True)
    graded = np.clip(grad * (0.72 + 0.55 * lum), 0, 1)
    # Darker rim so the iris edge reads against the white.
    rim = smooth_np(0.78, 1.0, d)[..., None]
    graded = graded * (1.0 - 0.45 * rim)
    # Pupil: dark vertical oval at the pole, larger than the
    # painted one.
    pd = np.sqrt((dx / 0.26) ** 2 + ((dy + 0.02) / 0.38) ** 2)
    pupil = (1.0 - smooth_np(0.82, 1.0, pd))[..., None]
    graded = graded * (1.0 - pupil) \
        + np.array([0.25, 0.07, 0.14], np.float32) * pupil
    out = a.copy()
    blend = inside[..., None] * (1.0 - smooth_np(0.96, 1.02, d))[..., None]
    out = out * (1.0 - blend) + graded * blend
    img = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))
    # Crisp highlights on top of the grade.
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    dr = ImageDraw.Draw(over)
    dr.ellipse([cx - 0.34 * r, cy - 0.46 * r,
                cx - 0.02 * r, cy - 0.14 * r],
               fill=(255, 255, 255, 235))
    dr.ellipse([cx + 0.10 * r, cy + 0.10 * r,
                cx + 0.30 * r, cy + 0.30 * r],
               fill=(255, 240, 245, 200))
    over = over.filter(ImageFilter.GaussianBlur(2.0))
    return Image.alpha_composite(img.convert("RGBA"), over).convert("RGB")


def smooth_np(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def paint_body(img):
    img = img.convert("RGB")
    w, h = img.size  # 1536 sheet
    # Eye islands (measured): centres/radius in sheet px.
    img = grade_eye(img, 158, 548, 150)
    img = grade_eye(img, w - 158, 548, 150)
    a = np.asarray(img).astype(np.float32) / 255.0
    yy, xx = np.mgrid[0:h, 0:w]
    # Lash/lid island (top-left) and brow strip: darken the
    # painted strokes so the eye frame reads.
    lid = (xx < 0.18 * w) & (yy > 0.07 * h) & (yy < 0.22 * h)
    brow = (xx < 0.18 * w) & (yy < 0.06 * h)
    sat = a.max(axis=2) - a.min(axis=2)
    stroke = np.clip(sat * 3.0, 0, 1)
    for region, strength in ((lid, 0.55), (brow, 0.45)):
        k = (region * stroke * strength)[..., None]
        dark = a * np.array([0.42, 0.30, 0.38], np.float32)
        a = a * (1.0 - k) + dark * k
    img = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    # Blush: stronger, wider rose on both cheeks (face island
    # cheek UVs land near x 640/896, y 524 on the sheet).
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    dr = ImageDraw.Draw(over)
    for cx in (640, w - 640):
        dr.ellipse([cx - 105, 478, cx + 105, 572],
                   fill=(255, 115, 140, 54))
    over = over.filter(ImageFilter.GaussianBlur(26))
    img = Image.alpha_composite(img.convert("RGBA"), over).convert("RGB")
    return img


def paint_hair(img):
    """Warm the near-white highlight bands to cream so they
    stop clipping to white; leave the gold body alone."""
    a = np.asarray(img.convert("RGB")).astype(np.float32) / 255.0
    lum = a.mean(axis=2)
    sat = a.max(axis=2) - a.min(axis=2)
    white = smooth_np(0.86, 0.99, lum) * (1.0 - smooth_np(0.10, 0.25, sat))
    cream = a * np.array([1.0, 0.90, 0.72], np.float32)
    a = a * (1.0 - white[..., None] * 0.85) \
        + cream * (white[..., None] * 0.85)
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def replace_images(gltf, binary, painters):
    """painters: image index -> fn(PIL image) -> PIL image.
    Rebuilds the binary chunk keeping bufferView indices."""
    replaced = {}
    for index, fn in painters.items():
        image = gltf["images"][index]
        view = gltf["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        raw = bytes(binary[start:start + view["byteLength"]])
        painted = fn(Image.open(io.BytesIO(raw)))
        buf = io.BytesIO()
        painted.save(buf, "JPEG", quality=82)
        replaced[image["bufferView"]] = buf.getvalue()
        image["mimeType"] = "image/jpeg"
    out = bytearray()
    views = []
    for vi, view in enumerate(gltf["bufferViews"]):
        start = view.get("byteOffset", 0)
        raw = replaced.get(vi, bytes(binary[start:start + view["byteLength"]]))
        while len(out) % 4:
            out.append(0)
        views.append({**view, "byteOffset": len(out),
                      "byteLength": len(raw)})
        out += raw
    gltf["bufferViews"] = views
    gltf["buffers"][0]["byteLength"] = len(out)
    return out


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("cuteFace"):
        print("cute face already applied, skipping")
        return
    shape_geometry(gltf, binary)
    body_i = next(i for i, im in enumerate(gltf["images"])
                  if im.get("name") == "Body_Base")
    hair_i = next(i for i, im in enumerate(gltf["images"])
                  if im.get("name") == "Hair_Base")
    binary = replace_images(gltf, binary,
                            {body_i: paint_body, hair_i: paint_hair})
    gltf.setdefault("extras", {})["cuteFace"] = True
    total = write_glb(path, gltf, binary)
    print(f"cute face applied on {path} ({total} bytes)")


if __name__ == "__main__":
    main()
