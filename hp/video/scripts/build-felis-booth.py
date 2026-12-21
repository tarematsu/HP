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
  - keeps the FBX armature / skin weights / blink and mouth
    morphs from convert-booth-felis.py (the panel renderer
    animates the real bones), turning the Armature root back
    to face the panel camera
  - enlarges the bust with a smooth two-centre displacement
    (skin + cloth together so the dress follows), recomputing
    normals for the touched meshes
  - repaints the cloth texture as a maid outfit: black dress,
    white apron (front panel, waistband, back bow), white
    frill hem, white socks, black shoes, pink apron trim
  - extends the model itself with 3D maid parts skinned to
    the bones: headdress frill, collar frill, a raised apron
    panel with frilled edges, waistband, big back bow, chest
    ribbon, skirt-hem frill ring, sleeve cuffs, shoe ribbons
  - flattens every texture to soft anime cel bands (the
    lilToon substitute, with the renderer's toon shading and
    outline): gentler posterise and a warm hair gradient,
    keeping fold/face detail as shade steps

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

BLACK = (44, 44, 62)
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
        # Bind space faces -z (the exporter turn is removed
        # in main). Only the front of the torso moves; the
        # back and the arms (T-pose, |x| large) stay put.
        front = max(0.0, min(1.0, (-z - 0.005) / 0.05))
        if front > 0:
            for cx, cy in BUST_CENTRES:
                w = math.exp(-(((x - cx) / BUST_SIGMA[0]) ** 2
                               + ((y - cy) / BUST_SIGMA[1]) ** 2))
                dz += BUST_FORWARD * w * front
                dx += math.copysign(BUST_OUTWARD, cx) * w * front
        out.append([x + dx, y, z - dz])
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
    # No upward lift: lilToon-authored textures are
    # already near-white and the lift blew skin out.
    lut = [min(255, round(v / step) * step) for v in range(256)]
    rgb = rgb.point(lut * 3)
    out = rgb.convert("RGBA")
    out.putalpha(img.getchannel("A"))
    return out


def shade_band(luma):
    """Original fold shading, collapsed to three cel steps."""
    return 0.84 if luma < 150 else 0.93 if luma < 215 else 1.0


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
    for edge in ([(128, 150), (85, 392)], [(242, 150), (285, 392)]):
        draw.line([(x * sx, y * sy) for x, y in edge],
                  fill=(244, 166, 190, 255), width=max(2, int(5 * sx)))
    poly([(150, 62), (220, 62), (205, 105), (165, 105)], WHITE)
    draw.ellipse([168 * sx, 108 * sy, 202 * sx, 138 * sy],
                 fill=RIBBON + (255,))
    # Apron continues over the front skirt.
    poly([(100, 405), (270, 405), (300, 585), (70, 585)], WHITE)
    frill(78, 292, 585)
    for edge in ([(100, 405), (70, 585)], [(270, 405), (300, 585)]):
        draw.line([(x * sx, y * sy) for x, y in edge],
                  fill=(244, 166, 190, 255), width=max(2, int(5 * sx)))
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




def hair_gradient(image):
    """Warm near-white ramp over the white hair texture.

    The renderer multiplies by the gold tint, so shadow bands
    stay deeper gold and highlights go pale cream -- the
    flat single-colour hair was the cheapest-looking part
    without lilToon.
    """
    img = image.convert("RGBA")
    px = img.load()
    w, h = img.size
    stops = [(0.0, (0.84, 0.76, 0.68)), (0.55, (1.0, 0.94, 0.86)),
             (1.0, (1.0, 1.0, 0.98))]
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            luma = (r + g + b) / 765
            for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
                if luma <= t1 or t1 == 1.0:
                    f = max(0.0, min(1.0, (luma - t0) / (t1 - t0)))
                    ramp = [c0[k] + (c1[k] - c0[k]) * f for k in range(3)]
                    break
            px[x, y] = (int(r * ramp[0]), int(g * ramp[1]),
                        int(b * ramp[2]), a)
    return img


# --- 3D maid parts ---------------------------------------------
# Flat-material geometry skinned to the existing bones, in
# model space (height ~1.19, front +z). Each part is a list of
# (position, normal, joints, weights); joints are bone names
# resolved against the skin, weights blend two bones at most.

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
        self.verts = []
        self.indices = []

    def add(self, positions, normals, faces, skin):
        base = len(self.verts)
        for pos, norm in zip(positions, normals):
            joints, weights = skin(pos)
            self.verts.append((pos, norm, joints, weights))
        for face in faces:
            self.indices.extend(base + i for i in face)

    def sphere(self, centre, radii, skin, euler=(0, 0, 0),
               seg=10, rings=7):
        positions, normals, faces = [], [], []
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
        for ri in range(rings):
            for si in range(seg):
                a = ri * seg + si
                b = ri * seg + (si + 1) % seg
                faces.append((a, b, a + seg))
                faces.append((b, b + seg, a + seg))
        self.add(positions, normals, faces, skin)

    def torus(self, centre, ring_r, tube, skin, axis="y",
              ellipse=(1.0, 1.0), seg=28, sides=8):
        positions, normals, faces = [], [], []
        for si in range(seg):
            theta = 2 * math.pi * si / seg
            if axis == "y":
                ring = (math.cos(theta) * ring_r * ellipse[0], 0,
                        math.sin(theta) * ring_r * ellipse[1])
                out = (math.cos(theta), 0, math.sin(theta))
                up = (0, 1, 0)
            else:  # axis x: cuff around a T-pose arm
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
        for si in range(seg):
            for ki in range(sides):
                a = si * sides + ki
                b = ((si + 1) % seg) * sides + ki
                faces.append((a, b, a + (1 if ki + 1 < sides
                                          else 1 - sides)))
                faces.append((b, b + (1 if ki + 1 < sides
                                       else 1 - sides),
                              a + (1 if ki + 1 < sides
                                   else 1 - sides)))
        self.add(positions, normals, faces, skin)

    def apron_panel(self, skin):
        # Raised apron lying on the dress front, widening
        # from chest to hem. Rows are (y, centre z, half
        # width, edge drop) fitted to the measured skin /
        # cloth front surface plus a small offset, edges
        # curving back onto the dress, so the apron follows
        # the body instead of hovering in front of it.
        rows = [(0.905, 0.080, 0.046, 0.026),
                (0.850, 0.118, 0.052, 0.032),
                (0.780, 0.130, 0.058, 0.036),
                (0.720, 0.104, 0.066, 0.034),
                (0.640, 0.110, 0.082, 0.040),
                (0.570, 0.123, 0.098, 0.046),
                (0.515, 0.129, 0.108, 0.050),
                (0.470, 0.116, 0.112, 0.052)]
        cols = 9
        positions, normals, faces = [], [], []
        for y, z, half, drop in rows:
            for ci in range(cols):
                f = ci / (cols - 1) * 2 - 1
                positions.append((f * half, y, z - f * f * drop))
                normals.append((f * 0.45, 0.08, 1.0))
        normals = [tuple(v / math.sqrt(sum(t * t for t in n))
                         for v in n) for n in normals]
        for ri in range(len(rows) - 1):
            for ci in range(cols - 1):
                a = ri * cols + ci
                faces.append((a, a + cols, a + 1))
                faces.append((a + 1, a + cols, a + cols + 1))
        self.add(positions, normals, faces, skin)
        return rows


def _skin(bone):
    return lambda pos: ((bone,), (1.0,))


def _blend(bone_a, bone_b, y_top, y_bottom):
    def skin(pos):
        f = max(0.0, min(1.0, (y_top - pos[1]) / (y_top - y_bottom)))
        return (bone_a, bone_b), (1 - f, f)
    return skin


def maid_parts():
    """Material name -> PartBuilder with the 3D maid outfit."""
    white, red, pink = PartBuilder(), PartBuilder(), PartBuilder()
    head, chest, hips = _skin("Head"), _skin("Chest"), _skin("Hips")
    # Headdress: frill arc over the head, between the cat ears.
    for i in range(11):
        ang = math.radians(-68 + i * 13.6)
        centre = (math.sin(ang) * 0.084,
                  1.052 + math.cos(ang) * 0.090, 0.042)
        white.sphere(centre, (0.019, 0.016, 0.012), head,
                     euler=(0, 0, -ang))
    pink.sphere((0, 1.156, 0.052), (0.017, 0.012, 0.009), head)
    # Collar frill ring.
    for i in range(12):
        ang = 2 * math.pi * i / 12
        white.sphere((math.cos(ang) * 0.050, 0.952,
                      math.sin(ang) * 0.042),
                     (0.012, 0.010, 0.012), chest)
    # Raised apron panel + frilled side/bottom edges. The
    # lower apron blends onto the thighs so it stays on the
    # skirt when she sits, like the hem frill.
    def apron_skin(pos):
        if pos[1] >= 0.64:
            return _blend("Chest", "Hips", 0.86, 0.62)(pos)
        leg_w = 0.55 * max(0.0, min(1.0, (0.64 - pos[1]) / 0.18))
        leg = "UpperLeg.L" if pos[0] > 0 else "UpperLeg.R"
        return ("Hips", leg), (1 - leg_w, leg_w)
    rows = white.apron_panel(apron_skin)
    for y, z, half, drop in rows:
        for side in (-1, 1):
            white.sphere((side * half, y, z - drop + 0.002),
                         (0.011, 0.011, 0.008), apron_skin)
    y, z, half, drop = rows[-1]
    for i in range(9):
        f = i / 8 * 2 - 1
        white.sphere((f * half, y - 0.006, z - f * f * drop),
                     (0.012, 0.010, 0.008), apron_skin)
    # Waistband (ellipse matching the torso at the waist),
    # big back bow and chest ribbon, all seated on the
    # dress surface instead of hovering off it.
    white.torus((0, 0.710, 0.028), 0.094, 0.009,
                _blend("Spine", "Hips", 0.78, 0.66),
                ellipse=(1.0, 0.766))
    for side in (-1, 1):
        white.sphere((side * 0.042, 0.735, -0.050),
                     (0.052, 0.031, 0.016), hips,
                     euler=(0.15, side * 0.35, side * -0.45))
        red.sphere((side * 0.024, 0.900, 0.088),
                   (0.026, 0.015, 0.009), chest,
                   euler=(0, side * -0.25, side * 0.4))
    pink.sphere((0, 0.735, -0.056), (0.018, 0.018, 0.013), hips)
    red.sphere((0, 0.900, 0.092), (0.010, 0.010, 0.008), chest)
    # Skirt-hem frill ring. The front/side frills blend onto
    # the thighs so the hem drapes over her legs when she
    # sits (a hips-only ring stayed floating horizontal
    # under the raised thighs); the back stays on the hips.
    def hem_skin(pos):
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
    # Sleeve cuffs with frill, shoe ribbons.
    for side, bone in ((1, "LowerArm.L"), (-1, "LowerArm.R")):
        white.torus((side * 0.428, 0.925, 0.0), 0.031, 0.011,
                    _skin(bone), axis="x", seg=18, sides=7)
        for i in range(8):
            ang = 2 * math.pi * i / 8
            white.sphere((side * 0.442,
                          0.925 + math.cos(ang) * 0.034,
                          math.sin(ang) * 0.034),
                         (0.009, 0.010, 0.010), _skin(bone))
        # On top of the shoe, not past the toe (it read as a
        # detached pink dot from the side / while walking).
        red.sphere((side * 0.052, 0.058, 0.088),
                   (0.021, 0.011, 0.009),
                   _skin("Foot.L" if side > 0 else "Foot.R"))
    return {"maidWhite": (white, (1.0, 0.98, 0.99, 1.0), True),
            "maidRed": (red, (0.78, 0.16, 0.22, 1.0), False),
            "maidPink": (pink, (0.96, 0.65, 0.76, 1.0), False)}


def append_maid_parts(gltf, binary):
    """Append the skinned 3D maid meshes; returns new binary."""
    skin = gltf["skins"][0]
    joint_of = {gltf["nodes"][j]["name"]: i
                for i, j in enumerate(skin["joints"])}
    binary = bytearray(binary)

    def add_accessor(rows, comp, kind):
        fmt = "<" + comp * len(rows[0])
        while len(binary) % 4:
            binary.append(0)
        offset = len(binary)
        for row in rows:
            binary.extend(struct.pack(fmt, *row))
        gltf["bufferViews"].append(
            {"buffer": 0, "byteOffset": offset,
             "byteLength": len(binary) - offset})
        accessor = {"bufferView": len(gltf["bufferViews"]) - 1,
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

    for name, (builder, colour, double) in maid_parts().items():
        # Authored facing +z; bind space faces -z with x
        # mirrored, so flip both (a proper Y-180 rotation).
        positions = [(-v[0][0], v[0][1], -v[0][2])
                     for v in builder.verts]
        normals = [(-v[1][0], v[1][1], -v[1][2])
                   for v in builder.verts]
        joints, weights = [], []
        for _pos, _norm, bones, ws in builder.verts:
            js = [joint_of[b] for b in bones]
            joints.append(tuple((js + [0, 0, 0, 0])[:4]))
            weights.append(tuple((list(ws) + [0, 0, 0, 0])[:4]))
        material = {"name": name, "doubleSided": double,
                    "pbrMetallicRoughness": {
                        "baseColorFactor": list(colour),
                        "metallicFactor": 0, "roughnessFactor": 0.9}}
        gltf["materials"].append(material)
        prim = {"attributes": {
                    "POSITION": add_accessor(positions, "f", "VEC3"),
                    "NORMAL": add_accessor(normals, "f", "VEC3"),
                    "JOINTS_0": add_accessor(joints, "B", "VEC4"),
                    "WEIGHTS_0": add_accessor(weights, "f", "VEC4")},
                "indices": add_accessor(
                    [(i,) for i in builder.indices], "H", "SCALAR"),
                "material": len(gltf["materials"]) - 1}
        gltf["meshes"].append({"name": name, "primitives": [prim]})
        gltf["nodes"].append({"name": name,
                              "mesh": len(gltf["meshes"]) - 1,
                              "skin": 0})
        gltf["scenes"][gltf.get("scene", 0)]["nodes"].append(
            len(gltf["nodes"]) - 1)
    gltf["buffers"][0]["byteLength"] = len(binary)
    return binary


def prune_binary(gltf, binary, new_images):
    """Rebuild the binary chunk light: drop unused attributes
    (second UV set, vertex colours), pack skin weights/joints
    and indices to bytes/shorts, keep only referenced views.
    The panel renderer reads normalised ubyte weights.
    """
    convert = {}
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            for unused in ("TEXCOORD_1", "COLOR_0", "COLOR_1"):
                prim["attributes"].pop(unused, None)
            if "WEIGHTS_0" in prim["attributes"]:
                convert[prim["attributes"]["WEIGHTS_0"]] = "weights"
            if "JOINTS_0" in prim["attributes"]:
                convert[prim["attributes"]["JOINTS_0"]] = "joints"
            if "indices" in prim:
                convert[prim["indices"]] = "indices"
    referenced = set(convert)
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            referenced.update(prim["attributes"].values())
            for target in prim.get("targets", []):
                referenced.update(target.values())
    for skin in gltf.get("skins", []):
        referenced.add(skin["inverseBindMatrices"])

    def payload(accessor_index):
        acc = gltf["accessors"][accessor_index]
        if "bufferView" not in acc:
            return None
        view = gltf["bufferViews"][acc["bufferView"]]
        start = view.get("byteOffset", 0)
        raw = bytes(binary[start:start + view["byteLength"]])
        kind = convert.get(accessor_index)
        if kind == "weights" and acc["componentType"] == 5126:
            rows = read_accessor(gltf, binary, accessor_index)
            acc["componentType"] = 5121
            acc["normalized"] = True
            return bytes(max(0, min(255, round(v * 255)))
                         for row in rows for v in row)
        if kind == "joints" and acc["componentType"] != 5121:
            rows = read_accessor(gltf, binary, accessor_index)
            acc["componentType"] = 5121
            return bytes(int(v) for row in rows for v in row)
        if kind == "indices" and acc["componentType"] == 5125:
            rows = read_accessor(gltf, binary, accessor_index)
            if max(r[0] for r in rows) < 65536:
                acc["componentType"] = 5123
                return b"".join(struct.pack("<H", r[0])
                                 for r in rows)
        return raw

    out = bytearray()
    new_views = []

    def add_view(raw):
        while len(out) % 4:
            out.append(0)
        new_views.append({"buffer": 0, "byteOffset": len(out),
                          "byteLength": len(raw)})
        out.extend(raw)
        return len(new_views) - 1

    for index in sorted(referenced):
        acc = gltf["accessors"][index]
        raw = payload(index)
        if raw is not None:
            acc["bufferView"] = add_view(raw)
        sparse = acc.get("sparse")
        if sparse:
            for part in ("indices", "values"):
                view = gltf["bufferViews"][sparse[part]["bufferView"]]
                start = view.get("byteOffset", 0)
                sparse[part]["bufferView"] = add_view(bytes(
                    binary[start:start + view["byteLength"]]))
    for i, image in enumerate(gltf["images"]):
        if i in new_images:
            image["bufferView"] = add_view(new_images[i])
        else:
            view = gltf["bufferViews"][image["bufferView"]]
            start = view.get("byteOffset", 0)
            image["bufferView"] = add_view(bytes(
                binary[start:start + view["byteLength"]]))
    gltf["bufferViews"] = new_views
    gltf["buffers"][0]["byteLength"] = len(out)
    return out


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

    # The glTF exporter turns the Armature root 180 degrees
    # (glTF forward is -z); the panel camera looks from +z,
    # like the illustration model, so turn her back around.
    # Skinning is unaffected: joint matrices follow the nodes.
    for node in gltf["nodes"]:
        if node.get("name") == "Armature":
            node.pop("rotation", None)
    # Gold hair factor rides in the GLB as well as the panel.
    for mat in gltf["materials"]:
        if mat.get("name") == "Hair":
            mat.setdefault("pbrMetallicRoughness", {})[
                "baseColorFactor"] = [1.0, 0.88, 0.62, 1.0]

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
            img = cel_shade(paint_maid(img), levels=7, saturation=1.06)
            buf = io.BytesIO()
            img.save(buf, "PNG", optimize=True)
            image["mimeType"] = "image/png"
        elif "hair" in name:
            img = hair_gradient(cel_shade(img, levels=7,
                                          saturation=1.05))
            buf = io.BytesIO()
            img.convert("RGB").save(buf, "JPEG", quality=88)
            image["mimeType"] = "image/jpeg"
        else:
            img = cel_shade(img, levels=7,
                            saturation=1.12)
            buf = io.BytesIO()
            img.convert("RGB").save(buf, "JPEG", quality=85)
            image["mimeType"] = "image/jpeg"
        new_images[i] = buf.getvalue()

    # 3D maid parts, skinned to the bones, then rebuild the
    # binary chunk with the repainted textures.
    binary = append_maid_parts(gltf, binary)
    binary = prune_binary(gltf, binary, new_images)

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
