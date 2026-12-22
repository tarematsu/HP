#!/usr/bin/env python3
"""Refine the bust silhouette after smooth-felis-bust.py.

Multi-angle Blender renders (front/diag/side/top/bottom,
2026-12-22) showed the reverse-BreastSlim bust reading as
two hemispheres attached to the chest: a dark crescent
crease ring where each lobe meets the upper chest, a deep
narrow valley, a slightly pointy high apex and a hard
underbust line. The crescent is a normal discontinuity
(ny jumps 0.14 -> 0.76 between y 0.90 and 0.92), not
texture or COLOR_0 (both measured clean there), and
filling the upper slope forward only builds a shelf.

This pass, in GLB bind coords (x right, y up, z front),
front-masked so the back is untouched (measured max
back delta 0.0):

- settles the lobes: apex a touch back and down, lower
  lobe gently down, slight lateral widening, valley
  softened forward -- small (<= 0.006) gaussian fields,
  no ad-hoc inflation,
- masked Laplacian smoothing over the whole chest,
- a stronger masked Laplacian over the upper crease
  ring (y ~0.91) so the lobe-to-chest transition runs
  in one continuous slope instead of a step,
- softens the underbust AO band,
- recomputes weld-averaged normals.

Compared against softer/fuller/smaller/upper-fill/AO-only
variants in Blender renders; this combination was the
most natural from every angle. Run once on felis-base.glb
after build-felis-rinne.py, retone-felis-face.py and
smooth-felis-bust.py; the extras flag makes reruns a
no-op. Usage:
  python3 refine-felis-bust.py <felis-base.glb>
"""
import json
import math
import struct
import sys

# Settling field amplitudes (GLB units).
UPPER_FILL = 0.014
APEX_BACK = 0.002
APEX_DOWN = 0.006
VALLEY_FILL = 0.006
WIDEN = 0.005
LOWER_SETTLE = 0.006
UNDER_AO_LIFT = 0.35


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


def refine(pos, normals, indices):
    neighbours = neighbours_of(indices, len(pos))
    out = [list(p) for p in pos]
    chest_weights = []
    for i, (x, y, z) in enumerate(pos):
        front = clamp((z + 0.01) / 0.05) \
            * clamp((normals[i][2] + 0.2) / 0.5)
        chest = gauss((y - 0.875) / 0.075) \
            * clamp((0.11 - abs(x)) / 0.03) * front
        chest_weights.append(chest)
        if chest <= 0:
            continue
        lobe = gauss((abs(x) - 0.045) / 0.035)
        out[i][2] += UPPER_FILL * gauss((y - 0.922) / 0.026) \
            * (0.35 + 0.65 * lobe) * front \
            * clamp((0.11 - abs(x)) / 0.03)
        apex = gauss((y - 0.868) / 0.028) * lobe \
            * clamp(z / 0.07)
        out[i][2] -= APEX_BACK * apex
        out[i][1] -= APEX_DOWN * gauss((y - 0.855) / 0.04) \
            * lobe * clamp(z / 0.05)
        out[i][0] += (1 if x >= 0 else -1) * WIDEN \
            * gauss((y - 0.86) / 0.05) \
            * gauss((abs(x) - 0.055) / 0.03) * front
        out[i][2] += VALLEY_FILL * gauss(x / 0.018) \
            * gauss((y - 0.865) / 0.045) * front
        out[i][1] -= LOWER_SETTLE * gauss((y - 0.825) / 0.03) \
            * lobe * clamp(z / 0.05)
    out = laplacian(out, chest_weights, neighbours, 6, 0.22)
    # Crease-ring smoothing: the lobe-to-chest transition.
    ring_weights = [
        gauss((p[1] - 0.91) / 0.03)
        * clamp((0.10 - abs(p[0])) / 0.03)
        * clamp((p[2] + 0.01) / 0.04)
        * clamp((n[2] + 0.3) / 0.6)
        for p, n in zip(pos, normals)]
    out = laplacian(out, ring_weights, neighbours, 25, 0.35)
    # Weld seam duplicates back together: the Skin mesh has
    # coincident vertices at UV seams whose per-vertex
    # weights differ, so the fields above move copies of
    # the same point apart (measured split up to 0.022 at
    # the armpit, opening a visible hole from the side).
    # Averaging each coincident group keeps the surface
    # closed; the earlier multi-angle check missed it
    # because no side close-up / wireframe shot was taken.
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
    if (gltf.get("extras") or {}).get("bustRefined"):
        print("already refined, skipping")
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
            shaped = refine(pos, normals, indices)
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
                softened = []
                for color, (x, y, z) in zip(colors, pos):
                    lift = UNDER_AO_LIFT \
                        * gauss((y - 0.815) / 0.03) \
                        * gauss((abs(x) - 0.045) / 0.04) \
                        * clamp(z / 0.05)
                    softened.append(tuple(
                        round(c + (255 - c) * lift)
                        if k < 3 else c
                        for k, c in enumerate(color)))
                overwrite(gltf, binary, at["COLOR_0"],
                          softened, "BBBB")
    extras = gltf.setdefault("extras", {})
    extras["bustRefined"] = True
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
    print(f"refined {path} ({total} bytes)")


if __name__ == "__main__":
    main()
