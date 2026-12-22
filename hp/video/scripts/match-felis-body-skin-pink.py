#!/usr/bin/env python3
"""Match the Felis body skin tone to the transplanted face.

User request (2026-12-23): change the body colour to match
the face, with pink gloss here and there. The gloss itself
lives in the panel shader (felis3d.js uPinkGloss, skin
materials only); this script fixes the base tone.

Measured on felis-base.glb (UV-weighted vertex samples,
skin-like pixels, baseColorFactor applied):
  face (VictoriaBody x [1, 0.85, 0.82]) median RGB
    255, 194, 174 -- pink-leaning
  body (rinne-RinneSkin) median RGB
    251, 219, 199 -- cream, visibly paler/yellower
    than the face at the neck seam
So the body skin sheet gets the multiplicative gain that
lands its median on the face median, feather-masked to
skin-like pixels so painted shading ratios survive and
non-skin texels (unused atlas areas) stay put. Nails keep
their own sheet; their pink comes from the shader gloss.

Run once on felis-base.glb; extras flag guards reruns.
Usage:
  python3 match-felis-body-skin-pink.py <felis-base.glb>
"""
import io
import json
import struct
import sys

from PIL import Image

# face median / body median, per channel.
GAIN = (255 / 251, 194 / 219, 174 / 199)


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
    # Feathered skin mask (as in pink-felis-texture.py),
    # widened for the Rinne sheet's cream range.
    if r < 150 or g < 105 or b < 80 or not r >= g >= b - 4:
        return 0.0
    d = r - b
    if d < 4 or d > 85:
        return 0.0
    return (min(1.0, (r - 150) / 45)
            * min(1.0, (85 - d) / 20)
            * min(1.0, (d - 4) / 10 + 0.4))


def match_body(img):
    img = img.convert("RGB")
    px = img.load()
    w, h = img.size
    changed = 0
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            weight = skin_weight(r, g, b)
            if weight <= 0:
                continue
            changed += 1
            px[x, y] = tuple(
                max(0, min(255, round(
                    c * (1 - weight + weight * GAIN[k]))))
                for k, c in enumerate((r, g, b)))
    print(f"body skin pixels shifted: {changed}")
    return img


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("bodySkinMatchedToFace"):
        print("already matched, skipping")
        return
    replacements = {}
    for i, img in enumerate(gltf["images"]):
        if img.get("name") != "rinne-RinneSkin":
            continue
        view = gltf["bufferViews"][img["bufferView"]]
        start = view.get("byteOffset", 0)
        raw = binary[start:start + view["byteLength"]]
        out = match_body(Image.open(io.BytesIO(raw)))
        buf = io.BytesIO()
        out.save(buf, "JPEG", quality=90)
        replacements[i] = buf.getvalue()
    if not replacements:
        raise SystemExit("rinne-RinneSkin image not found")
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
    gltf.setdefault("extras", {})["bodySkinMatchedToFace"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(new_binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(new_binary), 0x004E4942))
        f.write(new_binary)
    print(f"matched {path} ({total} bytes)")


if __name__ == "__main__":
    main()
