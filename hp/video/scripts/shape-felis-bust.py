#!/usr/bin/env python3
"""Shape the bundled BOOTH Felis base bust and bake soft AO.

The enlarged bust read as one smooth slab -- front depth was
nearly flat across the chest (centre only ~4mm behind the
apex), so under the Evies bra it looked like cloth stretched
over a board rather than two breasts. This pass, in script
coords (x right, y height, z front; bind space mirrors x/z):

- pushes two lobes out around each apex,
- carves a centre cleavage valley and an underbust crease,
- rounds the outer bust in toward the torso,
- recomputes smooth normals (weld-averaged at UV seams),
- bakes a COLOR_0 ambient-occlusion tint (valley, underbust
  and armpit shadow; apex stays lit) that the panel
  renderer multiplies in -- the lilToon-authored texture
  carries none of this shading.

Run once on a fresh felis-base.glb (after split/retone);
the extras flag makes reruns a no-op so the displacement
cannot accumulate. Usage:
  python3 shape-felis-bust.py <felis-base.glb>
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
    fmt = {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def gauss(v):
    return math.exp(-v * v)


def shape(x, y, z):
    """Displaced position + AO factor for one skin vertex."""
    ao = 1.0
    if z > 0.02 and abs(x) < 0.14 and 0.62 < y < 0.98:
        ax = abs(x)
        lobe = gauss((ax - 0.043) / 0.032) * gauss((y - 0.795) / 0.058)
        valley = gauss(x / 0.017) * gauss((y - 0.80) / 0.085)
        crease_y = 0.722 + 0.9 * (ax - 0.043) ** 2 \
            + 0.10 * max(0.0, ax - 0.043)
        crease = gauss((y - crease_y) / 0.020) \
            * gauss((ax - 0.043) / 0.055)
        outer = gauss((ax - 0.098) / 0.030) * gauss((y - 0.79) / 0.07)
        upper = gauss(x / 0.05) * gauss((y - 0.90) / 0.05)
        front = min(1.0, max(0.0, (z - 0.02) / 0.06))
        z += front * (0.011 * lobe - 0.015 * valley
                      - 0.009 * crease - 0.006 * outer
                      - 0.004 * upper)
        x -= math.copysign(0.004 * outer * front, x) if x else 0.0
        ao = 1.0 - front * (0.20 * valley + 0.16 * crease
                            + 0.10 * outer)
    # Armpit / inner-arm shadow and a soft underbust band on
    # the torso sides too, so the AO wraps instead of ending
    # at the front silhouette.
    if 0.66 < y < 0.92 and abs(x) > 0.07:
        ao -= 0.10 * gauss((abs(x) - 0.10) / 0.035) \
            * gauss((y - 0.84) / 0.07)
    return x, y, z, max(0.62, min(1.0, ao))


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("bustShaped"):
        print("already shaped, skipping")
        return
    chunks = [None] * len(gltf["bufferViews"])

    def add_chunk(raw):
        chunks.append(raw)
        gltf["bufferViews"].append(
            {"buffer": 0, "byteOffset": 0, "byteLength": len(raw)})
        return len(gltf["bufferViews"]) - 1

    def add_accessor(rows, comp, kind, normalized=False):
        fmt = "<" + comp * len(rows[0])
        raw = b"".join(struct.pack(fmt, *row) for row in rows)
        acc = {"bufferView": add_chunk(raw),
               "componentType": {"f": 5126, "B": 5121}[comp],
               "count": len(rows), "type": kind}
        if kind == "VEC3" and comp == "f":
            acc["min"] = [min(r[k] for r in rows) for k in range(3)]
            acc["max"] = [max(r[k] for r in rows) for k in range(3)]
        if normalized:
            acc["normalized"] = True
        gltf["accessors"].append(acc)
        return len(gltf["accessors"]) - 1

    for node in gltf["nodes"]:
        if node.get("name") != "Skin" or "mesh" not in node:
            continue
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            at = prim["attributes"]
            pos = [(-x, y, -z) for x, y, z
                   in accessor(gltf, binary, at["POSITION"])]
            shaped, colors = [], []
            for x, y, z in pos:
                nx, ny, nz, ao = shape(x, y, z)
                shaped.append((nx, ny, nz))
                # Warm pink-leaning shadow, not grey.
                colors.append((round(255 * ao),
                               round(255 * (0.94 + 0.06 * ao) * ao),
                               round(255 * (0.96 + 0.04 * ao) * ao)))
            indices = [i[0] for i in accessor(gltf, binary,
                                              prim["indices"])]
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
                    ("POSITION", [(-x, y, -z) for x, y, z in shaped]),
                    ("NORMAL", [(-x, y, -z) for x, y, z in normals])):
                acc = gltf["accessors"][at[attr]]
                view = gltf["bufferViews"][acc["bufferView"]]
                start = view.get("byteOffset", 0) \
                    + acc.get("byteOffset", 0)
                raw = b"".join(struct.pack("<fff", *row) for row in rows)
                binary[start:start + len(raw)] = raw
                acc["min"] = [min(r[k] for r in rows) for k in range(3)]
                acc["max"] = [max(r[k] for r in rows) for k in range(3)]
            at["COLOR_0"] = add_accessor(colors, "B", "VEC3",
                                         normalized=True)
    gltf.setdefault("extras", {})["bustShaped"] = True
    out = bytearray()
    for i, view in enumerate(gltf["bufferViews"]):
        if i < len(chunks) and chunks[i] is None:
            start = view.get("byteOffset", 0)
            chunks[i] = bytes(binary[start:start + view["byteLength"]])
        while len(out) % 4:
            out.append(0)
        view["byteOffset"] = len(out)
        view["byteLength"] = len(chunks[i])
        out += chunks[i]
    gltf["buffers"][0]["byteLength"] = len(out)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    out += b"\x00" * (-len(out) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(out)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(out), 0x004E4942))
        f.write(out)
    print(f"shaped {path} ({total} bytes)")


if __name__ == "__main__":
    main()
