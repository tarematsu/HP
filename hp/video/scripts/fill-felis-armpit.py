#!/usr/bin/env python3
"""Close the armpit openings in the Felis Skin mesh.

Side close-up renders (2026-12-22, user report) showed a
hole at each armpit. Measurement: the Skin mesh has open
boundary loops there (53 vertices per side spanning
x 0.042..0.100, y 0.837..0.939, plus a 10-vertex loop
inside each), left over from the RINNE transplant where
the original outfit/underwear covered the gap. The bust
refine then split coincident seam vertices apart (fixed
in refine-felis-bust.py), widening it. Earlier multi-angle
checks missed it because no side close-up, wireframe or
backface shot was taken; the front/diag views hide the
armpit behind the arm and hair.

This fills each armpit boundary loop with a fan to its
centroid (pulled slightly inward so the patch sits in
the armpit hollow), copying skin weights/UV/colour from
the nearest loop vertex. The neck loop is left open
(the head covers it). Run once; extras flag guards reruns.
Usage:
  python3 fill-felis-armpit.py <felis-base.glb>
"""
import collections
import json
import math
import struct
import sys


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
        # Order by walking boundary adjacency so the fan
        # shares the actual boundary edges (angle ordering
        # left most of them still open, measured).
        ordered = [comp[0]]
        prev = None
        cur = comp[0]
        for _ in range(len(comp) - 1):
            nxt = [n for n in adj[cur] if n != prev]
            if not nxt:
                break
            prev, cur = cur, nxt[0]
            ordered.append(cur)
        loops.append([first[i] for i in ordered])
    return loops


def order_loop(loop, pos):
    # Loop arrives ordered by boundary adjacency; only the
    # centroid is needed here.
    cen = [sum(pos[i][k] for i in loop) / len(loop)
           for k in range(3)]
    return loop, cen


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("armpitFilled"):
        print("already filled, skipping")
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
        loops = [loop for loop in boundary_loops(pos, indices)
                 if len(loop) >= 8
                 and max(pos[i][1] for i in loop) < 0.97
                 and min(abs(pos[i][0]) for i in loop) > 0.03]
        print(f"filling {len(loops)} armpit loops "
              f"({[len(l) for l in loops]} verts)")
        for loop in loops:
            ordered, cen = order_loop(loop, pos)
            side = 1 if cen[0] >= 0 else -1
            # Centroid pulled inward/down into the hollow.
            centre = [cen[0] - side * 0.012, cen[1] - 0.004, cen[2]]
            nearest = min(loop, key=lambda i: sum(
                (pos[i][k] - cen[k]) ** 2 for k in range(3)))
            centre_index = len(pos)
            pos.append(centre)
            normals.append([side, 0.0, 0.0])
            uvs.append(list(uvs[nearest]))
            colors.append([255, 255, 255, 255])
            joints.append(list(joints[nearest]))
            weights.append(list(weights[nearest]))
            # Patch copies of the loop vertices with clean
            # colour/normal so the fill does not inherit the
            # dark AO slit that outlined the opening.
            copies = {}
            for i in ordered:
                copies[i] = len(pos)
                pos.append(list(pos[i]))
                n = normals[i]
                blended = [n[0] + side, n[1], n[2]]
                length = math.sqrt(sum(t * t for t in blended)) or 1
                normals.append([t / length for t in blended])
                uvs.append(list(uvs[i]))
                colors.append([255, 255, 255, 255])
                joints.append(list(joints[i]))
                weights.append(list(weights[i]))
            ordered = [copies[i] for i in ordered]
            for a, b in zip(ordered, ordered[1:] + ordered[:1]):
                # Winding so the patch faces outward (+-x).
                if side > 0:
                    indices += [centre_index, b, a]
                else:
                    indices += [centre_index, a, b]
        old_accessors = [at[k] for k in
                         ("POSITION", "NORMAL", "TEXCOORD_0",
                          "COLOR_0", "JOINTS_0", "WEIGHTS_0")]
        old_accessors.append(prim["indices"])
        # Append rebuilt attribute arrays as new views.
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
        # Drop the superseded attribute views so the model
        # does not carry both copies (measured +429KB).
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
    gltf.setdefault("extras", {})["armpitFilled"] = True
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
    print(f"filled {path} ({total} bytes)")


if __name__ == "__main__":
    main()
