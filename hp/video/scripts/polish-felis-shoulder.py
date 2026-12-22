#!/usr/bin/env python3
"""Polish the rebuilt shoulder past its remaining seams.

Diagnosis (2026-12-22, gaming-PC Blender close-ups of
21 variants): the pink petal on the shoulder front was
not geometry but the deltoid shell's UVs.  The shell
took UVs from the nearest skin vertex, scattering them
across the whole skin sheet (u 0.315..0.685, v
0.005..0.649), so parts of the shell sampled blush /
shadow texels and read as a pink-grey flap in every
pose.  The intersection line itself was the shell
bulging proud of the chest front and armpit bottom.

Fixes, in order:
  * staged Taubin (volume-preserving) smoothing of
    the original shoulder region (front 301 verts x40,
    wider 355 x40, full 470 x25 passes):
    plain Laplacian shrank the arm root and exposed
    the shell as a ball; Taubin keeps volume while
    fairing the flap triangles.  Raising UpperArm
    weights instead made the flap pointed, and an
    armpit plug ellipsoid made every pose worse, so
    weights and topology are untouched.
  * shell UVs remapped to a plain-skin patch of the
    sheet (u ~0.508, v ~0.20, slight positional
    variation), so the shell shades as skin.
  * shell front/bottom flattened (front z x0.85,
    bottom y x0.88 about the shell centre) so it
    meets chest and armpit tangentially instead of
    crossing them proud.
  * area-weighted normals recomputed over the region.

Run once after rebuild-felis-shoulder.py (and after
add-felis-smile.py, which does not touch Skin); the
shoulderPolished extras flag guards reruns.  Usage:
  python3 polish-felis-shoulder.py <felis-base.glb>
"""
import collections
import json
import struct
import sys

KEEP = 5585          # original skin vertex count
SHELL_CENTRE_Y = 0.907
SHELL_CENTRE_Z = -0.003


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


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.get("extras") or {}
    if extras.get("shoulderPolished"):
        print("already polished, skipping")
        return
    if not extras.get("shoulderRebuilt"):
        raise SystemExit("run rebuild-felis-shoulder.py first")
    node = next(n for n in gltf["nodes"]
                if n.get("name") == "Skin" and "mesh" in n)
    prim = gltf["meshes"][node["mesh"]]["primitives"][0]
    at = prim["attributes"]
    pos = accessor(gltf, binary, at["POSITION"])
    normals = accessor(gltf, binary, at["NORMAL"])
    uvs = accessor(gltf, binary, at["TEXCOORD_0"])
    indices = [r[0] for r in accessor(gltf, binary, prim["indices"])]
    tris = [indices[i:i + 3] for i in range(0, len(indices), 3)]

    # Taubin smoothing of the original shoulder region.
    adjacency = collections.defaultdict(set)
    for tri in tris:
        if any(v >= KEEP for v in tri):
            continue
        for a in tri:
            for b in tri:
                if a != b:
                    adjacency[a].add(b)
    stages = [
        (lambda p: 0.045 < abs(p[0]) < 0.125
         and 0.845 < p[1] < 0.945 and p[2] > -0.005, 40),
        (lambda p: 0.045 < abs(p[0]) < 0.125
         and 0.845 < p[1] < 0.955 and p[2] > -0.02, 40),
        (lambda p: 0.045 < abs(p[0]) < 0.14
         and 0.84 < p[1] < 0.955, 25),
    ]
    for region_fn, passes in stages:
        region = [i for i in range(KEEP) if region_fn(pos[i])]
        region_set = set(region)
        for step in range(passes):
            mu = -0.42 if step % 2 else 0.4
            moved = {}
            for i in region:
                neighbours = [j for j in adjacency[i]
                              if j in region_set]
                if not neighbours:
                    continue
                moved[i] = [
                    pos[i][k] + mu * 0.7 * (
                        sum(pos[j][k] for j in neighbours)
                        / len(neighbours) - pos[i][k])
                    for k in range(3)]
            for i, p in moved.items():
                pos[i] = p
        print(f"Taubin stage: {len(region)} verts x{passes}")

    # Shell: plain-skin UVs + front/bottom flattening.
    for i in range(KEEP, len(pos)):
        p = pos[i]
        uvs[i] = [0.508 + (p[1] - SHELL_CENTRE_Y) * 0.15,
                  0.20 + p[2] * 0.15]
        if p[1] <= SHELL_CENTRE_Y:
            p[1] = SHELL_CENTRE_Y + (p[1] - SHELL_CENTRE_Y) * 0.88
        if p[2] > SHELL_CENTRE_Z:
            p[2] = SHELL_CENTRE_Z + (p[2] - SHELL_CENTRE_Z) * 0.85
    print(f"shell verts re-UVed/flattened: {len(pos) - KEEP}")

    # Area-weighted normals over the touched region.
    touched = {i for i, p in enumerate(pos)
               if 0.04 < abs(p[0]) < 0.16 and 0.82 < p[1] < 0.97}
    acc = {i: [0.0, 0.0, 0.0] for i in touched}
    for tri in tris:
        if not any(v in acc for v in tri):
            continue
        a, b, c = (pos[tri[0]], pos[tri[1]], pos[tri[2]])
        u = [b[k] - a[k] for k in range(3)]
        v = [c[k] - a[k] for k in range(3)]
        n = [u[1] * v[2] - u[2] * v[1],
             u[2] * v[0] - u[0] * v[2],
             u[0] * v[1] - u[1] * v[0]]
        for vert in tri:
            if vert in acc:
                for k in range(3):
                    acc[vert][k] += n[k]
    for i, n in acc.items():
        length = sum(x * x for x in n) ** 0.5
        if length > 0:
            normals[i] = [x / length for x in n]
    print(f"normals recomputed: {len(touched)}")

    write_accessor(gltf, binary, at["POSITION"], pos, "fff")
    write_accessor(gltf, binary, at["NORMAL"], normals, "fff")
    write_accessor(gltf, binary, at["TEXCOORD_0"], uvs, "ff")
    pos_acc = gltf["accessors"][at["POSITION"]]
    pos_acc["min"] = [min(p[k] for p in pos) for k in range(3)]
    pos_acc["max"] = [max(p[k] for p in pos) for k in range(3)]
    gltf.setdefault("extras", {})["shoulderPolished"] = True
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
    print(f"polished {path} ({total} bytes)")


if __name__ == "__main__":
    main()
