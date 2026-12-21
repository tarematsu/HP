#!/usr/bin/env python3
"""Split the bundled BOOTH Felis GLB into base + outfit GLBs.

The base model (素体) and each outfit are kept as separate
files so outfits can be swapped in the panel without touching
the body: both files carry the same skeleton (node names and
inverse bind matrices), and the renderer skins outfit meshes
with the base model's animated bones, matching joints by name.

  felis-base.glb          Body/Skin/Ear/Hair/Hairpin/Tail/
                          UnderWear (underwear stays on the
                          base so the bare figure is decent)
  felis-outfit-maid.glb   UnderCloth/Shoes/maid* 3D parts

Usage:
  python3 split-felis-outfits.py <combined.glb> <out-dir>
"""
import copy
import json
import struct
import sys
from pathlib import Path

BASE_NODES = {"Body", "Skin", "Ear", "Hair", "Hairpin", "Tail",
              "UnderWear"}
OUTFITS = {
    "maid": {"UnderCloth", "Shoes", "maidWhite", "maidRed",
             "maidPink"},
}


def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit("not a GLB")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, bytes(data[off + 8:off + 8 + bin_len])


def write_glb(gltf, binary, path):
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    binary = bytes(binary) + b"\x00" * (-len(binary) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    print(f"wrote {path} ({total} bytes)")


def subset(gltf, binary, keep_nodes):
    """GLB with only the named mesh nodes; skeleton kept whole."""
    g = copy.deepcopy(gltf)
    kept_meshes = []
    mesh_remap = {}
    for node in g["nodes"]:
        if "mesh" not in node:
            continue
        if node.get("name") in keep_nodes:
            if node["mesh"] not in mesh_remap:
                mesh_remap[node["mesh"]] = len(kept_meshes)
                kept_meshes.append(g["meshes"][node["mesh"]])
            node["mesh"] = mesh_remap[node["mesh"]]
        else:
            del node["mesh"]
            node.pop("skin", None)
    g["meshes"] = kept_meshes

    # Materials / textures / images referenced by kept meshes.
    mat_remap, materials = {}, []
    tex_remap, textures = {}, []
    img_remap, images = {}, []
    for mesh in kept_meshes:
        for prim in mesh["primitives"]:
            if "material" not in prim:
                continue
            old = prim["material"]
            if old not in mat_remap:
                mat = copy.deepcopy(gltf["materials"][old])
                pbr = mat.get("pbrMetallicRoughness", {})
                if "baseColorTexture" in pbr:
                    old_tex = pbr["baseColorTexture"]["index"]
                    if old_tex not in tex_remap:
                        tex = copy.deepcopy(gltf["textures"][old_tex])
                        old_img = tex["source"]
                        if old_img not in img_remap:
                            img_remap[old_img] = len(images)
                            images.append(
                                copy.deepcopy(gltf["images"][old_img]))
                        tex["source"] = img_remap[old_img]
                        tex_remap[old_tex] = len(textures)
                        textures.append(tex)
                    pbr["baseColorTexture"]["index"] = tex_remap[old_tex]
                mat_remap[old] = len(materials)
                materials.append(mat)
            prim["material"] = mat_remap[old]
    g["materials"] = materials
    g["textures"] = textures
    g["images"] = images

    # Accessors referenced by kept meshes, morphs and skins.
    referenced = []
    seen = set()

    def ref(index):
        if index not in seen:
            seen.add(index)
            referenced.append(index)

    for mesh in kept_meshes:
        for prim in mesh["primitives"]:
            for index in prim["attributes"].values():
                ref(index)
            if "indices" in prim:
                ref(prim["indices"])
            for target in prim.get("targets", []):
                for index in target.values():
                    ref(index)
    for skin in g.get("skins", []):
        ref(skin["inverseBindMatrices"])
    acc_remap = {old: i for i, old in enumerate(referenced)}
    for mesh in kept_meshes:
        for prim in mesh["primitives"]:
            prim["attributes"] = {
                k: acc_remap[v] for k, v in prim["attributes"].items()}
            if "indices" in prim:
                prim["indices"] = acc_remap[prim["indices"]]
            for target in prim.get("targets", []):
                for k in target:
                    target[k] = acc_remap[target[k]]
    for skin in g.get("skins", []):
        skin["inverseBindMatrices"] = acc_remap[
            skin["inverseBindMatrices"]]

    # Rebuild the binary chunk with only referenced views.
    out = bytearray()
    views = []

    def add_view(raw):
        while len(out) % 4:
            out.append(0)
        views.append({"buffer": 0, "byteOffset": len(out),
                      "byteLength": len(raw)})
        out.extend(raw)
        return len(views) - 1

    def view_bytes(view):
        start = view.get("byteOffset", 0)
        return binary[start:start + view["byteLength"]]

    accessors = []
    for old in referenced:
        acc = copy.deepcopy(gltf["accessors"][old])
        if "bufferView" in acc:
            acc["bufferView"] = add_view(
                view_bytes(gltf["bufferViews"][acc["bufferView"]]))
        sparse = acc.get("sparse")
        if sparse:
            for part in ("indices", "values"):
                sparse[part]["bufferView"] = add_view(view_bytes(
                    gltf["bufferViews"][sparse[part]["bufferView"]]))
        accessors.append(acc)
    g["accessors"] = accessors
    for image in images:
        image["bufferView"] = add_view(
            view_bytes(gltf["bufferViews"][image["bufferView"]]))
    g["bufferViews"] = views
    g["buffers"] = [{"byteLength": len(out)}]
    return g, out


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    gltf, binary = read_glb(sys.argv[1])
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    names = {n.get("name") for n in gltf["nodes"] if "mesh" in n}
    missing = (BASE_NODES | set().union(*OUTFITS.values())) - names
    if missing:
        raise SystemExit(f"mesh nodes not found: {sorted(missing)}")
    g, b = subset(gltf, binary, BASE_NODES)
    write_glb(g, b, out_dir / "felis-base.glb")
    for outfit, nodes in OUTFITS.items():
        g, b = subset(gltf, binary, nodes)
        write_glb(g, b, out_dir / f"felis-outfit-{outfit}.glb")


if __name__ == "__main__":
    main()
