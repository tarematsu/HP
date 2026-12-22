#!/usr/bin/env python3
"""Recolour Felis hair to gold.

2026-12-23 user request: 髪の毛の色を金色に変更. The hair
texture was a pale peachy blonde (median about
254,215,205) multiplied by a cream baseColorFactor, so
on screen it read as washed-out blonde rather than gold.

The painted shading is kept: hue is pulled to gold
(~44 degrees, a little of the original variation kept so
strands still separate), saturation is boosted, value is
trimmed slightly for richness. The baseColorFactor is
deepened a touch so the result lands on a clear gold
(median about 243,179,69) instead of pale blonde. Ears
and tail share the Hair material and follow; the white
strands have their own material and stay white, and the
gold eyelashes/brows already match.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 gold-felis-hair.py <felis-base.glb>
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

GOLD_HUE = 31.0        # PIL HSV scale: 31/255 ~ 44 degrees
FACTOR = [1.0, 0.90, 0.68, 1.0]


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


def gold_hair(img):
    """Pale peachy blonde -> gold, shading preserved."""
    hsv = np.asarray(img.convert("HSV")).astype(np.float32)
    h, s, v = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    # Pull hue to gold, keeping 15% of the original spread
    # so painted strand variation still reads.
    new_h = GOLD_HUE + ((h - 18 + 128) % 256 - 128) * 0.15
    new_s = np.clip(s * 1.9 + 55, 0, 235)
    new_v = np.clip(v * 0.96, 0, 255)
    out = np.dstack([new_h % 256, new_s, new_v]).astype(np.uint8)
    return Image.fromarray(out, "HSV").convert("RGB")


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
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("hairGold"):
        raise SystemExit("already gold (extras.hairGold)")

    mat = next(m for m in gltf["materials"]
               if m["name"] == "Hair")
    pbr = mat["pbrMetallicRoughness"]
    src = gltf["textures"][pbr["baseColorTexture"]["index"]]["source"]
    view = gltf["bufferViews"][gltf["images"][src]["bufferView"]]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    img = Image.open(io.BytesIO(raw)).convert("RGB")

    gold = gold_hair(img)
    buf = io.BytesIO()
    gold.save(buf, "JPEG", quality=90)
    binary = replace_image(gltf, binary, src,
                           buf.getvalue(), "image/jpeg")
    pbr["baseColorFactor"] = FACTOR

    px = np.asarray(gold.resize((256, 256))).reshape(-1, 3)
    median = [int(round(float(x) * f))
              for x, f in zip(np.median(px, axis=0), FACTOR)]
    extras["hairGold"] = {"factor": FACTOR, "medianRgb": median}
    total = write_glb(path, gltf, binary)
    print(f"hair gold median={median}; {path} {total} bytes")


if __name__ == "__main__":
    main()
