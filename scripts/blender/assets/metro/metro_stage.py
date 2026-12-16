"""Shared preview stages for the Threshold v2 hero-object renders (newel, ribs, bench): bright studio on a metroStonePale floor.
Used by newel_render.py and rib_render.py; the gate renders keep their own inline stage."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import common as C  # noqa: E402
import metro_kit as K  # noqa: E402


def quad(name, size_xy, loc, rot=(0, 0, 0), mat=None, camera_visible=True):
    b = bmesh.new()
    bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=1.0)
    bmesh.ops.scale(b, vec=(size_xy[0], size_xy[1], 1.0), verts=b.verts)
    me = C.mesh_from_bmesh(b, name, smooth=False)
    o = bpy.data.objects.new(name, me)
    C.link(o)
    o.location = loc
    o.rotation_euler = rot
    if mat:
        me.materials.append(mat)
    o.visible_camera = camera_visible
    return o


def floor(size=40.0, gloss=0.25, tile=3.7):
    b = bmesh.new()
    bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=size)
    me = C.mesh_from_bmesh(b, 'floor', smooth=False)
    fl = bpy.data.objects.new('floor', me)
    C.link(fl)
    me.materials.append(K.stone('floor', 'metroStonePale', tag='stone_pale', tile=tile, slab=(1.2, 1.2), joint=0.004, bond=0.5, gloss=gloss))
    return fl


def studio(samples, w, h, exposure=-0.8, backdrop=(0.80, 0.80, 0.79), plain=False):
    """Bright seamless-grey backdrop for camera rays, contrasty dome for reflections, softboxes + flags (as gate_render)."""
    K.preview_rig(target=(0, 0, 0.6), size=1.0, samples=samples, w=w, h=h)
    K._studio_world(top=(0.20, 0.21, 0.23), horizon=(0.36, 0.36, 0.36), ground=(0.08, 0.08, 0.08), strength=1.0)
    nt = bpy.context.scene.world.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    src = bg.inputs['Color'].links[0].from_socket
    lp = nt.nodes.new('ShaderNodeLightPath')
    mx = nt.nodes.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    mx.inputs['B'].default_value = (*backdrop, 1)
    nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs['Factor'])
    nt.links.new(src, mx.inputs['A'])
    nt.links.new(mx.outputs['Result'], bg.inputs['Color'])
    bpy.context.scene.view_settings.exposure = exposure
    for lt in ('key', 'rim', 'fill'):
        bpy.data.objects[lt].data.energy *= 0.9
        bpy.data.objects[lt].data.color = (1, 1, 1)
    if plain:      # soft, even environment: no strips / boxes / flags, so glass reads as clean glass
        K._studio_world(top=(0.62, 0.62, 0.63), horizon=(0.55, 0.54, 0.52), ground=(0.30, 0.29, 0.28), strength=1.0)
        nt2 = bpy.context.scene.world.node_tree
        bg2 = next(n for n in nt2.nodes if n.type == 'BACKGROUND')
        s2 = bg2.inputs['Color'].links[0].from_socket
        lp2 = nt2.nodes.new('ShaderNodeLightPath')
        mx2 = nt2.nodes.new('ShaderNodeMix')
        mx2.data_type = 'RGBA'
        mx2.inputs['B'].default_value = (*backdrop, 1)
        nt2.links.new(lp2.outputs['Is Camera Ray'], mx2.inputs['Factor'])
        nt2.links.new(s2, mx2.inputs['A'])
        nt2.links.new(mx2.outputs['Result'], bg2.inputs['Color'])
        for lt in ('key', 'rim', 'fill'):
            bpy.data.objects[lt].data.energy *= 0.6
        return
    em = K.emitter('strip', (1.0, 0.95, 0.88), 9.0, tag='metroOpal')
    for i, (x, y) in enumerate(((-1.2, 0), (1.6, 0), (0.2, -2.6), (0.2, 2.6))):
        quad(f'strip{i}', (0.25 if i < 2 else 2.8, 2.8 if i < 2 else 0.25), (x, y, 3.3), (math.pi, 0, 0), em)
    sb = K.emitter('softbox', (1.0, 0.98, 0.95), 3.0, tag='metroOpal')
    for i, (x, y, rz, wd) in enumerate(((-3.4, -0.6, math.pi / 2, 2.4), (3.6, 1.0, -math.pi / 2, 2.0))):
        quad(f'sbox{i}', (wd, 2.4), (x, y, 1.3), (0, rz, 0), sb, camera_visible=False)
    sv = K.emitter('strip_v', (1.0, 1.0, 1.0), 12.0, tag='metroOpal')
    for i, (x, y, rz) in enumerate(((-2.2, -3.0, 0.5), (2.4, -2.8, -0.6), (-3.0, 1.8, 1.2), (3.0, 2.0, -1.2))):
        o = quad(f'vstrip{i}', (0.22, 2.6), (x, y, 1.4), (math.pi / 2, 0, rz), sv, camera_visible=False)
    fm = bpy.data.materials.new('flag')
    fm.use_nodes = True
    next(n for n in fm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (0.01, 0.01, 0.012, 1)
    for i, (x, y, rz) in enumerate(((1.0, -4.2, 0.0), (-4.0, -2.0, 0.9), (-1.0, 4.2, 0.0))):
        quad(f'flag{i}', (2.2, 2.6), (x, y, 1.3), (math.pi / 2, 0, rz), fm, camera_visible=False)


def aim(loc, tgt, lens=50.0):
    if 'cam' in bpy.data.objects:
        cam = bpy.data.objects['cam']
        cam.location = loc
        C.look_at(cam, tgt)
        cam.data.lens = lens
        bpy.context.scene.camera = cam
    else:
        C.add_camera(loc, tgt, lens)
    bpy.context.view_layer.update()


def shot(path):
    C.render_still(path)


def orbit(az_deg, el_deg, dist, tgt):
    a, e = math.radians(az_deg), math.radians(el_deg)
    return Vector(tgt) + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist


def box(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.0):
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1.0)
    for v in b.verts:
        v.co.x = x0 if v.co.x < 0 else x1
        v.co.y = y0 if v.co.y < 0 else y1
        v.co.z = z0 if v.co.z < 0 else z1
    if bevel:
        bmesh.ops.bevel(b, geom=list(b.edges), offset=bevel, segments=2, affect='EDGES')
    me = C.mesh_from_bmesh(b, name, smooth=True)
    o = bpy.data.objects.new(name, me)
    C.link(o)
    me.materials.append(mat)
    return o
