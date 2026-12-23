#!/usr/bin/env python3
"""Import the uploaded catgirl Iki layer zip into the panel.

The zip is 21 same-size 1100x1297 transparent PNGs: role
layers (face/eye/iris/lash/nose/lip set/hair/body) plus
custom/ponytail. They are placed on the panel's existing
1024x2048 canvas (upper-body framing in felis2d.js shows
the top 60%), transparent RGB is zeroed so the PNGs stay
small, and the hair_back fill polygon that poked out
beside the right ear/ribbon is clipped to the other
layers' silhouette (cat ears kept). Outputs the role
PNGs, manifest.json and the flat fallback composite.

Usage: build-felis-catgirl-layers.py <zip-path>
Then auto-rig with @ikijs/mcp@0.40.1 auto_rig_from_layers:
  layers: every PNG except ponytail.png
  customParts: [{id: "ponytail", path: ".../ponytail.png",
    anchor: "hair_front", tie: [603, 337],
    after: "hair_back"}]
  rigPlan: {turn: {amount: 0.85}}, quantizeColors: 256,
  closedMouth: {line: [[429, 544], [454, 546], [478, 544]]},
  bakes: ponytail lattices (box 578,100,446x1126, grid
  2x6) for ParamAngleX +-30 (root dx 10.669/-17.987),
  ParamAngleY +-30 (root dy -13.91/+25.027) graded
  [1,1,.85,.65,.45,.3,.2] root-to-tip, and
  ParamHairSwayX/Z +-20 (root dx +-16.245) graded
  [1,1,1,1.1,1.3,1.5,1.7]; measured by probe_rig on
  hair_front at the tie. Folds none over 751 poses.
then build-felis-iki.py --patch <model>.
"""
import io
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent / "public" / "felis"
LAYERS = PUBLIC / "layers"
CANVAS = (1024, 2048)
SCALE = CANVAS[0] / 1100
TOP = 18
# Back-to-front draw order for the flat composite.
ORDER = [
    "hair_back", "ponytail", "body", "face",
    "eye_R", "eye_L", "iris_R", "iris_L",
    "lash_lower_R", "lash_lower_L", "lash_R", "lash_L",
    "nose", "mouth_inner", "mouth_tongue", "mouth_teeth",
    "lip_upper", "lip_lower",
    "hair_side_R", "hair_side_L", "hair_front",
]
# Cat-ear regions in zip coordinates: hair_back paint
# outside every other layer is kept only inside these
# (the ears live in hair_back) or below the shoulders.
EARS = [
    [(200, 140), (255, 250), (290, 360), (335, 300),
     (350, 205), (300, 160)],
    [(510, 175), (575, 70), (655, 100), (680, 235),
     (640, 335), (570, 300)],
]


def load(zf, name):
    path = ("layers/custom/ponytail.png" if name == "ponytail"
            else f"layers/{name}.png")
    return Image.open(io.BytesIO(zf.read(path))).convert("RGBA")


def clip_hair_back(layers):
    union = np.zeros((1297, 1100), bool)
    for name, img in layers.items():
        if name != "hair_back":
            union |= np.array(img)[:, :, 3] > 20
    keep = binary_dilation(union, iterations=12)
    ear = Image.new("L", (1100, 1297), 0)
    draw = ImageDraw.Draw(ear)
    for poly in EARS:
        draw.polygon(poly, fill=255)
    keep |= np.array(ear) > 0
    keep[620:, :] = True  # back-hair strands behind body
    arr = np.array(layers["hair_back"])
    arr[~keep, 3] = 0
    layers["hair_back"] = Image.fromarray(arr)


def place(img):
    size = (CANVAS[0], round(1297 * SCALE))
    out = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    out.paste(img.resize(size, Image.LANCZOS), (0, TOP))
    arr = np.array(out)
    arr[arr[:, :, 3] == 0, :3] = 0
    return Image.fromarray(arr)


def main():
    zf = zipfile.ZipFile(sys.argv[1])
    layers = {name: load(zf, name) for name in ORDER}
    clip_hair_back(layers)
    placed = {name: place(img) for name, img in layers.items()}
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
