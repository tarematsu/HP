#!/usr/bin/env python3
"""Rebuild the bust as two smooth bowl-shaped domes.

2026-12-23 user feedback: incremental enlargement /
smoothing kept making the bust worse; make an ideal
bowl shape instead. Rather than displacing the old
surface, each lobe is replaced by an analytic dome:
a chest-wall base surface plus a radial profile
H * (1 - r^2) ** e over an elliptical footprint
(centres x +-0.033, y 0.844; radii x 0.037,
y 0.054 above / 0.047 below the centre). The exponent
grows toward the top (tangent-continuous upper root)
and shrinks underneath (full underside with a soft
fold). The footprint inner edges overlap slightly so
the valley stays shallow, and the outer edges land on
the torso sides. Because the dome depends on |x| only,
the two lobes are mirror-symmetric by construction;
the pink-dot neighbourhoods are also eased onto the
symmetric apex positions.

Only front-facing Skin vertices are moved (gated by
original z and normal), so armpit / shoulder seam
vertices that share the footprint xy stay put. The
bustOriginal morph is rewritten as (old delta -
displacement), so the outfit-worn shape is unchanged.
Normals are recomputed weld-averaged.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 make-felis-bowl-bust.py <glb>
"""
import json
import struct
import sys

import numpy as np

CX = 0.033
CY = 0.844
RX = 0.037
RY_TOP = 0.054
RY_BOTTOM = 0.047
HEIGHT = 0.040
EXPONENT = 0.74
PINK_UV = [(-1, (0.4723, 0.1579)), (1, (0.5277, 0.1579))]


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


def chest_base(pos):
    """Chest-wall surface under the domes, from measured
    centreline heights minus lateral curvature."""
    cz = np.interp(
        pos[:, 1],
        [0.70, 0.76, 0.80, 0.84, 0.88, 0.90, 0.92, 0.96],
        [0.088, 0.084, 0.079, 0.077, 0.073, 0.068, 0.058, 0.040])
    return cz - 5.2 * pos[:, 0] ** 2


def ellipse(pos):
    dx = (np.abs(pos[:, 0]) - CX) / RX
    ry = np.where(pos[:, 1] >= CY, RY_TOP, RY_BOTTOM)
    dy = (pos[:, 1] - CY) / ry
    return np.sqrt(dx * dx + dy * dy), dx, dy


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
        remap[i] = len(views)
        views.append({**view, "byteOffset": len(out)})
        out.extend(binary[start:start + view["byteLength"]])
    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            acc["bufferView"] = remap[acc["bufferView"]]
        sp = acc.get("sparse")
        if sp:
            sp["indices"]["bufferView"] = \
                remap[sp["indices"]["bufferView"]]
            sp["values"]["bufferView"] = \
                remap[sp["values"]["bufferView"]]
    for img in gltf.get("images", []):
        if "bufferView" in img:
            img["bufferView"] = remap[img["bufferView"]]
    gltf["bufferViews"] = views
    return out


def apex(pos, side):
    m = ((np.sign(pos[:, 0]) == side) & (pos[:, 1] > 0.75)
         & (pos[:, 1] < 0.93) & (np.abs(pos[:, 0]) < 0.09))
    i = np.where(m)[0][np.argmax(pos[m, 2])]
    return [round(float(v), 4) for v in pos[i]]


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustBowl"):
        raise SystemExit("already applied")
    skin = next(m for m in gltf["meshes"] if m.get("name") == "Skin")
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    prim = skin["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    nor = accessor(gltf, binary, prim["attributes"]["NORMAL"])
    uv = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    before = {s: apex(pos, s) for s in (-1, 1)}

    new = pos.copy()
    # Ease each pink-dot neighbourhood onto the symmetric
    # apex xy so the dots sit at the dome centres.
    for side, centre_uv in PINK_UV:
        i = int(np.argmin(((uv - centre_uv) ** 2).sum(axis=1)))
        dist = np.linalg.norm(pos[:, :2] - pos[i, :2], axis=1)
        w = 0.72 * np.exp(-((dist / 0.016) ** 2))
        w *= smoothstep(0.03, 0.06, pos[:, 2])
        target = np.array([side * CX, CY])
        new[:, :2] += (target - pos[:, :2]) * w[:, None]

    r, _dx, dy = ellipse(new)
    dome = np.zeros(len(pos))
    inside = r < 1.0
    dir_y = np.zeros(len(pos))
    dir_y[inside] = dy[inside] / np.maximum(r[inside], 1e-6)
    dome[inside] = HEIGHT * np.power(
        1.0 - r[inside] ** 2, EXPONENT + 0.28 * dir_y[inside])
    target_z = chest_base(new) + dome

    # Blend current -> dome over a wider footprint; the
    # upper root blends over a longer run than the fold.
    outer = 1.16 + 0.30 * np.clip(dy / np.maximum(r, 1e-6), 0, 1)
    w = smoothstep(0.0, 1.0, (outer - r) / (outer - 0.90))
    # Front-facing gate: keep armpit/shoulder seam verts
    # (same xy, low z, side/back normals) untouched.
    w *= np.maximum(
        smoothstep(0.030, 0.050, pos[:, 2]),
        smoothstep(0.25, 0.55, nor[:, 2])
        * smoothstep(0.015, 0.035, pos[:, 2]))
    w *= np.abs(pos[:, 0]) < 0.085
    new[:, 2] = pos[:, 2] + (target_z - pos[:, 2]) * w

    disp = new - pos
    moved = np.linalg.norm(disp, axis=1)
    old_delta = accessor(
        gltf, binary, prim["targets"][morph_i]["POSITION"])
    overwrite(gltf, binary, prim["attributes"]["POSITION"], new)
    indices = accessor(gltf, binary, prim["indices"]).astype(int) \
        .reshape(-1, 3)
    overwrite(gltf, binary, prim["attributes"]["NORMAL"],
              recompute_normals(new, indices))
    morph_verts = append_sparse_morph(
        gltf, binary, old_delta - disp,
        prim["targets"][morph_i]["POSITION"])
    binary = compact_binary(gltf, binary)
    extras["bustBowl"] = {
        "centre": [CX, CY],
        "radii": [RX, RY_TOP, RY_BOTTOM],
        "heightMm": round(HEIGHT * 1000),
        "profile": "H*(1-r^2)^(0.74+0.28*dirY)",
        "apexBefore": [before[-1], before[1]],
        "apexAfter": [apex(new, -1), apex(new, 1)],
        "movedVerts": int((moved > 0.001).sum()),
        "maxMoveMm": round(float(moved.max()) * 1000, 1),
        "morphVerts": morph_verts,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = write_glb(path, gltf, binary)
    print(f"bowl bust {extras['bustBowl']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
