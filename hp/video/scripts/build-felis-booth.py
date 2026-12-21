#!/usr/bin/env python3
"""Build the bundled BOOTH "Felis" panel model.

Input is the GLB produced from the BOOTH download (Ryuku Labo,
item 5385176; FBX + official textures, hair/ears/tail already
tinted gold -- see convert-booth-felis.py). The model's VN3
licence (ver.20250426) explicitly permits modification,
redistribution of modified data, and embedding in software, so
the result is bundled with the panel and served same-origin;
no per-device import step is needed.

What it does:
  - enlarges the bust with a smooth two-centre displacement
    (skin + cloth together so the dress follows), recomputing
    normals for the touched meshes
  - repaints the cloth texture as a maid outfit: black dress,
    white apron (front panel, waistband, back bow), white
    frill hem, white socks, black shoes
  - flattens every texture to anime-style cel bands
    (posterised shading, slightly boosted saturation) while
    keeping the original fold/face detail as shade steps

Usage:
  python3 build-felis-booth.py <converted.glb> <out.glb>
Requires Pillow.
"""
import io
import json
import math
import struct
import sys

from PIL import Image, ImageDraw, ImageEnhance

# Bust centres in model space (measured from the bind pose:
# height ~1.19, front is +z, bust apex y~0.80).
BUST_CENTRES = [(-0.038, 0.80), (0.038, 0.80)]
BUST_SIGMA = (0.048, 0.075)
BUST_FORWARD = 0.050   # extra protrusion at the apex
BUST_OUTWARD = 0.014   # slight sideways fullness
DEFORM_NODES = {"Skin", "UnderCloth"}

BLACK = (38, 38, 48)
WHITE = (252, 252, 255)
RIBBON = (196, 30, 42)


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def accessor_view(gltf, binary, index):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    comp = {5126: "f", 5123: "H", 5125: "I"}[acc["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    fmt = "<" + comp * n
    size = struct.calcsize(fmt)
    stride = view.get("byteStride", size)
    return acc, start, fmt, size, stride


def read_accessor(gltf, binary, index):
    acc, start, fmt, _size, stride = accessor_view(gltf, binary, index)
    return [list(struct.unpack_from(fmt, binary, start + i * stride))
            for i in range(acc["count"])]


def write_accessor(gltf, binary, index, rows):
    acc, start, fmt, _size, stride = accessor_view(gltf, binary, index)
    for i, row in enumerate(rows):
        struct.pack_into(fmt, binary, start + i * stride, *row)
    if rows and len(rows[0]) == 3:
        acc["min"] = [min(r[k] for r in rows) for k in range(3)]
        acc["max"] = [max(r[k] for r in rows) for k in range(3)]


def deform_bust(positions):
    out = []
    for x, y, z in positions:
        dz = dx = 0.0
        # Only the front of the torso moves; the back and the
        # arms (T-pose, |x| large) stay put.
        front = max(0.0, min(1.0, (z - 0.005) / 0.05))
        if front > 0:
            for cx, cy in BUST_CENTRES:
                w = math.exp(-(((x - cx) / BUST_SIGMA[0]) ** 2
                               + ((y - cy) / BUST_SIGMA[1]) ** 2))
                dz += BUST_FORWARD * w * front
                dx += math.copysign(BUST_OUTWARD, cx) * w * front
        out.append([x + dx, y, z + dz])
    return out


def recompute_normals(positions, indices):
    normals = [[0.0, 0.0, 0.0] for _ in positions]
    for i in range(0, len(indices) - 2, 3):
        a, b, c = (positions[indices[i]], positions[indices[i + 1]],
                   positions[indices[i + 2]])
        u = [b[k] - a[k] for k in range(3)]
        v = [c[k] - a[k] for k in range(3)]
        n = [u[1] * v[2] - u[2] * v[1],
             u[2] * v[0] - u[0] * v[2],
             u[0] * v[1] - u[1] * v[0]]
        for idx in indices[i:i + 3]:
            for k in range(3):
                normals[idx][k] += n[k]
    for n in normals:
        length = math.sqrt(sum(v * v for v in n)) or 1.0
        for k in range(3):
            n[k] /= length
    return normals


def cel_shade(image, levels=5, saturation=1.18):
    """Anime-style flattening: posterise to flat shade bands."""
    img = image.convert("RGBA")
    rgb = ImageEnhance.Color(img.convert("RGB")).enhance(saturation)
    rgb = rgb.quantize(colors=256, method=Image.MEDIANCUT).convert("RGB")
    step = 255 // (levels - 1)
    lut = [min(255, round(v / step) * step) for v in range(256)]
    rgb = rgb.point(lut * 3)
    out = rgb.convert("RGBA")
    out.putalpha(img.getchannel("A"))
    return out


def shade_band(luma):
    """Original fold shading, collapsed to three cel steps."""
    return 0.78 if luma < 150 else 0.90 if luma < 215 else 1.0


def paint_maid(cloth):
    """Repaint the cloth texture (1024px, v=0 at image top).

    Islands, measured from the UVs: dress front x<370, dress
    back 370<x<680 (both y<400), red waistband y~355-405,
    skirts y 405-615, socks the big black island y>630,
    shoes the red/black islands at x>660, y 150-420.
    """
    img = cloth.convert("RGBA")
    w, h = img.size
    sx, sy = w / 1024, h / 1024
    px = img.load()
    orig = cloth.convert("RGBA").load()

    def put(x, y, colour, band=True):
        if not (0 <= x < w and 0 <= y < h):
            return
        r, g, b, a = orig[x, y]
        if a < 128:
            return
        f = shade_band((r + g + b) / 3) if band else 1.0
        px[x, y] = (int(colour[0] * f), int(colour[1] * f),
                    int(colour[2] * f), a)

    def box(x0, y0, x1, y1, colour, when=None):
        for y in range(int(y0 * sy), int(y1 * sy)):
            for x in range(int(x0 * sx), int(x1 * sx)):
                if when is None or when(*orig[x, y][:3]):
                    put(x, y, colour)

    is_light = lambda r, g, b: (r + g + b) / 3 > 170
    is_red = lambda r, g, b: r > 110 and r > g * 1.7 and r > b * 1.7
    is_dark = lambda r, g, b: (r + g + b) / 3 < 110

    # Dress (front + back): white camisole -> black maid dress.
    box(0, 0, 680, 400, BLACK, when=is_light)
    # Waistband: red -> white apron band.
    box(0, 345, 680, 410, WHITE, when=is_red)
    # Socks: black island -> white.
    box(150, 625, 870, 1024, WHITE, when=is_dark)
    # Shoes: red -> black.
    box(655, 140, 1024, 430, (30, 28, 34), when=is_red)
    # Side ribbons next to the socks: red -> black.
    box(110, 700, 175, 940, BLACK, when=is_red)
    box(845, 700, 905, 940, BLACK, when=is_red)

    draw = ImageDraw.Draw(img, "RGBA")

    def poly(points, colour):
        pts = [(x * sx, y * sy) for x, y in points]
        draw.polygon(pts, fill=colour + (255,))
        # Restore the island alpha the polygon overpainted.
        for y in range(int(min(p[1] for p in points) * sy),
                       int(max(p[1] for p in points) * sy)):
            for x in range(int(min(p[0] for p in points) * sx),
                           int(max(p[0] for p in points) * sx)):
                if orig[x, y][3] < 128:
                    px[x, y] = (0, 0, 0, 0)
                elif px[x, y][:3] == colour:
                    put(x, y, colour)

    def frill(x0, x1, y, colour=WHITE, r=13):
        x = x0
        while x < x1:
            draw.ellipse([(x - r) * sx, (y - r) * sy,
                          (x + r) * sx, (y + r) * sy],
                         fill=colour + (255,))
            x += r * 1.35
        for yy in range(int((y - r) * sy), int((y + r) * sy)):
            for xx in range(int((x0 - r) * sx), int((x1 + r) * sx)):
                if 0 <= xx < w and 0 <= yy < h and orig[xx, yy][3] < 128:
                    px[xx, yy] = (0, 0, 0, 0)

    # Front apron: chest panel widening to the hem, frilled
    # top edge, red ribbon at the chest, white collar.
    poly([(128, 150), (242, 150), (285, 392), (85, 392)], WHITE)
    frill(132, 238, 150)
    poly([(150, 62), (220, 62), (205, 105), (165, 105)], WHITE)
    draw.ellipse([168 * sx, 108 * sy, 202 * sx, 138 * sy],
                 fill=RIBBON + (255,))
    # Apron continues over the front skirt.
    poly([(100, 405), (270, 405), (300, 585), (70, 585)], WHITE)
    frill(78, 292, 585)
    # Back: apron straps crossing + a big white waist bow.
    poly([(430, 90), (465, 90), (600, 380), (565, 380)], WHITE)
    poly([(590, 90), (625, 90), (490, 380), (455, 380)], WHITE)
    poly([(525, 372), (445, 330), (445, 415)], WHITE)
    poly([(525, 372), (610, 330), (610, 415)], WHITE)
    draw.ellipse([508 * sx, 355 * sy, 542 * sx, 390 * sy],
                 fill=WHITE + (255,))
    # White frill along both skirt hems.
    for x in range(w):
        bottom = None
        for y in range(int(615 * sy), int(400 * sy), -1):
            if orig[x, y][3] >= 128:
                bottom = y
                break
        if bottom is None:
            continue
        scallop = 20 + 7 * math.sin(x / sx / 22 * math.pi)
        for y in range(bottom - int(scallop * sy), bottom + 1):
            if orig[x, y][3] >= 128:
                put(x, y, WHITE)
    return img


def replace_images(gltf, binary, new_images):
    """Rebuild the binary chunk with replaced image payloads."""
    chunks = []
    offset = 0
    for view in gltf["bufferViews"]:
        chunks.append(None)
    for i, image in enumerate(gltf["images"]):
        if i in new_images:
            chunks[image["bufferView"]] = new_images[i]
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
    return out


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    gltf, binary = read_glb(sys.argv[1])

    # Bust enlargement (skin + cloth follow together).
    for node in gltf["nodes"]:
        if node.get("name") not in DEFORM_NODES or "mesh" not in node:
            continue
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            pos = read_accessor(gltf, binary, prim["attributes"]["POSITION"])
            pos = deform_bust(pos)
            write_accessor(gltf, binary, prim["attributes"]["POSITION"], pos)
            if "NORMAL" in prim["attributes"] and "indices" in prim:
                idx = [r[0] for r in read_accessor(gltf, binary, prim["indices"])]
                write_accessor(gltf, binary, prim["attributes"]["NORMAL"],
                               recompute_normals(pos, idx))

    # Textures: maid cloth + anime cel flattening everywhere.
    new_images = {}
    for i, image in enumerate(gltf["images"]):
        view = gltf["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        raw = bytes(binary[start:start + view["byteLength"]])
        img = Image.open(io.BytesIO(raw))
        name = (image.get("name") or "").lower()
        if "cloth" in name:
            img = cel_shade(paint_maid(img), levels=6, saturation=1.05)
            buf = io.BytesIO()
            img.save(buf, "PNG", optimize=True)
            image["mimeType"] = "image/png"
        else:
            img = cel_shade(img, levels=5)
            buf = io.BytesIO()
            img.convert("RGB").save(buf, "JPEG", quality=88)
            image["mimeType"] = "image/jpeg"
        new_images[i] = buf.getvalue()

    binary = replace_images(gltf, binary, new_images)

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    binary += b"\x00" * (-len(binary) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(sys.argv[2], "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    print(f"wrote {sys.argv[2]} ({total} bytes)")


if __name__ == "__main__":
    main()
