#!/usr/bin/env python3
"""Transplant Victoria Rubin's face onto Felis (2026-12-23).

Source: pixiv VRoid beta AvatarSample_4 "Victoria Rubin".
pixiv's official FAQ states the model is CC0 (copyright
waived, edit/use freely), and the VRM file's own metadata
carries licenseName "CC0" / allowedUserName "Everyone";
this script verifies that metadata before touching anything.
Only the face mesh is taken: Felis keeps her BOOTH hair,
cat ears, tail and RINNE body.

The VRoid face is one geometry partitioned into 10 material
primitives (skin / mouth / eye white / iris / eyeline /
lash / brow / highlight / eye-extra). Their UV islands
overlap heavily (each layer texture is painted in the same
distorted face atlas), so they cannot bake into one texture;
the 10 primitives are kept, compacted to their used verts,
with half-size textures and sparse morphs to hold the GLB
size budget.

Morph mapping onto the renderer's five channels:
  vrc.v_aa    <- VRM "A"        (lip-sync open)
  vrc.eye_blink <- VRM "Blink"
  smile       <- VRM "Joy" x0.55
  exprJoy     <- VRM "Fun" x0.55 (closed-eye smile)
  exprAlert   <- VRM "Surprised" x0.7 (reversed = droop)

Placement: VRM 0.x faces -Z, Felis faces +Z, so X/Z flip.
Scale 0.61 aligns eye height (1.561 -> 1.024) and puts the
crown at the old head's 1.111 and the neck cut at 0.965,
overlapping the body skin. All weights ride the Head bone
(the renderer's essential-joint remap already folded the
old Eye/Cheek weights into Head).

Usage: transplant-victoria-face.py <victoria.vrm> <felis-base.glb>
Run once; extras.victoriaFace guards reruns.
"""
import copy
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

SCALE = 0.61
EYE_Y_SRC = 1.561
EYE_Y_DST = 1.024
Z_OFF = 0.006
MORPHS = [  # (renderer name, VRM blendshape index, gain)
    ("vrc.v_aa", 29, 1.0),      # A
    ("vrc.eye_blink", 12, 1.0),  # Blink
    ("smile", 2, 0.55),          # Joy
    ("exprJoy", 1, 0.55),        # Fun
    ("exprAlert", 4, 0.7),       # Surprised
]
def read_glb(path):
    data = open(path, "rb").read()
    if struct.unpack("<I", data[0:4])[0] != 0x46546C67:
        raise SystemExit(f"not a GLB: {path}")
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    return gltf, data[off + 8:off + 8 + bin_len]


def write_glb(path, gltf, binary):
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    binary = bytes(binary)
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(binary), 0x004E4942))
        f.write(binary)
    return total


DT = {5126: "f4", 5123: "u2", 5125: "u4", 5121: "u1", 5122: "i2"}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    n = NC[acc["type"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return np.array(np.frombuffer(
        binary, dtype=DT[acc["componentType"]],
        count=acc["count"] * n, offset=start).reshape(acc["count"], n))


def image_bytes(gltf, binary, index):
    view = gltf["bufferViews"][gltf["images"][index]["bufferView"]]
    start = view.get("byteOffset", 0)
    return binary[start:start + view["byteLength"]]


# (prim index, material name) for the 10 face layers.
LAYERS = [
    (7, "Body"), (8, "Body"), (0, "Mouth"), (1, "EyeWhite"),
    (5, "EyeIris"), (9, "EyeExtra"), (2, "Eyeline"),
    (3, "Eyelash"), (4, "Brow"), (6, "EyeHighlight"),
]


def layer_texture(vrm, binary, prim, name):
    """Texture bytes + mime for one face layer.

    Skin / iris / eye-white / mouth keep full resolution (the
    face is the panel's focal point and the sparse morphs
    freed the budget); thin line layers halve. Victoria's
    blue iris is hue-shifted to Felis's pink so the transplant
    keeps her identity; the skin material factor (set in
    main) warms her pale skin toward the body's tone.
    """
    mat = vrm["materials"][prim["material"]]
    tex = mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    src = vrm["textures"][tex]["source"]
    img = Image.open(io.BytesIO(
        image_bytes(vrm, binary, src))).convert("RGBA")
    if name in ("EyeIris", "EyeExtra", "EyeHighlight"):
        hsv = np.asarray(img.convert("HSV")).astype(np.int16)
        # Blue/cyan (hue ~95-135 in PIL's 0-255 scale) -> pink.
        mask = (hsv[:, :, 0] > 80) & (hsv[:, :, 0] < 150) \
            & (hsv[:, :, 1] > 40)
        hsv[:, :, 0] = np.where(
            mask, (hsv[:, :, 0] + 95) % 256, hsv[:, :, 0])
        alpha = img.split()[3]
        img = Image.fromarray(
            hsv.astype(np.uint8), "HSV").convert("RGBA")
        img.putalpha(alpha)
    if name not in ("Body", "EyeIris", "EyeWhite", "Mouth"):
        img = img.resize((max(128, img.width // 2),
                          max(128, img.height // 2)), Image.LANCZOS)
    buf = io.BytesIO()
    if mat.get("alphaMode", "OPAQUE") == "OPAQUE":
        img.convert("RGB").save(buf, "JPEG", quality=87)
        return buf.getvalue(), "image/jpeg"
    img.quantize(colors=256, method=Image.FASTOCTREE).save(
        buf, "PNG", optimize=True)
    return buf.getvalue(), "image/png"


def main():
    vrm_path, glb_path = sys.argv[1], sys.argv[2]
    vrm, vbin = read_glb(vrm_path)
    meta = vrm["extensions"]["VRM"]["meta"]
    if meta.get("licenseName") != "CC0" or \
            meta.get("title") != "Victoria Rubin":
        raise SystemExit(f"unexpected VRM metadata: {meta}")
    gltf, binary = read_glb(glb_path)
    if gltf.get("extras", {}).get("victoriaFace"):
        raise SystemExit("already transplanted")

    prims = vrm["meshes"][0]["primitives"]
    base = prims[0]
    pos_all = accessor(vrm, vbin, base["attributes"]["POSITION"]).astype(np.float64)
    norm_all = accessor(vrm, vbin, base["attributes"]["NORMAL"]).astype(np.float64)
    uv_all = accessor(vrm, vbin, base["attributes"]["TEXCOORD_0"]).astype(np.float64)
    ty = EYE_Y_DST - EYE_Y_SRC * SCALE
    pos_all = np.stack([-pos_all[:, 0] * SCALE,
                        pos_all[:, 1] * SCALE + ty,
                        -pos_all[:, 2] * SCALE + Z_OFF], axis=1)
    norm_all = np.stack([-norm_all[:, 0], norm_all[:, 1],
                         -norm_all[:, 2]], axis=1)
    norm_all /= np.linalg.norm(norm_all, axis=1, keepdims=True)
    # Tuck Victoria's human ears inward under the hair;
    # Felis's cat ears are the ones that should read.
    ear = (np.abs(pos_all[:, 0]) > 0.055) & \
        (pos_all[:, 1] > 0.99) & (pos_all[:, 1] < 1.06)
    pos_all[ear, 0] = np.sign(pos_all[ear, 0]) * (
        0.055 + (np.abs(pos_all[ear, 0]) - 0.055) * 0.45)
    morphs_all = []
    for _name, src_index, gain in MORPHS:
        delta = accessor(
            vrm, vbin,
            base["targets"][src_index]["POSITION"]).astype(np.float64)
        delta = delta * (SCALE * gain)
        delta = np.stack([-delta[:, 0], delta[:, 1], -delta[:, 2]], axis=1)
        morphs_all.append(delta.astype(np.float32))

    # Head joint slot inside the skin's joint list.
    joints = gltf["skins"][0]["joints"]
    head_slot = next(i for i, j in enumerate(joints)
                     if gltf["nodes"][j].get("name") == "Head")

    new_blobs = []

    def blob(data):
        if not isinstance(data, bytes):
            data = np.ascontiguousarray(data).tobytes()
        new_blobs.append(data)
        return ("new", len(new_blobs) - 1)

    def make_accessor(ref, comp, typ, arr_count, minmax=None,
                      normalized=False, sparse=None):
        acc = {"componentType": comp, "count": int(arr_count),
               "type": typ}
        if ref is not None:
            acc["bufferView"] = ref
        if normalized:
            acc["normalized"] = True
        if sparse is not None:
            acc["sparse"] = sparse
        if minmax is not None:
            acc["min"], acc["max"] = minmax
        return ("acc", acc)

    # Materials/images/textures: slot 0 (old head) becomes the
    # skin layer; the other layers append. The compaction
    # below drops the old head's orphaned data.
    mat_index = {}
    tex_total = 0
    for prim_i, name in LAYERS:
        if name in mat_index:
            continue
        prim = prims[prim_i]
        src_mat = vrm["materials"][prim["material"]]
        data, mime = layer_texture(vrm, vbin, prim, name)
        tex_total += len(data)
        img = {"bufferView": blob(data), "mimeType": mime,
               "name": f"Victoria{name}_CC0"}
        if name == "Body":
            gltf["images"][0] = img
            tex_i = 0
        else:
            gltf["images"].append(img)
            gltf["textures"].append(
                {"sampler": 0, "source": len(gltf["images"]) - 1})
            tex_i = len(gltf["textures"]) - 1
        mat = {
            "doubleSided": True,
            "name": name,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": tex_i},
                # Warm Victoria's pale skin toward the RINNE
                # body's pink tone so the neck seam vanishes.
                "baseColorFactor": [1.0, 0.85, 0.82, 1.0]
                if name == "Body" else
                src_mat["pbrMetallicRoughness"].get(
                    "baseColorFactor", [1, 1, 1, 1]),
                "metallicFactor": 0,
                "roughnessFactor": 0.4,
            },
        }
        if src_mat.get("alphaMode", "OPAQUE") != "OPAQUE":
            mat["alphaMode"] = src_mat["alphaMode"]
            if src_mat["alphaMode"] == "MASK":
                mat["alphaCutoff"] = 0.5
        if name == "Body":
            gltf["materials"][0] = mat
            mat_index[name] = 0
        else:
            gltf["materials"].append(mat)
            mat_index[name] = len(gltf["materials"]) - 1

    face_prims = []
    total_tris = 0
    for prim_i, name in LAYERS:
        prim = prims[prim_i]
        idx_all = accessor(vrm, vbin, prim["indices"]).ravel()
        used, remap = np.unique(idx_all, return_inverse=True)
        pos, norm, uv = pos_all[used], norm_all[used], uv_all[used]
        count = len(pos)
        joint_arr = np.zeros((count, 4), dtype=np.uint8)
        joint_arr[:, 0] = head_slot
        weight_arr = np.zeros((count, 4), dtype=np.uint8)
        weight_arr[:, 0] = 255
        targets = []
        for delta_all in morphs_all:
            delta = delta_all[used]
            moved = np.where(
                np.linalg.norm(delta, axis=1) > 0.00005)[0]
            sparse = {
                "count": int(len(moved)),
                "indices": {"bufferView": blob(
                    moved.astype(np.uint16)),
                    "componentType": 5123},
                "values": {"bufferView": blob(delta[moved])},
            }
            targets.append({"POSITION": make_accessor(
                None, 5126, "VEC3", count,
                (delta.min(0).tolist(), delta.max(0).tolist()),
                sparse=sparse)})
        total_tris += len(idx_all) // 3
        face_prims.append({
            "attributes": {
                "POSITION": make_accessor(
                    blob(pos.astype(np.float32)), 5126, "VEC3", count,
                    (pos.min(0).tolist(), pos.max(0).tolist())),
                "NORMAL": make_accessor(
                    blob(norm.astype(np.float32)), 5126, "VEC3", count),
                "TEXCOORD_0": make_accessor(
                    blob(uv.astype(np.float32)), 5126, "VEC2", count),
                "JOINTS_0": make_accessor(
                    blob(joint_arr), 5121, "VEC4", count),
                "WEIGHTS_0": make_accessor(
                    blob(weight_arr), 5121, "VEC4", count,
                    normalized=True),
            },
            "indices": make_accessor(
                blob(remap.astype(np.uint16)), 5123, "SCALAR",
                len(idx_all)),
            "material": mat_index[name],
            "targets": targets,
        })
    gltf["meshes"][0] = {
        "name": "Body",
        "primitives": face_prims,
        "extras": {"targetNames": [m[0] for m in MORPHS]},
    }
    gltf.setdefault("extras", {})["victoriaFace"] = True
    pos = pos_all

    # Collect referenced old accessors.
    referenced = []

    def ref_acc(value):
        if isinstance(value, tuple):
            return value
        if value not in referenced:
            referenced.append(value)
        return ("old", value)

    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            for k in list(prim["attributes"]):
                prim["attributes"][k] = ref_acc(prim["attributes"][k])
            if "indices" in prim:
                prim["indices"] = ref_acc(prim["indices"])
            for target in prim.get("targets", []):
                for k in list(target):
                    target[k] = ref_acc(target[k])
    for skin in gltf["skins"]:
        skin["inverseBindMatrices"] = ref_acc(skin["inverseBindMatrices"])

    # Buffer views: old referenced ones + new blobs.
    old_views = []
    for acc_i in referenced:
        acc = gltf["accessors"][acc_i]
        if "bufferView" in acc and acc["bufferView"] not in old_views:
            old_views.append(acc["bufferView"])
        sparse = acc.get("sparse")
        if sparse:
            for part in ("indices", "values"):
                bv = sparse[part]["bufferView"]
                if bv not in old_views:
                    old_views.append(bv)
    for img in gltf["images"]:
        if isinstance(img["bufferView"], int) \
                and img["bufferView"] not in old_views:
            old_views.append(img["bufferView"])

    out_bin = bytearray()
    view_map = {}

    def emit(data):
        while len(out_bin) % 4:
            out_bin.append(0)
        offset = len(out_bin)
        out_bin.extend(data)
        return offset, len(data)

    new_views = []
    for bv_i in old_views:
        view = gltf["bufferViews"][bv_i]
        start = view.get("byteOffset", 0)
        offset, length = emit(binary[start:start + view["byteLength"]])
        nv = {"buffer": 0, "byteOffset": offset, "byteLength": length}
        if "byteStride" in view:
            nv["byteStride"] = view["byteStride"]
        if "target" in view:
            nv["target"] = view["target"]
        view_map[("old", bv_i)] = len(new_views)
        new_views.append(nv)
    for i, data in enumerate(new_blobs):
        offset, length = emit(data)
        view_map[("new", i)] = len(new_views)
        new_views.append({"buffer": 0, "byteOffset": offset,
                          "byteLength": length})

    new_accessors = []
    acc_map = {}
    for acc_i in referenced:
        acc = copy.deepcopy(gltf["accessors"][acc_i])
        if "bufferView" in acc:
            acc["bufferView"] = view_map[("old", acc["bufferView"])]
        sparse = acc.get("sparse")
        if sparse:
            for part in ("indices", "values"):
                sparse[part]["bufferView"] = view_map[
                    ("old", sparse[part]["bufferView"])]
        acc_map[acc_i] = len(new_accessors)
        new_accessors.append(acc)

    def resolve(value):
        kind, payload = value
        if kind == "old":
            return acc_map[payload]
        acc = payload
        if "bufferView" in acc:
            acc["bufferView"] = view_map[acc["bufferView"]]
        sparse = acc.get("sparse")
        if sparse:
            for part in ("indices", "values"):
                sparse[part]["bufferView"] = view_map[
                    sparse[part]["bufferView"]]
        new_accessors.append(acc)
        return len(new_accessors) - 1

    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            for k in list(prim["attributes"]):
                prim["attributes"][k] = resolve(prim["attributes"][k])
            if "indices" in prim:
                prim["indices"] = resolve(prim["indices"])
            for target in prim.get("targets", []):
                for k in list(target):
                    target[k] = resolve(target[k])
    for skin in gltf["skins"]:
        skin["inverseBindMatrices"] = resolve(skin["inverseBindMatrices"])
    for img in gltf["images"]:
        if isinstance(img["bufferView"], tuple):
            img["bufferView"] = view_map[img["bufferView"]]
        else:
            img["bufferView"] = view_map[("old", img["bufferView"])]

    gltf["accessors"] = new_accessors
    gltf["bufferViews"] = new_views
    gltf["buffers"] = [{"byteLength": len(out_bin)}]
    total = write_glb(glb_path, gltf, out_bin)
    print(f"face prims {len(face_prims)} tris {total_tris} "
          f"textures {tex_total}B glb {total}B")
    print("pos min", pos.min(0).round(4), "max", pos.max(0).round(4))


if __name__ == "__main__":
    main()
