#!/usr/bin/env python3
"""Import See-through decomposed layers into the panel.

Source: HuggingFace Space see-through-demo output PSD
(768x768, 15 layers) extracted to
~/workspace/see-through-trial/layers/. Layers are mapped
to Iki role names, L/R split at the face centre line
(x=334 in source px; character-side L = screen right),
scaled to the panel's 1024x2048 canvas top (upper-body
framing shows the top 60%), alpha noise cleaned.

Usage: build-felis-seethrough-layers.py [layers-dir]
Then auto-rig with @ikijs/mcp@0.40.1 auto_rig_from_layers:
  layers: every PNG, no customParts (neck merged into
  body; as a customPart its tie gate failed). No
  closedMouth: that needs the lip set, mouth is one role.
  rigPlan: {turn: {amount: 0.85}}, quantizeColors: 256
then build-felis-iki.py --patch <model>.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import label

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent / "public" / "felis"
LAYERS = PUBLIC / "layers"
CANVAS = (1024, 2048)
SCALE = CANVAS[0] / 768
TOP = 18
SPLIT_X = 334  # face centre in source px
ORDER = [
    "hair_back", "arm_R", "arm_L", "body", "face",
    "brow_R", "brow_L", "eye_R", "eye_L",
    "iris_R", "iris_L", "lash_R", "lash_L",
    "nose", "mouth", "hair_front",
]


def clean(img):
    arr = np.array(img)
    arr[arr[:, :, 3] < 20, 3] = 0
    lab, cnt = label(arr[:, :, 3] > 20)
    if cnt:
        sizes = np.bincount(lab.ravel())
        small = np.isin(lab, np.where(sizes < 50)[0])
        arr[small, 3] = 0
    arr[arr[:, :, 3] == 0, :3] = 0
    return Image.fromarray(arr)


def load(src, name):
    return clean(Image.open(src / f"{name}.png").convert("RGBA"))


def split(img):
    """Character-side L/R: screen right is L."""
    arr = np.array(img)
    left = arr.copy(); left[:, :SPLIT_X, 3] = 0
    right = arr.copy(); right[:, SPLIT_X:, 3] = 0
    return Image.fromarray(left), Image.fromarray(right)


def over(*imgs):
    out = imgs[0].copy()
    for img in imgs[1:]:
        out.alpha_composite(img)
    return out


def place(img):
    size = (CANVAS[0], round(768 * SCALE))
    out = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    out.paste(img.resize(size, Image.LANCZOS), (0, TOP))
    arr = np.array(out)
    arr[arr[:, :, 3] < 24, 3] = 0  # resize ringing / noise
    arr[arr[:, :, 3] == 0, :3] = 0
    return Image.fromarray(arr)


def main():
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(
        "~/workspace/see-through-trial/layers").expanduser()
    eye_l, eye_r = split(load(src, "eyewhite"))
    iris_l, iris_r = split(load(src, "irides"))
    lash_l, lash_r = split(load(src, "eyelash"))
    brow_l, brow_r = split(load(src, "eyebrow"))
    arm_l, arm_r = split(load(src, "handwear"))
    roles = {
        "hair_back": load(src, "back_hair"),
        "arm_R": arm_r, "arm_L": arm_l,
        "body": over(load(src, "neck"), load(src, "topwear"),
                     load(src, "neckwear")),
        "face": load(src, "face"),
        "brow_R": brow_r, "brow_L": brow_l,
        "eye_R": eye_r, "eye_L": eye_l,
        "iris_R": iris_r, "iris_L": iris_l,
        "lash_R": lash_r, "lash_L": lash_l,
        "nose": load(src, "nose"),
        "mouth": load(src, "mouth"),
        "hair_front": over(load(src, "ears"),
                           load(src, "headwear"),
                           load(src, "front_hair")),
    }
    placed = {name: place(img) for name, img in roles.items()}
    LAYERS.mkdir(parents=True, exist_ok=True)
    for old in LAYERS.glob("*.png"):
        old.unlink()
    manifest = {"sprite": list(CANVAS), "layers": []}
    composite = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    for order, name in enumerate(ORDER):
        img = placed[name]
        img.save(LAYERS / f"{name}.png", optimize=True)
        composite.alpha_composite(img)
        box = img.getchannel("A").getbbox()
        manifest["layers"].append({
            "name": name, "file": f"{name}.png", "order": order,
            "x": round(box[0] / CANVAS[0], 4),
            "y": round(box[1] / CANVAS[1], 4),
            "w": round((box[2] - box[0]) / CANVAS[0], 4),
            "h": round((box[3] - box[1]) / CANVAS[1], 4),
            "joint": [round((box[0] + box[2]) / 2 / CANVAS[0], 4),
                      round(box[1] / CANVAS[1], 4)],
        })
        print(name, box)
    (LAYERS / "manifest.json").write_text(
        json.dumps(manifest, indent=1))
    composite.save(PUBLIC / "felis-layered.png", optimize=True)
    print("composite", composite.getchannel("A").getbbox())


if __name__ == "__main__":
    main()
