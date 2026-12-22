#!/usr/bin/env python3
"""Soften the Felis pink marks to a skin/pink midpoint.

2026-12-23 user request: make the pink at the breast
tips and the crotch the intermediate colour between
skin and pink. The marks were painted by
paint-felis-pink-marks.py; measured on the texture the
dot centres were about RGB 238,137,147 and the line
240,145,147 against surrounding skin 254,195,177, so
blending the painted pixels halfway back toward the
skin colour lands the centres on the midpoint
(about 246,166,162 / 247,170,162). The blend follows
the original paint alpha, so soft edges and the
shading underneath are preserved; only the mark
regions change.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 soften-felis-pink-marks.py <felis-base.glb>
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

DOT_CENTRES = [(0.4723, 0.1579), (0.5277, 0.1579)]
LINE_V = (0.398, 0.462)          # top, bottom in uv v
LINE_U = 0.5
SKIN = np.array([254.0, 195.0, 177.0])
BLEND = 0.5                      # halfway to skin


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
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


def replace_image(gltf, binary, img_index, data, mime):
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


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mark_weight(shape):
    """Original paint alpha, normalised to 0..1."""
    h, w = shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    weight = np.zeros((h, w), np.float32)
    for u, v in DOT_CENTRES:
        dx_mm = (xx - u * (w - 1)) / 0.72
        dy_mm = (yy - v * (h - 1)) / 0.49
        d = np.sqrt(dx_mm ** 2 + dy_mm ** 2)
        weight = np.maximum(
            weight, 1 - smoothstep(3.0, 9.0, d))
    dx_mm = np.abs(xx - LINE_U * (w - 1)) / 1.26
    vcoord = yy / (h - 1)
    along = smoothstep(LINE_V[0] - 0.010, LINE_V[0] + 0.006,
                       vcoord) \
        * (1 - smoothstep(LINE_V[1] - 0.006,
                          LINE_V[1] + 0.010, vcoord))
    weight = np.maximum(
        weight, (1 - smoothstep(0.6, 2.4, dx_mm)) * along)
    return weight


def centre(arr, u, v):
    h, w = arr.shape[:2]
    x, y = int(u * (w - 1)), int(v * (h - 1))
    patch = arr[y - 2:y + 3, x - 2:x + 3].reshape(-1, 3)
    return [round(float(c)) for c in np.median(patch, axis=0)]


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if not extras.get("pinkMarks"):
        raise SystemExit("pink marks not painted yet")
    if extras.get("pinkMarksSoftened"):
        raise SystemExit("already softened "
                         "(extras.pinkMarksSoftened)")

    mat = next(m for m in gltf["materials"]
               if m["name"] == "RinneSkin")
    pbr = mat["pbrMetallicRoughness"]
    src = gltf["textures"][pbr["baseColorTexture"]["index"]]["source"]
    view = gltf["bufferViews"][gltf["images"][src]["bufferView"]]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    arr = np.asarray(img).astype(np.float32)

    before = [centre(arr, u, v) for u, v in DOT_CENTRES]
    before.append(centre(arr, LINE_U, 0.43))
    alpha = (BLEND * mark_weight(arr.shape))[..., None]
    arr = arr * (1 - alpha) + SKIN * alpha
    after = [centre(arr, u, v) for u, v in DOT_CENTRES]
    after.append(centre(arr, LINE_U, 0.43))

    painted = Image.fromarray(
        np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    buf = io.BytesIO()
    painted.save(buf, "JPEG", quality=90)
    binary = replace_image(gltf, binary, src,
                           buf.getvalue(), "image/jpeg")
    extras["pinkMarksSoftened"] = {
        "blendToSkin": BLEND,
        "skin": [int(c) for c in SKIN],
        "centresBefore": before,
        "centresAfter": after,
    }
    total = write_glb(path, gltf, binary)
    print(f"pink marks softened {before} -> {after}; "
          f"{path} {total} bytes")


if __name__ == "__main__":
    main()
