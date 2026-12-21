#!/usr/bin/env python3
"""Match the Felis face skin tone to the RINNE body skin.

The head (BOOTH Felis) and the body below the neck (RINNE
Sotai S) come from different packs, so their lilToon skin
textures sit at different tones: the face read pale/grey
against the warmer body. This measures the skin-like median
of both textures in felis-base.glb and gains the face
texture's skin pixels (feathered, so eyes / blush / lips are
untouched) onto the body median.

Usage:
  python3 retone-felis-face.py [felis-base.glb]
Idempotent: a second run finds the medians already equal.
"""
import io
import json
import statistics
import struct
import sys

from PIL import Image

FACE_IMAGE = "Body_Base"
BODY_IMAGE = "rinne-RinneSkin"


def skin_median(img):
    px = [c for c in img.convert("RGB").resize((256, 256)).getdata()
          if c[0] > 170 and c[0] >= c[1] >= c[2]
          and c[0] - c[2] < 70]
    return tuple(statistics.median(c[k] for c in px)
                 for k in range(3))


def skin_weight(r, g, b):
    if r < 170 or g < 120 or b < 90 or not r >= g >= b:
        return 0.0
    d = r - b
    if d < 2 or d > 62:
        return 0.0
    return (min(1.0, (r - 170) / 40)
            * min(1.0, (62 - d) / 18)
            * min(1.0, (d - 2) / 8 + 0.35))


def retone(face, body):
    gain = tuple(body[k] / face[k] for k in range(3))
    return gain


def apply_gain(img, gain):
    img = img.convert("RGB")
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            weight = skin_weight(r, g, b)
            if weight <= 0:
                continue
            px[x, y] = tuple(
                max(0, min(255, round(
                    c * (1 - weight + weight * gain[k]))))
                for k, c in enumerate((r, g, b)))
    return img


def read_glb(path):
    data = open(path, "rb").read()
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, data[off + 8:off + 8 + bin_len]


def image_bytes(gltf, binary, name):
    for image in gltf["images"]:
        if image.get("name") == name:
            view = gltf["bufferViews"][image["bufferView"]]
            start = view.get("byteOffset", 0)
            return image, binary[start:start + view["byteLength"]]
    raise SystemExit(f"image {name} not found")


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else \
        "hp/video/public/felis/felis-base.glb"
    gltf, binary = read_glb(path)
    face_image, face_raw = image_bytes(gltf, binary, FACE_IMAGE)
    _, body_raw = image_bytes(gltf, binary, BODY_IMAGE)
    face = Image.open(io.BytesIO(face_raw))
    body = Image.open(io.BytesIO(body_raw))
    face_median = skin_median(face)
    body_median = skin_median(body)
    gain = retone(face_median, body_median)
    print(f"face skin median {face_median} -> body {body_median} "
          f"(gain {tuple(round(g, 3) for g in gain)})")
    out_img = apply_gain(face, gain)
    print(f"retuned face skin median {skin_median(out_img)}")
    buf = io.BytesIO()
    out_img.save(buf, "JPEG", quality=88)
    new_raw = buf.getvalue()
    face_image["mimeType"] = "image/jpeg"

    # Rebuild the binary chunk with the face image replaced,
    # keeping every bufferView index (accessors, sparse data
    # and images all reference views by index).
    views = []
    out = bytearray()
    for view in gltf["bufferViews"]:
        start = view.get("byteOffset", 0)
        raw = binary[start:start + view["byteLength"]]
        if view is gltf["bufferViews"][face_image["bufferView"]]:
            raw = new_raw
        while len(out) % 4:
            out.append(0)
        views.append({**view, "buffer": 0,
                      "byteOffset": len(out),
                      "byteLength": len(raw)})
        out.extend(raw)
    gltf["bufferViews"] = views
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
    print(f"wrote {path} ({total} bytes)")


if __name__ == "__main__":
    main()
