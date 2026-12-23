"""Build Felis 3D model (GLB) v4 from the 46-direction reference views.

v4 hair (2026-12-24, local LLM Qwen3-8B CPU consulted): ponytail and
front locks rebuilt as many thin tapered strands (radius ~15mm /
~12mm, pointed curled tips, gaps between strands) instead of a few
thick slabs, colour unified to the head's pale peach blonde with
shadow/light strand materials, layered back locks added. Strand
count up, tube segments down, so vertex count stays tablet-sized.

Base: existing skinned/morphed Felis body (origin/main felis-base.glb).
Added from the reference illustration: cream frill dress (bodice, layered
skirt with back train), puff sleeves, chest/waist bows with paw+bells,
left side long ponytail with ribbon/flower/bell, choker, left-thigh
garter, platform shoes, fluffy tail. Idle animation lowers the arms.
Local LLM (Qwen3-8B, CPU) was consulted for breakage checklist:
ribbon/bell placement, hair/ornament tangling, shoe sole/ground contact.
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
BASE, OUTDIR = argv[0], argv[1]
os.makedirs(OUTDIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=BASE)
arm = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE'][0]

# ---------- materials ----------
def mat(name, color, rough=0.65, metallic=0.0, alpha=1.0, tex=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Alpha'].default_value = alpha
    if alpha < 1:
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    if tex:
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = tex
        m.node_tree.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
    m.use_backface_culling = False
    return m

def dress_texture():
    img = bpy.data.images.new('DressTex', 512, 512, alpha=False)
    px = [0.0] * (512 * 512 * 4)
    import random
    random.seed(7)
    dots = [(random.random(), random.random(), random.choice([(0.85,0.62,0.25),(0.45,0.65,0.85),(0.95,0.75,0.55)])) for _ in range(260)]
    for y in range(512):
        v = y / 512
        for x in range(512):
            u = x / 512
            # soft vertical pleat shading
            pleat = 0.955 + 0.045 * math.sin(u * math.pi * 24)
            r, g, b = 0.98 * pleat, 0.89 * pleat, 0.72 * pleat
            for du, dv, c in dots:
                dx = min(abs(u - du), 1 - abs(u - du)); dy = abs(v - dv)
                if dx * dx + dy * dy < 0.000012:
                    r, g, b = c; break
            i = (y * 512 + x) * 4
            px[i:i+4] = [r, g, b, 1.0]
    img.pixels = px
    img.pack()
    return img

TEX = dress_texture()
CREAM  = mat('DressCream', (0.97, 0.89, 0.76), 0.7, tex=TEX)
CREAM2 = mat('DressCreamPlain', (0.97, 0.90, 0.79), 0.7)
SHEER  = mat('DressSheer', (0.99, 0.86, 0.68), 0.8, alpha=0.70)
RIBBON = mat('RibbonPeach', (0.95, 0.48, 0.24), 0.4)
GOLD   = mat('Gold', (0.95, 0.58, 0.14), 0.28, metallic=0.85)
WHITE  = mat('White', (1.0, 0.99, 0.97), 0.6)
GEM    = mat('GemBlue', (0.35, 0.65, 0.9), 0.15, metallic=0.2)
HAIR   = mat('HairPeachPlain', (0.98, 0.71, 0.44), 0.52)
HAIR_SHADOW = mat('HairShadowPlain', (0.92, 0.60, 0.35), 0.58)
HAIR_LIGHT  = mat('HairLightPlain', (1.00, 0.84, 0.60), 0.46)
DARK   = mat('DarkBrown', (0.25, 0.16, 0.10), 0.6)

# ---------- helpers ----------
def finish(obj, material, weights):
    """weights: list per-vertex of [(bone, w), ...] or callable(v)->list"""
    if material: obj.data.materials.append(material)
    for p in obj.data.polygons: p.use_smooth = True
    groups = {}
    constant = (isinstance(weights, list) and weights and isinstance(weights[0], tuple)
                and isinstance(weights[0][0], str))
    for i, v in enumerate(obj.data.vertices):
        ws = weights(v.co) if callable(weights) else (weights if constant else weights[i])
        tot = sum(w for _, w in ws) or 1
        for bone, w in ws:
            if bone not in groups: groups[bone] = obj.vertex_groups.new(name=bone)
            groups[bone].add([i], w / tot, 'REPLACE')
    mod = obj.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    obj.parent = arm
    return obj

def mesh_obj(name, verts, faces, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces); me.update()
    if uvs:
        layer = me.uv_layers.new(name='UVMap')
        for loop in me.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob

def lathe(name, rings, material, weights, seg=44, wave_n=0, wave_amp=0.0,
          train=0.0, top_scoop=0.0, solidify=0.0025, front_lift=0.0):
    """rings: [(z, rx, ry, cy)] bottom->top. Front is -Y, back +Y."""
    verts, faces, uvs, wlist = [], [], [], []
    nr = len(rings)
    for ri, (z, rx, ry, cy) in enumerate(rings):
        t = ri / (nr - 1)
        for si in range(seg):
            a = si / seg * math.pi * 2
            ca, sa = math.cos(a), math.sin(a)   # sa=+1 back, -1 front
            wob = 1 + wave_amp * math.sin(a * wave_n + ri * 0.7) * (1 - t)
            x = rx * ca * wob
            y = cy + ry * sa * wob
            zz = z + (wave_amp * 0.22 * math.cos(a * wave_n) * (1 - t) if wave_n else 0)
            zz -= train * max(0.0, sa) ** 2 * (1 - t)
            zz += front_lift * max(0.0, -sa) ** 2 * (1 - t)
            if top_scoop and ri == nr - 1:
                zz -= top_scoop * max(0.0, -sa) ** 1.5
            verts.append((x, y, zz)); uvs.append((si / seg * 3, t))
            wlist.append(weights(zz, t) if callable(weights) else weights)
    for ri in range(nr - 1):
        for si in range(seg):
            s2 = (si + 1) % seg
            faces.append((ri*seg+si, ri*seg+s2, (ri+1)*seg+s2, (ri+1)*seg+si))
    ob = mesh_obj(name, verts, faces, uvs)
    if solidify:
        mod = ob.modifiers.new('Solidify', 'SOLIDIFY'); mod.thickness = solidify
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
        # solidify duplicates verts; rebuild weights by position
        wlist = [weights(v.co.z, 0.5) if callable(weights) else weights for v in ob.data.vertices]
    return finish(ob, material, wlist)

def tube(name, points, radii, material, weights, seg=14, flatten=1.0):
    pts = [Vector(p) for p in points]
    verts, faces, uvs, wlist = [], [], [], []
    up = Vector((0, 0, 1))
    for i, p in enumerate(pts):
        tan = (pts[min(i+1, len(pts)-1)] - pts[max(i-1, 0)]).normalized()
        side = tan.cross(up)
        if side.length < 0.1: side = tan.cross(Vector((0, 1, 0)))
        side.normalize(); norm = side.cross(tan).normalized()
        for si in range(seg):
            a = si / seg * math.pi * 2
            off = (side * math.cos(a) + norm * math.sin(a) * flatten) * radii[i]
            v = p + off
            verts.append(tuple(v)); uvs.append((si / seg, i / (len(pts)-1) * 3))
            wlist.append(weights(i / (len(pts)-1)) if callable(weights) else weights)
    for i in range(len(pts) - 1):
        for si in range(seg):
            s2 = (si + 1) % seg
            faces.append((i*seg+si, i*seg+s2, (i+1)*seg+s2, (i+1)*seg+si))
    # tip cap
    tip = pts[-1] + (pts[-1] - pts[-2]).normalized() * radii[-1] * 1.6
    verts.append(tuple(tip)); uvs.append((0.5, 3.1))
    wlist.append(weights(1.0) if callable(weights) else weights)
    base = (len(pts)-1) * seg
    for si in range(seg):
        faces.append((base+si, base+(si+1) % seg, len(verts)-1))
    return finish(mesh_obj(name, verts, faces, uvs), material, wlist)

def prim(name, kind, loc, scale, material, weights, rot=(0, 0, 0), **kw):
    if kind == 'sphere':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, location=loc)
    elif kind == 'cube':
        bpy.ops.mesh.primitive_cube_add(location=loc)
    elif kind == 'torus':
        bpy.ops.mesh.primitive_torus_add(major_segments=28, minor_segments=9,
            major_radius=kw.get('major', 0.05), minor_radius=kw.get('minor', 0.01), location=loc)
    elif kind == 'cone':
        bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=kw.get('r1', 0.03),
            radius2=kw.get('r2', 0.0), depth=kw.get('depth', 0.08), location=loc)
    ob = bpy.context.active_object; ob.name = name
    ob.scale = scale; ob.rotation_euler = Euler(rot, 'XYZ')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if kind == 'cube' and kw.get('bevel'):
        mod = ob.modifiers.new('Bevel', 'BEVEL'); mod.width = kw['bevel']; mod.segments = 3
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return finish(ob, material, weights)

def bow(name, center, size, material, weights, facing=-1, tails=True, tail_len=1.0):
    cx, cy, cz = center
    for s in (-1, 1):
        outline = [(0.08, 0.02), (0.52, 0.44), (1.38, 0.30), (1.30, -0.20), (0.48, -0.40)]
        verts, faces = [], []
        for dy in (-0.10, 0.10):
            for ox, oz in outline:
                verts.append((cx + s * ox * size, cy + dy * size, cz + oz * size))
        n = len(outline)
        for i in range(1, n - 1):
            faces.append((0, i + 1, i)); faces.append((n, n + i, n + i + 1))
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, n + j, n + i))
        finish(mesh_obj(f'{name}Loop{s}', verts, faces), material, weights)
        if tails:
            prim(f'{name}Tail{s}', 'cube',
                 (cx + s * size * 0.40, cy + facing * -0.004, cz - size * (0.45 + tail_len * 0.60)),
                 (size * 0.28, size * 0.080, size * tail_len * 0.64), material, weights,
                 rot=(facing * 0.38, 0, s * -0.18), bevel=size * 0.07)
    prim(f'{name}Knot', 'sphere', center, (size*0.30, size*0.26, size*0.33), material, weights)

def bell(name, center, r, weights):
    prim(name, 'sphere', center, (r, r, r * 1.05), GOLD, weights)
    prim(name + 'Slit', 'torus', (center[0], center[1], center[2] - r * 0.45),
         (1, 1, 0.55), DARK, weights, major=r * 0.82, minor=r * 0.13)

def paw(name, center, r, weights, facing=-1):
    prim(name, 'sphere', center, (r, r * 0.55, r * 0.9), GOLD, weights)
    for dx, dz in ((-0.75, 0.75), (0, 1.0), (0.75, 0.75)):
        prim(name + 'Toe', 'sphere',
             (center[0] + dx * r, center[1] + facing * r * 0.25, center[2] + dz * r),
             (r*0.42, r*0.3, r*0.42), GOLD, weights)

# ---------- remove replaced parts ----------
for nm in ('Tail', 'Hairpin'):
    ob = bpy.data.objects.get(nm)
    if ob: bpy.data.objects.remove(ob, do_unlink=True)

# yaeba removal: small front component of the Mouth material in Body
body = bpy.data.objects.get('Body')
if body:
    slot = [i for i, m in enumerate(body.data.materials) if m and m.name == 'Mouth']
    if slot:
        si = slot[0]
        polys = [p for p in body.data.polygons if p.material_index == si]
        parent = {}
        def find(a):
            parent.setdefault(a, a)
            while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
            return a
        for p in polys:
            vs = list(p.vertices)
            for v in vs[1:]: parent[find(v)] = find(vs[0])
        comps = {}
        for p in polys: comps.setdefault(find(p.vertices[0]), []).append(p)
        for root, ps in comps.items():
            vs = {v for p in ps for v in p.vertices}
            if 25 <= len(vs) <= 110:
                c = sum((body.data.vertices[v].co for v in vs), Vector()) / len(vs)
                print('mouth component verts', len(vs), 'center', tuple(round(v,3) for v in c))
                if c.x > 0.001 and c.y < -0.03 and 0.97 < c.z < 1.01:
                    bm = bmesh.new(); bm.from_mesh(body.data)
                    bm.faces.ensure_lookup_table()
                    kill = [bm.faces[p.index] for p in ps]
                    bmesh.ops.delete(bm, geom=kill, context='FACES_ONLY')
                    bm.to_mesh(body.data); bm.free()
                    print('yaeba removed, verts', len(vs))
                    break

# head set scale-up around the chin + peach tint on base hair
for nm, f in (('Skin', (1.11, 1.08, 1.11)), ('Hair.001', (1.11, 1.08, 1.11)),
              ('Ear.001', (1.42, 1.22, 1.46))):
    ob = bpy.data.objects.get(nm)
    if ob:
        c = Vector((0, 0, 0.965))
        for v in ob.data.vertices:
            d = v.co - c
            v.co = c + Vector((d.x * f[0], d.y * f[1], d.z * f[2]))
for nm, col in (('Hair', (1.0, 0.93, 0.84, 1)), ('EyeIris', (0.55, 0.82, 1.0, 1))):
    m = bpy.data.materials.get(nm)
    if m and m.use_nodes:
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = col
# Head-hair texture itself is saturated gold in the panel renderer;
# desaturate it toward pale peach blonde to match the strands.
_hair_img = bpy.data.images.get('Hair_Base')
if _hair_img:
    _px = list(_hair_img.pixels)
    for _i in range(0, len(_px), 4):
        _r, _g, _b = _px[_i], _px[_i + 1], _px[_i + 2]
        _lum = 0.299 * _r + 0.587 * _g + 0.114 * _b
        _px[_i] = min(1.0, _lum + (_r - _lum) * 0.45 + 0.06)
        _px[_i + 1] = min(1.0, _lum + (_g - _lum) * 0.45 + 0.03)
        _px[_i + 2] = min(1.0, _lum + (_b - _lum) * 0.45)
    _hair_img.pixels = _px
    _hair_img.pack()

# ---------- dress ----------
def bodice_w(z, t):
    k = max(0.0, min(1.0, (z - 0.72) / 0.16))
    return [('Spine', 1 - k), ('Chest', k)]
lathe('Bodice', [
    (0.695, 0.100, 0.080, 0.004), (0.740, 0.088, 0.072, 0.002),
    (0.790, 0.082, 0.076, -0.004), (0.835, 0.098, 0.100, -0.014),
    (0.875, 0.102, 0.094, -0.010), (0.905, 0.094, 0.076, -0.002),
], CREAM, bodice_w, top_scoop=0.045)
# chest frill + straps
lathe('ChestFrill', [(0.862, 0.104, 0.098, -0.012), (0.892, 0.100, 0.086, -0.006)],
      CREAM2, [('Chest', 1)], wave_n=24, wave_amp=0.02, top_scoop=0.04, solidify=0.0018)
for s, side in ((1, 'L'), (-1, 'R')):
    tube(f'Strap{side}', [(s*0.058, -0.062, 0.878), (s*0.062, -0.01, 0.945), (s*0.058, 0.045, 0.895)],
         [0.011, 0.011, 0.011], GOLD, [('Chest', 1)], seg=10, flatten=0.45)
    # puff sleeve + cuff frill (weighted to upper arm so it follows the pose)
    tube(f'BodiceTrim{side}', [(s*0.046, -0.080, 0.710), (s*0.043, -0.086, 0.790),
         (s*0.052, -0.094, 0.862)], [0.004, 0.004, 0.004], GOLD, [('Chest', 1)], seg=8)
    prim(f'Sleeve{side}', 'sphere', (s*0.125, 0.0, 0.888), (0.062, 0.056, 0.070),
         SHEER, [(f'UpperArm.{side}', 1)])
    prim(f'SleeveLower{side}', 'sphere', (s*0.158, 0.0, 0.866), (0.048, 0.046, 0.052),
         SHEER, [(f'UpperArm.{side}', 1)])
    prim(f'SleeveCuff{side}', 'torus', (s*0.182, 0.002, 0.888), (1, 1, 1),
         CREAM2, [(f'UpperArm.{side}', 1)], rot=(0, math.pi/2, 0), major=0.044, minor=0.016)

def skirt_w(z, t):
    k = max(0.0, min(1.0, (z - 0.60) / 0.14))
    return [('Hips', 1 - k * 0.6), ('Spine', k * 0.6)]
# layered skirt, longer at the back (train)
lathe('SkirtOuter', [
    (0.575, 0.242, 0.200, 0.012), (0.620, 0.220, 0.179, 0.008),
    (0.670, 0.175, 0.142, 0.005), (0.710, 0.125, 0.100, 0.004),
    (0.735, 0.104, 0.084, 0.004),
] , CREAM, skirt_w, wave_n=28, wave_amp=0.026, train=0.10, front_lift=0.075)
lathe('SkirtMid', [
    (0.545, 0.240, 0.198, 0.012), (0.600, 0.205, 0.168, 0.008),
    (0.655, 0.150, 0.120, 0.005), (0.705, 0.110, 0.089, 0.004),
] , CREAM2, skirt_w, wave_n=30, wave_amp=0.024, train=0.12, front_lift=0.055)
lathe('SkirtTrain', [
    (0.400, 0.165, 0.170, 0.045), (0.510, 0.155, 0.145, 0.028),
    (0.620, 0.128, 0.105, 0.010), (0.710, 0.106, 0.086, 0.004),
], SHEER, skirt_w, wave_n=20, wave_amp=0.016, train=0.16, front_lift=0.22, solidify=0.0016)
for i, (rz, rrx, rry) in enumerate([(0.598, 0.246, 0.202), (0.638, 0.214, 0.175),
                                    (0.678, 0.178, 0.146)]):
    lathe(f'SkirtRuffle{i}', [(rz, rrx, rry, 0.010), (rz + 0.048, rrx * 0.87, rry * 0.87, 0.008)],
          CREAM2, skirt_w, wave_n=36, wave_amp=0.027, train=0.08, front_lift=0.068,
          solidify=0.0015)
# asymmetric lace panel hanging on character-left front, with gem chain
prim('LacePanel', 'cube', (0.132, -0.108, 0.472), (0.035, 0.006, 0.152), SHEER,
     [('Hips', 1)], rot=(0.06, 0, -0.08), bevel=0.010)
tube('PanelChain', [(0.118, -0.120, 0.565), (0.128, -0.124, 0.475), (0.118, -0.120, 0.392)],
     [0.003, 0.003, 0.003], GOLD, [('Hips', 1)], seg=8)
prim('PanelGem', 'sphere', (0.128, -0.126, 0.475), (0.010, 0.006, 0.014), GEM, [('Hips', 1)])
prim('PanelStar', 'cone', (0.118, -0.124, 0.378), (1, 0.4, 1), GOLD, [('Hips', 1)],
     rot=(math.pi, 0, 0.4), r1=0.010, depth=0.018)
# waist sash
lathe('WaistSash', [(0.705, 0.110, 0.090, 0.004), (0.742, 0.106, 0.086, 0.004)],
      RIBBON, [('Spine', 0.6), ('Hips', 0.4)], solidify=0.002)

bow('ChestBow', (0, -0.112, 0.845), 0.048, RIBBON, [('Chest', 1)], tail_len=1.15)
paw('ChestPaw', (0, -0.124, 0.850), 0.015, [('Chest', 1)])
bow('WaistBow', (0, -0.142, 0.758), 0.088, RIBBON, [('Spine', 0.7), ('Hips', 0.3)], tail_len=1.30)
paw('WaistPaw', (0, -0.156, 0.768), 0.019, [('Spine', 1)])
bell('WaistBell', (0, -0.162, 0.704), 0.019, [('Spine', 1)])
bow('BackBow', (0, 0.106, 0.730), 0.076, RIBBON, [('Spine', 0.7), ('Hips', 0.3)], facing=1, tail_len=1.35)
bell('BackBell', (0, 0.118, 0.692), 0.015, [('Spine', 1)])

# choker + bell
prim('ChokerLace', 'torus', (0, -0.002, 0.938), (1, 0.92, 1), CREAM2, [('Neck', 1)], major=0.039, minor=0.011)
prim('Choker', 'torus', (0, -0.002, 0.950), (1, 0.92, 1), GOLD, [('Neck', 1)], major=0.037, minor=0.006)
prim('ChokerGem', 'sphere', (0, -0.040, 0.946), (0.007, 0.005, 0.009), GEM, [('Neck', 1)])
bell('ChokerBell', (0, -0.042, 0.922), 0.011, [('Neck', 1)])

# ---------- ponytail (character left, +X) ----------
# v4: many thin tapered strands with gaps and curled pointed tips,
# alternating base/shadow/light materials for bundle depth. The old
# 6 thick tubes read as a solid salmon slab from every angle.
def head_w(t): return [('Head', 1)]
def strand(name, pts, r0, material, seg=8, flatten=0.62, curl=0.012):
    # add a curled tip point past the last control point
    p, q = Vector(pts[-1]), Vector(pts[-2])
    d = (p - q).normalized()
    tip = p + d * 0.045 + Vector((curl, -curl * 0.6, 0.018))
    pts = list(pts) + [tuple(tip)]
    n = len(pts)
    radii = [max(0.0012, r0 * (1 - 0.92 * (j / (n - 1)) ** 1.35))
             for j in range(n)]
    tube(name, pts, radii, material, head_w, seg=seg, flatten=flatten)

# ponytail root fan: (root x/y/z, sway phase, length scale, radius, mat)
pony_specs = [
    (0.082,  0.030, 1.128, 0.00, 1.00, 0.0215, HAIR),
    (0.092,  0.012, 1.118, 0.55, 1.04, 0.0205, HAIR_LIGHT),
    (0.100, -0.008, 1.105, 1.10, 0.98, 0.0200, HAIR),
    (0.076,  0.048, 1.132, 1.65, 0.94, 0.0195, HAIR_SHADOW),
    (0.108,  0.020, 1.100, 2.20, 1.02, 0.0195, HAIR_SHADOW),
    (0.088, -0.026, 1.098, 2.75, 0.92, 0.0185, HAIR),
    (0.068,  0.062, 1.134, 3.30, 0.88, 0.0185, HAIR),
    (0.116,  0.038, 1.092, 3.85, 0.96, 0.0180, HAIR_LIGHT),
    (0.096,  0.040, 1.122, 4.40, 1.06, 0.0190, HAIR_SHADOW),
    (0.104, -0.020, 1.096, 4.95, 0.90, 0.0175, HAIR_LIGHT),
    (0.080, -0.040, 1.104, 5.50, 0.86, 0.0170, HAIR),
]
for i, (rx, ry, rz, phase, lscale, r0, material) in enumerate(pony_specs):
    pts = []
    steps = 7
    for j in range(steps):
        t = j / (steps - 1)
        # fan out from the root, wave sideways, tips curl forward
        x = rx + 0.105 * math.sin(t * math.pi * 0.62) \
            + 0.026 * math.sin(phase + t * 5.2) * t
        y = ry + 0.045 * t + 0.010 * math.cos(phase + t * 4.4) * t \
            - 0.030 * max(0.0, t - 0.78) / 0.22
        z = rz - 0.64 * lscale * t ** 0.92
        pts.append((x, y, z))
    strand(f'Ponytail{i}', pts, r0, material,
           curl=0.010 + 0.004 * math.sin(phase))
# cream single strands riding the ponytail surface (7, as on the head)
for i in range(7):
    rx, ry, rz, phase, lscale, r0, _m = pony_specs[i]
    pts = []
    for j in range(6):
        t = j / 5
        x = rx + 0.105 * math.sin(t * math.pi * 0.62) \
            + 0.026 * math.sin(phase + t * 5.2) * t - 0.008
        y = ry + 0.045 * t - 0.012 - 0.02 * t
        z = rz - 0.58 * lscale * t ** 0.92
        pts.append((x, y, z))
    strand(f'PonytailCream{i}', pts, 0.0035, HAIR_LIGHT, seg=6,
           flatten=0.5, curl=0.006)

# long front side locks framing the face: 3 thin strands per side,
# pushed outward so the face and chest stay visible
for side in (-1, 1):
    for k in range(3):
        x0 = side * (0.070 + 0.013 * k)
        length = 0.40 - 0.055 * k
        pts = []
        for j in range(6):
            t = j / 5
            x = x0 + side * (0.030 * math.sin(t * math.pi * 0.7)
                             + 0.008 * math.sin(k * 2.1 + t * 4.6) * t)
            y = -0.052 - 0.052 * math.sin(t * math.pi * 0.55) \
                + 0.014 * t
            z = 1.062 - length * t ** 0.94
            pts.append((x, y, z))
        strand(f'FrontLock{side}_{k}', pts, 0.0155 - 0.002 * k,
               (HAIR, HAIR_LIGHT, HAIR_SHADOW)[k], seg=8,
               curl=side * 0.008)
# layered back locks below the bob, pointed curled tips at the waist
for i, bx in enumerate((-0.062, -0.038, -0.013, 0.013, 0.038, 0.062)):
    pts = []
    for j in range(6):
        t = j / 5
        x = bx * (1 + 0.35 * t) + 0.007 * math.sin(i * 1.7 + t * 4.2) * t
        y = 0.058 + 0.038 * math.sin(t * math.pi * 0.6)
        z = 1.045 - 0.34 * (1 - 0.10 * abs(i - 2.5) / 2.5) * t ** 0.95
        pts.append((x, y, z))
    strand(f'BackLock{i}', pts, 0.0185,
           HAIR_SHADOW if i % 2 else HAIR, seg=8, curl=0.006)
# pointed bang tips over the forehead, clear of the eyes
for i, bx in enumerate((-0.044, -0.022, 0.0, 0.022, 0.044)):
    pts = [(bx, -0.058, 1.098), (bx * 1.06, -0.070, 1.062),
           (bx * 1.10, -0.072, 1.030 - 0.006 * (i % 2))]
    strand(f'BangTip{i}', pts, 0.0115,
           HAIR_LIGHT if i % 2 else HAIR, seg=7, flatten=0.55,
           curl=0.004)
bow('HairRibbon', (0.116, -0.020, 1.112), 0.048, RIBBON, [('Head', 1)], tails=True, tail_len=1.3)
# flower + gem + bell on the ribbon
fc = Vector((0.122, -0.050, 1.116))
for k in range(5):
    a = k / 5 * math.pi * 2
    prim('HairFlowerPetal', 'sphere',
         tuple(fc + Vector((math.cos(a) * 0.016, -0.004, math.sin(a) * 0.016))),
         (0.017, 0.008, 0.017), WHITE, [('Head', 1)])
prim('HairFlowerGem', 'sphere', tuple(fc + Vector((0, -0.012, 0))), (0.011, 0.008, 0.011), GEM, [('Head', 1)])
bell('HairBell', (0.124, -0.052, 1.062), 0.012, [('Head', 1)])
tube('HairChain', [(0.128, -0.052, 1.050), (0.134, -0.054, 0.985), (0.128, -0.052, 0.928)],
     [0.0025, 0.0025, 0.0025], GOLD, head_w, seg=8)
prim('HairChainGem', 'sphere', (0.134, -0.056, 0.985), (0.007, 0.005, 0.010), GEM, [('Head', 1)])
prim('HairChainGem2', 'sphere', (0.128, -0.054, 0.920), (0.008, 0.005, 0.011), GEM, [('Head', 1)])
prim('HairStar', 'cone', (0.082, -0.052, 1.148), (1, 0.4, 1), GOLD, [('Head', 1)],
     rot=(math.pi, 0, 0.4), r1=0.011, depth=0.02)

# ---------- fluffy tail ----------
def tail_w(t):
    seg = min(4, int(t * 5)); f = t * 5 - seg
    if seg >= 4: return [('Tail_005', 1)]
    return [(f'Tail_00{seg+1}', 1 - f), (f'Tail_00{seg+2}', f)]
tube('TailFluffy', [(0.0, 0.055, 0.655), (0.040, 0.150, 0.570), (0.100, 0.205, 0.490),
                    (0.170, 0.205, 0.455), (0.235, 0.150, 0.505), (0.262, 0.085, 0.600)],
     [0.030, 0.042, 0.048, 0.046, 0.040, 0.026], HAIR, tail_w, seg=16)

# ---------- garter (left thigh) ----------
prim('Garter', 'torus', (0.057, -0.008, 0.542), (1, 0.88, 1), WHITE,
     [('UpperLeg.L', 1)], major=0.052, minor=0.009)
bow('GarterBow', (0.057, -0.068, 0.542), 0.027, RIBBON, [('UpperLeg.L', 1)])
bell('GarterBell', (0.057, -0.076, 0.505), 0.009, [('UpperLeg.L', 1)])

# ---------- shoes + socks ----------
for s, side in ((1, 'L'), (-1, 'R')):
    x = s * 0.057
    w = [(f'Foot.{side}', 1)]
    prim(f'SockFrill{side}', 'torus', (x, 0.0, 0.122), (1, 0.9, 1), CREAM2,
         [(f'LowerLeg.{side}', 1)], major=0.033, minor=0.017)
    prim(f'ShoePlatform{side}', 'cube', (x, -0.018, 0.016), (0.044, 0.088, 0.016),
         CREAM2, w, bevel=0.012)
    prim(f'ShoeHeel{side}', 'cube', (x, 0.052, 0.036), (0.030, 0.026, 0.040),
         CREAM2, w, bevel=0.008)
    prim(f'ShoeUpper{side}', 'sphere', (x, -0.028, 0.046), (0.044, 0.080, 0.032), CREAM2, w)
    prim(f'ShoeBuckle{side}', 'cube', (x + s * 0.042, -0.018, 0.082), (0.008, 0.015, 0.013),
         GOLD, w, bevel=0.003)
    prim(f'ShoeStrap{side}', 'torus', (x, -0.002, 0.098), (1, 0.85, 1), RIBBON, w,
         major=0.034, minor=0.007)
    prim(f'ShoeStrap2{side}', 'torus', (x, -0.038, 0.072), (1, 0.8, 1), RIBBON, w,
         rot=(0.5, 0, 0), major=0.038, minor=0.006)
    paw(f'ShoePaw{side}', (x, -0.102, 0.044), 0.013, w)
    bow(f'ShoeBow{side}', (x + s * 0.038, -0.010, 0.100), 0.014, RIBBON, w, tails=False)


# ---------- v3 deformation weights ----------
# Rigid single-bone weights on added parts caused gaps / poke-through when
# posing. Repaint added parts with smooth gradients across the joints they
# span: sleeve->shoulder, skirt hem->thighs, hair tips->chest (lag),
# shoe upper->shin, bow tails->hips. Max 4 influences, normalised.
def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if a != b else 0.0
    return t * t * (3 - 2 * t)

def reweight(ob, fn):
    if ob is None or ob.type != 'MESH':
        return
    bpy.context.view_layer.update()
    mw = ob.matrix_world.copy()
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    groups = {}
    for i, v in enumerate(ob.data.vertices):
        ws = [(b, w) for b, w in fn(mw @ v.co) if w > 0.01]
        ws.sort(key=lambda t: -t[1]); ws = ws[:4]
        tot = sum(w for _, w in ws) or 1.0
        for bone, w in ws:
            if bone not in groups:
                groups[bone] = ob.vertex_groups.new(name=bone)
            groups[bone].add([i], w / tot, 'REPLACE')

def by_name(name, fn):
    reweight(bpy.data.objects.get(name), fn)

def by_prefix(prefix, fn):
    for ob in list(bpy.context.scene.objects):
        if ob.name.startswith(prefix):
            reweight(ob, fn)

for side in ('L', 'R'):
    def sleeve_w(c, side=side):
        t = smoothstep(0.06, 0.14, abs(c.x))
        return [(f'UpperArm.{side}', 0.70 + 0.30 * t),
                (f'Shoulder.{side}', 0.20 * (1 - t)), ('Chest', 0.10 * (1 - t))]
    by_name(f'Sleeve{side}', sleeve_w)
    by_name(f'SleeveLower{side}', sleeve_w)
    def cuff_w(c, side=side):
        t = smoothstep(0.15, 0.22, abs(c.x))
        return [(f'UpperArm.{side}', 1 - 0.45 * t), (f'LowerArm.{side}', 0.45 * t)]
    by_name(f'SleeveCuff{side}', cuff_w)
    def sock_w(c, side=side):
        t = smoothstep(0.16, 0.09, c.z)
        return [(f'LowerLeg.{side}', 1 - 0.35 * t), (f'Foot.{side}', 0.35 * t)]
    by_name(f'SockFrill{side}', sock_w)
    def shoe_w(c, side=side):
        t = smoothstep(0.05, 0.11, c.z)
        return [(f'Foot.{side}', 1 - 0.35 * t), (f'LowerLeg.{side}', 0.35 * t)]
    for part in ('ShoeUpper', 'ShoeStrap', 'ShoeStrap2', 'ShoeBuckle'):
        by_name(f'{part}{side}', shoe_w)

def bodice_rew(c):
    base = dict(bodice_w(c.z, 0))
    side = 'L' if c.x >= 0 else 'R'
    s = 0.35 * smoothstep(0.05, 0.095, abs(c.x)) * smoothstep(0.80, 0.90, c.z)
    return [(b, w * (1 - s)) for b, w in base.items()] + [(f'Shoulder.{side}', s)]
for nm in ('Bodice', 'ChestFrill', 'StrapL', 'StrapR', 'BodiceTrimL', 'BodiceTrimR'):
    by_name(nm, bodice_rew)

def skirt_rew(c):
    base = dict(skirt_w(c.z, 0))
    front = smoothstep(0.03, -0.10, c.y)
    hem = smoothstep(0.74, 0.50, c.z)
    prox = math.exp(-(((abs(c.x) - 0.057) / 0.10) ** 2))
    leg = 0.50 * front * hem * prox
    side = 'L' if c.x >= 0 else 'R'
    return [(b, w * (1 - leg)) for b, w in base.items()] + [(f'UpperLeg.{side}', leg)]
for nm in ('SkirtOuter', 'SkirtMid', 'SkirtRuffle0', 'SkirtRuffle1', 'SkirtRuffle2'):
    by_name(nm, skirt_rew)
def train_rew(c):
    base = dict(skirt_w(c.z, 0))
    back = smoothstep(-0.02, 0.12, c.y)
    hem = smoothstep(0.72, 0.40, c.z)
    prox = math.exp(-(((abs(c.x) - 0.057) / 0.14) ** 2))
    leg = 0.12 * back * hem * prox
    side = 'L' if c.x >= 0 else 'R'
    return [(b, w * (1 - leg)) for b, w in base.items()] + [(f'UpperLeg.{side}', leg)]
by_name('SkirtTrain', train_rew)
def panel_rew(c):
    t = smoothstep(0.62, 0.34, c.z)
    return [('Hips', 1 - 0.55 * t), ('UpperLeg.L', 0.55 * t)]
for nm in ('LacePanel', 'PanelChain', 'PanelGem', 'PanelStar'):
    by_name(nm, panel_rew)

def ponytail_rew(c):
    t = smoothstep(1.02, 0.52, c.z)
    return [('Head', 1 - 0.45 * t), ('Chest', 0.30 * t), ('Spine', 0.15 * t)]
by_prefix('Ponytail', ponytail_rew)
def lock_rew(c):
    t = smoothstep(1.00, 0.68, c.z)
    return [('Head', 1 - 0.40 * t), ('Chest', 0.40 * t)]
by_prefix('FrontLock', lock_rew)
by_prefix('BackLock', lock_rew)
by_prefix('BangTip', lambda c: [('Head', 1)])
def chain_rew(c):
    t = smoothstep(1.05, 0.92, c.z)
    return [('Head', 1 - 0.35 * t), ('Chest', 0.35 * t)]
for nm in ('HairChain', 'HairChainGem', 'HairChainGem2', 'HairBell', 'HairBellSlit'):
    by_name(nm, chain_rew)
def choker_rew(c):
    t = smoothstep(0.955, 0.915, c.z)
    return [('Neck', 1 - 0.35 * t), ('Chest', 0.35 * t)]
by_prefix('Choker', choker_rew)
def waistbow_rew(c):
    t = smoothstep(0.78, 0.62, c.z)
    return [('Spine', 1 - 0.55 * t), ('Hips', 0.55 * t)]
by_prefix('WaistBow', waistbow_rew)
by_prefix('BackBow', waistbow_rew)
def chestbow_rew(c):
    t = smoothstep(0.86, 0.76, c.z)
    return [('Chest', 1 - 0.30 * t), ('Spine', 0.30 * t)]
by_prefix('ChestBow', chestbow_rew)


# smooth base-body weights around the big joints (armpit / crotch /
# shoulder / neck): Laplacian smoothing over mesh edges, only for
# vertices influenced by torso/limb bones, fingers/face detail untouched
SMOOTH_BONES = {'Hips', 'Spine', 'Chest', 'Neck', 'Shoulder.L', 'Shoulder.R',
                'UpperArm.L', 'UpperArm.R', 'LowerArm.L', 'LowerArm.R',
                'UpperLeg.L', 'UpperLeg.R', 'LowerLeg.L', 'LowerLeg.R'}
for obname in ('Skin', 'Body'):
    ob = bpy.data.objects.get(obname)
    if ob is None:
        continue
    gname = {g.index: g.name for g in ob.vertex_groups}
    weights = []
    for v in ob.data.vertices:
        weights.append({gname[g.group]: g.weight for g in v.groups
                        if gname[g.group] in SMOOTH_BONES})
    adj = [[] for _ in ob.data.vertices]
    for e in ob.data.edges:
        a, b = e.vertices
        adj[a].append(b); adj[b].append(a)
    active = [bool(w) for w in weights]
    for _ in range(3):
        new = []
        for i, w in enumerate(weights):
            if not active[i] or not adj[i]:
                new.append(w); continue
            acc = dict(w)
            for j in adj[i]:
                for bone, val in weights[j].items():
                    acc[bone] = acc.get(bone, 0.0) + 0.35 * val / len(adj[i])
            tot = sum(acc.values()) or 1.0
            new.append({b: v / tot for b, v in acc.items()})
        weights = new
    # write back: remove smoothed-bone groups, re-add smoothed values
    keep = {}
    for v in ob.data.vertices:
        keep[v.index] = [(gname[g.group], g.weight) for g in v.groups
                         if gname[g.group] not in SMOOTH_BONES]
    for g in list(ob.vertex_groups):
        if g.name in SMOOTH_BONES:
            ob.vertex_groups.remove(g)
    groups = {g.name: g for g in ob.vertex_groups}
    for i, w in enumerate(weights):
        merged = dict(keep[i])
        scale = 1.0 - sum(merged.values())
        for bone, val in w.items():
            merged[bone] = merged.get(bone, 0.0) + val * max(scale, 0.0)
        items = sorted(((b, v) for b, v in merged.items() if v > 0.01),
                       key=lambda t: -t[1])[:4]
        tot = sum(v for _, v in items) or 1.0
        for bone, val in items:
            if bone not in groups:
                groups[bone] = ob.vertex_groups.new(name=bone)
            groups[bone].add([i], val / tot, 'REPLACE')
    print('WEIGHT SMOOTHED', obname)

# any unweighted vertex (42 in the base body) would stay at the bind
# position in some viewers: pin it to the nearest bone head
bpy.context.view_layer.update()
bone_heads = [(b.name, arm.matrix_world @ b.head_local) for b in arm.data.bones]
fixed_unweighted = {}
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    mw = ob.matrix_world.copy()
    for v in ob.data.vertices:
        if not v.groups:
            co = mw @ v.co
            bone = min(bone_heads, key=lambda t: (t[1] - co).length)[0]
            grp = ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone)
            grp.add([v.index], 1.0, 'REPLACE')
            fixed_unweighted[ob.name] = fixed_unweighted.get(ob.name, 0) + 1
print('UNWEIGHTED FIXED', fixed_unweighted)

# audit: every mesh vertex weighted, <=4 influences after export pruning
unweighted = 0; over4 = 0
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    for v in ob.data.vertices:
        if not v.groups:
            unweighted += 1
        if len(v.groups) > 4:
            over4 += 1
print('WEIGHT AUDIT unweighted', unweighted, 'over4', over4)

# ---------- idle pose / animation ----------
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
pose = {
    'UpperArm.L': (-0.10, 0, 1.32), 'UpperArm.R': (-0.10, 0, -1.32),
    'LowerArm.L': (-0.34, 0, 0.10), 'LowerArm.R': (-0.34, 0, -0.10),
    'Head': (0.03, 0, 0.04), 'Chest': (0.02, 0, 0),
}
for name, e in pose.items():
    pb = arm.pose.bones[name]; pb.rotation_mode = 'XYZ'; pb.rotation_euler = e
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, 48
for name in pose:
    arm.pose.bones[name].keyframe_insert('rotation_euler', frame=1)
# gentle sway at mid/end
arm.pose.bones['Head'].rotation_euler = (0.05, 0.06, -0.03)
arm.pose.bones['Chest'].rotation_euler = (0.035, 0, 0.015)
arm.pose.bones['UpperArm.L'].rotation_euler = (-0.12, 0, 1.36)
arm.pose.bones['UpperArm.R'].rotation_euler = (-0.08, 0, -1.28)
for name in pose:
    arm.pose.bones[name].keyframe_insert('rotation_euler', frame=24)
for name, e in pose.items():
    arm.pose.bones[name].rotation_euler = e
    arm.pose.bones[name].keyframe_insert('rotation_euler', frame=48)
if arm.animation_data and arm.animation_data.action:
    arm.animation_data.action.name = 'idle'

# deformation test clips (also shipped in the GLB so movement can be
# checked in any viewer): idle pose -> target pose, 16 frames
TEST_POSES = {
    'test_arms_up': {
        'UpperArm.L': (-0.15, 0, -1.35), 'UpperArm.R': (-0.15, 0, 1.35),
        'LowerArm.L': (-0.35, 0, -0.10), 'LowerArm.R': (-0.35, 0, 0.10),
        'Head': (-0.18, 0, 0)},
    'test_head_turn': {
        'Head': (0.25, 0.75, 0.15), 'Neck': (0.10, 0.35, 0)},
    'test_bow_twist': {
        'Spine': (0.38, 0.30, 0), 'Chest': (0.32, 0.35, 0),
        'Head': (-0.25, -0.45, 0.10),
        'UpperArm.L': (-0.50, 0, 1.15), 'UpperArm.R': (0.35, 0, -1.45),
        'LowerArm.L': (-0.90, 0, 0.10)},
    'test_step': {
        'Hips': (0.05, 0.12, 0), 'Spine': (0.05, -0.15, 0),
        'UpperLeg.L': (-0.85, 0, 0), 'LowerLeg.L': (0.55, 0, 0),
        'Foot.L': (0.30, 0, 0),
        'UpperLeg.R': (0.45, 0, 0), 'LowerLeg.R': (0.30, 0, 0),
        'Foot.R': (0.55, 0, 0),
        'UpperArm.L': (0.45, 0, 1.25), 'UpperArm.R': (-0.55, 0, -1.25)},
    'test_sit': {
        'Spine': (0.18, 0, 0), 'Chest': (0.12, 0, 0),
        'UpperLeg.L': (-1.35, 0, 0), 'UpperLeg.R': (-1.35, 0, 0),
        'LowerLeg.L': (1.35, 0, 0), 'LowerLeg.R': (1.35, 0, 0),
        'Foot.L': (-0.15, 0, 0), 'Foot.R': (-0.15, 0, 0),
        'UpperArm.L': (-0.85, 0, 1.05), 'UpperArm.R': (-0.85, 0, -1.05),
        'LowerArm.L': (-0.25, 0, 0.10), 'LowerArm.R': (-0.25, 0, -0.10)},
}
for aname, target in TEST_POSES.items():
    act = bpy.data.actions.new(aname)
    act.use_fake_user = True
    arm.animation_data.action = act
    for frame, extra in ((1, {}), (16, target)):
        for pb in arm.pose.bones:
            pb.rotation_mode = 'XYZ'; pb.rotation_euler = (0, 0, 0)
        merged = dict(pose); merged.update(extra)
        for name, e in merged.items():
            arm.pose.bones[name].rotation_euler = e
            arm.pose.bones[name].keyframe_insert('rotation_euler', frame=frame)
arm.animation_data.action = bpy.data.actions['idle']
for pb in arm.pose.bones:
    pb.rotation_euler = (0, 0, 0)
for name, e in pose.items():
    arm.pose.bones[name].rotation_euler = e
scene.frame_set(1)

# ---------- render previews (Cycles CPU; GPU is busy with voice work) ----------
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 32
scene.view_settings.exposure = -0.32
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 640, 800
scene.render.film_transparent = True
world = bpy.data.worlds.new('World'); scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = 0.5
def light(name, loc, energy, size=1.2):
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.shape = 'DISK'; ld.size = size
    ob = bpy.data.objects.new(name, ld); scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector((0, 0, 0.6)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
light('Key', (-1.6, -2.2, 2.0), 110)
light('Fill', (1.8, -1.4, 1.0), 45)
light('Back', (0.6, 2.2, 1.8), 85)
# ground shadow catcher
bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, 0))
ground = bpy.context.active_object; ground.name = 'Ground'
ground.is_shadow_catcher = True
cam_data = bpy.data.cameras.new('Cam'); cam_data.lens = 50
cam = bpy.data.objects.new('Cam', cam_data); scene.collection.objects.link(cam)
scene.camera = cam
views = {
    'front': (0, -1.95, 0.66), 'side': (1.95, -0.12, 0.66),
    'back': (0, 1.95, 0.66), 'three-quarter': (1.28, -1.50, 0.80),
}
for name, loc in views.items():
    cam.location = loc
    cam.rotation_euler = (Vector((0, 0, 0.60)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUTDIR, f'preview-{name}.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', name)
bpy.data.objects.remove(ground, do_unlink=True)
for nm in ('Key', 'Fill', 'Back', 'Cam'):
    ob = bpy.data.objects.get(nm)
    if ob: bpy.data.objects.remove(ob, do_unlink=True)


# ---------- join same-material meshes for the tablet panel ----------
for ob in scene.objects:
    if ob.type == 'MESH' and not ob.data.uv_layers:
        ob.data.uv_layers.new(name='UVMap')
by_mat = {}
for ob in list(scene.objects):
    if ob.type != 'MESH' or ob.data.shape_keys:
        continue
    if len(ob.data.materials) != 1 or not ob.data.materials[0]:
        continue
    by_mat.setdefault(ob.data.materials[0].name, []).append(ob)
for mat_name, obs in by_mat.items():
    if len(obs) < 2:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].name = 'Joined_' + mat_name
print('JOINED', {k: len(v) for k, v in by_mat.items() if len(v) > 1})

# ---------- export ----------
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='OBJECT')
for ob in scene.objects: ob.select_set(ob.type in ('MESH', 'ARMATURE'))
glb = os.path.join(OUTDIR, 'felis-3d-model.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True,
                          export_animations=False,  # panel drives bones directly export_rest_position_armature=True,
                          export_yup=True, export_apply=False)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUTDIR, 'felis-3d-model.blend'))
verts = sum(len(o.data.vertices) for o in scene.objects if o.type == 'MESH')
tris = sum(len(o.data.polygons) for o in scene.objects if o.type == 'MESH')
print('DONE glb', glb, os.path.getsize(glb), 'verts', verts, 'polys', tris,
      'objects', len([o for o in scene.objects if o.type == 'MESH']))
