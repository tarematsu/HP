#!/usr/bin/env python3
"""Subdivide the deltoid shell for a smoother shoulder join.

User feedback (2026-12-22): polygon gaps around the
shoulder; add vertices and connect smoothly.  The shell
(Skin idx >= 5585, one ellipsoid per side from
rebuild-felis-shoulder.py, softened by
soften-felis-armpit.py) is a separate surface overlapping
torso and arm, so its intersection seam and faceting read
as a grey patch / gap at panel size, especially where the
arm chain weight takes over.

Fix: one midpoint subdivision level over every shell
triangle (957 -> ~3.8k shell verts, triangles x4), with
midpoint positions pushed out along the averaged normal
by a small bulge so the subdivided surface stays round
instead of faceting inward, UV/colour interpolated, and
skin weights blended across each edge (union of both
ends' joints, top four kept, renormalised) so the weight
hand-off to UpperArm/Chest is gradual across the new
vertices instead of stepping ring to ring.  Shell
vertices also move out 0.0015 along their normals so the
shell meets torso/arm with overlap rather than a slit.
Original vertex indices are untouched; new vertices are
appended to the Skin primitive.

Run once; the shoulderSubdivided extras flag guards
reruns.  Usage: python3 smooth-felis-shoulder.py <glb>
"""
import json
import math
import struct
import sys

SHELL_START = 5585
EXPAND = 0.0015
BULGE = 0.0012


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
    fmt = {5126: "f", 5123: "H", 5125: "I",
           5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def norm(v):
    length = math.sqrt(sum(c * c for c in v)) or 1.0
    return [c / length for c in v]


def blend_weights(joints, weights, a, b):
    total = {}
    for vert in (a, b):
        for joint, weight in zip(joints[vert], weights[vert]):
            total[joint] = total.get(joint, 0) + weight / 2
    top = sorted(total.items(), key=lambda kv: -kv[1])[:4]
    scale = 255 / (sum(w for _, w in top) or 1)
    out_j = [j for j, _ in top] + [0] * (4 - len(top))
    out_w = [round(w * scale) for _, w in top]
    out_w += [0] * (4 - len(out_w))
    out_w[0] += 255 - sum(out_w)
    return out_j, out_w


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("shoulderSubdivided"):
        print("shoulder already subdivided, skipping")
        return
    node = next(n for n in gltf["nodes"] if n.get("name") == "Skin")
    prim = gltf["meshes"][node["mesh"]]["primitives"][0]
    attrs = prim["attributes"]
    pos = accessor(gltf, binary, attrs["POSITION"])
    nor = accessor(gltf, binary, attrs["NORMAL"])
    uv = accessor(gltf, binary, attrs["TEXCOORD_0"])
    col = accessor(gltf, binary, attrs["COLOR_0"])
    joints = accessor(gltf, binary, attrs["JOINTS_0"])
    weights = accessor(gltf, binary, attrs["WEIGHTS_0"])
    indices = [row[0] for row in accessor(gltf, binary, prim["indices"])]
    if len(pos) <= SHELL_START:
        raise SystemExit("shell vertex range missing")
    # Expand the shell a touch so it overlaps torso/arm
    # instead of leaving a slit at the join.
    for i in range(SHELL_START, len(pos)):
        pos[i] = [pos[i][k] + nor[i][k] * EXPAND for k in range(3)]
    midpoints = {}

    def midpoint(a, b):
        key = (min(a, b), max(a, b))
        if key in midpoints:
            return midpoints[key]
        n = norm([(nor[a][k] + nor[b][k]) / 2 for k in range(3)])
        p = [(pos[a][k] + pos[b][k]) / 2 + n[k] * BULGE
             for k in range(3)]
        j, w = blend_weights(joints, weights, a, b)
        pos.append(p)
        nor.append(n)
        uv.append([(uv[a][k] + uv[b][k]) / 2 for k in range(2)])
        col.append([round((col[a][k] + col[b][k]) / 2)
                    for k in range(3)])
        joints.append(j)
        weights.append(w)
        midpoints[key] = len(pos) - 1
        return midpoints[key]

    new_indices = []
    shell_tris = 0
    for i in range(0, len(indices), 3):
        a, b, c = indices[i:i + 3]
        if a >= SHELL_START and b >= SHELL_START and c >= SHELL_START:
            shell_tris += 1
            ab, bc, ca = midpoint(a, b), midpoint(b, c), midpoint(c, a)
            new_indices += [a, ab, ca, ab, b, bc,
                            ca, bc, c, ab, bc, ca]
        else:
            new_indices += [a, b, c]
    print(f"shell tris {shell_tris} -> {shell_tris * 4}, "
          f"verts {len(pos) - len(midpoints)} -> {len(pos)}")
    if len(pos) > 65535:
        raise SystemExit("vertex count exceeds uint16 indices")

    def pack(rows, fmt):
        return b"".join(struct.pack("<" + fmt * len(row), *row)
                        for row in rows)

    replacements = {
        gltf["accessors"][attrs["POSITION"]]["bufferView"]:
            pack(pos, "f"),
        gltf["accessors"][attrs["NORMAL"]]["bufferView"]:
            pack(nor, "f"),
        gltf["accessors"][attrs["TEXCOORD_0"]]["bufferView"]:
            pack(uv, "f"),
        gltf["accessors"][attrs["COLOR_0"]]["bufferView"]:
            pack(col, "B"),
        gltf["accessors"][attrs["JOINTS_0"]]["bufferView"]:
            pack(joints, "B"),
        gltf["accessors"][attrs["WEIGHTS_0"]]["bufferView"]:
            pack(weights, "B"),
        gltf["accessors"][prim["indices"]]["bufferView"]:
            b"".join(struct.pack("<H", i) for i in new_indices),
    }
    for name in attrs.values():
        gltf["accessors"][name]["count"] = len(pos)
    pos_acc = gltf["accessors"][attrs["POSITION"]]
    pos_acc["min"] = [min(p[k] for p in pos) for k in range(3)]
    pos_acc["max"] = [max(p[k] for p in pos) for k in range(3)]
    gltf["accessors"][prim["indices"]]["count"] = len(new_indices)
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
    gltf.setdefault("extras", {})["shoulderSubdivided"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(binary), 0x004E4942))
        fh.write(binary)
    print(f"shoulder subdivided on {path} ({total} bytes)")


if __name__ == "__main__":
    main()
