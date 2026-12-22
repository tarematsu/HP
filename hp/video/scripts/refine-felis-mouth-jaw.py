#!/usr/bin/env python3
"""Refine Felis mouth/jaw morph from game-model study.

Study (2026-12-22): HoYoverse official MMD models
(Genshin Xilonen, ZZZ Nekomata/Lucy, HSR Cipher, kept
locally on the gaming PC for research only; no parts
copied) show how a game-grade mouth morph is built:

  * The vowel morph moves 500-860 verts -- the whole
    lower face: lower lip, chin, jaw line and cheeks
    travel together, tapering to zero at the ears.
    Max displacement is ~1% of body height at the
    chin/lower lip, mean ~0.5%.
  * Mouth corners are a separate, small control
    (corner-raise max ~0.2% of height); the vowel
    itself barely widens the mouth.
  * Teeth / tongue / mouth line are separate
    materials, so the opening reads at any value.

Felis before: vrc.v_aa moved only 142 verts in an
8mm band, mostly +-9.7mm sideways at the centre --
the mouth smeared wide, the jaw never moved, and at
the 0.38 resting value it read as a tiny dot.

Fix (own displacement field, proportions learned
above): rebuild vrc.v_aa as a jaw-drop field --
lower lip and chin descend up to 10mm with smooth
falloff to the jaw sides and neck, cheeks follow at
a third, upper lip lifts 2.5mm, corners widen only
1.5mm, chin tucks back 2mm as a jaw rotation would.
Mouth-interior verts keep their ring but expand
vertically (dy x1.65 down / x0.75 up, dx x0.72), and
their UVs are remapped from the new delta with the
same scheme as link-felis-mouth-texture.py so teeth
/ cavity / tongue stay glued to the opening.

Run once on felis-base.glb; extras flag guards reruns.
Usage:
  python3 refine-felis-mouth-jaw.py <felis-base.glb>
"""
import json
import math
import struct
import sys

MOUTH_Y = 0.9845
# Interior painting region, same as link script.
IN_CX, IN_HALF_W = 434, 58
IN_Y0, IN_Y1 = 14, 68
SHEET = 1536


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


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4,
         "MAT4": 16}[acc["type"]]
    if "bufferView" not in acc:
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


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def jaw_delta(x, y, z):
    """Jaw-drop displacement for a skin vert."""
    # Frontness: face front z~0.05, jaw sides z~0.
    front = smooth(-0.01, 0.035, z)
    # Lateral taper: full at centre, zero past the jaw
    # angle (|x| ~0.05, near the ears).
    side = 1.0 - smooth(0.028, 0.052, abs(x))
    # Vertical profile: peaks at lower lip / chin,
    # fades above the mouth and below into the neck.
    if y <= MOUTH_Y:
        vert = smooth(0.952, 0.976, y)
    else:
        vert = 1.0 - smooth(MOUTH_Y, 0.990, y)
    w = front * side * vert
    dy = -0.010 * w
    dz = -0.002 * w
    # Cheeks follow the jaw down a little and pull in.
    cheek = (smooth(0.014, 0.030, abs(x))
             * (1.0 - smooth(0.040, 0.055, abs(x)))
             * smooth(0.972, 0.990, y)
             * (1.0 - smooth(0.998, 1.016, y))
             * front)
    dy += -0.0035 * cheek
    dx = -math.copysign(0.0012 * cheek, x) if x else 0.0
    # Upper lip lifts slightly, centre only.
    upper = ((1.0 - smooth(0.008, 0.018, abs(x)))
             * smooth(MOUTH_Y - 0.001, MOUTH_Y + 0.003, y)
             * (1.0 - smooth(0.990, 0.998, y))
             * front)
    dy += 0.0025 * upper
    # Corners widen a touch, never smear.
    corner = (smooth(0.008, 0.0135, abs(x))
              * (1.0 - smooth(0.016, 0.024, abs(x)))
              * (1.0 - smooth(0.004, 0.010, abs(y - MOUTH_Y)))
              * front)
    dx += math.copysign(0.0015 * corner, x) if x else 0.0
    return [dx, dy, dz]


def main():
    path = sys.argv[1]
    gltf, binary = read_glb(path)
    if (gltf.get("extras") or {}).get("mouthJawRefined"):
        print("mouth/jaw already refined, skipping")
        return
    mesh = next(m for m in gltf["meshes"]
                if (m.get("extras") or {}).get("targetNames")
                and any("v_aa" in n
                        for n in m["extras"]["targetNames"]))
    names = mesh["extras"]["targetNames"]
    aa_i = next(i for i, n in enumerate(names) if "v_aa" in n)
    prim = mesh["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    uv = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    aa = accessor(gltf, binary,
                  prim["targets"][aa_i]["POSITION"])
    interior = {i for i in range(len(pos))
                if any(aa[i]) and uv[i][1] < 0.05}
    # Skin ring around the slit: verts the old morph
    # moved that are not interior.  They must keep an
    # opening motion or skin triangles stretch across
    # and cover the mouth interior.
    ring = {i for i in range(len(pos))
            if any(aa[i]) and i not in interior}
    print(f"interior verts: {len(interior)}")
    new = []
    for i, (x, y, z) in enumerate(pos):
        if i in interior or i in ring:
            dx, dy, dz = aa[i]
            jx, jy, jz = jaw_delta(x, y, z)
            new.append([dx * 0.72,
                        dy * (1.65 if dy < 0 else 0.75)
                        + (jy * 0.35 if dy < 0 else 0.0),
                        dz])
        else:
            new.append(jaw_delta(x, y, z))
    # 0.7mm floor + uint16 indices keep the sparse
    # accessor inside the base GLB size budget.
    nz = [i for i, d in enumerate(new)
          if math.sqrt(sum(c * c for c in d)) > 0.0007]
    mags = [math.sqrt(sum(c * c for c in new[i])) for i in nz]
    print(f"v_aa verts {len(nz)} max {max(mags)*1000:.1f}mm "
          f"mean {sum(mags)/len(mags)*1000:.1f}mm")
    # Append the new delta as a fresh sparse accessor.
    idx_bytes = b"".join(struct.pack("<H", i) for i in nz)
    val_bytes = b"".join(struct.pack("<fff", *new[i]) for i in nz)
    base = len(binary)
    binary += idx_bytes
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    val_off = len(binary)
    binary += val_bytes
    gltf["bufferViews"].append(
        {"buffer": 0, "byteOffset": base,
         "byteLength": len(idx_bytes)})
    gltf["bufferViews"].append(
        {"buffer": 0, "byteOffset": val_off,
         "byteLength": len(val_bytes)})
    gltf["accessors"].append({
        "componentType": 5126, "count": len(pos),
        "type": "VEC3",
        "min": [min(d[k] for d in new) for k in range(3)],
        "max": [max(d[k] for d in new) for k in range(3)],
        "sparse": {
            "count": len(nz),
            "indices": {"bufferView": len(gltf["bufferViews"]) - 2,
                        "componentType": 5123},
            "values": {"bufferView": len(gltf["bufferViews"]) - 1},
        },
    })
    prim["targets"][aa_i]["POSITION"] = len(gltf["accessors"]) - 1
    # Remap interior UVs from the new delta (same scheme
    # as link-felis-mouth-texture.py).
    dxs = [new[i][0] for i in interior]
    dys = [new[i][1] for i in interior]
    dx_max = max(abs(v) for v in dxs) or 1
    dy_top, dy_bot = max(dys), min(dys)
    uv_acc = gltf["accessors"][prim["attributes"]["TEXCOORD_0"]]
    uv_view = gltf["bufferViews"][uv_acc["bufferView"]]
    uv_start = uv_view.get("byteOffset", 0) + uv_acc.get(
        "byteOffset", 0)
    for i in interior:
        u = (IN_CX + new[i][0] / dx_max * IN_HALF_W) / SHEET
        t = (new[i][1] - dy_bot) / (dy_top - dy_bot)
        v = (IN_Y1 - t * (IN_Y1 - IN_Y0)) / SHEET
        struct.pack_into("<ff", binary, uv_start + 8 * i, u, v)
    print(f"interior dx_max {dx_max*1000:.1f}mm "
          f"dy {dy_bot*1000:.1f}..{dy_top*1000:.1f}mm")
    gltf.setdefault("extras", {})["mouthJawRefined"] = True
    gltf["buffers"][0]["byteLength"] = len(binary)
    write_glb(path, gltf, binary)
    print("done")


if __name__ == "__main__":
    main()
