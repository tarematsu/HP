#!/usr/bin/env python3
"""Fill neck / shoulder holes with elastic subdivided patches.

2026-12-23 feedback: holes around the neck and shoulders;
add vertices, fill smoothly, elasticity matters.

Measured on felis-base.glb (Skin primitive, welded boundary):
  * neck front: a figure-8 pair of diamond holes at the
    throat / upper chest (x~0, y 0.920..0.950, z 0.023..0.053)
    -- the dark diamond visible under the chin.
  * shoulder socket + arm underside: one long boundary loop
    per arm running from the shoulder socket (gap up to
    ~52mm wide at the armpit) along the underside seam to
    x~0.303.  When the arm lowers, the seam opens.
  * torso side seam: one loop around the missing side band
    (neck side -> shoulder -> torso side -> waist tip, both
    sides, joined at the neck front/back centres), gap
    median ~4mm, visible as the black side slit.
  * tiny armpit loops (~2mm) at x=+-0.079, y~0.899.
  * chest centre slit (y 0.852..0.883) filled the same way
    with an inward sag so the cleavage groove stays.

Fix: bridge each boundary loop with a subdivided strip
(3 intermediate vertex rows between the two boundary
chains, paired by a monotonic DP alignment of the original
boundary vertices, so patch edges weld exactly to the
existing mesh).  Intermediate rows interpolate position
(with a shaped bulge / armpit sag), normal, UV, colour and
-- most importantly for elasticity -- the full skin-weight
vector, so Chest/Shoulder/UpperArm (or Neck/Chest/Head)
influence grades across the patch instead of tearing at a
hard seam when the arm or head moves.  Small loops get
concentric rings toward their centroid with the same
attribute interpolation.

The binary chunk is rebuilt compactly (bufferView offsets
remapped, no duplicated attribute data), the bustOriginal
sparse morph count follows the new vertex count, and the
extras flag guards reruns.

Usage: python3 fill-felis-neck-shoulder.py <felis-base.glb>
"""
import collections
import json
import struct
import sys

import numpy as np

DT = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
ROWS = (0.25, 0.5, 0.75)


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


class Patch:
    """Collects new vertices / triangles for the Skin prim."""

    def __init__(self, pos, norm, uv, col, joints, weights):
        self.pos, self.norm, self.uv = pos, norm, uv
        self.col, self.joints, self.weights = col, joints, weights
        self.new_pos, self.new_norm, self.new_uv = [], [], []
        self.new_col, self.new_joints, self.new_weights = [], [], []
        self.tris = []
        self.base = len(pos)

    def weight_dict(self, i):
        return {int(self.joints[i, k]): float(self.weights[i, k])
                for k in range(4) if self.weights[i, k] > 0}

    def add_vertex(self, p, n, u, c, wdict):
        idx = self.base + len(self.new_pos)
        self.new_pos.append(p)
        ln = np.linalg.norm(n)
        self.new_norm.append(n / ln if ln > 1e-9 else
                             np.array([0.0, 0.0, 1.0]))
        self.new_uv.append(u)
        self.new_col.append(np.clip(np.round(c), 0, 255))
        top = sorted(wdict.items(), key=lambda kv: -kv[1])[:4]
        total = sum(v for _, v in top) or 1.0
        js = [k for k, _ in top] + [0] * (4 - len(top))
        ws = [round(v / total * 255) for _, v in top]
        ws += [0] * (4 - len(ws))
        ws[0] += 255 - sum(ws)
        self.new_joints.append(js)
        self.new_weights.append(ws)
        return idx

    def interp_vertex(self, ia, ib, t, offset):
        p = self.pos[ia] * (1 - t) + self.pos[ib] * t + offset
        n = self.norm[ia] * (1 - t) + self.norm[ib] * t
        u = self.uv[ia] * (1 - t) + self.uv[ib] * t
        c = self.col[ia] * (1 - t) + self.col[ib] * t
        wd = collections.defaultdict(float)
        for k, v in self.weight_dict(ia).items():
            wd[k] += v * (1 - t)
        for k, v in self.weight_dict(ib).items():
            wd[k] += v * t
        return self.add_vertex(p, n, u, c, wd)

    def quad_strip(self, levels):
        """levels: list of station lists (edge A, rows..., edge B)."""
        tris = []
        for s in range(len(levels[0]) - 1):
            for lv in range(len(levels) - 1):
                a, b = levels[lv][s], levels[lv][s + 1]
                c, d = levels[lv + 1][s + 1], levels[lv + 1][s]
                if len({a, b, c}) == 3:
                    tris.append((a, b, c))
                if len({a, c, d}) == 3:
                    tris.append((a, c, d))
        # orient against the average boundary normal
        allpos = np.vstack([self.pos] + [np.array(self.new_pos)]
                           ) if self.new_pos else self.pos
        fn = np.zeros(3)
        for a, b, c in tris:
            fn += np.cross(allpos[b] - allpos[a],
                           allpos[c] - allpos[a])
        # drop degenerate tris where the two chains share an
        # anchor vertex (all rows collapse to one point)
        tris = [(a, b, c) for a, b, c in tris
                if np.linalg.norm(np.cross(allpos[b] - allpos[a],
                                           allpos[c] - allpos[a]))
                > 1e-10]
        edge = levels[0] + levels[-1]
        ref = self.norm[[i for i in edge if i < self.base]].mean(0)
        if np.dot(fn, ref) < 0:
            tris = [(a, c, b) for a, b, c in tris]
        self.tris.extend(tris)
        return len(tris)

    def strip(self, chain_a, chain_b, shape):
        """Bridge two boundary chains with ROWS intermediate rows.

        shape(pa, pb, t) -> offset vector for the row vertex.
        Chains are paired by monotonic DP alignment so every
        original boundary vertex is used and edges weld.
        """
        pa = self.pos[chain_a]
        pb = self.pos[chain_b]
        dist = np.linalg.norm(pa[:, None] - pb[None], axis=2)
        na, nb = len(chain_a), len(chain_b)
        inf = 1e18
        cost = np.full((na, nb), inf)
        move = np.zeros((na, nb, 2), dtype=int)
        cost[0, 0] = dist[0, 0]
        for i in range(na):
            for j in range(nb):
                if i == 0 and j == 0:
                    continue
                best, mv = inf, (0, 0)
                for di, dj in ((1, 1), (1, 0), (0, 1)):
                    pi, pj = i - di, j - dj
                    if pi < 0 or pj < 0 or cost[pi, pj] >= inf:
                        continue
                    # penalise many-to-one runs a little so the
                    # pairing stays spread along both chains
                    c = cost[pi, pj] + dist[i, j] * (
                        1.0 if di and dj else 1.6)
                    if c < best:
                        best, mv = c, (di, dj)
                cost[i, j], move[i, j] = best, mv
        pairs = []
        i, j = na - 1, nb - 1
        while True:
            pairs.append((i, j))
            if i == 0 and j == 0:
                break
            di, dj = move[i, j]
            i, j = i - di, j - dj
        pairs.reverse()
        widths = [float(dist[i, j]) for i, j in pairs]
        levels = [[chain_a[i] for i, _ in pairs]]
        for t in ROWS:
            row = []
            for i, j in pairs:
                ia, ib = chain_a[i], chain_b[j]
                row.append(self.interp_vertex(
                    ia, ib, t, shape(self.pos[ia], self.pos[ib], t)))
            levels.append(row)
        levels.append([chain_b[j] for _, j in pairs])
        # smooth intermediate rows along the strip (elastic,
        # no zigzag from the DP pairing)
        for lv in range(1, len(levels) - 1):
            idxs = [v - self.base for v in levels[lv]]
            pts = np.array([self.new_pos[k] for k in idxs])
            sm = pts.copy()
            sm[1:-1] = (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4
            for k, p in zip(idxs, sm):
                self.new_pos[k] = p
        n = self.quad_strip(levels)
        return n, widths

    def ring_fill(self, loop, bulge):
        """Fill a small loop with concentric rings + centre."""
        pts = self.pos[loop]
        centre = pts.mean(0)
        levels = [list(loop)]
        for scale in (0.62, 0.30):
            row = []
            for i in loop:
                # interpolate attributes toward the loop average
                # by reusing interp against the opposite vertex
                opp = loop[(loop.index(i) + len(loop) // 2)
                           % len(loop)]
                v = self.interp_vertex(i, opp, (1 - scale) / 2,
                                       bulge * (1 - scale))
                # pull the position to the exact ring scale
                self.new_pos[v - self.base] = (
                    centre + (self.pos[i] - centre) * scale
                    + bulge * (1 - scale))
                row.append(v)
            levels.append(row)
        # centre vertex from the average of two opposite verts
        c = self.interp_vertex(loop[0],
                               loop[len(loop) // 2], 0.5, bulge)
        self.new_pos[c - self.base] = centre + bulge
        tris = []
        for lv in range(len(levels) - 1):
            ring_a, ring_b = levels[lv], levels[lv + 1]
            for s in range(len(loop)):
                a, b = ring_a[s], ring_a[(s + 1) % len(loop)]
                cc, d = ring_b[(s + 1) % len(loop)], ring_b[s]
                tris.append((a, b, cc))
                tris.append((a, cc, d))
        inner = levels[-1]
        for s in range(len(loop)):
            tris.append((inner[s], inner[(s + 1) % len(loop)], c))
        allpos = np.vstack([self.pos, np.array(self.new_pos)])
        tris = [(a, b, cc) for a, b, cc in tris
                if np.linalg.norm(np.cross(allpos[b] - allpos[a],
                                           allpos[cc] - allpos[a]))
                > 1e-10]
        fn = np.zeros(3)
        for a, b, cc in tris:
            fn += np.cross(allpos[b] - allpos[a],
                           allpos[cc] - allpos[a])
        if np.dot(fn, self.norm[loop].mean(0)) < 0:
            tris = [(a, cc, b) for a, b, cc in tris]
        self.tris.extend(tris)
        return len(tris)


def boundary_components(pos, idx):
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
        for a, b in ((w[0], w[1]), (w[1], w[2]), (w[2], w[0])):
            if a != b:
                ec[tuple(sorted((a, b)))] += 1
    adj = collections.defaultdict(set)
    for (a, b), c in ec.items():
        if c == 1:
            adj[a].add(b)
            adj[b].add(a)
    seen, comps = set(), []
    for s in adj:
        if s in seen:
            continue
        stack, comp = [s], []
        seen.add(s)
        while stack:
            x = stack.pop()
            comp.append(x)
            for y in adj[x]:
                if y not in seen:
                    seen.add(y)
                    stack.append(y)
        comps.append(comp)
    return comps, adj, reps


def order_loop(comp, adj, reps):
    start = comp[0]
    loop, prev, cur = [start], None, start
    for _ in range(len(comp)):
        nxt = [x for x in adj[cur] if x != prev]
        if not nxt:
            break
        prev, cur = cur, nxt[0]
        if cur == start:
            break
        loop.append(cur)
    return [reps[x] for x in loop]


def main(path):
    g, b = read_glb(path)
    if g.get('extras', {}).get('neckShoulderFilled'):
        raise SystemExit('already applied')
    prim = g['meshes'][4]['primitives'][0]  # Skin
    at = prim['attributes']
    pos = acc(g, b, at['POSITION']).astype(np.float64)
    norm = acc(g, b, at['NORMAL']).astype(np.float64)
    uv = acc(g, b, at['TEXCOORD_0']).astype(np.float64)
    col = acc(g, b, at['COLOR_0']).astype(np.float64)
    joints = acc(g, b, at['JOINTS_0']).astype(int)
    weights = acc(g, b, at['WEIGHTS_0']).astype(np.float64)
    idx = acc(g, b, prim['indices']).ravel().astype(int).reshape(-1, 3)

    comps, adj, reps = boundary_components(pos, idx)
    patch = Patch(pos, norm, uv, col, joints, weights)
    report = []

    def comp_mean(comp):
        return pos[[reps[x] for x in comp]].mean(0)

    for comp in comps:
        pts = pos[[reps[x] for x in comp]]
        mean = comp_mean(comp)
        n = len(comp)
        if n > 100:
            # torso side seam: split at neck front/back centres
            # and waist tips, pair front/back edges per side
            loop = order_loop(comp, adj, reps)
            lp = pos[loop]

            def anchor(mask, key):
                cand = [i for i in range(len(loop)) if mask(lp[i])]
                return (max if key == 'max' else min)(
                    cand, key=lambda i: lp[i][2] if abs(lp[i][0]) < 0.01
                    else lp[i][1])

            nf = anchor(lambda p: abs(p[0]) < 0.01 and p[1] > 0.96,
                        'max')
            nb = anchor(lambda p: abs(p[0]) < 0.01 and p[1] > 0.98,
                        'min')
            wr = min((i for i in range(len(loop)) if lp[i][0] > 0.03),
                     key=lambda i: lp[i][1])
            wl = min((i for i in range(len(loop)) if lp[i][0] < -0.03),
                     key=lambda i: lp[i][1])
            anchors = sorted({nf, nb, wr, wl})
            segs = []
            for s in range(len(anchors)):
                a, bb = anchors[s], anchors[(s + 1) % len(anchors)]
                seg = []
                i = a
                while True:
                    seg.append(loop[i])
                    if i == bb:
                        break
                    i = (i + 1) % len(loop)
                segs.append(seg)
            # classify: right/left x front/back by mean x and z
            def seg_key(seg):
                m = pos[seg].mean(0)
                return (m[0] > 0, m[2] > -0.005)
            by_key = {seg_key(s): s for s in segs}
            for side in (True, False):
                front = by_key[(side, True)]
                back = by_key[(side, False)]
                # both chains waist -> neck
                if pos[front[0]][1] > pos[front[-1]][1]:
                    front = front[::-1]
                if pos[back[0]][1] > pos[back[-1]][1]:
                    back = back[::-1]
                sign = 1.0 if side else -1.0

                def shape(pa, pb, t, sign=sign):
                    w = np.linalg.norm(pb - pa)
                    return np.array([sign * np.sin(np.pi * t)
                                     * min(w * 0.22, 0.006), 0, 0])
                tris, widths = patch.strip(front, back, shape)
                report.append(('torso-side-' +
                               ('R' if side else 'L'), tris,
                               round(float(np.median(widths)) * 1000, 1),
                               round(float(np.max(widths)) * 1000, 1)))
        elif n > 50 and np.abs(pts[:, 0]).max() > 0.25:
            # shoulder socket + arm underside seam
            loop = order_loop(comp, adj, reps)
            lp = pos[loop]
            d = np.linalg.norm(lp[:, None] - lp[None], axis=2)
            a, bb = np.unravel_index(np.argmax(d), d.shape)
            if a > bb:
                a, bb = bb, a
            chain_a = loop[a:bb + 1]
            chain_b = (loop[bb:] + loop[:a + 1])[::-1]
            sign = 1.0 if mean[0] > 0 else -1.0

            def shape(pa, pb, t, sign=sign):
                w = np.linalg.norm(pb - pa)
                mid = (pa + pb) / 2
                s = np.sin(np.pi * t)
                if abs(mid[0]) < 0.115:
                    # armpit gusset: sag inward/down like a fold,
                    # never a flat drum across the socket
                    return np.array([-sign * s * min(w * 0.16, 0.007),
                                     -s * min(w * 0.10, 0.004), 0])
                # arm underside seam: slight convex closure
                return np.array([0, -s * min(w * 0.12, 0.002), 0])
            tris, widths = patch.strip(chain_a, chain_b, shape)
            report.append(('shoulder-' + ('L' if sign > 0 else 'R'),
                           tris,
                           round(float(np.median(widths)) * 1000, 1),
                           round(float(np.max(widths)) * 1000, 1)))
        elif abs(mean[0]) < 0.01 and 0.92 < mean[1] < 0.95 \
                and mean[2] > 0.03:
            # neck front figure-8: two loops sharing one vertex
            shared = [x for x in comp if len(adj[x]) > 2]
            if shared:
                s = shared[0]
                rest = [x for x in comp if x != s]
                seen, chains = set(), []
                for x in rest:
                    if x in seen:
                        continue
                    stack, chain = [x], []
                    seen.add(x)
                    while stack:
                        y = stack.pop()
                        chain.append(y)
                        for z in adj[y]:
                            if z != s and z not in seen:
                                seen.add(z)
                                stack.append(z)
                    chains.append(chain)
                for chain in chains:
                    # order chain by walking from a neighbour of s
                    ends = [x for x in chain if s in adj[x]]
                    order, prev, cur = [], s, ends[0]
                    while True:
                        order.append(cur)
                        nxt = [y for y in adj[cur]
                               if y != prev and y != s]
                        if not nxt:
                            break
                        prev, cur = cur, nxt[0]
                    loop = [reps[s]] + [reps[x] for x in order]
                    tris = patch.ring_fill(
                        loop, np.array([0, 0, 0.0015]))
                    report.append(('neck-front', tris, None, None))
            else:
                loop = order_loop(comp, adj, reps)
                tris = patch.ring_fill(loop, np.array([0, 0, 0.0015]))
                report.append(('neck-front', tris, None, None))
        elif abs(mean[0]) < 0.01 and 0.84 < mean[1] < 0.90 \
                and mean[2] > 0.06:
            loop = order_loop(comp, adj, reps)
            tris = patch.ring_fill(loop, np.array([0, 0, -0.002]))
            report.append(('chest-slit', tris, None, None))
        elif n <= 12 and abs(mean[0]) < 0.01 and mean[1] > 0.97:
            # neck top ring left between the two side strips,
            # under the jaw; cap it so head tilts show no hole
            loop = order_loop(comp, adj, reps)
            tris = patch.ring_fill(loop, np.array([0, 0.002, 0]))
            report.append(('neck-top', tris, None, None))
        elif n <= 12 and abs(abs(mean[0]) - 0.079) < 0.01 \
                and 0.89 < mean[1] < 0.91:
            loop = order_loop(comp, adj, reps)
            tris = patch.ring_fill(loop, np.array([0, -0.0005, 0]))
            report.append(('armpit-tiny', tris, None, None))
        else:
            report.append(('skipped', n,
                           np.round(mean, 3).tolist(), None))

    # second pass: the two torso side strips leave a small
    # neck-top ring between them (under the jaw).  Recompute
    # the boundary on the augmented mesh and cap anything
    # left above the chest except the navel depression.
    aug_pos = np.vstack([pos, np.array(patch.new_pos)])
    aug_idx = np.vstack([idx, np.array(patch.tris)])
    comps2, adj2, reps2 = boundary_components(aug_pos, aug_idx)
    patch2 = Patch(
        aug_pos,
        np.vstack([norm, np.array(patch.new_norm)]),
        np.vstack([uv, np.array(patch.new_uv)]),
        np.vstack([col, np.array(patch.new_col)]),
        np.vstack([joints, np.array(patch.new_joints)]),
        np.vstack([weights, np.array(patch.new_weights)]))
    for comp in comps2:
        mean = aug_pos[[reps2[x] for x in comp]].mean(0)
        if mean[1] < 0.90 or len(comp) > 16:
            continue
        loop = order_loop(comp, adj2, reps2)
        tris = patch2.ring_fill(loop, np.array([0, 0.002, 0]))
        report.append(('neck-top', tris, None, None))
    patch.new_pos += patch2.new_pos
    patch.new_norm += patch2.new_norm
    patch.new_uv += patch2.new_uv
    patch.new_col += patch2.new_col
    patch.new_joints += patch2.new_joints
    patch.new_weights += patch2.new_weights
    patch.tris += patch2.tris

    for r in report:
        print(r)
    print('new verts', len(patch.new_pos), 'new tris', len(patch.tris))

    # ---- append geometry, rebuild binary compactly ----
    new_pos = np.vstack([pos, np.array(patch.new_pos)])
    arrays = {
        at['POSITION']: new_pos.astype(np.float32),
        at['NORMAL']: np.vstack(
            [norm, np.array(patch.new_norm)]).astype(np.float32),
        at['TEXCOORD_0']: np.vstack(
            [uv, np.array(patch.new_uv)]).astype(np.float32),
        at['COLOR_0']: np.vstack(
            [col, np.array(patch.new_col)]).astype(np.uint8),
        at['JOINTS_0']: np.vstack(
            [joints, np.array(patch.new_joints)]).astype(np.uint8),
        at['WEIGHTS_0']: np.vstack(
            [weights, np.array(patch.new_weights)]).astype(np.uint8),
        prim['indices']: np.vstack(
            [idx, np.array(patch.tris)]).astype(np.uint16).ravel(),
    }
    view_data = {}
    for acc_i, arr in arrays.items():
        view_data[g['accessors'][acc_i]['bufferView']] = \
            arr.tobytes()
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
    total = len(new_pos)
    for acc_i in (at['POSITION'], at['NORMAL'], at['TEXCOORD_0'],
                  at['COLOR_0'], at['JOINTS_0'], at['WEIGHTS_0']):
        g['accessors'][acc_i]['count'] = total
    pa = g['accessors'][at['POSITION']]
    pa['min'] = new_pos.min(0).tolist()
    pa['max'] = new_pos.max(0).tolist()
    g['accessors'][prim['indices']]['count'] = \
        (len(idx) + len(patch.tris)) * 3
    for target in prim.get('targets', []):
        for acc_i in target.values():
            g['accessors'][acc_i]['count'] = total
    g.setdefault('extras', {})['neckShoulderFilled'] = {
        'newVerts': len(patch.new_pos), 'newTris': len(patch.tris),
        'rows': list(ROWS)}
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
