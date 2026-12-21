#!/usr/bin/env python3
"""Build a simple outfit GLB for the BOOTH Felis base model
from Hyacinth's "Evies Bra and Thong" pack.

The pack's RULES.txt permits use on personal, public or free
models (commercial use allowed, resale of the item on its
own prohibited, credit required: hyacinth). The output is
still kept as a per-device file loaded through the panel's
outfit picker, like the dirndl, rather than bundled.

The Zinfit-heeled FBX variant is fitted onto the Felis base
by measured cross-sections (bust/hip height, width and
front/back depth), and its skin weights are remapped onto
the Felis bones (Chest/Spine/Hips/UpperLeg). The outfit
carries a `hideBase:UnderWear` marker node so the renderer
hides the base model's underwear instead of layering the
two. Shoes from the maid outfit GLB are kept.

Usage (needs bpy, e.g. the blender-env venv):
  blender-env/bin/python build-evies-outfit.py \
      <maid-outfit.glb> <pack.zip> <out.glb>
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
# Fitted to the base model's measured cross-sections: bust
# front z 0.13 / back -0.04 at y 0.80, hips front 0.07 /
# back -0.07 at y 0.62, torso half-width ~0.09, hip ~0.115.
FIT = {
    "Bra": (0.98, 1.60, -0.810, 0.97, 0.041),
    "Underwear": (0.94, 0.85, -0.062, 0.95, 0.015),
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


def append_meshes(gltf, binary, meshes, texture_png):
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

    for name, positions, normals, uvs, skins, indices in meshes:
        # Authored facing +z; bind space faces -z, x mirrored.
        pos = [(-p[0], p[1], -p[2]) for p in positions]
        nrm = [(-n[0], n[1], -n[2]) for n in normals]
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
                    "WEIGHTS_0": add_accessor(weights, "B", "VEC4")},
                "indices": add_accessor(
                    [(i,) for i in indices], "H", "SCALAR"),
                "material": len(gltf["materials"]) - 1}
        gltf["accessors"][prim["attributes"]["WEIGHTS_0"]][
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
    if len(sys.argv) < 4:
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
    fbx, texture = extract_pack(sys.argv[2], tmp)
    img = Image.open(io.BytesIO(texture)).convert("RGB")
    img.thumbnail((1024, 1024))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=88)
    binary = append_meshes(gltf, binary, fitted_meshes(fbx),
                           buf.getvalue())
    spec = importlib.util.spec_from_file_location(
        "split_felis", pathlib.Path(__file__).with_name(
            "split-felis-outfits.py"))
    split = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(split)
    gltf, binary = split.subset(gltf, bytes(binary), {
        "Shoes", "eviesBra", "eviesUnderwear"})
    split.write_glb(gltf, binary, sys.argv[3])


if __name__ == "__main__":
    main()
