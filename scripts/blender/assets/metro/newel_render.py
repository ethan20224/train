"""Studio renders of the escalator newel (3/4, side, joint + comb close-up, and the joint next to a code-like handrail stub).
Blender -b --factory-startup --python scripts/blender/assets/metro/newel_render.py -- --out shots/threshold-v2/newel [--samples 64] [--w 1000 --h 750] [--only a,b]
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
import newel as NW  # noqa: E402

out = C.out_dir()
samples = int(C.arg_value('--samples', 64))
W, H = int(C.arg_value('--w', 1000)), int(C.arg_value('--h', 750))
only = (C.arg_value('--only') or '').split(',')
want = lambda n: only == [''] or n in only

C.reset_scene()
M, parts = NW.build_all()
S.studio(samples, W, H, plain=True)
V = NW.V

# landing floor: starts at the end plane (x = 0) so the steps' flat run shows below it
fl = S.quad('floor', (60, 40), (30.0, 0, 0), mat=K.stone('floor', 'metroStonePale', tag='stone_pale', tile=3.7, slab=(1.2, 1.2), joint=0.004, bond=0.5, gloss=0.30))
graphite = bpy.data.materials.new('graphite')
graphite.use_nodes = True
gb = next(n for n in graphite.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
gb.inputs['Base Color'].default_value = (0.03, 0.03, 0.034, 1)
gb.inputs['Roughness'].default_value = 0.5
S.box('steps', -1.3, -0.108, -V['stepHalfWidth'], V['stepHalfWidth'], -0.40, -0.004, graphite)

# code-like stub: balustrade deck, glass, steel rail profile, rubber ellipse (what escalators.ts builds today)
steel = K.satin_steel('stubSteel')
glass = K.clear_glass('stubGlass')
rubber = K.black_glass('stubRubber')
next(n for n in rubber.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Roughness'].default_value = 0.5
stub = []
glass_objs = []
for sg in (1, -1):
    y0, y1 = sorted((sg * V['skirtX'], sg * V['baseOuterX']))
    stub.append(S.box(f'deck{sg}', -1.3, NW.D['newelGap'], y0, y1, V['baseBottom'], V['baseTop'], steel, bevel=0.008))
    gy = sg * V['glassX']
    glass_objs.append(S.box(f'glass{sg}', -0.5, NW.D['glassOverrun'], gy - V['glassThickness'] / 2, gy + V['glassThickness'] / 2, V['baseTop'], V['glassTop'], glass))
    stub.append(S.box(f'rail{sg}', -1.3, NW.D['railOverrun'], gy - V['railProfileHalf'], gy + V['railProfileHalf'], V['railProfileBottom'], V['railProfileTop'], steel, bevel=0.002))
    # rubber: 12-sided ellipse extruded along X, as the code builds it
    b = bmesh.new()
    rows = []
    for x in (-1.3, NW.D['railOverrun']):
        rows.append([b.verts.new((x, gy + V['rubberHalfW'] * math.cos(2 * math.pi * k / 12), V['rubberCentreV'] + V['rubberHalfH'] * math.sin(2 * math.pi * k / 12))) for k in range(12)])
    for k in range(12):
        b.faces.new((rows[0][k], rows[0][(k + 1) % 12], rows[1][(k + 1) % 12], rows[1][k]))
    b.faces.new(rows[1])
    b.faces.new(rows[0][::-1])
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    me = C.mesh_from_bmesh(b, f'rubber{sg}', smooth=True)
    o = bpy.data.objects.new(f'rubber{sg}', me)
    C.link(o)
    me.materials.append(rubber)
    stub.append(o)


def stub_vis(on):
    for o in stub:
        o.hide_render = not on


p = lambda n: os.path.join(out, n + '.png')
stub_vis(False)
if want('a_three_quarter'):
    S.aim(Vector((1.9, -1.5, 1.2)), Vector((0.3, 0.3, 0.55)), 42)
    S.shot(p('a_three_quarter'))
if want('b_side'):
    for o in glass_objs:
        o.hide_render = True
    S.aim(Vector((0.3, -5.0, 0.62)), Vector((0.3, 0.0, 0.62)), 50)
    cam = bpy.data.objects['cam']
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 1.45
    cam.rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.view_layer.update()
    S.shot(p('b_side'))
    cam.data.type = 'PERSP'
    for o in glass_objs:
        o.hide_render = False
if want('c_inlet'):
    S.aim(Vector((0.95, 0.15, 0.5)), Vector((0.12, 0.62, 0.3)), 50)
    S.shot(p('c_inlet'))
if want('d_joint_stub'):
    stub_vis(True)
    glass_objs[1].hide_render = True
    S.aim(Vector((0.3, -2.3, 0.75)), Vector((0.3, -0.62, 0.62)), 38)
    S.shot(p('d_joint_stub'))
C.log('renders done')
