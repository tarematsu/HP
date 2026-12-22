#!/usr/bin/env python3
"""Restore the bust to its pre-enlargement shape.

2026-12-23 user feedback: revert the bust for now. The
enlargement (adjust-felis-white-bust-hair.py) plus the
later smoothing (polish-felis-bust-shape.py) and the
symmetrize/point/widen pass are undone by blending the
Skin primitive back toward the GLB from just before the
enlargement (commit a4d4676ac), inside a smooth bust
mask only, so the neck curve, hair, face and the
under-bust gap patch keep their current state. The nine
gap-patch vertices (appended after the reference vertex
count) follow the average displacement of their nearest
reference vertices.

The bustOriginal morph is rewritten so the outfit-worn
shape (base + morph) is exactly what it is now; only
the bare-body shape returns to the original size.
Under-bust vertex-colour AO softened by the smoothing
pass is blended back with the same mask.

Usage: python3 restore-felis-bust.py <felis-base.glb> <reference.glb>
Run once; extras flag guards reruns.
"""
import json
import struct
import sys

import numpy as np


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


def overwrite(gltf, binary, index, rows, dtype=np.float32):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    raw = np.asarray(rows, dtype).tobytes()
    binary[start:start + len(raw)] = raw
    if dtype == np.float32:
        acc["min"] = [float(v) for v in np.min(rows, axis=0)]
        acc["max"] = [float(v) for v in np.max(rows, axis=0)]


def mesh(gltf, name):
    return next(m for m in gltf["meshes"] if m.get("name") == name)


def smoothstep(a, b, v):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def bust_mask(pos):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    return (smoothstep(0.68, 0.74, y)
            * (1 - smoothstep(0.92, 0.97, y))
            * (1 - smoothstep(0.10, 0.13, np.abs(x)))
            * smoothstep(-0.02, 0.01, z))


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
    return int(len(moved))


def compact_binary(gltf, binary):
    """Drop bufferViews orphaned by the replaced morph."""
    referenced = set()
    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            referenced.add(acc["bufferView"])
        sp = acc.get("sparse")
        if sp:
            referenced.add(sp["indices"]["bufferView"])
            referenced.add(sp["values"]["bufferView"])
    for img in gltf.get("images", []):
        if "bufferView" in img:
            referenced.add(img["bufferView"])
    remap = {}
    out = bytearray()
    views = []
    for i, view in enumerate(gltf["bufferViews"]):
        if i not in referenced:
            continue
        while len(out) % 4:
            out.append(0)
        start = view.get("byteOffset", 0)
        chunk = binary[start:start + view["byteLength"]]
        remap[i] = len(views)
        views.append({**view, "byteOffset": len(out)})
        out.extend(chunk)
    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            acc["bufferView"] = remap[acc["bufferView"]]
        sp = acc.get("sparse")
        if sp:
            sp["indices"]["bufferView"] = remap[
                sp["indices"]["bufferView"]]
            sp["values"]["bufferView"] = remap[
                sp["values"]["bufferView"]]
    for img in gltf.get("images", []):
        if "bufferView" in img:
            img["bufferView"] = remap[img["bufferView"]]
    gltf["bufferViews"] = views
    return out


def apex(pos):
    m = ((np.abs(pos[:, 0]) > 0.02) & (np.abs(pos[:, 0]) < 0.08)
         & (pos[:, 1] > 0.75) & (pos[:, 1] < 0.95))
    i = np.where(m)[0][np.argmax(pos[m, 2])]
    return [round(float(v), 4) for v in pos[i]]


def main():
    path, ref_path = sys.argv[1], sys.argv[2]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustRestored"):
        raise SystemExit("already restored")
    ref_gltf, ref_binary = read_glb(ref_path)

    skin = mesh(gltf, "Skin")
    prim = skin["primitives"][0]
    ref_prim = mesh(ref_gltf, "Skin")["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    ref_pos = accessor(ref_gltf, ref_binary,
                       ref_prim["attributes"]["POSITION"])
    n_ref = len(ref_pos)
    if len(pos) < n_ref:
        raise SystemExit("current skin smaller than reference")
    uv = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    ref_uv = accessor(ref_gltf, ref_binary,
                      ref_prim["attributes"]["TEXCOORD_0"])
    if np.abs(uv[:n_ref] - ref_uv).max() > 1e-6:
        raise SystemExit("vertex correspondence check failed (UV)")

    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    morph_acc = prim["targets"][morph_i]["POSITION"]
    old_delta = accessor(gltf, binary, morph_acc)
    outfit_pos = pos + old_delta  # keep outfit shape exact

    weight = bust_mask(ref_pos)
    new_pos = pos.copy()
    new_pos[:n_ref] = pos[:n_ref] + (ref_pos - pos[:n_ref]) \
        * weight[:, None]
    # Gap-patch vertices appended after the reference count:
    # follow the mean displacement of nearest reference verts.
    disp = new_pos[:n_ref] - pos[:n_ref]
    for i in range(n_ref, len(pos)):
        d = np.linalg.norm(ref_pos - pos[i], axis=1)
        near = np.argsort(d)[:24]
        w = 1.0 / (d[near] + 0.002)
        new_pos[i] = pos[i] + (disp[near] * w[:, None]).sum(axis=0) \
            / w.sum()

    moved = np.linalg.norm(new_pos - pos, axis=1)
    overwrite(gltf, binary, prim["attributes"]["POSITION"], new_pos)
    indices = accessor(gltf, binary, prim["indices"]).astype(int) \
        .reshape(-1, 3)
    overwrite(gltf, binary, prim["attributes"]["NORMAL"],
              recompute_normals(new_pos, indices))

    # Restore under-bust AO colours with the same mask.
    if "COLOR_0" in prim["attributes"] \
            and "COLOR_0" in ref_prim["attributes"]:
        colors = accessor(gltf, binary, prim["attributes"]["COLOR_0"])
        ref_colors = accessor(ref_gltf, ref_binary,
                              ref_prim["attributes"]["COLOR_0"])
        if colors.shape[1] == ref_colors.shape[1]:
            blended = colors.copy()
            blended[:n_ref] = colors[:n_ref] + (
                ref_colors - colors[:n_ref]) * weight[:, None]
            overwrite(gltf, binary, prim["attributes"]["COLOR_0"],
                      np.clip(np.rint(blended), 0, 255), np.uint8)

    morph_verts = append_sparse_morph(
        gltf, binary, outfit_pos - new_pos, morph_acc)
    binary = compact_binary(gltf, binary)
    extras["bustRestored"] = {
        "reference": "a4d4676ac",
        "apexBefore": apex(pos),
        "apexAfter": apex(new_pos),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "movedVerts": int((moved > 0.001).sum()),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = write_glb(path, gltf, binary)
    print(f"bust restored {extras['bustRestored']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
