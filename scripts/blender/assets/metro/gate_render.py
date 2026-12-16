"""Studio renders of the gate family (turntable, validator close-up, totem, lane) on a metroStonePale floor.
Blender -b --factory-startup --python scripts/blender/assets/metro/gate_render.py -- --out shots/threshold-v2/gate [--samples 160] [--only name,name]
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
import gate as GT  # noqa: E402

out = C.out_dir()
samples = int(C.arg_value('--samples', 160))
only = (C.arg_value('--only') or '').split(',')
want = lambda n: only == [''] or n in only

C.reset_scene()
M, parts = GT.build_all()
K.preview_rig(target=(0, 0, 0.6), size=1.0, samples=samples, w=int(C.arg_value('--w', 1500)), h=int(C.arg_value('--h', 1000)))
# darker gradient dome than the kit default: brushed steel and black glass need contrast to reflect
K._studio_world(top=(0.20, 0.21, 0.23), horizon=(0.36, 0.36, 0.36), ground=(0.08, 0.08, 0.08), strength=1.0)
# camera rays see a bright seamless grey backdrop; reflection/diffuse rays see the contrasty dome above (steel and glass need contrast)
_nt = bpy.context.scene.world.node_tree
_bg = next(n for n in _nt.nodes if n.type == 'BACKGROUND')
_src = _bg.inputs['Color'].links[0].from_socket
_lp = _nt.nodes.new('ShaderNodeLightPath')
_mx = _nt.nodes.new('ShaderNodeMix')
_mx.data_type = 'RGBA'
_mx.inputs['B'].default_value = (0.80, 0.80, 0.79, 1)
_nt.links.new(_lp.outputs['Is Camera Ray'], _mx.inputs['Factor'])
_nt.links.new(_src, _mx.inputs['A'])
_nt.links.new(_mx.outputs['Result'], _bg.inputs['Color'])
bpy.context.scene.view_settings.exposure = -0.8
for lt in ('key', 'rim', 'fill'):
    bpy.data.objects[lt].data.energy *= 0.9
    bpy.data.objects[lt].data.color = (1, 1, 1)

# stone floor + overhead strips so polish and steel have something to reflect
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=16.0)
me = C.mesh_from_bmesh(bm, 'floor', smooth=False)
fl = bpy.data.objects.new('floor', me)
C.link(fl)
me.materials.append(K.stone('floor', 'metroStonePale', tag='stone_pale', tile=3.7, slab=(1.2, 1.2), joint=0.004, bond=0.5, gloss=0.32))
em = K.emitter('strip', (1.0, 0.95, 0.88), 9.0, tag='metroOpal')
for i, (x, y) in enumerate(((-1.2, 0), (1.6, 0), (0.2, -2.6), (0.2, 2.6))):
    b = bmesh.new()
    bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=1.0)
    bmesh.ops.scale(b, vec=(0.25 if i < 2 else 2.8, 2.8 if i < 2 else 0.25, 1.0), verts=b.verts)
    m = C.mesh_from_bmesh(b, f'strip{i}', smooth=False)
    o = bpy.data.objects.new(f'strip{i}', m)
    C.link(o)
    o.location = (x, y, 3.3)
    o.rotation_euler = (math.pi, 0, 0)
    m.materials.append(em)

# tall softboxes either side + a dark flag behind give the steel a gradient to reflect
sb = K.emitter('softbox', (1.0, 0.98, 0.95), 3.0, tag='metroOpal')
for i, (x, y, rz, w) in enumerate(((-3.4, -0.6, math.pi / 2, 2.4), (3.6, 1.0, -math.pi / 2, 2.0))):
    b = bmesh.new()
    bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=1.0)
    bmesh.ops.scale(b, vec=(w, 2.4, 1.0), verts=b.verts)
    m = C.mesh_from_bmesh(b, f'sbox{i}', smooth=False)
    o = bpy.data.objects.new(f'sbox{i}', m)
    C.link(o)
    o.location = (x, y, 1.3)
    o.rotation_euler = (0, rz, 0)
    m.materials.append(sb)
    o.visible_camera = False
# tall vertical strip lights around the set: crisp highlight lines on the convex steel flanks
st_m = K.emitter('strip_v', (1.0, 1.0, 1.0), 12.0, tag='metroOpal')
for i, (x, y, rz) in enumerate(((-2.2, -3.0, 0.5), (2.4, -2.8, -0.6), (-3.0, 1.8, 1.2), (3.0, 2.0, -1.2))):
    b = bmesh.new()
    bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=1.0)
    bmesh.ops.scale(b, vec=(0.22, 2.6, 1.0), verts=b.verts)
    bmesh.ops.rotate(b, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(math.pi / 2, 3, 'X'), verts=b.verts)
    m = C.mesh_from_bmesh(b, f'vstrip{i}', smooth=False)
    o = bpy.data.objects.new(f'vstrip{i}', m)
    C.link(o)
    o.location = (x, y, 1.4)
    o.rotation_euler = (0, 0, rz)
    m.materials.append(st_m)
    o.visible_camera = False

# dark flags in the flank-reflection zone give the steel its tonal range
fm = bpy.data.materials.new('flag')
fm.use_nodes = True
next(n for n in fm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (0.01, 0.01, 0.012, 1)
for i, (x, y, rz) in enumerate(((1.0, -4.2, 0.0), (-4.0, -2.0, 0.9), (-1.0, 4.2, 0.0))):
    b = bmesh.new()
    bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=1.0)
    bmesh.ops.scale(b, vec=(2.2, 2.6, 1.0), verts=b.verts)
    bmesh.ops.rotate(b, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(math.pi / 2, 3, 'X'), verts=b.verts)
    m = C.mesh_from_bmesh(b, f'flag{i}', smooth=False)
    o = bpy.data.objects.new(f'flag{i}', m)
    C.link(o)
    o.location = (x, y, 1.3)
    o.rotation_euler = (0, 0, rz)
    m.materials.append(fm)
    o.visible_camera = False

cab_root, cab = parts['gate:cabinet']
lf_root, lf = parts['gate:leaf']
lw_root, lw = parts['gate:leaf_wide']
tt_root, tt = parts['gate:totem']
for r, _ in parts.values():
    r.hide_render = True
    r.hide_viewport = True
allm = [o for _, objs in parts.values() for o in objs]


def show(*roots, hide_others=True):
    keep = set()
    for r in roots:
        keep.add(r)
        keep.update(r.children)
    for r, objs in parts.values():
        for o in [r] + list(objs):
            o.hide_render = o not in keep


def aim(loc, tgt, lens):
    if 'cam' in bpy.data.objects:
        cam = bpy.data.objects['cam']
        cam.location = loc
        C.look_at(cam, tgt)
        cam.data.lens = lens
        bpy.context.scene.camera = cam
    else:
        C.add_camera(loc, tgt, lens)
    bpy.context.view_layer.update()


def shot(name):
    C.render_still(os.path.join(out, name + '.png'))


def orbit(az_deg, el_deg, dist, tgt):
    a, e = math.radians(az_deg), math.radians(el_deg)
    return Vector(tgt) + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist


# ---- cabinet turntable: four views from the unpaid side clockwise
show(cab_root)
for k, az in enumerate((-40, 40, 140, 220)):
    if want(f'cabinet_{k}'):
        aim(orbit(az, 16, 3.3, (0, 0, 0.5)), (0, 0, 0.5), 50)
        shot(f'cabinet_{k}')
# validator end close-up (unpaid end = -X)
if want('validator'):
    aim(Vector((-1.15, -0.62, 1.35)), Vector((-0.55, 0, 0.99)), 50)
    shot('validator')
if want('side_low'):
    aim(Vector((0.3, -2.4, 0.5)), Vector((0.0, 0, 0.5)), 60)
    shot('side_low')
if want('top'):
    aim(Vector((-1.7, -1.5, 2.2)), Vector((-0.3, 0, 0.95)), 45)
    shot('top')

# ---- totem: two views (face + back) with a preview-only frosted face lit behind the canvas plane
T = GT.TOTEM
show(tt_root)
pm = K.emitter('face_preview', (0.95, 0.96, 0.98), 1.6, tag='metroOpal')
for sgn in (1, -1):
    b = bmesh.new()
    bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=0.5)
    bmesh.ops.scale(b, vec=(T['faceWidth'], T['faceY1'] - T['faceY0'], 1), verts=b.verts)
    bmesh.ops.rotate(b, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(math.pi / 2, 3, 'X'), verts=b.verts)
    if sgn < 0:
        bmesh.ops.rotate(b, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(math.pi, 3, 'Z'), verts=b.verts)
    m = C.mesh_from_bmesh(b, f'facep{sgn}', smooth=False)
    o = bpy.data.objects.new(f'facep{sgn}', m)
    C.link(o)
    o.location = (0, sgn * 0.0205, (T['faceY0'] + T['faceY1']) / 2)
    m.materials.append(pm)
    o['tt_preview'] = 1
for k, az in enumerate((-30, 150)):
    if want(f'totem_{k}'):
        aim(orbit(az, 6, 6.2, (0, 0, 1.2)), (0, 0, 1.2), 40)
        shot(f'totem_{k}')
if want('totem_detail'):
    aim(orbit(-35, 12, 1.6, (0.1, 0, 1.05)), (0.1, 0, 1.05), 50)
    shot('totem_detail')
for o in list(bpy.data.objects):
    if o.get('tt_preview'):
        o.hide_render = True

# ---- lane: two cabinets 1.1 m apart, both leaves closed, eye level 1.7 m
S = GT.SPEED_GATES
lane = S['laneClear']
y_c = (lane + S['cabinetThickness']) / 2
hinge_y = lane / 2 - GT.G['hinge_off']
for r, _ in parts.values():
    r.hide_render = True
for o in allm:
    o.hide_render = True


def inst(src_root, src_objs, name, loc, rz=0.0, sy=1.0):
    r = bpy.data.objects.new(name, None)
    C.link(r)
    r.location = loc
    r.rotation_euler = (0, 0, rz)
    r.scale = (1, sy, 1)
    for o in src_objs:
        c = bpy.data.objects.new(name + ':' + o.name.split(':')[-1], o.data)
        C.link(c, r)
    return r


LIFT = 0.0   # leaf origin height (glass 0.02..1.35); the runtime may lift it 40 mm


HINGE_X = -S['cabinetLength'] / 2 + 0.55 * S['cabinetLength']   # closed leaf sits at 0.55 of the cabinet length from the unpaid end


def lane_set(lane_w, L_root, L_objs, open_, ox=0.0):
    hy = lane_w / 2 - GT.G['hinge_off']
    yc = (lane_w + S['cabinetThickness']) / 2
    hx = ox + HINGE_X
    made = [inst(cab_root, cab, 'cabA', (ox, -yc, 0)), inst(cab_root, cab, 'cabB', (ox, yc, 0))]
    if open_:
        made += [inst(L_root, L_objs, 'leafA', (hx, -hy, LIFT), rz=math.pi / 2, sy=-1.0),
                 inst(L_root, L_objs, 'leafB', (hx, hy, LIFT), rz=-math.pi / 2)]
    else:
        made += [inst(L_root, L_objs, 'leafA', (hx, -hy, LIFT), sy=-1.0), inst(L_root, L_objs, 'leafB', (hx, hy, LIFT))]
    return made


def clear(made):
    for r in made:
        for c in list(r.children):
            bpy.data.objects.remove(c)
        bpy.data.objects.remove(r)


def lane_shot(name, lane_w, L_root, L_objs, open_):
    made = lane_set(lane_w, L_root, L_objs, open_)
    aim(Vector((-3.0, -2.2, 1.7)), Vector((0.0, 0, 0.85)), 38)
    shot(name)
    clear(made)


if want('lane'):
    lane_shot('lane', lane, lf_root, lf, False)
if want('lane_open'):
    lane_shot('lane_open', lane, lf_root, lf, True)
if want('lane_wide'):
    lane_shot('lane_wide', S['wideLaneClear'], lw_root, lw, False)
if want('top_ortho'):
    made = lane_set(lane, lf_root, lf, False, -1.1) + lane_set(lane, lf_root, lf, True, 1.1)
    aim(Vector((0, 0, 3.0)), Vector((0, 0, 0)), 50)
    cam = bpy.data.objects['cam']
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 4.8
    cam.rotation_euler = (0, 0, 0)    # looking straight down -Z, +X right, +Y up
    shot('top_ortho')
    clear(made)
C.log('renders done')
