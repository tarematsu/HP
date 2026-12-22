#!/usr/bin/env python3
"""Smooth the enlarged bust into one continuous curve.

2026-12-23 user feedback: make the bust shape smoother.
After the front-and-low enlargement
(adjust-felis-white-bust-hair.py) each lobe still read a
little conical from the side: a pointy apex, a steep upper
slope into the collarbone and a steep lower slope into the
underbust crease, with the baked AO band re-drawing the
lower step.

This pass, in GLB bind coords (x right, y up, z front):

- masked Taubin smoothing over the front chest (lambda/mu
  pair, so the surface relaxes without the shrinkage plain
  Laplacian smoothing causes; back, shoulders and arms are
  masked out and coincident UV-seam vertices are averaged
  every step so no seam opens),
- a gentle forward fill on the upper and lower slopes and
  a small pull-back at the apex, so the side profile runs
  collarbone -> apex -> underbust as one curve while the
  enlarged size and front-and-low centre of mass stay,
- softens the underbust COLOR_0 AO band so shading does
  not re-draw the crease the geometry just lost,
- recomputes weld-averaged normals,
- rewrites the bustOriginal morph as (old delta - this
  displacement) inside its existing sparse storage
  (indices narrowed to uint16, largest deltas kept), so
  the outfit-worn shape stays the pre-enlargement one
  within ~2mm and the GLB does not grow.

Run once on felis-base.glb; the extras flag guards reruns.
Usage: python3 polish-felis-bust-shape.py <felis-base.glb>
"""
import json
import struct
import sys

import numpy as np

ITERATIONS = 32
LAMBDA = 0.34
MU = -0.36
SLOPE_FILL = 0.008
APEX_BACK = 0.004
AO_LIFT = 0.45

DT = {5126: "f4", 5123: "u2", 5125: "u4", 5121: "u1"}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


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


def overwrite(gltf, binary, index, rows, dtype=np.float32):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    raw = np.asarray(rows, dtype).tobytes()
    if len(raw) > view["byteLength"]:
        raise SystemExit("overwrite exceeds bufferView")
    binary[start:start + len(raw)] = raw
    if dtype == np.float32:
        acc["min"] = [float(v) for v in np.min(rows, axis=0)]
        acc["max"] = [float(v) for v in np.max(rows, axis=0)]


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def weld_groups(pos):
    """Group id per vertex; coincident vertices share a group."""
    ids = {}
    group = np.empty(len(pos), int)
    for i, p in enumerate(pos):
        key = tuple(np.round(p, 5))
        group[i] = ids.setdefault(key, len(ids))
    return group, len(ids)


def average_groups(rows, group, count):
    sums = np.zeros((count, rows.shape[1]))
    np.add.at(sums, group, rows)
    sizes = np.bincount(group, minlength=count)
    return (sums / sizes[:, None])[group]


def recompute_normals(pos, indices, group, group_count):
    tris = pos[indices]
    face = np.cross(tris[:, 1] - tris[:, 0],
                    tris[:, 2] - tris[:, 0])
    normals = np.zeros_like(pos)
    for corner in range(3):
        np.add.at(normals, indices[:, corner], face)
    normals = average_groups(normals, group, group_count)
    length = np.linalg.norm(normals, axis=1, keepdims=True)
    return normals / np.where(length == 0, 1.0, length)


def chest_mask(pos, normals):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    vertical = np.exp(-(((y - 0.855) / 0.078) ** 2))
    lateral = 1.0 - smoothstep(0.082, 0.112, np.abs(x))
    front = smoothstep(-0.018, 0.025, z) * (
        0.35 + 0.65 * smoothstep(-0.45, 0.25, normals[:, 2]))
    lobe = np.exp(-(((np.abs(x) - 0.043) / 0.045) ** 2))
    weight = vertical * lateral * front * (0.30 + 0.70 * lobe)
    inside = (y > 0.70) & (y < 0.98) & (np.abs(x) < 0.12) \
        & (z > -0.025)
    return np.where(inside, weight, 0.0), lobe


def smooth_bust(pos, normals, indices):
    weight, lobe = chest_mask(pos, normals)
    group, group_count = weld_groups(pos)
    # Directed edges for neighbour averaging.
    src = np.concatenate([indices[:, 0], indices[:, 1],
                          indices[:, 2], indices[:, 0],
                          indices[:, 1], indices[:, 2]])
    dst = np.concatenate([indices[:, 1], indices[:, 2],
                          indices[:, 0], indices[:, 2],
                          indices[:, 0], indices[:, 1]])
    degree = np.bincount(src, minlength=len(pos)).astype(float)
    degree[degree == 0] = 1.0

    out = pos.copy()
    for _ in range(ITERATIONS):
        for coeff in (LAMBDA, MU):
            sums = np.zeros_like(out)
            np.add.at(sums, src, out[dst])
            avg = sums / degree[:, None]
            out = out + (avg - out) * (coeff * weight)[:, None]
            out = average_groups(out, group, group_count)

    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    slope = np.exp(-(((y - 0.905) / 0.034) ** 2)) \
        + np.exp(-(((y - 0.795) / 0.034) ** 2))
    apex = np.exp(-(((y - 0.845) / 0.026) ** 2)) * lobe \
        * smoothstep(0.07, 0.105, z)
    out[:, 2] += SLOPE_FILL * np.clip(slope, 0.0, 1.0) * weight \
        - APEX_BACK * apex
    out = average_groups(out, group, group_count)
    return out, weight, group, group_count


def soften_underbust_ao(gltf, binary, prim, pos, weight):
    if "COLOR_0" not in prim["attributes"]:
        return None
    index = prim["attributes"]["COLOR_0"]
    colors = accessor(gltf, binary, index)
    y = pos[:, 1]
    band = np.exp(-(((y - 0.800) / 0.025) ** 2)) * weight
    lift = (AO_LIFT * band)[:, None]
    softened = np.rint(colors + (255.0 - colors) * lift)
    softened = np.clip(softened, 0, 255).astype(np.uint8)
    overwrite(gltf, binary, index, softened, np.uint8)
    return {
        "liftedVerts": int((band > 0.05).sum()),
        "minBefore": int(colors[band > 0.05].min()),
        "minAfter": int(softened[band > 0.05].min()),
    }


def rewrite_bust_morph(gltf, binary, prim, names, disp):
    """Undo this displacement in bustOriginal, in place.

    The existing sparse storage is reused (indices narrowed
    to uint16) so the GLB does not grow; the largest deltas
    are kept, which bounds the outfit-shape error to the
    smallest kept delta (~2mm, well inside the outfit
    anti-poke margin).
    """
    morph_i = names.index("bustOriginal")
    acc_index = prim["targets"][morph_i]["POSITION"]
    acc = gltf["accessors"][acc_index]
    old_delta = accessor(gltf, binary, acc_index)
    new_delta = old_delta - disp
    sparse = acc["sparse"]
    idx_view = gltf["bufferViews"][sparse["indices"]["bufferView"]]
    val_view = gltf["bufferViews"][sparse["values"]["bufferView"]]
    capacity = min(idx_view["byteLength"] // 2,
                   val_view["byteLength"] // 12)
    magnitude = np.abs(new_delta).max(axis=1)
    keep = np.argsort(magnitude)[::-1][:capacity]
    keep = np.sort(keep[magnitude[keep] > 0.0003])
    idx_raw = keep.astype("<u2").tobytes()
    val_raw = new_delta[keep].astype("<f4").tobytes()
    start = idx_view.get("byteOffset", 0)
    binary[start:start + len(idx_raw)] = idx_raw
    idx_view["byteLength"] = len(idx_raw)
    start = val_view.get("byteOffset", 0)
    binary[start:start + len(val_raw)] = val_raw
    val_view["byteLength"] = len(val_raw)
    sparse["count"] = int(len(keep))
    sparse["indices"]["componentType"] = 5123
    acc["min"] = [float(v) for v in new_delta.min(axis=0)]
    acc["max"] = [float(v) for v in new_delta.max(axis=0)]
    omitted = np.delete(magnitude, keep)
    return {
        "morphVerts": int(len(keep)),
        "morphOmittedMaxMm": round(float(omitted.max()) * 1000, 2),
    }


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("bustShapeSmoothed"):
        raise SystemExit("already smoothed")
    skin = next(m for m in gltf["meshes"]
                if m.get("name") == "Skin")
    names = skin.get("extras", {}).get("targetNames", [])
    prim = skin["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    normals = accessor(gltf, binary, prim["attributes"]["NORMAL"])
    indices = accessor(gltf, binary, prim["indices"]) \
        .astype(int).reshape(-1, 3)

    shaped, weight, group, group_count = smooth_bust(
        pos, normals, indices)
    disp = shaped - pos
    overwrite(gltf, binary, prim["attributes"]["POSITION"], shaped)
    overwrite(gltf, binary, prim["attributes"]["NORMAL"],
              recompute_normals(shaped, indices, group, group_count))
    ao = soften_underbust_ao(gltf, binary, prim, pos, weight)
    morph = rewrite_bust_morph(gltf, binary, prim, names, disp)

    bust = (np.abs(pos[:, 0]) < 0.11) & (pos[:, 1] > 0.72) \
        & (pos[:, 1] < 0.97) & (pos[:, 2] > -0.01)
    extras["bustShapeSmoothed"] = {
        "iterations": ITERATIONS,
        "lambda": LAMBDA,
        "mu": MU,
        "slopeFillMm": SLOPE_FILL * 1000,
        "apexBackMm": APEX_BACK * 1000,
        "maxDispMm": round(
            float(np.linalg.norm(disp, axis=1).max()) * 1000, 2),
        "apexZBefore": round(float(pos[bust, 2].max()), 4),
        "apexZAfter": round(float(shaped[bust, 2].max()), 4),
        "ao": ao,
        **morph,
    }
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = write_glb(path, gltf, binary)
    print(f"bust smoothed {extras['bustShapeSmoothed']}")
    print(f"glb {total} bytes")


if __name__ == "__main__":
    main()
