#!/usr/bin/env python3
"""Fix Felis eyes/brows readability.

2026-12-23 user report: 目も眉毛もおかしくなってる. The
black rectangles over the eyes and brows were the
inverted-hull outline being applied to the face decal
layers; that is fixed in felis3d.js (isFaceDecalMaterial
exclusion). This script covers the model side: the brow
texture is near-white grey (mean about 218) multiplied by
a pale cream factor, landing at about 194,178,126 on
255,194,174 skin -- too faint to read as brows under the
gold fringe. Deepen the factor to a warm gold-brown
(about 170,126,65) so the brows read while staying in
the gold hair family. Geometry, UVs and alpha untouched.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 fix-felis-eyes-brows.py <felis-base.glb>
"""
import json
import struct
import sys

BROW_FACTOR = [0.78, 0.58, 0.30, 1.0]


def read_glb(path):
    data = open(path, "rb").read()
    jl = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bl])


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


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("eyesBrowsFixed"):
        raise SystemExit("already fixed (extras.eyesBrowsFixed)")
    brow = next(m for m in gltf["materials"]
                if m.get("name") == "Brow")
    old = brow["pbrMetallicRoughness"].get("baseColorFactor")
    brow["pbrMetallicRoughness"]["baseColorFactor"] = BROW_FACTOR
    extras["eyesBrowsFixed"] = {
        "browFactorFrom": old, "browFactor": BROW_FACTOR}
    total = write_glb(path, gltf, binary)
    print(f"brow factor {old} -> {BROW_FACTOR}, glb {total} bytes")


if __name__ == "__main__":
    main()
