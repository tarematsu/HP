#!/usr/bin/env python3
"""Fix Felis neck / under-lip / nose (2026-12-22 feedback).

Measured causes:
  * Under-lip mark: the painted smile arc sits at sheet
    rows 570-574, but the mouth slit verts sample rows
    ~529-536 and the lower-lip edge row ~566, so the arc
    was painted below the lip on the chin and only its
    centre dip showed as a small fang-like mark.  Erase
    it and repaint the arc on the slit (centre row 533,
    corners 529, half-width 36px = the mouth corners),
    lower-lip flush rows 540-556.
  * Double chin: the jaw underside normals point down
    (toon-dark band) against the bright up-facing throat
    slope of the RINNE neck, drawing a fold line.  Tuck
    the underside verts up/back slightly and blend jaw
    and throat normals toward front so the transition is
    one soft shadow.  Same blend for the sternum notch
    triangles that read as dark diamonds on the neck.
  * Nose: a tiny flat bump whose under-side normals
    (y~-0.33) fall into the dark toon step, reading as a
    black triangle.  Pull the tip back a touch and blend
    under-nose normals toward front.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 fix-felis-face.py <felis-base.glb>
"""
import io
import json
import math
import struct
import sys

from PIL import Image, ImageDraw, ImageFilter

SKIN = (251, 220, 202)
LIP = (192, 122, 128)
LOWER_LIP = (242, 170, 174)


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    fmt = {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[
        acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def blend_normal(nor, target, k):
    out = [nor[i] + (target[i] - nor[i]) * k for i in range(3)]
    length = math.sqrt(sum(v * v for v in out)) or 1.0
    return [v / length for v in out]


def fix_head(pos, nor, uv):
    moved = 0
    for i, (x, y, z) in enumerate(pos):
        # Mouth interior (tongue/teeth island) pokes through
        # the lower lip centre as a small red mark; tuck it
        # back behind the lip.  The v_aa morph still opens it.
        if uv[i][0] < 0.34 and uv[i][1] < 0.20 \
                and abs(x) < 0.014 and 0.965 < y < 0.998 \
                and z > 0.038:
            pos[i][2] -= 0.0045
            moved += 1
            continue
        # Nose: soften the tip bump.
        if abs(x) < 0.016 and 1.022 < y < 1.062 and z > 0.046:
            g = math.exp(-((x / 0.010) ** 2
                           + ((y - 1.044) / 0.013) ** 2))
            pos[i][2] -= 0.0022 * g
            if nor[i][1] < 0:
                nor[i] = blend_normal(
                    nor[i], [x * 6.0, 0.02, 1.0], 0.55 * g + 0.2)
            moved += 1
        # Cheek/jaw sides: blend normals front so the toon
        # step does not draw a hard fold across the jaw.
        if 0.958 < y < 1.012 and abs(x) > 0.018 and z > 0:
            nor[i] = blend_normal(
                nor[i], [x * 5.0, 0.05, 0.99], 0.38)
        # Jaw underside: tuck up/back, soften the fold.
        if y < 0.984 and nor[i][1] < -0.15 and z > -0.01 \
                and not (abs(x) < 0.028 and y > 0.976):
            k = min(1.0, (-nor[i][1] - 0.15) / 0.6)
            pos[i][1] += 0.0028 * k
            pos[i][2] -= 0.0018 * k
            nor[i] = blend_normal(
                nor[i], [x * 4.0, -0.12, 0.99], 0.75 * k)
            moved += 1
    return moved


def fix_neck(pos, nor):
    moved = 0
    for i, (x, y, z) in enumerate(pos):
        # Throat slope + sternum notch: front-facing blend.
        if abs(x) < 0.013 and 0.885 < y < 0.94 and z > 0.03:
            pos[i][2] += 0.0035 * (1.0 - abs(x) / 0.013)
        if 0.88 < y < 1.0 and abs(x) < 0.035 and z > 0:
            k = 0.92 * (1.0 - abs(x) / 0.035)
            nor[i] = blend_normal(
                nor[i], [x * 8.0, 0.18, 0.98], k)
            moved += 1
    return moved


def paint_sheet(img):
    img = img.convert("RGB")
    w, h = img.size
    sx, sy = w / 1536, h / 1536
    # Lighten the painted lower-face shadow that, with the
    # jaw underside, reads as a double chin.
    px = img.load()
    for yy in range(535, 725):
        fy = min(1.0, min(yy - 535, 724 - yy) / 45)
        for xx in range(545, 992):
            fx = min(1.0, min(xx - 545, 991 - xx) / 70)
            k = 0.55 * max(0.0, min(fx, fy))
            if k > 0:
                r, g, b = px[int(xx * sx), int(yy * sy)]
                px[int(xx * sx), int(yy * sy)] = (
                    int(r + (SKIN[0] - r) * k),
                    int(g + (SKIN[1] - g) * k),
                    int(b + (SKIN[2] - b) * k))
    draw = ImageDraw.Draw(img, "RGBA")
    # Erase the misplaced arc + flush below the lower lip.
    for yy in range(535, 612):
        for xx in range(724, 813):
            # Feather the patch edges.
            fx = min(1.0, min(xx - 724, 812 - xx) / 10)
            fy = min(1.0, min(yy - 535, 611 - yy) / 8)
            a = int(255 * max(0.0, min(fx, fy)))
            if a:
                draw.point((xx * sx, yy * sy), fill=SKIN + (a,))
    # Blend the erased region so no patch edge remains.
    region = img.crop((700, 520, 837, 625))
    region = region.filter(ImageFilter.GaussianBlur(6))
    mask = Image.new("L", region.size, 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([8, 8, region.width - 8, region.height - 8],
               fill=200)
    mask = mask.filter(ImageFilter.GaussianBlur(12))
    img.paste(region, (700, 520), mask)
    # No painted smile arc: the smile is made by the mouth
    # morph geometry (strengthened below), not fixed texture.
    return img


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("faceFixed"):
        print("face already fixed, skipping")
        return
    replacements = {}
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            pos_i = prim["attributes"]["POSITION"]
            nor_i = prim["attributes"]["NORMAL"]
            pos = accessor(gltf, binary, pos_i)
            nor = accessor(gltf, binary, nor_i)
            if mesh.get("name") == "Body":
                uv = accessor(gltf, binary,
                              prim["attributes"]["TEXCOORD_0"])
                moved = fix_head(pos, nor, uv)
            elif mesh.get("name") == "Skin" and \
                    prim["material"] == 3:
                moved = fix_neck(pos, nor)
            else:
                continue
            print(f"{mesh['name']}: {moved} verts adjusted")
            for index, data in ((pos_i, pos), (nor_i, nor)):
                raw = b"".join(struct.pack("<fff", *v)
                               for v in data)
                view = gltf["accessors"][index]["bufferView"]
                replacements[view] = raw
                acc = gltf["accessors"][index]
                if "min" in acc:
                    acc["min"] = [min(v[k] for v in data)
                                  for k in range(3)]
                    acc["max"] = [max(v[k] for v in data)
                                  for k in range(3)]
    # Strengthen the smile morph at the mouth corners so
    # the geometry alone reads as a smile without paint.
    mesh = next(m for m in gltf["meshes"]
                if m.get("name") == "Body")
    prim = mesh["primitives"][0]
    names = mesh["extras"]["targetNames"]
    smile_acc = gltf["accessors"][
        prim["targets"][names.index("smile")]["POSITION"]]
    sparse = smile_acc["sparse"]
    iview = gltf["bufferViews"][sparse["indices"]["bufferView"]]
    istart = iview.get("byteOffset", 0)
    indices = [struct.unpack_from("<H", binary,
                                 istart + 2 * k)[0]
               for k in range(sparse["count"])]
    vview = gltf["bufferViews"][sparse["values"]["bufferView"]]
    vstart = vview.get("byteOffset", 0)
    values = [list(struct.unpack_from("<fff", binary,
                                      vstart + 12 * k))
              for k in range(sparse["count"])]
    body_pos = accessor(gltf, binary,
                        prim["attributes"]["POSITION"])
    for k, vert in enumerate(indices):
        x = body_pos[vert][0]
        scale = 1.0 + 1.3 * min(1.0, abs(x) / 0.016)
        values[k] = [v * scale for v in values[k]]
    replacements[sparse["values"]["bufferView"]] = b"".join(
        struct.pack("<fff", *v) for v in values)
    smile_acc["min"] = [min(v[k] for v in values)
                        for k in range(3)]
    smile_acc["max"] = [max(v[k] for v in values)
                        for k in range(3)]
    img_index = next(i for i, im in enumerate(gltf["images"])
                     if im.get("name") == "Body_Base")
    img_view = gltf["images"][img_index]["bufferView"]
    view = gltf["bufferViews"][img_view]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    painted = paint_sheet(Image.open(io.BytesIO(raw)))
    buf = io.BytesIO()
    painted.save(buf, "JPEG", quality=90)
    replacements[img_view] = buf.getvalue()

    chunks = []
    offset = 0
    for vi, view in enumerate(gltf["bufferViews"]):
        if vi in replacements:
            data = replacements[vi]
        else:
            s = view.get("byteOffset", 0)
            data = bytes(binary[s:s + view["byteLength"]])
        pad = (-offset) % 4
        if pad:
            chunks.append(b"\x00" * pad)
            offset += pad
        view["byteOffset"] = offset
        view["byteLength"] = len(data)
        chunks.append(data)
        offset += len(data)
    binary = bytearray(b"".join(chunks))
    binary += b"\x00" * (-len(binary) % 4)
    gltf["buffers"][0]["byteLength"] = len(binary)
    gltf.setdefault("extras", {})["faceFixed"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(binary), 0x004E4942))
        fh.write(binary)
    print(f"face fixed on {path} ({total} bytes)")


if __name__ == "__main__":
    main()
