"""Shared helpers for the headless Blender asset scripts (Flagship phase 0).

Run through Blender, e.g.:
    Blender -b --factory-startup --python scripts/blender/assets/sofa.py -- --out build/flagship/assets
Only bpy / bmesh / mathutils / numpy (bundled) and the stdlib are used.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

TEX_ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'textures'))


# ---------------------------------------------------------------- args / scene

def script_args():
    argv = sys.argv
    return argv[argv.index('--') + 1:] if '--' in argv else []


def arg_value(name, default=None):
    a = script_args()
    for i, v in enumerate(a):
        if v == name and i + 1 < len(a):
            return a[i + 1]
        if v.startswith(name + '='):
            return v.split('=', 1)[1]
    return default


def out_dir():
    d = os.path.abspath(arg_value('--out', 'build/flagship/assets'))
    os.makedirs(d, exist_ok=True)
    return d


def remove_outputs(directory, names):
    """Delete expected outputs up front so a stale file can never stand in for a failed run."""
    for n in names:
        f = os.path.join(directory, n)
        if os.path.isfile(f):
            os.remove(f)


def has_flag(name):
    return name in script_args()


def reset_scene():
    """Factory-empty scene, metric units, Z up."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = 'METRIC'
    s.unit_settings.scale_length = 1.0
    s.unit_settings.length_unit = 'METERS'
    return s


def log(msg):
    print(f'[asset] {msg}', flush=True)


# ---------------------------------------------------------------- mesh helpers

def tri_count(objs):
    """Triangles of the evaluated (modifiers applied) meshes."""
    dg = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in objs:
        if o.type != 'MESH':
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        total += len(me.loop_triangles)
        ev.to_mesh_clear()
    return total


def vert_count(objs):
    return sum(len(o.data.vertices) for o in objs if o.type == 'MESH')


def report_tris(name, objs, limit):
    t = tri_count(objs)
    print(f'TRIS {name} {t}', flush=True)
    log(f'{name}: {t} triangles, {vert_count(objs)} vertices (limit {limit})')
    if t > limit:
        raise SystemExit(f'{name}: {t} triangles exceeds limit {limit}')
    return t


def mesh_from_bmesh(bm, name, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    me.update()
    return me


def link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


# ---------------------------------------------------------------- materials

def principled(mat):
    mat.use_nodes = True
    return next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def set_in(node, name, value):
    node.inputs[name].default_value = value


def plain_material(name, base, rough=0.8, mat_tag=None, metal=0.0):
    m = bpy.data.materials.new(name)
    b = principled(m)
    set_in(b, 'Base Color', (*base, 1.0))
    set_in(b, 'Roughness', rough)
    set_in(b, 'Metallic', metal)
    if mat_tag:
        m['mat'] = mat_tag
    return m


def load_image(path, colorspace='sRGB'):
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def tex_node(nt, image, colorspace='sRGB', mapping=None):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = image
    image.colorspace_settings.name = colorspace
    t.interpolation = 'Linear'
    return t


# ---------------------------------------------------------------- export

def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def export_glb(path, objs, vertex_colors=False, images=True):
    """Binary glTF, +Y up, extras on, modifiers applied. `objs` must include parent empties."""
    select_only(objs)
    kw = dict(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_extras=True,
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_image_format='AUTO' if images else 'NONE',
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_attributes=False,
    )
    kw['export_vertex_color'] = 'ACTIVE' if vertex_colors else 'NONE'
    bpy.ops.export_scene.gltf(**kw)
    log(f'exported {path} ({os.path.getsize(path) / 1024:.0f} KB)')


# ---------------------------------------------------------------- preview render

def setup_cycles(samples=96, w=1200, h=900):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    cy = s.cycles
    cy.samples = samples
    cy.use_denoising = True
    try:
        cy.denoiser = 'OPENIMAGEDENOISE'
    except TypeError:
        pass
    cy.max_bounces = 8
    cy.diffuse_bounces = 4
    cy.glossy_bounces = 3
    cy.transmission_bounces = 4
    cy.transparent_max_bounces = 12
    cy.sample_clamp_indirect = 8.0
    used = 'CPU'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        gpu = False
        for d in prefs.devices:
            d.use = d.type in ('METAL',)
            gpu = gpu or d.use
        if gpu:
            cy.device = 'GPU'
            used = 'Metal GPU'
    except Exception as e:  # noqa: BLE001 - fall back to CPU
        log(f'GPU unavailable ({e}); using CPU')
    s.render.resolution_x = w
    s.render.resolution_y = h
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGB'
    s.render.film_transparent = False
    for tr, look in (('AgX', 'AgX - Medium High Contrast'), ('Filmic', 'Medium High Contrast'), ('Standard', 'None')):
        try:
            s.view_settings.view_transform = tr
            try:
                s.view_settings.look = look
            except TypeError:
                pass
            break
        except TypeError:
            continue
    s.view_settings.exposure = 0.0
    log(f'render device: {used}, view transform {s.view_settings.view_transform} / {s.view_settings.look}')
    return s


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def add_camera(loc, target, lens=50.0, name='cam'):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.sensor_width = 36
    cd.clip_start = 0.05
    cd.clip_end = 200
    c = bpy.data.objects.new(name, cd)
    link(c)
    c.location = loc
    look_at(c, target)
    bpy.context.scene.camera = c
    return c


def add_area(name, loc, target, size, energy, color=(1, 1, 1), shape='RECTANGLE', size_y=None):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = shape
    ld.size = size
    if shape == 'RECTANGLE':
        ld.size_y = size_y or size
    ld.energy = energy
    ld.color = color
    o = bpy.data.objects.new(name, ld)
    link(o)
    o.location = loc
    look_at(o, target)
    return o


def add_sun(name, rot_deg, energy, color=(1, 1, 1), angle_deg=2.0):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = energy
    ld.color = color
    ld.angle = math.radians(angle_deg)
    o = bpy.data.objects.new(name, ld)
    link(o)
    o.rotation_euler = [math.radians(a) for a in rot_deg]
    return o


def set_world(color, strength=1.0):
    w = bpy.data.worlds.new('studio')
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (*color, 1.0)
    bg.inputs['Strength'].default_value = strength
    bpy.context.scene.world = w
    return w


def add_cyclorama(color=(0.55, 0.51, 0.47), back=6.0, radius=4.0, width=60.0, height=16.0, front=30.0, rough=0.85):
    """Seamless studio sweep: floor at z=0 curving up into a back wall at y=+back (+radius)."""
    import bmesh
    prof = [(-front, 0.0), (back, 0.0)]
    n = 14
    for i in range(1, n + 1):
        a = (math.pi / 2) * i / n
        prof.append((back + radius * math.sin(a), radius - radius * math.cos(a)))
    prof.append((back + radius, height))
    bm = bmesh.new()
    rows = []
    for (y, z) in prof:
        rows.append([bm.verts.new((-width / 2, y, z)), bm.verts.new((width / 2, y, z))])
    for i in range(len(rows) - 1):
        bm.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('cyc')
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new('cyc', me)
    link(o)
    me.materials.append(plain_material('cyc', color, rough=rough))
    return o


def render_still(path):
    s = bpy.context.scene
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    log(f'preview {path}')
