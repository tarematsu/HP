#!/usr/bin/env python3
"""Enlarge the RINNE body's bust on the bundled felis-base.glb.

The transplanted RINNE Sotai S bust is modest and slab-like
(measured in bind coords, where front is +z -- the tail
extends to -z and the hairpin sits at +z: apex y~0.85,
front z~0.075, centre nearly as far forward as the lobes,
belly z~0.086 at y0.72), so she reads flat from the front
and side. An earlier version of this pass mirrored x/z
before shaping and enlarged her back instead; the shape
below runs in bind coords as-is:

- pushes two lobes out around each apex and adds lower-bust
  fullness with a slight downward weight,
- carves a centre cleavage valley and an underbust crease,
- widens the bust a touch and rounds the outer side in,
- recomputes smooth normals (weld-averaged at UV seams),
- deepens the baked COLOR_0 AO in the valley / crease /
  outer shadow so the new volume models under the toon
  steps (the lilToon-authored texture carries none of it).

Run once on a fresh felis-base.glb (after
build-felis-rinne.py + retone-felis-face.py); the extras
flag makes reruns a no-op so displacement cannot
accumulate. Usage:
  python3 enlarge-felis-bust.py <felis-base.glb>
"""
import json
import math
import struct
import sys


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
    fmt = {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[
        acc["componentType"]]
    size = struct.calcsize(fmt)
    rows = [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]
    if acc.get("normalized"):
        scale = 255 if fmt == "B" else 65535
        rows = [[v / scale for v in row] for row in rows]
    return rows


def gauss(v):
    return math.exp(-v * v)


def shape(x, y, z):
    """Displaced position + AO multiplier for one skin vertex."""
    ao = 1.0
    if z > 0.02 and abs(x) < 0.115 and 0.74 < y < 0.95:
        ax = abs(x)
        lobe = gauss((ax - 0.036) / 0.031) * gauss((y - 0.855) / 0.047)
        lower = gauss((ax - 0.038) / 0.034) \
            * gauss((y - 0.818) / 0.034)
        valley = gauss(x / 0.0135) * gauss((y - 0.855) / 0.062)
        crease_y = 0.792 + 1.1 * (ax - 0.036) ** 2 \
            + 0.12 * max(0.0, ax - 0.036)
        crease = gauss((y - crease_y) / 0.016) \
            * gauss((ax - 0.036) / 0.048)
        outer = gauss((ax - 0.082) / 0.026) \
            * gauss((y - 0.848) / 0.055)
        upper = gauss(x / 0.045) * gauss((y - 0.905) / 0.028)
        front = min(1.0, max(0.0, z / 0.06))
        z += front * (0.027 * lobe + 0.014 * lower
                      - 0.009 * valley - 0.007 * crease
                      - 0.004 * outer - 0.003 * upper)
        if x:
            x += math.copysign(
                front * (0.006 * lobe + 0.003 * lower), x)
        y -= front * 0.0035 * lower
        ao = 1.0 - front * (0.24 * valley + 0.22 * crease
                            + 0.09 * outer
                            + 0.06 * lower * (1 - lobe))
    return x, y, z, max(0.55, min(1.0, ao))


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("bustEnlarged"):
        print("already enlarged, skipping")
        return
    for node in gltf["nodes"]:
        if node.get("name") != "Skin" or "mesh" not in node:
            continue
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            at = prim["attributes"]
            pos = [tuple(row) for row in
                   accessor(gltf, binary, at["POSITION"])]
            shaped, ao_mult = [], []
            for x, y, z in pos:
                nx, ny, nz, ao = shape(x, y, z)
                shaped.append((nx, ny, nz))
                ao_mult.append(ao)
            indices = [i[0] for i in accessor(
                gltf, binary, prim["indices"])]
            normals = [[0.0, 0.0, 0.0] for _ in shaped]
            for i in range(0, len(indices) - 2, 3):
                a, b, c = (shaped[indices[i]], shaped[indices[i + 1]],
                           shaped[indices[i + 2]])
                u = [b[k] - a[k] for k in range(3)]
                v = [c[k] - a[k] for k in range(3)]
                n = (u[1] * v[2] - u[2] * v[1],
                     u[2] * v[0] - u[0] * v[2],
                     u[0] * v[1] - u[1] * v[0])
                for idx in indices[i:i + 3]:
                    for k in range(3):
                        normals[idx][k] += n[k]
            # Weld-average normals across UV seams (same place,
            # split vertex) so no shading crack opens.
            by_place = {}
            for i, p in enumerate(shaped):
                key = tuple(round(c, 4) for c in p)
                by_place.setdefault(key, []).append(i)
            for group in by_place.values():
                if len(group) > 1:
                    avg = [sum(normals[i][k] for i in group)
                           for k in range(3)]
                    for i in group:
                        normals[i] = list(avg)
            normals = [tuple(v / (math.sqrt(sum(t * t for t in n))
                                  or 1) for v in n) for n in normals]
            # Same count/format: overwrite in place so the old
            # chunks do not bloat the bundled GLB.
            for attr, rows in (
                    ("POSITION", shaped),
                    ("NORMAL", normals)):
                acc = gltf["accessors"][at[attr]]
                view = gltf["bufferViews"][acc["bufferView"]]
                start = view.get("byteOffset", 0) \
                    + acc.get("byteOffset", 0)
                raw = b"".join(struct.pack("<fff", *row) for row in rows)
                binary[start:start + len(raw)] = raw
                acc["min"] = [min(r[k] for r in rows) for k in range(3)]
                acc["max"] = [max(r[k] for r in rows) for k in range(3)]
            if "COLOR_0" in at:
                colors = accessor(gltf, binary, at["COLOR_0"])
                acc = gltf["accessors"][at["COLOR_0"]]
                view = gltf["bufferViews"][acc["bufferView"]]
                start = view.get("byteOffset", 0) \
                    + acc.get("byteOffset", 0)
                raw = bytearray()
                ncomp = {"VEC3": 3, "VEC4": 4}[acc["type"]]
                for row, ao in zip(colors, ao_mult):
                    # Warm pink-leaning shadow, not grey.
                    tint = (ao, (0.94 + 0.06 * ao) * ao,
                            (0.96 + 0.04 * ao) * ao)
                    raw += bytes(
                        max(0, min(255, round(row[k] * tint[k] * 255)))
                        for k in range(3))
                    if ncomp == 4:
                        raw.append(max(0, min(255, round(row[3] * 255))))
                binary[start:start + len(raw)] = raw
    gltf.setdefault("extras", {})["bustEnlarged"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    binary += b"\x00" * (-len(binary) % 4)
    gltf["buffers"][0]["byteLength"] = len(binary)
    # Re-serialise the JSON after the length fix above.
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    print(f"enlarged {path} ({total} bytes)")


if __name__ == "__main__":
    main()
