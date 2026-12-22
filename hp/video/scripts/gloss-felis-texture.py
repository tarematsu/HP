#!/usr/bin/env python3
"""Bake gloss into the Felis textures (2026-12-22).

Renderer-side specular alone left the eyes flat (the iris
texture had no catchlight at all) and the hair washed out
(the lilToon hair sheet is near-white pink, so the gold
tint multiplied to a flat cream with no strand contrast).

- Body_Base: paint a soft white catchlight into each iris
  (upper-left main highlight + small lower sparkle), the
  anime eye shine. Face skin pixels are untouched, so the
  face/body colour match (median RGB 251,227,215) holds.
- Hair_Base: gentle S-curve + saturation lift so strand
  shading survives the gold tint and the renderer's
  angel-ring band has something to sit on. Hue is kept;
  the pink inner-ear areas stay pink, just clearer.

Run once on felis-base.glb; the extras flag makes reruns
a no-op. Usage:
  python3 gloss-felis-texture.py <felis-base.glb>
"""
import io
import json
import struct
import sys

from PIL import Image, ImageDraw, ImageFilter


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, data[off + 8:off + 8 + bin_len]


def image_bytes(gltf, binary, index):
    view = gltf["bufferViews"][gltf["images"][index]["bufferView"]]
    start = view.get("byteOffset", 0)
    return binary[start:start + view["byteLength"]]


def gloss_body(raw):
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    w, h = img.size
    # Iris centres measured on the 1536 sheet; scale to size.
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    for cx, cy in ((175, 545), (1360, 545)):
        cx, cy = cx * w / 1536, cy * h / 1536
        r = 34 * w / 1536
        # Main catchlight, upper-left of the pupil.
        draw.ellipse([cx - r * 1.15, cy - r * 1.5,
                      cx - r * 0.05, cy - r * 0.25],
                     fill=(255, 255, 255, 235))
        # Small lower sparkle.
        draw.ellipse([cx + r * 0.25, cy + r * 0.55,
                      cx + r * 0.85, cy + r * 1.1],
                     fill=(255, 244, 250, 200))
    overlay = overlay.filter(ImageFilter.GaussianBlur(w / 512))
    img.paste(Image.alpha_composite(
        img.convert("RGBA"), overlay).convert("RGB"), (0, 0))
    out = io.BytesIO()
    img.save(out, "JPEG", quality=88)
    return out.getvalue()


def gloss_hair(raw):
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    # S-curve for strand contrast, then saturation lift.
    lut = []
    for i in range(256):
        v = i / 255
        v = v + 0.16 * v * (1 - v) * (v - 0.5) * 4
        lut.append(max(0, min(255, round(v * 255))))
    img = img.point(lut * 3)
    hsv = img.convert("HSV")
    h_ch, s_ch, v_ch = hsv.split()
    s_ch = s_ch.point(lambda s: min(255, round(s * 1.35)))
    img = Image.merge("HSV", (h_ch, s_ch, v_ch)).convert("RGB")
    out = io.BytesIO()
    img.save(out, "JPEG", quality=88)
    return out.getvalue()


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("textureGloss"):
        print("already glossed, skipping")
        return
    replacements = {}
    for i, img in enumerate(gltf["images"]):
        name = img.get("name", "")
        if name == "Body_Base":
            replacements[i] = gloss_body(image_bytes(gltf, binary, i))
        elif name == "Hair_Base":
            replacements[i] = gloss_hair(image_bytes(gltf, binary, i))
    # Rebuild the binary chunk view by view so replaced
    # images can change size; other views copy verbatim.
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
    gltf.setdefault("extras", {})["textureGloss"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(new_binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(new_binary), 0x004E4942))
        f.write(new_binary)
    print(f"glossed {path} ({total} bytes)")


if __name__ == "__main__":
    main()
