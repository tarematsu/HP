#!/usr/bin/env python3
"""Add a "smile" morph target to the Body.001 mesh.

The BOOTH head ships only vrc.v_aa (mouth open) and
vrc.eye_blink, so her mouth never changed expression --
joy and sorrow had the same flat mouth line.  This adds
an analytic smile delta field as a sparse morph target
(targetNames gains "smile"; the renderer drives it with
uSmile, negative values compressed 0.5x for a pout).

Field definition (measured against the mouth vertices,
2026-12-22): each vertex is evaluated at pos + f *
aa_delta, where f = 1 for the 46 mouth-interior vertices
(vrc.v_aa-nonzero vertices mapped to the mouth-interior
texture strip, UV v < 0.05) and f = 0.3 for skin, so the
smile follows the mouth corners when the mouth opens
instead of fighting the aa shape.  A front mask
clamp((z - 0.028) / 0.020, 0, 1) keeps the back of the
head still.  Gaussian components (centre, sigma, delta):

  mouth corners (+-0.0140, 0.9855) s(0.008, 0.007)
    d(+-0.0016, +0.0040, -0.0006)   corners lift + spread
  cheeks        (+-0.031, 0.993)   s(0.016, 0.012)
    d(+-0.0008, +0.0009, +0.0018)   cheek swell
  mouth centre  (0, 0.9845)        s(0.008, 0.004)
    dy -0.0002                      centre stays, arc forms
  lower lip/chin (0, 0.977)        s(0.011, 0.006)
    dy -0.0004, dz +0.0004
  mouth interior (46 verts): dz -0.0012 (recesses so the
    lifted corners do not expose the interior strip)

Deltas under 0.0003 (max component) are dropped from the
sparse accessor.  Run once; the smileMorph extras flag
and the target name guard reruns.  Usage:
  python3 add-felis-smile.py <felis-base.glb>
"""
import json
import math
import struct
import sys

THRESHOLD = 0.0003
# (cx, cy, sigma_x, sigma_y, dx, dy, dz); cx/dx mirror
# for the paired components (mirror=True).
COMPONENTS = [
    (0.0140, 0.9855, 0.008, 0.007, 0.0016, 0.0040, -0.0006, True),
    (0.031, 0.993, 0.016, 0.012, 0.0008, 0.0009, 0.0018, True),
    (0.0, 0.9845, 0.008, 0.004, 0.0, -0.0002, 0.0, False),
    (0.0, 0.977, 0.011, 0.006, 0.0, -0.0004, 0.0004, False),
]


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
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4,
         "MAT4": 16}[acc["type"]]
    if "bufferView" not in acc:
        # Sparse-only accessor (morph deltas).
        out = [[0.0] * n for _ in range(acc["count"])]
        sparse = acc["sparse"]
        iview = gltf["bufferViews"][sparse["indices"]["bufferView"]]
        ifmt = {5123: "H", 5125: "I",
                5121: "B"}[sparse["indices"]["componentType"]]
        isize = struct.calcsize(ifmt)
        indices = [struct.unpack_from(
            "<" + ifmt, binary,
            iview.get("byteOffset", 0) + isize * k)[0]
            for k in range(sparse["count"])]
        vview = gltf["bufferViews"][sparse["values"]["bufferView"]]
        for k, vert in enumerate(indices):
            out[vert] = list(struct.unpack_from(
                "<" + "f" * n, binary,
                vview.get("byteOffset", 0) + 4 * n * k))
        return out
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    fmt = {5126: "f", 5123: "H", 5125: "I",
           5121: "B"}[acc["componentType"]]
    size = struct.calcsize(fmt)
    return [list(struct.unpack_from("<" + fmt * n, binary,
                                    start + size * n * i))
            for i in range(acc["count"])]


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("smileMorph"):
        print("smile morph already present, skipping")
        return
    mesh = next(m for m in gltf["meshes"]
                if (m.get("extras") or {}).get("targetNames"))
    names = mesh["extras"]["targetNames"]
    if "smile" in names:
        print("smile target already present, skipping")
        return
    aa_index = next(i for i, name in enumerate(names)
                    if "v_aa" in name)
    prim = mesh["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    uvs = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    aa = accessor(gltf, binary,
                  prim["targets"][aa_index]["POSITION"])
    # Mouth interior: aa moves them and their UV sits on
    # the mouth-interior texture strip (v < 0.05).  The
    # Android head counted 46; the HQ head (2026-12-22)
    # has its own count -- require a plausible strip and
    # report it instead of pinning one model's number.
    interior = {i for i in range(len(pos))
                if any(aa[i]) and uvs[i][1] < 0.05}
    print(f"mouth interior verts: {len(interior)}")
    if not 10 <= len(interior) <= 400:
        raise SystemExit(
            f"mouth interior count {len(interior)} implausible")
    deltas = []
    for i, p in enumerate(pos):
        f = 1.0 if i in interior else 0.3
        ex = p[0] + f * aa[i][0]
        ey = p[1] + f * aa[i][1]
        ez = p[2] + f * aa[i][2]
        mask = min(1.0, max(0.0, (ez - 0.028) / 0.020))
        d = [0.0, 0.0, 0.0]
        if mask > 0:
            for cx, cy, sx, sy, dx, dy, dz, mirror in COMPONENTS:
                sides = (1, -1) if mirror else (1,)
                for side in sides:
                    gx = (ex - side * cx) / sx
                    gy = (ey - cy) / sy
                    g = math.exp(-0.5 * (gx * gx + gy * gy))
                    d[0] += side * dx * g
                    d[1] += dy * g
                    d[2] += dz * g
            d = [v * mask for v in d]
        if i in interior:
            d[2] -= 0.0012
        if max(abs(v) for v in d) > THRESHOLD:
            deltas.append((i, d))
    print(f"smile sparse deltas: {len(deltas)} of {len(pos)}")
    if not deltas:
        raise SystemExit("empty smile field")

    def add_view(raw):
        binary.extend(b"\x00" * (-len(binary) % 4))
        gltf["bufferViews"].append({
            "buffer": 0, "byteOffset": len(binary),
            "byteLength": len(raw)})
        binary.extend(raw)
        return len(gltf["bufferViews"]) - 1

    idx_raw = b"".join(struct.pack("<H", i) for i, _ in deltas)
    val_raw = b"".join(struct.pack("<fff", *d) for _, d in deltas)
    gltf["accessors"].append({
        "componentType": 5126,
        "count": len(pos),
        "type": "VEC3",
        "min": [min(d[k] for _, d in deltas) for k in range(3)],
        "max": [max(d[k] for _, d in deltas) for k in range(3)],
        "sparse": {
            "count": len(deltas),
            "indices": {"bufferView": add_view(idx_raw),
                        "componentType": 5123},
            "values": {"bufferView": add_view(val_raw)},
        },
    })
    prim.setdefault("targets", []).append(
        {"POSITION": len(gltf["accessors"]) - 1})
    names.append("smile")
    mesh["weights"] = list(mesh.get("weights")
                           or [0] * (len(names) - 1)) + [0]
    gltf.setdefault("extras", {})["smileMorph"] = True
    binary += b"\x00" * (-len(binary) % 4)
    gltf["buffers"][0]["byteLength"] = len(binary)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(binary), 0x004E4942))
        fh.write(binary)
    print(f"smile morph added to {path} ({total} bytes)")


if __name__ == "__main__":
    main()
