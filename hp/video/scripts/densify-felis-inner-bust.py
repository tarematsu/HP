#!/usr/bin/env python3
"""Densify + fair the inner bust slopes further.

2026-12-23 user follow-up: "fair the inner side
even more; adding vertices would probably help",
without ruining the approved bowl shape.

Measured before: inner-slope edges median 6.2mm /
p90 8.4mm, versus the shoulder shell at median
3.6mm. The medial slope is still the coarsest
surface on the torso, so faceting survives any
amount of smoothing at the current density.

Fix: split every edge over 5mm whose midpoint lies
on the inner slope / valley turn (ellipse r
0.32-1.22 around each lobe centre, |x| < 43mm),
two rounds, attributes / skin weights / the
bustOriginal morph interpolated (reusing the
torso densifier's subdivision). Then weighted
Taubin fairing strongest on the medial slope,
apex core, valley centreline and outer dome at
weight 0, displacement capped at 1.0mm, normals
and AO faired with the same mask. bustOriginal is
rewritten by the fairing displacement so the
outfit-worn shape is unchanged. Extras flag
guards reruns.
Usage: python3 densify-felis-inner-bust.py <glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np


def load(name, filename):
    spec = importlib.util.spec_from_file_location(
        name, Path(__file__).with_name(filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


bowl = load("bowl", "make-felis-bowl-bust.py")
densify = load("densify", "densify-felis-torso-shoulder.py")

EDGE_MAX = 0.005
ROUNDS = 2
ITERS = 60
CAP = 0.0010


def ellipse_r(ax, y):
    return np.sqrt(((ax - 0.038) / 0.0435) ** 2
                   + ((y - 0.844) / 0.045) ** 2)


def in_inner(p):
    ax, y, z = abs(p[0]), p[1], p[2]
    r = float(ellipse_r(ax, y))
    return (ax < 0.043 and 0.765 < y < 0.925
            and z > 0.048 and 0.32 < r < 1.22)


def welded(pos, idx):
    key, wid = {}, np.empty(len(pos), int)
    for i, p in enumerate(pos):
        wid[i] = key.setdefault(tuple(np.round(p, 5)), len(key))
    rep = np.zeros((len(key), 3))
    cnt = np.zeros(len(key))
    np.add.at(rep, wid, pos)
    np.add.at(cnt, wid, 1)
    rep /= cnt[:, None]
    seen, edges = set(), []
    for t in idx:
        w = [wid[i] for i in t]
        for a, c in ((w[0], w[1]), (w[1], w[2]), (w[2], w[0])):
            if a != c and (a, c) not in seen:
                seen.add((a, c))
                seen.add((c, a))
                edges.append((a, c))
                edges.append((c, a))
    edges = np.array(edges)
    deg = np.zeros(len(key))
    np.add.at(deg, edges[:, 0], 1)
    return wid, rep, cnt, edges, deg


def inner_edge_stats(pos, idx):
    _, rep, _, edges, _ = welded(pos, idx)
    uniq = edges[::2]
    mid = (rep[uniq[:, 0]] + rep[uniq[:, 1]]) / 2
    length = np.linalg.norm(
        rep[uniq[:, 0]] - rep[uniq[:, 1]], axis=1) * 1000
    mask = np.array([in_inner(p) for p in mid])
    l = length[mask]
    return {"edges": int(mask.sum()),
            "medianMm": round(float(np.median(l)), 2),
            "p90Mm": round(float(np.percentile(l, 90)), 2),
            "maxMm": round(float(l.max()), 2),
            "over5": int((l > 5).sum())}


def subdivide_round(attrs, idx, delta):
    """Torso densifier subdivision, gentler midpoint lift.

    The stock lift (up to 2.2mm) shallows the valley
    by over 1mm here; cap it at 0.6mm so densifying
    does not reshape the approved bowl.
    """
    pos, nor = attrs["POSITION"], attrs["NORMAL"]
    weld, wid = {}, np.empty(len(pos), int)
    for i, p in enumerate(pos):
        wid[i] = weld.setdefault(tuple(np.round(p, 5)), len(weld))
    mid_of = {}
    extra = {k: [] for k in attrs}
    extra_delta = []

    def midpoint(a, c):
        key = tuple(sorted((wid[a], wid[c])))
        if key in mid_of:
            return mid_of[key]
        p = (pos[a] + pos[c]) / 2
        n = (nor[a] + nor[c]) / 2
        nl = np.linalg.norm(n)
        n = n / nl if nl else np.array([0.0, 0.0, 1.0])
        edge_len = np.linalg.norm(pos[a] - pos[c])
        diverge = 1.0 - float(np.dot(nor[a], nor[c])
                              / max(np.linalg.norm(nor[a])
                                    * np.linalg.norm(nor[c]), 1e-9))
        p = p + n * min(0.0006, 0.35 * (
            0.10 * edge_len * max(diverge, 0.0)
            + 0.012 * edge_len))
        vals = {k: (attrs[k][a] + attrs[k][c]) / 2 for k in attrs}
        vals["POSITION"] = p
        vals["NORMAL"] = n
        if "JOINTS_0" in vals:
            vals["JOINTS_0"], vals["WEIGHTS_0"] = \
                densify.merge_skin(attrs, a, c)
        for k in attrs:
            extra[k].append(vals[k])
        extra_delta.append((delta[a] + delta[c]) / 2)
        mid_of[key] = len(pos) + len(extra_delta) - 1
        return mid_of[key]

    split = set()
    for t in idx:
        for a, c in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            mid = (pos[a] + pos[c]) / 2
            if (np.linalg.norm(pos[a] - pos[c]) > EDGE_MAX
                    and in_inner(mid)):
                split.add(tuple(sorted((wid[a], wid[c]))))

    def is_split(a, c):
        return tuple(sorted((wid[a], wid[c]))) in split

    new_idx = []
    for t in idx:
        a, b_, c = (int(v) for v in t)
        ab, bc, ca = is_split(a, b_), is_split(b_, c), is_split(c, a)
        n = ab + bc + ca
        if n == 0:
            new_idx.append([a, b_, c])
        elif n == 3:
            mab, mbc, mca = midpoint(a, b_), midpoint(b_, c), \
                midpoint(c, a)
            new_idx += [[a, mab, mca], [mab, b_, mbc],
                        [mca, mbc, c], [mab, mbc, mca]]
        elif n == 1:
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
    added = len(extra_delta)
    full = {}
    for k in attrs:
        full[k] = np.vstack([attrs[k], np.array(extra[k])]) \
            if added else attrs[k]
    full_delta = np.vstack([delta, np.array(extra_delta)]) \
        if added else delta
    return full, np.array(new_idx, int), full_delta, added


def apex_valley(pos):
    ax, y = np.abs(pos[:, 0]), pos[:, 1]
    apex = []
    for sign in (-1, 1):
        m = ((np.sign(pos[:, 0]) == sign) & (y > 0.80)
             & (y < 0.89) & (ax > 0.015) & (ax < 0.065))
        apex.append(round(float(pos[m][:, 2].max()), 4))
    m = (ax < 0.002) & (y > 0.82) & (y < 0.87)
    return apex, round(float(pos[m][:, 2].max()), 4)


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("innerBustDensified"):
        raise SystemExit("already applied")
    if not extras.get("innerBustSmoothedMore"):
        raise SystemExit(
            "run smooth-felis-inner-bust-more.py first")
    skin = next(m for m in gltf["meshes"] if m.get("name") == "Skin")
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    prim = skin["primitives"][0]
    attrs = {k: bowl.accessor(gltf, binary, v)
             for k, v in prim["attributes"].items()}
    idx = bowl.accessor(gltf, binary, prim["indices"]) \
        .astype(int).reshape(-1, 3)
    delta = bowl.accessor(
        gltf, binary, prim["targets"][morph_i]["POSITION"])
    edges_before = inner_edge_stats(attrs["POSITION"], idx)
    apex_before, valley_before = apex_valley(attrs["POSITION"])
    verts_before, tris_before = len(attrs["POSITION"]), len(idx)
    boundary_before = densify.boundary_edges(attrs["POSITION"], idx)

    added_total = 0
    for _ in range(ROUNDS):
        attrs, idx, delta, added = subdivide_round(
            attrs, idx, delta)
        added_total += added
        if not added:
            break
    pos = attrs["POSITION"]
    attrs["NORMAL"] = bowl.recompute_normals(pos, idx)

    wid, rep, cnt, edges, deg = welded(pos, idx)

    def neighbour_avg(p):
        avg = np.zeros_like(p)
        np.add.at(avg, edges[:, 0], p[edges[:, 1]])
        return avg / np.maximum(deg, 1)[:, None]

    def lap_stats(p, mask):
        lap = np.linalg.norm(neighbour_avg(p) - p, axis=1) * 1000
        return {"medianMm": round(float(np.median(lap[mask])), 2),
                "p90Mm": round(float(np.percentile(lap[mask], 90)), 2),
                "maxMm": round(float(lap[mask].max()), 2)}

    ax, y, z = np.abs(rep[:, 0]), rep[:, 1], rep[:, 2]
    r = ellipse_r(ax, y)
    inner = ((ax > 0.0025) & (ax < 0.040)
             & (y > 0.775) & (y < 0.915) & (z > 0.052))
    weight = np.where(
        inner,
        bowl.smoothstep(0.34, 0.56, r)
        * (1 - bowl.smoothstep(1.02, 1.28, r))
        * bowl.smoothstep(0.0025, 0.009, ax)
        * (1 - bowl.smoothstep(0.034, 0.040, ax))
        * bowl.smoothstep(0.775, 0.805, y)
        * (1 - bowl.smoothstep(0.885, 0.915, y)),
        0.0)
    # Protect the approved bowl exactly as before.
    dome = (r < 0.38) & (z > 0.082)
    outer_dome = (ax >= 0.038) & (r < 0.78) & (z > 0.082)
    valley = (ax < 0.0025) & (y > 0.79) & (y < 0.90) & (z > 0.05)
    weight[dome | outer_dome | valley] = 0.0

    inner_mask = inner & (weight > 0.35)
    lap_before = lap_stats(rep, inner_mask)

    smoothed = rep.copy()
    for _ in range(ITERS):
        for lam in (0.42, -0.45):
            smoothed = smoothed + lam * weight[:, None] \
                * (neighbour_avg(smoothed) - smoothed)
    disp = smoothed - rep
    norm = np.linalg.norm(disp, axis=1)
    over = norm > CAP
    disp[over] *= (CAP / norm[over])[:, None]
    smoothed = rep + disp

    color = attrs["COLOR_0"]
    rep_color = np.zeros((len(cnt), color.shape[1]))
    np.add.at(rep_color, wid, color)
    rep_color /= cnt[:, None]
    smooth_color = rep_color.copy()
    for _ in range(10):
        smooth_color = smooth_color + 0.35 * weight[:, None] \
            * (neighbour_avg(smooth_color) - smooth_color)

    vert_disp = disp[wid]
    new_pos = pos + vert_disp
    big = np.linalg.norm(vert_disp, axis=1) > 0.0003
    delta = delta - np.where(big[:, None], vert_disp, 0.0)

    normals = bowl.recompute_normals(new_pos, idx)
    rep_nor = np.zeros((len(cnt), 3))
    np.add.at(rep_nor, wid, normals)
    rep_nor /= cnt[:, None]
    rep_nor /= np.maximum(
        np.linalg.norm(rep_nor, axis=1, keepdims=True), 1e-9)
    nor_before = lap_stats(rep_nor, inner_mask)
    smooth_nor = rep_nor.copy()
    for _ in range(16):
        smooth_nor = smooth_nor + 0.5 * weight[:, None] \
            * (neighbour_avg(smooth_nor) - smooth_nor)
        smooth_nor /= np.maximum(
            np.linalg.norm(smooth_nor, axis=1, keepdims=True), 1e-9)

    attrs["POSITION"] = new_pos
    attrs["NORMAL"] = smooth_nor[wid]
    attrs["COLOR_0"] = np.clip(
        np.round(smooth_color[wid]), 0, 255)
    if "WEIGHTS_0" in attrs:
        attrs["WEIGHTS_0"] = np.clip(
            np.round(attrs["WEIGHTS_0"]), 0, 255)
    types = {"POSITION": ("<f4", "VEC3", False),
             "NORMAL": ("<f4", "VEC3", False),
             "TEXCOORD_0": ("<f4", "VEC2", False),
             "COLOR_0": ("u1", "VEC3", True),
             "JOINTS_0": ("u1", "VEC4", False),
             "WEIGHTS_0": ("u1", "VEC4", True)}
    for k, (dt, at, norm_flag) in types.items():
        if k in attrs:
            prim["attributes"][k] = densify.append_accessor(
                gltf, binary, attrs[k], dt, at,
                reuse=prim["attributes"][k], normalized=norm_flag)
    idx_dtype = "<u4" if len(new_pos) > 65535 else "<u2"
    prim["indices"] = densify.append_accessor(
        gltf, binary, idx.reshape(-1), idx_dtype, "SCALAR",
        reuse=prim["indices"])
    morph_verts = bowl.append_sparse_morph(
        gltf, binary, delta, prim["targets"][morph_i]["POSITION"])
    binary = bowl.compact_binary(gltf, binary)

    apex_after, valley_after = apex_valley(new_pos)
    disp_mm = np.linalg.norm(disp, axis=1) * 1000
    extras["innerBustDensified"] = {
        "edgeMaxMm": EDGE_MAX * 1000,
        "rounds": ROUNDS,
        "iters": ITERS,
        "capMm": CAP * 1000,
        "addedVerts": int(added_total),
        "vertsBefore": int(verts_before),
        "vertsAfter": int(len(new_pos)),
        "trisBefore": int(tris_before),
        "trisAfter": int(len(idx)),
        "innerEdgesBefore": edges_before,
        "innerEdgesAfter": inner_edge_stats(new_pos, idx),
        "innerVerts": int(inner_mask.sum()),
        "innerLapBefore": lap_before,
        "innerLapAfter": lap_stats(smoothed, inner_mask),
        "normalLapBefore": nor_before,
        "normalLapAfter": lap_stats(smooth_nor, inner_mask),
        "dispMaxMm": round(float(disp_mm.max()), 2),
        "domeDispMaxMm": round(float(disp_mm[dome].max()), 3),
        "apexBefore": apex_before,
        "apexAfter": apex_after,
        "valleyBeforeZ": valley_before,
        "valleyAfterZ": valley_after,
        "boundaryBefore": int(boundary_before),
        "boundaryAfter": int(densify.boundary_edges(new_pos, idx)),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"densified {extras['innerBustDensified']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
