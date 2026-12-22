#!/usr/bin/env python3
"""Fair the inner bust slopes a little more.

2026-12-23 user follow-up: "smooth it a little
more, especially the inner side of the bust",
without ruining the approved bowl shape.

The previous pass protected the whole dome
interior, so the medial slope where each bowl
turns into the shallow valley kept most of its
faceting. This pass puts the strongest weighted
Taubin fairing on that inner slope (medial half
of each lobe, ellipse r about 0.5-1.05), with a
lighter repeat over the other edited joins.
The apex core (r < 0.38), the valley centreline,
and the outer dome stay at weight 0, so apex
height, valley depth and the round front are
preserved structurally. Displacement is capped
at 1.3mm. Normals and AO vertex colours are
faired with the same mask. bustOriginal is
rewritten by the displacement so the outfit-worn
shape is unchanged. Extras flag guards reruns.
Usage: python3 smooth-felis-inner-bust-more.py <glb>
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

ITERS = 44
CAP = 0.0013


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("innerBustSmoothedMore"):
        raise SystemExit("already applied")
    if not extras.get("editedJoinsSmoothed"):
        raise SystemExit(
            "run smooth-felis-edited-joins.py first")
    skin = next(m for m in gltf["meshes"] if m.get("name") == "Skin")
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    prim = skin["primitives"][0]
    pos = bowl.accessor(gltf, binary, prim["attributes"]["POSITION"])
    color = bowl.accessor(gltf, binary, prim["attributes"]["COLOR_0"])
    idx = bowl.accessor(gltf, binary, prim["indices"]) \
        .astype(int).reshape(-1, 3)
    delta = bowl.accessor(
        gltf, binary, prim["targets"][morph_i]["POSITION"])

    # Weld coincident verts so seams fair as one surface.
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
    # Current bowl: centres x +-0.038, rx 43.5mm, cy 0.844.
    r = np.sqrt(((ax - 0.038) / 0.0435) ** 2
                + ((y - 0.844) / 0.045) ** 2)
    zone = ((y > 0.70) & (y < 0.995) & (ax < 0.175)
            & (z > -0.09) & (z < 0.13))
    join = (((ax > 0.03) & (ax < 0.11) & (y > 0.75) & (y < 0.92)
             & (z < 0.095))
            | ((ax > 0.045) & (ax < 0.15) & (y > 0.84) & (y < 0.97))
            | ((ax < 0.07) & (y > 0.91) & (y < 0.995))
            | ((ax < 0.10) & (y > 0.70) & (y < 0.80)))
    # Light repeat over the other edited joins.
    weight = np.where(join & zone, 0.28, 0.0)
    # Strongest on the medial slope of each bowl:
    # inside the lobe centre, ellipse r peaking on
    # the turn into the valley, fading toward the
    # apex core, the root ring, and top/bottom.
    inner = ((ax > 0.0025) & (ax < 0.040)
             & (y > 0.775) & (y < 0.915) & (z > 0.052))
    inner_weight = (bowl.smoothstep(0.34, 0.56, r)
                    * (1 - bowl.smoothstep(1.02, 1.28, r))
                    * bowl.smoothstep(0.0025, 0.009, ax)
                    * (1 - bowl.smoothstep(0.034, 0.040, ax))
                    * bowl.smoothstep(0.775, 0.805, y)
                    * (1 - bowl.smoothstep(0.885, 0.915, y)))
    weight = np.maximum(
        weight, np.where(inner, inner_weight, 0.0))
    # Protect the approved bowl: apex core, valley
    # centreline and outer dome never move.
    dome = (r < 0.38) & (z > 0.082)
    outer_dome = ((ax >= 0.038) & (r < 0.78)
                  & (z > 0.082))
    valley = (ax < 0.0025) & (y > 0.79) & (y < 0.90) & (z > 0.05)
    front = (z > 0.082) & (y > 0.78) & (y < 0.91) & (ax < 0.09)
    weight = np.where(
        front & (ax >= 0.040),
        weight * bowl.smoothstep(0.78, 1.12, r), weight)
    weight[dome | outer_dome | valley] = 0.0
    weight *= (bowl.smoothstep(0.70, 0.745, y)
               * (1 - bowl.smoothstep(0.982, 0.995, y))
               * (1 - bowl.smoothstep(0.16, 0.175, ax)))

    def apex(p, sign):
        m = ((np.sign(rep[:, 0]) == sign) & (y > 0.80) & (y < 0.89)
             & (ax > 0.015) & (ax < 0.065))
        return round(float(p[m][:, 2].max()), 4)

    def valley_z(p):
        m = (ax < 0.004) & (y > 0.82) & (y < 0.87)
        return round(float(p[m][:, 2].max()), 4)

    inner_mask = inner & (weight > 0.35)
    join_mask = inner_mask
    stats_before = lap_stats(rep, join_mask)
    apex_before = [apex(rep, s) for s in (-1, 1)]
    valley_before = valley_z(rep)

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

    # Smooth the AO vertex colours with the same mask.
    rep_color = np.zeros((len(key), color.shape[1]))
    np.add.at(rep_color, wid, color)
    rep_color /= cnt[:, None]
    smooth_color = rep_color.copy()
    for _ in range(10):
        smooth_color = smooth_color + 0.35 * weight[:, None] \
            * (neighbour_avg(smooth_color) - smooth_color)

    vert_disp = disp[wid]
    new_pos = pos + vert_disp
    # Rewrite the morph only where the fairing moved a
    # vertex over 0.3mm; below that the outfit shape
    # error stays sub-millimetre and the sparse morph
    # does not balloon.
    big = np.linalg.norm(vert_disp, axis=1) > 0.0003
    delta = delta - np.where(big[:, None], vert_disp, 0.0)
    normals = bowl.recompute_normals(new_pos, idx)
    # Fair the shading normals over the same mask: the
    # panel interpolates vertex normals, so normal
    # noise at the joins reads as bumps even where the
    # surface itself is already fair. Dome protected
    # by the same weight.
    rep_nor = np.zeros((len(key), 3))
    np.add.at(rep_nor, wid, normals)
    rep_nor /= cnt[:, None]
    rep_nor /= np.maximum(
        np.linalg.norm(rep_nor, axis=1, keepdims=True), 1e-9)
    nor_before = lap_stats(rep_nor, join_mask)
    smooth_nor = rep_nor.copy()
    for _ in range(14):
        smooth_nor = smooth_nor + 0.5 * weight[:, None] \
            * (neighbour_avg(smooth_nor) - smooth_nor)
        smooth_nor /= np.maximum(
            np.linalg.norm(smooth_nor, axis=1, keepdims=True), 1e-9)
    normals = smooth_nor[wid]
    new_color = np.clip(np.round(smooth_color[wid]), 0, 255)

    prim["attributes"]["POSITION"] = densify.append_accessor(
        gltf, binary, new_pos, "<f4", "VEC3",
        reuse=prim["attributes"]["POSITION"])
    prim["attributes"]["NORMAL"] = densify.append_accessor(
        gltf, binary, normals, "<f4", "VEC3",
        reuse=prim["attributes"]["NORMAL"])
    prim["attributes"]["COLOR_0"] = densify.append_accessor(
        gltf, binary, new_color, "u1", "VEC3",
        reuse=prim["attributes"]["COLOR_0"], normalized=True)
    morph_verts = bowl.append_sparse_morph(
        gltf, binary, delta, prim["targets"][morph_i]["POSITION"])
    binary = bowl.compact_binary(gltf, binary)

    disp_mm = np.linalg.norm(disp, axis=1) * 1000
    extras["innerBustSmoothedMore"] = {
        "iters": ITERS,
        "capMm": CAP * 1000,
        "innerVerts": int(inner_mask.sum()),
        "innerLapBefore": stats_before,
        "innerLapAfter": lap_stats(smoothed, inner_mask),
        "innerDispMaxMm": round(
            float(disp_mm[inner_mask].max()), 3),
        "dispP90Mm": round(
            float(np.percentile(disp_mm[weight > 0], 90)), 2),
        "dispMaxMm": round(float(disp_mm.max()), 2),
        "domeDispMaxMm": round(float(disp_mm[dome].max()), 3),
        "apexBefore": apex_before,
        "apexAfter": [apex(smoothed, s) for s in (-1, 1)],
        "valleyBeforeZ": valley_before,
        "valleyAfterZ": valley_z(smoothed),
        "normalLapBefore": nor_before,
        "normalLapAfter": lap_stats(smooth_nor, join_mask),
        "boundaryAfter": densify.boundary_edges(new_pos, idx),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"smoothed {extras['innerBustSmoothedMore']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
