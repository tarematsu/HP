#!/usr/bin/env python3
"""Add a few pure-white single hair strands along the hair flow.

2026-12-23 user request: a few one-strand hairs, pure white,
following the flow of the hair.

Each strand is a designed centreline (bangs, the long front
locks, the side bob, crown sweep, back) projected onto the
nearest hair triangle, lifted 1.3mm along the surface normal
and built as a tapered ribbon ~1.8mm wide. Skin joints/weights
are copied from the nearest hair vertex per centreline point,
so the strands sway with the same hair bones as the clump
under them. The material is untextured pure white; its name
deliberately avoids "hair"/"ear" so the renderer's gold tint
for hair materials does not touch it.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 add-white-hair-strands.py <felis-base.glb>
"""
import json
import math
import struct
import sys

import numpy as np

# (name, control points [(x, y, z), ...], width scale)
# Front is +z; head centre ~ (0, 1.045, 0), hair top 1.155.
STRANDS = [
    # Bangs: three strands down the centre clump.
    ("bangs-l", [(-0.021, 1.128, 0.055), (-0.023, 1.10, 0.072),
                 (-0.022, 1.072, 0.078), (-0.020, 1.048, 0.076)], 1.0),
    ("bangs-c", [(0.003, 1.135, 0.052), (0.002, 1.105, 0.074),
                 (0.003, 1.075, 0.082), (0.004, 1.050, 0.080)], 1.1),
    ("bangs-r", [(0.026, 1.125, 0.052), (0.027, 1.098, 0.068),
                 (0.028, 1.070, 0.072), (0.029, 1.048, 0.068)], 1.0),
    # Crown sweep: from the top flowing forward-down.
    ("crown-l", [(-0.014, 1.152, -0.012), (-0.026, 1.140, 0.022),
                 (-0.036, 1.118, 0.048), (-0.042, 1.092, 0.058)], 0.9),
    ("crown-r", [(0.016, 1.152, -0.014), (0.030, 1.138, 0.020),
                 (0.042, 1.114, 0.044), (0.049, 1.088, 0.052)], 0.9),
    # Long front locks beside the face, down toward the chest.
    ("lock-l", [(-0.058, 1.085, 0.045), (-0.063, 1.045, 0.052),
                (-0.062, 1.000, 0.055), (-0.056, 0.962, 0.058),
                (-0.048, 0.938, 0.060)], 1.0),
    ("lock-r", [(0.058, 1.085, 0.045), (0.064, 1.045, 0.050),
                (0.063, 1.000, 0.053), (0.057, 0.962, 0.056),
                (0.050, 0.940, 0.058)], 1.0),
    # Side bob.
    ("side-l", [(-0.078, 1.085, 0.010), (-0.092, 1.045, 0.008),
                (-0.098, 1.005, 0.002), (-0.096, 0.975, -0.004)], 1.0),
    ("side-r", [(0.078, 1.085, 0.010), (0.092, 1.045, 0.008),
                (0.098, 1.005, 0.002), (0.096, 0.975, -0.004)], 1.0),
    ("side2-l", [(-0.070, 1.105, -0.028), (-0.086, 1.065, -0.030),
                 (-0.094, 1.022, -0.032), (-0.092, 0.990, -0.030)], 0.9),
    ("side2-r", [(0.070, 1.105, -0.028), (0.086, 1.065, -0.030),
                 (0.094, 1.022, -0.032), (0.092, 0.990, -0.030)], 0.9),
    # Back, for when she turns / peeks from the TV.
    ("back-l", [(-0.038, 1.125, -0.052), (-0.050, 1.080, -0.066),
                (-0.056, 1.030, -0.068), (-0.054, 0.990, -0.062)], 1.0),
    ("back-c", [(0.002, 1.140, -0.040), (0.004, 1.095, -0.070),
                (0.005, 1.045, -0.076), (0.006, 1.000, -0.070)], 1.1),
    ("back-r", [(0.042, 1.120, -0.050), (0.054, 1.075, -0.064),
                (0.058, 1.028, -0.066), (0.056, 0.992, -0.060)], 1.0),
]
HALF_WIDTH = 0.0009
LIFT = 0.0013
SAMPLES_PER_SEGMENT = 5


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
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    dt = {5126: "f4", 5123: "u2", 5125: "u4", 5121: "u1"}[acc["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return np.frombuffer(binary, dtype=dt, count=acc["count"] * n,
                         offset=start).reshape(-1, n).copy()


def catmull_rom(points, per_segment):
    pts = [np.array(p, float) for p in points]
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = ext[i:i + 4]
        for j in range(per_segment):
            t = j / per_segment
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t +
                              (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                              (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
    out.append(pts[-1])
    return np.array(out)


def closest_on_triangles(point, tris):
    """Vectorised closest point on each triangle; returns best."""
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    ab, ac, ap = b - a, c - a, point - a
    d1 = np.einsum("ij,ij->i", ab, ap)
    d2 = np.einsum("ij,ij->i", ac, ap)
    # Barycentric via solving the 2x2 normal equations, clamped.
    bb = np.einsum("ij,ij->i", ab, ab)
    bc = np.einsum("ij,ij->i", ab, ac)
    cc = np.einsum("ij,ij->i", ac, ac)
    det = bb * cc - bc * bc
    det = np.where(np.abs(det) < 1e-14, 1e-14, det)
    u = (cc * d1 - bc * d2) / det
    v = (bb * d2 - bc * d1) / det
    u = np.clip(u, 0, 1)
    v = np.clip(v, 0, 1 - u)
    proj = a + ab * u[:, None] + ac * v[:, None]
    dist = np.linalg.norm(proj - point, axis=1)
    i = int(np.argmin(dist))
    return i, proj[i], (1 - u[i] - v[i], u[i], v[i]), dist[i]


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if gltf.get("extras", {}).get("whiteStrands"):
        raise SystemExit("white strands already added")

    hair_mesh = next(m for m in gltf["meshes"] if m.get("name") == "Hair.001")
    prim = hair_mesh["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"]).astype(float)
    nor = accessor(gltf, binary, prim["attributes"]["NORMAL"]).astype(float)
    joints = accessor(gltf, binary, prim["attributes"]["JOINTS_0"])
    weights = accessor(gltf, binary, prim["attributes"]["WEIGHTS_0"]).astype(float)
    idx = accessor(gltf, binary, prim["indices"]).reshape(-1, 3)
    tris = pos[idx]

    verts, norms, jnts, wgts, faces = [], [], [], [], []
    report = []
    for name, control, width_scale in STRANDS:
        curve = catmull_rom(control, SAMPLES_PER_SEGMENT)
        centres, normals, skin = [], [], []
        for point in curve:
            ti, proj, bary, dist = closest_on_triangles(point, tris)
            if dist > 0.02:
                continue
            n = sum(bary[k] * nor[idx[ti][k]] for k in range(3))
            n /= max(np.linalg.norm(n), 1e-9)
            # Skin from the nearest hair vertex of that triangle.
            vi = idx[ti][int(np.argmax(bary))]
            centres.append(proj + n * LIFT)
            normals.append(n)
            skin.append((joints[vi], weights[vi]))
        centres = np.array(centres)
        normals = np.array(normals)
        # Smooth the projected centreline (projection can zigzag
        # between clump shells); keep the ends.
        for _ in range(2):
            centres[1:-1] = (centres[:-2] + 2 * centres[1:-1] +
                             centres[2:]) / 4
        base = len(verts)
        count = len(centres)
        for i in range(count):
            tangent = centres[min(i + 1, count - 1)] - centres[max(i - 1, 0)]
            tangent /= max(np.linalg.norm(tangent), 1e-9)
            side = np.cross(tangent, normals[i])
            side /= max(np.linalg.norm(side), 1e-9)
            # Taper to a point at both ends, widest mid-strand.
            t = i / max(count - 1, 1)
            taper = 0.25 + 0.75 * math.sin(math.pi * min(max(t, 0.02), 0.98)) ** 0.6
            half = HALF_WIDTH * width_scale * taper
            for sign in (-1, 1):
                verts.append(centres[i] + side * half * sign)
                norms.append(normals[i])
                jnts.append(skin[i][0])
                wgts.append(skin[i][1])
            if i > 0:
                a, b = base + 2 * (i - 1), base + 2 * i
                faces.append([a, b, a + 1])
                faces.append([b, b + 1, a + 1])
        report.append((name, count))

    verts = np.array(verts, np.float32)
    norms = np.array(norms, np.float32)
    jnts = np.array(jnts, np.uint8)
    wgts = np.array(wgts, np.float32)
    faces = np.array(faces, np.uint16)

    def append_accessor(array, comp_type, acc_type, target=None,
                        min_max=False):
        while len(binary) % 4:
            binary.append(0)
        offset = len(binary)
        binary.extend(array.tobytes())
        view = {"buffer": 0, "byteOffset": offset,
                "byteLength": array.nbytes}
        if target:
            view["target"] = target
        gltf["bufferViews"].append(view)
        acc = {"bufferView": len(gltf["bufferViews"]) - 1,
               "componentType": comp_type, "count": len(array),
               "type": acc_type}
        if min_max:
            acc["min"] = [float(v) for v in array.min(axis=0)]
            acc["max"] = [float(v) for v in array.max(axis=0)]
        gltf["accessors"].append(acc)
        return len(gltf["accessors"]) - 1

    material = {
        "name": "WhiteStrand",
        "pbrMetallicRoughness": {
            "baseColorFactor": [1, 1, 1, 1],
            "metallicFactor": 0, "roughnessFactor": 0.55,
        },
        "doubleSided": True,
    }
    gltf["materials"].append(material)
    hair_mesh["primitives"].append({
        "attributes": {
            "POSITION": append_accessor(verts, 5126, "VEC3", 34962, True),
            "NORMAL": append_accessor(norms, 5126, "VEC3", 34962),
            "JOINTS_0": append_accessor(jnts, 5121, "VEC4", 34962),
            "WEIGHTS_0": append_accessor(wgts, 5126, "VEC4", 34962),
        },
        "indices": append_accessor(faces.reshape(-1, 1), 5123, "SCALAR", 34963),
        "material": len(gltf["materials"]) - 1,
    })
    gltf["buffers"][0]["byteLength"] = len(binary)
    gltf.setdefault("extras", {})["whiteStrands"] = {
        "count": len(STRANDS), "colour": "white",
        "verts": int(len(verts)),
    }
    total = write_glb(path, gltf, binary)
    print("strands:", report)
    print(f"verts {len(verts)} faces {len(faces)} glb {total} bytes")


if __name__ == "__main__":
    main()
