#!/usr/bin/env python3
"""Round the bowl bust as seen from the front.

2026-12-23 user feedback: the bowl shape is good; make
each lobe look round from the front and let it come out
a little more to the sides. The old footprint was a tall
oval (x radius 37mm, y radii 54/47mm, so 74 x 101mm).
This remaps the front vertices onto a near-circular
footprint (centre x +-0.035, y 0.843; radii x 41mm,
y 47mm above / 43mm below, so 82 x 90mm) and recomputes
the analytic dome height on the new footprint. The outer
edge moves from |x| 0.070 to about 0.076, the top root
drops from y 0.898 to about 0.890, and the underside
stays near y 0.800, so the frontal outline reads round
instead of tall while the side profile keeps its height
(dome height 40 -> 41mm compensates the chest-wall base
being lower at the wider centre, apex z stays ~0.112).

Only front-facing Skin vertices move (same gate as
make-felis-bowl-bust.py), so armpit / shoulder seam
vertices stay put and the strip between stretches.
The bustOriginal morph is rewritten as (old delta -
displacement), so the outfit-worn shape is unchanged.
Normals are recomputed weld-averaged.

Run once on felis-base.glb after make-felis-bowl-bust.py;
extras flag guards reruns.
Usage: python3 refine-felis-bowl-round.py <glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)

OLD = dict(cx=0.033, cy=0.844, rx=0.037, ry_top=0.054,
           ry_bottom=0.047)
NEW = dict(cx=0.035, cy=0.843, rx=0.041, ry_top=0.047,
           ry_bottom=0.043)
HEIGHT = 0.041


def ellipse(pos, p):
    dx = (np.abs(pos[:, 0]) - p["cx"]) / p["rx"]
    ry = np.where(pos[:, 1] >= p["cy"], p["ry_top"],
                  p["ry_bottom"])
    dy = (pos[:, 1] - p["cy"]) / ry
    return np.sqrt(dx * dx + dy * dy), dx, dy


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowlRounded"):
        raise SystemExit("already applied")
    if not extras.get("bustBowl"):
        raise SystemExit("run make-felis-bowl-bust.py first")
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

    # Front-facing gate: keep armpit/shoulder seam verts
    # (same xy, low z, side/back normals) untouched.
    gate = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    gate *= np.abs(pos[:, 0]) < 0.09

    # Remap xy from the tall oval onto the rounder, wider
    # footprint; full strength inside, fading out past
    # the old footprint edge so nothing tears.
    r_old, _, _ = ellipse(pos, OLD)
    w_xy = (1.0 - bowl.smoothstep(0.85, 1.25, r_old)) * gate
    new = pos.copy()
    sign = np.sign(pos[:, 0])
    sign[sign == 0] = 1.0
    target_x = sign * (NEW["cx"] + (np.abs(pos[:, 0])
                                    - OLD["cx"])
                       * NEW["rx"] / OLD["rx"])
    ry_ratio = np.where(
        pos[:, 1] >= OLD["cy"],
        NEW["ry_top"] / OLD["ry_top"],
        NEW["ry_bottom"] / OLD["ry_bottom"])
    target_y = NEW["cy"] + (pos[:, 1] - OLD["cy"]) * ry_ratio
    new[:, 0] += (target_x - pos[:, 0]) * w_xy
    new[:, 1] += (target_y - pos[:, 1]) * w_xy

    # Recompute the dome height on the new footprint.
    r, _dx, dy = ellipse(new, NEW)
    dome = np.zeros(len(pos))
    inside = r < 1.0
    dir_y = np.zeros(len(pos))
    dir_y[inside] = dy[inside] / np.maximum(r[inside], 1e-6)
    dome[inside] = HEIGHT * np.power(
        1.0 - r[inside] ** 2,
        bowl.EXPONENT + 0.28 * dir_y[inside])
    target_z = bowl.chest_base(new) + dome
    w_z = (1.0 - bowl.smoothstep(1.0, 1.30, r)) * gate
    new[:, 2] = pos[:, 2] + (target_z - pos[:, 2]) * w_z

    disp = new - pos
    moved = np.linalg.norm(disp, axis=1)
    old_delta = bowl.accessor(
        gltf, binary, prim["targets"][morph_i]["POSITION"])
    bowl.overwrite(
        gltf, binary, prim["attributes"]["POSITION"], new)
    indices = bowl.accessor(
        gltf, binary, prim["indices"]).astype(int).reshape(-1, 3)
    bowl.overwrite(
        gltf, binary, prim["attributes"]["NORMAL"],
        bowl.recompute_normals(new, indices))
    morph_verts = bowl.append_sparse_morph(
        gltf, binary, old_delta - disp,
        prim["targets"][morph_i]["POSITION"])
    binary = bowl.compact_binary(gltf, binary)
    extras["bustBowl"] = {
        **extras["bustBowl"],
        "centre": [NEW["cx"], NEW["cy"]],
        "radii": [NEW["rx"], NEW["ry_top"], NEW["ry_bottom"]],
        "heightMm": round(HEIGHT * 1000),
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
    }
    extras["bustBowlRounded"] = {
        "from": {"centre": [OLD["cx"], OLD["cy"]],
                 "radii": [OLD["rx"], OLD["ry_top"],
                           OLD["ry_bottom"]]},
        "to": {"centre": [NEW["cx"], NEW["cy"]],
               "radii": [NEW["rx"], NEW["ry_top"],
                         NEW["ry_bottom"]]},
        "footprintMm": [round(2 * NEW["rx"] * 1000),
                        round((NEW["ry_top"]
                               + NEW["ry_bottom"]) * 1000)],
        "apexBefore": [before[-1], before[1]],
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"bowl rounded {extras['bustBowlRounded']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
