#!/usr/bin/env python3
"""Fix Felis mouth / jaw (2026-12-22 feedback, multi-angle).

Measured causes (front/45/side/top/bottom renders):
  * Mouth reads as two tiny red dashes: the slit is only
    |x|<=0.0147 wide against a 0.12-wide face, the slit
    verts sit at the same z as the lips (no groove), and
    the smile morph lift is invisible at base 0.5.
  * A grey-brown band crosses the whole lower face: the
    painted jaw-shadow band in the texture (rows ~600-700)
    plus lower-face normals pointing down (diff ~0.61 vs
    0.83 on the upper face) dropping a toon step.
  * Chin is a narrow recessed point (width 0.02 at
    y=0.97, z=0.036 vs mouth z=0.051) with a straight
    flat bottom edge from the front.

Fix is geometry/normals first (mouth model, not painted
smile): widen the mouth corners, carve the slit groove,
bulge the lower lip, round/raise/bring-forward the chin,
blend lower-face normals toward front/up, strengthen the
smile morph at the corners, and erase the texture band.
Only a faint lower-lip tint is painted, following the
lip geometry.  Run once; extras flag guards reruns.
Usage: python3 fix-felis-mouth-jaw.py <felis-base.glb>
"""
import io
import json
import math
import struct
import sys

from PIL import Image, ImageDraw, ImageFilter

SKIN = (251, 220, 202)
LIP_TINT = (238, 164, 168)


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


def gauss(v, sigma):
    return math.exp(-((v / sigma) ** 2))


def blend_normal(nor, target, k):
    out = [nor[i] + (target[i] - nor[i]) * k for i in range(3)]
    length = math.sqrt(sum(v * v for v in out)) or 1.0
    return [v / length for v in out]


def fix_body(pos, nor, uv):
    moved = 0
    for i, (x, y, z) in enumerate(pos):
        # Outer face only; mouth interior island has uv x<0.34.
        if not (0.40 < uv[i][0] < 0.60 and 0.28 < uv[i][1] < 0.46):
            continue
        # Widen mouth corners.
        g = gauss(abs(x) - 0.013, 0.006) * gauss(y - 0.984, 0.005)
        if g > 0.01 and z > 0.04:
            pos[i][0] += math.copysign(0.0038 * g, x or 1)
            moved += 1
        # Carve the slit groove.
        g = gauss(y - 0.984, 0.0013) * max(0.0, 1 - (x / 0.017) ** 2)
        if g > 0.01 and z > 0.04:
            pos[i][2] -= 0.0019 * g
            moved += 1
        # Lower-lip bulge, upper lip slight.
        g = gauss(y - 0.980, 0.0022) * max(0.0, 1 - (x / 0.015) ** 2)
        if g > 0.01 and z > 0.04:
            pos[i][2] += 0.0013 * g
            moved += 1
        g = gauss(y - 0.988, 0.0022) * max(0.0, 1 - (x / 0.014) ** 2)
        if g > 0.01 and z > 0.04:
            pos[i][2] += 0.0007 * g
            moved += 1
        # Round the chin: raise, widen, bring forward.
        if y < 0.980:
            f = min(1.0, (0.980 - y) / 0.015)
            pos[i][1] += 0.0024 * f * f
            pos[i][0] *= 1.0 + 0.12 * f
            if z > 0:
                pos[i][2] += 0.0020 * f
            moved += 1
        # Soften the jaw sides so the front silhouette is
        # one curve, not a wide flat shelf into a point.
        if 0.978 < y < 0.998 and abs(x) > 0.038:
            pos[i][0] *= 0.985
            moved += 1
    return moved


def fix_normals(pos, nor, uv, indices):
    # Stored lower-face normals are flattened to front
    # (60deg off geometric at the chin), drawing a flat
    # shadow band.  Blend them back toward smoothed
    # geometric normals.
    geo = [[0.0, 0.0, 0.0] for _ in pos]
    for t in range(0, len(indices), 3):
        a, b, c = indices[t:t + 3]
        pa, pb, pc = pos[a], pos[b], pos[c]
        u = [pb[k] - pa[k] for k in range(3)]
        v = [pc[k] - pa[k] for k in range(3)]
        n = [u[1] * v[2] - u[2] * v[1],
             u[2] * v[0] - u[0] * v[2],
             u[0] * v[1] - u[1] * v[0]]
        for idx in (a, b, c):
            for k in range(3):
                geo[idx][k] += n[k]
    for i, (x, y, z) in enumerate(pos):
        if not (0.40 < uv[i][0] < 0.60 and 0.28 < uv[i][1] < 0.46):
            continue
        if 0.955 < y < 1.008:
            length = math.sqrt(sum(v * v for v in geo[i]))
            if length:
                target = [v / length for v in geo[i]]
                if sum(target[k] * nor[i][k] for k in range(3)) < 0:
                    target = [-v for v in target]
                fall = gauss(y - 0.984, 0.022)
                nor[i] = blend_normal(nor[i], target, 0.62 * fall)


def morph_dense(gltf, binary, prim, names, name, count):
    acc = gltf["accessors"][
        prim["targets"][names.index(name)]["POSITION"]]
    dense = [[0.0, 0.0, 0.0] for _ in range(count)]
    sparse = acc.get("sparse")
    if sparse:
        iview = gltf["bufferViews"][sparse["indices"]["bufferView"]]
        istart = iview.get("byteOffset", 0)
        vview = gltf["bufferViews"][sparse["values"]["bufferView"]]
        vstart = vview.get("byteOffset", 0)
        for k in range(sparse["count"]):
            vert = struct.unpack_from("<H", binary,
                                      istart + 2 * k)[0]
            dense[vert] = list(struct.unpack_from(
                "<fff", binary, vstart + 12 * k))
    return acc, dense


def store_morph(gltf, acc, dense, replacements):
    raw = b"".join(struct.pack("<fff", *v) for v in dense)
    gltf["bufferViews"].append(
        {"buffer": 0, "byteOffset": 0, "byteLength": len(raw)})
    view_index = len(gltf["bufferViews"]) - 1
    acc["bufferView"] = view_index
    acc.pop("sparse", None)
    acc.pop("byteOffset", None)
    acc["min"] = [min(v[k] for v in dense) for k in range(3)]
    acc["max"] = [max(v[k] for v in dense) for k in range(3)]
    replacements[view_index] = raw


def fix_morphs(gltf, binary, prim, names, pos, uv, replacements):
    # Smile: corners already lift 9.5mm at 1.0 while the
    # chin does not follow.  Halve the corner lift and
    # add lower-lip/chin follow-through.
    acc, dense = morph_dense(gltf, binary, prim, names,
                             "smile", len(pos))
    for i, (x, y, z) in enumerate(pos):
        g = gauss(abs(x) - 0.014, 0.007) * gauss(y - 0.984, 0.006)
        dense[i][1] *= 1.0 - 0.45 * g
        dense[i][0] *= 1.0 - 0.35 * g
        if 0.40 < uv[i][0] < 0.60 and y < 0.984:
            f = min(1.0, (0.984 - y) / 0.019)
            dense[i][1] += 0.0028 * f * gauss(x, 0.030)
    store_morph(gltf, acc, dense, replacements)
    # v_aa: jaw drop so opening is not a hole pasted on a
    # still lower face.
    acc, dense = morph_dense(gltf, binary, prim, names,
                             "vrc.v_aa", len(pos))
    for i, (x, y, z) in enumerate(pos):
        if 0.40 < uv[i][0] < 0.60 and 0.28 < uv[i][1] < 0.46 \
                and y < 0.986:
            f = min(1.0, (0.986 - y) / 0.021)
            dense[i][1] -= 0.0055 * f * gauss(x, 0.035)
            dense[i][2] -= 0.0012 * f * gauss(x, 0.030)
    store_morph(gltf, acc, dense, replacements)


def paint_sheet(img):
    img = img.convert("RGB")
    w, h = img.size
    sx, sy = w / 1536, h / 1536
    px = img.load()
    # Erase the painted jaw-shadow band below the mouth.
    for yy in range(582, 725):
        fy = min(1.0, min(yy - 582, 724 - yy) / 35)
        for xx in range(590, 947):
            fx = min(1.0, min(xx - 590, 946 - xx) / 60)
            k = 0.85 * max(0.0, min(fx, fy))
            if k > 0:
                r, g, b = px[int(xx * sx), int(yy * sy)]
                px[int(xx * sx), int(yy * sy)] = (
                    int(r + (SKIN[0] - r) * k),
                    int(g + (SKIN[1] - g) * k),
                    int(b + (SKIN[2] - b) * k))
    # Faint lower-lip tint following the lip geometry
    # (slit rows ~571, lower lip rows 578-594).
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    draw.ellipse([744 * sx, 577 * sy, 792 * sx, 593 * sy],
                 fill=LIP_TINT + (38,))
    overlay = overlay.filter(ImageFilter.GaussianBlur(4))
    img = Image.alpha_composite(
        img.convert("RGBA"), overlay).convert("RGB")
    # Subtle lip line on the slit (rows ~571, corners
    # raised for the base smile); the morph moves the
    # verts, so the line follows the mouth model.
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    pts = []
    for xx in range(746, 791):
        t = (xx - 768) / 22
        pts.append((xx * sx, (573 - 4 * t * t) * sy))
    draw.line(pts, fill=(196, 120, 128, 95), width=2)
    overlay = overlay.filter(ImageFilter.GaussianBlur(1.2))
    img = Image.alpha_composite(
        img.convert("RGBA"), overlay).convert("RGB")
    return img


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("mouthJawFixed"):
        print("mouth/jaw already fixed, skipping")
        return
    replacements = {}
    mesh = next(m for m in gltf["meshes"]
                if m.get("name") == "Body")
    prim = mesh["primitives"][0]
    pos_i = prim["attributes"]["POSITION"]
    nor_i = prim["attributes"]["NORMAL"]
    pos = accessor(gltf, binary, pos_i)
    nor = accessor(gltf, binary, nor_i)
    uv = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    moved = fix_body(pos, nor, uv)
    fix_normals(pos, nor, uv,
                [v[0] for v in accessor(gltf, binary,
                                        prim["indices"])])
    print(f"Body: {moved} verts adjusted")
    for index, data in ((pos_i, pos), (nor_i, nor)):
        replacements[gltf["accessors"][index]["bufferView"]] = \
            b"".join(struct.pack("<fff", *v) for v in data)
        acc = gltf["accessors"][index]
        if "min" in acc:
            acc["min"] = [min(v[k] for v in data)
                          for k in range(3)]
            acc["max"] = [max(v[k] for v in data)
                          for k in range(3)]
    fix_morphs(gltf, binary, prim,
               mesh["extras"]["targetNames"], pos, uv,
               replacements)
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
    gltf.setdefault("extras", {})["mouthJawFixed"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(binary), 0x004E4942))
        fh.write(binary)
    print(f"mouth/jaw fixed on {path} ({total} bytes)")


if __name__ == "__main__":
    main()
