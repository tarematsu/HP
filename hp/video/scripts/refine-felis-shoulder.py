#!/usr/bin/env python3
"""Reshape the deltoid cap into an arm-aligned teardrop.

repair-felis-armpit.py added an ellipsoid cap centred at
(+-0.075, 0.906, 0.002) with radii (0.029, 0.033, 0.028).
Measured against the arm itself (axis y~0.913, z~-0.008,
radius ~0.023, top y 0.936, front z 0.016) that cap sat
forward and low: its front reached z 0.030, its bottom
y 0.873, and it ended at |x| 0.104 before the first arm
ring at 0.124 -- so in every pose it read as a ball joint
the arm hangs from (user report 2026-12-22, "arm area
still looks wrong", confirmed in close-up renders).

This remaps the cap vertices (the last 520 Skin vertices,
two 13x20 grids appended by the repair pass) onto an
elongated ellipsoid along the arm axis: centre
(+-0.095, 0.914, -0.009), radii (0.055, 0.023, 0.021)
(a slightly prouder 0.026/0.024 variant still showed
the cap outline in close-up renders).
The inner end (|x| 0.040) is buried in the torso, the
outer end (|x| 0.150) tapers inside the arm, the top
(y 0.937) meets the arm top / shoulder line, and the
bottom / front / back sit just inside the arm surface,
so the deltoid fills the joint and melts into both
ends without its own outline. Weights are re-blended Chest/Shoulder -> UpperArm
across the length, UVs are taken from the nearest original
skin vertex (the cap previously sampled one flat texel,
which emphasised the ball), and the armpit membrane
centre/ring vertices are pulled into the hollow instead
of bulging outward, so no flap shows when the arm lifts.

Run once after repair-felis-armpit.py; extras flag guards
reruns. Usage:
  python3 refine-felis-shoulder.py <felis-base.glb>
"""
import json
import math
import struct
import sys

CAP_CENTRE = (0.095, 0.914, -0.009)
CAP_RADII = (0.055, 0.023, 0.021)
# Arm root sits inside the torso silhouette in the
# original RINNE base too (UpperArm joint |x| 0.064 vs
# torso half-width 0.075 at chest height; transplant
# measurements match the scaled original exactly, so
# nothing shifted inward during the merge). Hanging
# arms therefore read as embedded in the torso. Shift
# the whole arm chain outward by this much (mesh verts
# by arm-weight share, joint pivots and inverse bind
# matrices to match) so the arm clears the torso.
ARM_OUTWARD = 0.010
CAP_VERTS = 260  # 13 rings x 20 segments, per side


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
    if (gltf.get("extras") or {}).get("shoulderRefined"):
        print("already refined, skipping")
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
        skin_joints = gltf["skins"][node["skin"]]["joints"]
        joint_index = {gltf["nodes"][n].get("name"): i
                       for i, n in enumerate(skin_joints)}
        cap_start = len(pos) - 2 * CAP_VERTS
        # Sanity: tail blocks really are the two caps.
        for side, start in ((1, cap_start),
                            (-1, cap_start + CAP_VERTS)):
            block = pos[start:start + CAP_VERTS]
            cx = sum(p[0] for p in block) / len(block)
            if side * cx < 0.05:
                raise SystemExit(f"cap block mismatch side {side}")
        original = pos[:cap_start]
        for side, suffix, start in ((1, "L", cap_start),
                                    (-1, "R",
                                     cap_start + CAP_VERTS)):
            block = pos[start:start + CAP_VERTS]
            old_centre = [(min(q[k] for q in block)
                           + max(q[k] for q in block)) / 2
                          for k in range(3)]
            old_radii = [(max(q[k] for q in block)
                          - min(q[k] for q in block)) / 2
                         for k in range(3)]
            for i in range(start, start + CAP_VERTS):
                p = pos[i]
                d = [(p[k] - old_centre[k]) / old_radii[k]
                     for k in range(3)]
                length = math.sqrt(sum(v * v for v in d)) or 1
                d = [v / length for v in d]
                new = [side * CAP_CENTRE[0]
                       + d[0] * CAP_RADII[0],
                       CAP_CENTRE[1] + d[1] * CAP_RADII[1],
                       CAP_CENTRE[2] + d[2] * CAP_RADII[2]]
                pos[i] = new
                n = [d[0] / CAP_RADII[0], d[1] / CAP_RADII[1],
                     d[2] / CAP_RADII[2]]
                nl = math.sqrt(sum(v * v for v in n)) or 1
                normals[i] = [v / nl for v in n]
                shade = round(232 + 8 * d[1])
                colors[i] = [shade, shade, shade, 255]
                t = min(1.0, max(0.0,
                                 (abs(new[0]) - 0.05) / 0.07))
                t = t * t * (3 - 2 * t)
                joints[i], weights[i] = blend_weights(
                    {joint_index["Chest"]: 0.65,
                     joint_index[f"Shoulder.{suffix}"]: 0.35},
                    {joint_index[f"Shoulder.{suffix}"]: 0.25,
                     joint_index[f"UpperArm.{suffix}"]: 0.75},
                    t)
                # UV from nearest original skin vertex so the
                # cap shades with the surrounding skin instead
                # of one flat texel.
                best, best_d = None, 1e9
                for k, q in enumerate(original):
                    dist = sum((new[m] - q[m]) ** 2
                               for m in range(3))
                    if dist < best_d:
                        best, best_d = k, dist
                uvs[i] = list(uvs[best])
        # Pull the armpit membrane into the hollow: centres
        # (shade 185) and rings (206 inner, 230 outer) in
        # the armpit box just before the caps.
        moved = 0
        for i in range(cap_start):
            p, c = pos[i], colors[i]
            if not (0.03 < abs(p[0]) < 0.11
                    and 0.82 < p[1] < 0.95):
                continue
            side = 1 if p[0] >= 0 else -1
            if c[:3] == [185, 185, 185]:
                pos[i] = [p[0] - side * 0.016, p[1] - 0.002,
                          p[2]]
                colors[i] = [205, 205, 205, 255]
                moved += 1
            elif i > cap_start - 200 and c[:3] == [206] * 3:
                pos[i] = [p[0] - side * 0.007, p[1], p[2]]
                moved += 1
            elif i > cap_start - 200 and c[:3] == [230] * 3:
                pos[i] = [p[0] - side * 0.003, p[1], p[2]]
                moved += 1
        print(f"membrane verts pulled in: {moved}")
        # Shift the arm chain outward (see ARM_OUTWARD).
        # Mesh verts move by their arm-weight share (half
        # credit for Shoulder), UpperArm node pivots move
        # the full amount, and inverse bind matrices of
        # UpperArm descendants counter-translate so posed
        # arms land exactly ARM_OUTWARD further out.
        chain = {}
        for suffix in ("L", "R"):
            chain[suffix] = {
                i for i, n in enumerate(skin_joints)
                if (gltf["nodes"][n].get("name") or "")
                .endswith("." + suffix)
                and not (gltf["nodes"][n].get("name") or "")
                .startswith(("Shoulder", "UpperLeg",
                             "LowerLeg", "Foot", "Toes",
                             "Ear", "Hair", "Cheek", "Eye", "String"))}
        shoulder_i = {s: joint_index[f"Shoulder.{s}"]
                      for s in ("L", "R")}

        def arm_share(jrow, wrow, suffix):
            share = sum(w / 255.0 for j, w in zip(jrow, wrow)
                        if j in chain[suffix])
            share += 0.5 * sum(
                w / 255.0 for j, w in zip(jrow, wrow)
                if j == shoulder_i[suffix])
            return min(1.0, share)

        for i in range(len(pos)):
            suffix = "L" if pos[i][0] >= 0 else "R"
            side = 1 if suffix == "L" else -1
            pos[i][0] += side * ARM_OUTWARD * arm_share(
                joints[i], weights[i], suffix)
        # Other skinned prims (nails ride the fingers).
        for other in gltf["meshes"][node["mesh"]]["primitives"][1:]:
            oat = other["attributes"]
            if "JOINTS_0" not in oat:
                continue
            opos = accessor(gltf, binary, oat["POSITION"])
            ojoints = accessor(gltf, binary, oat["JOINTS_0"])
            oweights = accessor(gltf, binary, oat["WEIGHTS_0"])
            for i in range(len(opos)):
                suffix = "L" if opos[i][0] >= 0 else "R"
                side = 1 if suffix == "L" else -1
                opos[i][0] += side * ARM_OUTWARD * arm_share(
                    ojoints[i], oweights[i], suffix)
            other["_shifted_pos"] = opos
        # Node pivots + inverse bind matrices.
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
            delta = qrot(inv, [side * ARM_OUTWARD, 0, 0])
            node_t = gltf["nodes"][root].setdefault(
                "translation", [0, 0, 0])
            for k in range(3):
                node_t[k] += delta[k]
        ibm_index = gltf["skins"][node["skin"]][
            "inverseBindMatrices"]
        ibm = accessor(gltf, binary, ibm_index)
        for suffix in ("L", "R"):
            side = 1 if suffix == "L" else -1
            for ji, node_i in enumerate(skin_joints):
                if node_i not in descendants[suffix]:
                    continue
                m = ibm[ji]
                # IBM' = IBM * T(-side*ARM_OUTWARD, 0, 0),
                # column-major: only column 3 changes.
                for row in range(4):
                    m[12 + row] -= side * ARM_OUTWARD * m[row]
        print(f"arm chain shifted outward {ARM_OUTWARD}")
        # Rewrite attribute arrays (same compaction as the
        # repair pass).
        old_accessors = [at[k] for k in
                         ("POSITION", "NORMAL", "TEXCOORD_0",
                          "COLOR_0", "JOINTS_0", "WEIGHTS_0")]
        old_accessors.append(ibm_index)
        for other in gltf["meshes"][node["mesh"]]["primitives"][1:]:
            if "_shifted_pos" in other:
                old_accessors.append(
                    other["attributes"]["POSITION"])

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
        for other in gltf["meshes"][node["mesh"]]["primitives"][1:]:
            if "_shifted_pos" in other:
                opos = other.pop("_shifted_pos")
                other["attributes"]["POSITION"] = add_accessor(
                    add_view(opos, "fff"), 5126, "VEC3",
                    len(opos), opos)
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
    gltf.setdefault("extras", {})["shoulderRefined"] = True
    gltf["extras"]["armOutward"] = ARM_OUTWARD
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
    print(f"refined {path} ({total} bytes)")


if __name__ == "__main__":
    main()
