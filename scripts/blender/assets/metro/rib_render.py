"""Renders of the Threshold ribs (two bays of three: A vertical, B leaning), rib-gap panels, skirting and the bench.
Blender -b --factory-startup --python scripts/blender/assets/metro/rib_render.py -- --out shots/threshold-v2/ribs [--samples 64] [--w 1000 --h 750] [--only bays,foot,side,bench]
  bays, foot: dim surround (the panels light the room); side, bench: bright studio on a metroStonePale floor.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as C  # noqa: E402
import metro_kit as K  # noqa: E402
import metro_stage as S  # noqa: E402
import rib as RB  # noqa: E402
import bench as BN  # noqa: E402

out = C.out_dir()
samples = int(C.arg_value('--samples', 64))
W, H = int(C.arg_value('--w', 1000)), int(C.arg_value('--h', 750))
only = (C.arg_value('--only') or '').split(',')
want = lambda n: only == [''] or n in only
p = lambda n: os.path.join(out, n + '.png')
R_WALL = RB.R_WALL


def instance(parts_key, parts, name, loc, rz, scale=(1, 1, 1)):
    root, objs = parts[parts_key]
    r = bpy.data.objects.new(name, None)
    C.link(r)
    r.location = loc
    r.rotation_euler = (0, 0, rz)
    r.scale = scale
    for o in objs:
        c = bpy.data.objects.new(name + ':' + o.name.split(':')[-1], o.data)
        C.link(c, r)
    return r


def hide_sources(parts):
    for root, objs in parts.values():
        root.hide_render = True
        for o in objs:
            o.hide_render = True


def wall_pt(theta):
    return (R_WALL * math.cos(theta), R_WALL * math.sin(theta))


def place(parts_key, parts, name, theta, **kw):
    x, y = wall_pt(theta)
    return instance(parts_key, parts, name, (x, y, 0.0), theta + math.pi, **kw)


def arc_mesh(name, r0, r1, a0, a1, z0, z1, mat, n=64):
    """Annulus sector band (z0 = z1: flat) or cylinder wall (r0 = r1)."""
    bm = bmesh.new()
    rows = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        rows.append([bm.verts.new((r0 * math.cos(a), r0 * math.sin(a), z0)), bm.verts.new((r1 * math.cos(a), r1 * math.sin(a), z1))])
    for i in range(n):
        bm.faces.new((rows[i][0], rows[i + 1][0], rows[i + 1][1], rows[i][1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = C.mesh_from_bmesh(bm, name, smooth=True)
    o = bpy.data.objects.new(name, me)
    C.link(o)
    me.materials.append(mat)
    return o


def two_bays(parts):
    """Six ribs on the wall (0..2 variant A, 3..5 variant B) with panels and skirting in every gap, centred on bearing -90 degrees."""
    deg = math.pi / 180
    th = [-90 * deg + (k - 2.5) * 6 * deg for k in range(6)]
    for k, t in enumerate(th):
        place('rib:a' if k < 3 else 'rib:b', parts, f'rib{k}', t)
    for k in range(5):
        t = (th[k] + th[k + 1]) / 2
        place('rib:panel', parts, f'panel{k}', t)
        place('rib:skirting', parts, f'skirt{k}', t)
    return th


def dim_stage(parts):
    s = C.setup_cycles(samples, W, H)
    s.cycles.sample_clamp_indirect = 6.0
    s.cycles.glossy_bounces = 4
    s.view_settings.exposure = 0.0
    w = bpy.data.worlds.new('dim')
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.020, 0.024, 0.034, 1)
    bg.inputs['Strength'].default_value = 1.0
    bpy.context.scene.world = w
    # pale polished floor + dark skirting band under the ribs
    fl = S.quad('floor', (80, 80), (0, 0, 0), mat=K.stone('floor', 'metroStonePale', tag='stone_pale', tile=3.7, slab=(1.2, 1.2), joint=0.004, bond=0.5, gloss=0.18))
    band = arc_mesh('band', 19.6, 20.0, math.radians(-150), math.radians(-30), 0.001, 0.001, parts['_dark'], 96)
    plaster = bpy.data.materials.new('plaster')
    plaster.use_nodes = True
    pb = next(n for n in plaster.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    pb.inputs['Base Color'].default_value = (0.30, 0.26, 0.21, 1)
    pb.inputs['Roughness'].default_value = 0.7
    arc_mesh('wall', R_WALL, R_WALL, math.radians(-150), math.radians(-30), 0.0, 9.5, plaster, 96)
    # faint warm overhead fill so the paint reads without the panels (the panels do the real lighting)
    C.add_area('fill', (2, -9, 8), (0, -19, 3), 14.0, 420, (1.0, 0.88, 0.74), size_y=10.0)


def level_cam(loc, lens, shift_y=0.0, yaw=0.0):
    C.add_camera(loc, (loc[0], loc[1] - 10, loc[2]), lens)
    cam = bpy.data.objects['cam']
    cam.rotation_euler = (math.pi / 2, 0, math.pi + yaw)       # level, looking down -Y (yaw turns toward -X for yaw > 0)
    cam.data.shift_y = shift_y
    bpy.context.scene.camera = cam
    bpy.context.view_layer.update()


C.reset_scene()
M, parts = RB.build_all()
parts['_dark'] = M['stone']
if want('bays') or want('foot'):
    hide_sources({k: v for k, v in parts.items() if k != '_dark'})
    dim_stage(parts)
    two_bays({k: v for k, v in parts.items() if k != '_dark'})
    if want('bays'):
        # eye level 1.7 m, 5 m from the wall, level camera with lens shift so the verticals stay vertical
        level_cam((1.7, -R_WALL + 5.0, 1.7), 14.0, shift_y=0.185, yaw=math.radians(-18))
        S.shot(p('bays'))
    if want('foot'):
        cam = bpy.data.objects['cam']
        cam.data.shift_y = 0.0
        cam.rotation_euler = (math.radians(74), 0, math.pi)
        cam.location = (0.0, -R_WALL + 2.1, 1.2)
        cam.data.lens = 28
        bpy.context.view_layer.update()
        S.shot(p('foot'))

if want('side') or want('bench'):
    C.reset_scene()
    M, parts = RB.build_all()
    hide_sources(parts)
    S.studio(samples, W, H)
    S.quad('floor', (80, 80), (0, 0, 0), mat=K.stone('floor', 'metroStonePale', tag='stone_pale', tile=3.7, slab=(1.2, 1.2), joint=0.004, bond=0.5, gloss=0.30))
    if want('side'):
        # profile: A and B side by side in the room axis, the wall as a thin plane at x = 0; look along the wall (tangent) from far
        wallp = S.quad('wallp', (0.02, 14), (-0.012, 0, 4.0), (math.pi / 2, 0, math.pi / 2), mat=K.white_paint())
        wallp2 = S.quad('wallp2', (0.02, 14), (1.788, 0, 4.0), (math.pi / 2, 0, math.pi / 2), mat=K.white_paint())
        ra = instance('rib:a', parts, 'ribA', (0, -2.0, 0), 0)
        rb = instance('rib:b', parts, 'ribB', (1.8, 2.0, 0), 0)
        # orthographic view along -Y... rib local +X (into the room) is world +X here
        S.aim(Vector((3.0, -22.0, 4.0)), Vector((3.0, 0, 4.0)), 30)
        cam = bpy.data.objects['cam']
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = 9.5
        cam.location = (1.4, -22.0, 4.0)
        cam.rotation_euler = (math.pi / 2, 0, 0)
        bpy.context.view_layer.update()
        S.shot(p('side'))
        cam.data.type = 'PERSP'
        for o in (wallp, wallp2, ra, rb):
            o.hide_render = True
            for c in getattr(o, 'children', []):
                c.hide_render = True
    if want('bench'):
        bp = instance('bench:south', parts, 'bench', (0, -BN.BENCH['r'], 0), 0) if 'bench:south' in parts else None
        if bp is None:
            Mb, bparts = BN.build_all()
            for root, objs in bparts.values():
                root.location = (0, -BN.BENCH['r'], 0)
            hide = False
        S.aim(S.orbit(38, 19, 6.6, (0, 0, 0.3)), Vector((0, 0, 0.4)), 50)
        S.shot(p('bench'))
C.log('renders done')
