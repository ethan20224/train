"""Render one candidate stone set on a 6 x 6 m polished floor patch (eye height 1.7 m, grazing view).
Blender -b --factory-startup --python scripts/metro/render_stones.py -- --set cand-marble_01 --out shots/threshold-v2/stones [--samples 192]
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender'))
import bmesh  # noqa: E402
import bpy  # noqa: E402

import common as C  # noqa: E402
import metro_kit as K  # noqa: E402

tset = C.arg_value('--set')
out = C.out_dir()
samples = int(C.arg_value('--samples', 192))
tile = float(C.arg_value('--tile', 2.0))
slab = None if C.arg_value('--slab', '1') == '0' else (1.2, 1.2)

C.reset_scene()
K.preview_rig(target=(0, 1.5, 0.3), size=1.0, samples=samples, w=1280, h=800)

bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=3.0)
me = C.mesh_from_bmesh(bm, 'floor', smooth=False)
o = bpy.data.objects.new('floor', me)
C.link(o)
me.materials.append(K.stone('stone_' + tset, tset, tag=C.arg_value('--tag', 'stone_pale'), value=float(C.arg_value('--value', 1.0)), tile=tile, slab=slab, joint=0.004, bond=0.5))

# overhead emissive strips so the polish has something to reflect
em = K.emitter('strip', (1.0, 0.93, 0.82), 14.0)
for i, y in enumerate((-1.0, 1.5, 4.0)):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1.0)
    bmesh.ops.scale(bm, vec=(2.6, 0.18, 1.0), verts=bm.verts)
    me = C.mesh_from_bmesh(bm, f'strip{i}', smooth=False)
    s = bpy.data.objects.new(f'strip{i}', me)
    C.link(s)
    s.location = (0, y, 3.6)
    s.rotation_euler = (3.14159, 0, 0)
    me.materials.append(em)

C.add_camera((0.0, -3.0, 1.7), (0.0, 3.0, 0.15), lens=32.0)
C.render_still(os.path.join(out, tset + '.png'))
