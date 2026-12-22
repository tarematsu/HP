#!/usr/bin/env python3
"""Rebuild the armpit fill as a blended membrane.

fill-felis-armpit.py closed each armpit opening with a
single fan to a centroid, copying each loop vertex's
skin weights. In bind pose that looked closed, but the
fan triangles span arm-weighted and torso-weighted
vertices, so raising the arm tore the fan into a star
flap (user report 2026-12-22, confirmed in Blender
T-pose / half / down / up renders; earlier checks only
shot the bind pose from the side, where the flap hides
against the torso).

This strips the appended fan patch (tail vertices:
white COLOR_0 inside the armpit box) and rebuilds each
opening as concentric rings stepping from the boundary
loop to a centre pulled into the armpit hollow. Ring
weights blend from each loop vertex's weights toward
the loop average, so deformation is gradual across the
membrane instead of tearing. Colour grades into a soft
AO at the centre instead of flat white.

Run once after fill-felis-armpit.py; extras flag guards
reruns. Usage:
  python3 repair-felis-armpit.py <felis-base.glb>
"""
import collections
import json
import math
import struct
import sys

RINGS = (0.35, 0.7)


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
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    fmt = {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def boundary_loops(pos, indices):
    weld = {}
    wid = []
    wpos = []
    first = []
    for i, p in enumerate(pos):
        key = tuple(round(c, 5) for c in p)
        if key not in weld:
            weld[key] = len(wpos)
            wpos.append(p)
            first.append(i)
        wid.append(weld[key])
    edges = collections.Counter()
    for i in range(0, len(indices) - 2, 3):
        a, b, c = (wid[indices[i]], wid[indices[i + 1]],
                   wid[indices[i + 2]])
        for e in ((a, b), (b, c), (c, a)):
            edges[tuple(sorted(e))] += 1
    adj = collections.defaultdict(list)
    for (a, b), count in edges.items():
        if count == 1:
            adj[a].append(b)
            adj[b].append(a)
    seen = set()
    loops = []
    for v in adj:
        if v in seen:
            continue
        comp = []
        stack = [v]
        while stack:
            x = stack.pop()
            if x in seen:
                continue
            seen.add(x)
            comp.append(x)
            stack += adj[x]
        # Walk the loop, at branches keep the smoothest
        # turn so the ring does not bow-tie across itself.
        ordered = [comp[0]]
        prev = None
        cur = comp[0]
        for _ in range(len(comp) - 1):
            nxt = [n for n in adj[cur]
                   if n != prev and n not in ordered]
            if not nxt:
                break
            if prev is not None and len(nxt) > 1:
                d = [wpos[cur][k] - wpos[prev][k]
                     for k in range(3)]
                def turn(n):
                    e = [wpos[n][k] - wpos[cur][k]
                         for k in range(3)]
                    dl = math.sqrt(sum(t * t for t in d)) or 1
                    el = math.sqrt(sum(t * t for t in e)) or 1
                    return -sum(d[k] * e[k]
                                for k in range(3)) / (dl * el)
                nxt.sort(key=turn)
            prev, cur = cur, nxt[0]
            ordered.append(cur)
        loops.append([first[i] for i in ordered])
    return loops


def weight_dict(joints, weights):
    return {j: w / 255.0 for j, w in zip(joints, weights)
            if w > 0}


def blend_weights(a, b, t):
    merged = {}
    for j, w in a.items():
        merged[j] = merged.get(j, 0) + w * (1 - t)
    for j, w in b.items():
        merged[j] = merged.get(j, 0) + w * t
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
    if (gltf.get("extras") or {}).get("armpitRepaired"):
        print("already repaired, skipping")
        return
    for node in gltf["nodes"]:
        if node.get("name") != "Skin" or "mesh" not in node:
            continue
        prim = gltf["meshes"][node["mesh"]]["primitives"][0]
        at = prim["attributes"]
        pos = accessor(gltf, binary, at["POSITION"])
        normals = accessor(gltf, binary, at["NORMAL"])
        uvs = accessor(gltf, binary, at["TEXCOORD_0"])
        colors = accessor(gltf, binary, at["COLOR_0"])
        joints = accessor(gltf, binary, at["JOINTS_0"])
        weights = accessor(gltf, binary, at["WEIGHTS_0"])
        indices = [i[0] for i in accessor(gltf, binary,
                                          prim["indices"])]
        # Strip the fan patch appended by the fill pass:
        # tail vertices, white, inside the armpit box.
        cut = len(pos)
        while cut > 0:
            p, c = pos[cut - 1], colors[cut - 1]
            if c[:3] == [255, 255, 255] \
                    and 0.03 < abs(p[0]) < 0.11 \
                    and 0.82 < p[1] < 0.95:
                cut -= 1
            else:
                break
        print(f"stripping {len(pos) - cut} fan patch verts")
        pos, normals, uvs = pos[:cut], normals[:cut], uvs[:cut]
        colors, joints, weights = \
            colors[:cut], joints[:cut], weights[:cut]
        indices = [i for t in range(len(indices) // 3)
                   for i in indices[t * 3:t * 3 + 3]
                   if max(indices[t * 3:t * 3 + 3]) < cut]
        loops = [loop for loop in boundary_loops(pos, indices)
                 if len(loop) >= 8
                 and max(pos[i][1] for i in loop) < 0.97
                 and min(abs(pos[i][0]) for i in loop) > 0.03]
        print(f"rebuilding {len(loops)} armpit membranes "
              f"({[len(l) for l in loops]} verts)")
        for loop in loops:
            cen = [sum(pos[i][k] for i in loop) / len(loop)
                   for k in range(3)]
            side = 1 if cen[0] >= 0 else -1
            centre = [cen[0] + side * 0.012, cen[1] - 0.002,
                      cen[2]]
            avg_w = {}
            for i in loop:
                for j, w in weight_dict(joints[i],
                                        weights[i]).items():
                    avg_w[j] = avg_w.get(j, 0) + w / len(loop)
            cen_uv = [sum(uvs[i][k] for i in loop) / len(loop)
                      for k in range(2)]
            rings = [loop]
            for t in RINGS:
                ring = []
                for i in loop:
                    bow = -math.sin(t * math.pi) * 0.004
                    ring.append(len(pos))
                    pos.append([
                        pos[i][0] + (centre[0] - pos[i][0]) * t
                        - side * bow,
                        pos[i][1] + (centre[1] - pos[i][1]) * t,
                        pos[i][2] + (centre[2] - pos[i][2]) * t])
                    n = normals[i]
                    blended = [n[0] + side * t, n[1], n[2]]
                    length = math.sqrt(
                        sum(v * v for v in blended)) or 1
                    normals.append([v / length for v in blended])
                    uvs.append([uvs[i][k]
                                + (cen_uv[k] - uvs[i][k]) * t
                                for k in range(2)])
                    shade = round(255 - 70 * t)
                    colors.append([shade, shade, shade, 255])
                    j, w = blend_weights(
                        weight_dict(joints[i], weights[i]),
                        avg_w, t)
                    joints.append(j)
                    weights.append(w)
                rings.append(ring)
            centre_index = len(pos)
            pos.append(centre)
            normals.append([side, 0.0, 0.0])
            uvs.append(cen_uv)
            colors.append([185, 185, 185, 255])
            j, w = blend_weights(avg_w, avg_w, 0)
            joints.append(j)
            weights.append(w)
            for inner, outer in zip(rings[1:], rings):
                for a, b, c, d in zip(
                        outer, outer[1:] + outer[:1],
                        inner[1:] + inner[:1], inner):
                    if side > 0:
                        indices += [a, b, c, a, c, d]
                    else:
                        indices += [a, b, c, a, c, d]
            inner = rings[-1]
            for a, b in zip(inner, inner[1:] + inner[:1]):
                if side > 0:
                    indices += [centre_index, b, a]
                else:
                    indices += [centre_index, a, b]
        # Add a deltoid cap over each shoulder joint. Flat-
        # material renders (2026-12-22) show the shoulder
        # shell itself is torn open where arm meets torso
        # -- not just the armpit loop -- so no membrane
        # over the loop can close it. An ellipsoid cap
        # centred on the joint, weights blending Chest ->
        # Shoulder -> UpperArm across its width, fills the
        # gap in every arm pose.
        skin_joints = gltf["skins"][node["skin"]]["joints"]
        joint_index = {gltf["nodes"][n].get("name"): i
                       for i, n in enumerate(skin_joints)}
        # UV of nearby torso skin so the cap shades as skin.
        torso_uv = [uvs[i] for i, p in enumerate(pos)
                    if abs(p[0]) < 0.04 and 0.85 < p[1] < 0.92
                    and p[2] > 0.03]
        cap_uv = [sum(u[k] for u in torso_uv) / len(torso_uv)
                  for k in range(2)] if torso_uv else [0.5, 0.5]
        for side, suffix in ((1, "L"), (-1, "R")):
            # Arm-aligned teardrop, not a ball: the first
            # cap (centre 0.075/0.906/0.002, radii
            # 0.029/0.033/0.028) sat forward and low of the
            # arm axis (y 0.913, z -0.008, radius 0.023)
            # and read as a ball joint in every pose
            # (2026-12-22 user feedback, close-up renders).
            # refine-felis-shoulder.py reshapes existing
            # GLBs to this and shifts the arm chain out.
            centre = [side * 0.095, 0.914, -0.009]
            radii = [0.055, 0.023, 0.021]
            seg, rings_n = 20, 12
            cap_start = len(pos)
            for ri in range(rings_n + 1):
                phi = math.pi * ri / rings_n
                for si in range(seg):
                    theta = 2 * math.pi * si / seg
                    d = [math.sin(phi) * math.cos(theta),
                         math.cos(phi),
                         math.sin(phi) * math.sin(theta)]
                    p = [centre[k] + d[k] * radii[k]
                         for k in range(3)]
                    pos.append(p)
                    n = [d[k] / radii[k] for k in range(3)]
                    nl = math.sqrt(sum(v * v for v in n)) or 1
                    normals.append([v / nl for v in n])
                    uvs.append(list(cap_uv))
                    shade = round(232 + 8 * d[1])
                    colors.append([shade, shade, shade, 255])
                    # Inner half rides the torso, outer half
                    # the arm; smooth across the joint.
                    t = min(1.0, max(0.0,
                        (side * p[0] - 0.05) / 0.07))
                    t = t * t * (3 - 2 * t)
                    j, w = blend_weights(
                        {joint_index["Chest"]: 0.65,
                         joint_index[f"Shoulder.{suffix}"]: 0.35},
                        {joint_index[f"Shoulder.{suffix}"]: 0.25,
                         joint_index[f"UpperArm.{suffix}"]: 0.75},
                        t)
                    joints.append(j)
                    weights.append(w)
            for ri in range(rings_n):
                for si in range(seg):
                    a = cap_start + ri * seg + si
                    b = cap_start + ri * seg + (si + 1) % seg
                    c = cap_start + (ri + 1) * seg + (si + 1) % seg
                    d = cap_start + (ri + 1) * seg + si
                    indices += [a, b, c, a, c, d]
        # Smooth skin weights across the shoulder seam.
        # The transplanted body switches Chest -> UpperArm
        # almost in one edge ring, so the shoulder surface
        # tears into a flap when the arm moves (present
        # even before the fan fill; bind-pose side shots
        # hid it). Diffuse weights over the mesh graph in
        # the shoulder box so the transition spreads over
        # several rings.
        neighbours = [set() for _ in pos]
        for t in range(len(indices) // 3):
            a, b, c = indices[t * 3:t * 3 + 3]
            neighbours[a].update((b, c))
            neighbours[b].update((a, c))
            neighbours[c].update((a, b))
        field = [weight_dict(joints[i], weights[i])
                 for i in range(len(pos))]
        masked = [0.025 < abs(p[0]) < 0.15
                  and 0.80 < p[1] < 0.98 for p in pos]
        for _ in range(80):
            nxt = [dict(f) for f in field]
            for i in range(len(pos)):
                if not masked[i] or not neighbours[i]:
                    continue
                avg = {}
                for nb in neighbours[i]:
                    for j, w in field[nb].items():
                        avg[j] = avg.get(j, 0) \
                            + w / len(neighbours[i])
                merged = {}
                for j in set(field[i]) | set(avg):
                    merged[j] = field[i].get(j, 0) * 0.65 \
                        + avg.get(j, 0) * 0.35
                nxt[i] = merged
            field = nxt
        for i in range(len(pos)):
            if masked[i]:
                joints[i], weights[i] = blend_weights(
                    field[i], field[i], 0)
        # Rewrite attribute arrays in place as new views,
        # dropping superseded views (same as fill pass).
        old_accessors = [at[k] for k in
                         ("POSITION", "NORMAL", "TEXCOORD_0",
                          "COLOR_0", "JOINTS_0", "WEIGHTS_0")]
        old_accessors.append(prim["indices"])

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
                acc["min"] = [min(r[k] for r in rows)
                              for k in range(3)]
                acc["max"] = [max(r[k] for r in rows)
                              for k in range(3)]
            gltf["accessors"].append(acc)
            return len(gltf["accessors"]) - 1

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
            add_view([[i] for i in indices], "H"),
            5123, "SCALAR", len(indices))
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
    gltf.setdefault("extras", {})["armpitRepaired"] = True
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
    print(f"repaired {path} ({total} bytes)")


if __name__ == "__main__":
    main()
