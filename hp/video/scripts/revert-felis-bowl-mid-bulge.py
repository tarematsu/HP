"""Revert the bowl-bust mid bulge.

2026-12-23 user follow-up to refine-felis-bowl-mid-
bulge.py: "put this one back." The mid band (forward
push up to 5.5mm and radial expansion up to 3.8mm
around ellipse r=0.55) is removed exactly: the
per-vertex displacement is recovered as the Skin
position difference between the GLB just before the
mid bulge (d7581497d) and just after it (5cf9abdd6),
and subtracted from the current GLB. Subtracting
rather than restoring old positions keeps the later
root-footprint restore and under-root lift intact,
since those were applied on top of the bulged shape.
The follow-up "bulge further" pass (refine-felis-
bowl-mid-more-side-fill.py) landed in parallel, so
its analytic mid-band displacement, recomputed from
the GLB just before it, is subtracted too; the
side-wall vertices that pass added stay, only the
bulge component goes.

The bustOriginal morph is rewritten as
(old delta + displacement), so the outfit-worn shape
is unchanged. Normals are recomputed weld-averaged.

Run once on felis-base.glb after
refine-felis-bowl-mid-bulge.py; extras flag guards
reruns.
Usage: python3 revert-felis-bowl-mid-bulge.py \
    <glb> <pre-mid.glb> <mid.glb> <pre-more.glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)

CY = 0.843


def skin_prim(gltf):
    skin = next(m for m in gltf["meshes"]
                if m.get("name") == "Skin")
    return skin, skin["primitives"][0]


def skin_pos(path):
    gltf, binary = bowl.read_glb(path)
    _, prim = skin_prim(gltf)
    return bowl.accessor(
        gltf, binary, prim["attributes"]["POSITION"])


def more_bulge_disp(pos, nor):
    """Analytic displacement of the further-bulge pass,
    recomputed exactly as refine-felis-bowl-mid-more-
    side-fill.py applied it (centre x+-0.035, radii
    41/47/43mm, forward 4mm, radial 3mm)."""
    cx, rx, ry_top, ry_bottom = 0.035, 0.041, 0.047, 0.043
    dx = (np.abs(pos[:, 0]) - cx) / rx
    ry = np.where(pos[:, 1] >= CY, ry_top, ry_bottom)
    dy = (pos[:, 1] - CY) / ry
    r = np.sqrt(dx * dx + dy * dy)
    gate = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    gate *= np.abs(pos[:, 0]) < 0.09
    band = np.exp(-(((r - 0.55) / 0.23) ** 2))
    band *= bowl.smoothstep(0.04, 0.22, r)
    band *= 1.0 - bowl.smoothstep(0.80, 0.92, r)
    band *= gate
    medial = np.sqrt(
        bowl.smoothstep(0.0, 0.010, np.abs(pos[:, 0])))
    medial_x = np.sqrt(
        bowl.smoothstep(0.0, 0.012, np.abs(pos[:, 0])))
    length = np.maximum(np.sqrt(dx * dx + dy * dy), 1e-6)
    sign = np.sign(pos[:, 0])
    sign[sign == 0] = 1.0
    disp = np.zeros_like(pos)
    disp[:, 0] = sign * (dx / length) * 0.0030 * band * medial_x
    disp[:, 1] = (dy / length) * 0.0030 * band
    apex_z = max(bowl.apex(pos, -1)[2], bowl.apex(pos, 1)[2])
    ceiling = (apex_z - 0.0008
               - 0.004 * bowl.smoothstep(0.50, 0.90, r))
    disp[:, 2] = np.minimum(
        0.0040 * band * medial,
        np.maximum(0.0, ceiling - pos[:, 2]))
    return disp


def centreline_z(pos, nor, y):
    m = ((np.abs(pos[:, 0]) < 0.003)
         & (np.abs(pos[:, 1] - y) < 0.006) & (nor[:, 2] > 0.2))
    return round(float(pos[m, 2].max()), 4) if m.any() else None


def main():
    path, pre_path, mid_path, pre_more_path = sys.argv[1:5]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowlMidBulgeReverted"):
        raise SystemExit("already reverted")
    if not extras.get("bustBowlMidBulge"):
        raise SystemExit(
            "run refine-felis-bowl-mid-bulge.py first")
    skin, prim = skin_prim(gltf)
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    pos = bowl.accessor(
        gltf, binary, prim["attributes"]["POSITION"])
    nor = bowl.accessor(
        gltf, binary, prim["attributes"]["NORMAL"])
    before = {s: bowl.apex(pos, s) for s in (-1, 1)}
    valley_before = centreline_z(pos, nor, CY)

    disp = skin_pos(mid_path) - skin_pos(pre_path)
    if len(disp) > len(pos):
        raise SystemExit("reference has more vertices")
    if len(disp) < len(pos):
        # Vertices appended after the mid bulge (side-wall
        # fill) have no first-pass displacement; old
        # indices are stable.
        disp = np.vstack(
            [disp, np.zeros((len(pos) - len(disp), 3))])
    # Further-bulge component: exact analytic replay on
    # the pre-more GLB for original vertices, and on the
    # current positions for the appended side-wall ones.
    pre_gltf, pre_binary = bowl.read_glb(pre_more_path)
    _, pre_prim = skin_prim(pre_gltf)
    pre_pos = bowl.accessor(
        pre_gltf, pre_binary, pre_prim["attributes"]["POSITION"])
    pre_nor = bowl.accessor(
        pre_gltf, pre_binary, pre_prim["attributes"]["NORMAL"])
    more = more_bulge_disp(pre_pos, pre_nor)
    if len(more) < len(pos):
        more = np.vstack(
            [more, more_bulge_disp(pos[len(more):],
                                   nor[len(more):])])
    disp = disp + more
    moved = np.linalg.norm(disp, axis=1)
    if moved.max() > 0.015:
        raise SystemExit("displacement too large, wrong refs")

    new = pos - disp
    old_delta = bowl.accessor(
        gltf, binary, prim["targets"][morph_i]["POSITION"])
    bowl.overwrite(
        gltf, binary, prim["attributes"]["POSITION"], new)
    indices = bowl.accessor(
        gltf, binary, prim["indices"]).astype(int).reshape(-1, 3)
    new_nor = bowl.recompute_normals(new, indices)
    bowl.overwrite(
        gltf, binary, prim["attributes"]["NORMAL"], new_nor)
    morph_verts = bowl.append_sparse_morph(
        gltf, binary, old_delta + disp,
        prim["targets"][morph_i]["POSITION"])
    binary = bowl.compact_binary(gltf, binary)
    extras["bustBowl"] = {
        **extras["bustBowl"],
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
    }
    del extras["bustBowlMidBulge"]
    extras["bustBowlMidBulgeReverted"] = {
        "furtherBulgeReverted": True,
        "sideFillKept": bool(
            extras.get("bustBowlMidMoreSideFill")),
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "valleyBeforeZ": valley_before,
        "valleyAfterZ": centreline_z(new, new_nor, CY),
        "apexBefore": [before[-1], before[1]],
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"bowl mid bulge reverted "
          f"{extras['bustBowlMidBulgeReverted']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
