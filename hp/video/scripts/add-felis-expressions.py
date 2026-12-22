#!/usr/bin/env python3
"""Add two signed expression morphs to the Felis head.

Until now the face had only mouth-open, blink and smile,
so joy / shy / sleepy / surprised / thinking all read as
the same smile at different strengths.  Game-model study
(2026-12-22, HoYoverse official MMD kept locally for
research only, no parts copied) shows expression is
mostly brow + lower-lid/cheek + mouth-corner work, with
corner motion small (~0.2% of height) and the whole
lower face travelling together.  Two signed basis fields
cover the range when combined with smile/blink/mouth:

  exprJoy   + cheek/lower-lid raise, soft brow, corner
              lift (joy, shy, ecstasy with blink+blush)
            - the same field reversed: cheeks and
              corners droop (sleepy, sorrow)
  exprAlert + brow raise (inner strongest), upper-lid
              lift (wide eyes), lips purse (surprised,
              worried)
            - brow lowers inner-first (anger V-brow,
              thinking), lids narrow

Fields are analytic Gaussians in bind space (mouth
y=0.984, nose 0.998, eyes ~1.030, brow ~1.056, cheek
blush at |x|~0.032, y~1.000), front-masked so the back
of the head stays still.  Sparse deltas under 0.7mm
are dropped and the rest stored as normalized int16
(full scale 4mm) to stay near the size budget.
Run once; extras flag guards reruns.
Usage: python3 add-felis-expressions.py <felis-base.glb>
"""
import json
import math
import struct
import sys

THRESHOLD = 0.0007
# Deltas are stored as normalized int16 (full scale
# 4mm) instead of float32: 8 bytes per sparse vert
# instead of 14, keeping the pair near +10KB total.
FULL_SCALE = 0.004
# (cx, cy, sigma_x, sigma_y, dx, dy, dz, mirror)
# dx is outward for mirrored pairs.
FIELDS = {
    "exprJoy": [
        # lower lid / cheek top rises: happy-eye arc
        (0.032, 1.016, 0.011, 0.005, 0.0, 0.0022, 0.0010, True),
        # cheek swell carrying the painted blush up
        (0.034, 0.999, 0.011, 0.007, 0.0008, 0.0016, 0.0022, True),
        # soft brow lift
        (0.030, 1.054, 0.012, 0.004, 0.0, 0.0012, 0.0, True),
        # mouth corners lift a little past the smile
        (0.013, 0.985, 0.007, 0.006, 0.0012, 0.0018, -0.0004, True),
    ],
    "exprAlert": [
        # brow raise, inner strongest (reversed = V-brow)
        (0.028, 1.056, 0.012, 0.004, 0.0, 0.0026, 0.0, True),
        (0.010, 1.057, 0.007, 0.004, -0.0006, 0.0014, 0.0, True),
        # upper lid lifts: eyes widen
        (0.032, 1.038, 0.011, 0.004, 0.0, 0.0016, 0.0006, True),
        # lips purse toward a small O
        (0.013, 0.985, 0.007, 0.006, -0.0022, 0.0008, 0.0008, True),
        (0.0, 0.984, 0.008, 0.005, 0.0, -0.0005, 0.0018, False),
    ],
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


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[acc["type"]]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return [list(struct.unpack_from("<" + "f" * n, binary,
                                    start + 4 * n * i))
            for i in range(acc["count"])]


def field_delta(components, x, y, z):
    # Front mask: face front z~0.05, sides/back stay.
    mask = min(1.0, max(0.0, (z - 0.020) / 0.022))
    if mask <= 0:
        return [0.0, 0.0, 0.0]
    d = [0.0, 0.0, 0.0]
    for cx, cy, sx, sy, dx, dy, dz, mirror in components:
        for side in (1, -1) if mirror else (1,):
            gx = (x - side * cx) / sx
            gy = (y - cy) / sy
            g = math.exp(-0.5 * (gx * gx + gy * gy))
            d[0] += side * dx * g
            d[1] += dy * g
            d[2] += dz * g
    return [v * mask for v in d]


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("expressionMorphs"):
        print("expression morphs already present, skipping")
        return
    mesh = next(m for m in gltf["meshes"]
                if (m.get("extras") or {}).get("targetNames"))
    names = mesh["extras"]["targetNames"]
    prim = mesh["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])

    def add_view(raw):
        binary.extend(b"\x00" * (-len(binary) % 4))
        gltf["bufferViews"].append({
            "buffer": 0, "byteOffset": len(binary),
            "byteLength": len(raw)})
        binary.extend(raw)
        return len(gltf["bufferViews"]) - 1

    for name, components in FIELDS.items():
        if name in names:
            raise SystemExit(f"{name} already present")
        deltas = []
        for i, (x, y, z) in enumerate(pos):
            d = field_delta(components, x, y, z)
            if max(abs(v) for v in d) > THRESHOLD:
                deltas.append((i, d))
        print(f"{name}: {len(deltas)} sparse deltas, "
              f"max {max(max(abs(v) for v in d) for _, d in deltas) * 1000:.1f}mm")
        if not 50 <= len(deltas) <= 1300:
            raise SystemExit(f"{name} delta count implausible")
        idx_raw = b"".join(struct.pack("<H", i) for i, _ in deltas)
        val_raw = b"".join(
            struct.pack("<hhh", *(
                max(-32767, min(32767, round(
                    v / FULL_SCALE * 32767))) for v in d))
            for _, d in deltas)
        gltf["accessors"].append({
            "componentType": 5122,
            "normalized": True,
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
        names.append(name)
    mesh["weights"] = list(mesh.get("weights")
                           or [0] * (len(names) - len(FIELDS))) \
        + [0] * len(FIELDS)
    gltf.setdefault("extras", {})["expressionMorphs"] = True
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
    print(f"expression morphs added to {path} ({total} bytes)")


if __name__ == "__main__":
    main()
