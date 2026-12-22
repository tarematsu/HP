#!/usr/bin/env python3
"""Smooth the neck-to-face connection.

2026-12-23 feedback: the connection from neck to face looks
cut off; make it smooth.

Measured on felis-base.glb (bind space, metres):
  * The face shell (Body mesh, 100% Head weights) ends at
    the jaw underside: chin y=0.966 z=0.054, jaw back edge
    y=0.985 z=0.009, jaw width x=+-0.044 at y=0.98.
  * The neck column (Skin mesh) is much narrower
    (x=+-0.026) and its front recedes as it rises:
    throat front z=0.031 at y=0.943 but z=0.000 at y=0.985,
    ending in a flat cap ring at y=0.985..0.992
    (z=0.000..-0.031).  From the side a wedge-shaped gap
    opens between the jaw underside diagonal and that cap,
    so the head reads as floating / cut off from the neck.
  * Skinning makes it worse: face verts are 100% Head while
    the neck top averages Neck 0.62 / Head 0.29, so a head
    tilt or nod tears the seam open instead of stretching.

Fix, all graded so nothing steps:
  * Extend the neck column upward into the head interior
    (top ring +30mm, fading in from y=0.955) so the flat cap
    is hidden inside the face shell from every angle.
  * Flare the upper neck sideways (x1.38 at the top, tucked
    under the jaw angle) and expand it front-back, so the
    jaw-to-neck silhouette is one concave curve.
  * Bring the throat front forward in a smooth bell peaking
    under the chin (+15mm at y=0.963), meeting the jaw
    underside instead of receding behind it.
  * Ease the jaw underside itself down/back a few mm and
    Laplacian-smooth both sides of the seam; blend stored
    normals toward geometric normals in the region so the
    shading curves through instead of banding.
  * Grade the skin weights toward Head up the neck
    (top ~85% Head, fading to unchanged below y=0.94) so
    head motion carries the throat with it and the join
    stretches elastically instead of tearing.

Same-size in-place attribute rewrites; extras flag guards
reruns.  Usage: python3 smooth-felis-neck-face.py <glb>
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


def laplacian(pos, tris, weights, iterations=6, lam=0.35):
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


def blend_geo_normals(pos, nor, tris, weights, k_max=0.7):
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


def fix_neck(pos, nor, tris, joints, weights, head_joint):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    gate_x = 1.0 - smoothstep(0.028, 0.040, np.abs(x))
    gate = gate_x * smoothstep(0.925, 0.945, y)
    t_up = smoothstep(0.955, 0.992, y)
    front = smoothstep(-0.002, 0.018, z)
    # Extend the column up into the head, flare under the jaw.
    pos[:, 1] += 0.030 * t_up ** 1.6 * gate_x * \
        smoothstep(0.94, 0.97, y)
    pos[:, 0] *= 1.0 + 0.38 * t_up ** 2 * gate
    zc = -0.010
    pos[:, 2] = zc + (z - zc) * (1.0 + 0.30 * t_up ** 2 * gate)
    # Throat front forward, bell peaking under the chin, plus
    # a tuck so the raised front meets the jaw underside.
    bell = np.exp(-((y - 0.963) / 0.016) ** 2)
    centre = 1.0 - smoothstep(0.012, 0.028, np.abs(x))
    pos[:, 2] += 0.015 * bell * front * centre
    pos[:, 2] += 0.010 * t_up ** 2 * front * gate
    # Smooth the seam band and let real curvature shade.
    w = smoothstep(0.93, 0.96, y) * gate_x
    laplacian(pos, tris, w, iterations=6, lam=0.35)
    blend_geo_normals(pos, nor, tris, w)
    # Grade weights toward Head up the neck (elastic join).
    k = smoothstep(0.94, 0.99, y) * 0.65 * gate
    moved = 0
    for i in np.nonzero(k > 0.01)[0]:
        wd = collections.defaultdict(float)
        for c in range(4):
            if weights[i, c] > 0:
                wd[int(joints[i, c])] += float(weights[i, c]) / 255.0
        wd = {j: v * (1.0 - k[i]) for j, v in wd.items()}
        wd[head_joint] = wd.get(head_joint, 0.0) + k[i]
        top = sorted(wd.items(), key=lambda kv: -kv[1])[:4]
        total = sum(v for _, v in top) or 1.0
        js = [j for j, _ in top] + [0] * (4 - len(top))
        ws = [round(v / total * 255) for _, v in top]
        ws += [0] * (4 - len(ws))
        ws[0] += 255 - sum(ws)
        joints[i] = js
        weights[i] = ws
        moved += 1
    return int((gate > 0.01).sum()), moved


def fix_face(pos, nor, tris):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    w = np.where(y < 0.995, smoothstep(0.995, 0.968, y), 0.0)
    underside = smoothstep(0.035, 0.012, z)
    # Ease the jaw underside down/back toward the throat;
    # the chin front (z > 0.04) is untouched.
    pos[:, 1] -= 0.004 * w * underside
    pos[:, 2] -= 0.002 * w * underside
    pos[:, 0] *= 1.0 - 0.03 * w * smoothstep(0.02, 0.04, np.abs(x))
    laplacian(pos, tris, w * underside, iterations=5, lam=0.35)
    blend_geo_normals(pos, nor, tris, w * underside, k_max=0.55)
    return int((w > 0.01).sum())


def main(path):
    g, b = read_glb(path)
    if g.get('extras', {}).get('neckFaceSmooth'):
        raise SystemExit('already applied')
    joint_names = [g['nodes'][j].get('name')
                   for j in g['skins'][0]['joints']]
    head_joint = joint_names.index('Head')
    replacements = {}

    def rewrite(acc_i, arr):
        replacements[g['accessors'][acc_i]['bufferView']] = \
            arr.tobytes()
        a = g['accessors'][acc_i]
        if 'min' in a:
            a['min'] = arr.min(0).astype(float).tolist()
            a['max'] = arr.max(0).astype(float).tolist()

    # Skin primitive 0: the neck column.
    prim = g['meshes'][4]['primitives'][0]
    at = prim['attributes']
    pos = acc(g, b, at['POSITION']).astype(np.float64)
    nor = acc(g, b, at['NORMAL']).astype(np.float64)
    joints = acc(g, b, at['JOINTS_0']).astype(int)
    weights = acc(g, b, at['WEIGHTS_0']).astype(int)
    tris = acc(g, b, prim['indices']).ravel().astype(int).reshape(-1, 3)
    before_top = float(pos[:, 1].max())
    n_neck, n_w = fix_neck(pos, nor, tris, joints, weights,
                           head_joint)
    print(f'neck verts {n_neck}, reweighted {n_w}, '
          f'top y {before_top:.3f} -> {pos[:, 1].max():.3f}')
    rewrite(at['POSITION'], pos.astype(np.float32))
    rewrite(at['NORMAL'], nor.astype(np.float32))
    rewrite(at['JOINTS_0'], joints.astype(np.uint8))
    rewrite(at['WEIGHTS_0'], weights.astype(np.uint8))

    # Body primitives 0/1: face shell + back of head.
    for pi in (0, 1):
        prim = g['meshes'][0]['primitives'][pi]
        at = prim['attributes']
        pos = acc(g, b, at['POSITION']).astype(np.float64)
        nor = acc(g, b, at['NORMAL']).astype(np.float64)
        tris = acc(g, b, prim['indices']).ravel().astype(int) \
            .reshape(-1, 3)
        n = fix_face(pos, nor, tris)
        print(f'face prim{pi} verts {n}')
        rewrite(at['POSITION'], pos.astype(np.float32))
        rewrite(at['NORMAL'], nor.astype(np.float32))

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
    g.setdefault('extras', {})['neckFaceSmooth'] = True
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    blob = struct.pack('<III', 0x46546C67, 2,
                       12 + 8 + len(js) + 8 + len(out))
    blob += struct.pack('<II', len(js), 0x4E4F534A) + js
    blob += struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(path, 'wb').write(blob)
    print('file bytes', len(blob))


if __name__ == '__main__':
    main(sys.argv[1])
