#!/usr/bin/env python3
"""Close Felis's mouth at morph 0 (2026-12-23).

User: default and closed barely differ; closed is not
closed. Measured on the Victoria face: even with every
morph at 0 the teeth show as a slit, and the smile morph
(VRM Joy x0.55) opens the mouth further, so the resting
smile 0.58 + mouth base 0.18 read as a fixed grin.

Fix, using the v_aa delta itself as the closing field:
  base position += C   where C = -0.4 * v_aa delta
                       (mouth band only), so morph 0 is
                       a closed lip line;
  v_aa delta    -= C   full-open endpoint unchanged,
                       lip-sync just reaches it sooner;
  smile delta   += C   removes the opening component
                       from Joy: corners/eyes still smile,
                       lips stay shut;
  exprAlert     -= C   surprise endpoint unchanged.
In-place same-size edit; guard via extras.mouthClosed.
"""
import json, struct, sys
import numpy as np

DT = {5126:'f4',5123:'u2',5125:'u4',5121:'u1',5122:'i2'}
NC = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
CLOSE = 0.4

def read_glb(path):
    d = open(path,'rb').read()
    ln = struct.unpack('<I', d[12:16])[0]
    g = json.loads(d[20:20+ln]); off = 20+ln
    bl = struct.unpack('<I', d[off:off+4])[0]
    return g, bytearray(d[off+8:off+8+bl])

def write_glb(path, g, binary):
    js = json.dumps(g, separators=(',',':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    binary = bytes(binary)
    binary += b'\x00' * ((4 - len(binary) % 4) % 4)
    out = struct.pack('<III', 0x46546C67, 2,
                      12+8+len(js)+8+len(binary))
    out += struct.pack('<II', len(js), 0x4E4F534A) + js
    out += struct.pack('<II', len(binary), 0x004E4942) + binary
    open(path,'wb').write(out)

def view(g, b, i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]
    n = NC[a['type']]
    return np.frombuffer(
        b, dtype=DT[a['componentType']], count=a['count']*n,
        offset=v.get('byteOffset',0)+a.get('byteOffset',0)
    ).reshape(a['count'], n)

def sparse(g, b, i, count):
    """Return (dense delta, sparse indices, sparse values view)."""
    a = g['accessors'][i]
    if 'sparse' not in a:
        return view(g, b, i).astype(np.float64), None, None
    sp = a['sparse']
    iv = g['bufferViews'][sp['indices']['bufferView']]
    idx = np.frombuffer(
        b, dtype=DT[sp['indices']['componentType']],
        count=sp['count'], offset=iv.get('byteOffset',0)).copy()
    vv = g['bufferViews'][sp['values']['bufferView']]
    vals = np.frombuffer(
        b, dtype='f4', count=sp['count']*3,
        offset=vv.get('byteOffset',0)).reshape(-1, 3)
    out = np.zeros((count, 3)); out[idx] = vals
    return out, idx, vals

def main(src, dst):
    g, b = read_glb(src)
    if g.get('extras', {}).get('mouthClosed'):
        raise SystemExit('already applied')
    mesh = g['meshes'][0]
    names = mesh['extras']['targetNames']
    # 0 = face skin, 2 = mouth interior (teeth/tongue/lips)
    for pi in (0, 2):
        prim = mesh['primitives'][pi]
        posv = view(g, b, prim['attributes']['POSITION'])
        pos = posv.astype(np.float64)
        deltas = {}
        for ti, name in enumerate(names):
            deltas[name] = sparse(
                g, b, prim['targets'][ti]['POSITION'], len(pos))
        gate = ((pos[:,1] > 0.96) & (pos[:,1] < 1.01) &
                (np.abs(pos[:,0]) < 0.04)).astype(float)
        close = -CLOSE * deltas['vrc.v_aa'][0] * gate[:,None]
        posv[:] = (pos + close).astype(np.float32)
        acc = g['accessors'][prim['attributes']['POSITION']]
        acc['min'] = posv.min(0).tolist()
        acc['max'] = posv.max(0).tolist()
        mods = {'vrc.v_aa': -close, 'smile': close,
                'exprAlert': -close}
        for name, mod in mods.items():
            delta, idx, vals = deltas[name]
            new = delta + mod
            if idx is not None:
                vals[:] = new[idx].astype(np.float32)
            else:
                view(g, b, prim['targets'][
                    names.index(name)]['POSITION'])[:] = \
                    new.astype(np.float32)
            acc = g['accessors'][prim['targets'][
                names.index(name)]['POSITION']]
            acc['min'] = new.min(0).tolist()
            acc['max'] = new.max(0).tolist()
        print(pi, 'close max mm',
              round(float(np.linalg.norm(
                  close, axis=1).max())*1000, 2))
    g.setdefault('extras', {})['mouthClosed'] = True
    write_glb(dst, g, b)
    print('wrote', dst)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
