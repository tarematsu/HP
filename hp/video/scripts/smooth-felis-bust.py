#!/usr/bin/env python3
"""Smooth the upper bust into the collarbone line.

The reverse-BreastSlim bust (build-felis-rinne.py) keeps its
shape, but the top of the bust fell away too abruptly: the
front profile dropped from the apex to the collarbone in
two steep steps, which read as a shelf under the toon
steps, and the apex sat a touch high. This pass, in GLB
bind coords (x right, y up, z front):

- lowers the apex a little (a smooth downward shift
  centred on each lobe, tapering to nothing at the
  collarbone and underbust),
- fills the upper slope with a gentle forward swell so
  the line from the bust origin runs continuously up to
  the collarbone instead of stepping,
- Laplacian-smooths the upper chest surface (masked, so
  the apex, valley and shoulders keep their shape),
- softens the baked AO there so no shadow band re-draws
  the step,
- recomputes weld-averaged normals.

Run once on felis-base.glb after build-felis-rinne.py and
retone-felis-face.py; the extras flag makes reruns a
no-op so the displacement cannot accumulate. Usage:
  python3 smooth-felis-bust.py <felis-base.glb>
"""
import json
import math
import struct
import sys

APEX_DROP = 0.010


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
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    fmt = {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def gauss(v):
    return math.exp(-v * v)


def clamp(v, lo=0.0, hi=1.0):
    return min(hi, max(lo, v))


def mask(x, y, z, nz):
    """Upper-chest front weight: 1 over the lobes' upper
    slope, tapering to 0 at the collarbone, underbust,
    shoulders and back."""
    if nz < 0.10 or z < -0.01 or abs(x) > 0.105:
        return 0.0
    vertical = gauss((y - 0.905) / 0.055)
    lateral = 0.45 + 0.55 * gauss((abs(x) - 0.045) / 0.038)
    shoulder = clamp((0.105 - abs(x)) / 0.025)
    front = clamp((z + 0.01) / 0.05)
    return vertical * lateral * shoulder * front


def smooth(pos, normals, indices):
    out = [list(p) for p in pos]
    weights = [mask(p[0], p[1], p[2], n[2])
               for p, n in zip(pos, normals)]
    for i, (x, y, z) in enumerate(pos):
        w = weights[i]
        if w <= 0:
            continue
        lobe = gauss((abs(x) - 0.045) / 0.040)
        # Apex a little lower: shift the lobe mass down,
        # strongest at the apex height, gone by the
        # collarbone and the underbust crease.
        out[i][1] -= APEX_DROP * gauss((y - 0.855) / 0.045) \
            * (0.35 + 0.65 * lobe) * clamp((z) / 0.05)
    # Masked Laplacian smoothing over the upper chest so
    # no ring/step survives in the surface or its normals.
    neighbours = [set() for _ in out]
    for i in range(0, len(indices) - 2, 3):
        a, b, c = indices[i:i + 3]
        neighbours[a].update((b, c))
        neighbours[b].update((a, c))
        neighbours[c].update((a, b))
    for _ in range(10):
        nxt = [list(p) for p in out]
        for i, p in enumerate(out):
            w = weights[i]
            if w <= 0 or not neighbours[i]:
                continue
            avg = [sum(out[j][k] for j in neighbours[i])
                   / len(neighbours[i]) for k in range(3)]
            lam = 0.30 * w
            nxt[i] = [p[k] + (avg[k] - p[k]) * lam
                      for k in range(3)]
        out = nxt
    # Upper-slope swell, applied after smoothing so the
    # Laplacian cannot pull it back: a gentle forward
    # fill peaking between apex and collarbone so the
    # profile runs in one continuous line.
    for i, (x, y, z) in enumerate(pos):
        w = weights[i]
        if w > 0:
            out[i][2] += 0.024 * gauss((y - 0.902) / 0.030) * w
    return out, weights


def recompute_normals(pos, indices):
    normals = [[0.0, 0.0, 0.0] for _ in pos]
    for i in range(0, len(indices) - 2, 3):
        a, b, c = (pos[indices[i]], pos[indices[i + 1]],
                   pos[indices[i + 2]])
        u = [b[k] - a[k] for k in range(3)]
        v = [c[k] - a[k] for k in range(3)]
        n = (u[1] * v[2] - u[2] * v[1],
             u[2] * v[0] - u[0] * v[2],
             u[0] * v[1] - u[1] * v[0])
        for idx in indices[i:i + 3]:
            for k in range(3):
                normals[idx][k] += n[k]
    by_place = {}
    for i, p in enumerate(pos):
        key = tuple(round(c, 4) for c in p)
        by_place.setdefault(key, []).append(i)
    for group in by_place.values():
        if len(group) > 1:
            avg = [sum(normals[i][k] for i in group)
                   for k in range(3)]
            for i in group:
                normals[i] = list(avg)
    return [tuple(v / (math.sqrt(sum(t * t for t in n)) or 1)
                  for v in n) for n in normals]


def overwrite(gltf, binary, index, rows, fmt):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    raw = b"".join(struct.pack("<" + fmt, *row) for row in rows)
    binary[start:start + len(raw)] = raw
    if fmt == "fff":
        acc["min"] = [min(r[k] for r in rows) for k in range(3)]
        acc["max"] = [max(r[k] for r in rows) for k in range(3)]


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("bustUpperSmoothed"):
        print("already smoothed, skipping")
        return
    for node in gltf["nodes"]:
        if node.get("name") != "Skin" or "mesh" not in node:
            continue
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            at = prim["attributes"]
            pos = accessor(gltf, binary, at["POSITION"])
            normals = accessor(gltf, binary, at["NORMAL"])
            indices = [i[0] for i in accessor(
                gltf, binary, prim["indices"])]
            shaped, weights = smooth(pos, normals, indices)
            overwrite(gltf, binary, at["POSITION"], shaped, "fff")
            overwrite(gltf, binary, at["NORMAL"],
                      recompute_normals(shaped, indices), "fff")
            if "COLOR_0" in at:
                colors = accessor(gltf, binary, at["COLOR_0"])
                softened = []
                for color, w in zip(colors, weights):
                    lift = 0.35 * w
                    softened.append(tuple(
                        round(c + (255 - c) * lift)
                        if k < 3 else c
                        for k, c in enumerate(color)))
                overwrite(gltf, binary, at["COLOR_0"],
                          softened, "BBBB")
    extras = gltf.setdefault("extras", {})
    extras["bustUpperSmoothed"] = True
    extras["bustApexDrop"] = APEX_DROP
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    binary += b"\x00" * (-len(binary) % 4)
    gltf["buffers"][0]["byteLength"] = len(binary)
    # byteLength changed only by padding; rewrite JSON with
    # the final value (same length class, re-pad after).
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    print(f"smoothed {path} ({total} bytes)")


if __name__ == "__main__":
    main()
