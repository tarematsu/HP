"""Restore the valley-more bowl, then raise its under-root.

2026-12-23 user follow-up, replying to the valley-more
comparison image (commit d7581497d, "a little more"):
"go back to this one, and on top of that shift the
root under the bust up."

Everything after d7581497d (mid bulge, root-footprint
restore, under-root lift on the narrowed footprint,
further bulge + side-wall fill, mid-bulge revert) is
dropped by starting again from that commit's GLB,
passed in as the reference. On top of the restored
shape the under-bust root ring is lifted up to 6mm in
the downward sector only (same profile as
refine-felis-bowl-underroot-up.py, but on the wider
valley-more footprint centre x+-0.038 / radius x
43.5mm), so the lower root sits a little higher and
the under-slope is a little shorter. Apex, valley
floor, upper root and abdomen stay put.

Only front-facing Skin vertices move (same gate as
make-felis-bowl-bust.py), so armpit / shoulder seam
vertices stay put. Displacement is +y only and depends
on |x|, so left/right symmetry is structural. The
bustOriginal morph is rewritten as
(old delta - displacement), so the outfit-worn shape
is unchanged. Normals are recomputed weld-averaged.

Usage: python3 restore-felis-bowl-valley-more-underroot.py \
    <glb> <reference-glb-from-d7581497d>
The reference must carry bustBowlValleyMore and none
of the later bust flags; that guards reruns and
restoring from the wrong version.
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
LIFT = 0.006
LATER_FLAGS = (
    "bustBowlMidBulge", "bustBowlRootRestore",
    "bustBowlUnderRootUp", "bustBowlMidMoreSideFill",
    "bustBowlMidBulgeReverted",
    "bustBowlValleyMoreRestoredUnderRoot",
)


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


def centreline_z(pos, nor, y):
    m = ((np.abs(pos[:, 0]) < 0.003)
         & (np.abs(pos[:, 1] - y) < 0.006) & (nor[:, 2] > 0.2))
    return round(float(pos[m, 2].max()), 4) if m.any() else None


def main():
    path, reference = sys.argv[1], sys.argv[2]
    gltf, binary = bowl.read_glb(reference)
    extras = gltf.setdefault("extras", {})
    if not extras.get("bustBowlValleyMore"):
        raise SystemExit(
            "reference is not the valley-more GLB "
            "(d7581497d)")
    later = [f for f in LATER_FLAGS if extras.get(f)]
    if later:
        raise SystemExit(
            f"reference already has later flags: {later}")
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
    valley_before = centreline_z(pos, nor, CY)

    gate = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    gate *= np.abs(pos[:, 0]) < 0.09

    r, dx, dy = ellipse(pos)
    down = np.clip(-dy / np.maximum(r, 1e-6), 0.0, 1.0)
    sector = bowl.smoothstep(0.25, 0.80, down)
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
    extras["bustBowlValleyMoreRestoredUnderRoot"] = {
        "restoredFrom": "d7581497d",
        "liftMm": round(LIFT * 1000, 1),
        "underRootYBefore": root_before,
        "underRootYAfter": under_root_y(new, new_nor),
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
    print("bowl valley-more restored + under-root up "
          f"{extras['bustBowlValleyMoreRestoredUnderRoot']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
