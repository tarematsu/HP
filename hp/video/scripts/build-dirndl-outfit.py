#!/usr/bin/env python3
"""Build a dirndl outfit GLB for the BOOTH Felis base model.

Input outfit is felis-outfit-maid.glb (same skeleton as
felis-base.glb); the cloth mesh is repainted as a dirndl
(white blouse, dark corset with front lacing, dark skirt,
pale apron drape, white socks, black shoes) and 3D parts are
added skinned to the bones: puff sleeves with frill cuffs,
headdress frill, corset lacing, a raised apron-drape panel,
waistband, back bow, chest ribbon, skirt-hem frill ring.

The apron drape texture is taken from the user's VRoid
dirndl costume pack zip (ディアンドル・メイドコスチューム
パック). That pack's licence permits modification and use
in games/videos, but PROHIBITS redistribution -- so the
output GLB must NOT be committed to this repository or
bundled into the Worker. It is a per-device file: the panel
loads it from the device's own storage (IndexedDB) via the
settings outfit picker, exactly like a local mod file.

Usage:
  python3 build-dirndl-outfit.py <maid-outfit.glb> <pack.zip> <out.glb>
Requires Pillow.
"""
import importlib.util
import io
import json
import pathlib
import math
import struct
import sys
import zipfile

from PIL import Image, ImageDraw

WHITE = (252, 250, 246)
CORSET = (54, 42, 48)
RIBBON = (170, 32, 44)


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def write_glb(gltf, binary, path):
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    binary = bytes(binary) + b"\x00" * (-len(binary) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    print(f"wrote {path} ({total} bytes)")


def pack_texture(zip_path, display_part, largest=True):
    """Largest embedded PNG of the named VRoid custom item."""
    outer = zipfile.ZipFile(zip_path)
    for name in outer.namelist():
        if not name.endswith(".vroidcustomitem"):
            continue
        inner = zipfile.ZipFile(io.BytesIO(outer.read(name)))
        meta = json.loads(inner.read("v1customitem/meta.json"))
        if display_part not in meta.get("displayName", ""):
            continue
        pngs = []
        for entry in inner.namelist():
            if "transferables/" not in entry:
                continue
            data = inner.read(entry)
            start = data.find(b"\x89PNG")
            if start < 0:
                continue
            end = data.find(b"IEND", start)
            pngs.append(data[start:end + 8])
        if not pngs:
            break
        png = max(pngs, key=len) if largest else min(pngs, key=len)
        return Image.open(io.BytesIO(png)).convert("RGBA")
    raise SystemExit(f"custom item {display_part} not in pack")


def shade(luma):
    return 0.86 if luma < 150 else 0.94 if luma < 215 else 1.0


def paint_dirndl(cloth):
    """Repaint the maid cloth texture as a dirndl (1024px).

    Same UV islands as paint_maid in build-felis-booth.py:
    dress front x<370, back 370<x<680 (y<400), skirts
    y 405-615, socks y>630, shoes x>660.
    """
    img = cloth.convert("RGBA")
    w, h = img.size
    sx, sy = w / 1024, h / 1024
    px = img.load()
    orig = cloth.convert("RGBA").load()

    def put(x, y, colour, fold=False, opaque=False):
        if not (0 <= x < w and 0 <= y < h):
            return
        r, g, b, a = orig[x, y]
        if a < 128 and not opaque:
            return
        # The camisole alpha cutouts become blouse/corset cloth:
        # the dress geometry is already there, only masked out.
        f = shade((r + g + b) / 3) if a >= 128 else 0.96
        if fold:  # blouse folds the black dress texture lacks
            f *= 0.94 + 0.06 * math.sin(x / sx / 9)
        px[x, y] = (int(colour[0] * f), int(colour[1] * f),
                    int(colour[2] * f), 255 if opaque else a)

    def box(x0, y0, x1, y1, colour, fold=False, opaque=False):
        for y in range(int(y0 * sy), int(y1 * sy)):
            for x in range(int(x0 * sx), int(x1 * sx)):
                put(x, y, colour, fold, opaque)

    # White blouse: chest/shoulders front and back.
    box(0, 30, 680, 195, WHITE, fold=True, opaque=True)
    # Dark corset below the blouse, front and back.
    box(0, 195, 680, 400, CORSET, opaque=True)
    # Pale apron over the front skirt (3D drape sits on top);
    # the band above it stays dark so no pale cloth spikes
    # poke through between corset panel and drape.
    box(0, 380, 370, 455, CORSET, opaque=True)
    box(55, 455, 315, 600, (226, 222, 218), fold=True)
    # Socks stay white, shoes stay black (already painted).
    draw = ImageDraw.Draw(img, "RGBA")

    def line(points, colour, width=4):
        draw.line([(x * sx, y * sy) for x, y in points],
                  fill=colour + (255,), width=max(2, int(width * sx)))

    # (Corset lacing is 3D geometry, not texture.)
    # Blouse neckline frill + red chest ribbon.
    x = 120
    while x < 255:
        draw.ellipse([(x - 12) * sx, 78 * sy, (x + 12) * sx, 104 * sy],
                     fill=WHITE + (255,))
        x += 17
    draw.ellipse([168 * sx, 108 * sy, 202 * sx, 140 * sy],
                 fill=RIBBON + (255,))
    # Restore alpha the drawings overpainted outside islands,
    # keeping the opaque blouse/corset region.
    for y in range(h):
        for x in range(w):
            if orig[x, y][3] < 128 and not (
                    x < 680 * sx and 30 * sy <= y < 400 * sy):
                px[x, y] = (0, 0, 0, 0)
    return img


# --- 3D dirndl parts (skinned, model space, front +z) ----------
def _rot(point, euler):
    x, y, z = point
    for axis, ang in enumerate(euler):
        if not ang:
            continue
        c, s = math.cos(ang), math.sin(ang)
        if axis == 0:
            y, z = y * c - z * s, y * s + z * c
        elif axis == 1:
            x, z = x * c + z * s, -x * s + z * c
        else:
            x, y = x * c - y * s, x * s + y * c
    return (x, y, z)


class PartBuilder:
    def __init__(self):
        self.verts = []  # (pos, normal, uv, bones, weights)
        self.indices = []

    def add(self, positions, normals, uvs, faces, skin):
        base = len(self.verts)
        for pos, norm, uv in zip(positions, normals, uvs):
            bones, weights = skin(pos)
            self.verts.append((pos, norm, uv, bones, weights))
        for face in faces:
            self.indices.extend(base + i for i in face)

    def sphere(self, centre, radii, skin, euler=(0, 0, 0),
               seg=12, rings=8):
        positions, normals, uvs, faces = [], [], [], []
        for ri in range(rings + 1):
            phi = math.pi * ri / rings
            for si in range(seg):
                theta = 2 * math.pi * si / seg
                unit = (math.sin(phi) * math.cos(theta),
                        math.cos(phi),
                        math.sin(phi) * math.sin(theta))
                local = tuple(unit[k] * radii[k] for k in range(3))
                pos = _rot(local, euler)
                positions.append(tuple(centre[k] + pos[k]
                                       for k in range(3)))
                norm = _rot(tuple(unit[k] / radii[k]
                                  for k in range(3)), euler)
                length = math.sqrt(sum(v * v for v in norm)) or 1
                normals.append(tuple(v / length for v in norm))
                uvs.append((si / seg, ri / rings))
        for ri in range(rings):
            for si in range(seg):
                a = ri * seg + si
                b = ri * seg + (si + 1) % seg
                faces.append((a, b, a + seg))
                faces.append((b, b + seg, a + seg))
        self.add(positions, normals, uvs, faces, skin)

    def torus(self, centre, ring_r, tube, skin, axis="y",
              ellipse=(1.0, 1.0), seg=28, sides=8):
        positions, normals, uvs, faces = [], [], [], []
        for si in range(seg):
            theta = 2 * math.pi * si / seg
            if axis == "y":
                ring = (math.cos(theta) * ring_r * ellipse[0], 0,
                        math.sin(theta) * ring_r * ellipse[1])
                out = (math.cos(theta), 0, math.sin(theta))
                up = (0, 1, 0)
            else:
                ring = (0, math.cos(theta) * ring_r,
                        math.sin(theta) * ring_r)
                out = (0, math.cos(theta), math.sin(theta))
                up = (1, 0, 0)
            for ki in range(sides):
                phi = 2 * math.pi * ki / sides
                norm = tuple(out[k] * math.cos(phi)
                             + up[k] * math.sin(phi) for k in range(3))
                positions.append(tuple(
                    centre[k] + ring[k] + norm[k] * tube
                    for k in range(3)))
                normals.append(norm)
                uvs.append((si / seg, ki / sides))
        for si in range(seg):
            for ki in range(sides):
                a = si * sides + ki
                b = ((si + 1) % seg) * sides + ki
                nxt = 1 if ki + 1 < sides else 1 - sides
                faces.append((a, b, a + nxt))
                faces.append((b, b + nxt, a + nxt))
        self.add(positions, normals, uvs, faces, skin)

    def panel(self, rows, skin, flip=False):
        # Curved torso panel (blouse / corset), front or back.
        cols = 11
        positions, normals, uvs, faces = [], [], [], []
        for ri, (y, z, half) in enumerate(rows):
            for ci in range(cols):
                f = ci / (cols - 1) * 2 - 1
                positions.append((f * half, y,
                                  z + ((1 - f * f) * 0.018
                                       - f * f * 0.055)
                                  * (1 if z >= 0 else -1)))
                n = (f * 0.55, 0.08, 1.0 if z >= 0 else -1.0)
                length = math.sqrt(sum(v * v for v in n))
                normals.append(tuple(v / length for v in n))
                uvs.append((ci / (cols - 1), ri / (len(rows) - 1)))
        for ri in range(len(rows) - 1):
            for ci in range(cols - 1):
                a = ri * cols + ci
                faces.append((a, a + cols, a + 1))
                faces.append((a + 1, a + cols, a + cols + 1))
        self.add(positions, normals, uvs, faces, skin)

    def drape_panel(self, skin):
        # Apron drape over the skirt front; the pack texture's
        # alpha gives the swagged silhouette with frill edge.
        rows = [(0.725, 0.112, 0.085), (0.66, 0.128, 0.115),
                (0.59, 0.140, 0.140), (0.52, 0.150, 0.155),
                (0.455, 0.158, 0.165)]
        cols = 11
        positions, normals, uvs, faces = [], [], [], []
        for ri, (y, z, half) in enumerate(rows):
            for ci in range(cols):
                f = ci / (cols - 1) * 2 - 1
                positions.append((f * half, y,
                                  z + (1 - f * f) * 0.014))
                n = (f * 0.5, 0.10, 1.0)
                length = math.sqrt(sum(v * v for v in n))
                normals.append(tuple(v / length for v in n))
                uvs.append((ci / (cols - 1), ri / (len(rows) - 1)))
        for ri in range(len(rows) - 1):
            for ci in range(cols - 1):
                a = ri * cols + ci
                faces.append((a, a + cols, a + 1))
                faces.append((a + 1, a + cols, a + cols + 1))
        self.add(positions, normals, uvs, faces, skin)


def _skin(bone):
    return lambda pos: ((bone,), (1.0,))


def _blend(bone_a, bone_b, y_top, y_bottom):
    def skin(pos):
        f = max(0.0, min(1.0, (y_top - pos[1]) / (y_top - y_bottom)))
        return (bone_a, bone_b), (1 - f, f)
    return skin


def dirndl_parts():
    white, dark, red = PartBuilder(), PartBuilder(), PartBuilder()
    drape = PartBuilder()
    head, chest, hips = _skin("Head"), _skin("Chest"), _skin("Hips")
    # Headdress frill arc between the cat ears.
    for i in range(11):
        ang = math.radians(-68 + i * 13.6)
        white.sphere((math.sin(ang) * 0.084,
                      1.052 + math.cos(ang) * 0.090, 0.042),
                     (0.019, 0.016, 0.012), head, euler=(0, 0, -ang))
    # Puff sleeves + frill cuffs on the T-pose arms.
    for side, upper, lower in ((1, "UpperArm.L", "LowerArm.L"),
                               (-1, "UpperArm.R", "LowerArm.R")):
        white.sphere((side * 0.172, 0.928, 0.0),
                     (0.050, 0.046, 0.046), _skin(upper))
        white.torus((side * 0.226, 0.925, 0.0), 0.031, 0.010,
                    _skin(lower), axis="x", seg=18, sides=7)
        for i in range(8):
            ang = 2 * math.pi * i / 8
            white.sphere((side * 0.240,
                          0.925 + math.cos(ang) * 0.034,
                          math.sin(ang) * 0.034),
                         (0.009, 0.010, 0.010), _skin(lower))
    # Blouse + corset torso panels (the camisole cloth sits
    # under the skin at the chest, so the dirndl bodice is
    # real geometry, front and back).
    blouse_skin = _blend("Chest", "Spine", 0.92, 0.80)
    corset_skin = _blend("Spine", "Hips", 0.82, 0.68)
    for sign in (1, -1):
        white.panel([(0.945, sign * 0.072, 0.078),
                     (0.905, sign * 0.118, 0.092),
                     (0.855, sign * 0.122, 0.088)],
                    blouse_skin)
        dark.panel([(0.860, sign * 0.120, 0.090),
                    (0.800, sign * 0.108, 0.084),
                    (0.745, sign * 0.098, 0.088),
                    (0.715, sign * 0.100, 0.094)],
                   corset_skin)
    # Corset front lacing: white crosses down the centre.
    for i in range(5):
        y = 0.845 - i * 0.028
        for side in (-1, 1):
            white.sphere((side * 0.017, y, 0.140 - i * 0.004),
                         (0.021, 0.0035, 0.0035), corset_skin,
                         euler=(0, 0, side * 0.62))
    for i in range(7):
        f = i / 6 * 2 - 1
        white.sphere((f * 0.062, 0.942 - abs(f) * 0.012,
                      0.082 + (1 - f * f) * 0.018),
                     (0.011, 0.009, 0.008), blouse_skin)
    # Corset waistband + back bow + chest ribbon.
    dark.torus((0, 0.725, 0.004), 0.097, 0.014,
               _blend("Spine", "Hips", 0.78, 0.66),
               ellipse=(1.0, 0.82))
    for side in (-1, 1):
        red.sphere((side * 0.046, 0.735, -0.098),
                   (0.054, 0.032, 0.016), hips,
                   euler=(0.15, side * 0.35, side * -0.45))
        red.sphere((side * 0.024, 0.888, 0.148),
                   (0.026, 0.015, 0.009), chest,
                   euler=(0, side * -0.25, side * 0.4))
    red.sphere((0, 0.735, -0.104), (0.018, 0.018, 0.013), hips)
    red.sphere((0, 0.888, 0.152), (0.010, 0.010, 0.008), chest)
    # Apron drape (pack texture) + skirt-hem frill ring.
    drape.drape_panel(_blend("Hips", "Hips", 0.8, 0.5))
    def hem_skin(pos):
        # Front/side frills blend onto the thighs so the hem
        # drapes when she sits (same as the maid outfit).
        front = max(0.0, min(1.0, (pos[2] - 0.008) / 0.118))
        side = max(0.0, min(1.0, abs(pos[0]) / 0.148))
        leg_w = max(0.65 * front ** 1.5,
                    0.30 * side * (1 - front))
        leg = "UpperLeg.L" if pos[0] > 0 else "UpperLeg.R"
        return ("Hips", leg), (1 - leg_w, leg_w)
    for i in range(26):
        ang = 2 * math.pi * i / 26
        white.sphere((math.cos(ang) * 0.148,
                      0.462 + (0.005 if i % 2 else -0.003),
                      0.008 + math.sin(ang) * 0.118),
                     (0.017, 0.013, 0.017), hem_skin)
    return {
        "dirndlWhite": (white, (1.0, 0.98, 0.96, 1.0), True, None),
        "dirndlDark": (dark, (0.15, 0.11, 0.13, 1.0), True, None),
        "dirndlRed": (red, (0.70, 0.14, 0.20, 1.0), False, None),
        "dirndlDrape": (drape, (1.0, 1.0, 1.0, 1.0), True, "drape"),
    }


def append_parts(gltf, binary, drape_png):
    skin = gltf["skins"][0]
    joint_of = {gltf["nodes"][j]["name"]: i
                for i, j in enumerate(skin["joints"])}
    binary = bytearray(binary)

    def add_view(raw):
        while len(binary) % 4:
            binary.append(0)
        offset = len(binary)
        binary.extend(raw)
        gltf["bufferViews"].append(
            {"buffer": 0, "byteOffset": offset,
             "byteLength": len(raw)})
        return len(gltf["bufferViews"]) - 1

    def add_accessor(rows, comp, kind):
        fmt = "<" + comp * len(rows[0])
        raw = b"".join(struct.pack(fmt, *row) for row in rows)
        accessor = {"bufferView": add_view(raw),
                    "componentType": {"f": 5126, "H": 5123,
                                      "B": 5121}[comp],
                    "count": len(rows), "type": kind}
        if kind == "VEC3" and comp == "f":
            accessor["min"] = [min(r[k] for r in rows)
                               for k in range(3)]
            accessor["max"] = [max(r[k] for r in rows)
                               for k in range(3)]
        gltf["accessors"].append(accessor)
        return len(gltf["accessors"]) - 1

    drape_texture = None
    if drape_png:
        gltf["images"].append({
            "name": "DirndlDrape", "mimeType": "image/png",
            "bufferView": add_view(drape_png)})
        gltf["textures"].append(
            {"source": len(gltf["images"]) - 1})
        drape_texture = len(gltf["textures"]) - 1

    for name, (builder, colour, double, tex) in dirndl_parts().items():
        positions = [(-v[0][0], v[0][1], -v[0][2])
                     for v in builder.verts]
        normals = [(-v[1][0], v[1][1], -v[1][2])
                   for v in builder.verts]
        uvs = [v[2] for v in builder.verts]
        joints, weights = [], []
        for _p, _n, _uv, bones, ws in builder.verts:
            js = [joint_of[b] for b in bones]
            joints.append(tuple((js + [0, 0, 0, 0])[:4]))
            weights.append(tuple(
                max(0, min(255, round(w * 255)))
                for w in (list(ws) + [0, 0, 0, 0])[:4]))
        pbr = {"baseColorFactor": list(colour),
               "metallicFactor": 0, "roughnessFactor": 0.9}
        material = {"name": name, "doubleSided": double,
                    "pbrMetallicRoughness": pbr}
        if tex == "drape" and drape_texture is not None:
            pbr["baseColorTexture"] = {"index": drape_texture}
            material["alphaMode"] = "MASK"
            material["alphaCutoff"] = 0.5
        gltf["materials"].append(material)
        prim = {"attributes": {
                    "POSITION": add_accessor(positions, "f", "VEC3"),
                    "NORMAL": add_accessor(normals, "f", "VEC3"),
                    "TEXCOORD_0": add_accessor(uvs, "f", "VEC2"),
                    "JOINTS_0": add_accessor(joints, "B", "VEC4"),
                    "WEIGHTS_0": add_accessor(weights, "B", "VEC4")},
                "indices": add_accessor(
                    [(i,) for i in builder.indices], "H", "SCALAR"),
                "material": len(gltf["materials"]) - 1}
        # Normalised ubyte weights, like the pruned base model.
        gltf["accessors"][prim["attributes"]["WEIGHTS_0"]][
            "normalized"] = True
        gltf["meshes"].append({"name": name, "primitives": [prim]})
        gltf["nodes"].append({"name": name,
                              "mesh": len(gltf["meshes"]) - 1,
                              "skin": 0})
        gltf["scenes"][gltf.get("scene", 0)]["nodes"].append(
            len(gltf["nodes"]) - 1)
    gltf["buffers"][0]["byteLength"] = len(binary)
    return binary


def replace_image(gltf, binary, image_index, payload):
    chunks = []
    for view in gltf["bufferViews"]:
        start = view.get("byteOffset", 0)
        chunks.append(bytes(binary[start:start + view["byteLength"]]))
    chunks[gltf["images"][image_index]["bufferView"]] = payload
    out = bytearray()
    for view, chunk in zip(gltf["bufferViews"], chunks):
        while len(out) % 4:
            out.append(0)
        view["byteOffset"] = len(out)
        view["byteLength"] = len(chunk)
        out += chunk
    gltf["buffers"][0]["byteLength"] = len(out)
    return out


def main():
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    gltf, binary = read_glb(sys.argv[1])
    # Drop the maid 3D parts; keep cloth + shoes geometry.
    for node in gltf["nodes"]:
        if node.get("name", "").startswith("maid"):
            node.pop("mesh", None)
            node.pop("skin", None)
    # Repaint the cloth texture as a dirndl.
    for i, image in enumerate(gltf["images"]):
        if "cloth" not in (image.get("name") or "").lower():
            continue
        view = gltf["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        raw = bytes(binary[start:start + view["byteLength"]])
        img = paint_dirndl(Image.open(io.BytesIO(raw)))
        buf = io.BytesIO()
        img.save(buf, "PNG", optimize=True)
        binary = replace_image(gltf, binary, i, buf.getvalue())
        image["mimeType"] = "image/png"
    # Apron drape texture from the pack's bottom item, cropped
    # to its alpha bounds and lightened toward pale apron cloth.
    drape = pack_texture(sys.argv[2], "ボトム")
    bbox = drape.getchannel("A").getbbox()
    drape = drape.crop(bbox)
    # Shallower swag: keep the top of the drape so the notch
    # does not read as a hole in the apron.
    drape = drape.crop((0, 0, drape.width,
                        int(drape.height * 0.72))).resize((512, 256))
    px = drape.load()
    for y in range(drape.height):
        for x in range(drape.width):
            r, g, b, a = px[x, y]
            luma = (r + g + b) / 3
            v = int(205 + luma * 0.18)
            # Fill the swag notch too: a solid apron with the
            # drape shading printed on it reads better than a
            # dark hole over the skirt.
            px[x, y] = (v, int(v * 0.985), int(v * 0.97), 255)
    buf = io.BytesIO()
    drape.save(buf, "PNG", optimize=True)
    binary = append_parts(gltf, binary, buf.getvalue())
    # Prune the removed maid parts' data via the split script.
    spec = importlib.util.spec_from_file_location(
        "split_felis", pathlib.Path(__file__).with_name(
            "split-felis-outfits.py"))
    split = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(split)
    gltf, binary = split.subset(gltf, bytes(binary), {
        "UnderCloth", "Shoes", "dirndlWhite", "dirndlDark",
        "dirndlRed", "dirndlDrape"})
    write_glb(gltf, binary, sys.argv[3])


if __name__ == "__main__":
    main()
