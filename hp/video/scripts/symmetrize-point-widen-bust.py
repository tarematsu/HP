#!/usr/bin/env python3
"""Symmetrize the bust, point each apex, widen it slightly.

2026-12-23 user feedback: make the bust reasonably
left-right symmetric, bring each tip to a single point,
and widen the bust a little.

The apex was a plateau: many vertices shared z ~0.111
spread over x 0.033..0.052, y 0.83..0.856 on each side,
so the tip read as a flat patch instead of a point.

Steps, all on the Skin primitive, position-field based
so UV-seam duplicates move together:
1. Mirror-average: each bust-region vertex blends toward
   the average with its mirrored counterpart (nearest
   vertex to (-x, y, z) within 3mm), faded at the region
   edges so the rest of the torso is untouched.
2. Widen: outward push peaking near |x| 0.060, moving
   the outer edge about 3mm per side.
3. Point the apex: vertices near (0.047, 0.845) are
   pulled toward that centre in xy and pushed forward
   up to 6.5mm with a tight gaussian, so one vertex stands
   as the single tip of a smooth cone.

The bustOriginal morph is rewritten as
(old delta - displacement), so the outfit-worn shape is
exactly what it was before. Normals are recomputed
weld-averaged.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 symmetrize-point-widen-bust.py <glb>
"""
import json
import struct
import sys

import numpy as np

APEX_X = 0.047
APEX_Y = 0.845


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


DT = {5126: "f4", 5123: "u2", 5125: "u4", 5121: "u1"}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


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


def overwrite(gltf, binary, index, rows):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    raw = np.asarray(rows, np.float32).tobytes()
    binary[start:start + len(raw)] = raw
    acc["min"] = [float(v) for v in np.min(rows, axis=0)]
    acc["max"] = [float(v) for v in np.max(rows, axis=0)]


def smoothstep(a, b, v):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def symmetrize(pos):
    """Blend bust-region verts toward their mirror average."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    w = (smoothstep(0.74, 0.79, y) * (1 - smoothstep(0.90, 0.93, y))
         * (1 - smoothstep(0.10, 0.12, np.abs(x)))
         * smoothstep(-0.01, 0.02, z))
    region = np.where(w > 0.01)[0]
    # 1mm grid hash for mirror counterpart lookup.
    grid = {}
    for i in region:
        key = tuple(np.round(pos[i] / 0.001).astype(int))
        grid.setdefault(key, []).append(i)
    out = pos.copy()
    matched = 0
    for i in region:
        target = np.array([-pos[i, 0], pos[i, 1], pos[i, 2]])
        base = np.round(target / 0.001).astype(int)
        best, best_d = None, 0.003
        for dx in (-2, -1, 0, 1, 2):
            for dy in (-2, -1, 0, 1, 2):
                for dz in (-2, -1, 0, 1, 2):
                    for j in grid.get(tuple(base + [dx, dy, dz]), []):
                        d = np.linalg.norm(pos[j] - target)
                        if d < best_d:
                            best, best_d = j, d
        if best is None:
            continue
        matched += 1
        avg = np.array([
            np.sign(pos[i, 0]) * (abs(pos[i, 0]) + abs(pos[best, 0])) / 2,
            (pos[i, 1] + pos[best, 1]) / 2,
            (pos[i, 2] + pos[best, 2]) / 2])
        if abs(pos[i, 0]) < 0.002:
            avg[0] = 0.0
        out[i] = pos[i] + (avg - pos[i]) * (0.85 * w[i])
    return out, matched


def widen_and_point(pos):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    front = np.clip(z / 0.03, 0.0, 1.0)
    out = pos.copy()
    # Widen: outer edge moves ~3mm per side.
    out[:, 0] += (np.sign(x) * 0.006
                  * np.exp(-(((np.abs(x) - 0.060) / 0.040) ** 2))
                  * np.exp(-(((y - APEX_Y) / 0.06) ** 2)) * front)
    # Point each apex at (APEX_X, APEX_Y).
    x, y = out[:, 0], out[:, 1]
    r2 = ((np.abs(x) - APEX_X) / 0.026) ** 2 + ((y - APEX_Y) / 0.030) ** 2
    pull = 0.55 * np.exp(-r2 * 1.8) * front
    out[:, 0] += (np.sign(x) * APEX_X - x) * pull
    out[:, 1] += (APEX_Y - y) * pull
    out[:, 2] += 0.0065 * np.exp(-r2 * 2.5) * front
    return out


def recompute_normals(pos, indices):
    tris = pos[indices]
    n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    normals = np.zeros_like(pos)
    for corner in range(3):
        np.add.at(normals, indices[:, corner], n)
    keys = {}
    for i, p in enumerate(pos):
        keys.setdefault(tuple(np.round(p, 4)), []).append(i)
    for group in keys.values():
        if len(group) > 1:
            normals[group] = normals[group].mean(axis=0)
    length = np.linalg.norm(normals, axis=1, keepdims=True)
    return normals / np.where(length == 0, 1.0, length)


def append_sparse_morph(gltf, binary, deltas, reuse_index):
    moved = np.where(np.abs(deltas).max(axis=1) > 0.0005)[0]
    while len(binary) % 4:
        binary.append(0)
    idx_off = len(binary)
    binary.extend(moved.astype("<u4").tobytes())
    while len(binary) % 4:
        binary.append(0)
    val_off = len(binary)
    binary.extend(deltas[moved].astype("<f4").tobytes())
    gltf["bufferViews"].append({
        "buffer": 0, "byteOffset": idx_off,
        "byteLength": len(moved) * 4})
    gltf["bufferViews"].append({
        "buffer": 0, "byteOffset": val_off,
        "byteLength": len(moved) * 12})
    # Reuse the old morph accessor slot so its bufferViews
    # become orphaned and compact_binary can drop them.
    gltf["accessors"][reuse_index] = {
        "componentType": 5126, "count": len(deltas),
        "type": "VEC3",
        "sparse": {
            "count": int(len(moved)),
            "indices": {"bufferView": len(gltf["bufferViews"]) - 2,
                        "componentType": 5125},
            "values": {"bufferView": len(gltf["bufferViews"]) - 1}},
        "min": [float(v) for v in deltas.min(axis=0)],
        "max": [float(v) for v in deltas.max(axis=0)]}
    return reuse_index, int(len(moved))


def compact_binary(gltf, binary):
    """Drop bufferViews orphaned by the replaced morph."""
    referenced = set()
    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            referenced.add(acc["bufferView"])
        sparse = acc.get("sparse")
        if sparse:
            referenced.add(sparse["indices"]["bufferView"])
            referenced.add(sparse["values"]["bufferView"])
    for image in gltf.get("images", []):
        if "bufferView" in image:
            referenced.add(image["bufferView"])
    remap = {}
    new_binary = bytearray()
    new_views = []
    for i, view in enumerate(gltf["bufferViews"]):
        if i not in referenced:
            continue
        while len(new_binary) % 4:
            new_binary.append(0)
        start = view.get("byteOffset", 0)
        remap[i] = len(new_views)
        new_view = dict(view)
        new_view["byteOffset"] = len(new_binary)
        new_views.append(new_view)
        new_binary.extend(binary[start:start + view["byteLength"]])
    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            acc["bufferView"] = remap[acc["bufferView"]]
        sparse = acc.get("sparse")
        if sparse:
            sparse["indices"]["bufferView"] = \
                remap[sparse["indices"]["bufferView"]]
            sparse["values"]["bufferView"] = \
                remap[sparse["values"]["bufferView"]]
    for image in gltf.get("images", []):
        if "bufferView" in image:
            image["bufferView"] = remap[image["bufferView"]]
    gltf["bufferViews"] = new_views
    return new_binary


def apex_stats(pos):
    stats = {}
    for side, name in ((-1, "left"), (1, "right")):
        m = ((np.sign(pos[:, 0]) == side) & (pos[:, 1] > 0.7)
             & (pos[:, 1] < 0.95) & (np.abs(pos[:, 0]) < 0.16))
        idx = np.where(m)[0][np.argsort(-pos[m, 2])[:2]]
        stats[name] = {
            "apex": [round(float(v), 4) for v in pos[idx[0]]],
            "secondZ": round(float(pos[idx[1], 2]), 4),
        }
    band = (np.abs(pos[:, 1] - APEX_Y) < 0.01) & (pos[:, 2] > 0.02) \
        & (np.abs(pos[:, 0]) < 0.16)
    stats["halfWidthMm"] = round(float(np.abs(pos[band, 0]).max()) * 1000, 1)
    return stats


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustSymmetrizedPointedWidened"):
        raise SystemExit("already applied")
    skin = next(m for m in gltf["meshes"] if m.get("name") == "Skin")
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    prim = skin["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    before = apex_stats(pos)
    sym, matched = symmetrize(pos)
    new_pos = widen_and_point(sym)
    disp = new_pos - pos
    old_delta = accessor(
        gltf, binary, prim["targets"][morph_i]["POSITION"])
    overwrite(gltf, binary, prim["attributes"]["POSITION"], new_pos)
    indices = accessor(gltf, binary, prim["indices"]).astype(int) \
        .reshape(-1, 3)
    overwrite(gltf, binary, prim["attributes"]["NORMAL"],
              recompute_normals(new_pos, indices))
    acc, moved = append_sparse_morph(
        gltf, binary, old_delta - disp,
        prim["targets"][morph_i]["POSITION"])
    prim["targets"][morph_i]["POSITION"] = acc
    after = apex_stats(new_pos)
    extras["bustSymmetrizedPointedWidened"] = {
        "mirrorMatched": matched, "before": before, "after": after,
        "morphVerts": moved,
    }
    binary = compact_binary(gltf, binary)
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = write_glb(path, gltf, binary)
    print(f"matched {matched} before {before}")
    print(f"after {after}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
