#!/usr/bin/env python3
"""Convert the BOOTH "Felis" avatar (Ryuku Labo, item 5385176)
to a panel-ready GLB, locally.

The model data is NOT bundled with the panel and must not be
redistributed: download it from BOOTH yourself, convert it on
your own machine, and load the resulting GLB via the panel
settings ("3D Felis" -> model import). The panel keeps it in
the device's IndexedDB only.

Usage (Blender's Python, e.g. the bpy wheel):
  python convert-booth-felis.py Felis.fbx felis-booth.glb

What it does:
  - imports the FBX (extract it from the unitypackage/zip first)
  - bakes the armature bind pose into the meshes (the panel
    renderer animates the whole figure, not individual bones)
  - tints hair / cat-ear materials gold, matching Felis's
    blonde illustration (the panel also tints at load time)
  - decimates dense meshes toward a kiosk-friendly budget
  - exports a single GLB with embedded textures
"""
import re
import sys

import bpy

HAIR_OR_EAR = re.compile(r"hair|(?<![a-z])ears?(?![a-z])|kami|mimi|nekomimi", re.I)
GOLD = (1.0, 0.76, 0.32, 1.0)
TARGET_TRIS = 120_000


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    src, dst = sys.argv[1], sys.argv[2]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=src)

    # Bake bind pose: apply armature modifiers, drop armatures.
    for obj in list(bpy.data.objects):
        if obj.type == "MESH":
            bpy.context.view_layer.objects.active = obj
            for mod in list(obj.modifiers):
                if mod.type == "ARMATURE":
                    bpy.ops.object.modifier_apply(modifier=mod.name)
            obj.parent = None
        elif obj.type == "ARMATURE":
            bpy.data.objects.remove(obj, do_unlink=True)

    # Gold hair / cat ears.
    for mat in bpy.data.materials:
        if HAIR_OR_EAR.search(mat.name):
            mat.diffuse_color = GOLD
            if mat.use_nodes:
                for node in mat.node_tree.nodes:
                    if node.type == "BSDF_PRINCIPLED":
                        node.inputs["Base Color"].default_value = GOLD

    # Decimate toward the kiosk budget, proportionally.
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    total = sum(len(o.data.polygons) for o in meshes)
    if total > TARGET_TRIS:
        ratio = TARGET_TRIS / total
        for obj in meshes:
            mod = obj.modifiers.new("decimate", "DECIMATE")
            mod.ratio = ratio
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=mod.name)

    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_apply=True,
        export_skins=False,
        export_animations=False,
    )
    print(f"wrote {dst}")


if __name__ == "__main__":
    main()
