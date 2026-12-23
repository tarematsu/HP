#!/usr/bin/env python3
"""Compose role layers for the Iki rig and patch expressions.

Manual (2026-12-23): role-named, same-size, full-canvas
transparent PNGs -> @ikijs/mcp auto_rig_from_layers.
User work is zero: parts come from
build-felis-role-layers.py, no Gemini/browser step.

Usage:
  build-felis-iki.py [layers-out-dir]   # default /tmp/felis-iki-layers
  build-felis-iki.py --patch public/felis/felis.iki

Rig step (MCP stdio, @ikijs/mcp@0.40.1):
  auto_rig_from_layers {layers: [{path}...13 roles],
    customParts: [{id: "neck", path: "layers/neck.png",
      anchor: "face", tie: [435, 460],
      after: "hair_back"}],
    rigPlan: {turn: {amount: 0.85}},
    outputPath: "felis.iki", quantizeColors: 256}
then --patch adds shy/wink/sleep/tsun (11 expressions).
"""
import base64
import copy
import io
import json
import math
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
    """Copy role layers (build-felis-role-layers.py output).

    Roles are already same-size full-canvas transparent
    PNGs; neck rides as a customPart (manual 3.3).
    """
    import shutil
    out.mkdir(parents=True, exist_ok=True)
    for name in ("face", "eye_L", "eye_R", "iris_L",
                 "iris_R", "lash_L", "lash_R",
                 "lash_lower_L", "lash_lower_R", "nose",
                 "mouth_inner", "mouth_teeth",
                 "mouth_tongue", "lip_upper", "lip_lower",
                 "hair_front", "hair_back", "hair_side_L",
                 "hair_side_R", "body", "ponytail"):
        shutil.copy(LAYERS / f"{name}.png", out / f"{name}.png")
    print(f"copied 21 role layers to {out}")


def _smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _warp(part, parameter, fn, values=(-1, 0, 1)):
    """Add/replace a warp; fn(vx, vy, value) -> (dx, dy)
    in normalized part coordinates (manual 4.3)."""
    verts = part["mesh"]["vertices"]
    keyforms = []
    for value in values:
        offsets = []
        for i in range(0, len(verts), 2):
            dx, dy = fn(verts[i], verts[i + 1], value)
            offsets += [round(dx, 5), round(dy, 5)]
        keyforms.append({"value": value, "offsets": offsets})
    part.setdefault("warps", [])
    part["warps"] = [w for w in part["warps"]
                     if w["parameter"] != parameter]
    part["warps"].append({"parameter": parameter,
                          "keyforms": keyforms})


def _texture_png(draw, size):
    from PIL import Image, ImageFilter
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    draw(img)
    img = img.filter(ImageFilter.GaussianBlur(6))
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(
        buf.getvalue()).decode()


def _grid_part(pid, width, height, x, y, order, deformer,
               texture_index, bindings):
    cols, rows = 8, 4
    verts, uvs, indices = [], [], []
    for r in range(rows + 1):
        for c in range(cols + 1):
            vx, vy = c / cols - 0.5, 0.5 - r / rows
            verts += [vx, vy]
            uvs += [c / cols, r / rows]
    for r in range(rows):
        for c in range(cols):
            a = r * (cols + 1) + c
            indices += [a, a + 1, a + cols + 1,
                        a + 1, a + cols + 2, a + cols + 1]
    return {"id": pid, "color": [1, 1, 1, 1],
            "width": width, "height": height,
            "transform": {"x": x, "y": y}, "order": order,
            "bindings": bindings,
            "texture": {"index": texture_index,
                        "uv": {"x": 0, "y": 0,
                               "width": 1, "height": 1}},
            "deformer": deformer,
            "mesh": {"vertices": verts, "uvs": uvs,
                     "indices": indices}, "warps": []}


def enhance(model):
    """Manual 4.3-4.6 + 3.3 structure on the auto-rig.

    The auto-rig alone gave 23 parameters; the manual's
    final form is 28. Add eyeball / eye-smile / cheek /
    bust / bangs-lag parameters with warps, the bangs
    anti-wig set (4.4), manual hair physics (4.5), a
    neck plug + collar shadow structure (3.3), a mouth
    interior for open lip-sync, and cheek blush driven
    by ParamCheek. Idempotent: safe to re-run.
    """
    params = {q["id"] for q in model["parameters"]}
    for pid, name, lo, hi, default in [
            ("ParamEyeBallX", "Eyeball X", -1, 1, 0),
            ("ParamEyeBallY", "Eyeball Y", -1, 1, 0),
            ("ParamEyeLSmile", "Eye Smile L", 0, 1, 0),
            ("ParamEyeRSmile", "Eye Smile R", 0, 1, 0),
            ("ParamCheek", "Cheek", 0, 1, 0),
            ("ParamBustX", "Bust X", -1, 1, 0),
            ("ParamBustY", "Bust Y", -1, 1, 0),
            ("ParamBangsLagX", "Bangs Lag X", -1, 1, 0),
            ("ParamBangsLagY", "Bangs Lag Y", -1, 1, 0)]:
        if pid not in params:
            model["parameters"].append(
                {"id": pid, "name": name, "min": lo,
                 "max": hi, "default": default})
    parts = {q["id"]: q for q in model["parts"]}

    # Eyeball gaze + eye smile (manual 4.6). The eye
    # part is white+iris merged, so shift is graded to
    # the centre and kept small (about 3.5px).
    for pid, smile in [("eye_L", "ParamEyeLSmile"),
                       ("eye_R", "ParamEyeRSmile")]:
        eye = parts[pid]
        if "iris_L" not in parts:
            _warp(eye, "ParamEyeBallX", lambda vx, vy, v:
                  (0.075 * v * (1 - abs(vx) * 0.6)
                   * (1 - abs(vy)), 0))
            _warp(eye, "ParamEyeBallY", lambda vx, vy, v:
                  (0, 0.09 * v * (1 - abs(vx) * 0.6)
                   * (1 - abs(vy))))
        _warp(eye, smile, lambda vx, vy, v:
              (0, 0.06 * v * max(0.0, 1 - (2 * vx) ** 2)
               * (0.5 + vy)), values=(0, 1))

    # Bust (manual 4.3): Gaussian weight on body,
    # collar hard-zero, amplitudes scaled to this
    # 924x2048 canvas (manual: centre (15,78) sigma
    # 95/58 on 832x1216; ours centre model (-29,404)).
    body = parts["body"]
    # Bust centre: body top area (collar at body top,
    # centre ~28% down from the top of the body box).
    bcx = body["transform"]["x"]
    upper = body["height"] < 900
    bcy = (body["transform"]["y"] + body["height"] / 2
           - body["height"] * (0.42 if upper else 0.28))
    collar_y = bcy + body["height"] * (0.17 if upper else 0.10)
    def bust_weight(vx, vy):
        mx = vx * body["width"] + body["transform"]["x"]
        my = vy * body["height"] + body["transform"]["y"]
        if my > collar_y:
            return 0.0, mx
        w = math.exp(-(((mx - bcx) / 105) ** 2
                       + ((my - bcy) / (80 if upper else 98)) ** 2))
        return w, mx
    _warp(body, "ParamBustY", lambda vx, vy, v:
          (lambda w, mx: (1.8 / body["width"] * w * v
                          * (1 if mx > bcx else -1),
                          8 / body["height"] * w * v))
          (*bust_weight(vx, vy)))
    _warp(body, "ParamBustX", lambda vx, vy, v:
          (lambda w, mx: (7.5 / body["width"] * w * v,
                          1.4 / body["height"] * w * v))
          (*bust_weight(vx, vy)))

    # Bangs anti-wig set (manual 4.4): lag channels,
    # crown follow rescale, back-hair reverse parallax.
    front = parts["hair_front"]
    def grade(vy):
        return _smoothstep(0.1, -0.5, vy)
    _warp(front, "ParamBangsLagX", lambda vx, vy, v:
          (-0.045 * grade(vy) * v,
           -0.010 * grade(vy) * v))
    _warp(front, "ParamBangsLagY", lambda vx, vy, v:
          (0, 0.030 * grade(vy) * v))
    already = any(c["id"] == "bangsLagX"
                  for c in model["physics"])
    if not already:
        verts = front["mesh"]["vertices"]
        for warp in front.get("warps", []):
            if warp["parameter"] not in (
                    "ParamAngleX", "ParamAngleY"):
                continue
            for kf in warp["keyforms"]:
                for i in range(0, len(verts), 2):
                    vy = verts[i + 1]
                    factor = 0.30 + 0.70 * _smoothstep(
                        0.20, -0.22, vy)
                    kf["offsets"][i] = round(
                        kf["offsets"][i] * factor, 5)
                    kf["offsets"][i + 1] = round(
                        kf["offsets"][i + 1] * factor, 5)
    back = parts["hair_back"]
    if not already:
        for warp in back.get("warps", []):
            if warp["parameter"] == "ParamAngleX":
                for kf in warp["keyforms"]:
                    kf["offsets"] = [round(o * -1.2, 5)
                                     for o in kf["offsets"]]

    # Hair physics (manual 4.5) + bangs lag chains.
    def chain(cid, inputs, output, scale, k, c):
        return {"id": cid, "inputs": inputs,
                "output": {"parameter": output,
                           "scale": scale},
                "mass": 1, "stiffness": k, "damping": c}
    def lag(pid, w):
        return {"parameter": pid, "weight": w,
                "mode": "lag"}
    model["physics"] = [
        chain("hairSway",
              [lag("ParamAngleX", 1),
               {"parameter": "ParamAmbientSway",
                "weight": 0.25},
               lag("ParamBodyAngleX", 0.67),
               lag("ParamAngleY", 0.3)],
              "ParamHairSwayX", 16.5, 46, 4.6),
        chain("hairTilt",
              [lag("ParamAngleZ", 1),
               lag("ParamBodyAngleX", 0.45)],
              "ParamHairSwayZ", 10.5, 52, 5.0),
        chain("hairBack",
              [lag("ParamAngleX", 1),
               lag("ParamAngleZ", 0.4),
               lag("ParamAmbientSway", 1.73),
               lag("ParamBodyAngleZ", 0.27),
               lag("ParamAngleY", 0.55),
               lag("ParamBodyAngleY", 0.3)],
              "ParamHairBackSway", 8.5, 24, 3.4),
        chain("bangsLagX", [lag("ParamAngleX", 1)],
              "ParamBangsLagX", 1, 34, 3.6),
        chain("bangsLagY", [lag("ParamAngleY", 0.8)],
              "ParamBangsLagY", 1, 30, 3.4),
    ]

    # Extra parts (cheek, plus neck plug / mouth
    # interior only when the layer set lacks them: the
    # catgirl zip has a real lip set and neck in body).
    if "cheek" not in parts:
        from PIL import ImageDraw
        def draw_cheek(img):
            d = ImageDraw.Draw(img)
            for cx in (55, 145):
                d.ellipse([cx - 42, 12, cx + 42, 68],
                          fill=(255, 130, 155, 110))
        def draw_mouth(img):
            d = ImageDraw.Draw(img)
            d.ellipse([6, 4, 58, 44], fill=(122, 38, 52, 255))
            d.ellipse([14, 26, 50, 46],
                      fill=(232, 120, 140, 255))
        def draw_neck(img):
            d = ImageDraw.Draw(img)
            for yy in range(160):
                t = yy / 159
                r = int(196 + 59 * t)
                g = int(150 + 72 * t)
                b = int(138 + 64 * t)
                d.line([(18, yy), (72, yy)],
                       fill=(r, g, b, 255))
        face = parts["face"]
        extra = []
        base = len(model["textures"])
        model["textures"].append(
            {"source": _texture_png(draw_cheek, (200, 80))})
        cheek = _grid_part(
            "cheek", 200, 80, face["transform"]["x"],
            face["transform"]["y"] - 40,
            face["order"] + 1, "headDeformer",
            base, [{"parameter": "ParamCheek",
                    "channel": "opacity",
                    "from": 0, "to": 0.55}])
        _warp(cheek, "ParamAngleX", lambda vx, vy, v:
              (0.09 * v, 0), values=(-30, 0, 30))
        extra.append(cheek)
        if "mouth_inner" not in parts and "mouth" in parts:
            model["textures"].append(
                {"source": _texture_png(draw_mouth, (64, 48))})
            mouth_in = _grid_part(
                "mouth_interior", 34, 26,
                parts["mouth"]["transform"]["x"],
                parts["mouth"]["transform"]["y"],
                face["order"] + 1, "mouthWarp",
                len(model["textures"]) - 1,
                [{"parameter": "ParamMouthOpenY",
                  "channel": "opacity", "from": 0, "to": 1},
                 {"parameter": "ParamMouthOpenY",
                  "channel": "scaleY",
                  "from": 0.15, "to": 1}])
            extra.append(mouth_in)
        if "neck" in parts:
            model["textures"].append(
                {"source": _texture_png(draw_neck, (90, 160))})
            neck = _grid_part(
                "neck_plug", 90, 160,
                face["transform"]["x"] + 2,
                face["transform"]["y"]
                - face["height"] / 2 - 60,
                1, "bodyWarp", len(model["textures"]) - 1, [])
            _warp(neck, "ParamAngleX", lambda vx, vy, v:
                  (0.55 * (v / 30) * (0.5 + vy), 0),
                  values=(-30, 0, 30))
            _warp(neck, "ParamAngleY", lambda vx, vy, v:
                  (0, 0.18 * (v / 30) * (0.5 + vy)),
                  values=(-30, 0, 30))
            for part in model["parts"]:
                if part["order"] >= 1:
                    part["order"] += 1
            extra.append(neck)
        model["parts"] += extra

    # Expression cheek / tsun mouth (manual 5.4).
    cheek_values = {"shy": 0.85, "tsun": 0.55,
                    "smile": 0.35, "laugh": 0.5,
                    "nervous": 0.4}
    for expr in model["expressions"]:
        if expr["id"] in cheek_values and not any(
                q["parameter"] == "ParamCheek"
                for q in expr["parameters"]):
            expr["parameters"].append(
                {"parameter": "ParamCheek",
                 "value": cheek_values[expr["id"]],
                 "blend": "overwrite"})
        if expr["id"] == "tsun":
            for q in expr["parameters"]:
                if q["parameter"] == "ParamMouthForm":
                    q["value"] = -0.75
    print("parameters:", len(model["parameters"]),
          "parts:", len(model["parts"]),
          "physics:", len(model["physics"]))



def patch(path: Path) -> None:
    model = json.loads(path.read_text())
    ids = {e["id"] for e in model["expressions"]}

    declared = {q["id"] for q in model["parameters"]}

    def add(expr):
        expr["parameters"] = [
            q for q in expr["parameters"]
            if q["parameter"] in declared
            or q["parameter"] == "ParamCheek"]
        if expr["id"] not in ids:
            model["expressions"].append(expr)
            ids.add(expr["id"])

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
    # No brow layers in the catgirl set: the auto-rig
    # omits angry/sad, so declare them from mouth/eyes.
    add({"id": "angry", "description": "Angry glare.",
         "parameters": [
             {"parameter": "ParamMouthForm", "value": -1, "blend": "add"},
             {"parameter": "ParamEyeLOpen", "value": 0.65, "blend": "multiply"},
             {"parameter": "ParamEyeROpen", "value": 0.65, "blend": "multiply"},
             {"parameter": "ParamEyeBallY", "value": 0.2, "blend": "add"}]})
    add({"id": "sad", "description": "Sad and downcast.",
         "parameters": [
             {"parameter": "ParamMouthForm", "value": -0.8, "blend": "add"},
             {"parameter": "ParamEyeLOpen", "value": 0.55, "blend": "multiply"},
             {"parameter": "ParamEyeROpen", "value": 0.55, "blend": "multiply"},
             {"parameter": "ParamEyeBallY", "value": -0.4, "blend": "add"}]})
    angry = next(e for e in model["expressions"] if e["id"] == "angry")
    tsun = copy.deepcopy(angry)
    tsun["id"] = "tsun"
    tsun["description"] = "Tsundere pout."
    add(tsun)
    enhance(model)
    path.write_text(json.dumps(model, separators=(",", ":")))
    print("expressions:", [e["id"] for e in model["expressions"]])


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--patch":
        patch(Path(sys.argv[2]))
    else:
        compose(Path(sys.argv[1]) if len(sys.argv) > 1
                else Path("/tmp/felis-iki-layers"))
