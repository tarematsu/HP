#!/usr/bin/env python3
"""Add a healthy pink flush to the Felis skin textures.

User feedback (2026-12-22): add pink overall for a more
human look, especially pink cheeks. The face/body skin
match (median RGB 251,227,215) must not break apart, so
both skin sheets get the same gentle shift and only
skin-like pixels move (feathered mask as in
retone-felis-face.py): green/blue ease down a touch so
the tone reads blood-flushed instead of cream-grey.
Cheeks get a soft blush painted on the face island,
masked to skin pixels so eyes/lips/hair are untouched
and it stays a blush, not a full flush.

Run once on felis-base.glb; extras flag guards reruns.
Usage:
  python3 pink-felis-texture.py <felis-base.glb>
"""
import io
import json
import math
import struct
import sys

from PIL import Image, ImageFilter

# Skin shift: multipliers on (r, g, b) at full weight.
GAIN = (1.0, 0.965, 0.935)
# Cheek blush centres on the 1536 face sheet (measured
# from the face island; scaled to the actual size).
CHEEKS = ((620, 520), (915, 520))
CHEEK_RX, CHEEK_RY = 105, 62
BLUSH = (248, 150, 160)
BLUSH_ALPHA = 0.45


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, data[off + 8:off + 8 + bin_len]


def skin_weight(r, g, b):
    if r < 170 or g < 120 or b < 90 or not r >= g >= b:
        return 0.0
    d = r - b
    if d < 2 or d > 62:
        return 0.0
    return (min(1.0, (r - 170) / 40)
            * min(1.0, (62 - d) / 18)
            * min(1.0, (d - 2) / 8 + 0.35))


def pink_skin(img, cheeks=False):
    img = img.convert("RGB")
    w, h = img.size
    px = img.load()
    cheek_pts = [(cx * w / 1536, cy * h / 1536)
                 for cx, cy in CHEEKS] if cheeks else []
    rx, ry = CHEEK_RX * w / 1536, CHEEK_RY * h / 1536
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            weight = skin_weight(r, g, b)
            if weight <= 0:
                continue
            r, g, b = (max(0, min(255, round(
                c * (1 - weight + weight * GAIN[k]))))
                for k, c in enumerate((r, g, b)))
            for cx, cy in cheek_pts:
                d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
                if d < 1:
                    a = BLUSH_ALPHA * weight \
                        * (math.cos(math.sqrt(d) * math.pi)
                           * 0.5 + 0.5)
                    r = round(r + (BLUSH[0] - r) * a)
                    g = round(g + (BLUSH[1] - g) * a)
                    b = round(b + (BLUSH[2] - b) * a)
            px[x, y] = (r, g, b)
    return img


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("texturePink"):
        print("already pink, skipping")
        return
    replacements = {}
    for i, img in enumerate(gltf["images"]):
        name = img.get("name", "")
        if name not in ("Body_Base", "rinne-RinneSkin"):
            continue
        view = gltf["bufferViews"][img["bufferView"]]
        start = view.get("byteOffset", 0)
        raw = binary[start:start + view["byteLength"]]
        out = pink_skin(Image.open(io.BytesIO(raw)),
                        cheeks=(name == "Body_Base"))
        buf = io.BytesIO()
        out.save(buf, "JPEG", quality=88)
        replacements[i] = buf.getvalue()
    chunks = []
    offset = 0
    image_view = {gltf["images"][i]["bufferView"]: data
                  for i, data in replacements.items()}
    for vi, view in enumerate(gltf["bufferViews"]):
        if vi in image_view:
            data = image_view[vi]
        else:
            start = view.get("byteOffset", 0)
            data = binary[start:start + view["byteLength"]]
        pad = (-offset) % 4
        if pad:
            chunks.append(b"\x00" * pad)
            offset += pad
        view["byteOffset"] = offset
        view["byteLength"] = len(data)
        chunks.append(data)
        offset += len(data)
    new_binary = b"".join(chunks)
    new_binary += b"\x00" * (-len(new_binary) % 4)
    gltf["buffers"][0]["byteLength"] = len(new_binary)
    gltf.setdefault("extras", {})["texturePink"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(new_binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(new_binary), 0x004E4942))
        f.write(new_binary)
    print(f"pink {path} ({total} bytes)")


if __name__ == "__main__":
    main()
