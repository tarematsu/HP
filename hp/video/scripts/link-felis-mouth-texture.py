#!/usr/bin/env python3
"""Link Felis mouth texture exactly to the mouth morph.

User feedback (2026-12-22): the half-open mouth is good,
but the texture stretches sideways and looks wrong; link
texture and mouth movement perfectly.

Cause, measured on felis-base.glb: the vrc.v_aa morph is
a radial opening -- mouth-centre verts move +-9.7mm in x
and only -3.3/+4.9mm in y.  Two textures fought it:
  * The painted lip arc sat on face-island skin verts
    that the morph drags sideways by up to 8.3mm, so the
    arc smeared into a wide grey-brown streak far wider
    than the opening at any mouth value.
  * The mouth-interior verts (ring + tongue, 62 verts,
    no triangles shared with skin) sampled horizontal
    colour bands whose u did not encode position in the
    opening, so teeth/cavity/tongue stretched across
    the full width including the corners.

Fix:
  * Erase the painted arc / lower-lip flush from the
    face island, restoring skin by vertical interpolation
    between the rows above and below it.  The opening
    oval itself now reads as the mouth; the smile morph
    still lifts the corners.
  * Remap every interior vert's UV from its vrc.v_aa
    delta: u from dx, v from dy.  UV then IS the
    position in the opening, so the painted interior
    (teeth top-centre, dark cavity, tongue bottom,
    darker corners) moves exactly with the morph at
    every value -- half-open rest, lip-sync, sneeze.

Run once on felis-base.glb; extras flag guards reruns.
Usage:
  python3 link-felis-mouth-texture.py <felis-base.glb>
"""
import io
import json
import struct
import sys

from PIL import Image

SHEET = 1536
# Painted arc region on the face island (px) to restore.
ARC_X0, ARC_X1 = 715, 825
ARC_Y0, ARC_Y1 = 552, 598
# Interior painting region: opening space, px.
IN_CX, IN_HALF_W = 434, 58
IN_Y0, IN_Y1 = 14, 68
AA_DX_MAX = 0.0097
AA_DY_TOP, AA_DY_BOT = 0.0049, -0.0033
CAVITY = (138, 62, 78)
TONGUE = (238, 130, 145)
TONGUE_HI = (248, 165, 175)
TEETH = (255, 250, 243)
RIM = (190, 110, 118)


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


def paint_sheet(img):
    img = img.convert("RGB")
    px = img.load()
    # Restore skin where the lip arc was painted:
    # vertical interpolation between the clean rows
    # just above and below the arc.
    top = [px[x, ARC_Y0 - 2] for x in range(ARC_X0, ARC_X1)]
    bot = [px[x, ARC_Y1 + 2] for x in range(ARC_X0, ARC_X1)]
    for y in range(ARC_Y0, ARC_Y1):
        t = (y - ARC_Y0) / (ARC_Y1 - ARC_Y0)
        for k, x in enumerate(range(ARC_X0, ARC_X1)):
            px[x, y] = tuple(round(top[k][c] * (1 - t)
                                   + bot[k][c] * t)
                             for c in range(3))
    # Mouth interior in opening space: nx/ny are the
    # normalised position inside the opening, matching
    # the UV remap below, so this painting is anchored
    # to the morph rather than stretched by it.
    for y in range(IN_Y0 - 6, IN_Y1 + 8):
        ny = (y - (IN_Y0 + IN_Y1) / 2) / ((IN_Y1 - IN_Y0) / 2)
        for x in range(IN_CX - IN_HALF_W - 6,
                       IN_CX + IN_HALF_W + 7):
            nx = (x - IN_CX) / IN_HALF_W
            col = CAVITY
            if (nx / 0.82) ** 2 + ((ny - 0.85) / 0.55) ** 2 < 1:
                col = TONGUE
            if (nx / 0.55) ** 2 + ((ny - 0.95) / 0.4) ** 2 < 1:
                col = TONGUE_HI
            if ny < -0.28 and abs(nx) < 0.80 - 0.35 * abs(ny + 0.28):
                col = TEETH
            if nx * nx + ny * ny > 0.72:
                col = tuple(round(col[c] * 0.75 + RIM[c] * 0.25)
                            for c in range(3))
            px[x, y] = col
    return img


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("mouthTextureLinked"):
        print("mouth texture already linked, skipping")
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
    # Interior = moved by v_aa and not on the face island
    # (face skin samples v 0.3-0.5; ring/tongue v < 0.15).
    interior = [i for i in range(len(uvs))
                if any(aa[i]) and uvs[i][1] < 0.15]
    print(f"mouth interior verts: {len(interior)}")
    if not 10 <= len(interior) <= 400:
        raise SystemExit(
            f"mouth interior count {len(interior)} implausible")
    for i in interior:
        u_px = IN_CX + aa[i][0] / AA_DX_MAX * IN_HALF_W
        t = (AA_DY_TOP - aa[i][1]) / (AA_DY_TOP - AA_DY_BOT)
        v_px = IN_Y0 + max(0.0, min(1.0, t)) * (IN_Y1 - IN_Y0)
        uvs[i] = [u_px / SHEET, v_px / SHEET]
    uv_raw = b"".join(struct.pack("<ff", *uv) for uv in uvs)

    img_index = next(i for i, im in enumerate(gltf["images"])
                     if im.get("name") == "Body_Base")
    img_view = gltf["images"][img_index]["bufferView"]
    view = gltf["bufferViews"][img_view]
    start = view.get("byteOffset", 0)
    raw = bytes(binary[start:start + view["byteLength"]])
    painted = paint_sheet(Image.open(io.BytesIO(raw)))
    buf = io.BytesIO()
    painted.save(buf, "JPEG", quality=84, optimize=True)
    replacements = {
        img_view: buf.getvalue(),
        gltf["accessors"][prim["attributes"]["TEXCOORD_0"]]
        ["bufferView"]: uv_raw,
    }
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
    gltf.setdefault("extras", {})["mouthTextureLinked"] = True
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(binary), 0x004E4942))
        fh.write(binary)
    print(f"mouth texture linked on {path} ({total} bytes)")


if __name__ == "__main__":
    main()
