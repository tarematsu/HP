#!/usr/bin/env python3
"""Uniform vertex density + smooth joins, torso/shoulder.

2026-12-23 user follow-up: "still a bit disordered;
the cause is probably too few vertices. Match the
vertices per area / vertex spacing of other places
and smooth it. Same for the shoulders. The joins
with the body look like they float, so smooth them."

Measured before (Skin primitive, edge lengths):
bust front median 9.8mm / p90 16.2, bust side
p90 12.5 max 45.8, abdomen front median 12.0,
neck median 8.8, while the shoulder shell (already
subdivided earlier) sits at median 3.3 / p90 6.5.
The torso is simply coarser than the parts joined
to it, so facets and the intersection grooves at
the shoulder / armpit / bust root read as disorder
and floating joins.

Fix: longest-edge subdivision in rounds for every
edge over 10mm whose midpoint lies in the
torso/shoulder band (y 0.74-0.995, |x| < 0.17:
bust, sides, armpits, shoulder caps, neck base,
upper abdomen), with attributes, skin weights
(merged, top 4) and the bustOriginal morph delta
interpolated, midpoints nudged out of the chord.
Then weighted Taubin smoothing over welded
adjacency: light over the whole band, stronger on
the join bands (shoulder junction, armpit, bust
root/side, neck base), apex and valley floor
protected so the bowl shape the user approved
does not move. bustOriginal is rewritten by the
smoothing displacement so the outfit-worn shape
is unchanged. Extras flag guards reruns.
Usage: python3 densify-felis-torso-shoulder.py <glb>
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

EDGE_MAX = 0.010
ROUNDS = 2


def in_band(p):
    return (0.74 < p[1] < 0.995 and abs(p[0]) < 0.17
            and -0.09 < p[2] < 0.13)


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


def edge_stats(pos, idx):
    key, wid = {}, np.empty(len(pos), int)
    for i, p in enumerate(pos):
        wid[i] = key.setdefault(tuple(np.round(p, 5)), len(key))
    rep = np.zeros((len(key), 3))
    cnt = np.zeros(len(key))
    np.add.at(rep, wid, pos)
    np.add.at(cnt, wid, 1)
    rep /= cnt[:, None]
    edges = set()
    for t in idx:
        w = [wid[i] for i in t]
        for a, c in ((w[0], w[1]), (w[1], w[2]), (w[2], w[0])):
            if a != c:
                edges.add(tuple(sorted((a, c))))
    e = np.array(list(edges))
    mid = (rep[e[:, 0]] + rep[e[:, 1]]) / 2
    length = np.linalg.norm(rep[e[:, 0]] - rep[e[:, 1]], axis=1)
    band = np.array([in_band(p) for p in mid])
    l = length[band] * 1000
    return {"bandEdges": int(band.sum()),
            "medianMm": round(float(np.median(l)), 1),
            "p90Mm": round(float(np.percentile(l, 90)), 1),
            "maxMm": round(float(l.max()), 1),
            "over85": int((l > 8.5).sum())}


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


def merge_skin(attrs, a, c):
    """Interpolated JOINTS/WEIGHTS: merge both sets, top 4."""
    acc = {}
    for src in (a, c):
        for j, w in zip(attrs["JOINTS_0"][src],
                        attrs["WEIGHTS_0"][src]):
            if w > 0:
                acc[int(j)] = acc.get(int(j), 0.0) + float(w) / 2
    top = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
    joints = np.zeros(4)
    weights = np.zeros(4)
    for i, (j, w) in enumerate(top):
        joints[i] = j
        weights[i] = w
    if weights.sum() > 0:
        weights = weights / weights.sum() * 255
    return joints, weights


def subdivide_round(attrs, idx, delta):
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
        # Lift the midpoint out of the flat chord toward
        # the curved surface, more where normals diverge.
        diverge = 1.0 - float(np.dot(nor[a], nor[c])
                              / max(np.linalg.norm(nor[a])
                                    * np.linalg.norm(nor[c]), 1e-9))
        p = p + n * min(0.0022, 0.10 * edge_len * max(diverge, 0.0)
                        + 0.012 * edge_len)
        vals = {k: (attrs[k][a] + attrs[k][c]) / 2 for k in attrs}
        vals["POSITION"] = p
        vals["NORMAL"] = n
        if "JOINTS_0" in vals:
            vals["JOINTS_0"], vals["WEIGHTS_0"] = merge_skin(
                attrs, a, c)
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
                    and in_band(mid)):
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


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("torsoShoulderDensified"):
        raise SystemExit("already applied")
    if not extras.get("bustBowlSideSmoothRootIn"):
        raise SystemExit("run refine-felis-bowl-side-root-in.py first")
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
    stats_before = edge_stats(attrs["POSITION"], idx)
    boundary_before = boundary_edges(attrs["POSITION"], idx)
    verts_before, tris_before = len(attrs["POSITION"]), len(idx)
    apex_before = [bowl.apex(attrs["POSITION"], s) for s in (-1, 1)]

    added_total = 0
    for _ in range(ROUNDS):
        attrs, idx, delta, added = subdivide_round(attrs, idx, delta)
        added_total += added
        if not added:
            break
    attrs["NORMAL"] = bowl.recompute_normals(attrs["POSITION"], idx)

    # --- weighted Taubin smoothing over welded adjacency ---
    fp = attrs["POSITION"]
    weld, wid = {}, np.empty(len(fp), int)
    for i, q in enumerate(fp):
        wid[i] = weld.setdefault(tuple(np.round(q, 5)), len(weld))
    adj = [set() for _ in range(len(weld))]
    for t in idx:
        w = [wid[i] for i in t]
        for a, c in ((w[0], w[1]), (w[1], w[2]), (w[2], w[0])):
            adj[a].add(c)
            adj[c].add(a)
    rep = np.zeros((len(weld), 3))
    cnt = np.zeros(len(weld))
    np.add.at(rep, wid, fp)
    np.add.at(cnt, wid, 1)
    rep /= cnt[:, None]
    ax, y, z = np.abs(rep[:, 0]), rep[:, 1], rep[:, 2]
    band = ((y > 0.74) & (y < 0.995) & (ax < 0.17)
            & (z > -0.09) & (z < 0.13))
    # Join bands: shoulder junction + armpit, bust
    # root/side, neck base. These get the strong pass.
    shoulder_join = ((ax > 0.045) & (ax < 0.145)
                     & (y > 0.845) & (y < 0.965))
    bust_join = ((ax > 0.04) & (ax < 0.095)
                 & (y > 0.775) & (y < 0.905) & (z < 0.075))
    neck_join = (ax < 0.065) & (y > 0.915) & (y < 0.995)
    join = shoulder_join | bust_join | neck_join
    weight = np.where(band, 0.35, 0.0)
    weight = np.where(join, 1.0, weight)
    # Protect the approved bowl: apex cap and valley.
    apex_cap = ((ax < 0.065) & (y > 0.80) & (y < 0.89)
                & (z > 0.092))
    valley = (ax < 0.006) & (y > 0.79) & (y < 0.90) & (z > 0.05)
    weight[apex_cap | valley] = 0.0
    # Fade at the band floor so the abdomen below is
    # not pulled into a step.
    weight *= bowl.smoothstep(0.74, 0.775, y)
    smoothed = rep.copy()
    active = np.where(weight > 0)[0]
    for _ in range(14):
        for lam in (0.32, -0.34):
            nxt = smoothed.copy()
            for i in active:
                if adj[i]:
                    avg = smoothed[list(adj[i])].mean(axis=0)
                    nxt[i] = smoothed[i] + lam * weight[i] \
                        * (avg - smoothed[i])
            smoothed = nxt
    smooth_disp = (smoothed - rep)[wid]
    attrs["POSITION"] = fp + smooth_disp
    delta = delta - smooth_disp
    attrs["NORMAL"] = bowl.recompute_normals(attrs["POSITION"], idx)

    if "WEIGHTS_0" in attrs:
        attrs["WEIGHTS_0"] = np.clip(np.round(attrs["WEIGHTS_0"]), 0, 255)
    if "COLOR_0" in attrs:
        attrs["COLOR_0"] = np.clip(np.round(attrs["COLOR_0"]), 0, 255)
    types = {"POSITION": ("<f4", "VEC3", False),
             "NORMAL": ("<f4", "VEC3", False),
             "TEXCOORD_0": ("<f4", "VEC2", False),
             "COLOR_0": ("u1", "VEC3", True),
             "JOINTS_0": ("u1", "VEC4", False),
             "WEIGHTS_0": ("u1", "VEC4", True)}
    for k, (dt, at, norm) in types.items():
        if k in attrs:
            prim["attributes"][k] = append_accessor(
                gltf, binary, attrs[k], dt, at,
                reuse=prim["attributes"][k], normalized=norm)
    # Vertex count may pass u16 in principle; keep u32
    # only if needed so the file does not balloon.
    idx_dtype = "<u4" if len(attrs["POSITION"]) > 65535 else "<u2"
    prim["indices"] = append_accessor(
        gltf, binary, idx.reshape(-1), idx_dtype, "SCALAR",
        reuse=prim["indices"])
    morph_verts = bowl.append_sparse_morph(
        gltf, binary, delta, prim["targets"][morph_i]["POSITION"])
    binary = bowl.compact_binary(gltf, binary)

    extras["torsoShoulderDensified"] = {
        "edgeMaxMm": EDGE_MAX * 1000,
        "rounds": ROUNDS,
        "addedVerts": int(added_total),
        "vertsBefore": int(verts_before),
        "vertsAfter": int(len(attrs["POSITION"])),
        "trisBefore": int(tris_before),
        "trisAfter": int(len(idx)),
        "bandBefore": stats_before,
        "bandAfter": edge_stats(attrs["POSITION"], idx),
        "boundaryBefore": int(boundary_before),
        "boundaryAfter": int(boundary_edges(attrs["POSITION"], idx)),
        "joinVerts": int(join.sum()),
        "smoothMaxMm": round(
            float(np.linalg.norm(smooth_disp, axis=1).max()) * 1000, 1),
        "apexBefore": apex_before,
        "apexAfter": [bowl.apex(attrs["POSITION"], s)
                      for s in (-1, 1)],
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"densified {extras['torsoShoulderDensified']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
