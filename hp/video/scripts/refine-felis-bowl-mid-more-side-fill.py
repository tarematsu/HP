#!/usr/bin/env python3
"""Bulge the bowl bust further and fill its sparse side wall.

2026-12-23 user follow-up: "bulge further; fill the
holed-looking side part by adding vertices." The mid
band from refine-felis-bowl-mid-bulge.py is applied
once more (forward +4.0mm, radial +3.0mm, root ring
r>=0.92 still unmoved, valley floor still tapered
off) and the apex neighbourhood rises +2.5mm so the
mid slope can come forward without forming a donut.

The "hole" at the side is topology, not a boundary
(welded boundary edges are 0): the side wall between
the dome edge and the torso side is made of a few
35-42mm-edge triangles, which read as a flat dark
facet / opening once the dome bulges out. Every long
edge (>16mm) whose midpoint sits on that side wall
(|x| 0.052-0.088, y 0.785-0.89, z -0.01-0.07) is
split, triangles are re-triangulated around the new
midpoints (1/2/3 split edges), and each midpoint is
pushed out along the interpolated normal plus a
little sideways, so the added vertices round the
wall instead of lying in the old flat facet. All
attributes (uv / colour / joints / weights) and the
bustOriginal morph delta are interpolated, so the
outfit-worn shape stays unchanged.

Run once after refine-felis-bowl-underroot-up.py
(ellipse matches the restored root footprint);
extras flag guards reruns.
Usage: python3 refine-felis-bowl-mid-more-side-fill.py <glb>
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
PEAK_R = 0.55
FORWARD = 0.0040
RADIAL = 0.0030
APEX_LIFT = 0.0
EDGE_MIN = 0.016


def ellipse(pos):
    dx = (np.abs(pos[:, 0]) - CX) / RX
    ry = np.where(pos[:, 1] >= CY, RY_TOP, RY_BOTTOM)
    dy = (pos[:, 1] - CY) / ry
    return np.sqrt(dx * dx + dy * dy), dx, dy


def centreline_z(pos, nor, y):
    m = ((np.abs(pos[:, 0]) < 0.003)
         & (np.abs(pos[:, 1] - y) < 0.006) & (nor[:, 2] > 0.2))
    return round(float(pos[m, 2].max()), 4) if m.any() else None


def boundary_edges(pos, idx):
    key, wid = {}, np.empty(len(pos), int)
    for i, p in enumerate(pos):
        k = tuple(np.round(p, 5))
        wid[i] = key.setdefault(k, len(key))
    from collections import Counter
    edges = Counter()
    for t in idx:
        w = [wid[i] for i in t]
        for a, c in ((w[0], w[1]), (w[1], w[2]), (w[2], w[0])):
            edges[tuple(sorted((a, c)))] += 1
    return sum(1 for c in edges.values() if c == 1)


def append_accessor(gltf, binary, rows, dtype, atype, reuse=None,
                    normalized=False):
    while len(binary) % 4:
        binary.append(0)
    off = len(binary)
    raw = np.asarray(rows, dtype).tobytes()
    binary.extend(raw)
    gltf["bufferViews"].append(
        {"buffer": 0, "byteOffset": off, "byteLength": len(raw)})
    acc = {"bufferView": len(gltf["bufferViews"]) - 1,
           "componentType": {np.dtype("<f4"): 5126,
                             np.dtype("<u4"): 5125,
                             np.dtype("<u2"): 5123,
                             np.dtype("u1"): 5121}[np.dtype(dtype)],
           "count": len(rows), "type": atype}
    if normalized:
        acc["normalized"] = True
    if np.dtype(dtype) == np.dtype("<f4"):
        arr = np.asarray(rows, np.float64)
        acc["min"] = [float(v) for v in arr.min(axis=0)]
        acc["max"] = [float(v) for v in arr.max(axis=0)]
    if reuse is None:
        gltf["accessors"].append(acc)
        return len(gltf["accessors"]) - 1
    gltf["accessors"][reuse] = acc
    return reuse


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowlMidMoreSideFill"):
        raise SystemExit("already applied")
    if not extras.get("bustBowlMidBulge"):
        raise SystemExit("run refine-felis-bowl-mid-bulge.py first")
    skin = next(m for m in gltf["meshes"] if m.get("name") == "Skin")
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    prim = skin["primitives"][0]
    attrs = {k: bowl.accessor(gltf, binary, v)
             for k, v in prim["attributes"].items()}
    pos, nor = attrs["POSITION"], attrs["NORMAL"]
    idx = bowl.accessor(gltf, binary, prim["indices"]) \
        .astype(int).reshape(-1, 3)
    old_delta = bowl.accessor(
        gltf, binary, prim["targets"][morph_i]["POSITION"])
    before = {s: bowl.apex(pos, s) for s in (-1, 1)}
    valley_before = centreline_z(pos, nor, CY)
    boundary_before = boundary_edges(pos, idx)

    # --- further mid bulge (root ring untouched) ---
    gate = np.maximum(
        bowl.smoothstep(0.030, 0.050, pos[:, 2]),
        bowl.smoothstep(0.25, 0.55, nor[:, 2])
        * bowl.smoothstep(0.015, 0.035, pos[:, 2]))
    gate *= np.abs(pos[:, 0]) < 0.09
    r, dx, dy = ellipse(pos)
    band = np.exp(-(((r - PEAK_R) / 0.23) ** 2))
    band *= bowl.smoothstep(0.04, 0.22, r)
    band *= 1.0 - bowl.smoothstep(0.80, 0.92, r)
    band *= gate
    medial = np.sqrt(bowl.smoothstep(0.0, 0.010, np.abs(pos[:, 0])))
    new = pos.copy()
    length = np.maximum(np.sqrt(dx * dx + dy * dy), 1e-6)
    sign = np.sign(pos[:, 0])
    sign[sign == 0] = 1.0
    medial_x = np.sqrt(bowl.smoothstep(0.0, 0.012, np.abs(pos[:, 0])))
    new[:, 0] += sign * (dx / length) * RADIAL * band * medial_x
    new[:, 1] += (dy / length) * RADIAL * band
    apex_z = max(before[-1][2], before[1][2])
    ceiling = (apex_z + APEX_LIFT - 0.0008
               - 0.004 * bowl.smoothstep(0.50, 0.90, r))
    dz = np.minimum(FORWARD * band * medial,
                    np.maximum(0.0, ceiling - pos[:, 2]))
    # Apex neighbourhood lift so the tip stays highest.
    lift = (APEX_LIFT * (1.0 - bowl.smoothstep(0.10, 0.38, r))
            * gate * medial)
    new[:, 2] += np.maximum(dz, lift)
    disp = new - pos
    morph_delta = old_delta - disp

    # --- split long side-wall edges, add vertices ---
    def side_wall(p):
        return (0.052 < abs(p[0]) < 0.088 and 0.785 < p[1] < 0.890
                and -0.01 < p[2] < 0.070)

    # Welded-position key so seam duplicates share a midpoint.
    weld = {}
    wid = np.empty(len(new), int)
    for i, p in enumerate(new):
        wid[i] = weld.setdefault(tuple(np.round(p, 5)), len(weld))
    mid_of = {}          # (wid_a, wid_b) -> new vertex index
    extra = {k: [] for k in attrs}
    extra_delta = []

    def midpoint(a, c):
        key = tuple(sorted((wid[a], wid[c])))
        if key in mid_of:
            return mid_of[key]
        # Representative corners for this welded edge.
        p = (new[a] + new[c]) / 2
        n = (nor[a] + nor[c]) / 2
        nl = np.linalg.norm(n)
        n = n / nl if nl else np.array([np.sign(p[0]), 0, 0.0])
        edge_len = np.linalg.norm(new[a] - new[c])
        # Round the wall: push out of the old flat facet.
        push = min(0.0035, 0.09 * edge_len)
        p = p + n * push
        p[0] += np.sign(p[0]) * 0.0012
        vals = {k: (attrs[k][a] + attrs[k][c]) / 2 for k in attrs}
        vals["POSITION"] = p
        vals["NORMAL"] = n
        if "WEIGHTS_0" in vals:
            w = np.clip(vals["WEIGHTS_0"], 0, None)
            vals["WEIGHTS_0"] = w / w.sum() if w.sum() else w
        if "JOINTS_0" in vals:
            # Keep the heavier corner's joints.
            src = a if attrs["WEIGHTS_0"][a].max() >= \
                attrs["WEIGHTS_0"][c].max() else c
            vals["JOINTS_0"] = attrs["JOINTS_0"][src]
            w = attrs["WEIGHTS_0"][src]
            vals["WEIGHTS_0"] = w / w.sum() if w.sum() else w
        for k in attrs:
            extra[k].append(vals[k])
        extra_delta.append((morph_delta[a] + morph_delta[c]) / 2)
        mid_of[key] = len(new) + len(extra_delta) - 1
        return mid_of[key]

    split_edges = set()
    for t in idx:
        for a, c in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            mid = (new[a] + new[c]) / 2
            if (np.linalg.norm(new[a] - new[c]) > EDGE_MIN
                    and side_wall(mid)):
                split_edges.add(tuple(sorted((wid[a], wid[c]))))

    def is_split(a, c):
        return tuple(sorted((wid[a], wid[c]))) in split_edges

    new_idx = []
    for t in idx:
        a, b_, c = (int(v) for v in t)
        ab, bc, ca = is_split(a, b_), is_split(b_, c), is_split(c, a)
        n_split = ab + bc + ca
        if n_split == 0:
            new_idx.append([a, b_, c])
        elif n_split == 3:
            mab, mbc, mca = midpoint(a, b_), midpoint(b_, c), \
                midpoint(c, a)
            new_idx += [[a, mab, mca], [mab, b_, mbc],
                        [mca, mbc, c], [mab, mbc, mca]]
        elif n_split == 1:
            # Rotate so the split edge is (a, b).
            for _ in range(3):
                if is_split(a, b_):
                    break
                a, b_, c = b_, c, a
            mab = midpoint(a, b_)
            new_idx += [[a, mab, c], [mab, b_, c]]
        else:
            # Rotate so the unsplit edge is (c, a).
            for _ in range(3):
                if not is_split(c, a):
                    break
                a, b_, c = b_, c, a
            mab, mbc = midpoint(a, b_), midpoint(b_, c)
            new_idx += [[a, mab, c], [mab, b_, mbc], [mab, mbc, c]]
    new_idx = np.array(new_idx, int)
    added = len(extra_delta)

    full = {}
    for k in attrs:
        full[k] = np.vstack([attrs[k], np.array(extra[k])]) \
            if added else attrs[k]
    full["POSITION"] = np.vstack([new, np.array(extra["POSITION"])]) \
        if added else new
    full_delta = np.vstack([morph_delta, np.array(extra_delta)]) \
        if added else morph_delta
    # Smooth the sawtooth side-wall strip (alternating z along y
    # read as a jagged crack from the side): Laplacian over welded
    # adjacency, mask boundary held, morph delta compensated.
    fp = full["POSITION"]
    weld2, wid2 = {}, np.empty(len(fp), int)
    for i, q in enumerate(fp):
        wid2[i] = weld2.setdefault(tuple(np.round(q, 5)), len(weld2))
    adj = [set() for _ in range(len(weld2))]
    for t in new_idx:
        w = [wid2[i] for i in t]
        for a, c in ((w[0], w[1]), (w[1], w[2]), (w[2], w[0])):
            adj[a].add(c)
            adj[c].add(a)
    rep = np.zeros((len(weld2), 3))
    cnt = np.zeros(len(weld2))
    np.add.at(rep, wid2, fp)
    np.add.at(cnt, wid2, 1)
    rep /= cnt[:, None]
    mask = ((np.abs(rep[:, 0]) > 0.058) & (np.abs(rep[:, 0]) < 0.086)
            & (rep[:, 1] > 0.790) & (rep[:, 1] < 0.885)
            & (rep[:, 2] > -0.005) & (rep[:, 2] < 0.045))
    smoothed = rep.copy()
    for _ in range(10):
        nxt = smoothed.copy()
        for i in np.where(mask)[0]:
            if adj[i]:
                avg = smoothed[list(adj[i])].mean(axis=0)
                nxt[i] = smoothed[i] + 0.35 * (avg - smoothed[i])
        smoothed = nxt
    smooth_disp = (smoothed - rep)[wid2]
    full["POSITION"] = fp + smooth_disp
    full_delta = full_delta - smooth_disp
    full["NORMAL"] = bowl.recompute_normals(full["POSITION"], new_idx)

    # Keep the original compact encodings (colour / weights are
    # normalised u1 in the source; accessor() returns raw 0-255).
    if "WEIGHTS_0" in full:
        w = np.clip(np.round(full["WEIGHTS_0"]), 0, 255)
        full["WEIGHTS_0"] = w
    if "COLOR_0" in full:
        full["COLOR_0"] = np.clip(np.round(full["COLOR_0"]), 0, 255)
    types = {"POSITION": ("<f4", "VEC3", False),
             "NORMAL": ("<f4", "VEC3", False),
             "TEXCOORD_0": ("<f4", "VEC2", False),
             "COLOR_0": ("u1", "VEC3", True),
             "JOINTS_0": ("u1", "VEC4", False),
             "WEIGHTS_0": ("u1", "VEC4", True)}
    for k, (dt, at, norm) in types.items():
        if k in full:
            prim["attributes"][k] = append_accessor(
                gltf, binary, full[k], dt, at,
                reuse=prim["attributes"][k], normalized=norm)
    prim["indices"] = append_accessor(
        gltf, binary, new_idx.reshape(-1), "<u2", "SCALAR",
        reuse=prim["indices"])
    morph_verts = bowl.append_sparse_morph(
        gltf, binary, full_delta, prim["targets"][morph_i]["POSITION"])
    binary = bowl.compact_binary(gltf, binary)

    moved = np.linalg.norm(disp, axis=1)
    root_moved = moved[r >= 0.92]
    extras["bustBowl"] = {
        **extras["bustBowl"],
        "apexAfter": [bowl.apex(full["POSITION"], -1),
                      bowl.apex(full["POSITION"], 1)],
    }
    extras["bustBowlMidMoreSideFill"] = {
        "forwardMm": round(FORWARD * 1000, 1),
        "radialMm": round(RADIAL * 1000, 1),
        "apexLiftMm": round(APEX_LIFT * 1000, 1),
        "rootMaxMoveMm": round(float(root_moved.max()) * 1000, 2)
        if len(root_moved) else 0,
        "valleyBeforeZ": valley_before,
        "valleyAfterZ": centreline_z(new, nor, CY),
        "apexBefore": [before[-1], before[1]],
        "apexAfter": extras["bustBowl"]["apexAfter"],
        "addedVerts": int(added),
        "splitEdges": int(len(split_edges)),
        "trisBefore": int(len(idx)),
        "trisAfter": int(len(new_idx)),
        "boundaryBefore": int(boundary_before),
        "boundaryAfter": int(boundary_edges(full["POSITION"], new_idx)),
        "sideSmoothedVerts": int(mask.sum()),
        "sideSmoothMaxMm": round(
            float(np.linalg.norm(smooth_disp, axis=1).max()) * 1000, 1),
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"bowl mid more + side fill {extras['bustBowlMidMoreSideFill']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
