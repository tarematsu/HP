#!/usr/bin/env python3
"""Compress hair/ears vertically, ears forward, fill bust gap.

2026-12-23 user feedback: compress the hair and the cat
ears a little vertically, move the cat ears a little
forward, and fix the gap under the bust (adding vertices
is fine).

Measured on felis-base.glb: the Skin primitive has
exactly one welded boundary loop left -- a 4-vertex slit
under the bust centre (x -0.012..0.009, y 0.802..0.809,
z ~0.084), visible from the front as a dark horizontal
slit below the breasts.  It is filled with a bilinear
patch (3x3 new interior vertices, 20 triangles) whose
position / normal / UV / colour / skin weights and
bustOriginal morph delta are bilinearly interpolated
from the loop corners, with a slight forward bulge so
the patch follows the surrounding curvature instead of
sagging as a flat membrane.  Patch edges weld exactly
to the existing loop vertices.

Hair (both primitives, white strands included) and the
hairpin are compressed y x0.96 about the head centre.
Cat ears are compressed y x0.96 about their base and
moved 6mm forward.  Normals are rescaled accordingly.

The binary chunk is rebuilt compactly (bufferView offsets
remapped, no duplicated attribute data), the
bustOriginal sparse morph gains the interpolated deltas
for the new vertices, and the extras flag guards reruns.

Usage: python3 compress-hair-ears-fill-bust-gap.py <felis-base.glb>
"""
import collections
import json
import math
import struct
import sys

import numpy as np

DT = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
HAIR_Y_CENTRE = 1.045
HAIR_Y_SCALE = 0.96
EAR_Y_BASE = 1.065
EAR_Y_SCALE = 0.96
EAR_DZ = 0.006
PATCH_BULGE_Z = 0.0015
GRID = (0.25, 0.5, 0.75)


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
    if 'bufferView' not in a:
        out = np.zeros((a['count'], n))
        sp = a['sparse']
        iv = g['bufferViews'][sp['indices']['bufferView']]
        idx = np.frombuffer(
            b, dtype=DT[sp['indices']['componentType']],
            count=sp['count'], offset=iv.get('byteOffset', 0))
        vv = g['bufferViews'][sp['values']['bufferView']]
        vals = np.frombuffer(
            b, dtype=DT[a['componentType']],
            count=sp['count'] * n,
            offset=vv.get('byteOffset', 0)).reshape(-1, n)
        out[idx] = vals
        return out
    v = g['bufferViews'][a['bufferView']]
    s = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(b, dtype=DT[a['componentType']],
                         count=a['count'] * n,
                         offset=s).reshape(a['count'], n).copy()


def mesh(g, name):
    return next(m for m in g['meshes'] if m.get('name') == name)


def boundary_loop(pos, idx):
    """The single welded boundary loop, as original indices."""
    keys, wid, reps = {}, np.empty(len(pos), int), []
    for i, x in enumerate(pos):
        k = tuple(np.round(x * 1e6).astype(np.int64))
        if k not in keys:
            keys[k] = len(reps)
            reps.append(i)
        wid[i] = keys[k]
    ec = collections.Counter()
    for t in idx:
        w = [wid[x] for x in t]
        for a, bb in ((w[0], w[1]), (w[1], w[2]), (w[2], w[0])):
            if a != bb:
                ec[tuple(sorted((a, bb)))] += 1
    adj = collections.defaultdict(set)
    for (a, bb), c in ec.items():
        if c == 1:
            adj[a].add(bb)
            adj[bb].add(a)
    if len(adj) != 4:
        raise SystemExit(f'expected 4 boundary verts, got {len(adj)}')
    start = next(iter(adj))
    loop, prev, cur = [start], None, start
    for _ in range(3):
        nxt = [x for x in adj[cur] if x != prev][0]
        prev, cur = cur, nxt
        loop.append(cur)
    return [reps[x] for x in loop]


def weight_dict(joints, weights, i):
    return {int(joints[i, k]): float(weights[i, k])
            for k in range(4) if weights[i, k] > 0}


def main(path):
    g, b = read_glb(path)
    if g.get('extras', {}).get('hairEarsCompressedBustGapFilled'):
        raise SystemExit('already applied')

    # ---- hair / ears: in-place geometry edits, collected as
    # replacement arrays keyed by accessor index ----
    arrays = {}

    def compress(name, centre, scale, dz):
        for prim in mesh(g, name)['primitives']:
            at = prim['attributes']
            pos = acc(g, b, at['POSITION']).astype(np.float64)
            pos[:, 1] = centre + (pos[:, 1] - centre) * scale
            pos[:, 2] += dz
            arrays[at['POSITION']] = pos.astype(np.float32)
            nor = acc(g, b, at['NORMAL']).astype(np.float64)
            nor[:, 1] /= scale
            nor /= np.linalg.norm(nor, axis=1, keepdims=True)
            arrays[at['NORMAL']] = nor.astype(np.float32)
            pa = g['accessors'][at['POSITION']]
            pa['min'] = pos.min(0).tolist()
            pa['max'] = pos.max(0).tolist()

    compress('Hair.001', HAIR_Y_CENTRE, HAIR_Y_SCALE, 0.0)
    compress('Hairpin', HAIR_Y_CENTRE, HAIR_Y_SCALE, 0.0)
    compress('Ear.001', EAR_Y_BASE, EAR_Y_SCALE, EAR_DZ)

    # ---- bust gap patch on the Skin primitive ----
    prim = mesh(g, 'Skin')['primitives'][0]
    at = prim['attributes']
    pos = acc(g, b, at['POSITION']).astype(np.float64)
    norm = acc(g, b, at['NORMAL']).astype(np.float64)
    uv = acc(g, b, at['TEXCOORD_0']).astype(np.float64)
    col = acc(g, b, at['COLOR_0']).astype(np.float64)
    joints = acc(g, b, at['JOINTS_0']).astype(int)
    weights = acc(g, b, at['WEIGHTS_0']).astype(np.float64)
    idx = acc(g, b, prim['indices']).ravel().astype(int).reshape(-1, 3)
    morph_i = prim['targets'][0]['POSITION']
    delta = acc(g, b, morph_i).astype(np.float64)

    loop = boundary_loop(pos, idx)
    mean = pos[loop].mean(0)
    if not (abs(mean[0]) < 0.02 and 0.78 < mean[1] < 0.83
            and mean[2] > 0.06):
        raise SystemExit(f'boundary loop not under bust: {mean}')
    # corners in loop order: c00, c10, c11, c01 (bilinear)
    corners = loop

    def bilinear(values, u, v):
        c00, c10, c11, c01 = (values[c] for c in corners)
        return ((c00 * (1 - u) + c10 * u) * (1 - v)
                + (c01 * (1 - u) + c11 * u) * v)

    base = len(pos)
    new_pos, new_norm, new_uv, new_col = [], [], [], []
    new_joints, new_weights, new_delta = [], [], []
    grid = {}
    for v in GRID:
        for u in GRID:
            p = bilinear(pos, u, v)
            p = p + np.array([0, 0, PATCH_BULGE_Z
                              * math.sin(math.pi * u)
                              * math.sin(math.pi * v)])
            n = bilinear(norm, u, v)
            n = n / np.linalg.norm(n)
            wd = collections.defaultdict(float)
            for c, w in zip(corners, ((1 - u) * (1 - v), u * (1 - v),
                                      u * v, (1 - u) * v)):
                for j, wj in weight_dict(joints, weights, c).items():
                    wd[j] += wj * w
            top = sorted(wd.items(), key=lambda kv: -kv[1])[:4]
            total_w = sum(w for _, w in top) or 1.0
            js = [k for k, _ in top] + [0] * (4 - len(top))
            ws = [round(w / total_w * 255) for _, w in top]
            ws += [0] * (4 - len(ws))
            ws[0] += 255 - sum(ws)
            grid[(u, v)] = base + len(new_pos)
            new_pos.append(p)
            new_norm.append(n)
            new_uv.append(bilinear(uv, u, v))
            new_col.append(np.clip(np.round(bilinear(col, u, v)), 0, 255))
            new_joints.append(js)
            new_weights.append(ws)
            new_delta.append(bilinear(delta, u, v))

    # Triangulate: interior 3x3 grid quads plus a fan from
    # each loop corner across its side, so every original
    # boundary edge is used exactly once by the patch and
    # the welded boundary closes completely.
    tris = []
    for vi in range(len(GRID) - 1):
        for ui in range(len(GRID) - 1):
            a = grid[(GRID[ui], GRID[vi])]
            bb = grid[(GRID[ui + 1], GRID[vi])]
            c = grid[(GRID[ui + 1], GRID[vi + 1])]
            d = grid[(GRID[ui], GRID[vi + 1])]
            tris.append((a, bb, c))
            tris.append((a, c, d))
    # interior perimeter in loop order (u along bottom edge,
    # then right, top reversed, left reversed)
    perim = ([grid[(u, GRID[0])] for u in GRID]
             + [grid[(GRID[-1], v)] for v in GRID[1:]]
             + [grid[(u, GRID[-1])] for u in reversed(GRID[:-1])]
             + [grid[(GRID[0], v)] for v in reversed(GRID[1:-1])])
    # sides: (corner_a, corner_b, inner edge a->b)
    sides = [
        (corners[0], corners[1], [grid[(u, GRID[0])] for u in GRID]),
        (corners[1], corners[2], [grid[(GRID[-1], v)] for v in GRID]),
        (corners[2], corners[3],
         [grid[(u, GRID[-1])] for u in reversed(GRID)]),
        (corners[3], corners[0],
         [grid[(GRID[0], v)] for v in reversed(GRID)]),
    ]
    for ca, cb, inner in sides:
        # polygon ca -> cb -> inner[-1] -> ... -> inner[0]
        poly = [ca, cb] + inner[::-1]
        for i in range(1, len(poly) - 1):
            tris.append((poly[0], poly[i], poly[i + 1]))
    all_pos = np.vstack([pos, np.array(new_pos)])
    fn = np.zeros(3)
    for a, bb, c in tris:
        fn += np.cross(all_pos[bb] - all_pos[a], all_pos[c] - all_pos[a])
    if np.dot(fn, norm[loop].mean(0)) < 0:
        tris = [(a, c, bb) for a, bb, c in tris]
    print('loop', loop, 'mean', np.round(mean, 4).tolist())
    print('new verts', len(new_pos), 'new tris', len(tris))

    arrays[at['POSITION']] = all_pos.astype(np.float32)
    arrays[at['NORMAL']] = np.vstack(
        [norm, np.array(new_norm)]).astype(np.float32)
    arrays[at['TEXCOORD_0']] = np.vstack(
        [uv, np.array(new_uv)]).astype(np.float32)
    arrays[at['COLOR_0']] = np.vstack(
        [col, np.array(new_col)]).astype(np.uint8)
    arrays[at['JOINTS_0']] = np.vstack(
        [joints, np.array(new_joints)]).astype(np.uint8)
    arrays[at['WEIGHTS_0']] = np.vstack(
        [weights, np.array(new_weights)]).astype(np.uint8)
    arrays[prim['indices']] = np.vstack(
        [idx, np.array(tris)]).astype(np.uint16).ravel()

    total = len(all_pos)
    for acc_i in at.values():
        g['accessors'][acc_i]['count'] = total
    pa = g['accessors'][at['POSITION']]
    pa['min'] = all_pos.min(0).tolist()
    pa['max'] = all_pos.max(0).tolist()
    g['accessors'][prim['indices']]['count'] = (len(idx) + len(tris)) * 3

    # bustOriginal sparse morph: append interpolated deltas
    # for the new vertices (non-zero ones only).
    ma = g['accessors'][morph_i]
    ma['count'] = total
    sp = ma['sparse']
    old_idx = acc(g, b, morph_i)  # dense, for min/max only
    iv = g['bufferViews'][sp['indices']['bufferView']]
    sparse_idx = np.frombuffer(
        b, dtype=DT[sp['indices']['componentType']],
        count=sp['count'], offset=iv.get('byteOffset', 0)).astype(np.uint32)
    vv = g['bufferViews'][sp['values']['bufferView']]
    sparse_val = np.frombuffer(
        b, dtype='<f4', count=sp['count'] * 3,
        offset=vv.get('byteOffset', 0)).reshape(-1, 3).copy()
    add = [(base + i, d) for i, d in enumerate(new_delta)
           if np.abs(d).max() > 1e-6]
    if add:
        sparse_idx = np.concatenate(
            [sparse_idx, np.array([i for i, _ in add], np.uint32)])
        sparse_val = np.vstack(
            [sparse_val, np.array([d for _, d in add], np.float32)])
        order = np.argsort(sparse_idx)
        sparse_idx, sparse_val = sparse_idx[order], sparse_val[order]
        sp['count'] = int(len(sparse_idx))
        sp['indices']['componentType'] = 5125
    # replacement data keyed by bufferView index
    view_data = {sp['indices']['bufferView']: sparse_idx.astype('<u4').tobytes(),
                 sp['values']['bufferView']: sparse_val.astype('<f4').tobytes()}
    dense = np.vstack([old_idx, np.array(new_delta)])
    ma['min'] = dense.min(0).tolist()
    ma['max'] = dense.max(0).tolist()
    for target in prim.get('targets', []):
        for acc_i in target.values():
            g['accessors'][acc_i]['count'] = total

    for acc_i, arr in arrays.items():
        view_data[g['accessors'][acc_i]['bufferView']] = arr.tobytes()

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
    g.setdefault('extras', {})['hairEarsCompressedBustGapFilled'] = {
        'hairYScale': HAIR_Y_SCALE, 'earYScale': EAR_Y_SCALE,
        'earDz': EAR_DZ, 'bustGapNewVerts': len(new_pos),
        'bustGapNewTris': len(tris)}
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    blob = struct.pack('<III', 0x46546C67, 2,
                       12 + 8 + len(js) + 8 + len(out))
    blob += struct.pack('<II', len(js), 0x4E4F534A) + js
    blob += struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(path, 'wb').write(blob)
    print('verts', len(pos), '->', total, 'file bytes', len(blob))


if __name__ == '__main__':
    main(sys.argv[1])
