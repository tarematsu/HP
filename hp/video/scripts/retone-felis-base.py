#!/usr/bin/env python3
"""Retone the bundled BOOTH Felis base GLB textures.

The source textures are authored for lilToon, whose shader
supplies the shading; flattened as-is they read almost white
(skin median was RGB 253,242,224) and the panel's toon steps
turned the shadows grey-blue. This bakes the missing part
into the texture itself: warm skin with pink-leaning shadow
bands, so the figure keeps an anime skin tone under the
panel renderer. Eyes/mouth (saturated pink/red) and eye
whites (neutral) are left alone.

Usage: python3 retone-felis-base.py <felis-base.glb>
Rewrites the GLB in place. Requires Pillow.
"""
import io
import json
import struct
import sys

from PIL import Image


def skin_tone(image):
    img = image.convert("RGB")
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            # Skin and near-neutral light areas (the lilToon
            # texture leaves much of the body plain white);
            # saturated eyes/mouth stay untouched.
            if r < 150 or g < 0.55 * r or max(r, g, b) - min(r, g, b) > 75:
                continue
            luma = (r + g + b) / 3
            # Continuous ramp (banded factors made blotches
            # where the cel bands crossed a threshold): lit
            # skin warm cream, shadows lean pink, not yellow.
            t = max(0.0, min(1.0, (luma - 140) / 110))
            # Blend toward a skin ramp: lit cream-peach to
            # pink-leaning shadow, keeping the painted detail.
            target = (240 + 12 * t, 188 + 36 * t, 172 + 31 * t)
            px[x, y] = tuple(int(c * 0.45 + target[k] * 0.55)
                             for k, c in enumerate((r, g, b)))
    return img


def main():
    path = sys.argv[1]
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    binary = data[off + 8:off + 8 + bin_len]

    chunks = [None] * len(gltf["bufferViews"])
    for i, image in enumerate(gltf["images"]):
        if "body" not in (image.get("name") or "").lower():
            continue
        view = gltf["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        img = Image.open(io.BytesIO(
            binary[start:start + view["byteLength"]]))
        buf = io.BytesIO()
        skin_tone(img).save(buf, "JPEG", quality=88)
        chunks[image["bufferView"]] = buf.getvalue()
        image["mimeType"] = "image/jpeg"
    for i, view in enumerate(gltf["bufferViews"]):
        if chunks[i] is None:
            start = view.get("byteOffset", 0)
            chunks[i] = bytes(binary[start:start + view["byteLength"]])
    out = bytearray()
    for i, view in enumerate(gltf["bufferViews"]):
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
    print(f"retoned {path} ({total} bytes)")


if __name__ == "__main__":
    main()
