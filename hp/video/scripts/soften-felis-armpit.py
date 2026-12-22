#!/usr/bin/env python3
"""Soften the armpit crescent and under-arm seam line.

Diagnosis (2026-12-22, gaming-PC Blender close-ups of
26 variants): the grey crescent seen from the side is
the front armpit fold -- the gap between the chest
slope and the deltoid shell's front/bottom, showing
the hollow's inner surface (vertex colour is already
255 there, so it is pure shading of a surface facing
away).  The thin line under the arm in T/up poses is
the shell crossing the armpit bottom.  Rejected after
rendering: raising the hollow, torso-side bulge,
moving the arm chain in 0.005/0.009, weight diffusion,
shell front extension, and a recessed armpit patch
primitive (read as a plate in every pose).

Fix: scale the shell (Skin idx >= 5585) about its
centre (y 0.907, z -0.003) by y x1.18 and z x1.30 so
its front/bottom fills the fold and meets chest and
armpit with overlap instead of a gap, recompute shell
normals, then blend armpit-region normals toward
outward/up (0.4 max, smooth falloff) so the remaining
fold shades as skin instead of a grey crescent.
Weights and topology are untouched, so the 40 pose
patterns, scene poses, palms and tail are unaffected.

Run once after polish-felis-shoulder.py; the
shoulderArmpitSoftened extras flag guards reruns.
Usage: python3 soften-felis-armpit.py <felis-base.glb>
"""
import json
import math
import struct
import sys

KEEP = 5585
CENTRE_Y = 0.907
CENTRE_Z = -0.003
SCALE_Y = 1.18
SCALE_Z = 1.30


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


def write_accessor(gltf, binary, index, rows, fmt):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    for k, row in enumerate(rows):
        struct.pack_into("<" + fmt, binary,
                         start + struct.calcsize(fmt) * k, *row)


def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.get("extras") or {}
    if extras.get("shoulderArmpitSoftened"):
        print("already softened, skipping")
        return
    if not extras.get("shoulderPolished"):
        raise SystemExit("run polish-felis-shoulder.py first")
    node = next(n for n in gltf["nodes"]
                if n.get("name") == "Skin" and "mesh" in n)
    prim = gltf["meshes"][node["mesh"]]["primitives"][0]
    at = prim["attributes"]
    pos = accessor(gltf, binary, at["POSITION"])
    normals = accessor(gltf, binary, at["NORMAL"])
    indices = [r[0] for r in accessor(gltf, binary, prim["indices"])]
    tris = [indices[i:i + 3] for i in range(0, len(indices), 3)]

    # Shell scale about its centre (front/bottom fill).
    for i in range(KEEP, len(pos)):
        pos[i][1] = CENTRE_Y + (pos[i][1] - CENTRE_Y) * SCALE_Y
        pos[i][2] = CENTRE_Z + (pos[i][2] - CENTRE_Z) * SCALE_Z

    # Area-weighted shell normals.
    acc = {i: [0.0, 0.0, 0.0] for i in range(KEEP, len(pos))}
    for tri in tris:
        if not any(i in acc for i in tri):
            continue
        a, b, c = (pos[i] for i in tri)
        u = [b[k] - a[k] for k in range(3)]
        v = [c[k] - a[k] for k in range(3)]
        n = [u[1] * v[2] - u[2] * v[1],
             u[2] * v[0] - u[0] * v[2],
             u[0] * v[1] - u[1] * v[0]]
        for i in tri:
            if i in acc:
                for k in range(3):
                    acc[i][k] += n[k]
    for i, n in acc.items():
        length = math.sqrt(sum(x * x for x in n)) or 1.0
        normals[i] = [x / length for x in n]

    # Armpit fold normals toward outward/up.
    touched = 0
    for i in range(len(pos)):
        x, y, z = pos[i]
        ax = abs(x)
        if 0.035 < ax < 0.12 and 0.83 < y < 0.94 and abs(z) < 0.045:
            f = (smoothstep((ax - 0.035) / 0.02)
                 * smoothstep((0.12 - ax) / 0.02)
                 * smoothstep((y - 0.83) / 0.02)
                 * smoothstep((0.94 - y) / 0.02) * 0.4)
            if f > 0:
                target = [math.copysign(0.85, x), 0.35, 0.0]
                v = [normals[i][k] * (1 - f) + target[k] * f
                     for k in range(3)]
                length = math.sqrt(sum(t * t for t in v)) or 1.0
                normals[i] = [t / length for t in v]
                touched += 1

    write_accessor(gltf, binary, at["POSITION"], pos, "fff")
    write_accessor(gltf, binary, at["NORMAL"], normals, "fff")
    extras["shoulderArmpitSoftened"] = True
    gltf["extras"] = extras
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    out = bytearray(b"glTF" + struct.pack("<II", 2, 0)
                    + struct.pack("<I", len(js)) + b"JSON" + js)
    out += struct.pack("<I", len(binary)) + b"BIN\x00" + binary
    struct.pack_into("<I", out, 8, len(out))
    open(path, "wb").write(out)
    print(f"shell scaled y x{SCALE_Y} z x{SCALE_Z}, "
          f"fold normals blended on {touched} verts")


if __name__ == "__main__":
    main()
