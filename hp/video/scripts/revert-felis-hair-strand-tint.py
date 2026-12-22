#!/usr/bin/env python3
"""Restore Felis hair colour; tint only the white strands.

2026-12-23 user correction: the gold-hair change
(scripts/gold-felis-hair.py) was a mistaken instruction.
Hair goes back to the original pale peachy blonde, and
only the single white strands change colour, to the
midpoint between white and the hair colour.

The original hair texture bytes and baseColorFactor are
copied from a pre-gold reference GLB (extracted from git
history, e.g. `git show c806450a7:.../felis-base.glb`),
so the restore is exact rather than an inverse transform
of the gold recolour. The strand colour is the midpoint
between white (255,255,255) and the restored hair's
effective median (texture median x factor, about
254,189,127), landing near 255,222,191.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 revert-felis-hair-strand-tint.py \
    <felis-base.glb> <pre-gold-reference.glb>
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image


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


def hair_image(gltf, binary):
    """(image index, raw bytes, mime, factor) for Hair."""
    mat = next(m for m in gltf["materials"]
               if m["name"] == "Hair")
    pbr = mat["pbrMetallicRoughness"]
    src = gltf["textures"][pbr["baseColorTexture"]["index"]]["source"]
    view = gltf["bufferViews"][gltf["images"][src]["bufferView"]]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    return src, raw, gltf["images"][src].get("mimeType"), pbr


def replace_image(gltf, binary, img_index, data, mime):
    """Rebuild the binary chunk with one image replaced."""
    target = gltf["images"][img_index]["bufferView"]
    gltf["images"][img_index]["mimeType"] = mime
    out = bytearray()
    for i, view in enumerate(gltf["bufferViews"]):
        start = view.get("byteOffset", 0)
        chunk = data if i == target else bytes(
            binary[start:start + view["byteLength"]])
        out += b"\x00" * ((4 - len(out) % 4) % 4)
        view["byteOffset"] = len(out)
        view["byteLength"] = len(chunk)
        out += chunk
    gltf["buffers"][0]["byteLength"] = len(out)
    return out


def main():
    path, ref_path = sys.argv[1], sys.argv[2]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("hairColourRestored"):
        raise SystemExit("already restored "
                         "(extras.hairColourRestored)")
    if not extras.get("hairGold"):
        raise SystemExit("hairGold flag missing; nothing "
                         "to revert")

    ref_gltf, ref_binary = read_glb(ref_path)
    if ref_gltf.get("extras", {}).get("hairGold"):
        raise SystemExit("reference is already gold")
    _, ref_raw, ref_mime, ref_pbr = hair_image(
        ref_gltf, ref_binary)
    ref_factor = ref_pbr.get("baseColorFactor",
                             [1, 1, 1, 1])

    src, _, _, pbr = hair_image(gltf, binary)
    binary = replace_image(gltf, binary, src,
                           ref_raw, ref_mime)
    pbr["baseColorFactor"] = list(ref_factor)

    # Effective hair colour: texture median x factor.
    img = Image.open(io.BytesIO(ref_raw)).convert("RGB")
    px = np.asarray(img.resize((256, 256))).reshape(-1, 3)
    median = np.median(px, axis=0) * np.array(ref_factor[:3])
    hair_rgb = [int(round(x)) for x in median]
    # Strand colour: midpoint between white and hair.
    strand_rgb = [int(round((255 + x) / 2)) for x in median]
    strand_factor = [round(x / 255, 4) for x in strand_rgb] + [1]

    strand = next(m for m in gltf["materials"]
                  if m["name"] == "WhiteStrand")
    strand["pbrMetallicRoughness"]["baseColorFactor"] = \
        strand_factor

    del extras["hairGold"]
    if isinstance(extras.get("whiteStrands"), dict):
        extras["whiteStrands"]["colour"] = "midpoint"
    extras["hairColourRestored"] = {
        "hairMedianRgb": hair_rgb,
        "hairFactor": list(ref_factor),
        "strandRgb": strand_rgb,
        "strandFactor": strand_factor,
    }
    total = write_glb(path, gltf, binary)
    print(f"hair restored median={hair_rgb} "
          f"strand={strand_rgb}; {path} {total} bytes")


if __name__ == "__main__":
    main()
