#!/usr/bin/env python3
"""Smooth Felis jaw-to-neck transition and refine the mouth.

2026-12-22 feedback: the underside of the face into the neck
looks slightly unnatural; make it smooth.  The mouth texture
and shape improved; refine further.

Measured causes (bind space, metres):
  * The jaw underside is a flat shelf: chin front z=0.042 at
    y=0.97 while the throat front is z=0.016, so ~26mm of
    near-horizontal underside meets a narrow neck cylinder
    (half-width 22mm) at a hard angle.  From the front this
    reads as a fold / double chin, from below as a wide flat
    plate with a seam line where the head shell ends.
  * Stored normals in the lower face point front (custom
    anime normals), so the shelf shades flat and bright
    instead of curving away.
  * The mouth has no lip line in texture (uniform skin at
    u=768, v=571 on the 1536 sheet), so the closed mouth is
    only a tiny slit shadow.  A thin, light arc exactly on
    the slit plus a faint lower-lip flush reads as lips
    without the fixed-grin look of the earlier thick arc.
  * The smile morph lifts mouth corners (dy up to 9.5mm at
    1.0) but the chin/lower lip barely follow, stretching
    the lower face.  Add a small follow-through to existing
    smile deltas below the mouth.

Fix: curve the jaw underside up/back with a smooth falloff,
bring the throat front forward and widen the neck top so
head and neck meet as one slope, masked Laplacian smoothing
on both meshes, geometric-normal blending in the region,
subtle lip paint, smile follow-through.  Mouth slit verts
and the chin tip are protected.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 smooth-felis-jaw-neck.py <felis-base.glb>
"""
import io
import json
import math
import struct
import sys
from collections import defaultdict

from PIL import Image, ImageDraw, ImageFilter

SKIN = (251, 220, 202)
LIP_LINE = (198, 128, 134)
LIP_FLUSH = (244, 176, 178)


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    fmt = {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[
        acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def indices_of(gltf, binary, prim):
    acc = gltf["accessors"][prim["indices"]]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    fmt = {5123: "H", 5125: "I"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [struct.unpack_from("<" + fmt, binary,
                               start + size * i)[0]
            for i in range(acc["count"])]


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def laplacian(pos, tris, weights, iterations=6, lam=0.45):
    neighbours = defaultdict(set)
    for a, b, c in tris:
        neighbours[a].update((b, c))
        neighbours[b].update((a, c))
        neighbours[c].update((a, b))
    for _ in range(iterations):
        new = [p[:] for p in pos]
        for i, w in enumerate(weights):
            if w <= 0 or i not in neighbours:
                continue
            ns = neighbours[i]
            avg = [sum(pos[j][k] for j in ns) / len(ns)
                   for k in range(3)]
            for k in range(3):
                new[i][k] = pos[i][k] + lam * w * (
                    avg[k] - pos[i][k])
        pos[:] = new


def geometric_normals(pos, tris):
    acc = [[0.0, 0.0, 0.0] for _ in pos]
    for a, b, c in tris:
        u = [pos[b][k] - pos[a][k] for k in range(3)]
        v = [pos[c][k] - pos[a][k] for k in range(3)]
        n = [u[1] * v[2] - u[2] * v[1],
             u[2] * v[0] - u[0] * v[2],
             u[0] * v[1] - u[1] * v[0]]
        for i in (a, b, c):
            for k in range(3):
                acc[i][k] += n[k]
    out = []
    for n in acc:
        length = math.sqrt(sum(v * v for v in n)) or 1.0
        out.append([v / length for v in n])
    return out


def blend_normals(nor, geo, weights):
    for i, w in enumerate(weights):
        if w <= 0:
            continue
        # Keep the anime front-facing softness, but let the
        # real curvature show so the jaw curves into shadow.
        k = 0.62 * w
        mixed = [nor[i][j] + (geo[i][j] - nor[i][j]) * k
                 for j in range(3)]
        length = math.sqrt(sum(v * v for v in mixed)) or 1.0
        nor[i] = [v / length for v in mixed]


def tris_of(idx):
    return [(idx[i], idx[i + 1], idx[i + 2])
            for i in range(0, len(idx) - 2, 3)]


def fix_head(pos, nor, tris):
    weights = []
    moved = 0
    for i, (x, y, z) in enumerate(pos):
        # Region: lower face / jaw underside, fading out at
        # the cheeks and above the mouth line.
        w = smoothstep(1.005, 0.975, y) if y < 1.005 else 0.0
        # Protect the mouth slit and lips.
        if abs(x) < 0.021 and y > 0.976 and z > 0.034:
            w = 0.0
        weights.append(w)
        if w <= 0:
            continue
        # Curve the flat underside shelf up and back.  The
        # chin tip (front centre, lowest) stays; behind and
        # beside it the surface rises toward the throat.
        behind = smoothstep(0.040, 0.005, z) if z < 0.040 else 0.0
        side = smoothstep(0.012, 0.045, abs(x))
        lift = w * max(behind, 0.55 * side)
        pos[i][1] += 0.0075 * lift
        pos[i][2] -= 0.0035 * lift
        # Taper the jaw sides slightly inward toward the neck.
        pos[i][0] *= 1.0 - 0.05 * w * side
        moved += 1
    laplacian(pos, tris, weights, iterations=7, lam=0.42)
    blend_normals(nor, geometric_normals(pos, tris), weights)
    return moved


def fix_neck(pos, nor, tris):
    weights = []
    moved = 0
    for i, (x, y, z) in enumerate(pos):
        # Neck column only (not shoulders/arms/chest).
        if abs(x) > 0.035 or y < 0.945 or y > 1.0:
            weights.append(0.0)
            continue
        w = smoothstep(0.945, 0.970, y)
        weights.append(w)
        if w <= 0:
            continue
        top = smoothstep(0.93, 0.985, y)
        # Widen the neck top a touch and bring the throat
        # front forward so it meets the jaw underside as one
        # continuous slope instead of a shelf over a cylinder.
        pos[i][0] *= 1.0 + 0.10 * top
        if z > 0:
            front = smoothstep(0.0, 0.016, z)
            pos[i][2] += 0.0075 * top * front * (
                1.0 - min(1.0, abs(x) / 0.030))
        moved += 1
    laplacian(pos, tris, weights, iterations=5, lam=0.38)
    blend_normals(nor, geometric_normals(pos, tris), weights)
    return moved


def paint_mouth(img):
    img = img.convert("RGB")
    w, h = img.size
    sx, sy = w / 1536, h / 1536
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    cx, cy = 768 * sx, 571 * sy
    half = 20 * sx
    # Faint lower-lip flush below the slit.
    draw.ellipse([cx - 17 * sx, cy + 2 * sy,
                   cx + 17 * sx, cy + 13 * sy],
                  fill=LIP_FLUSH + (20,))
    # Thin lip line on the slit, corners lifted slightly.
    # Drawn as short segments so alpha can taper at corners.
    steps = 48
    for s in range(steps):
        t0 = s / steps * 2 - 1
        t1 = (s + 1) / steps * 2 - 1
        def point(t):
            return (cx + half * t,
                    cy - 2.6 * sy * t * t + 0.8 * sy * (1 - t * t))
        alpha = int(42 * (1 - 0.55 * abs(t0) ** 3))
        draw.line([point(t0), point(t1)],
                  fill=LIP_LINE + (alpha,),
                  width=max(1, int(round(2.4 * sx))))
    overlay = overlay.filter(ImageFilter.GaussianBlur(1.1 * sx))
    img.paste(Image.alpha_composite(
        img.convert("RGBA"), overlay).convert("RGB"), (0, 0))
    return img


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("jawNeckSmooth"):
        print("jaw/neck already smoothed, skipping")
        return
    replacements = {}
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            name = mesh.get("name")
            if name == "Body":
                fixer = fix_head
            elif name == "Skin" and prim["material"] == 3:
                fixer = fix_neck
            else:
                continue
            pos_i = prim["attributes"]["POSITION"]
            nor_i = prim["attributes"]["NORMAL"]
            pos = accessor(gltf, binary, pos_i)
            nor = accessor(gltf, binary, nor_i)
            tris = tris_of(indices_of(gltf, binary, prim))
            moved = fixer(pos, nor, tris)
            print(f"{name}: {moved} verts adjusted")
            for index, data in ((pos_i, pos), (nor_i, nor)):
                raw = b"".join(struct.pack("<fff", *v)
                               for v in data)
                view = gltf["accessors"][index]["bufferView"]
                replacements[view] = raw
                acc = gltf["accessors"][index]
                if "min" in acc:
                    acc["min"] = [min(v[k] for v in data)
                                  for k in range(3)]
                    acc["max"] = [max(v[k] for v in data)
                                  for k in range(3)]
    # Smile follow-through: existing deltas below the mouth
    # gain a small upward follow so the lower face is not
    # left behind while the corners lift.
    mesh = next(m for m in gltf["meshes"]
                if m.get("name") == "Body")
    prim = mesh["primitives"][0]
    names = mesh["extras"]["targetNames"]
    smile_acc = gltf["accessors"][
        prim["targets"][names.index("smile")]["POSITION"]]
    if "sparse" in smile_acc:
        sparse = smile_acc["sparse"]
        iview = gltf["bufferViews"][sparse["indices"]["bufferView"]]
        istart = iview.get("byteOffset", 0)
        indices = [struct.unpack_from("<H", binary,
                                     istart + 2 * k)[0]
                   for k in range(sparse["count"])]
        values_view = sparse["values"]["bufferView"]
        vview = gltf["bufferViews"][values_view]
        vstart = vview.get("byteOffset", 0)
        values = [list(struct.unpack_from("<fff", binary,
                                          vstart + 12 * k))
                  for k in range(sparse["count"])]
    else:
        indices = list(range(smile_acc["count"]))
        values_view = smile_acc["bufferView"]
        values = accessor(gltf, binary,
                          prim["targets"][names.index("smile")]["POSITION"])
    body_pos = accessor(gltf, binary,
                        prim["attributes"]["POSITION"])
    for k, vert in enumerate(indices):
        x, y, z = body_pos[vert]
        if y < 0.984 and z > 0.01:
            follow = 0.0008 * smoothstep(0.984, 0.966, y) * (
                1.0 - min(1.0, abs(x) / 0.045))
            values[k][1] += follow
            values[k][2] += 0.35 * follow
    replacements[values_view] = b"".join(
        struct.pack("<fff", *v) for v in values)
    smile_acc["min"] = [min(v[k] for v in values)
                        for k in range(3)]
    smile_acc["max"] = [max(v[k] for v in values)
                        for k in range(3)]
    # Mouth texture refinement.
    img_index = next(i for i, im in enumerate(gltf["images"])
                     if im.get("name") == "Body_Base")
    img_view = gltf["images"][img_index]["bufferView"]
    view = gltf["bufferViews"][img_view]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    painted = paint_mouth(Image.open(io.BytesIO(raw)))
    buf = io.BytesIO()
    painted.save(buf, "JPEG", quality=84)
    replacements[img_view] = buf.getvalue()

    chunks = []
    offset = 0
    for vi, view in enumerate(gltf["bufferViews"]):
        if vi in replacements:
            data = replacements[vi]
        else:
            s = view.get("byteOffset", 0)
            data = bytes(binary[s:s + view["byteLength"]])
        pad = (-offset) % 4
        if pad:
            chunks.append(b"\x00" * pad)
            offset += pad
        view["byteOffset"] = offset
        view["byteLength"] = len(data)
        chunks.append(data)
        offset += len(data)
    binary = bytearray(b"".join(chunks))
    binary += b"\x00" * (-len(binary) % 4)
    gltf["buffers"][0]["byteLength"] = len(binary)
    gltf.setdefault("extras", {})["jawNeckSmooth"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(binary), 0x004E4942))
        fh.write(binary)
    print(f"jaw/neck smoothed on {path} ({total} bytes)")


if __name__ == "__main__":
    main()
