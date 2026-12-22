"""Restore the bust root footprint, keeping the mid bulge.

2026-12-23 user follow-up: if the root was bulged, put
it back. The valley / valley-more steps widened the
root footprint sideways (centres +-0.035 -> +-0.038,
x radius 41 -> 43.5mm, outer edge |x| 0.076 -> 0.0815)
to fill the valley from the sides; the mid-bulge step
then added the fullness midway between root and tip
without moving the root ring. This step restores the
outer root to the rounded-bowl footprint: x is remapped
back toward centres +-0.035 / radius 41mm, but only
with a weight that is full at the outer root ring
(ellipse r -> 1, dx > 0) and zero at mid-radius
(r <= 0.55), on the inner slope, and at the tip, so
the mid bulge, the filled valley, and the apex are
maintained exactly. No z is recomputed -- the dome and
mid-bulge surface is carried along, only the root
silhouette narrows back.

Only front-facing Skin vertices move (same gate as
make-felis-bowl-bust.py, plus a front-facing-normal
requirement so side-seam vertices are not dragged).
The bustOriginal morph is rewritten as (old delta -
displacement), so the outfit-worn shape is unchanged.
Normals are recomputed weld-averaged.

Run once on felis-base.glb after
refine-felis-bowl-mid-bulge.py; extras flag guards
reruns.
Usage: python3 refine-felis-bowl-root-restore.py <glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)

OLD = dict(cx=0.038, cy=0.843, rx=0.0435, ry_top=0.047,
           ry_bottom=0.043)
NEW = dict(cx=0.035, cy=0.843, rx=0.041, ry_top=0.047,
           ry_bottom=0.043)


def ellipse(pos, p):
    dx = (np.abs(pos[:, 0]) - p["cx"]) / p["rx"]
    ry = np.where(pos[:, 1] >= p["cy"], p["ry_top"],
                  p["ry_bottom"])
    dy = (pos[:, 1] - p["cy"]) / ry
    return np.sqrt(dx * dx + dy * dy), dx, dy


def centreline_z(pos, nor, y):
    """Highest front-facing z near the centreline at y."""
    m = ((np.abs(pos[:, 0]) < 0.003)
         & (np.abs(pos[:, 1] - y) < 0.006) & (nor[:, 2] > 0.2))
    return round(float(pos[m, 2].max()), 4) if m.any() else None


def outer_width(pos, z_min):
    """Front silhouette width above a z threshold in the
    bust band; used to show the root narrows while the
    mid-height contour is maintained."""
    m = ((pos[:, 2] > z_min) & (pos[:, 1] > 0.79)
         & (pos[:, 1] < 0.90))
    return round(float(np.abs(pos[m, 0]).max()) * 2, 4)


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowlRootRestore"):
        raise SystemExit("already applied")
    if not extras.get("bustBowlMidBulge"):
        raise SystemExit(
            "run refine-felis-bowl-mid-bulge.py first")
    skin = next(m for m in gltf["meshes"]
                if m.get("name") == "Skin")
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    prim = skin["primitives"][0]
    pos = bowl.accessor(
        gltf, binary, prim["attributes"]["POSITION"])
    nor = bowl.accessor(
        gltf, binary, prim["attributes"]["NORMAL"])
    before = {s: bowl.apex(pos, s) for s in (-1, 1)}
    valley_before = centreline_z(pos, nor, NEW["cy"])
    width_before = {z: outer_width(pos, z)
                    for z in (0.08, 0.09, 0.10)}

    # Front-facing gate: keep armpit/shoulder seam verts
    # (same xy, low z, side/back normals) untouched.
    gate = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    gate *= np.abs(pos[:, 0]) < 0.09
    gate *= bowl.smoothstep(-0.05, 0.30, nor[:, 2])

    # Root-only weight: full at the outer root ring,
    # zero at mid-radius (mid bulge maintained), on the
    # inner slope (filled valley maintained), and past
    # the old footprint edge (nothing tears).
    r_old, dx_old, _ = ellipse(pos, OLD)
    w = (bowl.smoothstep(0.55, 0.95, r_old)
         * (1.0 - bowl.smoothstep(1.05, 1.30, r_old))
         * bowl.smoothstep(-0.10, 0.40, dx_old)
         * gate)
    new = pos.copy()
    sign = np.sign(pos[:, 0])
    sign[sign == 0] = 1.0
    target_x = sign * (NEW["cx"] + (np.abs(pos[:, 0])
                                    - OLD["cx"])
                       * NEW["rx"] / OLD["rx"])
    new[:, 0] += (target_x - pos[:, 0]) * w

    disp = new - pos
    moved = np.linalg.norm(disp, axis=1)
    # Mid-ring check: vertices near r=0.55 must not move.
    mid = np.abs(r_old - 0.55) < 0.05
    mid_max_mm = round(float(moved[mid].max()) * 1000, 2) \
        if mid.any() else None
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
        gltf, binary, old_delta - disp,
        prim["targets"][morph_i]["POSITION"])
    binary = bowl.compact_binary(gltf, binary)
    extras["bustBowl"] = {
        **extras["bustBowl"],
        "centre": [NEW["cx"], NEW["cy"]],
        "radii": [NEW["rx"], NEW["ry_top"], NEW["ry_bottom"]],
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
    }
    extras["bustBowlRootRestore"] = {
        "from": {"centre": [OLD["cx"], OLD["cy"]],
                 "radii": [OLD["rx"], OLD["ry_top"],
                           OLD["ry_bottom"]]},
        "to": {"centre": [NEW["cx"], NEW["cy"]],
               "radii": [NEW["rx"], NEW["ry_top"],
                         NEW["ry_bottom"]]},
        "rootOuterBefore": round(OLD["cx"] + OLD["rx"], 4),
        "rootOuterAfter": round(NEW["cx"] + NEW["rx"], 4),
        "midRingMaxMoveMm": mid_max_mm,
        "widthBefore": width_before,
        "widthAfter": {z: outer_width(new, z)
                       for z in (0.08, 0.09, 0.10)},
        "valleyBeforeZ": valley_before,
        "valleyAfterZ": centreline_z(new, new_nor, NEW["cy"]),
        "apexBefore": [before[-1], before[1]],
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"bowl root-restore {extras['bustBowlRootRestore']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
