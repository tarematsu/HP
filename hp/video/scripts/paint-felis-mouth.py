#!/usr/bin/env python3
"""Paint a readable mouth (lips, teeth, tongue) on Felis.

User feedback (2026-12-22): the mouth has no texture, so
the smile does not read -- closed it is a near-invisible
dot, open a plain salmon oval with no teeth.  The face
sheet carries no lip line at all and the mouth-interior
strip is one flat colour.

Fix, measured against the HQ head (1536 face sheet, UV
v measured from the top in this GLB):
  * Lip line: a soft rose smile arc painted on the face
    island at the mouth slit (centre px 768,572, corners
    x +-0.0134 -> px 739/797), centre dipped to 574 and
    corners lifted only to 570, plus a faint lower-lip
    flush.  The first version (2026-12-22) drew a wide,
    deep, dark arc (half-width 33px, corners at 563,
    alpha 215) on top of the 0.82 resting smile morph;
    the painted curve and the morph lift stacked into a
    fixed grin wider than the mouth geometry, which read
    uncanny and mismatched the open-mouth oval.  This
    version keeps the arc inside the slit corners
    (half-width 29px, about the vrc.v_aa opening width),
    shallow, thin and translucent, so the morph does the
    smiling and the paint only tints the lip line where
    the geometry actually is.
  * Teeth/tongue: the 46 mouth-interior vertices sample
    a horizontal strip (u 0.249-0.315, v 0.014-0.046)
    whose v did not encode height, so no band could show.
    Their v is remapped from the vrc.v_aa delta: the
    interior verts form a ring that expands radially, so
    aa dy is the vertical position in the opening (top
    centre +0.0049, sides +0.0011, bottom centre
    -0.0033).  Mapping v from dy puts the white teeth
    band across the top of the opening, dark rose cavity
    through the middle and tongue at the bottom.  The
    teeth band is painted wide (rows 14-40) because only
    the top-centre verts reach the extreme v; a narrow
    band interpolated away to pink in the first attempt.
    Colour-code renders then showed the visible open-mouth
    oval is mostly a separate tongue surface sampling the
    salmon rectangle below the strip at v rows ~114-126,
    so that narrow band gets its own gradient across the
    oval.  Its v runs opposite the screen (the oval top
    samples the larger v), so the band is painted tongue
    at low rows to teeth at high rows.

Run once on felis-base.glb; extras flag guards reruns.
Usage:
  python3 paint-felis-mouth.py <felis-base.glb>
"""
import io
import json
import math
import struct
import sys

from PIL import Image, ImageDraw, ImageFilter

SHEET = 1536
# Mouth slit centre / corners on the face sheet (px).
MOUTH_CX, MOUTH_CY = 768, 572
ARC_HALF_W = 29          # px, inside the slit corners
ARC_CENTRE_Y = 574       # dipped centre of the smile
ARC_CORNER_Y = 570       # corners barely lifted; the
                         # smile morph supplies the lift
LIP = (192, 122, 128)
LIP_ALPHA = 120
LOWER_LIP = (242, 170, 174)
# Mouth-interior strip on the sheet (px).
STRIP_X0, STRIP_X1 = 376, 492
TEETH = (255, 250, 244)
CAVITY = (172, 96, 106)
TONGUE = (233, 126, 140)
# vrc.v_aa dy range of the interior verts.
AA_DY_TOP, AA_DY_BOT = 0.0049, -0.0033
V_TEETH, V_TONGUE = 25, 67  # px rows the remap targets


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
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4,
         "MAT4": 16}[acc["type"]]
    if "bufferView" not in acc:
        out = [[0.0] * n for _ in range(acc["count"])]
        sparse = acc["sparse"]
        iview = gltf["bufferViews"][sparse["indices"]["bufferView"]]
        ifmt = {5123: "H", 5125: "I",
                5121: "B"}[sparse["indices"]["componentType"]]
        isize = struct.calcsize(ifmt)
        indices = [struct.unpack_from(
            "<" + ifmt, binary,
            iview.get("byteOffset", 0) + isize * k)[0]
            for k in range(sparse["count"])]
        vview = gltf["bufferViews"][sparse["values"]["bufferView"]]
        for k, vert in enumerate(indices):
            out[vert] = list(struct.unpack_from(
                "<" + "f" * n, binary,
                vview.get("byteOffset", 0) + 4 * n * k))
        return out
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    fmt = {5126: "f", 5123: "H", 5125: "I",
           5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def lerp(a, b, t):
    return tuple(round(a[k] + (b[k] - a[k]) * t)
                 for k in range(3))


def paint_sheet(img):
    img = img.convert("RGB")
    w, h = img.size
    sx, sy = w / SHEET, h / SHEET
    draw = ImageDraw.Draw(img, "RGBA")
    # Mouth-interior strip: teeth / cavity / tongue bands
    # with soft row transitions.
    for y in range(14, 80):
        if y < 38:
            col = lerp(TEETH, (250, 238, 232), y / 38)
        elif y < 46:
            col = lerp((250, 238, 232), CAVITY, (y - 38) / 8)
        elif y < 54:
            col = CAVITY
        elif y < 62:
            col = lerp(CAVITY, TONGUE, (y - 54) / 8)
        else:
            col = lerp(TONGUE, (244, 158, 168), (y - 62) / 18)
        draw.line([(STRIP_X0 * sx, y * sy),
                   (STRIP_X1 * sx, y * sy)], fill=col + (255,))
    # Faint tooth separators in the teeth band.
    for x in range(STRIP_X0 + 14, STRIP_X1, 14):
        draw.line([(x * sx, 16 * sy), (x * sx, 39 * sy)],
                  fill=(226, 214, 208, 70), width=max(1, round(sx)))
    # Tongue centre highlight.
    draw.ellipse([(412 * sx, 60 * sy), (456 * sx, 78 * sy)],
                 fill=(248, 168, 176, 70))
    # Tongue surface below the strip: the visible oval of
    # an open mouth samples v rows ~114-126 of the salmon
    # rectangle, so paint the teeth/cavity/tongue gradient
    # across that narrow band.
    for y in range(100, 148):
        if y < 120:
            col = lerp((244, 158, 168), TONGUE, (y - 100) / 20)
        elif y < 122:
            col = lerp(TONGUE, CAVITY, (y - 120) / 2)
        elif y < 125:
            col = lerp(CAVITY, TEETH, (y - 122) / 3)
        else:
            col = TEETH
        draw.line([(340 * sx, y * sy), (510 * sx, y * sy)],
                  fill=col + (255,))
    for x in range(354, 510, 14):
        draw.line([(x * sx, 124 * sy), (x * sx, 146 * sy)],
                  fill=(226, 214, 208, 70), width=max(1, round(sx)))
    # Lip smile arc, supersampled on an overlay for a soft
    # edge, then composited.
    ss = 4
    overlay = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    pts = []
    for i in range(65):
        t = i / 64 * 2 - 1
        x = (MOUTH_CX + t * ARC_HALF_W) * sx * ss
        y = (ARC_CENTRE_Y
             - (ARC_CENTRE_Y - ARC_CORNER_Y) * t * t) * sy * ss
        pts.append((x, y))
    od.line(pts, fill=LIP + (LIP_ALPHA,),
            width=max(2, round(2.4 * sx * ss)), joint="curve")
    for (x, y) in (pts[0], pts[-1]):
        r = 1.2 * sx * ss
        od.ellipse([x - r, y - r, x + r, y + r],
                   fill=LIP + (LIP_ALPHA,))
    # Lower-lip flush under the arc centre.
    od.ellipse([((MOUTH_CX - 14) * sx * ss, 578 * sy * ss),
                ((MOUTH_CX + 14) * sx * ss, 586 * sy * ss)],
               fill=LOWER_LIP + (45,))
    overlay = overlay.resize((w, h), Image.LANCZOS)
    overlay = overlay.filter(ImageFilter.GaussianBlur(1.0))
    img = Image.alpha_composite(img.convert("RGBA"), overlay)
    return img.convert("RGB")


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("mouthPainted"):
        print("mouth already painted, skipping")
        return
    mesh = next(m for m in gltf["meshes"]
                if (m.get("extras") or {}).get("targetNames"))
    names = mesh["extras"]["targetNames"]
    aa_index = next(i for i, name in enumerate(names)
                    if "v_aa" in name)
    prim = mesh["primitives"][0]
    uvs = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    aa = accessor(gltf, binary,
                  prim["targets"][aa_index]["POSITION"])
    interior = [i for i in range(len(uvs))
                if any(aa[i]) and uvs[i][1] < 0.05]
    print(f"mouth interior verts: {len(interior)}")
    if not 10 <= len(interior) <= 400:
        raise SystemExit(
            f"mouth interior count {len(interior)} implausible")
    # Remap interior v from aa dy, the vertical position
    # in the opening: top centre samples teeth, bottom
    # centre tongue (see the module docstring).
    for i in interior:
        t = (AA_DY_TOP - aa[i][1]) / (AA_DY_TOP - AA_DY_BOT)
        v_px = V_TEETH + max(0.0, min(1.0, t)) * (V_TONGUE - V_TEETH)
        uvs[i][1] = v_px / SHEET
    uv_raw = b"".join(struct.pack("<ff", *uv) for uv in uvs)

    img_index = next(i for i, im in enumerate(gltf["images"])
                     if im.get("name") == "Body_Base")
    img_view = gltf["images"][img_index]["bufferView"]
    view = gltf["bufferViews"][img_view]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    painted = paint_sheet(Image.open(io.BytesIO(raw)))
    buf = io.BytesIO()
    painted.save(buf, "JPEG", quality=90)
    replacements = {
        img_view: buf.getvalue(),
        gltf["accessors"][prim["attributes"]["TEXCOORD_0"]]
        ["bufferView"]: uv_raw,
    }
    # Rebuild the binary chunk with the replaced views.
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
    gltf.setdefault("extras", {})["mouthPainted"] = True
    gltf["extras"]["mouthSoft"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(binary), 0x004E4942))
        fh.write(binary)
    print(f"mouth painted on {path} ({total} bytes)")


if __name__ == "__main__":
    main()
