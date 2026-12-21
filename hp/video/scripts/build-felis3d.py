#!/usr/bin/env python3
"""Build the illustration-based 3D Felis (glTF) with Blender (bpy).

Run with the bpy venv python:
  ~/workspace/tools/blender-env/bin/python scripts/build-felis3d.py

The model is modelled procedurally in Blender from the panel's
turnaround sprites (front/side/back): proportions and colours are
measured from public/felis/felis-full.webp (~6 heads, teal dress
with cream stripes/bows, blonde wavy hair with a cream ribbon),
and the face / hair / dress textures are crops of that same
illustration, so she reads as the illustration from the front,
side, back, above and below -- not as the deleted chibi 3D.
Parts are separate named objects in a joint hierarchy
(root/hips/torso/head/armL/foreL/legL/shinL/...) so felis3d.js
can pose her (stand/sit/lie/sleep, wave/stretch, walk swing,
blink, mouth) without a skeleton or animation clips.

Outputs public/felis/felis3d.glb (embedded textures) and, next to
this script's working directory, felis3d.blend for re-editing.
Build-time only; the panel lazy-loads the GLB when the user picks
the 3D figure in settings. No D1 reads/writes involved.
"""
import math
import os
import sys
import tempfile

import bpy
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITE = os.path.join(ROOT, 'public', 'felis', 'felis-full.webp')
BACK = os.path.join(ROOT, 'public', 'felis', 'felis-back.webp')
OUT_GLB = os.path.join(ROOT, 'public', 'felis', 'felis3d.glb')
OUT_BLEND = os.path.join(os.getcwd(), 'felis3d.blend')

# ---------------------------------------------------------------- textures
def make_textures(tmp):
    """Crop/paint the illustration textures. Returns {name: path}."""
    front = Image.open(SPRITE).convert('RGBA')
    back = Image.open(BACK).convert('RGBA')
    out = {}

    def save(name, im):
        path = os.path.join(tmp, name + '.jpg')
        im.convert('RGB').save(path, quality=82)
        out[name] = path

    # Face: tight crop so the painted eyes/mouth land on the shell.
    face = front.crop((112, 58, 248, 252)).resize((256, 336))
    # Fill transparent corners with skin tone so shell edges blend.
    bg = Image.new('RGBA', face.size, (255, 233, 214, 255))
    bg.alpha_composite(face)
    save('face', bg)

    # Hair: the back view is all hair; mirror-tile it for wrap-around.
    hair = back.crop((45, 0, 305, 282)).resize((320, 388))
    bg = Image.new('RGBA', hair.size, (240, 196, 110, 255))
    bg.alpha_composite(hair)
    save('hair', bg)

    # Dress: watercolour teal from the skirt, mirror-tiled, with the
    # cream vertical stripes painted on (two per tile like the sprite).
    dress = front.crop((128, 555, 232, 690)).resize((220, 180))
    bg = Image.new('RGBA', dress.size, (46, 127, 122, 255))
    bg.alpha_composite(dress)
    dress = bg.convert('RGB').filter(ImageFilter.GaussianBlur(1.2))
    tiled = Image.new('RGB', (440, 180))
    tiled.paste(dress, (0, 0))
    tiled.paste(dress.transpose(Image.FLIP_LEFT_RIGHT), (220, 0))
    d = ImageDraw.Draw(tiled)
    for x in (58, 162, 278, 382):
        d.rectangle([x, 0, x + 13, 180], fill=(246, 234, 210))
        d.rectangle([x, 0, x + 2, 180], fill=(214, 196, 158))
        d.rectangle([x + 11, 0, x + 13, 180], fill=(214, 196, 158))
    save('dress', tiled)
    return out

# ---------------------------------------------------------------- geometry
# Model space: x right (screen), y up, z toward viewer (front).
# Converted to Blender (x, -z, y) on mesh creation; the glTF
# exporter converts back to y-up facing +z.
def to_blender(p):
    return (p[0], -p[2], p[1])

class Part:
    def __init__(self, name, material):
        self.name = name
        self.material = material
        self.verts = []
        self.faces = []
        self.uvs = []

    def add_grid(self, rows, wrap_u=False, skip=None):
        """rows: list of list of (pos, uv). Quads between rows."""
        base = len(self.verts)
        cols = len(rows[0])
        for row in rows:
            for pos, uv in row:
                self.verts.append(pos)
                self.uvs.append(uv)
        for r in range(len(rows) - 1):
            for c in range(cols - 1 if not wrap_u else cols):
                c2 = (c + 1) % cols
                a = base + r * cols + c
                b = base + r * cols + c2
                cc = base + (r + 1) * cols + c2
                dd = base + (r + 1) * cols + c
                if skip and skip(r, c):
                    continue
                self.faces.append((a, dd, cc, b))

def lathe(part, profile, seg=36, z_scale=0.8, v0=0.0, v1=1.0,
          wave_amp=0.0, wave_freq=9, phi_range=None, center=(0.0, 0.0),
          u_repeat=2.0, u_offset=0.0):
    """profile: [(radius, y), ...] bottom-to-top or top-to-bottom."""
    phis = []
    if phi_range is None:
        phis = [2 * math.pi * i / seg for i in range(seg)]
        wrap = True
    else:
        phis = [phi_range[0] + (phi_range[1] - phi_range[0]) * i / seg
                for i in range(seg + 1)]
        wrap = False
    rows = []
    for i, (r, y) in enumerate(profile):
        v = v0 + (v1 - v0) * i / max(1, len(profile) - 1)
        row = []
        for phi in phis:
            w = 1.0 + wave_amp * math.sin(wave_freq * phi) * (i == len(profile) - 1)
            x = center[0] + r * w * math.sin(phi)
            z = center[1] + r * z_scale * w * math.cos(phi)
            row.append(((x, y, z), (phi / (2 * math.pi) * u_repeat + u_offset, v)))
        rows.append(row)
    part.add_grid(rows, wrap_u=wrap)

def sphere(part, center, radii, seg=28, rings=18, phi_range=None,
           theta_range=(0.0, math.pi), uv_box=(0, 0, 1, 1), skip=None,
           chin_taper=0.0):
    if phi_range is None:
        phis = [2 * math.pi * i / seg for i in range(seg)]
        wrap = True
    else:
        phis = [phi_range[0] + (phi_range[1] - phi_range[0]) * i / seg
                for i in range(seg + 1)]
        wrap = False
    rows = []
    for j in range(rings + 1):
        theta = theta_range[0] + (theta_range[1] - theta_range[0]) * j / rings
        row = []
        for phi in phis:
            x = radii[0] * math.sin(theta) * math.sin(phi)
            y = radii[1] * math.cos(theta)
            z = radii[2] * math.sin(theta) * math.cos(phi)
            if chin_taper and y < -radii[1] * 0.25:
                t = min(1.0, (-y / radii[1] - 0.25) / 0.75)
                s = 1.0 - chin_taper * t
                x *= s
                z = z * s + radii[2] * 0.10 * t
            u = uv_box[0] + (uv_box[2] - uv_box[0]) * (
                (phi - phis[0]) / max(1e-6, (phis[-1] - phis[0] if not wrap else 2 * math.pi)))
            v = uv_box[1] + (uv_box[3] - uv_box[1]) * (j / rings)
            row.append(((center[0] + x, center[1] + y, center[2] + z), (u, 1.0 - v)))
        rows.append(row)
    part.add_grid(rows, wrap_u=wrap, skip=skip)

def tube(part, points, radii, seg=16, uv_box=(0, 0, 1, 1)):
    """Tube along points (mostly vertical); rings face the path."""
    rows = []
    n = len(points)
    for i, p in enumerate(points):
        q = points[min(i + 1, n - 1)]
        o = points[max(i - 1, 0)]
        d = [q[k] - o[k] for k in range(3)]
        dl = math.sqrt(sum(c * c for c in d)) or 1.0
        d = [c / dl for c in d]
        # side = normalize(cross(d, z)) fallback x
        side = [d[1] * 1 - d[2] * 0, d[2] * 0 - d[0] * 1, 0]
        sl = math.sqrt(sum(c * c for c in side))
        if sl < 1e-4:
            side = [1, 0, 0]
        else:
            side = [c / sl for c in side]
        up = [d[1] * side[2] - d[2] * side[1],
              d[2] * side[0] - d[0] * side[2],
              d[0] * side[1] - d[1] * side[0]]
        row = []
        for j in range(seg):
            phi = 2 * math.pi * j / seg
            off = [radii[i] * (math.cos(phi) * side[k] + math.sin(phi) * up[k])
                   for k in range(3)]
            u = uv_box[0] + (uv_box[2] - uv_box[0]) * j / seg
            v = uv_box[1] + (uv_box[3] - uv_box[1]) * i / (n - 1)
            row.append(((p[0] + off[0], p[1] + off[1], p[2] + off[2]), (u, v)))
        rows.append(row)
    part.add_grid(rows, wrap_u=True)
    # end caps as fans around the end points
    for idx, flip in ((0, True), (n - 1, False)):
        c = len(part.verts)
        part.verts.append(points[idx])
        part.uvs.append((0.5, 0.5))
        ring = idx * seg
        for j in range(seg):
            a = ring + j
            b = ring + (j + 1) % seg
            part.faces.append((c, a, b) if flip else (c, b, a))

def box(part, center, size, rot_z=0.0, rot_x=0.0):
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    corners = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
               (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    faces = [(0, 1, 2, 3), (5, 4, 7, 6), (4, 0, 3, 7),
             (1, 5, 6, 2), (3, 2, 6, 7), (4, 5, 1, 0)]
    base = len(part.verts)
    for x, y, z in corners:
        y, z = y * math.cos(rot_x) - z * math.sin(rot_x), \
            y * math.sin(rot_x) + z * math.cos(rot_x)
        x, y = x * math.cos(rot_z) - y * math.sin(rot_z), \
            x * math.sin(rot_z) + y * math.cos(rot_z)
        part.verts.append((center[0] + x, center[1] + y, center[2] + z))
        part.uvs.append((0.5, 0.5))
    for f in faces:
        part.faces.append(tuple(base + i for i in f))

def bow(part, center, scale=1.0, z_tilt=0.0):
    """Cream ribbon bow: two flattened loops, knot, two tails."""
    for s in (-1, 1):
        sphere(part, (center[0] + s * 0.045 * scale, center[1] + 0.008 * scale,
                      center[2]),
               (0.050 * scale, 0.032 * scale, 0.032 * scale), seg=16, rings=10)
        box(part, (center[0] + s * 0.028 * scale, center[1] - 0.055 * scale,
                   center[2] - 0.004),
            (0.030 * scale, 0.085 * scale, 0.008), rot_z=s * 0.28)
    sphere(part, center, (0.020 * scale, 0.018 * scale, 0.016 * scale),
           seg=14, rings=10)

# ---------------------------------------------------------------- build
def build():
    tmp = tempfile.mkdtemp(prefix='felis3d-')
    textures = make_textures(tmp)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'

    mats = {}
    def material(name, color, tex=None):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Roughness'].default_value = 0.9
        if tex:
            img = bpy.data.images.load(textures[tex])
            img.pack()
            node = m.node_tree.nodes.new('ShaderNodeTexImage')
            node.image = img
            m.node_tree.links.new(node.outputs['Color'],
                                  bsdf.inputs['Base Color'])
        else:
            bsdf.inputs['Base Color'].default_value = (*color, 1.0)
        mats[name] = m
        return m

    skin = material('skin', (0.98, 0.79, 0.64))
    face_m = material('face', None, 'face')
    hair_m = material('hair', None, 'hair')
    dress_m = material('dress', None, 'dress')
    cream = material('cream', (0.84, 0.76, 0.58))
    sock_m = material('sock', (0.97, 0.95, 0.92))
    shoe_m = material('shoe', (0.60, 0.36, 0.20))
    mouth_m = material('mouth', (0.55, 0.24, 0.29))
    lid_m = material('lid', (0.96, 0.78, 0.62))

    objects = {}
    def empty(name, parent, loc):
        ob = bpy.data.objects.new(name, None)
        scene.collection.objects.link(ob)
        ob.location = to_blender(loc)
        if parent:
            ob.parent = parent
        objects[name] = ob
        return ob

    def mesh(part, parent, loc=(0, 0, 0)):
        me = bpy.data.meshes.new(part.name)
        me.from_pydata([to_blender(v) for v in part.verts], [],
                       part.faces)
        me.update()
        uv = me.uv_layers.new(name='UVMap')
        for loop in me.loops:
            uv.data[loop.index].uv = part.uvs[loop.vertex_index]
        for poly in me.polygons:
            poly.use_smooth = True
        me.materials.append(part.material)
        ob = bpy.data.objects.new(part.name, me)
        scene.collection.objects.link(ob)
        ob.location = to_blender(loc)
        if parent:
            ob.parent = parent
        objects[part.name] = ob
        return ob

    root = empty('root', None, (0, 0, 0))
    hips = empty('hips', root, (0, 0.84, 0))
    torso = empty('torso', root, (0, 0.84, 0))

    # --- skirt + waist (hips local) ---
    p = Part('skirt', dress_m)
    lathe(p, [(0.150, 0.075), (0.185, 0.0), (0.235, -0.10),
              (0.290, -0.19), (0.305, -0.255)],
          seg=40, z_scale=0.82, v0=0.55, v1=0.0, wave_amp=0.03)
    mesh(p, hips)
    p = Part('waistband', cream)
    lathe(p, [(0.152, 0.045), (0.154, 0.085)], seg=36, z_scale=0.80)
    mesh(p, hips)
    p = Part('waistBowFront', cream)
    bow(p, (0, 0.055, 0.125), scale=0.85)
    mesh(p, hips)
    p = Part('waistBowBack', cream)
    bow(p, (0, 0.055, -0.125), scale=1.0)
    mesh(p, hips)

    # --- bodice + collar (torso local) ---
    p = Part('bodice', dress_m)
    lathe(p, [(0.148, 0.02), (0.150, 0.12), (0.158, 0.22),
              (0.145, 0.30), (0.105, 0.355), (0.070, 0.375)],
          seg=36, z_scale=0.78, v0=0.55, v1=1.0)
    mesh(p, torso)
    p = Part('collar', cream)
    lathe(p, [(0.112, 0.340), (0.118, 0.362), (0.092, 0.385)],
          seg=32, z_scale=0.82)
    mesh(p, torso)
    p = Part('chestBow', cream)
    bow(p, (0, 0.265, 0.122), scale=1.05)
    mesh(p, torso)
    p = Part('neck', skin)
    tube(p, [(0, 0.33, 0), (0, 0.44, 0)], [0.038, 0.036], seg=14)
    mesh(p, torso)

    # --- arms ---
    for side, s in (('L', 1), ('R', -1)):
        arm = empty('arm' + side, torso, (s * 0.165, 0.315, 0))
        p = Part('sleeve' + side, dress_m)
        sphere(p, (s * 0.018, -0.015, 0), (0.078, 0.092, 0.078),
               seg=24, rings=16, uv_box=(0.1, 0.6, 0.4, 1.0))
        mesh(p, arm)
        p = Part('cuff' + side, cream)
        lathe(p, [(0.052, -0.105), (0.055, -0.075)], seg=20, z_scale=1.0,
              center=(s * 0.030, 0))
        mesh(p, arm)
        p = Part('upperArm' + side, skin)
        tube(p, [(s * 0.025, -0.06, 0), (s * 0.038, -0.22, 0.004)],
             [0.037, 0.032], seg=14)
        mesh(p, arm)
        fore = empty('fore' + side, arm, (s * 0.038, -0.22, 0.004))
        p = Part('forearm' + side, skin)
        tube(p, [(0, 0.01, 0), (s * 0.008, -0.20, 0.010)],
             [0.031, 0.025], seg=14)
        sphere(p, (s * 0.010, -0.245, 0.014), (0.030, 0.052, 0.017),
               seg=16, rings=12)
        mesh(p, fore)

    # --- legs ---
    for side, s in (('L', 1), ('R', -1)):
        leg = empty('leg' + side, hips, (s * 0.075, -0.02, 0))
        p = Part('thigh' + side, skin)
        tube(p, [(0, 0.03, 0), (s * 0.004, -0.40, 0.002)],
             [0.056, 0.043], seg=16)
        mesh(p, leg)
        shin = empty('shin' + side, leg, (s * 0.004, -0.40, 0.002))
        p = Part('shinMesh' + side, skin)
        tube(p, [(0, 0.02, 0), (0, -0.30, 0)], [0.042, 0.029], seg=16)
        mesh(p, shin)
        p = Part('sock' + side, sock_m)
        tube(p, [(0, -0.17, 0), (0, -0.335, 0)], [0.034, 0.032], seg=16)
        lathe(p, [(0.037, -0.175), (0.038, -0.155)], seg=16, z_scale=1.0)
        mesh(p, shin)
        p = Part('shoe' + side, shoe_m)
        sphere(p, (0, -0.375, 0.028), (0.046, 0.034, 0.088),
               seg=20, rings=14)
        box(p, (0, -0.408, -0.038), (0.055, 0.028, 0.045))
        lathe(p, [(0.040, -0.345), (0.041, -0.330)], seg=16, z_scale=1.15,
              center=(0, 0.012))
        mesh(p, shin)

    # --- head ---
    head = empty('head', torso, (0, 0.40, 0))
    p = Part('faceShell', face_m)
    sphere(p, (0, 0.158, 0.004), (0.128, 0.142, 0.122), seg=32, rings=24,
           phi_range=(-1.02, 1.02), theta_range=(0.55, 2.75),
           chin_taper=0.38)
    mesh(p, head)
    p = Part('headBase', skin)
    sphere(p, (0, 0.155, -0.004), (0.122, 0.136, 0.116), seg=28, rings=20,
           chin_taper=0.38)
    mesh(p, head)
    for side, s in (('L', 1), ('R', -1)):
        p = Part('ear' + side, skin)
        sphere(p, (s * 0.118, 0.145, 0), (0.020, 0.034, 0.026),
               seg=14, rings=10)
        mesh(p, head)
        p = Part('lid' + side, lid_m)
        sphere(p, (s * 0.047, 0.168, 0.108), (0.030, 0.034, 0.020),
               seg=16, rings=12)
        mesh(p, head)
    p = Part('mouth', mouth_m)
    sphere(p, (0, 0.082, 0.104), (0.016, 0.011, 0.010), seg=14, rings=10)
    mesh(p, head)

    # --- hair ---
    p = Part('hairCap', hair_m)
    def face_opening(r, c):
        # rows are theta rings; skip front-lower quads (the face)
        theta = 0.15 + (math.pi - 0.3) * r / 23
        phi = 2 * math.pi * c / 36
        return math.cos(phi) > 0.30 and theta > 1.22
    sphere(p, (0, 0.178, -0.016), (0.156, 0.166, 0.150), seg=36, rings=24,
           theta_range=(0.15, math.pi - 0.15), skip=face_opening,
           uv_box=(0, 0, 1, 1))
    mesh(p, head)
    p = Part('bangs', hair_m)
    sphere(p, (0, 0.185, 0.010), (0.140, 0.150, 0.134), seg=28, rings=12,
           phi_range=(-1.25, 1.25), theta_range=(0.35, 1.12),
           uv_box=(0.25, 0.0, 0.75, 0.45))
    mesh(p, head)
    p = Part('backHair', hair_m)
    lathe(p, [(0.145, 0.30), (0.170, 0.16), (0.182, 0.02),
              (0.185, -0.075), (0.170, -0.115)],
          seg=36, z_scale=0.88, v0=1.0, v1=0.0, wave_amp=0.035,
          wave_freq=11, phi_range=(0.85, 2 * math.pi - 0.85),
          center=(0, -0.030), u_repeat=1.0, u_offset=0.0)
    mesh(p, head)
    for side, s in (('L', 1), ('R', -1)):
        p = Part('lock' + side, hair_m)
        pts = [(s * 0.128, 0.24, 0.030), (s * 0.148, 0.12, 0.038),
               (s * 0.140, 0.0, 0.042), (s * 0.152, -0.10, 0.030),
               (s * 0.138, -0.155, 0.020)]
        tube(p, pts, [0.046, 0.052, 0.048, 0.040, 0.026], seg=16,
             uv_box=(0.1, 0, 0.35, 1))
        sphere(p, (s * 0.150, -0.115, 0.026), (0.040, 0.045, 0.038),
               seg=16, rings=12, uv_box=(0.1, 0, 0.35, 0.3))
        mesh(p, head)
    p = Part('ahoge', hair_m)
    tube(p, [(0.01, 0.325, 0), (0.035, 0.375, 0.01), (0.075, 0.365, 0.02)],
         [0.009, 0.008, 0.005], seg=8)
    mesh(p, head)
    p = Part('hairRibbon', cream)
    bow(p, (-0.132, 0.252, 0.040), scale=1.1)
    mesh(p, head)

    # Reference turnaround planes (hidden from export) for re-editing.
    for name, path, loc, rot in (
            ('refFront', SPRITE, (0, -0.55, 0.78), (math.pi / 2, 0, 0)),
            ('refBack', BACK, (0, 0.55, 0.78), (math.pi / 2, 0, math.pi))):
        img = bpy.data.images.load(path)
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = img
        m.node_tree.links.new(node.outputs['Color'],
                              m.node_tree.nodes['Principled BSDF']
                              .inputs['Base Color'])
        bpy.ops.mesh.primitive_plane_add(size=1.56, location=loc,
                                         rotation=rot)
        ob = bpy.context.object
        ob.name = name
        ob.scale = (360 / 1124, 1, 1)
        ob.data.materials.append(m)
        ob.hide_render = True
        ob['exclude_from_export'] = True

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    for ob in bpy.data.objects:
        ob.select_set(not ob.get('exclude_from_export'))
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB, export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True)
    tris = sum(len(ob.data.polygons) for ob in bpy.data.objects
               if ob.type == 'MESH' and not ob.get('exclude_from_export'))
    print(f'felis3d: {tris} faces -> {OUT_GLB} '
          f'({os.path.getsize(OUT_GLB)} bytes), blend -> {OUT_BLEND}')

if __name__ == '__main__':
    build()
