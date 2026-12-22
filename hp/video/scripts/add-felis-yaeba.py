#!/usr/bin/env python3
"""Add a single yaeba (snaggle fang) to Felis.

2026-12-23 user request: "add a yaeba". One small
upper canine on her left side (x +0.0082, screen
right), built as a tapered elliptical-ring tooth
appended to the Mouth primitive so it shares the
Mouth material (white teeth region of the CC0 mouth
texture, no outline shell) and the Head skin weight.

The root (y 0.993, front z 0.065) hides behind the
upper lip; the tooth emerges at the lip groove
(y about 0.987, z 0.0645) and the tip (y 0.9816)
peeks about 5mm below the lip line over the lower
lip, the classic moe yaeba read even with the mouth
closed. Root width 5.4mm tapering to a point, with
a slight inward/forward lean toward the tip.

Morph deltas are a rigid translation copied from the
neighbouring upper-teeth vertices (uv v < 0.1,
u < 0.5, x 0.003..0.014), so the fang rises with
the upper teeth when the mouth opens and follows
the mouth corner on smile/joy instead of floating.

Run once on felis-base.glb; extras flag guards
reruns. Usage: python3 add-felis-yaeba.py <glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)

SEG = 10
# (y, centre x, centre z, radius x, radius z), root -> tip
RINGS = [
    (0.9930, 0.0082, 0.0630, 0.0021, 0.0014),
    (0.9912, 0.0082, 0.0634, 0.00265, 0.00165),
    (0.9892, 0.0082, 0.0638, 0.0027, 0.0017),
    (0.9872, 0.0081, 0.0642, 0.00255, 0.00165),
    (0.9852, 0.0080, 0.0644, 0.00215, 0.0015),
    (0.9834, 0.0078, 0.0645, 0.00155, 0.00125),
]
TIP = (0.0076, 0.9816, 0.0645)


def fang_geometry():
    pos, uv = [], []
    for ri, (y, cx, cz, rx, rz) in enumerate(RINGS):
        v = 0.05 + 0.24 * ri / (len(RINGS) - 1)
        for j in range(SEG):
            t = 2 * np.pi * j / SEG
            pos.append([cx + rx * np.sin(t), y,
                        cz + rz * np.cos(t)])
            uv.append([0.15 + 0.07 * np.sin(t), v])
    tip = len(pos)
    pos.append(list(TIP))
    uv.append([0.15, 0.34])
    cap = len(pos)
    y, cx, cz, _, _ = RINGS[0]
    pos.append([cx, y + 0.0008, cz])
    uv.append([0.15, 0.04])
    tris = []
    for ri in range(len(RINGS) - 1):
        for j in range(SEG):
            a = ri * SEG + j
            b = ri * SEG + (j + 1) % SEG
            c = (ri + 1) * SEG + j
            d = (ri + 1) * SEG + (j + 1) % SEG
            tris += [[a, c, b], [b, c, d]]
    base = (len(RINGS) - 1) * SEG
    for j in range(SEG):
        tris.append([base + j, tip, base + (j + 1) % SEG])
        tris.append([cap, (j + 1) % SEG, j])
    pos = np.array(pos)
    tris = np.array(tris)
    # Outward winding check: the front vertex (ring 2,
    # segment 0, z maximum) must get a +z normal.
    normals = bowl.recompute_normals(pos, tris)
    if normals[2 * SEG, 2] < 0:
        tris = tris[:, ::-1]
    normals = bowl.recompute_normals(pos, tris)
    return pos, normals, np.array(uv), tris


def append_accessor(gltf, binary, rows, dtype, atype, reuse,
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
                             np.dtype("<u2"): 5123,
                             np.dtype("u1"): 5121}[np.dtype(dtype)],
           "count": len(rows), "type": atype}
    if normalized:
        acc["normalized"] = True
    if np.dtype(dtype) == np.dtype("<f4"):
        arr = np.asarray(rows, np.float64)
        acc["min"] = [float(v) for v in arr.min(axis=0)]
        acc["max"] = [float(v) for v in arr.max(axis=0)]
    gltf["accessors"][reuse] = acc
    return reuse


def append_sparse_morph(gltf, binary, deltas, reuse):
    moved = np.where(np.abs(deltas).max(axis=1) > 1e-7)[0]
    while len(binary) % 4:
        binary.append(0)
    idx_off = len(binary)
    binary.extend(moved.astype("<u2").tobytes())
    while len(binary) % 4:
        binary.append(0)
    val_off = len(binary)
    binary.extend(deltas[moved].astype("<f4").tobytes())
    gltf["bufferViews"].append(
        {"buffer": 0, "byteOffset": idx_off,
         "byteLength": len(moved) * 2})
    gltf["bufferViews"].append(
        {"buffer": 0, "byteOffset": val_off,
         "byteLength": len(moved) * 12})
    gltf["accessors"][reuse] = {
        "componentType": 5126, "count": len(deltas),
        "type": "VEC3",
        "sparse": {
            "count": int(len(moved)),
            "indices": {"bufferView": len(gltf["bufferViews"]) - 2,
                        "componentType": 5123},
            "values": {"bufferView": len(gltf["bufferViews"]) - 1}},
        "min": [float(v) for v in deltas.min(axis=0)],
        "max": [float(v) for v in deltas.max(axis=0)]}
    return int(len(moved))


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    if gltf.get("extras", {}).get("yaeba"):
        raise SystemExit("yaeba already added")
    body = next(m for m in gltf["meshes"]
                if m.get("name") == "Body")
    mouth_mat = next(i for i, m in enumerate(gltf["materials"])
                     if m.get("name") == "Mouth")
    prim = next(p for p in body["primitives"]
                if p["material"] == mouth_mat)
    names = body["extras"]["targetNames"]

    pos = bowl.accessor(gltf, binary, prim["attributes"]["POSITION"])
    nor = bowl.accessor(gltf, binary, prim["attributes"]["NORMAL"])
    uv = bowl.accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    joints = bowl.accessor(
        gltf, binary, prim["attributes"]["JOINTS_0"]).astype(np.uint8)
    weights = bowl.accessor(
        gltf, binary, prim["attributes"]["WEIGHTS_0"]).astype(np.uint8)
    idx = bowl.accessor(gltf, binary, prim["indices"]) \
        .astype(int).reshape(-1, 3)
    deltas = [bowl.accessor(gltf, binary, t["POSITION"])
              for t in prim["targets"]]

    # Upper-teeth reference verts for the morph follow.
    ref = ((uv[:, 1] < 0.1) & (uv[:, 0] < 0.5)
           & (pos[:, 0] > 0.003) & (pos[:, 0] < 0.014)
           & (pos[:, 2] > 0.055))
    if ref.sum() < 3:
        raise SystemExit(f"upper teeth reference too small: {ref.sum()}")
    follow = [d[ref].mean(axis=0) for d in deltas]
    for name, f in zip(names, follow):
        print(name, "follow", np.round(f, 4), "ref", int(ref.sum()))

    fpos, fnor, fuv, ftris = fang_geometry()
    offset = len(pos)
    new_pos = np.vstack([pos, fpos])
    new_nor = np.vstack([nor, fnor])
    new_uv = np.vstack([uv, fuv])
    new_joints = np.vstack(
        [joints, np.tile(joints[0], (len(fpos), 1))])
    new_weights = np.vstack(
        [weights, np.tile(weights[0], (len(fpos), 1))])
    new_idx = np.vstack([idx, ftris + offset])

    append_accessor(gltf, binary, new_pos, "<f4", "VEC3",
                    prim["attributes"]["POSITION"])
    append_accessor(gltf, binary, new_nor, "<f4", "VEC3",
                    prim["attributes"]["NORMAL"])
    append_accessor(gltf, binary, new_uv, "<f4", "VEC2",
                    prim["attributes"]["TEXCOORD_0"])
    append_accessor(gltf, binary, new_joints, "u1", "VEC4",
                    prim["attributes"]["JOINTS_0"])
    append_accessor(gltf, binary, new_weights, "u1", "VEC4",
                    prim["attributes"]["WEIGHTS_0"],
                    normalized=True)
    append_accessor(gltf, binary, new_idx.reshape(-1), "<u2",
                    "SCALAR", prim["indices"])
    for target, delta, f in zip(prim["targets"], deltas, follow):
        grown = np.vstack([delta, np.tile(f, (len(fpos), 1))])
        append_sparse_morph(gltf, binary, grown, target["POSITION"])

    gltf.setdefault("extras", {})["yaeba"] = {
        "side": "left",
        "centreX": 0.0082,
        "tipY": TIP[1],
        "rootWidthMm": 5.4,
        "addedVerts": int(len(fpos)),
        "addedTris": int(len(ftris)),
        "morphFollow": "upperTeeth",
    }
    binary = bowl.compact_binary(gltf, binary)
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"verts {len(pos)}->{len(new_pos)} "
          f"tris {len(idx)}->{len(new_idx)} bytes {total}")


if __name__ == "__main__":
    main()
