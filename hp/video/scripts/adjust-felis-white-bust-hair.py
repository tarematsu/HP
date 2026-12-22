#!/usr/bin/env python3
"""Halve the white strands, enlarge the bust, settle hair/ears.

2026-12-23 user feedback: the added white strands look
unnatural -- halve count, length and thickness. Enlarge
the bust with its centre of mass toward the front and
down. Compress the hair slightly vertically and move it
a little forward and down; move the cat ears down too.

White strands: the ribbon primitive built by
add-white-hair-strands.py is edited in place. Seven of
the fourteen strands (balanced front/side/back) keep
only their root half of centres at half width, tapering
to a point; the rest collapse to degenerate triangles.
No accessor layout changes.

Bust: a smooth gaussian field on the Skin primitive,
centred slightly below the apex (y 0.84 vs apex ~0.87)
pushing forward (+z up to 16mm), down (-y up to 7mm)
and outward, so the added mass sits front-and-low
rather than as a high hemisphere. The field depends
only on position, so UV-seam duplicate vertices move
together and the surface stays closed; normals are
recomputed weld-averaged. The bustOriginal morph is
rewritten as (old delta - this displacement), so the
outfit-worn shape is exactly what it was before.

Hair (both primitives, white strands included) and the
hairpin: y compressed x0.95 about the head centre,
then 8mm down and 6mm forward. Cat ears: 10mm down.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 adjust-felis-white-bust-hair.py <felis-base.glb>
"""
import json
import math
import struct
import sys

import numpy as np

# Strand order/counts from add-white-hair-strands.py:
# (name, centreline samples); verts = 2 per sample.
STRANDS = [
    ("bangs-l", 16), ("bangs-c", 16), ("bangs-r", 16),
    ("crown-l", 16), ("crown-r", 16),
    ("lock-l", 21), ("lock-r", 21),
    ("side-l", 16), ("side-r", 16),
    ("side2-l", 16), ("side2-r", 16),
    ("back-l", 16), ("back-c", 16), ("back-r", 16),
]
KEEP = {"bangs-c", "crown-l", "lock-r", "side-l",
        "side2-r", "back-l", "back-c"}

HAIR_Y_CENTRE = 1.045
HAIR_Y_SCALE = 0.95
HAIR_DY = -0.008
HAIR_DZ = 0.006
EAR_DY = -0.010

BUST_DZ = 0.016
BUST_DY = -0.007
BUST_DX = 0.006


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
    """Dense copy of an accessor (sparse morphs expanded)."""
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


def mesh(gltf, name):
    return next(m for m in gltf["meshes"] if m.get("name") == name)


def halve_white_strands(gltf, binary):
    hair = mesh(gltf, "Hair.001")
    prim = next(
        p for p in hair["primitives"]
        if gltf["materials"][p["material"]]["name"] == "WhiteStrand")
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    total = sum(c * 2 for _, c in STRANDS)
    if len(pos) != total:
        raise SystemExit(f"white verts {len(pos)} != {total}")
    out = pos.copy()
    base = 0
    kept = []
    for name, centres in STRANDS:
        verts = pos[base:base + centres * 2].reshape(centres, 2, 3)
        mid = verts.mean(axis=1)
        if name in KEEP:
            keep_n = (centres + 1) // 2  # root half of the length
            for i in range(centres):
                if i < keep_n:
                    # Half thickness; last kept point tapers
                    # almost to a point so the cut reads as a tip.
                    scale = 0.5 * (0.15 if i == keep_n - 1 else 1.0)
                    out[base + 2 * i] = mid[i] + (verts[i, 0] - mid[i]) * scale
                    out[base + 2 * i + 1] = mid[i] + (verts[i, 1] - mid[i]) * scale
                else:
                    out[base + 2 * i] = mid[keep_n - 1]
                    out[base + 2 * i + 1] = mid[keep_n - 1]
            kept.append(name)
        else:
            out[base:base + centres * 2] = mid[0]
        base += centres * 2
    overwrite(gltf, binary, prim["attributes"]["POSITION"], out)
    return kept


def settle_hair_and_ears(gltf, binary):
    for name in ("Hair.001", "Hairpin"):
        for prim in mesh(gltf, name)["primitives"]:
            pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
            pos[:, 1] = HAIR_Y_CENTRE + (pos[:, 1] - HAIR_Y_CENTRE) \
                * HAIR_Y_SCALE + HAIR_DY
            pos[:, 2] += HAIR_DZ
            overwrite(gltf, binary, prim["attributes"]["POSITION"], pos)
            nor = accessor(gltf, binary, prim["attributes"]["NORMAL"])
            nor[:, 1] /= HAIR_Y_SCALE
            nor /= np.linalg.norm(nor, axis=1, keepdims=True)
            overwrite(gltf, binary, prim["attributes"]["NORMAL"], nor)
    for prim in mesh(gltf, "Ear.001")["primitives"]:
        pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
        pos[:, 1] += EAR_DY
        overwrite(gltf, binary, prim["attributes"]["POSITION"], pos)


def bust_displacement(pos):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    lobe = np.exp(-(((np.abs(x) - 0.043) / 0.040) ** 2))
    gy = np.exp(-(((y - 0.840) / 0.070) ** 2))
    front = np.clip(z / 0.055, 0.0, 1.0)
    k = front * gy * (0.15 + 0.85 * lobe)
    # Keep the back and far sides exactly still.
    k = np.where((z > 0.0) & (np.abs(x) < 0.14)
                 & (y > 0.66) & (y < 0.98), k, 0.0)
    disp = np.zeros_like(pos)
    disp[:, 0] = np.sign(x) * BUST_DX * k
    disp[:, 1] = BUST_DY * k
    disp[:, 2] = BUST_DZ * k
    return disp


def recompute_normals(pos, indices):
    tris = pos[indices]
    n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    normals = np.zeros_like(pos)
    for corner in range(3):
        np.add.at(normals, indices[:, corner], n)
    # Weld-average coincident (UV seam) vertices.
    keys = {}
    for i, p in enumerate(pos):
        keys.setdefault(tuple(np.round(p, 4)), []).append(i)
    for group in keys.values():
        if len(group) > 1:
            normals[group] = normals[group].mean(axis=0)
    length = np.linalg.norm(normals, axis=1, keepdims=True)
    return normals / np.where(length == 0, 1.0, length)


def append_sparse_morph(gltf, binary, deltas):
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
    gltf["accessors"].append({
        "componentType": 5126, "count": len(deltas),
        "type": "VEC3",
        "sparse": {
            "count": int(len(moved)),
            "indices": {"bufferView": len(gltf["bufferViews"]) - 2,
                        "componentType": 5125},
            "values": {"bufferView": len(gltf["bufferViews"]) - 1}},
        "min": [float(v) for v in deltas.min(axis=0)],
        "max": [float(v) for v in deltas.max(axis=0)]})
    return len(gltf["accessors"]) - 1, int(len(moved))


def enlarge_bust(gltf, binary):
    skin = mesh(gltf, "Skin")
    names = skin.get("extras", {}).get("targetNames", [])
    morph_i = names.index("bustOriginal")
    prim = skin["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    disp = bust_displacement(pos)
    old_delta = accessor(
        gltf, binary, prim["targets"][morph_i]["POSITION"])
    new_pos = pos + disp
    overwrite(gltf, binary, prim["attributes"]["POSITION"], new_pos)
    indices = accessor(gltf, binary, prim["indices"]).astype(int) \
        .reshape(-1, 3)
    overwrite(gltf, binary, prim["attributes"]["NORMAL"],
              recompute_normals(new_pos, indices))
    # Outfit shape unchanged: morph now also undoes disp.
    acc, moved = append_sparse_morph(gltf, binary, old_delta - disp)
    prim["targets"][morph_i]["POSITION"] = acc
    return {
        "maxForwardMm": round(float(disp[:, 2].max()) * 1000, 1),
        "maxDownMm": round(float(-disp[:, 1].min()) * 1000, 1),
        "movedVerts": int((np.abs(disp).max(axis=1) > 0.001).sum()),
        "morphVerts": moved,
    }


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("whiteBustHairAdjusted"):
        raise SystemExit("already adjusted")
    kept = halve_white_strands(gltf, binary)
    settle_hair_and_ears(gltf, binary)
    bust = enlarge_bust(gltf, binary)
    extras["whiteStrands"] = {
        "count": len(kept), "colour": "white",
        "lengthScale": 0.5, "widthScale": 0.5, "kept": kept,
    }
    extras["whiteBustHairAdjusted"] = {
        "hairYScale": HAIR_Y_SCALE, "hairDy": HAIR_DY,
        "hairDz": HAIR_DZ, "earDy": EAR_DY, "bust": bust,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = write_glb(path, gltf, binary)
    print(f"kept strands {kept}")
    print(f"bust {bust}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
