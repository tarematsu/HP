#!/usr/bin/env python3
"""Soften cheek blush to midpoint; lower hair/cat ears.

2026-12-23 user requests (two): the cheek pink in the
texture is too strong, make it the intermediate colour
between skin and pink; and move the hair and cat ears
a little down.

Cheeks: measured on the 1024 face sheet the blush
centres sit at uv about (0.324, 0.585) / (0.672,
0.585) with colour about RGB 249,182,169 against face
skin about 255,238,224. Blending the blush ellipse
halfway back toward that skin colour (Gaussian weight
matching the painted extent, so soft edges survive)
lands the centres on the midpoint, about 252,210,197.

Hair/ears: Hair.001 (white strands included), Ear.001
and the hairpin (attached to the hair) translate down
5mm as one set; face, body and tail are untouched and
morph deltas are unchanged by a pure translation.

Run once on felis-base.glb; extras flag guards reruns.
Usage: python3 soften-cheek-lower-hair-ears.py <glb>
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

CHEEK_CENTRES = [(0.3236, 0.5846), (0.6716, 0.5846)]
SKIN = np.array([255.0, 238.0, 224.0])
BLEND = 0.5
SIGMA = (0.085, 0.055)          # uv units
DOWN = 0.005                    # metres
MESHES = ('Hair.001', 'Ear.001', 'Hairpin')
DT = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_glb(path):
    data = open(path, 'rb').read()
    if struct.unpack('<I', data[0:4])[0] != 0x46546C67:
        raise SystemExit('not a GLB')
    jl = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack('<I', data[off:off + 4])[0]
    return gltf, data[off + 8:off + 8 + bl]


def acc(g, b, i):
    a = g['accessors'][i]
    n = NC[a['type']]
    v = g['bufferViews'][a['bufferView']]
    s = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(b, dtype=DT[a['componentType']],
                         count=a['count'] * n,
                         offset=s).reshape(a['count'], n).copy()


def centre(arr, u, v):
    h, w = arr.shape[:2]
    x, y = int(u * (w - 1)), int(v * (h - 1))
    patch = arr[y - 4:y + 5, x - 4:x + 5].reshape(-1, 3)
    return [round(float(c)) for c in np.median(patch, axis=0)]


def main(path):
    g, b = read_glb(path)
    extras = g.setdefault('extras', {})
    if extras.get('cheekSoftenedHairEarsLowered'):
        raise SystemExit('already applied')
    view_data = {}

    # --- cheek blush -> skin/pink midpoint ---
    mat = next(m for m in g['materials'] if m['name'] == 'Body')
    pbr = mat['pbrMetallicRoughness']
    src = g['textures'][pbr['baseColorTexture']['index']]['source']
    view = g['bufferViews'][g['images'][src]['bufferView']]
    s = view.get('byteOffset', 0)
    img = Image.open(io.BytesIO(
        b[s:s + view['byteLength']])).convert('RGB')
    arr = np.asarray(img).astype(np.float32)
    h, w = arr.shape[:2]
    before = [centre(arr, u, v) for u, v in CHEEK_CENTRES]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    weight = np.zeros((h, w), np.float32)
    for u, v in CHEEK_CENTRES:
        dx = (xx / (w - 1) - u) / SIGMA[0]
        dy = (yy / (h - 1) - v) / SIGMA[1]
        weight = np.maximum(weight, np.exp(-(dx ** 2 + dy ** 2)))
    alpha = (BLEND * weight)[..., None]
    arr = arr * (1 - alpha) + SKIN * alpha
    after = [centre(arr, u, v) for u, v in CHEEK_CENTRES]
    buf = io.BytesIO()
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8),
                    'RGB').save(buf, 'JPEG', quality=90)
    view_data[g['images'][src]['bufferView']] = buf.getvalue()
    g['images'][src]['mimeType'] = 'image/jpeg'

    # --- hair + cat ears (+ hairpin) down a little ---
    bounds = {}
    for name in MESHES:
        mesh = next(m for m in g['meshes'] if m.get('name') == name)
        lo = np.full(3, np.inf)
        hi = np.full(3, -np.inf)
        for prim in mesh['primitives']:
            ai = prim['attributes']['POSITION']
            pos = acc(g, b, ai).astype(np.float64)
            pos[:, 1] -= DOWN
            view_data[g['accessors'][ai]['bufferView']] = \
                pos.astype(np.float32).tobytes()
            a = g['accessors'][ai]
            a['min'] = pos.min(0).tolist()
            a['max'] = pos.max(0).tolist()
            lo = np.minimum(lo, pos.min(0))
            hi = np.maximum(hi, pos.max(0))
        bounds[name] = [lo.round(4).tolist(), hi.round(4).tolist()]
        print(name, 'max y', bounds[name][1][1])

    out = bytearray()
    for vi, view in enumerate(g['bufferViews']):
        while len(out) % 4:
            out.append(0)
        data = view_data.get(vi)
        if data is None:
            s = view.get('byteOffset', 0)
            data = b[s:s + view['byteLength']]
        view['byteOffset'] = len(out)
        view['byteLength'] = len(data)
        out += data
    while len(out) % 4:
        out.append(0)
    g['buffers'][0]['byteLength'] = len(out)
    extras['cheekSoftenedHairEarsLowered'] = {
        'blendToSkin': BLEND,
        'skin': [int(c) for c in SKIN],
        'centresBefore': before,
        'centresAfter': after,
        'downMm': DOWN * 1000,
        'meshes': list(MESHES),
        'bounds': bounds,
    }
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    blob = struct.pack('<III', 0x46546C67, 2,
                       12 + 8 + len(js) + 8 + len(out))
    blob += struct.pack('<II', len(js), 0x4E4F534A) + js
    blob += struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(path, 'wb').write(blob)
    print('cheek', before, '->', after,
          'down mm', DOWN * 1000, 'bytes', len(blob))


if __name__ == '__main__':
    main(sys.argv[1])
