#!/usr/bin/env python3
"""Add a 'bustOriginal' morph to felis-base.glb.

The base bust was enlarged after the outfits were fitted,
so outfit layers no longer match her chest. The panel
applies this morph (weight 1) only while an outfit is
worn, pulling the bust front back toward the original
RINNE size; the base body keeps the enlarged shape.
Idempotent via extras flag. Usage:
  python3 add-bust-original-morph.py <felis-base.glb>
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


def delta(x, y, z):
    """Morph delta: pull the enlarged bust back to original."""
    if z <= 0.005 or abs(x) > 0.14 or not (0.64 < y < 0.98):
        return (0.0, 0.0, 0.0)
    ax = abs(x)
    lobe = gauss((ax - 0.045) / 0.045) * gauss((y - 0.81) / 0.075)
    front = min(1.0, max(0.0, (z - 0.005) / 0.05))
    k = lobe * front
    return (-math.copysign(0.007 * k, x) if x else 0.0,
            0.004 * k, -0.030 * k)


def main(path):
    gltf, binary = read_glb(path)
    if gltf.get("extras", {}).get("bustOriginalMorph"):
        print("already applied")
        return
    for mesh in gltf["meshes"]:
        if mesh.get("name") != "Skin":
            continue
        names = mesh.setdefault("extras", {}).setdefault(
            "targetNames", [])
        if "bustOriginal" in names:
            continue
        for prim in mesh["primitives"]:
            pos = accessor(gltf, binary,
                           prim["attributes"]["POSITION"])
            deltas = [delta(*p) for p in pos]
            # Sparse accessor: only moved verts are stored,
            # keeping the base GLB inside its size budget.
            moved_idx = [i for i, d in enumerate(deltas)
                         if abs(d[2]) > 0.0005]
            raw = b"".join(struct.pack("<I", i)
                           for i in moved_idx)
            raw += b"\0" * (-len(raw) % 4)
            values_off = len(raw)
            raw += b"".join(struct.pack("<3f", *deltas[i])
                            for i in moved_idx)
            while len(binary) % 4:
                binary.append(0)
            view = len(gltf["bufferViews"])
            gltf["bufferViews"].append({
                "buffer": 0, "byteOffset": len(binary),
                "byteLength": values_off})
            gltf["bufferViews"].append({
                "buffer": 0,
                "byteOffset": len(binary) + values_off,
                "byteLength": len(raw) - values_off})
            binary.extend(raw)
            acc = len(gltf["accessors"])
            gltf["accessors"].append({
                "componentType": 5126,
                "count": len(deltas), "type": "VEC3",
                "sparse": {
                    "count": len(moved_idx),
                    "indices": {"bufferView": view,
                                "componentType": 5125},
                    "values": {"bufferView": view + 1}},
                "min": [min(d[i] for d in deltas) for i in range(3)],
                "max": [max(d[i] for d in deltas) for i in range(3)]})
            prim.setdefault("targets", []).append(
                {"POSITION": acc})
            moved = sum(1 for d in deltas if d[2] < -0.005)
            print(f"Skin morph: {moved} verts pulled back, "
                  f"max {min(d[2] for d in deltas):.3f}")
        names.append("bustOriginal")
    gltf.setdefault("extras", {})["bustOriginalMorph"] = True
    gltf["buffers"][0]["byteLength"] = len(binary)
    js = json.dumps(gltf, separators=(",", ":")).encode()
    while len(js) % 4:
        js += b" "
    while len(binary) % 4:
        binary.append(0)
    out = struct.pack("<3I", 0x46546C67, 2,
                      12 + 8 + len(js) + 8 + len(binary))
    out += struct.pack("<2I", len(js), 0x4E4F534A) + js
    out += struct.pack("<2I", len(binary), 0x004E4942) + binary
    open(path, "wb").write(out)
    print("wrote", path, len(out))


if __name__ == "__main__":
    main(sys.argv[1])
