#!/usr/bin/env python3
"""Paint pink marks on the Felis body skin texture.

2026-12-23 user request: a pink line at the crotch and
pink dots at the breast tips, by rewriting the texture
a little. Positions are geometry-derived from the Skin
primitive of felis-base.glb, not eyeballed on the sheet:

  bust apex vertices (max z, y 0.78-0.90, |x| 0.02-0.09)
    (+0.0405, 0.838, 0.111) -> uv (0.5277, 0.1579)
    (-0.0404, 0.848, 0.111) -> uv (0.4723, 0.1579)
  centre-front pelvis vertices (x ~ 0, u = 0.5)
    y 0.611 (lowest) -> v 0.467
    y 0.643          -> v 0.392

UV density near the bust is about 0.72 px/mm across and
0.49 px/mm vertically, near the pelvis about 1.26 px/mm
across, so the marks are drawn in surface millimetres
and stay round / even on the body. Soft edges only;
the painted shading underneath is blended, not replaced.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 paint-felis-pink-marks.py <felis-base.glb>
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

DOT_CENTRES = [(0.4723, 0.1579), (0.5277, 0.1579)]
DOT_PINK = np.array([242.0, 125.0, 148.0])
LINE_PINK = np.array([238.0, 118.0, 142.0])
LINE_V = (0.398, 0.462)          # top, bottom in uv v
LINE_U = 0.5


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


def paint(img):
    arr = np.asarray(img.convert("RGB")).astype(np.float32)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # Breast-tip dots: round on the surface (mm space).
    for u, v in DOT_CENTRES:
        dx_mm = (xx - u * (w - 1)) / 0.72
        dy_mm = (yy - v * (h - 1)) / 0.49
        d = np.sqrt(dx_mm ** 2 + dy_mm ** 2)
        alpha = 0.88 * (1 - smoothstep(3.0, 9.0, d))
        arr = arr * (1 - alpha[..., None]) \
            + DOT_PINK * alpha[..., None]

    # Crotch line: vertical centre seam, ends faded.
    dx_mm = np.abs(xx - LINE_U * (w - 1)) / 1.26
    vcoord = yy / (h - 1)
    along = smoothstep(LINE_V[0] - 0.010, LINE_V[0] + 0.006,
                       vcoord) \
        * (1 - smoothstep(LINE_V[1] - 0.006,
                          LINE_V[1] + 0.010, vcoord))
    alpha = 0.78 * (1 - smoothstep(0.6, 2.4, dx_mm)) * along
    arr = arr * (1 - alpha[..., None]) \
        + LINE_PINK * alpha[..., None]

    return Image.fromarray(
        np.clip(arr, 0, 255).astype(np.uint8), "RGB")


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("pinkMarks"):
        raise SystemExit("already painted (extras.pinkMarks)")

    mat = next(m for m in gltf["materials"]
               if m["name"] == "RinneSkin")
    pbr = mat["pbrMetallicRoughness"]
    src = gltf["textures"][pbr["baseColorTexture"]["index"]]["source"]
    view = gltf["bufferViews"][gltf["images"][src]["bufferView"]]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    img = Image.open(io.BytesIO(raw)).convert("RGB")

    painted = paint(img)
    buf = io.BytesIO()
    painted.save(buf, "JPEG", quality=90)
    binary = replace_image(gltf, binary, src,
                           buf.getvalue(), "image/jpeg")
    extras["pinkMarks"] = {
        "dotsUv": DOT_CENTRES,
        "lineUv": [LINE_U, LINE_V[0], LINE_V[1]],
    }
    total = write_glb(path, gltf, binary)
    print(f"pink marks painted; {path} {total} bytes")


if __name__ == "__main__":
    main()
