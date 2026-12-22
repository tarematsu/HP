#!/usr/bin/env python3
"""Give the bust a gentle upper slope and a round lower lobe.

User feedback (2026-12-22): the refined bust reads too
round overall; the upper side should slope gently and
the lower side should be round, with clear contrast
(merihari), and slightly larger than before.

Profile before this pass (lobe band max z): apex 0.087
at y0.855, upper slope still 0.067 at y0.895 and 0.052
at y0.910 -- the upper lobe bulges almost as much as
the lower, so the silhouette is one round ball.

This pass, in GLB bind coords (x right, y up, z front),
front-masked so the back is untouched (measured):

- upper slope settles back a little so the line from
  the collarbone descends gently to the apex instead
  of doming,
- lower lobe swells forward and rounds under, apex
  moves a touch forward/down, slight lateral widening
  (slightly larger overall, lower-weighted),
- underbust crease is re-defined with a small inward
  field and a touch of AO so the round lower lobe
  ends in a clear line,
- light masked Laplacian, seam weld (armpit hole must
  not reopen), weld-averaged normals.

Run once after refine-felis-bust.py / fill-felis-
armpit.py / gloss-felis-texture.py; extras flag makes
reruns a no-op. Amplitudes can be overridden by env
for variant comparison. Usage:
  python3 merihari-felis-bust.py <felis-base.glb>
"""
import json
import math
import os
import struct
import sys


def env(name, default):
    return float(os.environ.get(name, default))


UPPER_BACK = env("BUST_UPPER_BACK", 0.008)
LOWER_FWD = env("BUST_LOWER_FWD", 0.011)
APEX_FWD = env("BUST_APEX_FWD", 0.004)
APEX_DOWN = env("BUST_APEX_DOWN", 0.003)
WIDEN = env("BUST_WIDEN", 0.003)
CREASE_IN = env("BUST_CREASE_IN", 0.0035)
UNDER_AO = env("BUST_UNDER_AO", 0.18)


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


def neighbours_of(indices, count):
    neighbours = [set() for _ in range(count)]
    for i in range(0, len(indices) - 2, 3):
        a, b, c = indices[i:i + 3]
        neighbours[a].update((b, c))
        neighbours[b].update((a, c))
        neighbours[c].update((a, b))
    return neighbours


def laplacian(pos, weights, neighbours, iterations, lam_max):
    out = [list(p) for p in pos]
    for _ in range(iterations):
        nxt = [list(p) for p in out]
        for i, p in enumerate(out):
            w = weights[i]
            if w <= 0 or not neighbours[i]:
                continue
            avg = [sum(out[j][k] for j in neighbours[i])
                   / len(neighbours[i]) for k in range(3)]
            lam = lam_max * w
            nxt[i] = [p[k] + (avg[k] - p[k]) * lam
                      for k in range(3)]
        out = nxt
    return out


def shape(pos, normals, indices):
    neighbours = neighbours_of(indices, len(pos))
    out = [list(p) for p in pos]
    weights = []
    for i, (x, y, z) in enumerate(pos):
        front = clamp((z + 0.01) / 0.05) \
            * clamp((normals[i][2] + 0.2) / 0.5)
        side = clamp((0.11 - abs(x)) / 0.03)
        chest = gauss((y - 0.865) / 0.07) * side * front
        weights.append(chest)
        if chest <= 0:
            continue
        lobe = gauss((abs(x) - 0.045) / 0.035)
        # Upper slope: settle back, strongest just above
        # the apex, gone at the collarbone.
        out[i][2] -= UPPER_BACK * gauss((y - 0.898) / 0.026) \
            * (0.3 + 0.7 * lobe) * front * side
        # Lower lobe: round forward swell under the apex.
        out[i][2] += LOWER_FWD * gauss((y - 0.833) / 0.030) \
            * lobe * front * side
        # Apex a touch forward and down (slightly larger,
        # weight sits lower).
        out[i][2] += APEX_FWD * gauss((y - 0.855) / 0.024) \
            * lobe * clamp(z / 0.06)
        out[i][1] -= APEX_DOWN * gauss((y - 0.850) / 0.038) \
            * lobe * clamp(z / 0.05)
        out[i][0] += (1 if x >= 0 else -1) * WIDEN \
            * gauss((y - 0.845) / 0.045) \
            * gauss((abs(x) - 0.055) / 0.03) * front
        # Underbust crease: small inward line so the
        # round lower lobe ends clearly.
        out[i][2] -= CREASE_IN * gauss((y - 0.804) / 0.011) \
            * lobe * front * side
    out = laplacian(out, weights, neighbours, 4, 0.18)
    # Weld seam duplicates (armpit hole must not reopen).
    groups = {}
    for i, p in enumerate(pos):
        key = tuple(round(c, 5) for c in p)
        groups.setdefault(key, []).append(i)
    for group in groups.values():
        if len(group) > 1:
            avg = [sum(out[i][k] for i in group) / len(group)
                   for k in range(3)]
            for i in group:
                out[i] = list(avg)
    return out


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
    if (gltf.get("extras") or {}).get("bustMerihari") \
            and not os.environ.get("BUST_FORCE"):
        print("already shaped, skipping")
        return
    for node in gltf["nodes"]:
        if node.get("name") != "Skin" or "mesh" not in node:
            continue
        # prim 0 is the body; later prims are nails etc.
        prim = gltf["meshes"][node["mesh"]]["primitives"][0]
        at = prim["attributes"]
        pos = accessor(gltf, binary, at["POSITION"])
        normals = accessor(gltf, binary, at["NORMAL"])
        indices = [i[0] for i in accessor(
            gltf, binary, prim["indices"])]
        shaped = shape(pos, normals, indices)
        back_delta = max(
            (abs(shaped[i][k] - pos[i][k])
             for i in range(len(pos)) if pos[i][2] < -0.02
             for k in range(3)), default=0.0)
        print(f"back max delta {back_delta:.6f}")
        overwrite(gltf, binary, at["POSITION"], shaped, "fff")
        overwrite(gltf, binary, at["NORMAL"],
                  recompute_normals(shaped, indices), "fff")
        if "COLOR_0" in at:
            colors = accessor(gltf, binary, at["COLOR_0"])
            shaded = []
            for color, (x, y, z) in zip(colors, pos):
                dark = UNDER_AO \
                    * gauss((y - 0.806) / 0.016) \
                    * gauss((abs(x) - 0.045) / 0.04) \
                    * clamp(z / 0.05)
                shaded.append(tuple(
                    round(c * (1 - dark)) if k < 3 else c
                    for k, c in enumerate(color)))
            overwrite(gltf, binary, at["COLOR_0"],
                      shaded, "BBBB")
    extras = gltf.setdefault("extras", {})
    extras["bustMerihari"] = True
    binary += b"\x00" * (-len(binary) % 4)
    gltf["buffers"][0]["byteLength"] = len(binary)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    print(f"shaped {path} ({total} bytes)")


if __name__ == "__main__":
    main()
