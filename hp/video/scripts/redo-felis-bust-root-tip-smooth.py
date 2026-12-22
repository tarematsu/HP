#!/usr/bin/env python3
"""Redo bust smoothing: root-to-tip only.

2026-12-23 user feedback on polish-felis-bust-shape.py:
"that smoothing is a failure; smooth only the part from
the root of the bust to the tip."

The failed pass smoothed the whole front chest
(collarbone -> apex -> underbust), filled both slopes,
pulled the apex back and lifted the underbust AO. This
redo instead:

1. Restores the Skin geometry / colours / bustOriginal
   morph from a pre-polish reference GLB (the GLB at
   commit b03b9ee2e, before polish-felis-bust-shape.py),
2. reapplies the later symmetrize / point / widen pass
   (symmetrize-point-widen-bust.py functions, unchanged),
3. applies a narrow masked Taubin smoothing only on each
   lobe, along the root-to-tip surface: an elliptical
   mask around each apex centre, front-facing verts only,
   fading out before the collarbone, sternum, sides and
   underbust, and tapering to zero at the apex itself so
   the single pointed tip stays. No slope fill, no apex
   pull-back, no AO change.
4. Rewrites bustOriginal as (reference delta - total
   displacement) so the outfit-worn shape is unchanged.

Usage: python3 redo-felis-bust-root-tip-smooth.py \
    <felis-base.glb> <pre-polish-reference.glb>
Run once; the extras flag guards reruns.
"""
import importlib.util
import json
import os
import struct
import sys

import numpy as np

ITERATIONS = 12
LAMBDA = 0.30
MU = -0.32
APEX_X = 0.047
APEX_Y = 0.845

DT = {5126: "f4", 5123: "u2", 5125: "u4", 5121: "u1"}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def load_symmetrize():
    here = os.path.dirname(os.path.abspath(__file__))
    spec = importlib.util.spec_from_file_location(
        "symmetrize_point_widen_bust",
        os.path.join(here, "symmetrize-point-widen-bust.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def write_glb(path, gltf, binary):
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    return total


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    n = NC[acc["type"]]
    if "bufferView" not in acc:
        out = np.zeros((acc["count"], n), np.float64)
        sp = acc["sparse"]
        iv = gltf["bufferViews"][sp["indices"]["bufferView"]]
        idx = np.frombuffer(
            binary, dtype=DT[sp["indices"]["componentType"]],
            count=sp["count"], offset=iv.get("byteOffset", 0))
        vv = gltf["bufferViews"][sp["values"]["bufferView"]]
        vals = np.frombuffer(
            binary, dtype=DT[acc["componentType"]],
            count=sp["count"] * n,
            offset=vv.get("byteOffset", 0)).reshape(-1, n)
        out[idx] = vals
        return out
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return np.frombuffer(
        binary, dtype=DT[acc["componentType"]],
        count=acc["count"] * n, offset=start,
    ).reshape(-1, n).astype(np.float64)


def overwrite(gltf, binary, index, rows, dtype=np.float32):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    raw = np.asarray(rows, dtype).tobytes()
    if len(raw) > view["byteLength"]:
        raise SystemExit("overwrite exceeds bufferView")
    binary[start:start + len(raw)] = raw
    if dtype == np.float32:
        acc["min"] = [float(v) for v in np.min(rows, axis=0)]
        acc["max"] = [float(v) for v in np.max(rows, axis=0)]


def smoothstep(a, b, v):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def skin_prim(gltf):
    skin = next(m for m in gltf["meshes"] if m.get("name") == "Skin")
    return skin, skin["primitives"][0]


def root_tip_mask(pos, normals):
    """Weight only on each lobe's root-to-tip surface.

    Elliptical distance from the apex centre in xy; the
    mask peaks on the slope between the lobe root and the
    tip, fades to zero outside the lobe (collarbone,
    sternum, sides, underbust untouched) and tapers at
    the apex so the pointed tip is preserved.
    """
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    r = np.sqrt(((np.abs(x) - APEX_X) / 0.040) ** 2
                + ((y - APEX_Y) / 0.048) ** 2)
    lobe = 1.0 - smoothstep(0.85, 1.25, r)
    tip_taper = smoothstep(0.15, 0.45, r)
    front = smoothstep(0.015, 0.045, z) * (
        0.35 + 0.65 * smoothstep(-0.3, 0.3, normals[:, 2]))
    weight = lobe * tip_taper * front
    inside = (y > 0.76) & (y < 0.93) & (np.abs(x) < 0.10) & (z > 0.0)
    return np.where(inside, weight, 0.0)


def smooth_root_tip(pos, normals, indices):
    weight = root_tip_mask(pos, normals)
    # Weld groups so UV-seam duplicates move together.
    ids = {}
    group = np.empty(len(pos), int)
    for i, p in enumerate(pos):
        group[i] = ids.setdefault(tuple(np.round(p, 5)), len(ids))
    count = len(ids)

    def average(rows):
        sums = np.zeros((count, rows.shape[1]))
        np.add.at(sums, group, rows)
        sizes = np.bincount(group, minlength=count)
        return (sums / sizes[:, None])[group]

    src = np.concatenate([indices[:, 0], indices[:, 1], indices[:, 2],
                          indices[:, 0], indices[:, 1], indices[:, 2]])
    dst = np.concatenate([indices[:, 1], indices[:, 2], indices[:, 0],
                          indices[:, 2], indices[:, 0], indices[:, 1]])
    degree = np.bincount(src, minlength=len(pos)).astype(float)
    degree[degree == 0] = 1.0
    out = pos.copy()
    for _ in range(ITERATIONS):
        for coeff in (LAMBDA, MU):
            sums = np.zeros_like(out)
            np.add.at(sums, src, out[dst])
            avg = sums / degree[:, None]
            out = out + (avg - out) * (coeff * weight)[:, None]
            out = average(out)
    return out, weight


def main():
    path, ref_path = sys.argv[1], sys.argv[2]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustRootTipSmoothed"):
        raise SystemExit("already applied")
    if not extras.get("bustShapeSmoothed"):
        raise SystemExit("expected the failed whole-chest "
                         "smoothing to be present")
    ref_gltf, ref_binary = read_glb(ref_path)
    if ref_gltf.get("extras", {}).get("bustShapeSmoothed"):
        raise SystemExit("reference already has the failed smoothing")

    skin, prim = skin_prim(gltf)
    _, ref_prim = skin_prim(ref_gltf)
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")

    ref_pos = accessor(ref_gltf, ref_binary,
                       ref_prim["attributes"]["POSITION"])
    ref_colors = accessor(ref_gltf, ref_binary,
                          ref_prim["attributes"]["COLOR_0"])
    ref_delta = accessor(ref_gltf, ref_binary,
                         ref_prim["targets"][morph_i]["POSITION"])
    indices = accessor(gltf, binary, prim["indices"]).astype(int) \
        .reshape(-1, 3)
    if len(ref_pos) != gltf["accessors"][
            prim["attributes"]["POSITION"]]["count"]:
        raise SystemExit("reference vertex count mismatch")

    # Reapply symmetrize/point/widen on the restored shape,
    # then smooth only root-to-tip.
    sym = load_symmetrize()
    before = sym.apex_stats(ref_pos)
    sym_pos, matched = sym.symmetrize(ref_pos)
    pointed = sym.widen_and_point(sym_pos)
    normals0 = sym.recompute_normals(pointed, indices)
    shaped, weight = smooth_root_tip(pointed, normals0, indices)
    disp = shaped - ref_pos

    overwrite(gltf, binary, prim["attributes"]["POSITION"], shaped)
    overwrite(gltf, binary, prim["attributes"]["NORMAL"],
              sym.recompute_normals(shaped, indices))
    # Restore pre-polish colours (undo the AO lift).
    overwrite(gltf, binary, prim["attributes"]["COLOR_0"],
              np.clip(np.rint(ref_colors), 0, 255).astype(np.uint8),
              np.uint8)
    acc, moved = sym.append_sparse_morph(
        gltf, binary, ref_delta - disp,
        prim["targets"][morph_i]["POSITION"])
    prim["targets"][morph_i]["POSITION"] = acc

    after = sym.apex_stats(shaped)
    extras.pop("bustShapeSmoothed", None)
    extras["bustSymmetrizedPointedWidened"] = {
        "mirrorMatched": matched, "before": before, "after": after,
        "morphVerts": moved,
    }
    moved_mm = np.linalg.norm(shaped - pointed, axis=1) * 1000
    extras["bustRootTipSmoothed"] = {
        "iterations": ITERATIONS,
        "lambda": LAMBDA,
        "mu": MU,
        "scope": "root-to-tip only",
        "wholeChestSmoothingReverted": True,
        "maskedVerts": int((weight > 0.05).sum()),
        "maxDispMm": round(float(moved_mm.max()), 2),
        "apexZBefore": round(float(pointed[:, 2].max()), 4),
        "apexZAfter": round(float(shaped[:, 2].max()), 4),
    }
    binary = sym.compact_binary(gltf, binary)
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = write_glb(path, gltf, binary)
    print(f"root-tip smoothed {extras['bustRootTipSmoothed']}")
    print(f"sym before {before} after {after}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
