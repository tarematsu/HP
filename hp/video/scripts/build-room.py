#!/usr/bin/env python3
"""Build public/felis/room.glb from the CC0 Furnished Flat.

Source: 3DAssets.dev "Bedroom and Living Room Furniture"
pack, Furnished Flat scene (CC0 1.0 Universal, no
attribution required):
  https://3dassets.dev/packs/bedroom-and-living-room-furniture
  https://cdn.3dassets.dev/assets/38818/v1/model.glb

The source is KHR_mesh_quantization int16 with 161 node
instances over 148 meshes. The panel renderer is a small
WebGL1 reader, so this bakes every node transform into
world space, welds duplicate vertices, merges by material
(12 draw calls), and re-quantizes positions to uint16
normalized (node scale/translation carries the bounds)
with int8 normalized normals. No textures in the source;
materials are flat colours.

Usage: build-room.py <source.glb> [output.glb]
"""
import json
import struct
import sys
from collections import defaultdict

COMP = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2),
        5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_glb(path):
    data = open(path, 'rb').read()
    assert data[:4] == b'glTF', 'not a glb'
    jlen = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + jlen])
    off = 20 + jlen
    blen = struct.unpack('<I', data[off:off + 4])[0]
    return gltf, data[off + 8:off + 8 + blen]


def accessor(gltf, binbuf, index):
    acc = gltf['accessors'][index]
    bv = gltf['bufferViews'][acc['bufferView']]
    fmt, size = COMP[acc['componentType']]
    n = NCOMP[acc['type']]
    start = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = bv.get('byteStride', size * n)
    out = []
    for i in range(acc['count']):
        vals = struct.unpack_from('<' + fmt * n, binbuf,
                                  start + i * stride)
        if acc.get('normalized'):
            top = {5120: 127, 5121: 255, 5122: 32767,
                   5123: 65535}[acc['componentType']]
            vals = tuple(max(-1.0, v / top) for v in vals)
        out.append(vals if n > 1 else vals[0])
    return out


def mat_mul(a, b):
    return [sum(a[k * 4 + r] * b[c * 4 + k] for k in range(4))
            for c in range(4) for r in range(4)]


def compose(t, q, s):
    x, y, z, w = q
    x2, y2, z2 = x + x, y + y, z + z
    xx, xy, xz = x * x2, x * y2, x * z2
    yy, yz, zz = y * y2, y * z2, z * z2
    wx, wy, wz = w * x2, w * y2, w * z2
    return [(1 - (yy + zz)) * s[0], (xy + wz) * s[0],
            (xz - wy) * s[0], 0,
            (xy - wz) * s[1], (1 - (xx + zz)) * s[1],
            (yz + wx) * s[1], 0,
            (xz + wy) * s[2], (yz - wx) * s[2],
            (1 - (xx + yy)) * s[2], 0,
            t[0], t[1], t[2], 1]


def xform(m, p):
    return tuple(m[c * 4 + r] * p[c] for c in range(3)
                 for r in [0]) if False else (
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14])


def xnorm(m, p):
    v = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
         m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
         m[2] * p[0] + m[6] * p[1] + m[10] * p[2])
    ln = max(1e-9, sum(c * c for c in v) ** 0.5)
    return tuple(c / ln for c in v)


def main():
    src = sys.argv[1]
    dst = sys.argv[2] if len(sys.argv) > 2 else \
        'public/felis/room.glb'
    gltf, binbuf = read_glb(src)
    # material index -> {(pos, norm): vertex index}, tris
    buckets = defaultdict(lambda: ({}, []))
    bounds = {}
    total_tris = 0

    def walk(node_idx, parent):
        nonlocal total_tris
        node = gltf['nodes'][node_idx]
        local = compose(node.get('translation', [0, 0, 0]),
                        node.get('rotation', [0, 0, 0, 1]),
                        node.get('scale', [1, 1, 1]))
        world = mat_mul(parent, local)
        name = node.get('name', '')
        if 'mesh' in node:
            for prim in gltf['meshes'][node['mesh']]['primitives']:
                pos = accessor(gltf, binbuf,
                               prim['attributes']['POSITION'])
                norm = accessor(gltf, binbuf,
                                prim['attributes']['NORMAL'])
                idx = accessor(gltf, binbuf, prim['indices'])
                verts, tris = buckets[prim.get('material', 0)]
                remap = []
                for p, n in zip(pos, norm):
                    wp = xform(world, p)
                    wn = xnorm(world, n)
                    key = (tuple(round(c, 4) for c in wp),
                           tuple(round(c, 3) for c in wn))
                    if key not in verts:
                        verts[key] = len(verts)
                    remap.append(verts[key])
                    for tag in ('double-bed', 'sofa-three-seat',
                                'armchair-lounge', 'flat-floor',
                                'flat-wall'):
                        if tag in name:
                            b = bounds.setdefault(
                                tag, [[1e9] * 3, [-1e9] * 3])
                            for k in range(3):
                                b[0][k] = min(b[0][k], wp[k])
                                b[1][k] = max(b[1][k], wp[k])
                for i in range(0, len(idx), 3):
                    tris.append((remap[idx[i]], remap[idx[i + 1]],
                                 remap[idx[i + 2]]))
                    total_tris += 1
        for child in node.get('children', []):
            walk(child, world)

    ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    for root in gltf['scenes'][gltf.get('scene', 0)]['nodes']:
        walk(root, ident)

    # Global bounds for uint16 position quantization.
    lo = [1e9] * 3
    hi = [-1e9] * 3
    for verts, _ in buckets.values():
        for pos, _n in verts:
            for k in range(3):
                lo[k] = min(lo[k], pos[k])
                hi[k] = max(hi[k], pos[k])
    span = [max(1e-6, hi[k] - lo[k]) for k in range(3)]

    bin_parts = []
    buffer_views = []
    accessors = []
    meshes = []
    nodes = []
    offset = 0

    def add_buffer(data, target):
        nonlocal offset
        pad = (-len(data)) % 4
        data = data + b'\0' * pad
        buffer_views.append({'buffer': 0, 'byteOffset': offset,
                             'byteLength': len(data),
                             'target': target})
        bin_parts.append(data)
        offset += len(data)
        return len(buffer_views) - 1

    materials = []
    for mat in gltf['materials']:
        pbr = mat.get('pbrMetallicRoughness', {})
        materials.append({
            'name': mat.get('name', ''),
            'pbrMetallicRoughness': {
                'baseColorFactor': pbr.get(
                    'baseColorFactor', [1, 1, 1, 1]),
                'roughnessFactor': pbr.get('roughnessFactor', 0.9),
                'metallicFactor': 0,
            },
            'doubleSided': True,
        })

    for mat_idx in sorted(buckets):
        verts, tris = buckets[mat_idx]
        ordered = [None] * len(verts)
        for key, i in verts.items():
            ordered[i] = key
        pos_bytes = bytearray()
        norm_bytes = bytearray()
        for pos, norm in ordered:
            for k in range(3):
                q = round((pos[k] - lo[k]) / span[k] * 65535)
                pos_bytes += struct.pack('<H', max(0, min(65535, q)))
            for k in range(3):
                q = round(max(-1.0, min(1.0, norm[k])) * 127)
                norm_bytes += struct.pack('<b', q)
        idx_bytes = bytearray()
        for tri in tris:
            idx_bytes += struct.pack('<HHH', *tri)
        pos_view = add_buffer(bytes(pos_bytes), 34962)
        norm_view = add_buffer(bytes(norm_bytes), 34962)
        idx_view = add_buffer(bytes(idx_bytes), 34963)
        accessors.append({'bufferView': pos_view,
                          'componentType': 5123, 'count': len(ordered),
                          'type': 'VEC3', 'normalized': True,
                          'min': [0, 0, 0], 'max': [1, 1, 1]})
        accessors.append({'bufferView': norm_view,
                          'componentType': 5120, 'count': len(ordered),
                          'type': 'VEC3', 'normalized': True})
        accessors.append({'bufferView': idx_view,
                          'componentType': 5123, 'count': len(tris) * 3,
                          'type': 'SCALAR'})
        meshes.append({'name': materials[mat_idx]['name'],
                       'primitives': [{
                           'attributes': {
                               'POSITION': len(accessors) - 3,
                               'NORMAL': len(accessors) - 2},
                           'indices': len(accessors) - 1,
                           'material': mat_idx}]})
        nodes.append({'name': materials[mat_idx]['name'],
                      'mesh': len(meshes) - 1,
                      'translation': lo, 'scale': span})

    out = {
        'asset': {'version': '2.0',
                  'generator': 'build-room.py (CC0 Furnished Flat, '
                               '3DAssets.dev)'},
        'scene': 0,
        'scenes': [{'nodes': list(range(len(nodes)))}],
        'nodes': nodes,
        'meshes': meshes,
        'materials': materials,
        'accessors': accessors,
        'bufferViews': buffer_views,
        'buffers': [{'byteLength': offset}],
        'extras': {'license': 'CC0 1.0 Universal',
                   'source': 'https://3dassets.dev/packs/'
                             'bedroom-and-living-room-furniture'},
    }
    json_bytes = json.dumps(out, separators=(',', ':')).encode()
    json_bytes += b' ' * ((-len(json_bytes)) % 4)
    bin_bytes = b''.join(bin_parts)
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(bin_bytes), 0x004E4942))
        f.write(bin_bytes)
    verts_total = sum(len(v) for v, _ in buckets.values())
    print(f'{dst}: {total} bytes, {len(meshes)} materials, '
          f'{verts_total} verts, {total_tris} tris')
    print('bounds lo', [round(c, 3) for c in lo],
          'hi', [round(c, 3) for c in hi])
    for tag, b in sorted(bounds.items()):
        print(tag, 'min', [round(c, 3) for c in b[0]],
              'max', [round(c, 3) for c in b[1]])


if __name__ == '__main__':
    main()
