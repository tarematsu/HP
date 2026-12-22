"""Raise the under-bust root of the bowl bust a little.

2026-12-23 user follow-up to refine-felis-bowl-root-
restore.py: "move the root under the bust up a little."
The lower footprint edge (where the bowl meets the
chest wall underneath, y about 0.800 at the lobe
centreline) is lifted by up to 6mm. The lift peaks
on the root ring (ellipse r=1) in the downward
sector and fades toward the apex, toward the sides,
and down the chest wall below, so the apex, valley
floor, upper root and abdomen stay put and the
under-slope simply becomes a little shorter and
higher, like the bust sitting slightly higher.

Only front-facing Skin vertices move (same gate as
make-felis-bowl-bust.py), so armpit / shoulder seam
vertices stay put. Displacement is +y only and
depends on |x|, so left/right symmetry is structural.
The bustOriginal morph is rewritten as
(old delta - displacement), so the outfit-worn shape
is unchanged. Normals are recomputed weld-averaged.

Run once on felis-base.glb after
refine-felis-bowl-root-restore.py; extras flag guards
reruns.
Usage: python3 refine-felis-bowl-underroot-up.py <glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)

CX, CY = 0.035, 0.843
RX, RY_TOP, RY_BOTTOM = 0.041, 0.047, 0.043
LIFT = 0.006


def ellipse(pos):
    dx = (np.abs(pos[:, 0]) - CX) / RX
    ry = np.where(pos[:, 1] >= CY, RY_TOP, RY_BOTTOM)
    dy = (pos[:, 1] - CY) / ry
    return np.sqrt(dx * dx + dy * dy), dx, dy


def under_root_y(pos, nor):
    """Lowest y where the lobe centreline surface has
    clearly left the chest wall (z above 0.090)."""
    m = ((np.abs(np.abs(pos[:, 0]) - CX) < 0.006)
         & (pos[:, 1] > 0.76) & (pos[:, 1] < CY)
         & (pos[:, 2] > 0.090) & (nor[:, 2] > 0))
    return round(float(pos[m, 1].min()), 4) if m.any() else None


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowlUnderRootUp"):
        raise SystemExit("already applied")
    if not extras.get("bustBowlRootRestore"):
        raise SystemExit(
            "run refine-felis-bowl-root-restore.py first")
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
    root_before = under_root_y(pos, nor)

    gate = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    gate *= np.abs(pos[:, 0]) < 0.09

    r, dx, dy = ellipse(pos)
    # Downward sector only: 1 straight below the lobe
    # centre, fading to 0 at the sides and above.
    down = np.clip(-dy / np.maximum(r, 1e-6), 0.0, 1.0)
    sector = bowl.smoothstep(0.25, 0.80, down)
    # Peak on the root ring, fading toward the apex
    # and down the chest wall below the root.
    ring = np.exp(-(((r - 1.0) / 0.38) ** 2))
    lift = LIFT * sector * ring * gate

    new = pos.copy()
    new[:, 1] += lift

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
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
    }
    extras["bustBowlUnderRootUp"] = {
        "liftMm": round(LIFT * 1000, 1),
        "underRootYBefore": root_before,
        "underRootYAfter": under_root_y(new, new_nor),
        "apexBefore": [before[-1], before[1]],
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"bowl under-root up {extras['bustBowlUnderRootUp']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
