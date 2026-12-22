#!/usr/bin/env python3
"""Second hair/ear shrink + blue iris + gold eyelashes.

Follow-up to shrink-felis-hair-ears.py (2026-12-23 user:
hair/cat ears a little smaller still and moved slightly
forward, eyes blue, eyelashes gold).

Geometry (bind pose, toward the head centre, then +z
forward; the face front is +z):
  hair + hairpin: x0.90 y0.94 z0.94, centre (0,1.045,0),
    then z +0.010
  ears: x0.90 y0.92 z0.92, centre (0,1.065,-0.01),
    then z +0.008
Normals renormalised with the inverse scale. Bones and
weights untouched.

Textures:
  EyeIris / EyeHighlight: pink/magenta pixels (the hue
    shift transplant-victoria-face.py applied to
    Victoria's blue iris) are shifted back to blue,
    keeping saturation/value so the painted gradient,
    pupil and highlights survive. Already-blue atlas
    areas are untouched.
  Eyelash: the grayscale layer texture is repainted as
    a gold gradient driven by its own luminance (dark
    root -> bright gold tip) and the dark red-brown
    baseColorFactor is reset to white, so the lashes
    read gold against the still-dark eyeline.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 refine-felis-hair-eyes.py <felis-base.glb>
"""
import colorsys
import io
import json
import math
import struct
import sys

import numpy as np
from PIL import Image

# mesh name -> (centre, (sx, sy, sz), forward dz)
TRANSFORMS = {
    "Hair.001": ((0.0, 1.045, 0.0), (0.90, 0.94, 0.94), 0.010),
    "Hairpin": ((0.0, 1.045, 0.0), (0.90, 0.94, 0.94), 0.010),
    "Ear.001": ((0.0, 1.065, -0.01), (0.90, 0.92, 0.92), 0.008),
}


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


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


def vec3_view(gltf, binary, index):
    acc = gltf["accessors"][index]
    assert acc["componentType"] == 5126 and acc["type"] == "VEC3"
    view = gltf["bufferViews"][acc["bufferView"]]
    assert view.get("byteStride", 12) == 12
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return acc, start


def shrink_geometry(gltf, binary):
    done = {}
    for mesh in gltf["meshes"]:
        spec = TRANSFORMS.get(mesh.get("name"))
        if not spec:
            continue
        (cx, cy, cz), (sx, sy, sz), dz = spec
        for prim in mesh["primitives"]:
            for attr, is_normal in (("POSITION", False),
                                    ("NORMAL", True)):
                acc, start = vec3_view(
                    gltf, binary, prim["attributes"][attr])
                lo = [math.inf] * 3
                hi = [-math.inf] * 3
                for i in range(acc["count"]):
                    off = start + i * 12
                    x, y, z = struct.unpack_from("<3f", binary, off)
                    if is_normal:
                        x, y, z = x / sx, y / sy, z / sz
                        n = math.sqrt(x * x + y * y + z * z) or 1.0
                        x, y, z = x / n, y / n, z / n
                    else:
                        x = cx + (x - cx) * sx
                        y = cy + (y - cy) * sy
                        z = cz + (z - cz) * sz + dz
                    struct.pack_into("<3f", binary, off, x, y, z)
                    for k, v in enumerate((x, y, z)):
                        lo[k] = min(lo[k], v)
                        hi[k] = max(hi[k], v)
                if not is_normal:
                    acc["min"], acc["max"] = lo, hi
        done[mesh["name"]] = [sx, sy, sz, dz]
    missing = set(TRANSFORMS) - set(done)
    if missing:
        raise SystemExit(f"meshes not found: {missing}")
    return done


def material_image(gltf, binary, name):
    mat = next(m for m in gltf["materials"] if m["name"] == name)
    tex = mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    src = gltf["textures"][tex]["source"]
    view = gltf["bufferViews"][gltf["images"][src]["bufferView"]]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    return mat, src, Image.open(io.BytesIO(raw)).convert("RGBA")


def blue_iris(img):
    """Pink/magenta -> blue, saturation/value preserved."""
    hsv = np.asarray(img.convert("HSV")).astype(np.int16)
    h, s, v = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    # PIL hue scale 0-255: pink/magenta ~200-250 (and red
    # wrap <12); blue target ~150 (212deg) with a little
    # of the original variation kept for the gradient.
    mask = ((h > 195) | (h < 12)) & (s > 35) & (v > 25)
    shifted = 150 + ((h.astype(np.int16) - 235 + 128) % 256 - 128) // 3
    hsv[:, :, 0] = np.where(mask, shifted % 256, h)
    out = Image.fromarray(hsv.astype(np.uint8), "HSV").convert("RGBA")
    out.putalpha(img.split()[3])
    return out, int(mask.sum())


def gold_lashes(img):
    """Grayscale lash layer -> gold gradient by luminance."""
    a = np.asarray(img).astype(np.float32)
    lum = a[:, :, :3].mean(axis=2) / 255.0
    # Dark root (deep amber) to bright gold tip; the
    # painted luminance already encodes root/tip shading.
    t = np.clip(lum * 1.6, 0.0, 1.0)
    root = np.array([0.45, 0.26, 0.04], dtype=np.float32)
    tip = np.array([1.00, 0.78, 0.30], dtype=np.float32)
    rgb = root[None, None, :] + (tip - root)[None, None, :] \
        * t[:, :, None]
    out = np.dstack([rgb * 255.0, a[:, :, 3]]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def png_bytes(img):
    buf = io.BytesIO()
    img.quantize(colors=256, method=Image.FASTOCTREE).save(
        buf, "PNG", optimize=True)
    return buf.getvalue()


def replace_images(gltf, binary, replacements):
    """Rebuild the binary chunk with some images replaced.

    replacements: image index -> new PNG bytes. Buffer
    views are re-laid-out in order with 4-byte alignment;
    accessor offsets inside views are unchanged.
    """
    by_view = {}
    for img_index, data in replacements.items():
        by_view[gltf["images"][img_index]["bufferView"]] = data
        gltf["images"][img_index]["mimeType"] = "image/png"
    out = bytearray()
    for i, view in enumerate(gltf["bufferViews"]):
        start = view.get("byteOffset", 0)
        data = by_view.get(i, bytes(
            binary[start:start + view["byteLength"]]))
        out += b"\x00" * ((4 - len(out) % 4) % 4)
        view["byteOffset"] = len(out)
        view["byteLength"] = len(data)
        out += data
    gltf["buffers"][0]["byteLength"] = len(out)
    return out


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("hairEyesRefined"):
        raise SystemExit("already refined (extras.hairEyesRefined)")

    done = shrink_geometry(gltf, binary)

    replacements = {}
    counts = {}
    for name in ("EyeIris", "EyeHighlight"):
        _, src, img = material_image(gltf, binary, name)
        img, counts[name] = blue_iris(img)
        replacements[src] = png_bytes(img)
    mat, src, img = material_image(gltf, binary, "Eyelash")
    replacements[src] = png_bytes(gold_lashes(img))
    mat["pbrMetallicRoughness"]["baseColorFactor"] = [1, 1, 1, 1]

    binary = replace_images(gltf, binary, replacements)
    extras["hairEyesRefined"] = {
        "geometry": done, "bluePixels": counts,
        "iris": "blue", "eyelash": "gold",
    }
    total = write_glb(path, gltf, binary)
    print(f"refined {done} blue={counts}; {path} {total} bytes")


if __name__ == "__main__":
    main()
