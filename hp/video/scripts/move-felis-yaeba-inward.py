#!/usr/bin/env python3
"""Move Felis's yaeba a little inward.

2026-12-23 user request: "move the yaeba position a
little more inward". The fang (last addedVerts of the
Mouth primitive, see add-felis-yaeba.py) shifts
2.2mm toward the centre line (centre x 0.0082 ->
0.0060) and 0.5mm forward, following the lip curve
(measured lip front z rises about 0.6mm from the old
fang x to the new one) so the tip still peeks over
the lower lip instead of sinking into it. Morph
deltas are translations copied from the upper teeth
and stay unchanged, so open/smile follow is intact.

Run once on felis-base.glb; extras flag guards
reruns. Usage: python3 move-felis-yaeba-inward.py <glb>
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np

spec = importlib.util.spec_from_file_location(
    "bowl", Path(__file__).with_name("make-felis-bowl-bust.py"))
bowl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bowl)
spec2 = importlib.util.spec_from_file_location(
    "yaeba", Path(__file__).with_name("add-felis-yaeba.py"))
yaeba = importlib.util.module_from_spec(spec2)
spec2.loader.exec_module(yaeba)

DX = -0.0022
DZ = 0.0005


def main():
    path = sys.argv[1]
    gltf, binary = bowl.read_glb(path)
    extras = gltf.get("extras", {})
    info = extras.get("yaeba")
    if not info:
        raise SystemExit("yaeba not present")
    if info.get("movedInwardMm"):
        raise SystemExit("yaeba already moved inward")
    body = next(m for m in gltf["meshes"]
                if m.get("name") == "Body")
    mouth_mat = next(i for i, m in enumerate(gltf["materials"])
                     if m.get("name") == "Mouth")
    prim = next(p for p in body["primitives"]
                if p["material"] == mouth_mat)
    pos = bowl.accessor(
        gltf, binary, prim["attributes"]["POSITION"]).copy()
    n = int(info["addedVerts"])
    fang = pos[-n:]
    # Sanity: the tail verts are the fang at the old centre.
    centre = float(fang[:, 0].mean())
    if abs(centre - info["centreX"]) > 0.0015:
        raise SystemExit(f"fang tail mismatch: centre {centre}")
    fang[:, 0] += DX
    fang[:, 2] += DZ
    pos[-n:] = fang
    yaeba.append_accessor(gltf, binary, pos, "<f4", "VEC3",
                          prim["attributes"]["POSITION"])
    info["centreX"] = round(info["centreX"] + DX, 4)
    info["movedInwardMm"] = abs(DX) * 1000
    info["movedForwardMm"] = DZ * 1000
    binary = bowl.compact_binary(gltf, binary)
    gltf["buffers"][0]["byteLength"] = len(binary)
    total = bowl.write_glb(path, gltf, binary)
    print(f"centreX {info['centreX']} bytes {total}")


if __name__ == "__main__":
    main()
