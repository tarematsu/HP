#!/usr/bin/env python3
"""Smooth the bust sides and tuck the root inside the bust.

2026-12-23 user follow-up: "fix the places that are
not smooth, like the sides; the root of the bust
should be inside (narrower than) the bust itself."
Work is done as a single batch (the user noted too
much parallel work just before).

Measured before at bust equator height: the root
reached |x| 0.0754 at chest-wall depth
(z 0.015-0.045) while the bulge itself reached
0.0768, so the root was barely inside the bust
silhouette. The root ring (ellipse r about 1.0,
outer/top/bottom sectors, faded out with depth z
so the bulge slope keeps its width; the medial
sector is left alone so the filled valley stays)
is pulled toward each lobe centre by up to 5.5mm
with a Gaussian falloff, so the bulge overhangs
its root on the side, top and underside. After:
root 0.0739, bulge 0.0770.

The side wall roughness came back when the
valley-more restore dropped the earlier side fill:
146 edges over 16mm (up to 41mm) made flat facets
between the dome edge and the torso side. Those
long side-wall edges are split with interpolated
attributes / morph delta, midpoints are pushed a
little out of the old facet, and the side strip
plus the root transition band are Taubin-smoothed
(no shrinkage) over welded adjacency. Apex and
valley floor stay put; bustOriginal is rewritten
so the outfit-worn shape is unchanged.

Run once after
restore-felis-bowl-valley-more-underroot.py;
extras flag guards reruns.
Usage: python3 refine-felis-bowl-side-root-in.py <glb>
"""
import importlib.util
import sys
from collections import Counter
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)

CX, CY = 0.038, 0.843
RX, RY_TOP, RY_BOTTOM = 0.0435, 0.047, 0.043
ROOT_IN = 0.0055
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


def width(pos, zlo, zhi):
    m = ((np.abs(pos[:, 0]) < 0.09) & (pos[:, 1] > 0.825)
         & (pos[:, 1] < 0.865) & (pos[:, 2] > zlo)
         & (pos[:, 2] < zhi))
    return round(float(np.abs(pos[m, 0]).max()), 4)


def boundary_edges(pos, idx):
    key, wid = {}, np.empty(len(pos), int)
    for i, p in enumerate(pos):
        wid[i] = key.setdefault(tuple(np.round(p, 5)), len(key))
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
    if extras.get("bustBowlSideSmoothRootIn"):
        raise SystemExit("already applied")
    if not extras.get("bustBowlValleyMoreRestoredUnderRoot"):
        raise SystemExit(
            "run restore-felis-bowl-valley-more-underroot.py first")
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
    root_w_before = width(pos, 0.01, 0.045)
    bulge_w_before = width(pos, 0.05, 0.075)

    # --- tuck the root ring inside the bulge ---
    r, dx, dy = ellipse(pos)
    ring = np.exp(-(((r - 1.0) / 0.30) ** 2))
    # Outer sector full, top/bottom partial, medial none
    # (the filled valley must not reopen).
    sector = bowl.smoothstep(-0.25, 0.55, dx / np.maximum(r, 1e-6))
    gate = ((np.abs(pos[:, 0]) < 0.09) & (pos[:, 1] > 0.78)
            & (pos[:, 1] < 0.91) & (pos[:, 2] > 0.0))
    # Root vs bulge is depth, not ellipse r: the widest
    # bulge vertex sits at r 0.94 but z 0.058, while the
    # root ring is at chest-wall depth. Fade the pull
    # out with z so only the root tucks in and the
    # bulge keeps its width (an undercut overhang).
    depth = 1.0 - bowl.smoothstep(0.040, 0.062, pos[:, 2])
    amount = ROOT_IN * ring * sector * gate * depth
    # Direction from lobe centre in xy, unit length.
    vx = np.abs(pos[:, 0]) - CX
    vy = pos[:, 1] - CY
    vl = np.maximum(np.hypot(vx, vy), 1e-6)
    sign = np.sign(pos[:, 0])
    sign[sign == 0] = 1.0
    new = pos.copy()
    new[:, 0] -= sign * (vx / vl) * amount
    new[:, 1] -= (vy / vl) * amount
    root_disp = new - pos
    morph_delta = old_delta - root_disp

    # --- split long side-wall edges, add vertices ---
    def side_wall(p):
        return (0.048 < abs(p[0]) < 0.086 and 0.785 < p[1] < 0.890
                and -0.01 < p[2] < 0.070)

    weld = {}
    wid = np.empty(len(new), int)
    for i, p in enumerate(new):
        wid[i] = weld.setdefault(tuple(np.round(p, 5)), len(weld))
    mid_of = {}
    extra = {k: [] for k in attrs}
    extra_delta = []

    def midpoint(a, c):
        key = tuple(sorted((wid[a], wid[c])))
        if key in mid_of:
            return mid_of[key]
        p = (new[a] + new[c]) / 2
        n = (nor[a] + nor[c]) / 2
        nl = np.linalg.norm(n)
        n = n / nl if nl else np.array([np.sign(p[0]), 0, 0.0])
        edge_len = np.linalg.norm(new[a] - new[c])
        # Round the wall out of the old flat facet, but
        # keep the root tucked: only a small sideways push.
        p = p + n * min(0.0025, 0.07 * edge_len)
        p[0] += np.sign(p[0]) * 0.0004
        vals = {k: (attrs[k][a] + attrs[k][c]) / 2 for k in attrs}
        vals["POSITION"] = p
        vals["NORMAL"] = n
        if "JOINTS_0" in vals:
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
            for _ in range(3):
                if is_split(a, b_):
                    break
                a, b_, c = b_, c, a
            mab = midpoint(a, b_)
            new_idx += [[a, mab, c], [mab, b_, c]]
        else:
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

    # --- Taubin-smooth side strip + root transition ---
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
    rr, _rdx, _rdy = ellipse(rep)
    side_mask = ((np.abs(rep[:, 0]) > 0.052)
                 & (np.abs(rep[:, 0]) < 0.084)
                 & (rep[:, 1] > 0.790) & (rep[:, 1] < 0.885)
                 & (rep[:, 2] > -0.005) & (rep[:, 2] < 0.050))
    # Root transition only, below bulge depth: smoothing
    # the bulge slope itself shrank the bulge width.
    root_mask = ((rr > 0.85) & (rr < 1.28)
                 & (np.abs(rep[:, 0]) > 0.020)
                 & (np.abs(rep[:, 0]) < 0.086)
                 & (rep[:, 1] > 0.785) & (rep[:, 1] < 0.905)
                 & (rep[:, 2] > 0.015) & (rep[:, 2] < 0.055))
    smoothed = rep.copy()
    for mask, iters in ((side_mask, 10), (root_mask, 4)):
        for _ in range(iters):
            for lam in (0.28, -0.30):
                nxt = smoothed.copy()
                for i in np.where(mask)[0]:
                    if adj[i]:
                        avg = smoothed[list(adj[i])].mean(axis=0)
                        nxt[i] = smoothed[i] + lam * (avg - smoothed[i])
                smoothed = nxt
    # Smoothing a concave undercut pulls it back out
    # toward the wider neighbours; clamp outward x
    # movement at root depth so the tuck survives.
    outward = np.abs(smoothed[:, 0]) - np.abs(rep[:, 0])
    clamp = ((rep[:, 2] < 0.05) & (np.abs(rep[:, 0]) > 0.05)
             & (outward > 0.0005))
    smoothed[clamp, 0] = np.sign(rep[clamp, 0]) * (
        np.abs(rep[clamp, 0]) + 0.0005)
    smooth_disp = (smoothed - rep)[wid2]
    full["POSITION"] = fp + smooth_disp
    full_delta = full_delta - smooth_disp
    full["NORMAL"] = bowl.recompute_normals(full["POSITION"], new_idx)

    if "WEIGHTS_0" in full:
        full["WEIGHTS_0"] = np.clip(
            np.round(full["WEIGHTS_0"]), 0, 255)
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

    moved = np.linalg.norm(root_disp, axis=1)
    extras["bustBowl"] = {
        **extras["bustBowl"],
        "apexAfter": [bowl.apex(full["POSITION"], -1),
                      bowl.apex(full["POSITION"], 1)],
    }
    extras["bustBowlSideSmoothRootIn"] = {
        "rootInMm": round(ROOT_IN * 1000, 1),
        "rootWidthBefore": root_w_before,
        "rootWidthAfter": width(full["POSITION"], 0.01, 0.045),
        "bulgeWidthBefore": bulge_w_before,
        "bulgeWidthAfter": width(full["POSITION"], 0.05, 0.075),
        "valleyBeforeZ": valley_before,
        "valleyAfterZ": centreline_z(
            full["POSITION"], full["NORMAL"], CY),
        "apexBefore": [before[-1], before[1]],
        "apexAfter": extras["bustBowl"]["apexAfter"],
        "addedVerts": int(added),
        "splitEdges": int(len(split_edges)),
        "trisBefore": int(len(idx)),
        "trisAfter": int(len(new_idx)),
        "boundaryBefore": int(boundary_before),
        "boundaryAfter": int(boundary_edges(full["POSITION"], new_idx)),
        "sideSmoothedVerts": int(side_mask.sum()),
        "rootSmoothedVerts": int(root_mask.sum()),
        "smoothMaxMm": round(
            float(np.linalg.norm(smooth_disp, axis=1).max()) * 1000, 1),
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"bowl side smooth + root in "
          f"{extras['bustBowlSideSmoothRootIn']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
