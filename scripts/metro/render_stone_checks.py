"""Pale-stone verification renders: 16 m tiling check and pale/dark band check; also prints arm-map mean roughness.
Blender -b --factory-startup --python scripts/metro/render_stone_checks.py -- --out shots/threshold-v2/stones --mode tiling|band
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender'))
import bmesh  # noqa: E402
import bpy  # noqa: E402

import common as C  # noqa: E402
import metro_kit as K  # noqa: E402

mode = C.arg_value('--mode', 'tiling')
out = C.out_dir()
C.reset_scene()
for s in ('metroStonePale', 'metroStonePale'):
    print('MEANROUGH', s, K._mean_green(os.path.join(C.TEX_ROOT, s, 'arm.jpg')))


def quad(name, cx, cy, hx, hy, mat, z=0.0):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1.0)
    bmesh.ops.scale(bm, vec=(hx, hy, 1.0), verts=bm.verts)
    me = C.mesh_from_bmesh(bm, name, smooth=False)
    o = bpy.data.objects.new(name, me)
    C.link(o)
    o.location = (cx, cy, z)
    me.materials.append(mat)
    return o


if mode == 'tiling':
    K.preview_rig(target=(0, 6, 0.3), size=2.0, samples=192)
    quad('floor', 0, 0, 8.0, 8.0, K.stone('pale', 'metroStonePale', tile=3.7, slab=None, gloss=0.15, lowfreq=float(C.arg_value('--lowfreq', 0))))
    em = K.emitter('strip', (1.0, 0.93, 0.82), 14.0)
    for i, y in enumerate(range(-6, 10, 4)):
        quad(f'strip{i}', 0, y, 1.3, 0.09, em, 4.0).rotation_euler = (3.14159, 0, 0)
    C.add_camera((0, -8.0, 1.7), (0, 8.0, 0.55), lens=28.0)
    C.render_still(os.path.join(out, C.arg_value('--name', 'pale-tiling-16m.png')))
else:
    K.preview_rig(target=(0, 1.5, 0.3), size=1.0, samples=192)
    quad('field', 0, 0, 3.0, 3.0, K.stone('pale', 'metroStonePale', tile=3.7, slab=None, gloss=0.15, lowfreq=0.2))
    quad('band', 0, 0.8, 3.0, 0.25, K.stone('dark', 'metroStonePale', tile=3.7, slab=None, gloss=0.22, tag='stone_dark', tint=(0.0235, 0.0215, 0.020), desat=0.1, lowfreq=0.2), z=0.001)
    em = K.emitter('strip', (1.0, 0.93, 0.82), 14.0)
    for i, y in enumerate((-1.0, 1.5, 4.0)):
        quad(f'strip{i}', 0, y, 1.3, 0.09, em, 3.6).rotation_euler = (3.14159, 0, 0)
    C.add_camera((0.0, -3.0, 1.7), (0.0, 3.0, 0.15), lens=32.0)
    C.render_still(os.path.join(out, 'pale-dark-band.png'))
