#!/usr/bin/env python3
"""Build a simple outfit GLB for the BOOTH Felis base model
from Hyacinth's "Evies Bra and Thong" pack.

The pack's RULES.txt permits use on personal, public or free
models (commercial use allowed, resale of the item on its
own prohibited, credit required: hyacinth). The output is
still kept as a per-device file loaded through the panel's
outfit picker, like the dirndl, rather than bundled.

The Zinfit-heeled FBX variant is fitted onto the Felis base
(RINNE Sotai S body below the neck, see build-felis-rinne.py)
by measured cross-sections (bust/hip height, width and
front/back depth), then depth-projected onto the base skin
surface (the bra cups follow the bust instead of sitting on
it as flat slabs; the bra is also stretched down so its
lower edge sits under the bust, not at the apex). Projection
alone still read as one smooth cloth slab, so the cups get
their own shaping on top -- lobe volume, a centre valley,
an underbust crease, band/top edges hugging closer -- plus
baked COLOR_0 cloth shading (valley/underband shadow, seam
line, apex sheen) and a lifted, grained cloth texture,
since the pack texture is near-flat black. Skin weights are
remapped onto the Felis bones
(Chest/Spine/Hips/UpperLeg). The outfit
carries a `hideBase:UnderWear` marker node so the renderer
hides the base model's underwear instead of layering the
two. The template GLB is the base model itself, so the
outfit skeleton matches the current body exactly.

Usage (needs bpy, e.g. the blender-env venv):
  blender-env/bin/python build-evies-outfit.py \
      <base.glb> <base.glb> <pack.zip> <out.glb>
"""
import importlib.util
import io
import json
import math
import pathlib
import struct
import sys
import zipfile

import bpy
from PIL import Image

# Per-mesh fit: script coords are x right, y height, z front.
# Blender FBX coords are x right, y depth (front -y), z height.
#   x' = bx * sx
#   y' = bz * sy + oy
#   z' = -by * sz + oz
# Fitted to the RINNE body's measured cross-sections: bust
# apex y 0.87, front z 0.075 / back -0.036, hips front 0.078 /
# back -0.063 at y 0.62, torso half-width ~0.07, hip ~0.117.
FIT = {
    "Bra": (0.95, 1.455, -0.610, 0.55, 0.010),
    "Underwear": (0.97, 0.80, -0.018, 1.00, 0.020),
}

# Zinfit vertex group -> Felis bone.
BONE_MAP = {
    "Hips": "Hips", "Spine": "Spine", "Chest": "Chest",
    "Neck": "Chest", "Tummy": "Hips",
    "Shoulder.L": "Chest", "Shoulder.R": "Chest",
    "Arm.L": "Chest", "Arm.R": "Chest",
    "Boob.L": "Chest", "Boob.R": "Chest",
    "Nipple.L": "Chest", "Nipple.R": "Chest",
    "Leg.L": "UpperLeg.L", "Leg.R": "UpperLeg.R",
    "Butt.L": "Hips", "Butt.R": "Hips",
    "Twist_Butt.L": "Hips", "Twist_Butt.R": "Hips",
    "Hip-Dips": "Hips",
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


def extract_pack(zip_path, tmp):
    outer = zipfile.ZipFile(zip_path)
    fbx = texture = None
    for name in outer.namelist():
        if name.endswith("BraThongZINFIT_HEELED.fbx"):
            fbx = tmp / "outfit.fbx"
            fbx.write_bytes(outer.read(name))
        elif name.endswith("Underwear_Base_color.png"):
            texture = outer.read(name)
    if fbx is None or texture is None:
        raise SystemExit("pack contents not found")
    return fbx, texture


def fitted_meshes(fbx_path):
    """FBX meshes transformed into Felis script coords."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(fbx_path))
    meshes = []
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH" or ob.name not in FIT:
            continue
        sx, sy, oy, sz, oz = FIT[ob.name]
        group_names = [g.name for g in ob.vertex_groups]
        uv_layer = ob.data.uv_layers.active
        # Per-loop UVs averaged back onto vertices (the pack
        # UVs are continuous enough for a flat black cloth).
        uv_sum = [[0.0, 0.0, 0] for _ in ob.data.vertices]
        if uv_layer:
            for loop in ob.data.loops:
                uv = uv_layer.data[loop.index].uv
                acc = uv_sum[loop.vertex_index]
                acc[0] += uv.x
                acc[1] += uv.y
                acc[2] += 1
        positions, uvs, skins = [], [], []
        for i, vert in enumerate(ob.data.vertices):
            world = ob.matrix_world @ vert.co
            positions.append((world.x * sx, world.z * sy + oy,
                              -world.y * sz + oz))
            acc = uv_sum[i]
            uvs.append((acc[0] / acc[2], 1 - acc[1] / acc[2])
                       if acc[2] else (0.0, 0.0))
            weights = {}
            for group in vert.groups:
                bone = BONE_MAP.get(group_names[group.group])
                if bone:
                    weights[bone] = weights.get(bone, 0) + group.weight
            if not weights:
                weights = {"Hips": 1.0}
            total = sum(weights.values()) or 1.0
            top = sorted(weights.items(),
                         key=lambda kv: -kv[1])[:4]
            skins.append(([b for b, _ in top],
                          [w / total for _, w in top]))
        faces = []
        for poly in ob.data.polygons:
            idx = list(poly.vertices)
            for k in range(1, len(idx) - 1):
                faces.append((idx[0], idx[k], idx[k + 1]))
        # Smooth vertex normals from the fitted faces.
        normals = [[0.0, 0.0, 0.0] for _ in positions]
        for a, b, c in faces:
            pa, pb, pc = positions[a], positions[b], positions[c]
            u = [pb[i] - pa[i] for i in range(3)]
            v = [pc[i] - pa[i] for i in range(3)]
            n = (u[1] * v[2] - u[2] * v[1],
                 u[2] * v[0] - u[0] * v[2],
                 u[0] * v[1] - u[1] * v[0])
            for i in (a, b, c):
                for k in range(3):
                    normals[i][k] += n[k]
        normals = [tuple(v / (math.sqrt(sum(t * t for t in n))
                              or 1) for v in n) for n in normals]
        meshes.append((ob.name, positions, normals, uvs, skins,
                       [i for face in faces for i in face]))
    if len(meshes) != 2:
        raise SystemExit(f"expected 2 meshes, got {len(meshes)}")
    return meshes



def bind_flip(base_path):
    """Sign mapping script coords (x right, z front) into
    the base GLB's bind space. The tail sits at her back,
    so its bind-space z sign tells which way is front:
    the original BOOTH base binds front -z (flip -1), the
    RINNE-body base binds front +z (flip +1)."""
    gltf, binary = read_glb(base_path)
    for node in gltf["nodes"]:
        if node.get("name") != "Tail" or "mesh" not in node:
            continue
        prim = gltf["meshes"][node["mesh"]]["primitives"][0]
        acc = gltf["accessors"][prim["attributes"]["POSITION"]]
        return -1.0 if acc["min"][2] + acc["max"][2] > 0 else 1.0
    return -1.0


def skin_surface(base_path, flip):
    """Base skin vertices/normals in script coords
    (x right, y height, z front)."""
    gltf, binary = read_glb(base_path)
    pts = []
    for node in gltf["nodes"]:
        if node.get("name") != "Skin" or "mesh" not in node:
            continue
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            def read(index):
                acc = gltf["accessors"][index]
                view = gltf["bufferViews"][acc["bufferView"]]
                start = view.get("byteOffset", 0) + \
                    acc.get("byteOffset", 0)
                return [struct.unpack_from("<fff", binary,
                        start + 12 * i)
                        for i in range(acc["count"])]
            pos = read(prim["attributes"]["POSITION"])
            nrm = read(prim["attributes"]["NORMAL"])
            pts += [((flip * x, y, flip * z),
                     (flip * nx, ny, flip * nz))
                    for (x, y, z), (nx, ny, nz) in zip(pos, nrm)]
    if not pts:
        raise SystemExit("no Skin mesh in base GLB")
    return pts


def wrap_to_skin(meshes, surface):
    """Project outfit depth onto the skin surface + offset.

    The cross-section fit alone left the bra cups as flat
    slabs floating up to 4cm off the bust (median 1.5cm),
    which read as chest and cloth fused into one lump.
    Snapping whole vertices to the nearest skin vertex tore
    the cloth, so only the depth (front/back) or side extent
    is projected, keeping the cloth silhouette and topology.
    """
    torso = [pt for pt, _n in surface
             if abs(pt[0]) < 0.17 and 0.45 < pt[1] < 0.98]
    cell = 0.012
    grid = {}
    for pt in torso:
        key = (int(math.floor(pt[0] / cell)),
               int(math.floor(pt[1] / cell)))
        grid.setdefault(key, []).append(pt)

    def column(x, y):
        """Skin front/back z and half-width near (x, y)."""
        bx = int(math.floor(x / cell))
        by = int(math.floor(y / cell))
        for ring in range(5):
            pts = []
            for dx in range(-ring, ring + 1):
                for dy in range(-ring, ring + 1):
                    if max(abs(dx), abs(dy)) != ring:
                        continue
                    pts += grid.get((bx + dx, by + dy), ())
            near = [pt for pt in pts
                    if abs(pt[0] - x) < 0.022
                    and abs(pt[1] - y) < 0.022]
            if len(near) >= 3:
                return (max(pt[2] for pt in near),
                        min(pt[2] for pt in near),
                        max(abs(pt[0]) for pt in near))
        return None

    def gauss(v):
        return math.exp(-v * v)

    out = []
    for name, positions, _n, uvs, skins, indices in meshes:
        wrapped = []
        colors = []
        for x, y, z in positions:
            if name == "Bra":
                # Stretch the cups down under the bust: the
                # fitted lower edge sits above the underbust
                # (apex y .87), covering only the top half.
                y = 0.87 + (y - 0.87) * 1.45 - 0.035
            col = column(x, y)
            if col is not None:
                front, back, half = col
                # Clamp the projection so panels keep their
                # own shape instead of collapsing onto skin.
                limit = 0.020 if name == "Bra" else 0.008
                if z > 0.018:
                    # Cups keep a little volume over the bust.
                    want = front + (0.010 if name == "Bra"
                                    else 0.005)
                    z += max(-limit, min(limit, want - z))
                elif z < -0.018:
                    want = back - 0.005
                    z += max(-limit, min(limit, want - z))
                elif abs(x) > half:
                    x = math.copysign(half + 0.005, x)
            # Cup shaping + baked cloth shading. Without this
            # the projected bra is a smooth black slab fused
            # to the chest: no cup separation, no band, no
            # fabric response to the form underneath.
            shade = 0.92
            if name == "Bra" and z > 0.02:
                ax = abs(x)
                lobe = gauss((ax - 0.034) / 0.026) \
                    * gauss((y - 0.868) / 0.045)
                valley = gauss(x / 0.014) * gauss((y - 0.87) / 0.07)
                crease = gauss((y - 0.802) / 0.014) \
                    * gauss((ax - 0.034) / 0.048)
                band = gauss((y - 0.808) / 0.012)
                top = gauss((y - 0.914) / 0.012)
                z += 0.007 * lobe - 0.009 * valley \
                    - 0.005 * crease - 0.004 * band - 0.003 * top
                seam = gauss((y - 0.820) / 0.006)
                shade = 0.86 + 0.14 * lobe - 0.22 * valley \
                    - 0.14 * crease - 0.20 * seam \
                    + 0.08 * band + 0.06 * top
            elif name == "Bra":
                shade = 0.82
            else:
                shade = 0.88 + 0.12 * gauss((y - 0.62) / 0.05) \
                    - 0.10 * gauss((abs(x) - 0.10) / 0.03)
            shade = max(0.55, min(1.0, shade))
            colors.append((round(255 * shade),) * 3)
            wrapped.append((x, y, z))
        # Recompute smooth normals from the wrapped faces.
        normals = [[0.0, 0.0, 0.0] for _ in wrapped]
        for i in range(0, len(indices) - 2, 3):
            a, b, c = (wrapped[indices[i]],
                       wrapped[indices[i + 1]],
                       wrapped[indices[i + 2]])
            u = [b[k] - a[k] for k in range(3)]
            v = [c[k] - a[k] for k in range(3)]
            n = (u[1] * v[2] - u[2] * v[1],
                 u[2] * v[0] - u[0] * v[2],
                 u[0] * v[1] - u[1] * v[0])
            for idx in indices[i:i + 3]:
                for k in range(3):
                    normals[idx][k] += n[k]
        normals = [tuple(v / (math.sqrt(sum(t * t for t in n))
                              or 1) for v in n) for n in normals]
        out.append((name, wrapped, normals, uvs, skins, indices,
                    colors))
    return out

def append_meshes(gltf, binary, meshes, texture_png, flip):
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

    gltf["images"].append({
        "name": "EviesCloth", "mimeType": "image/jpeg",
        "bufferView": add_view(texture_png)})
    gltf["textures"].append({"source": len(gltf["images"]) - 1})
    texture = len(gltf["textures"]) - 1

    for name, positions, normals, uvs, skins, indices, colors \
            in meshes:
        # Authored facing +z; map into the base bind space.
        pos = [(flip * p[0], p[1], flip * p[2]) for p in positions]
        nrm = [(flip * n[0], n[1], flip * n[2]) for n in normals]
        joints, weights = [], []
        for bones, ws in skins:
            js = [joint_of[b] for b in bones]
            joints.append(tuple((js + [0, 0, 0, 0])[:4]))
            weights.append(tuple(
                max(0, min(255, round(w * 255)))
                for w in (list(ws) + [0, 0, 0, 0])[:4]))
        material = {
            "name": f"evies{name}", "doubleSided": True,
            "pbrMetallicRoughness": {
                "baseColorFactor": [1, 1, 1, 1],
                "baseColorTexture": {"index": texture},
                "metallicFactor": 0, "roughnessFactor": 0.9}}
        gltf["materials"].append(material)
        prim = {"attributes": {
                    "POSITION": add_accessor(pos, "f", "VEC3"),
                    "NORMAL": add_accessor(nrm, "f", "VEC3"),
                    "TEXCOORD_0": add_accessor(uvs, "f", "VEC2"),
                    "JOINTS_0": add_accessor(joints, "B", "VEC4"),
                    "WEIGHTS_0": add_accessor(weights, "B", "VEC4"),
                    "COLOR_0": add_accessor(colors, "B", "VEC3")},
                "indices": add_accessor(
                    [(i,) for i in indices], "H", "SCALAR"),
                "material": len(gltf["materials"]) - 1}
        gltf["accessors"][prim["attributes"]["WEIGHTS_0"]][
            "normalized"] = True
        gltf["accessors"][prim["attributes"]["COLOR_0"]][
            "normalized"] = True
        gltf["meshes"].append({"name": f"evies{name}",
                               "primitives": [prim]})
        gltf["nodes"].append({"name": f"evies{name}",
                              "mesh": len(gltf["meshes"]) - 1,
                              "skin": 0})
        gltf["scenes"][gltf.get("scene", 0)]["nodes"].append(
            len(gltf["nodes"]) - 1)
    # Marker: hide the base underwear under this outfit.
    gltf["nodes"].append({"name": "hideBase:UnderWear"})
    gltf["scenes"][gltf.get("scene", 0)]["nodes"].append(
        len(gltf["nodes"]) - 1)
    gltf["buffers"][0]["byteLength"] = len(binary)
    return binary


def main():
    if len(sys.argv) < 5:
        raise SystemExit(__doc__)
    gltf, binary = read_glb(sys.argv[1])
    for node in gltf["nodes"]:
        if node.get("name", "").startswith("maid") or \
                node.get("name") == "UnderCloth":
            node.pop("mesh", None)
            node.pop("skin", None)
            node["name"] += "-replaced"
    tmp = pathlib.Path("/tmp/evies-outfit-build")
    tmp.mkdir(exist_ok=True)
    fbx, texture = extract_pack(sys.argv[3], tmp)
    img = Image.open(io.BytesIO(texture)).convert("RGB")
    # The pack cloth is near-flat black; lift it and add a
    # fine weave grain so the fabric catches the toon steps
    # instead of reading as a solid silhouette.
    img = img.point([min(255, 30 + int(v * 0.98))
                     for v in range(256)] * 3)
    grain = Image.effect_noise(img.size, 22).convert("RGB")
    img = Image.blend(img, grain, 0.07)
    img.thumbnail((1024, 1024))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=88)
    flip = bind_flip(sys.argv[2])
    meshes = wrap_to_skin(fitted_meshes(fbx),
                          skin_surface(sys.argv[2], flip))
    binary = append_meshes(gltf, binary, meshes, buf.getvalue(),
                           flip)
    spec = importlib.util.spec_from_file_location(
        "split_felis", pathlib.Path(__file__).with_name(
            "split-felis-outfits.py"))
    split = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(split)
    gltf, binary = split.subset(gltf, bytes(binary), {
        "eviesBra", "eviesUnderwear"})
    split.write_glb(gltf, binary, sys.argv[4])


if __name__ == "__main__":
    main()
