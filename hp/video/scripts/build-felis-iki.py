#!/usr/bin/env python3
"""Compose role layers for the Iki rig and patch expressions.

Manual (2026-12-23): role-named, same-size, full-canvas
transparent PNGs -> @ikijs/mcp auto_rig_from_layers.
User work is zero: parts come from the existing 34
separated layers, no Gemini/browser step.

Usage:
  build-felis-iki.py [layers-out-dir]   # default /tmp/felis-iki-layers
  build-felis-iki.py --patch public/felis/felis.iki

Rig step (MCP stdio, @ikijs/mcp@0.40.1):
  auto_rig_from_layers {layers: [{path}...roles],
    outputPath: "felis.iki", quantizeColors: 256}
then --patch adds shy/wink/sleep/tsun (11 expressions).
"""
import copy
import json
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
LAYERS = HERE.parent / "public" / "felis" / "layers"
# Iki L/R is character side; our layer L/R is screen side.
ROLES = {
    "face": ["face"], "eye_L": ["eyeR", "irisR"], "eye_R": ["eyeL", "irisL"],
    "brow_L": ["browR"], "brow_R": ["browL"],
    "mouth": ["mouth"],
    "hair_front": ["earL", "earR", "bangs", "hairRibbon"],
    "hair_back": ["tailUpper", "tail", "hairBackL", "hairBackR"],
    "hair_side_L": ["lockR", "strandR"],
    "hair_side_R": ["lockL", "strandL"],
    "body": ["bodyBase", "legL", "legR", "shoeL", "shoeR",
             "skirt", "torso", "chestBow"],
    "arm_L": ["armR", "sleeveR", "foreR"],
    "arm_R": ["armL", "sleeveL", "foreL"],
}


def compose(out: Path) -> None:
    man = json.loads((LAYERS / "manifest.json").read_text())
    width, height = man["sprite"]
    defs = {layer["name"]: layer for layer in man["layers"]}
    out.mkdir(parents=True, exist_ok=True)
    # Eye/mouth/brow layers are ellipse-masked to the
    # feature itself and the face's white subtraction
    # holes are filled with skin, so a +-30deg turn does
    # not reveal white rectangles or black iris edges
    # (2026-12-23 screenshot check).
    masks = {
        "eye_L": (491, 276, 46, 34), "eye_R": (345, 287, 46, 34),
        "brow_L": (491, 242, 46, 16), "brow_R": (345, 252, 46, 16),
        "mouth": (421, 350, 42, 22),
    }
    for role, names in ROLES.items():
        img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        for name in names:
            d = defs[name]
            part = Image.open(LAYERS / d["file"]).convert("RGBA")
            img.alpha_composite(
                part, (round(d["x"] * width), round(d["y"] * height)))
        if role == "face":
            px = img.load()
            for yy in range(180, 420):
                for xx in range(280, 560):
                    r, g, b, a = px[xx, yy]
                    if a > 200 and r > 245 and g > 245 and b > 245:
                        px[xx, yy] = (255, 222, 202, 255)
        if role in masks:
            cx, cy, rx, ry = masks[role]
            mask = Image.new("L", (width, height), 0)
            from PIL import ImageDraw
            ImageDraw.Draw(mask).ellipse(
                [cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
            alpha = img.getchannel("A")
            img.putalpha(Image.composite(alpha, Image.new("L", img.size, 0), mask))
        img.save(out / f"{role}.png", optimize=True)
    print(f"wrote {len(ROLES)} role layers to {out}")


def patch(path: Path) -> None:
    model = json.loads(path.read_text())
    ids = {e["id"] for e in model["expressions"]}

    def add(expr):
        if expr["id"] not in ids:
            model["expressions"].append(expr)

    add({"id": "shy", "description": "Shy and bashful.",
         "parameters": [
             {"parameter": "ParamMouthForm", "value": 0.5, "blend": "add"},
             {"parameter": "ParamBrowLY", "value": 0.3, "blend": "add"},
             {"parameter": "ParamBrowRY", "value": 0.3, "blend": "add"},
             {"parameter": "ParamEyeBallY", "value": -0.5, "blend": "add"}]})
    add({"id": "wink", "description": "Winking.",
         "parameters": [
             {"parameter": "ParamEyeROpen", "value": 0, "blend": "multiply"},
             {"parameter": "ParamMouthForm", "value": 0.7, "blend": "add"}]})
    add({"id": "sleep", "description": "Sleepy, eyes closed.",
         "parameters": [
             {"parameter": "ParamEyeLOpen", "value": 0, "blend": "multiply"},
             {"parameter": "ParamEyeROpen", "value": 0, "blend": "multiply"},
             {"parameter": "ParamBrowLY", "value": -0.28, "blend": "add"},
             {"parameter": "ParamBrowRY", "value": -0.28, "blend": "add"}]})
    angry = next(e for e in model["expressions"] if e["id"] == "angry")
    tsun = copy.deepcopy(angry)
    tsun["id"] = "tsun"
    tsun["description"] = "Tsundere pout."
    add(tsun)
    path.write_text(json.dumps(model, separators=(",", ":")))
    print("expressions:", [e["id"] for e in model["expressions"]])


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--patch":
        patch(Path(sys.argv[2]))
    else:
        compose(Path(sys.argv[1]) if len(sys.argv) > 1
                else Path("/tmp/felis-iki-layers"))
