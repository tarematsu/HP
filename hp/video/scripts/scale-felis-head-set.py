#!/usr/bin/env python3
"""Scale face + hair + cat ears as one set, slightly larger.

2026-12-23 user feedback: make the face, hair and cat
ears a little bigger as one set.  The face (Body mesh,
10 layered primitives), hair (Hair.001, white strands
included), cat ears (Ear.001) and the hairpin are scaled
uniformly x1.05 about the chin/neck junction
(0, 0.970, 0.010), so the chin stays where it meets the
neck and the whole head set grows upward and outward
together -- proportions between face, hair and ears are
unchanged.  Face morph deltas (lip-sync, blink, smile,
expressions) scale by the same factor so expressions
stay proportional.  Normals are unchanged by a uniform
scale.  Skin (neck/body) and tail are untouched; the
neck top stays hidden inside the slightly larger head.

The binary chunk is rebuilt compactly (bufferView offsets
remapped, no duplicated attribute data) and the extras
flag guards reruns.

Usage: python3 scale-felis-head-set.py <felis-base.glb>
"""
import json
import struct
import sys

import numpy as np

DT = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
SCALE = 1.05
PIVOT = np.array([0.0, 0.970, 0.010])
MESHES = ('Body', 'Hair.001', 'Ear.001', 'Hairpin')


def read_glb(path):
    d = open(path, 'rb').read()
    ln = struct.unpack('<I', d[12:16])[0]
    g = json.loads(d[20:20 + ln])
    off = 20 + ln
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return g, d[off + 8:off + 8 + bl]


def acc(g, b, i):
    a = g['accessors'][i]
    n = NC[a['type']]
    v = g['bufferViews'][a['bufferView']]
    s = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(b, dtype=DT[a['componentType']],
                         count=a['count'] * n,
                         offset=s).reshape(a['count'], n).copy()


def main(path):
    g, b = read_glb(path)
    if g.get('extras', {}).get('headSetScaled'):
        raise SystemExit('already applied')

    view_data = {}
    bounds = {}
    for name in MESHES:
        mesh = next(m for m in g['meshes'] if m.get('name') == name)
        lo = np.full(3, np.inf)
        hi = np.full(3, -np.inf)
        for prim in mesh['primitives']:
            ai = prim['attributes']['POSITION']
            pos = acc(g, b, ai).astype(np.float64)
            pos = PIVOT + (pos - PIVOT) * SCALE
            view_data[g['accessors'][ai]['bufferView']] = \
                pos.astype(np.float32).tobytes()
            a = g['accessors'][ai]
            a['min'] = pos.min(0).tolist()
            a['max'] = pos.max(0).tolist()
            lo = np.minimum(lo, pos.min(0))
            hi = np.maximum(hi, pos.max(0))
            for target in prim.get('targets', []):
                mi = target['POSITION']
                ma = g['accessors'][mi]
                if 'sparse' not in ma or not ma['sparse']['count']:
                    continue
                vv = g['bufferViews'][ma['sparse']['values']['bufferView']]
                vals = np.frombuffer(
                    b, dtype='<f4', count=ma['sparse']['count'] * 3,
                    offset=vv.get('byteOffset', 0)).reshape(-1, 3).copy()
                vals = (vals * SCALE).astype(np.float32)
                view_data[ma['sparse']['values']['bufferView']] = \
                    vals.tobytes()
                if 'min' in ma:
                    ma['min'] = [x * SCALE for x in ma['min']]
                    ma['max'] = [x * SCALE for x in ma['max']]
        bounds[name] = [lo.round(4).tolist(), hi.round(4).tolist()]
        print(name, 'min', bounds[name][0], 'max', bounds[name][1])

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
    g.setdefault('extras', {})['headSetScaled'] = {
        'scale': SCALE, 'pivot': PIVOT.tolist(),
        'meshes': list(MESHES), 'bounds': bounds}
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    blob = struct.pack('<III', 0x46546C67, 2,
                       12 + 8 + len(js) + 8 + len(out))
    blob += struct.pack('<II', len(js), 0x4E4F534A) + js
    blob += struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(path, 'wb').write(blob)
    print('scale', SCALE, 'file bytes', len(blob))


if __name__ == '__main__':
    main(sys.argv[1])
