#!/usr/bin/env python3
"""Polish Felis mouth / jaw against the game-model study.

Second pass after refine-felis-mouth-jaw.py.  Measured on
the current base (front renders at mouth 0 / 0.38 / 1.0
with resting smile 0.5, plus bind-space numbers):

  * At the 0.38 resting value the opening is a round dot
    (~5.3mm wide x ~4.8mm tall): the interior fan grows
    as tall as it grows wide.  The HoYoverse reference
    models (research only, nothing copied) keep a small
    opening wider than tall, with the corners travelling
    out/up as their own small control.
  * The smile morph lifts the mouth corners 6.6mm and
    pulls them 3.3mm inward at 1.0 -- about twice the
    reference corner travel (~0.2% of height) -- which
    pinches the corners and folds a marionette crease
    from each corner down to the chin.
  * The chin tip sits ~19mm behind the mouth plane and
    the jaw width collapses 82mm -> 53mm -> 39mm within
    15mm below the mouth, so the lower face reads as a
    flat-bottomed point with faceted sides.

Fix, all in place (same buffer sizes, size budget held):
widen the interior/ring fan sideways and trim its height
so a small opening is a wide oval, give the corners a
small out/up travel inside v_aa so they stay up while
the jaw drops, halve the smile corner lift/inward pull,
bring the chin forward, round its bottom edge, widen
the pinched jaw a touch, then masked Laplacian smoothing
plus geometric-normal blending over the crease/jaw zone
(slit and interior protected).

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 polish-felis-mouth-jaw.py <felis-base.glb>
"""
import json
import math
import struct
import sys
from collections import defaultdict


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
    if "bufferView" not in acc:
        out = [[0.0] * n for _ in range(acc["count"])]
        sparse = acc["sparse"]
        iview = gltf["bufferViews"][sparse["indices"]["bufferView"]]
        ifmt = {5123: "H", 5125: "I",
                5121: "B"}[sparse["indices"]["componentType"]]
        isize = struct.calcsize(ifmt)
        indices = [struct.unpack_from(
            "<" + ifmt, binary,
            iview.get("byteOffset", 0) + isize * k)[0]
            for k in range(sparse["count"])]
        vview = gltf["bufferViews"][sparse["values"]["bufferView"]]
        for k, vert in enumerate(indices):
            out[vert] = list(struct.unpack_from(
                "<" + "f" * n, binary,
                vview.get("byteOffset", 0) + 4 * n * k))
        return out
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    fmt = {5126: "f", 5123: "H", 5125: "I",
           5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def store_dense(gltf, binary, index, data):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    raw = b"".join(struct.pack("<fff", *v) for v in data)
    assert len(raw) == view["byteLength"], (len(raw), view)
    binary[start:start + len(raw)] = raw
    if "min" in acc:
        acc["min"] = [min(v[k] for v in data) for k in range(3)]
        acc["max"] = [max(v[k] for v in data) for k in range(3)]


def store_sparse(gltf, binary, index, dense):
    acc = gltf["accessors"][index]
    sparse = acc["sparse"]
    iview = gltf["bufferViews"][sparse["indices"]["bufferView"]]
    ifmt = {5123: "H", 5125: "I",
            5121: "B"}[sparse["indices"]["componentType"]]
    isize = struct.calcsize(ifmt)
    indices = [struct.unpack_from(
        "<" + ifmt, binary,
        iview.get("byteOffset", 0) + isize * k)[0]
        for k in range(sparse["count"])]
    # In-place only: a vert outside the sparse set gaining
    # a delta would need a bigger buffer (size budget).
    outside = [i for i, d in enumerate(dense)
               if any(d) and i not in set(indices)]
    assert not outside, f"new sparse verts {outside[:8]}"
    vview = gltf["bufferViews"][sparse["values"]["bufferView"]]
    start = vview.get("byteOffset", 0)
    raw = b"".join(struct.pack("<fff", *dense[i]) for i in indices)
    assert len(raw) == vview["byteLength"], (len(raw), vview)
    binary[start:start + len(raw)] = raw
    acc["min"] = [min(v[k] for v in dense) for k in range(3)]
    acc["max"] = [max(v[k] for v in dense) for k in range(3)]


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def gauss(v, sigma):
    return math.exp(-((v / sigma) ** 2))


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("mouthJawPolished"):
        print("mouth/jaw already polished, skipping")
        return
    mesh = next(m for m in gltf["meshes"]
                if (m.get("extras") or {}).get("targetNames"))
    prim = mesh["primitives"][0]
    names = mesh["extras"]["targetNames"]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    nor = accessor(gltf, binary, prim["attributes"]["NORMAL"])
    uv = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    idx = [v[0] for v in accessor(gltf, binary, prim["indices"])]
    tris = [(idx[i], idx[i + 1], idx[i + 2])
            for i in range(0, len(idx) - 2, 3)]

    def face(i):
        return 0.40 < uv[i][0] < 0.60 and 0.28 < uv[i][1] < 0.46

    # --- base geometry: chin / jaw silhouette ---
    moved = 0
    for i, (x, y, z) in enumerate(pos):
        if not face(i):
            continue
        # Chin tip forward and a hair longer: it sat
        # ~19mm behind the mouth plane.
        g = gauss(x, 0.013) * gauss(y - 0.973, 0.005)
        if g > 0.01 and z > 0.02:
            pos[i][2] += 0.0018 * g
            pos[i][1] -= 0.0005 * g
            moved += 1
        # Widen the pinched jaw just below the mouth so
        # cheek -> jaw -> chin is one taper.
        g = (gauss(y - 0.978, 0.006)
             * smooth(0.012, 0.022, abs(x))
             * (1.0 - smooth(0.034, 0.046, abs(x))))
        if g > 0.01:
            pos[i][0] *= 1.0 + 0.035 * g
            moved += 1
        # Round the flat chin bottom: sides rise, centre
        # stays the lowest point.
        if y < 0.978 and abs(x) > 0.008:
            pos[i][1] += (0.0022 * smooth(0.008, 0.024, abs(x))
                          * smooth(0.978, 0.972, y))
            moved += 1
        # Closed mouth reads as a flat slit: lift the
        # corners a touch in the base shape so the resting
        # line is a shallow smile arc, not a straight bar.
        g = gauss(abs(x) - 0.018, 0.005) * gauss(y - 0.985, 0.003)
        if g > 0.01 and z > 0.040:
            pos[i][1] += 0.0009 * g
            moved += 1
    # --- masked smoothing over crease / jaw zone ---
    weights = []
    for i, (x, y, z) in enumerate(pos):
        w = 0.0
        if face(i) and 0.958 < y < 0.996:
            w = 0.75 * smooth(0.958, 0.970, y) \
                * (1.0 - smooth(0.990, 0.996, y))
            # Protect the slit / lips themselves.
            if abs(x) < 0.020 and y > 0.978 and z > 0.040:
                w = 0.0
        weights.append(w)
    neighbours = defaultdict(set)
    for a, b, c in tris:
        neighbours[a].update((b, c))
        neighbours[b].update((a, c))
        neighbours[c].update((a, b))
    for _ in range(12):
        new = [p[:] for p in pos]
        for i, w in enumerate(weights):
            if w <= 0 or i not in neighbours:
                continue
            ns = neighbours[i]
            for k in range(3):
                avg = sum(pos[j][k] for j in ns) / len(ns)
                new[i][k] = pos[i][k] + 0.40 * w * (avg - pos[i][k])
        pos = new
    # --- normals: let real curvature show in the zone ---
    geo = [[0.0, 0.0, 0.0] for _ in pos]
    for a, b, c in tris:
        u = [pos[b][k] - pos[a][k] for k in range(3)]
        v = [pos[c][k] - pos[a][k] for k in range(3)]
        n = [u[1] * v[2] - u[2] * v[1],
             u[2] * v[0] - u[0] * v[2],
             u[0] * v[1] - u[1] * v[0]]
        for j in (a, b, c):
            for k in range(3):
                geo[j][k] += n[k]
    for i, w in enumerate(weights):
        if w <= 0:
            continue
        length = math.sqrt(sum(v * v for v in geo[i]))
        if not length:
            continue
        target = [v / length for v in geo[i]]
        if sum(target[k] * nor[i][k] for k in range(3)) < 0:
            target = [-v for v in target]
        k = 0.85 * w
        mixed = [nor[i][j] + (target[j] - nor[i][j]) * k
                 for j in range(3)]
        length = math.sqrt(sum(v * v for v in mixed)) or 1.0
        nor[i] = [v / length for v in mixed]
    print(f"base: {moved} verts shaped, "
          f"{sum(1 for w in weights if w > 0)} smoothed")

    # --- v_aa: wide oval opening, corners stay up ---
    aa_i = prim["targets"][names.index("vrc.v_aa")]["POSITION"]
    aa = accessor(gltf, binary, aa_i)
    widened = corners = 0
    for i, (x, y, z) in enumerate(pos):
        interior = uv[i][1] < 0.05 and any(aa[i])
        ring = (face(i) and abs(x) < 0.003
                and 0.982 < y < 0.987 and z > 0.045)
        if interior or ring:
            aa[i][0] *= 1.38
            aa[i][1] *= 0.88 if aa[i][1] > 0 else 0.94
            widened += 1
        elif face(i) and 0.011 < abs(x) < 0.026 \
                and 0.979 < y < 0.991 and z > 0.040 \
                and any(aa[i]):
            g = gauss(abs(x) - 0.017, 0.006) \
                * gauss(y - 0.985, 0.004)
            aa[i][1] += 0.0016 * g
            aa[i][0] += math.copysign(0.0012 * g, x)
            corners += 1
    print(f"v_aa: {widened} fan verts widened, "
          f"{corners} corner verts lifted")

    # --- smile: corner travel back to reference scale ---
    smile_i = prim["targets"][names.index("smile")]["POSITION"]
    smile = accessor(gltf, binary, smile_i)
    before = max(abs(d[1]) for d in smile)
    for i, (x, y, z) in enumerate(pos):
        g = smooth(0.010, 0.020, abs(x)) * gauss(y - 0.985, 0.012)
        if g > 0.01:
            smile[i][1] *= 1.0 - 0.42 * g
            smile[i][0] *= 1.0 - 0.45 * g
            smile[i][2] *= 1.0 - 0.30 * g
    after = max(abs(d[1]) for d in smile)
    print(f"smile corner lift {before*1000:.1f}mm -> "
          f"{after*1000:.1f}mm at 1.0")

    store_dense(gltf, binary, prim["attributes"]["POSITION"], pos)
    store_dense(gltf, binary, prim["attributes"]["NORMAL"], nor)
    store_sparse(gltf, binary, aa_i, aa)
    store_dense(gltf, binary, smile_i, smile)
    gltf.setdefault("extras", {})["mouthJawPolished"] = True
    total = write_glb(path, gltf, binary)
    print(f"mouth/jaw polished on {path} ({total} bytes)")


if __name__ == "__main__":
    main()
