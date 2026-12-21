#!/usr/bin/env python3
"""Convert the BOOTH "Felis" avatar (Ryuku Labo, item 5385176)
to a skinned GLB for the panel, locally.

The model's VN3 licence (ver.20250426) permits modification,
redistribution of modified data, and embedding in software,
so the converted GLB feeds build-felis-booth.py, whose output
is bundled with the panel as public/felis/felis-booth.glb.

Usage (Blender's Python, e.g. the bpy wheel):
  python convert-booth-felis.py Felis.fbx <texture-dir> out.glb

<texture-dir> holds the official textures from the BOOTH
package (Body_Base.png / Cloth_Base.png / Hair_Base.png);
the FBX itself references none.

What it does:
  - imports the FBX keeping the full armature, skin weights
    and the blink / mouth-open shape keys (the panel renderer
    animates the real bones: walk, poses, wave, stretch,
    head/ears/tail, blink and mouth morphs), dropping the
    other ~50 expression keys to stay light
  - assigns the official textures (downscaled for a kiosk)
  - tints hair / cat-ear materials gold, matching Felis's
    blonde illustration (the panel also tints at load time)
  - exports a single GLB with embedded textures; the
    Armature root's 180-degree turn is removed by
    build-felis-booth.py so she faces the panel camera
"""
import os
import re
import sys

import bpy

HAIR_OR_EAR = re.compile(r"hair|(?<![a-z])ears?(?![a-z])|kami|mimi|nekomimi", re.I)
GOLD = (1.0, 0.76, 0.32, 1.0)
TEXTURES = {
    "Body": ("Body_Base.png", 1536),
    "Cloth": ("Cloth_Base.png", 1024),
    "Hair": ("Hair_Base.png", 768),
}
KEEP_KEYS = {"Basis", "vrc.eye_blink", "vrc.v_aa"}


def main() -> None:
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    src, texdir, dst = sys.argv[1], sys.argv[2], sys.argv[3]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=src)

    # Official textures; the FBX materials carry none.
    for mat in bpy.data.materials:
        if mat.name not in TEXTURES:
            continue
        fname, size = TEXTURES[mat.name]
        img = bpy.data.images.load(os.path.join(texdir, fname))
        if img.size[0] > size:
            img.scale(size, size)
        mat.use_nodes = True
        bsdf = next(n for n in mat.node_tree.nodes
                    if n.type == "BSDF_PRINCIPLED")
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = img
        mat.node_tree.links.new(tex.outputs["Color"],
                                bsdf.inputs["Base Color"])
        # Drop the untextured normal-map nodes FBX import made.
        for node in list(mat.node_tree.nodes):
            if node.type == "NORMAL_MAP":
                mat.node_tree.nodes.remove(node)

    # Gold hair / cat ears.
    for mat in bpy.data.materials:
        if HAIR_OR_EAR.search(mat.name):
            mat.diffuse_color = GOLD
            if mat.use_nodes:
                for node in mat.node_tree.nodes:
                    if node.type == "BSDF_PRINCIPLED":
                        node.inputs["Base Color"].default_value = GOLD

    # Keep only the blink / mouth morphs the panel drives.
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.data.shape_keys:
            for key in list(obj.data.shape_keys.key_blocks):
                if key.name not in KEEP_KEYS:
                    obj.shape_key_remove(key)

    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_apply=False,
        export_skins=True,
        export_morph=True,
        export_animations=False,
    )
    print(f"wrote {dst} ({os.path.getsize(dst)} bytes)")


if __name__ == "__main__":
    main()
