#!/usr/bin/env python3
"""Light-blue iris + neck-front-to-jaw curve (2026-12-23).

User feedback: the dark blue eyes are unwanted, back to a
light blue; neck and jaw should join in one clean curve --
restore the original shape first, then connect the front
of the neck to the underside of the chin smoothly.

Eyes: measured, the current iris is pixel-identical in
median to Victoria's original texture (hue 152/255,
sat 134, val 135, RGB about 64,94,135) -- a deep navy
under the panel renderer.  Saturated blue pixels are
lightened toward a pale sky blue: hue -8 (a touch more
cyan), saturation x0.68, value lifted 42% of the way to
255.  Dark pupil pixels (val <= 60) are left alone so
the pupil stays readable; the painted gradient survives.
EyeHighlight gets a gentler version of the same shift.

Neck: geometry is first restored from the pre-smoothing
reference GLB (55b55edea, before smooth/repair raised and
flared the column), so back, sides and cap are exactly
the original shape.  Then only the front of the throat
is eased forward on a smooth control-point profile
(max +13mm around y=0.96-0.97, fading to zero below
y=0.925 and at the cap, and fading out sideways), so
the side profile runs chin -> jaw underside -> throat
as one concave curve instead of the original notch
(throat front z=0.020 at y=0.96, chin underside at
z=0.03..0.06, y=0.967).  No raise, no flare, nothing
sticks out behind the head shell.  Elastic Head-graded
skin weights from the earlier smoothing are kept.
Stored normals in the band blend toward geometric
normals so the shading curves through.

Usage: light-blue-eyes-curve-neck.py <glb> <reference.glb>
"""
import collections
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

DT = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

# (y, forward delta in metres) for the throat front.
PROFILE = [(0.900, 0.0), (0.925, 0.0), (0.940, 0.004),
           (0.950, 0.011), (0.960, 0.013), (0.970, 0.013),
           (0.980, 0.010), (0.990, 0.004), (0.995, 0.0)]


def read_glb(path):
    d = open(path, 'rb').read()
    ln = struct.unpack('<I', d[12:16])[0]
    g = json.loads(d[20:20 + ln])
    off = 20 + ln
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return g, bytearray(d[off + 8:off + 8 + bl])


def acc(g, b, i):
    a = g['accessors'][i]
    v = g['bufferViews'][a['bufferView']]
    n = NC[a['type']]
    s = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(b, dtype=DT[a['componentType']],
                         count=a['count'] * n,
                         offset=s).reshape(a['count'], n).copy()


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def profile_delta(y):
    ys = np.array([p[0] for p in PROFILE])
    ds = np.array([p[1] for p in PROFILE])
    out = np.zeros_like(y)
    for i in range(len(ys) - 1):
        m = (y >= ys[i]) & (y <= ys[i + 1])
        t = smoothstep(ys[i], ys[i + 1], y[m])
        out[m] = ds[i] + (ds[i + 1] - ds[i]) * t
    return out


def blend_geo_normals(pos, nor, tris, weights, k_max=0.6):
    geo = np.zeros_like(pos)
    fn = np.cross(pos[tris[:, 1]] - pos[tris[:, 0]],
                  pos[tris[:, 2]] - pos[tris[:, 0]])
    for c in range(3):
        np.add.at(geo, tris[:, c], fn)
    ln = np.linalg.norm(geo, axis=1, keepdims=True)
    geo = geo / np.maximum(ln, 1e-12)
    k = (k_max * weights)[:, None]
    mixed = nor + (geo - nor) * k
    nor[:] = mixed / np.maximum(
        np.linalg.norm(mixed, axis=1, keepdims=True), 1e-12)


def curve_neck(pos, nor, tris):
    x, y, z = pos[:, 0].copy(), pos[:, 1].copy(), pos[:, 2].copy()
    front = smoothstep(-0.005, 0.018, z)
    centre = 1.0 - smoothstep(0.014, 0.030, np.abs(x))
    gate = front * centre
    pos[:, 2] += profile_delta(y) * gate
    w = gate * smoothstep(0.925, 0.945, y) \
        * (1.0 - smoothstep(0.985, 0.995, y))
    blend_geo_normals(pos, nor, tris, w)
    return int((gate > 0.01).sum())


def material_image(g, b, name):
    mat = next(m for m in g['materials'] if m['name'] == name)
    tex = mat['pbrMetallicRoughness']['baseColorTexture']['index']
    src = g['textures'][tex]['source']
    view = g['bufferViews'][g['images'][src]['bufferView']]
    s = view.get('byteOffset', 0)
    raw = bytes(b[s:s + view['byteLength']])
    return src, Image.open(io.BytesIO(raw)).convert('RGBA')


def lighten_blue(img, hue_shift, sat_scale, val_lift):
    hsv = np.asarray(img.convert('HSV')).astype(np.float64)
    h, s, v = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    mask = (h > 125) & (h < 175) & (s > 35) & (v > 60)
    h[mask] += hue_shift
    s[mask] *= sat_scale
    v[mask] += (255.0 - v[mask]) * val_lift
    out = Image.fromarray(
        np.clip(hsv, 0, 255).astype(np.uint8), 'HSV'
    ).convert('RGBA')
    out.putalpha(img.split()[3])
    return out, int(mask.sum())


def iris_median(img):
    a = np.asarray(img)
    hsv = np.asarray(img.convert('HSV')).astype(int)
    mask = (a[:, :, 3] > 10) & (hsv[:, :, 1] > 25) \
        & (hsv[:, :, 2] > 60)
    return [int(round(c)) for c in
            np.median(a[:, :, :3][mask], axis=0)]


def png_bytes(img):
    buf = io.BytesIO()
    img.quantize(colors=256, method=Image.FASTOCTREE).save(
        buf, 'PNG', optimize=True)
    return buf.getvalue()


def main(path, ref_path):
    g, b = read_glb(path)
    rg, rb = read_glb(ref_path)
    if g.get('extras', {}).get('lightBlueEyesCurveNeck'):
        raise SystemExit('already applied')
    replacements = {}

    def rewrite(acc_i, arr):
        replacements[g['accessors'][acc_i]['bufferView']] = \
            arr.tobytes()
        a = g['accessors'][acc_i]
        if 'min' in a:
            a['min'] = arr.min(0).astype(float).tolist()
            a['max'] = arr.max(0).astype(float).tolist()

    # Neck: restore original geometry, then front curve.
    prim = g['meshes'][4]['primitives'][0]
    at = prim['attributes']
    rat = rg['meshes'][4]['primitives'][0]['attributes']
    pos = acc(rg, rb, rat['POSITION']).astype(np.float64)
    nor = acc(rg, rb, rat['NORMAL']).astype(np.float64)
    tris = acc(g, b, prim['indices']).ravel().astype(int) \
        .reshape(-1, 3)
    n = curve_neck(pos, nor, tris)
    for y0 in (0.94, 0.95, 0.96, 0.97, 0.98):
        cen = pos[(np.abs(pos[:, 1] - y0) < 0.005)
                  & (np.abs(pos[:, 0]) < 0.008)]
        print(f'y={y0:.2f} throat front z='
              f'{cen[:, 2].max():.3f}')
    print(f'neck front verts {n}, top y {pos[:, 1].max():.3f} '
          f'(original, not raised)')
    rewrite(at['POSITION'], pos.astype(np.float32))
    rewrite(at['NORMAL'], nor.astype(np.float32))

    # Eyes: deep navy -> light blue.
    counts = {}
    src, img = material_image(g, b, 'EyeIris')
    img, counts['EyeIris'] = lighten_blue(img, -8, 0.68, 0.42)
    median = iris_median(img)
    replacements[g['images'][src]['bufferView']] = png_bytes(img)
    g['images'][src]['mimeType'] = 'image/png'
    src, img = material_image(g, b, 'EyeHighlight')
    img, counts['EyeHighlight'] = lighten_blue(
        img, -10, 0.70, 0.15)
    replacements[g['images'][src]['bufferView']] = png_bytes(img)
    g['images'][src]['mimeType'] = 'image/png'
    print(f'lightened {counts}, iris median RGB {median}')

    out = bytearray()
    for vi, view in enumerate(g['bufferViews']):
        while len(out) % 4:
            out.append(0)
        data = replacements.get(vi)
        if data is None:
            s = view.get('byteOffset', 0)
            data = bytes(b[s:s + view['byteLength']])
        view['byteOffset'] = len(out)
        view['byteLength'] = len(data)
        out += data
    while len(out) % 4:
        out.append(0)
    g['buffers'][0]['byteLength'] = len(out)
    g.setdefault('extras', {})['lightBlueEyesCurveNeck'] = {
        'irisMedianRgb': median,
        'neckFrontMaxDeltaMm': 13,
        'neckRestoredOriginal': True,
    }
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    blob = struct.pack('<III', 0x46546C67, 2,
                       12 + 8 + len(js) + 8 + len(out))
    blob += struct.pack('<II', len(js), 0x4E4F534A) + js
    blob += struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(path, 'wb').write(blob)
    print('file bytes', len(blob))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
