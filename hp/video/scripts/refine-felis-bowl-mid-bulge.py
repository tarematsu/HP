"""Bulge the bowl bust midway between root and apex.

2026-12-23 user follow-up to refine-felis-bowl-valley-
more.py: "still not enough; do not bulge the root,
bulge around the middle from root to apex." The
footprint, valley floor and apex therefore stay put.
A radial band peaking at ellipse r=0.55 (zero at the
apex neighbourhood and zero from r=0.92 outward, i.e.
the root ring) pushes the mid slope forward up to
5.5mm (capped below the apex height so the tip stays
the highest point and no donut ring forms) and
expands the mid contour radially up to 3.8mm, so the
inner slope fills toward the centre,
the outer contour comes out, and the top/bottom mid
slopes round out, without widening the root itself.
The forward push is tapered to zero on the centreline
so the valley floor keeps its chest-wall height.

Only front-facing Skin vertices move (same gate as
make-felis-bowl-bust.py), so armpit / shoulder seam
vertices stay put. The bustOriginal morph is rewritten
as (old delta - displacement), so the outfit-worn
shape is unchanged. Normals are recomputed
weld-averaged.

Run once on felis-base.glb after
refine-felis-bowl-valley-more.py; extras flag guards
reruns.
Usage: python3 refine-felis-bowl-mid-bulge.py <glb>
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
PEAK_R = 0.55
FORWARD = 0.0055
RADIAL = 0.0038


def ellipse(pos):
    dx = (np.abs(pos[:, 0]) - CX) / RX
    ry = np.where(pos[:, 1] >= CY, RY_TOP, RY_BOTTOM)
    dy = (pos[:, 1] - CY) / ry
    return np.sqrt(dx * dx + dy * dy), dx, dy


def centreline_z(pos, nor, y):
    m = ((np.abs(pos[:, 0]) < 0.003)
         & (np.abs(pos[:, 1] - y) < 0.006) & (nor[:, 2] > 0.2))
    return round(float(pos[m, 2].max()), 4) if m.any() else None


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowlMidBulge"):
        raise SystemExit("already applied")
    if not extras.get("bustBowlValleyMore"):
        raise SystemExit(
            "run refine-felis-bowl-valley-more.py first")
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
    valley_before = centreline_z(pos, nor, CY)

    gate = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    gate *= np.abs(pos[:, 0]) < 0.09

    r, dx, dy = ellipse(pos)
    # Mid band: Gaussian around r=0.55, hard-faded to
    # zero at the apex and at the root ring (r>=0.92).
    band = np.exp(-(((r - PEAK_R) / 0.23) ** 2))
    band *= bowl.smoothstep(0.04, 0.22, r)
    band *= 1.0 - bowl.smoothstep(0.80, 0.92, r)
    band *= gate

    new = pos.copy()
    # Radial contour expansion in the xy plane.
    length = np.maximum(np.sqrt(dx * dx + dy * dy), 1e-6)
    sign = np.sign(pos[:, 0])
    sign[sign == 0] = 1.0
    new[:, 0] += sign * (dx / length) * RADIAL * band
    new[:, 1] += (dy / length) * RADIAL * band
    # Forward fullness, tapered off on the centreline
    # so the valley floor does not rise.
    medial = np.sqrt(
        bowl.smoothstep(0.0, 0.010, np.abs(pos[:, 0])))
    apex_z = max(before[-1][2], before[1][2])
    ceiling = (apex_z - 0.0008
               - 0.004 * bowl.smoothstep(0.50, 0.90, r))
    dz = np.minimum(FORWARD * band * medial,
                    np.maximum(0.0, ceiling - pos[:, 2]))
    new[:, 2] += dz

    disp = new - pos
    moved = np.linalg.norm(disp, axis=1)
    root_moved = moved[r >= 0.92]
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
    extras["bustBowlMidBulge"] = {
        "peakR": PEAK_R,
        "forwardMm": round(FORWARD * 1000, 1),
        "radialMm": round(RADIAL * 1000, 1),
        "rootMaxMoveMm": round(
            float(root_moved.max()) * 1000, 2)
        if len(root_moved) else 0,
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
    print(f"bowl mid bulge {extras['bustBowlMidBulge']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
