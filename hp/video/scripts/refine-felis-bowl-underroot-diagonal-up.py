#!/usr/bin/env python3
"""Raise the under-bust root again, including its
diagonal lower sides.

2026-12-23 user follow-up: "shift the root under the
bust up a little; the diagonal lower sides too." The
root had already been lifted 6mm in the downward
sector (restore-felis-bowl-valley-more-underroot.py),
then tucked inside the bulge and densified, so this
is a smaller second lift: up to 4mm at the bottom of
the root ring and up to 3.2mm on the diagonal lower
outer / inner sectors, fading smoothly into the
slope, the chest wall below and the side wall. The
apex, valley floor, upper root and abdomen stay put,
and the lift depends on |x| only, so left/right
symmetry is structural.

Only front / side-facing Skin vertices in the bust
band move, so the back, armpit and shoulder seams
stay put. The bustOriginal morph is rewritten as
(old delta - displacement), so the outfit-worn shape
is unchanged. Normals are recomputed weld-averaged.

Run once after densify-felis-torso-shoulder.py (and
the yaeba inward move); extras flag guards reruns.
Usage: python3 refine-felis-bowl-underroot-diagonal-up.py <glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)

CX, CY = 0.038, 0.843
RX, RY_TOP, RY_BOTTOM = 0.0435, 0.047, 0.043
LIFT_BOTTOM = 0.004
LIFT_DIAGONAL = 0.0032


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


def diagonal_root_y(pos, nor):
    """Lowest y of the diagonal lower outer surface
    (|x| 0.058-0.080, z above 0.070)."""
    m = ((np.abs(pos[:, 0]) > 0.058)
         & (np.abs(pos[:, 0]) < 0.080)
         & (pos[:, 1] > 0.76) & (pos[:, 1] < CY)
         & (pos[:, 2] > 0.070) & (nor[:, 2] > 0))
    return round(float(pos[m, 1].min()), 4) if m.any() else None


def centreline_z(pos, nor, y):
    m = ((np.abs(pos[:, 0]) < 0.003)
         & (np.abs(pos[:, 1] - y) < 0.006) & (nor[:, 2] > 0.2))
    return round(float(pos[m, 2].max()), 4) if m.any() else None


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowlUnderRootDiagonalUp"):
        raise SystemExit("already applied")
    if not extras.get("torsoShoulderDensified"):
        raise SystemExit(
            "run densify-felis-torso-shoulder.py first")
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
    diag_before = diagonal_root_y(pos, nor)
    valley_before = centreline_z(pos, nor, CY)

    # Front surface full; diagonal side wall (outward
    # normal, shallow z) partial so the lift reaches
    # the side root without dragging the torso seam.
    front = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    side = (bowl.smoothstep(0.35, 0.75,
                            np.abs(nor[:, 0])
                            * np.sign(pos[:, 0] * nor[:, 0]))
            * bowl.smoothstep(0.005, 0.025, pos[:, 2]))
    gate = np.maximum(front, 0.85 * side)
    gate *= ((np.abs(pos[:, 0]) < 0.09)
             & (pos[:, 1] > 0.75) & (pos[:, 1] < 0.875))

    r, dx, dy = ellipse(pos)
    rr = np.maximum(r, 1e-6)
    down = np.clip(-dy / rr, 0.0, 1.0)
    outward = np.clip(dx / rr, 0.0, 1.0)
    inward = np.clip(-dx / rr, 0.0, 1.0)
    bottom = bowl.smoothstep(0.45, 0.95, down)
    diagonal = (bowl.smoothstep(0.25, 0.75, down)
                * bowl.smoothstep(0.30, 0.80,
                                  np.maximum(outward, inward)))
    amp = np.maximum(LIFT_BOTTOM * bottom,
                     LIFT_DIAGONAL * diagonal)
    ring = np.exp(-(((r - 1.0) / 0.36) ** 2))
    lift = amp * ring * gate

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
    extras["bustBowlUnderRootDiagonalUp"] = {
        "liftBottomMm": round(LIFT_BOTTOM * 1000, 1),
        "liftDiagonalMm": round(LIFT_DIAGONAL * 1000, 1),
        "underRootYBefore": root_before,
        "underRootYAfter": under_root_y(new, new_nor),
        "diagonalRootYBefore": diag_before,
        "diagonalRootYAfter": diagonal_root_y(new, new_nor),
        "valleyBeforeZ": valley_before,
        "valleyAfterZ": centreline_z(new, new_nor, CY),
        "apexBefore": [before[-1], before[1]],
        "apexAfter": [bowl.apex(new, -1), bowl.apex(new, 1)],
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print("bowl under-root + diagonal up "
          f"{extras['bustBowlUnderRootDiagonalUp']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
