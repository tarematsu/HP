#!/usr/bin/env python3
"""Repair the neck-to-face smoothing (c806450a7).

2026-12-23 feedback on the comparison image: obviously wrong.
Measured cause: smooth-felis-neck-face.py raised the neck
column +30mm (top y 0.992 -> 1.017) and flared/expanded it,
so at y=1.01 the neck back (z=-0.029) stuck out ~12mm
behind the head shell (back z=-0.017) and the sides formed
a visible fin/collar slab behind the jaw and ear in side
view.  The cap was not hidden inside the head at all.

Repair: restore neck (Skin prim0) and face (Body prim0/1)
POSITION/NORMAL from the pre-c806 reference GLB, keep the
elastic Head-graded skin weights from c806 (invisible and
correct), then apply only a gentle join that stays inside
the head silhouette:
  * column raised +20mm into the head but tapered inward
    (x0.70, z pulled toward the axis: back -0.031 -> -0.013,
    inside the head shell back -0.017 at that height) so
    the cap tucks inside and the throat meets the jaw
    underside with no wedge gap;
  * a small flare bell under the jaw (x1.10 max, y~0.955);
  * throat front +6mm bell under the chin;
  * light Laplacian + normal blend in the seam band only
    (not on the raised ring, which would collapse it).
Face geometry is restored untouched.

Usage: repair-felis-neck-face.py <glb> <pre-c806-reference.glb>
"""
import collections
import json
import struct
import sys

import numpy as np

DT = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_glb(path):
    d = open(path, 'rb').read()
    ln = struct.unpack('<I', d[12:16])[0]
    g = json.loads(d[20:20 + ln])
    off = 20 + ln
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return g, d[off + 8:off + 8 + bl]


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


def laplacian(pos, tris, weights, iterations=4, lam=0.3):
    nbr = collections.defaultdict(set)
    for a, b, c in tris:
        nbr[a].update((b, c))
        nbr[b].update((a, c))
        nbr[c].update((a, b))
    idx = [i for i, w in enumerate(weights) if w > 0 and i in nbr]
    lists = [sorted(nbr[i]) for i in idx]
    for _ in range(iterations):
        old = pos.copy()
        for i, ns in zip(idx, lists):
            pos[i] += lam * weights[i] * (old[ns].mean(0) - old[i])


def blend_geo_normals(pos, nor, tris, weights, k_max=0.5):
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


def gentle_neck(pos, nor, tris):
    x, y, z = pos[:, 0].copy(), pos[:, 1].copy(), pos[:, 2].copy()
    gate_x = 1.0 - smoothstep(0.028, 0.040, np.abs(x))
    # Raise the column into the head, tapered inside the
    # shell: top x +-0.018 (jaw +-0.044), back z -0.013
    # (shell back -0.017), front meets the jaw underside.
    t_top = smoothstep(0.955, 0.992, y) * gate_x
    pos[:, 1] += 0.020 * t_top ** 1.5
    pos[:, 0] *= 1.0 - 0.30 * t_top
    pos[:, 2] = z * (1.0 - 0.45 * t_top) + 0.004 * t_top
    # Small flare bell under the jaw angle.
    bell = np.exp(-((y - 0.955) / 0.014) ** 2) * gate_x
    pos[:, 0] *= 1.0 + 0.10 * bell
    # Throat front forward a little, under the chin.
    front = smoothstep(-0.002, 0.018, z)
    centre = 1.0 - smoothstep(0.012, 0.028, np.abs(x))
    pos[:, 2] += 0.006 * np.exp(-((y - 0.955) / 0.015) ** 2) \
        * front * centre
    w = smoothstep(0.93, 0.955, y) \
        * (1.0 - smoothstep(0.97, 0.99, y)) * gate_x
    laplacian(pos, tris, w)
    blend_geo_normals(pos, nor, tris, w)
    return int((gate_x > 0.01).sum())


def main(path, ref_path):
    g, b = read_glb(path)
    rg, rb = read_glb(ref_path)
    if g.get('extras', {}).get('neckFaceRepaired'):
        raise SystemExit('already applied')
    replacements = {}

    def rewrite(acc_i, arr):
        replacements[g['accessors'][acc_i]['bufferView']] = \
            arr.tobytes()
        a = g['accessors'][acc_i]
        if 'min' in a:
            a['min'] = arr.min(0).astype(float).tolist()
            a['max'] = arr.max(0).astype(float).tolist()

    def ref_attr(mi, pi, name):
        at = rg['meshes'][mi]['primitives'][pi]['attributes']
        return acc(rg, rb, at[name]).astype(np.float64)

    # Neck: restore, then gentle join.  Weights/joints kept.
    prim = g['meshes'][4]['primitives'][0]
    at = prim['attributes']
    pos = ref_attr(4, 0, 'POSITION')
    nor = ref_attr(4, 0, 'NORMAL')
    tris = acc(g, b, prim['indices']).ravel().astype(int).reshape(-1, 3)
    n = gentle_neck(pos, nor, tris)
    band = pos[(pos[:, 1] > 0.99)]
    print(f'neck gate verts {n}, top y {pos[:, 1].max():.3f}, '
          f'above-0.99 z[{band[:, 2].min():.3f},{band[:, 2].max():.3f}] '
          f'x[{band[:, 0].min():.3f},{band[:, 0].max():.3f}]')
    rewrite(at['POSITION'], pos.astype(np.float32))
    rewrite(at['NORMAL'], nor.astype(np.float32))

    # Face shell + back of head: restore untouched.
    for pi in (0, 1):
        at = g['meshes'][0]['primitives'][pi]['attributes']
        rewrite(at['POSITION'],
                ref_attr(0, pi, 'POSITION').astype(np.float32))
        rewrite(at['NORMAL'],
                ref_attr(0, pi, 'NORMAL').astype(np.float32))

    out = bytearray()
    for vi, view in enumerate(g['bufferViews']):
        while len(out) % 4:
            out.append(0)
        data = replacements.get(vi)
        if data is None:
            s = view.get('byteOffset', 0)
            data = b[s:s + view['byteLength']]
        assert len(data) == view['byteLength'], vi
        view['byteOffset'] = len(out)
        out += data
    while len(out) % 4:
        out.append(0)
    g['buffers'][0]['byteLength'] = len(out)
    g.setdefault('extras', {})['neckFaceRepaired'] = True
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
