#!/usr/bin/env python3
"""Swap the Android-light Felis head for the HQ one.

The panel figure's head / hair / cat ears / tail came from
Felis_Android.fbx (the light VRChat-Android variant in the
BOOTH unitypackage). This replaces those meshes with the
high-quality Felis.fbx versions from the same package --
same 112-bone armature, same dimensions, same UV layout,
roughly 3x the hair geometry -- while keeping everything
the panel has accumulated since: the RINNE body with its
bust/shoulder/arm refinements, the pink/gloss processed
Body/Hair textures (face colour matched to the body), the
gold hair factor, and the blink/mouth morphs. The smile
morph is regenerated afterwards by add-felis-smile.py
(the HQ head has different vertices), so run that next.

The FBX imports in the same frame as the panel GLB
(front -y, head bone z 0.979 both sides, measured
2026-12-22); no mirroring -- an earlier mirrored attempt
rendered the back of her head to camera.

Usage (needs bpy, e.g. the blender-env venv):
  blender-env/bin/python swap-felis-hq-head.py \
      <felis-base.glb> <Felis.fbx> <out.glb>
  python3 add-felis-smile.py <out.glb>
"""
import json
import struct
import sys

import bpy

HEAD_MESHES = ("Body", "Hair", "Ear", "Tail", "Hairpin")
# Material each HQ mesh takes from the current GLB, so the
# processed textures and gold factor carry over.
MATERIAL_OF = {
    "Body": "Body", "Hair": "Hair", "Ear": "Hair",
    "Tail": "Hair", "Hairpin": "Cloth",
}
KEEP_KEYS = ("vrc.v_aa", "vrc.eye_blink")


def main():
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    base_path, fbx_path, out_path = sys.argv[1:4]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=base_path)
    arm = next(o for o in bpy.context.scene.objects
               if o.type == "ARMATURE")
    materials = {m.name: m for m in bpy.data.materials}
    for name in HEAD_MESHES + ("Icosphere",):
        obj = bpy.data.objects.get(name)
        if obj:
            bpy.data.objects.remove(obj, do_unlink=True)

    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.fbx(filepath=fbx_path)
    imported = [o for o in bpy.context.scene.objects
                if o not in before]
    for obj in imported:
        base_name = obj.name.split(".")[0]
        if obj.type != "MESH" or base_name not in HEAD_MESHES:
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        obj.name = base_name
        obj.data.name = base_name
        if obj.data.shape_keys:
            # Keep only the morphs the renderer drives.
            for block in list(obj.data.shape_keys.key_blocks):
                if block.name != "Basis" \
                        and block.name not in KEEP_KEYS:
                    obj.shape_key_remove(block)
        obj.data.materials.clear()
        obj.data.materials.append(materials[MATERIAL_OF[base_name]])
        # FBX meshes carry a matrix_parent_inverse from the
        # FBX armature (rotated pi about z); reparenting
        # without clearing it would turn the head around.
        obj.matrix_parent_inverse.identity()
        obj.matrix_world.identity()
        obj.parent = arm
        for mod in obj.modifiers:
            if mod.type == "ARMATURE":
                mod.object = arm
        print(f"HQ {base_name}: {len(obj.data.vertices)} verts, "
              f"{len(obj.data.polygons)} polys")

    bpy.ops.export_scene.gltf(
        filepath="/tmp/felis-hq-raw.glb",
        export_format="GLB", export_apply=False,
        export_skins=True, export_morph=True,
        export_animations=False, export_yup=True)
    postprocess("/tmp/felis-hq-raw.glb", out_path)


def read_glb(path):
    data = open(path, "rb").read()
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def postprocess(src, dst):
    """Panel-ready GLB (same packing as build-felis-rinne.py):
    face the camera, gold hair factor, packed skin
    attributes, accumulated extras preserved. smileMorph
    is dropped so add-felis-smile.py regenerates it on the
    HQ head."""
    gltf, binary = read_glb(src)
    for node in gltf["nodes"]:
        if node.get("name") == "Armature":
            node.pop("rotation", None)
    for mat in gltf["materials"]:
        if mat.get("name") == "Hair":
            mat.setdefault("pbrMetallicRoughness", {})[
                "baseColorFactor"] = [1.0, 0.88, 0.62, 1.0]
    extras = gltf.setdefault("extras", {})
    extras.update({
        "rinneBody": True, "underwearRemoved": True,
        "naturalBustFactor": -1.8, "bustUpperSmoothed": True,
        "bustApexDrop": 0.01, "bustRefined": True,
        "textureGloss": True, "armpitFilled": True,
        "bustMerihari": True, "armpitRepaired": True,
        "texturePink": True, "shoulderRefined": True,
        "armOutward": 0.016, "shoulderRebuilt": True,
        "shoulderPolished": True,
        "shoulderArmpitSoftened": True,
        "hqHead": True,
    })
    extras.pop("smileMorph", None)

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
