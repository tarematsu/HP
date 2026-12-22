#!/usr/bin/env python3
"""Shrink Felis hair / cat ears to match the Victoria face.

The Victoria face (2026-12-23 transplant) is smaller than
the BOOTH HQ head the hair and ears were modelled for:
face width 114mm vs hair width 292mm and ear span 232mm,
so the hair/ears read oversized (2026-12-23 user: hair
and cat-ear size does not match the face, make them
smaller). Scale bind-pose positions toward the head centre
in place (same buffer sizes, size budget held):

  hair + hairpin: x0.84 y0.90, z0.96 front / 0.86 back
    (front kept near-full so the bangs do not sink into
    the forehead), centre (0, 1.045, 0)
  ears: x0.80 y0.82 z0.85, centre (0, 1.065, -0.01)
    (tips come down and in toward the smaller head)

Normals are renormalised with the inverse scale. Bones and
weights are untouched; strand/ear spring motion keeps its
pivots, only the lever arms shorten a little.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 shrink-felis-hair-ears.py <felis-base.glb>
"""
import json
import math
import struct
import sys

# mesh name -> (centre, (sx, sy, sz_front, sz_back))
TRANSFORMS = {
    "Hair.001": ((0.0, 1.045, 0.0), (0.84, 0.90, 0.96, 0.86)),
    "Hairpin": ((0.0, 1.045, 0.0), (0.84, 0.90, 0.96, 0.86)),
    "Ear.001": ((0.0, 1.065, -0.01), (0.80, 0.82, 0.85, 0.85)),
}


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


def vec3_view(gltf, binary, index):
    acc = gltf["accessors"][index]
    assert acc["componentType"] == 5126 and acc["type"] == "VEC3"
    view = gltf["bufferViews"][acc["bufferView"]]
    assert view.get("byteStride", 12) == 12
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return acc, start


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    extras = gltf.setdefault("extras", {})
    if extras.get("hairEarsShrunk"):
        raise SystemExit("already shrunk (extras.hairEarsShrunk)")
    done = {}
    for mesh in gltf["meshes"]:
        spec = TRANSFORMS.get(mesh.get("name"))
        if not spec:
            continue
        (cx, cy, cz), (sx, sy, szf, szb) = spec
        for prim in mesh["primitives"]:
            for attr, is_normal in (("POSITION", False),
                                    ("NORMAL", True)):
                acc, start = vec3_view(
                    gltf, binary, prim["attributes"][attr])
                lo = [math.inf] * 3
                hi = [-math.inf] * 3
                for i in range(acc["count"]):
                    off = start + i * 12
                    x, y, z = struct.unpack_from("<3f", binary, off)
                    if is_normal:
                        sz = szf if z >= 0 else szb
                        x, y, z = x / sx, y / sy, z / sz
                        n = math.sqrt(x * x + y * y + z * z) or 1.0
                        x, y, z = x / n, y / n, z / n
                    else:
                        sz = szf if z >= cz else szb
                        x = cx + (x - cx) * sx
                        y = cy + (y - cy) * sy
                        z = cz + (z - cz) * sz
                    struct.pack_into("<3f", binary, off, x, y, z)
                    for k, v in enumerate((x, y, z)):
                        lo[k] = min(lo[k], v)
                        hi[k] = max(hi[k], v)
                if not is_normal:
                    acc["min"], acc["max"] = lo, hi
        done[mesh["name"]] = [sx, sy, szf, szb]
    missing = set(TRANSFORMS) - set(done)
    if missing:
        raise SystemExit(f"meshes not found: {missing}")
    extras["hairEarsShrunk"] = done
    total = write_glb(path, gltf, binary)
    print(f"shrunk {done}; {path} {total} bytes")


if __name__ == "__main__":
    main()
