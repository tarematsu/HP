#!/usr/bin/env python3
"""Natural shoulder (2026-12-23, Vita reference): shrink deltoid ball toward Vita profile.

Measured (model units, Felis height ~1.11):
  Felis deltoid ball |x| 0.07..0.13, radius ~0.035 vs arm tube
  radius 0.023 (ratio 1.52), top flat at y=0.946 then abrupt
  step down at shell edge x~0.13 -> reads as a puff sleeve.
  Vita (CC0 beta sample, sleeveless): shoulder radius / arm
  radius ~1.2, top line slopes from neck to arm top.
Fix: radial scale about the arm axis (y=0.9125, z=-0.0075)
with a smooth profile peaking at 0.80 near |x|=0.09 and
returning to 1.0 by |x|=0.17, gated by UpperArm skin weight
so chest/bust verts are untouched. Then Taubin smoothing of
the region and area-weighted normals.
"""
import json, struct, sys
import numpy as np

DT = {5126:'f4',5123:'u2',5125:'u4',5121:'u1'}
NC = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
AXIS_Y, AXIS_Z = 0.9125, -0.0075
# (|x|, radial scale) profile
PROFILE = [(0.045,1.0),(0.065,0.86),(0.085,0.80),(0.105,0.82),
           (0.125,0.88),(0.145,0.95),(0.17,1.0)]

def read_glb(path):
    d = open(path,'rb').read(); ln = struct.unpack('<I',d[12:16])[0]
    g = json.loads(d[20:20+ln]); off = 20+ln
    bl = struct.unpack('<I',d[off:off+4])[0]
    return g, bytearray(d[off+8:off+8+bl])

def write_glb(path, g, binary):
    js = json.dumps(g, separators=(',',':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    binary = bytes(binary)
    binary += b'\x00' * ((4 - len(binary) % 4) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12+8+len(js)+8+len(binary))
    out += struct.pack('<II', len(js), 0x4E4F534A) + js
    out += struct.pack('<II', len(binary), 0x004E4942) + binary
    open(path,'wb').write(out)

def acc_view(g, b, i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]
    n = NC[a['type']]
    start = v.get('byteOffset',0) + a.get('byteOffset',0)
    return np.frombuffer(b, dtype=DT[a['componentType']],
                         count=a['count']*n, offset=start).reshape(a['count'],n)

def smoothstep(x, a, b):
    t = np.clip((x-a)/(b-a), 0, 1)
    return t*t*(3-2*t)

def main(src, dst):
    g, b = read_glb(src)
    if g.get('extras',{}).get('naturalShoulderVita'):
        raise SystemExit('already applied')
    prim = g['meshes'][4]['primitives'][0]  # Skin
    pos = acc_view(g, b, prim['attributes']['POSITION']).astype(np.float64)
    J = acc_view(g, b, prim['attributes']['JOINTS_0']).astype(int)
    W = acc_view(g, b, prim['attributes']['WEIGHTS_0']).astype(np.float64)
    joints = g['skins'][0]['joints']
    names = [g['nodes'][j].get('name') for j in joints]
    arm_idx = [i for i,n in enumerate(names) if n in ('UpperArm.L','UpperArm.R','Shoulder.L','Shoulder.R')]
    arm_w = np.zeros(len(pos))
    for k in range(4):
        arm_w += np.where(np.isin(J[:,k], arm_idx), W[:,k], 0)
    ax = np.abs(pos[:,0])
    prof_x = np.array([p[0] for p in PROFILE]); prof_s = np.array([p[1] for p in PROFILE])
    scale = np.interp(ax, prof_x, prof_s)
    gate = smoothstep(arm_w, 0.15, 0.65)
    # only shoulder height band
    gate *= smoothstep(pos[:,1], 0.82, 0.86) * (1 - smoothstep(pos[:,1], 0.96, 0.99))
    eff = 1 - gate * (1 - scale)
    new = pos.copy()
    dy = pos[:,1]-AXIS_Y
    # asymmetric: flatten the top dome into a slope and lift
    # the underside into an armpit (a symmetric ball reads as
    # a puff sleeve; Vita's shoulder is slope + concave pit)
    eff_y = np.where(dy > 0, 1 - gate*(1-scale*0.90), 1 - gate*(1-scale*0.80))
    new[:,1] = AXIS_Y + dy * eff_y
    new[:,2] = AXIS_Z + (pos[:,2]-AXIS_Z) * eff
    # slight inward pull of the ball so the shoulder point
    # sits closer to the torso (Vita shoulder point is tight)
    pull = gate * 0.004 * np.exp(-((ax-0.10)/0.035)**2)
    new[:,0] = pos[:,0] - np.sign(pos[:,0]) * pull
    moved = np.linalg.norm(new-pos, axis=1)
    print('moved verts', int((moved>0.0005).sum()), 'max mm', round(float(moved.max())*1000,1))

    # Taubin smoothing over region (gate>0.05 plus neighbours)
    idx = acc_view(g, b, prim['indices']).ravel().astype(int).reshape(-1,3)
    region = gate > 0.03
    # adjacency
    import collections
    adj = collections.defaultdict(set)
    for t in idx:
        if region[t].any():
            for a in t:
                for c in t:
                    if a != c: adj[int(a)].add(int(c))
    region_idx = np.array(sorted(adj.keys()))
    fixed = ~region
    for it in range(30):
        for lam in (0.5, -0.53):
            delta = np.zeros_like(new)
            for v in region_idx:
                if fixed[v]: continue
                nb = list(adj[int(v)])
                delta[v] = new[nb].mean(0) - new[v]
            new += lam * delta * (gate[:,None] * 0.7 + 0.0)
    # write positions back (float32, same accessor)
    pv = acc_view(g, b, prim['attributes']['POSITION'])
    pv[:] = new.astype(np.float32)
    a = g['accessors'][prim['attributes']['POSITION']]
    a['min'] = new.min(0).tolist(); a['max'] = new.max(0).tolist()

    # recompute normals for region verts (area weighted)
    norm = acc_view(g, b, prim['attributes']['NORMAL']).astype(np.float64)
    acc_n = np.zeros_like(new)
    tri = new[idx]
    fn = np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0])
    for k in range(3):
        np.add.at(acc_n, idx[:,k], fn)
    ln_ = np.linalg.norm(acc_n, axis=1, keepdims=True)
    ok = (ln_[:,0] > 1e-12) & region
    # blend to avoid seams at region border
    blend = np.clip(gate*1.5, 0, 1)
    target = acc_n / np.maximum(ln_, 1e-12)
    mixed = norm*(1-blend[:,None]) + target*blend[:,None]
    mixed /= np.maximum(np.linalg.norm(mixed,axis=1,keepdims=True),1e-12)
    nv = acc_view(g, b, prim['attributes']['NORMAL'])
    nv[ok] = mixed[ok].astype(np.float32)

    g.setdefault('extras',{})['naturalShoulderVita'] = True
    write_glb(dst, g, b)
    # profile report
    for lo,hi in [(0.07,0.09),(0.09,0.11),(0.11,0.13),(0.13,0.16)]:
        m = (ax>=lo)&(ax<hi)&(pos[:,1]>0.83)&(pos[:,1]<0.98)
        print(lo,hi,'y',round(float(new[m,1].min()),3),round(float(new[m,1].max()),3),
              'z',round(float(new[m,2].min()),3),round(float(new[m,2].max()),3))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
