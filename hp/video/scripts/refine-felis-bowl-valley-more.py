"""Lower the valley and widen the bowl lobes a little more.

2026-12-23 user follow-up to refine-felis-bowl-valley.py:
"a little more" of the same direction. Centres move
+-0.0365 -> +-0.038 and x radius 42 -> 43.5mm (outer
edge |x| 0.0785 -> 0.0815), so the lobes bulge further
sideways. The medial taper narrows 14 -> 10mm and its
power drops 0.5 -> 0.42, so the inner slopes rise more
steeply from a centreline that stays on the chest-wall
base, filling the space from the sides without raising
the valley. A shallow 4mm centreline dip (6mm x /
35mm y Gaussian) keeps the valley floor itself at
collarbone level even though the walls rise sooner.
Apex height is unchanged.

Only front-facing Skin vertices move (same gate as
make-felis-bowl-bust.py), so armpit / shoulder seam
vertices stay put. The bustOriginal morph is rewritten
as (old delta - displacement), so the outfit-worn
shape is unchanged. Normals are recomputed
weld-averaged.

Run once on felis-base.glb after
refine-felis-bowl-valley.py; extras flag guards reruns.
Usage: python3 refine-felis-bowl-valley-more.py <glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)

OLD = dict(cx=0.0365, cy=0.843, rx=0.042, ry_top=0.047,
           ry_bottom=0.043)
NEW = dict(cx=0.038, cy=0.843, rx=0.0435, ry_top=0.047,
           ry_bottom=0.043)
HEIGHT = 0.041
MEDIAL_WIDTH = 0.010
MEDIAL_POWER = 0.42
VALLEY_DIP = 0.004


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


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowlValleyMore"):
        raise SystemExit("already applied")
    if not extras.get("bustBowlValley"):
        raise SystemExit("run refine-felis-bowl-valley.py first")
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
    collarbone_z = centreline_z(pos, nor, 0.88)

    # Front-facing gate: keep armpit/shoulder seam verts
    # (same xy, low z, side/back normals) untouched.
    gate = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    gate *= np.abs(pos[:, 0]) < 0.09

    # Remap x slightly outward so the lobes bulge
    # sideways; full strength inside, fading out past
    # the old footprint edge so nothing tears.
    r_old, _, _ = ellipse(pos, OLD)
    w_xy = (1.0 - bowl.smoothstep(0.85, 1.25, r_old)) * gate
    new = pos.copy()
    sign = np.sign(pos[:, 0])
    sign[sign == 0] = 1.0
    target_x = sign * (NEW["cx"] + (np.abs(pos[:, 0])
                                    - OLD["cx"])
                       * NEW["rx"] / OLD["rx"])
    new[:, 0] += (target_x - pos[:, 0]) * w_xy

    # Recompute the dome on the new footprint with the
    # medial taper: no dome height on the centreline,
    # full height from |x| 10mm outward.
    r, _dx, dy = ellipse(new, NEW)
    dome = np.zeros(len(pos))
    inside = r < 1.0
    dir_y = np.zeros(len(pos))
    dir_y[inside] = dy[inside] / np.maximum(r[inside], 1e-6)
    dome[inside] = HEIGHT * np.power(
        1.0 - r[inside] ** 2,
        bowl.EXPONENT + 0.28 * dir_y[inside])
    medial = np.power(
        bowl.smoothstep(0.0, MEDIAL_WIDTH, np.abs(new[:, 0])),
        MEDIAL_POWER)
    dome *= medial
    dip = VALLEY_DIP * np.exp(
        -((new[:, 0] / 0.006) ** 2)
        - (((new[:, 1] - NEW["cy"]) / 0.035) ** 2))
    target_z = bowl.chest_base(new) + dome - dip
    # Fade the z remap out at the outer edge: widening
    # the footprint otherwise drags isolated side-seam
    # vertices tens of mm forward into a spike. The x
    # remap above still carries the sideways bulge.
    lateral = 1.0 - bowl.smoothstep(
        0.066, 0.078, np.abs(new[:, 0]))
    w_z = (1.0 - bowl.smoothstep(1.0, 1.30, r)) * gate * lateral
    new[:, 2] = pos[:, 2] + (target_z - pos[:, 2]) * w_z

    disp = new - pos
    moved = np.linalg.norm(disp, axis=1)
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
    extras["bustBowlValleyMore"] = {
        "from": {"centre": [OLD["cx"], OLD["cy"]],
                 "radii": [OLD["rx"], OLD["ry_top"],
                           OLD["ry_bottom"]]},
        "to": {"centre": [NEW["cx"], NEW["cy"]],
               "radii": [NEW["rx"], NEW["ry_top"],
                         NEW["ry_bottom"]]},
        "medialTaperMm": round(MEDIAL_WIDTH * 1000),
        "medialPower": MEDIAL_POWER,
        "valleyDipMm": round(VALLEY_DIP * 1000),
        "valleyBeforeZ": valley_before,
        "valleyAfterZ": centreline_z(new, new_nor, NEW["cy"]),
        "collarboneCentreZ": collarbone_z,
        "apexBefore": [before[-1], before[1]],
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"bowl valley more {extras['bustBowlValleyMore']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
