#!/usr/bin/env python3
"""Transplant the RINNE Sotai S body under Felis's head.

The panel figure keeps the BOOTH Felis head / hair / cat ears /
tail (gold, blink and mouth morphs) and replaces everything
below the neck with RINNE Sotai S (BOOTH item 6227959,
rinne-official; its terms permit free use, modification and
redistribution for personal and commercial purposes, credit
optional), whose proportions and cross-sections read far
better than the original body once lilToon is gone.

How the merge stays animation-safe:
  - the Felis armature keeps its bone orientations (the panel
    renderer drives measured local axes per bone), but every
    body bone's head/tail moves to the RINNE joint position,
    scaled so the neck joint lands at Felis's neck height --
    pivots match the new mesh, axes match the old animation
  - RINNE skin weights ride along by bone name (finger bones
    renamed to the Felis convention, breast/toe-end weights
    folded into Chest/Toes); its ~70 OFF/shape-change keys
    are dropped after baking the bust: the author's own
    BreastSlim key is applied in reverse (factor -1.8), so
    the bust grows along the designed vector field -- front
    only, back untouched -- instead of an ad-hoc displacement
    that inflates the back or shelves unnaturally
  - the RINNE skin texture is retoned warm like the face
    (lilToon-authored, near-white as-is) and downscaled;
    a COLOR_0 AO bake (underbust, armpits, inner thighs)
    keeps curved forms modelled under the toon steps
  - the white base underwear is removed; she is the
    base body only (no outfit layer)
  - afterwards run retone-felis-face.py on the output so
    the face skin median matches the body skin median,
    then smooth-felis-bust.py so the upper bust runs
    smoothly into the collarbone with the apex a touch
    lower, then refine-felis-bust.py to settle the lobes
    and smooth the lobe-to-chest crease ring

Usage (needs bpy, e.g. the blender-env venv):
  blender-env/bin/python build-felis-rinne.py \
      <felis-base.glb> <RINNE_SotaiS1.1.zip> <out.glb>
"""
import io
import json
import math
import struct
import sys
import zipfile

import bpy
from PIL import Image

# RINNE (Blender coords: x right, y back, z up, front -y)
# scaled so its neck joint (z 1.145) sits at Felis's neck
# height, then nudged so the soles rest where the old skin
# did and the neck column centres under Felis's chin.
SCALE = 0.824
OFFSET = (0.0, 0.018, -0.010)
# Reverse BreastSlim factor baked into the basis. -1.0 is
# barely visible, -2.6 starts to point/shelf; -1.8 reads as
# a naturally fuller bust in front/diag/side renders while
# the back extent is unchanged by construction.
BUST_FACTOR = -1.8

GROUP_MAP = {
    "Index1": "IndexProximal", "Index2": "IndexIntermediate",
    "Index3": "IndexDistal",
    "Middle1": "MiddleProximal", "Middle2": "MiddleIntermediate",
    "Middle3": "MiddleDistal",
    "Ring1": "RingProximal", "Ring2": "RingIntermediate",
    "Ring3": "RingDistal",
    "Little1": "LittleProximal", "Little2": "LittleIntermediate",
    "Little3": "LittleDistal",
    "Thumb1": "ThumbProximal", "Thumb2": "ThumbIntermediate",
    "Thumb3": "ThumbDistal",
}
# Weights folded into another bone (no such Felis bone).
FOLD = {"Breast_L": "Chest", "Breast_R": "Chest",
        "Toes.L_end": "Toes.L", "Toes.R_end": "Toes.R",
        "Head_end": "Head"}
# Bones whose head/tail move to the RINNE joint. Head, ears,
# hair, cheek, eye and tail bones stay Felis's.
BODY_BONES = [
    "Hips", "Spine", "Chest", "Neck",
    "Shoulder.L", "UpperArm.L", "LowerArm.L", "Hand.L",
    "Shoulder.R", "UpperArm.R", "LowerArm.R", "Hand.R",
    "UpperLeg.L", "LowerLeg.L", "Foot.L", "Toes.L",
    "UpperLeg.R", "LowerLeg.R", "Foot.R", "Toes.R",
]


def transform(point):
    return tuple(point[k] * SCALE + OFFSET[k] for k in range(3))


def skin_tone(image):
    """Warm anime skin ramp (see retone-felis-base.py),
    vectorised: the per-pixel loop took over a minute."""
    import numpy as np
    img = image.convert("RGB")
    arr = np.asarray(img).astype(np.float64)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    mask = (r >= 150) & (g >= 0.55 * r) \
        & (arr.max(axis=2) - arr.min(axis=2) <= 75)
    luma = arr.mean(axis=2)
    t = np.clip((luma - 140) / 110, 0.0, 1.0)
    target = np.stack([240 + 12 * t, 188 + 36 * t,
                       172 + 31 * t], axis=2)
    blended = (arr * 0.45 + target * 0.55).astype(np.uint8)
    arr[mask] = blended[mask]
    return Image.fromarray(arr.astype(np.uint8), "RGB")


def extract(zip_path):
    outer = zipfile.ZipFile(zip_path)
    wanted = {}
    for name in outer.namelist():
        base = name.rsplit("/", 1)[-1]
        if base in ("RINNE_SotaiS.fbx", "RINNE_SotaiS1.png",
                    "RINNE_SotaiS_Nail1.png"):
            wanted[base] = outer.read(name)
    if len(wanted) != 3:
        raise SystemExit(f"pack contents missing: {sorted(wanted)}")
    fbx = "/tmp/rinne-sotai.fbx"
    with open(fbx, "wb") as f:
        f.write(wanted["RINNE_SotaiS.fbx"])
    return fbx, wanted


def set_texture(mat, raw, size, retone=False):
    img = Image.open(io.BytesIO(raw))
    if retone:
        img = skin_tone(img)
    else:
        img = img.convert("RGB")
    img.thumbnail((size, size))
    path = f"/tmp/rinne-{mat.name}.jpg"
    img.save(path, "JPEG", quality=85)
    bpy_img = bpy.data.images.load(path)
    bpy_img.name = f"RINNE_{mat.name}"
    mat.use_nodes = True
    tree = mat.node_tree
    for node in list(tree.nodes):
        if node.type != "BSDF_PRINCIPLED" \
                and node.type != "OUTPUT_MATERIAL":
            tree.nodes.remove(node)
    bsdf = next(n for n in tree.nodes
                if n.type == "BSDF_PRINCIPLED")
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy_img
    tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])


def merge_weights(obj):
    """Rename/fold RINNE vertex groups to Felis bone names."""
    for group in list(obj.vertex_groups):
        name = group.name
        base, _, side = name.partition(".")
        if base in GROUP_MAP and side:
            group.name = f"{GROUP_MAP[base]}.{side}"
    for src, dst in FOLD.items():
        if src not in obj.vertex_groups:
            continue
        if dst not in obj.vertex_groups:
            obj.vertex_groups.new(name=dst)
        src_i = obj.vertex_groups[src].index
        dst_g = obj.vertex_groups[dst]
        for vert in obj.data.vertices:
            for g in vert.groups:
                if g.group == src_i and g.weight > 0:
                    dst_g.add([vert.index], g.weight, "ADD")
        obj.vertex_groups.remove(obj.vertex_groups[src])


def bake_ao(obj):
    """COLOR_0 ambient occlusion where lilToon would shade:
    underbust, armpits, inner thighs, neck column."""
    for old in list(obj.data.color_attributes):
        obj.data.color_attributes.remove(old)
    layer = obj.data.color_attributes.new(
        name="AO", type="FLOAT_COLOR", domain="POINT")
    obj.data.color_attributes.active_color = layer
    def gauss(v):
        return math.exp(-v * v)
    for i, vert in enumerate(obj.data.vertices):
        x, y, z = vert.co
        shade = 1.0
        shade -= 0.22 * gauss((z - 0.835) / 0.022) \
            * gauss((abs(x) - 0.032) / 0.05) * (y < -0.03)
        shade -= 0.16 * gauss((z - 0.885) / 0.03) \
            * gauss((abs(x) - 0.085) / 0.035)
        shade -= 0.14 * gauss((z - 0.55) / 0.09) \
            * gauss(x / 0.035)
        shade -= 0.10 * gauss((z - 0.95) / 0.03) \
            * gauss(x / 0.03)
        shade = max(0.68, min(1.0, shade))
        layer.data[i].color = (shade, shade, shade, 1.0)


def main():
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    base_path, zip_path, out_path = sys.argv[1:4]
    fbx, pack = extract(zip_path)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=base_path)
    felis_arm = next(o for o in bpy.context.scene.objects
                     if o.type == "ARMATURE")
    # Drop the old body and empty leftovers; head, hair, ears,
    # tail stays; underwear is removed below.
    for obj in list(bpy.context.scene.objects):
        if obj.name in ("Skin", "Shoes", "UnderCloth") \
                or obj.name.startswith("maid") \
                or obj.name == "Icosphere":
            bpy.data.objects.remove(obj, do_unlink=True)

    for mat in list(bpy.data.materials):
        if mat.name.startswith(("RinneSkin", "Nail")):
            bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        if img.name.startswith(("RINNE_", "rinne-")):
            bpy.data.images.remove(img, do_unlink=True)

    bpy.ops.import_scene.fbx(filepath=fbx)
    rinne_arm = next(o for o in bpy.context.scene.objects
                     if o.type == "ARMATURE" and o is not felis_arm)
    body = bpy.data.objects["Sotai"]
    joints = {}
    for bone in rinne_arm.data.bones:
        joints[bone.name] = (transform(rinne_arm.matrix_world
                                       @ bone.head_local),
                             transform(rinne_arm.matrix_world
                                       @ bone.tail_local))

    # Bake the natural bust first, in source local space:
    # basis + (BreastSlim - basis) * BUST_FACTOR.
    if body.data.shape_keys:
        blocks = body.data.shape_keys.key_blocks
        if "BreastSlim" in blocks and "Basis" in blocks:
            basis = blocks["Basis"].data
            slim = blocks["BreastSlim"].data
            for i, vert in enumerate(body.data.vertices):
                vert.co = basis[i].co + (
                    slim[i].co - basis[i].co) * BUST_FACTOR
    # Shape the new body into Felis's frame.
    for vert in body.data.vertices:
        vert.co = transform(body.matrix_world @ vert.co)
    body.matrix_world.identity()
    body.name = "Skin"
    body.data.name = "Skin"
    if body.data.shape_keys:
        for key in list(body.data.shape_keys.key_blocks)[1:]:
            body.shape_key_remove(key)
        body.shape_key_remove(body.data.shape_keys.key_blocks[0])
    merge_weights(body)
    # Gentle decimation: 7.4k polys is heavy for a kiosk
    # figure; collapse keeps weights/UVs and the silhouette.
    decimate = body.modifiers.new("decimate", "DECIMATE")
    decimate.ratio = 0.72
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    bake_ao(body)

    for mat in body.data.materials:
        if mat.name.startswith("Nail"):
            mat.name = "Nail"
            set_texture(mat, pack["RINNE_SotaiS_Nail1.png"], 512)
        else:
            mat.name = "RinneSkin"
            set_texture(mat, pack["RINNE_SotaiS1.png"], 1024,
                        retone=True)
    body.parent = felis_arm
    for mod in body.modifiers:
        if mod.type == "ARMATURE":
            mod.object = felis_arm
    bpy.data.objects.remove(rinne_arm, do_unlink=True)

    # Move body bone pivots to the RINNE joints, keeping the
    # Felis bone rolls (animation axes) intact.
    bpy.context.view_layer.objects.active = felis_arm
    bpy.ops.object.mode_set(mode="EDIT")
    edit = felis_arm.data.edit_bones
    finger_names = [f"{GROUP_MAP[b]}.{s}" for b in GROUP_MAP
                    for s in ("L", "R")]
    rinne_finger = {f"{GROUP_MAP[b]}.{s}": f"{b}.{s}"
                    for b in GROUP_MAP for s in ("L", "R")}
    for name in BODY_BONES + finger_names:
        src = rinne_finger.get(name, name)
        if name not in edit or src not in joints:
            continue
        bone = edit[name]
        bone.use_connect = False
        bone.head, bone.tail = joints[src]
    bpy.ops.object.mode_set(mode="OBJECT")

    # Remove the white base underwear.
    under = bpy.data.objects.get("UnderWear")
    if under:
        bpy.data.objects.remove(under, do_unlink=True)

    bpy.ops.export_scene.gltf(
        filepath="/tmp/felis-rinne-raw.glb",
        export_format="GLB", export_apply=False,
        export_skins=True, export_morph=True,
        export_animations=False, export_yup=True)
    postprocess("/tmp/felis-rinne-raw.glb", out_path)


def read_glb(path):
    data = open(path, "rb").read()
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def postprocess(src, dst):
    """Panel-ready GLB: face the camera, gold hair factor,
    packed skin attributes, no unused data."""
    gltf, binary = read_glb(src)
    for node in gltf["nodes"]:
        if node.get("name") == "Armature":
            node.pop("rotation", None)
    for mat in gltf["materials"]:
        if mat.get("name") == "Hair":
            mat.setdefault("pbrMetallicRoughness", {})[
                "baseColorFactor"] = [1.0, 0.88, 0.62, 1.0]
    extras = gltf.setdefault("extras", {})
    extras["rinneBody"] = True
    extras["underwearRemoved"] = True
    extras["naturalBustFactor"] = BUST_FACTOR

    def read_accessor(index):
        acc = gltf["accessors"][index]
        view = gltf["bufferViews"][acc["bufferView"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        comp = {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[
            acc["componentType"]]
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
        fmt = "<" + comp * n
        stride = view.get("byteStride", struct.calcsize(fmt))
        return [list(struct.unpack_from(fmt, binary,
                                        start + i * stride))
                for i in range(acc["count"])]

    convert = {}
    referenced = set()
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            for unused in ("TEXCOORD_1", "COLOR_1", "COLOR_2"):
                prim["attributes"].pop(unused, None)
            for attr, kind in (("WEIGHTS_0", "weights"),
                               ("JOINTS_0", "joints"),
                               ("COLOR_0", "color")):
                if attr in prim["attributes"]:
                    convert[prim["attributes"][attr]] = kind
            if "indices" in prim:
                convert[prim["indices"]] = "indices"
            referenced.update(prim["attributes"].values())
            if "indices" in prim:
                referenced.add(prim["indices"])
            for target in prim.get("targets", []):
                referenced.update(target.values())
    for skin in gltf.get("skins", []):
        referenced.add(skin["inverseBindMatrices"])

    def payload(index):
        acc = gltf["accessors"][index]
        if "bufferView" not in acc:
            return None
        kind = convert.get(index)
        if kind in ("weights", "color") \
                and acc["componentType"] == 5126:
            rows = read_accessor(index)
            acc["componentType"] = 5121
            acc["normalized"] = True
            if acc["type"] == "VEC4" and kind == "color":
                acc["type"] = "VEC3"
                rows = [r[:3] for r in rows]
            return bytes(max(0, min(255, round(v * 255)))
                         for row in rows for v in row)
        if kind == "joints" and acc["componentType"] != 5121:
            rows = read_accessor(index)
            acc["componentType"] = 5121
            return bytes(int(v) for row in rows for v in row)
        if kind == "indices" and acc["componentType"] == 5125:
            rows = read_accessor(index)
            if max(r[0] for r in rows) < 65536:
                acc["componentType"] = 5123
                return b"".join(struct.pack("<H", r[0])
                                 for r in rows)
        view = gltf["bufferViews"][acc["bufferView"]]
        start = view.get("byteOffset", 0)
        return bytes(binary[start:start + view["byteLength"]])

    out = bytearray()
    views = []

    def add_view(raw):
        while len(out) % 4:
            out.append(0)
        views.append({"buffer": 0, "byteOffset": len(out),
                      "byteLength": len(raw)})
        out.extend(raw)
        return len(views) - 1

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
    for image in gltf.get("images", []):
        view = gltf["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        image["bufferView"] = add_view(bytes(
            binary[start:start + view["byteLength"]]))
    gltf["bufferViews"] = views
    gltf["buffers"][0]["byteLength"] = len(out)

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    out += b"\x00" * (-len(out) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(out)
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(out), 0x004E4942))
        f.write(out)
    print(f"wrote {dst} ({total} bytes)")


if __name__ == "__main__":
    main()
