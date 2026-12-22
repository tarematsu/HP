#!/usr/bin/env python3
"""Rebuild the shoulder as one deltoid shell per side.

Diagnosis (2026-12-22 close-up renders + vertex audit):
the grey "petals" on the shoulder front were the armpit
membrane vertices (Skin idx 5585-5716, vertex colour
230/206/205 against skin 255, bulging to z +0.005..0.033
on the shoulder front) plus the deltoid cap (idx
5717-6236, colour 224-240) whose rotation lag left a grey
ellipse on the outer upper arm.  Recolouring alone would
keep both outlines, so this pass deletes membrane + cap
and replaces them with a single deltoid shell per side:

  centre (+-0.080, 0.907, -0.003), radii (0.042, 0.031,
  0.028); the yz radii taper by 1 - 0.25 * smoothstep(
  (|x| - 0.09) / 0.03) so the outer end melts into the
  arm.  Colour 255 (plain skin), UV from the nearest
  remaining skin vertex, weights UpperArm =
  smoothstep((|x| - 0.052) / 0.055) capped at 0.85
  (front-inner shell, z > 0.01 and |x| < 0.07, capped at
  0.35 so the chest front does not tear when the arm
  lifts), the remainder split Shoulder 0.35 / Chest 0.65.

Companion fixes in the same pass (all coordinates below
are final, i.e. after the outward shift):

  * arm chain shifted out a further 0.006 (cumulative
    armOutward 0.016), same mesh-share / pivot / inverse-
    bind method as refine-felis-shoulder.py;
  * original front skin (0.04 <= |x| <= 0.13, y
    0.85..0.95, z > 0.01) has its UpperArm weight capped
    at 0.55, the excess moving to Shoulder/Chest in the
    same 0.35/0.65 split;
  * the shoulder-top shelf (y > 0.935) drops by 0 at
    |x| 0.06, 0.003 at 0.08 and 0.005 at 0.10 (fading
    out by 0.14 where the arm taper takes over), scaled
    by smoothstep((y - 0.935) / 0.007) so the threshold
    ring does not cliff;
  * arm taper: radial scale about the arm axis
    (y 0.913, z -0.008) for UpperArm/LowerArm-dominant
    vertices (hand/finger/nail vertices join in the
    wrist blend zone so they stay aligned): 1.06 at
    |x| 0.09 easing to 1.00 at 0.13..0.16, 0.97 at 0.18,
    0.94 at 0.20, 0.88 across the elbow 0.22..0.25,
    0.90 at 0.26..0.28, 0.86 at 0.30..0.32, 0.84 at
    0.34, wrist 0.36 at y 0.85 / z 0.72, blending back
    to 1.00 at 0.38 so the hand itself is unchanged;
  * normals recomputed (area-weighted) for the shell,
    the arm/hand chain, the capped front and the
    membrane boundary ring.

Run once after refine-felis-shoulder.py; the
shoulderRebuilt extras flag guards reruns.  Usage:
  python3 rebuild-felis-shoulder.py <felis-base.glb>
"""
import json
import math
import struct
import sys

ARM_OUTWARD_EXTRA = 0.006
MEMBRANE = (5585, 5717)   # armpit membrane vertex range
CAP = (5717, 6237)        # deltoid cap vertex range
SHELL_CENTRE = (0.080, 0.907, -0.003)
SHELL_RADII = (0.042, 0.031, 0.028)
SHELL_RINGS = 18          # phi steps pole to pole
SHELL_SEGS = 28           # theta segments around the arm axis
ARM_AXIS = (0.913, -0.008)  # (y, z)
# (|x|, y scale, z scale) taper knots, linearly blended.
TAPER = [
    (0.070, 1.00, 1.00),
    (0.090, 1.06, 1.06),
    (0.130, 1.00, 1.00),
    (0.160, 1.00, 1.00),
    (0.180, 0.97, 0.97),
    (0.200, 0.94, 0.94),
    (0.220, 0.88, 0.88),
    (0.250, 0.88, 0.88),
    (0.260, 0.90, 0.90),
    (0.280, 0.90, 0.90),
    (0.300, 0.86, 0.86),
    (0.320, 0.86, 0.86),
    (0.340, 0.84, 0.84),
    (0.360, 0.85, 0.72),
    (0.380, 1.00, 1.00),
]


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytearray(data[off + 8:off + 8 + bin_len])


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4,
         "MAT4": 16}[acc["type"]]
    fmt = {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def smoothstep(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def taper_scale(ax):
    if ax <= TAPER[0][0] or ax >= TAPER[-1][0]:
        return 1.0, 1.0
    for (x0, y0, z0), (x1, y1, z1) in zip(TAPER, TAPER[1:]):
        if x0 <= ax <= x1:
            t = (ax - x0) / (x1 - x0)
            return y0 + (y1 - y0) * t, z0 + (z1 - z0) * t
    return 1.0, 1.0


def quantise_weights(pairs):
    """[(joint, weight)] -> (joints[4], weights[4] of 255)."""
    merged = {}
    for j, w in pairs:
        if w > 0:
            merged[j] = merged.get(j, 0) + w
    top = sorted(merged.items(), key=lambda kv: -kv[1])[:4]
    total = sum(w for _, w in top) or 1
    joints = [j for j, _ in top] + [0] * (4 - len(top))
    weights = [round(w / total * 255) for _, w in top]
    weights += [0] * (4 - len(weights))
    weights[0] += 255 - sum(weights)
    return joints, weights


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.get("extras") or {}
    if extras.get("shoulderRebuilt"):
        print("already rebuilt, skipping")
        return
    if not extras.get("shoulderRefined"):
        raise SystemExit("run refine-felis-shoulder.py first")
    node = next(n for n in gltf["nodes"]
                if n.get("name") == "Skin" and "mesh" in n)
    prims = gltf["meshes"][node["mesh"]]["primitives"]
    prim = prims[0]
    at = prim["attributes"]
    pos = accessor(gltf, binary, at["POSITION"])
    normals = accessor(gltf, binary, at["NORMAL"])
    uvs = accessor(gltf, binary, at["TEXCOORD_0"])
    colors = accessor(gltf, binary, at["COLOR_0"])
    joints = accessor(gltf, binary, at["JOINTS_0"])
    weights = accessor(gltf, binary, at["WEIGHTS_0"])
    indices = [r[0] for r in accessor(gltf, binary, prim["indices"])]
    if len(pos) != CAP[1]:
        raise SystemExit(f"Skin vertex count {len(pos)} != {CAP[1]}")
    # Sanity: the tail blocks really are membrane + cap
    # (grey vertex colours, split evenly between sides).
    for (lo, hi), shades in ((MEMBRANE, {205, 206, 230}),
                             (CAP, None)):
        block = pos[lo:hi]
        if sum(p[0] > 0 for p in block) != len(block) // 2:
            raise SystemExit(f"block {lo}-{hi} not split by side")
        if shades and any(colors[i][0] not in shades
                          for i in range(lo, hi)):
            raise SystemExit("membrane colours mismatch")
    skin_joints = gltf["skins"][node["skin"]]["joints"]
    joint_index = {gltf["nodes"][n].get("name"): i
                   for i, n in enumerate(skin_joints)}
    joint_name = {i: gltf["nodes"][n].get("name")
                  for i, n in enumerate(skin_joints)}

    # --- arm chain outward, extra 0.006 (refine method) ---
    chain = {}
    for suffix in ("L", "R"):
        chain[suffix] = {
            i for i, n in enumerate(skin_joints)
            if (gltf["nodes"][n].get("name") or "")
            .endswith("." + suffix)
            and not (gltf["nodes"][n].get("name") or "")
            .startswith(("Shoulder", "UpperLeg", "LowerLeg",
                         "Foot", "Toes", "Ear", "Hair",
                         "Cheek", "Eye", "String"))}
    shoulder_i = {s: joint_index[f"Shoulder.{s}"]
                  for s in ("L", "R")}

    def arm_share(jrow, wrow, suffix):
        share = sum(w / 255.0 for j, w in zip(jrow, wrow)
                    if j in chain[suffix])
        share += 0.5 * sum(w / 255.0 for j, w in zip(jrow, wrow)
                           if j == shoulder_i[suffix])
        return min(1.0, share)

    def shift_out(rows, jrows, wrows):
        for i, p in enumerate(rows):
            suffix = "L" if p[0] >= 0 else "R"
            side = 1 if suffix == "L" else -1
            p[0] += side * ARM_OUTWARD_EXTRA * arm_share(
                jrows[i], wrows[i], suffix)

    shift_out(pos, joints, weights)
    other_data = []
    for other in prims[1:]:
        oat = other["attributes"]
        opos = accessor(gltf, binary, oat["POSITION"])
        onorm = accessor(gltf, binary, oat["NORMAL"])
        ojoints = accessor(gltf, binary, oat["JOINTS_0"])
        oweights = accessor(gltf, binary, oat["WEIGHTS_0"])
        oindices = [r[0] for r in
                    accessor(gltf, binary, other["indices"])]
        shift_out(opos, ojoints, oweights)
        other_data.append([other, opos, onorm, ojoints,
                           oweights, oindices])
    parent = {}
    for ni, nd in enumerate(gltf["nodes"]):
        for child in nd.get("children", []):
            parent[child] = ni

    def qmul(a, b):
        x1, y1, z1, w1 = a
        x2, y2, z2, w2 = b
        return [w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
                w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
                w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2]

    def qrot(q, v):
        x, y, z, w = q
        cx = y * v[2] - z * v[1]
        cy = z * v[0] - x * v[2]
        cz = x * v[1] - y * v[0]
        return [v[k] + 2 * (w * [cx, cy, cz][k]
                + [y * cz - z * cy, z * cx - x * cz,
                   x * cy - y * cx][k]) for k in range(3)]

    def world_rot(ni):
        q = gltf["nodes"][ni].get("rotation", [0, 0, 0, 1])
        if ni in parent:
            return qmul(world_rot(parent[ni]), q)
        return q

    descendants = {}
    for suffix in ("L", "R"):
        root = skin_joints[joint_index[f"UpperArm.{suffix}"]]
        seen, stack = set(), [root]
        while stack:
            cur = stack.pop()
            seen.add(cur)
            stack += gltf["nodes"][cur].get("children", [])
        descendants[suffix] = seen
        side = 1 if suffix == "L" else -1
        pq = world_rot(parent[root])
        inv = [-pq[0], -pq[1], -pq[2], pq[3]]
        delta = qrot(inv, [side * ARM_OUTWARD_EXTRA, 0, 0])
        node_t = gltf["nodes"][root].setdefault(
            "translation", [0, 0, 0])
        for k in range(3):
            node_t[k] += delta[k]
    ibm_index = gltf["skins"][node["skin"]]["inverseBindMatrices"]
    ibm = accessor(gltf, binary, ibm_index)
    for suffix in ("L", "R"):
        side = 1 if suffix == "L" else -1
        for ji, node_i in enumerate(skin_joints):
            if node_i not in descendants[suffix]:
                continue
            m = ibm[ji]
            for row in range(4):
                m[12 + row] -= side * ARM_OUTWARD_EXTRA * m[row]
    print(f"arm chain shifted out a further {ARM_OUTWARD_EXTRA}")

    keep = MEMBRANE[0]  # original skin vertex count

    def dominant(jrow, wrow):
        k = max(range(4), key=lambda k: wrow[k])
        return joint_name.get(jrow[k]) or ""

    # --- front skin UpperArm weight cap 0.55 ---
    capped = 0
    for i in range(keep):
        p = pos[i]
        if not (0.04 <= abs(p[0]) <= 0.13
                and 0.85 <= p[1] <= 0.95 and p[2] > 0.01):
            continue
        suffix = "L" if p[0] >= 0 else "R"
        upper = joint_index[f"UpperArm.{suffix}"]
        w_upper = sum(weights[i][k] / 255.0 for k in range(4)
                      if joints[i][k] == upper)
        if w_upper <= 0.55:
            continue
        excess = w_upper - 0.55
        pairs = [(joints[i][k], weights[i][k] / 255.0)
                 for k in range(4) if joints[i][k] != upper]
        pairs.append((upper, 0.55))
        pairs.append((joint_index[f"Shoulder.{suffix}"],
                      excess * 0.35))
        pairs.append((joint_index["Chest"], excess * 0.65))
        joints[i], weights[i] = quantise_weights(pairs)
        capped += 1
    print(f"front skin weights capped: {capped}")

    # --- arm taper + shoulder-top shelf drop ---
    arm_dominant = ("UpperArm.", "LowerArm.")
    hand_dominant = ("Hand.", "Thumb", "Index", "Middle",
                     "Ring", "Little")
    tapered = set()
    for i in range(keep):
        p = pos[i]
        ax = abs(p[0])
        if ax < TAPER[0][0] or ax >= TAPER[-1][0]:
            continue
        dom = dominant(joints[i], weights[i])
        suffix = "L" if p[0] >= 0 else "R"
        if not (dom.startswith(arm_dominant)
                or dom.startswith(hand_dominant)):
            continue
        if not dom.endswith("." + suffix) and "." in dom:
            continue
        sy, sz = taper_scale(ax)
        if sy == 1.0 and sz == 1.0:
            continue
        p[1] = ARM_AXIS[0] + (p[1] - ARM_AXIS[0]) * sy
        p[2] = ARM_AXIS[1] + (p[2] - ARM_AXIS[1]) * sz
        tapered.add(i)
    print(f"arm vertices tapered: {len(tapered)}")
    # Nail prim rides the fingers; taper it in the wrist
    # blend zone so nails stay on the fingers.
    for _other, opos, _onorm, ojoints, oweights, _oidx in other_data:
        moved = 0
        for i, p in enumerate(opos):
            ax = abs(p[0])
            if ax < 0.34 or ax >= TAPER[-1][0]:
                continue
            sy, sz = taper_scale(ax)
            p[1] = ARM_AXIS[0] + (p[1] - ARM_AXIS[0]) * sy
            p[2] = ARM_AXIS[1] + (p[2] - ARM_AXIS[1]) * sz
            moved += 1
        print(f"nail vertices tapered: {moved}")

    def shelf_drop(ax):
        knots = [(0.06, 0.0), (0.08, 0.003), (0.10, 0.005),
                 (0.14, 0.0)]
        if ax <= knots[0][0] or ax >= knots[-1][0]:
            return 0.0
        for (x0, d0), (x1, d1) in zip(knots, knots[1:]):
            if x0 <= ax <= x1:
                return d0 + (d1 - d0) * (ax - x0) / (x1 - x0)
        return 0.0

    shelved = set()
    for i in range(keep):
        p = pos[i]
        if p[1] <= 0.935:
            continue
        drop = shelf_drop(abs(p[0])) * smoothstep(
            (p[1] - 0.935) / 0.007)
        if drop > 0:
            p[1] -= drop
            shelved.add(i)
    print(f"shoulder-top vertices lowered: {len(shelved)}")

    # --- delete membrane + cap, keep original skin ---
    tris = [indices[i:i + 3] for i in range(0, len(indices), 3)]
    boundary = set()
    kept_tris = []
    for t in tris:
        if any(v >= keep for v in t):
            boundary.update(v for v in t if v < keep)
        else:
            kept_tris.append(t)
    print(f"triangles {len(tris)} -> {len(kept_tris)} "
          f"after membrane/cap removal")
    pos = pos[:keep]
    normals = normals[:keep]
    uvs = uvs[:keep]
    colors = colors[:keep]
    joints = joints[:keep]
    weights = weights[:keep]

    # --- deltoid shell, one per side ---
    # UV donors: remaining skin near the shoulder.
    donors = {1: [], -1: []}
    for i, p in enumerate(pos):
        if 0.03 <= abs(p[0]) <= 0.17 and 0.80 <= p[1] <= 0.99:
            donors[1 if p[0] >= 0 else -1].append(i)
    shell_start = len(pos)
    for side, suffix in ((1, "L"), (-1, "R")):
        cx, cy, cz = side * SHELL_CENTRE[0], SHELL_CENTRE[1], SHELL_CENTRE[2]
        rx, ry, rz = SHELL_RADII
        base = len(pos)
        # Vertices: outer pole, rings, inner pole.
        ring_start = []
        verts = [[cx + side * rx, cy, cz]]
        for r in range(1, SHELL_RINGS):
            phi = math.pi * r / SHELL_RINGS
            ring_start.append(len(verts))
            for s in range(SHELL_SEGS):
                theta = 2 * math.pi * s / SHELL_SEGS
                x = cx + side * rx * math.cos(phi)
                taper = 1 - 0.25 * smoothstep(
                    (abs(x) - 0.09) / 0.03)
                y = cy + ry * math.sin(phi) * math.cos(theta) * taper
                z = cz + rz * math.sin(phi) * math.sin(theta) * taper
                verts.append([x, y, z])
        inner_pole = len(verts)
        verts.append([cx - side * rx, cy, cz])
        for p in verts:
            pos.append(p)
            # Analytic ellipsoid normal; the smooth
            # recompute below refines it with the taper.
            n = [(p[0] - cx) / (rx * rx), (p[1] - cy) / (ry * ry),
                 (p[2] - cz) / (rz * rz)]
            nl = math.sqrt(sum(v * v for v in n)) or 1
            normals.append([v / nl for v in n])
            best, best_d = None, 1e9
            for k in donors[side]:
                q = pos[k]
                dist = sum((p[m] - q[m]) ** 2 for m in range(3))
                if dist < best_d:
                    best, best_d = k, dist
            uvs.append(list(uvs[best]))
            colors.append([255, 255, 255, 255])
            w_upper = min(0.85, smoothstep(
                (abs(p[0]) - 0.052) / 0.055))
            if p[2] > 0.01 and abs(p[0]) < 0.07:
                w_upper = min(w_upper, 0.35)
            rest = 1 - w_upper
            jrow, wrow = quantise_weights([
                (joint_index[f"UpperArm.{suffix}"], w_upper),
                (joint_index[f"Shoulder.{suffix}"], rest * 0.35),
                (joint_index["Chest"], rest * 0.65),
            ])
            joints.append(jrow)
            weights.append(wrow)

        def tri(a, b, c):
            # Mirroring x flips winding; keep faces outward.
            if side > 0:
                kept_tris.append([base + a, base + b, base + c])
            else:
                kept_tris.append([base + a, base + c, base + b])

        first = ring_start[0]
        for s in range(SHELL_SEGS):
            nxt = (s + 1) % SHELL_SEGS
            tri(first + s, first + nxt, 0)  # outer pole fan
        for r in range(len(ring_start) - 1):
            a0, b0 = ring_start[r], ring_start[r + 1]
            for s in range(SHELL_SEGS):
                nxt = (s + 1) % SHELL_SEGS
                tri(a0 + s, b0 + s, a0 + nxt)
                tri(b0 + s, b0 + nxt, a0 + nxt)
        last = ring_start[-1]
        for s in range(SHELL_SEGS):
            nxt = (s + 1) % SHELL_SEGS
            tri(last + s, inner_pole, last + nxt)
    print(f"deltoid shell vertices: {len(pos) - shell_start} "
          f"(total {len(pos)})")

    # --- normals: area-weighted recompute where touched ---
    def recompute(rows, norm_rows, tri_list, touched):
        acc = {i: [0.0, 0.0, 0.0] for i in touched}
        for t in tri_list:
            if not any(v in acc for v in t):
                continue
            a, b, c = (rows[t[0]], rows[t[1]], rows[t[2]])
            u = [b[k] - a[k] for k in range(3)]
            v = [c[k] - a[k] for k in range(3)]
            n = [u[1] * v[2] - u[2] * v[1],
                 u[2] * v[0] - u[0] * v[2],
                 u[0] * v[1] - u[1] * v[0]]
            for vert in t:
                if vert in acc:
                    for k in range(3):
                        acc[vert][k] += n[k]
        for i, n in acc.items():
            nl = math.sqrt(sum(v * v for v in n))
            if nl > 0:
                norm_rows[i] = [v / nl for v in n]

    touched = set(range(shell_start, len(pos)))
    touched |= tapered | shelved | boundary
    for i in range(keep):
        dom = dominant(joints[i], weights[i])
        if dom.startswith(arm_dominant + hand_dominant):
            touched.add(i)
    recompute(pos, normals, kept_tris, touched)
    for _other, opos, onorm, _oj, _ow, oindices in other_data:
        otris = [oindices[i:i + 3]
                 for i in range(0, len(oindices), 3)]
        otouched = {i for i, p in enumerate(opos)
                    if 0.34 <= abs(p[0]) < TAPER[-1][0]}
        recompute(opos, onorm, otris, otouched)
    print(f"normals recomputed: {len(touched)}")

    # --- rewrite attribute arrays + compaction ---
    old_accessors = [at[k] for k in
                     ("POSITION", "NORMAL", "TEXCOORD_0",
                      "COLOR_0", "JOINTS_0", "WEIGHTS_0")]
    old_accessors.append(prim["indices"])
    old_accessors.append(ibm_index)
    for other, *_rest in other_data:
        old_accessors.append(other["attributes"]["POSITION"])
        old_accessors.append(other["attributes"]["NORMAL"])

    def add_view(rows, fmt):
        raw = b"".join(struct.pack("<" + fmt, *row)
                       for row in rows)
        binary.extend(b"\x00" * (-len(binary) % 4))
        gltf["bufferViews"].append({
            "buffer": 0, "byteOffset": len(binary),
            "byteLength": len(raw)})
        binary.extend(raw)
        return len(gltf["bufferViews"]) - 1

    def add_accessor(view, comp, typ, count, rows=None):
        acc = {"bufferView": view, "componentType": comp,
               "type": typ, "count": count}
        if rows is not None:
            acc["min"] = [min(r[k] for r in rows) for k in range(3)]
            acc["max"] = [max(r[k] for r in rows) for k in range(3)]
        gltf["accessors"].append(acc)
        return len(gltf["accessors"]) - 1

    flat_indices = [[v] for t in kept_tris for v in t]
    at["POSITION"] = add_accessor(
        add_view(pos, "fff"), 5126, "VEC3", len(pos), pos)
    at["NORMAL"] = add_accessor(
        add_view(normals, "fff"), 5126, "VEC3", len(normals))
    at["TEXCOORD_0"] = add_accessor(
        add_view(uvs, "ff"), 5126, "VEC2", len(uvs))
    at["COLOR_0"] = add_accessor(
        add_view(colors, "BBBB"), 5121, "VEC4", len(colors))
    gltf["accessors"][at["COLOR_0"]]["normalized"] = True
    at["JOINTS_0"] = add_accessor(
        add_view(joints, "BBBB"), 5121, "VEC4", len(joints))
    at["WEIGHTS_0"] = add_accessor(
        add_view(weights, "BBBB"), 5121, "VEC4", len(weights))
    gltf["accessors"][at["WEIGHTS_0"]]["normalized"] = True
    prim["indices"] = add_accessor(
        add_view(flat_indices, "H"), 5123, "SCALAR",
        len(flat_indices))
    for other, opos, onorm, *_rest in other_data:
        other["attributes"]["POSITION"] = add_accessor(
            add_view(opos, "fff"), 5126, "VEC3", len(opos), opos)
        other["attributes"]["NORMAL"] = add_accessor(
            add_view(onorm, "fff"), 5126, "VEC3", len(onorm))
    gltf["skins"][node["skin"]]["inverseBindMatrices"] = \
        add_accessor(add_view(ibm, "f" * 16), 5126,
                     "MAT4", len(ibm))
    for old in old_accessors:
        gltf["accessors"][old].pop("bufferView", None)
    used = {acc["bufferView"] for acc in gltf["accessors"]
            if "bufferView" in acc}
    used |= {img["bufferView"] for img in gltf["images"]}
    for acc in gltf["accessors"]:
        sparse = acc.get("sparse") or {}
        for part in ("indices", "values"):
            if part in sparse:
                used.add(sparse[part]["bufferView"])
    remap = {}
    chunks = []
    offset = 0
    for vi, view in enumerate(gltf["bufferViews"]):
        if vi not in used:
            continue
        start = view.get("byteOffset", 0)
        data = bytes(binary[start:start + view["byteLength"]])
        pad = (-offset) % 4
        if pad:
            chunks.append(b"\x00" * pad)
            offset += pad
        remap[vi] = len(remap)
        view["byteOffset"] = offset
        chunks.append(data)
        offset += len(data)
    gltf["bufferViews"] = [gltf["bufferViews"][vi]
                           for vi in sorted(remap)]
    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            acc["bufferView"] = remap[acc["bufferView"]]
    for img in gltf["images"]:
        img["bufferView"] = remap[img["bufferView"]]
    for acc in gltf["accessors"]:
        sparse = acc.get("sparse") or {}
        for part in ("indices", "values"):
            if part in sparse:
                sparse[part]["bufferView"] = \
                    remap[sparse[part]["bufferView"]]
    binary = bytearray(b"".join(chunks))
    gltf.setdefault("extras", {})["shoulderRebuilt"] = True
    gltf["extras"]["armOutward"] = round(
        extras.get("armOutward", 0) + ARM_OUTWARD_EXTRA, 6)
    binary += b"\x00" * (-len(binary) % 4)
    gltf["buffers"][0]["byteLength"] = len(binary)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    print(f"rebuilt {path} ({total} bytes, "
          f"armOutward {gltf['extras']['armOutward']})")


if __name__ == "__main__":
    main()
