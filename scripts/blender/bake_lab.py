"""Headless Cycles bake of the Flagship lab room (phase 0 spike).

    Blender -b --factory-startup --python scripts/blender/bake_lab.py -- \
        --skeleton S.glb --context C.glb --anchors A.json --assets DIR --out DIR [--samples 256] [--atlas 2048]

Inputs : skeleton GLB (lab:* meshes, node extras `mat` + `bake`), context GLB (opaque station occluders, never baked),
         anchors JSON, sofa.glb / tree.glb in --assets.
Outputs: room.glb (TEXCOORD_1 = lightmap UVs for bake == 'lightmap' meshes, COLOR_0 irradiance for bake == 'vertex'),
         sofa.glb, tree.glb (COLOR_0 irradiance), lightmap.exr (half, denoised), lightmap-ldr.png, bake.json.

Light-only irradiance (Diffuse pass, Direct + Indirect, no Color) is baked: surface albedo never enters the result,
the runtime multiplies it back in. Coordinates: glTF import/export converts +Y up <-> Blender +Z up; anchors are in
three.js world space, so every anchor goes through bl() = (x, -z, y) first.
"""
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector

# ----------------------------------------------------------------------------------------------------- tunables
# LIGHT COLOURS AND STRENGTHS. Goal: the lab reads warm-neutral on screen with the runtime white balance near identity.
# Measured (per-light probes, `bake-lab.mjs --probe --lights=...`, per-material irradiance in bake.json):
#  - the first bake (3600 K-ish sun, aerosol-1.6 gold sky, 2700 K lamps AND cove at 45 W / 90 W) needed a runtime
#    correction of about [0.95, 2.6, 5.4];
#  - the room's own albedo bleed is strongly warm: even a grey-ish dome gives the plaster walls R/B 1.18, the sun R/B 2.6;
#  - the station's GoldenGradeEffect (after tone mapping, not ours to change) multiplies highlights by roughly
#    (1.27, 1, 0.64) in linear terms, so a cream wall on screen needs cool-neutral scene light on it.
# Hence: the dome is the physical clear sky (saturation 1, no desaturation, low aerosol), which measures cool-neutral on
# the plaster (R/B ~0.84), and it carries most of the light; sun, lamps and cove keep their nominal colour temperatures
# and are the warm accents (sun patches, lamp pools, cove wash).
# Sun colour: kelvin_linear() (blackbody fit, linear sRGB, max channel 1). Lamps and cove: Blender's light temperature.
SUN_KELVIN = 4500.0  # golden hour, warm but not deep orange
SUN_STRENGTH = 4.5  # W/m2 (Blender sun), art-directed golden hour, not photometric
SUN_ANGLE_DEG = 0.9
SKY_STRENGTH = 1.3
SKY_AEROSOL = 0.6  # the first bake's 1.6 pushed the low-sun dome to gold
SKY_AIR = 1.0
SKY_SATURATION = 1.0  # Hue/Saturation on the sky colour: 1 = the physical dome, 0 = grey
LAMP_KELVIN = 2700.0  # floor lamps: the warm pools
COVE_KELVIN = 3000.0
LAMP_WATTS = 16.0  # Blender watts (not lumens); first bake 45 W
LAMP_HEIGHT = 1.45  # light centre above the lamp anchor (anchors sit on the floor: these are floor lamps)
LAMP_RADIUS = 0.07
COVE_WATTS = 8.0  # per strip (13 m long, 5 cm wide), emits up into the recess; first bake 90 W (it tinted every wall and ceiling orange)
COVE_WIDTH = 0.05
CONTEXT_ALBEDO = 0.35  # context occluders: opaque grey diffuse
MARGIN_PX = 8  # gap between lightmap islands == bake extension
SHELL_DENSITY = 0.35  # linear texel-density factor for the exterior shell (seen from outside only)
SAMPLE_CLAMP_INDIRECT = 10.0
VERTEX_SAMPLE_FACTOR = 2  # vertex colours are not denoised, so they get more samples than the (denoised) atlas
IRR = 'irr'  # colour attribute name carrying baked irradiance


def log(msg):
    print(f'[bake] {msg}', flush=True)


def argv_after_dashes():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None, required=False):
    a = argv_after_dashes()
    for i, v in enumerate(a):
        if v == name and i + 1 < len(a):
            return a[i + 1]
    if required and default is None:
        raise SystemExit(f'missing required argument {name}')
    return default


def bl(p):
    """three.js (x, y, z) Y-up -> Blender Z-up (what the glTF importer does)."""
    return Vector((p[0], -p[2], p[1]))


# probe switch: `--lights sun,sky,lamps,cove` bakes only those groups (colour-balance analysis); default all
LIGHT_GROUPS = set((arg('--lights', 'sun,sky,lamps,cove') or '').split(','))


def kelvin_linear(k):
    """Blackbody colour temperature -> linear sRGB (Tanner Helland fit, normalised to a max channel of 1)."""
    t = k / 100.0
    r = 255.0 if t <= 66 else 329.698727446 * (t - 60) ** -0.1332047592
    g = 99.4708025861 * math.log(t) - 161.1195681661 if t <= 66 else 288.1221695283 * (t - 60) ** -0.0755148492
    b = 255.0 if t >= 66 else (0.0 if t <= 19 else 138.5177312231 * math.log(t - 10) - 305.0447927307)
    def lin(c):
        c = max(0.0, min(255.0, c)) / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    rgb = (lin(r), lin(g), lin(b))
    m = max(rgb)
    return tuple(c / m for c in rgb)


# ----------------------------------------------------------------------------------------------------- scene
def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def set_active(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def setup_device(scene):
    scene.render.engine = 'CYCLES'
    cy = scene.cycles
    prefs = bpy.context.preferences.addons['cycles'].preferences
    device = 'CPU'
    try:
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        used = [d for d in prefs.devices if d.type == 'METAL']
        for d in prefs.devices:
            d.use = d.type == 'METAL'
        if used:
            cy.device = 'GPU'
            device = 'Metal GPU (' + ', '.join(d.name for d in used) + ')'
    except Exception as e:  # noqa: BLE001
        log(f'Metal unavailable ({e}); falling back to CPU')
    if device == 'CPU':
        cy.device = 'CPU'
        log('WARNING: baking on CPU')
    log(f'cycles device: {device}')
    return device


def setup_cycles(scene, samples):
    cy = scene.cycles
    cy.samples = samples
    cy.use_adaptive_sampling = False
    cy.use_denoising = False  # the atlas is denoised afterwards in the compositor
    cy.max_bounces = 8
    cy.diffuse_bounces = 6
    cy.glossy_bounces = 2
    cy.transmission_bounces = 2
    cy.transparent_max_bounces = 16  # glass panes are transparent to light; allow many to pass through
    cy.sample_clamp_indirect = SAMPLE_CLAMP_INDIRECT
    cy.sample_clamp_direct = 0.0
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'


def build_world(scene, sun_dir_bl):
    w = bpy.data.worlds.new('sky')
    w.use_nodes = True
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'  # Blender 5 physical sky (the Nishita successor)
    sky.sun_disc = False  # the sun lamp supplies the direct sun, the sky only the dome
    sky.sun_elevation = math.asin(max(-1.0, min(1.0, sun_dir_bl.z)))
    sky.air_density = SKY_AIR
    sky.aerosol_density = SKY_AEROSOL
    sky.ozone_density = 1.0
    # Measured with a six-camera render of the sun disc (Blender 5.2.1): the sun sits at
    # (cos(el) sin(rot), cos(el) cos(rot), sin(el)), so rot = atan2(x, y). sky.sun_direction reads (0,0,1) in background mode.
    sky.sun_rotation = math.atan2(sun_dir_bl.x, sun_dir_bl.y)
    el = sky.sun_elevation
    got = (math.cos(el) * math.sin(sky.sun_rotation), math.cos(el) * math.cos(sky.sun_rotation), math.sin(el))
    if (Vector(got) - sun_dir_bl).length > 1e-4:
        raise SystemExit(f'sky sun direction {got} != {tuple(sun_dir_bl)}')
    log(f'sky sun elevation {math.degrees(el):.1f} deg, rotation {math.degrees(sky.sun_rotation):.1f} deg')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = SKY_STRENGTH if 'sky' in LIGHT_GROUPS else 0.0
    out = nt.nodes.new('ShaderNodeOutputWorld')
    hs = nt.nodes.new('ShaderNodeHueSaturation')  # pull the dome toward neutral
    hs.inputs['Saturation'].default_value = SKY_SATURATION
    nt.links.new(sky.outputs['Color'], hs.inputs['Color'])
    nt.links.new(hs.outputs['Color'], bg.inputs['Color'])
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    scene.world = w


def kelvin_light(ld, kelvin):
    ld.use_temperature = True
    ld.temperature = kelvin


def add_light(name, ld, loc, rot=None):
    o = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    if rot is not None:
        o.rotation_euler = rot
    return o


def build_lights(anchors):
    sun_bl = bl(anchors['sunDirection']).normalized()
    ld = bpy.data.lights.new('sun', 'SUN')
    ld.energy = SUN_STRENGTH
    ld.color = kelvin_linear(SUN_KELVIN)
    if 'sun' not in LIGHT_GROUPS:
        ld.energy = 0.0
    ld.angle = math.radians(SUN_ANGLE_DEG)
    # a sun lamp shines along its local -Z; sunDirection points TOWARD the sun, so local +Z = sun_bl
    q = Vector((0, 0, 1)).rotation_difference(sun_bl)
    o = add_light('sun', ld, (0, 0, 0))
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = q
    for i, p in enumerate(anchors['lamps']):
        ld = bpy.data.lights.new(f'lamp{i}', 'POINT')
        ld.energy = LAMP_WATTS
        ld.shadow_soft_size = LAMP_RADIUS
        kelvin_light(ld, LAMP_KELVIN)
        if 'lamps' not in LIGHT_GROUPS:
            ld.energy = 0.0
        c = bl(p)
        add_light(f'lamp{i}', ld, (c.x, c.y, c.z + LAMP_HEIGHT))
    for i, (a, b) in enumerate(anchors['cove']):
        pa, pb = bl(a), bl(b)
        mid = (pa + pb) / 2
        length = (pb - pa).length
        ld = bpy.data.lights.new(f'cove{i}', 'AREA')
        ld.shape = 'RECTANGLE'
        ld.size = COVE_WIDTH
        ld.size_y = length
        ld.energy = COVE_WATTS
        ld.spread = math.radians(180)
        kelvin_light(ld, COVE_KELVIN)
        if 'cove' not in LIGHT_GROUPS:
            ld.energy = 0.0
        # strips run along Blender Y (three z); rotate X by pi so the emitting side faces up into the recess
        add_light(f'cove{i}', ld, mid, (math.pi, 0, 0))
        if abs(pb.x - pa.x) > 1e-3:
            raise SystemExit('cove strip is not parallel to the lab axis; the area light orientation needs generalising')


# ----------------------------------------------------------------------------------------------------- materials
def principled(mat):
    return next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)


def camera_ray_node(nt):
    lp = nt.nodes.new('ShaderNodeLightPath')
    return lp.outputs['Is Camera Ray']


def bake_material(orig, bake_image=None):
    """Bounce-light stand-in for a library material: albedo kept, metal and transmission removed (a diffuse bake of a
    metal would be black), alpha cutouts opaque to the bake's own primary ray (but still cut shadows)."""
    m = orig.copy()
    m.name = f'bakemat:{orig.name}'
    m.use_nodes = True
    nt = m.node_tree
    pb = principled(m)
    if pb is None:
        raise SystemExit(f'material {orig.name} has no Principled BSDF')
    if orig.name == 'glass':
        for n in list(nt.nodes):
            if n.type != 'OUTPUT_MATERIAL':
                nt.nodes.remove(n)
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        tr = nt.nodes.new('ShaderNodeBsdfTransparent')
        df = nt.nodes.new('ShaderNodeBsdfDiffuse')
        df.inputs['Color'].default_value = (0.8, 0.8, 0.8, 1.0)
        mix = nt.nodes.new('ShaderNodeMixShader')
        # Primary (bake) ray sees a diffuse surface to write irradiance into; every shadow / bounce ray sees clear glass.
        nt.links.new(camera_ray_node(nt), mix.inputs['Fac'])
        nt.links.new(tr.outputs['BSDF'], mix.inputs[1])
        nt.links.new(df.outputs['BSDF'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    else:
        pb.inputs['Metallic'].default_value = 0.0
        if 'Transmission Weight' in pb.inputs:
            pb.inputs['Transmission Weight'].default_value = 0.0
        al = pb.inputs['Alpha']
        if al.is_linked:
            src = al.links[0].from_socket
            mx = nt.nodes.new('ShaderNodeMath')
            mx.operation = 'MAXIMUM'
            nt.links.new(src, mx.inputs[0])
            nt.links.new(camera_ray_node(nt), mx.inputs[1])
            nt.links.new(mx.outputs['Value'], al)
    if bake_image is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = bake_image
        tex.interpolation = 'Closest'
        nt.nodes.active = tex
        for n in nt.nodes:
            n.select = n == tex
    return m


def grey_material():
    m = bpy.data.materials.new('context-grey')
    m.use_nodes = True
    pb = principled(m)
    pb.inputs['Base Color'].default_value = (CONTEXT_ALBEDO, CONTEXT_ALBEDO, CONTEXT_ALBEDO, 1.0)
    pb.inputs['Roughness'].default_value = 1.0
    pb.inputs['Metallic'].default_value = 0.0
    return m


def swap_materials(objs, make):
    """Gives each object bake-time clones of its slot materials; returns {obj: [original materials]} for restoring."""
    saved = {}
    for o in objs:
        saved[o] = [s.material for s in o.material_slots]
        for s in o.material_slots:
            s.material = make(s.material)
    return saved


def restore_materials(saved):
    for o, mats in saved.items():
        for s, m in zip(o.material_slots, mats):
            s.material = m


# ----------------------------------------------------------------------------------------------------- UVs
def weld(objs, dist=1e-4):
    """three.js exports one private vertex set per polygon, so no two faces share an edge and Smart UV would make every
    face its own island. Welding by position (loop data such as normals and UVs stays per corner) lets coplanar and
    gently curved neighbours unwrap together. Polygon and triangle counts must not change."""
    for o in objs:
        before = len(o.data.polygons)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
        bm.to_mesh(o.data)
        bm.free()
        o.data.update()
        if len(o.data.polygons) != before:
            raise SystemExit(f'{o.name}: welding changed the polygon count {before} -> {len(o.data.polygons)}')


def unwrap_lightmap(objs, atlas):
    """One shared atlas: add UV map 'lightmap', Smart UV islands at real-world scale (so texel density is uniform), the
    exterior shell scaled down, then one pack across every object with an island gap of MARGIN_PX at atlas size.

    (Blender's Lightmap Pack operator was tried first: with several objects selected it packs each object into its own
    0-1 space instead of one shared atlas, and gives every face an equal cell regardless of area.)"""
    for o in objs:
        uvl = o.data.uv_layers
        if 'lightmap' in uvl:
            uvl.remove(uvl['lightmap'])
        lm = uvl.new(name='lightmap')
        uvl.active = lm
    set_active(objs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        if o.name == 'lab:shell':
            for l in o.data.uv_layers['lightmap'].data:
                l.uv = (l.uv[0] * SHELL_DENSITY, l.uv[1] * SHELL_DENSITY)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=MARGIN_PX / atlas, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers['lightmap']
        o.data.uv_layers.active_index = list(o.data.uv_layers.keys()).index('lightmap')
    # glTF export order: keep the original map first (TEXCOORD_0) and lightmap second (TEXCOORD_1)
    for o in objs:
        names = list(o.data.uv_layers.keys())
        if names != ['UVMap', 'lightmap']:
            raise SystemExit(f'{o.name}: unexpected UV layers {names}')


def uv_report(objs, atlas):
    tot_uv = tot_w = 0.0
    lines = []
    for o in objs:
        me = o.data
        me.calc_loop_triangles()
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        uv = np.empty(len(me.loops) * 2, dtype=np.float32)
        me.attributes['lightmap'].data.foreach_get('vector', uv)
        uv = uv.reshape(-1, 2)
        tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int32)
        me.loop_triangles.foreach_get('vertices', tri)
        tri = tri.reshape(-1, 3)
        tl = np.array([t.loops[:] for t in me.loop_triangles], dtype=np.int64).reshape(-1, 3)
        p0, p1, p2 = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]
        wa = 0.5 * np.linalg.norm(np.cross(p1 - p0, p2 - p0), axis=1)
        q0, q1, q2 = uv[tl[:, 0]], uv[tl[:, 1]], uv[tl[:, 2]]
        ua = 0.5 * np.abs((q1[:, 0] - q0[:, 0]) * (q2[:, 1] - q0[:, 1]) - (q2[:, 0] - q0[:, 0]) * (q1[:, 1] - q0[:, 1]))
        if uv.min() < 0 or uv.max() > 1:
            raise SystemExit(f'{o.name}: lightmap UVs leave [0,1]')
        tot_uv += ua.sum()
        tot_w += wa.sum()
        lines.append(f'  {o.name:<18} {wa.sum():8.2f} m2  {ua.sum() * atlas * atlas / max(wa.sum(), 1e-9):9.0f} texels/m2')
    log(f'lightmap UV: {len(objs)} objects, {tot_w:.0f} m2, atlas coverage {tot_uv * 100:.1f}%')
    for l in lines:
        log(l)
    return tot_uv


# ----------------------------------------------------------------------------------------------------- bake
def ensure_color_attr(o):
    ca = o.data.color_attributes
    if IRR in ca:
        ca.remove(ca[IRR])
    a = ca.new(IRR, 'FLOAT_COLOR', 'CORNER')
    ca.active_color = a
    ca.render_color_index = list(ca.keys()).index(IRR)
    return a


def run_bake(objs, **kw):
    set_active(objs)
    t = time.time()
    res = bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, **kw)
    if res != {'FINISHED'}:
        raise SystemExit(f'bake returned {res}')
    log(f'bake {kw.get("target")} {len(objs)} objects: {time.time() - t:.1f}s')


def read_pixels(img):
    n = img.size[0] * img.size[1] * img.channels
    px = np.empty(n, dtype=np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(img.size[1], img.size[0], img.channels)


def denoise_atlas(img, atlas):
    """Compositor Denoise node (OIDN) over the atlas: render a one-pixel-per-texel empty scene whose compositor takes
    the baked image. Returns a numpy float array (h, w, 3)."""
    sc = bpy.data.scenes.new('denoise')
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.render.resolution_x = atlas
    sc.render.resolution_y = atlas
    sc.render.resolution_percentage = 100
    sc.render.use_compositing = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.display_settings.display_device = 'sRGB'
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.film_transparent = False
    ng = bpy.data.node_groups.new('denoise-tree', 'CompositorNodeTree')
    ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    sc.compositing_node_group = ng
    src = ng.nodes.new('CompositorNodeImage')
    src.image = img
    dn = ng.nodes.new('CompositorNodeDenoise')
    dn.inputs['HDR'].default_value = True
    dn.inputs['Prefilter'].default_value = 'Accurate'
    dn.inputs['Quality'].default_value = 'High'
    sc.render.compositor_denoise_final_quality = 'HIGH'
    out = ng.nodes.new('NodeGroupOutput')
    ng.links.new(src.outputs['Image'], dn.inputs['Image'])
    ng.links.new(dn.outputs['Image'], out.inputs['Image'])
    t = time.time()
    bpy.ops.render.render(scene=sc.name, write_still=False)
    rr = bpy.data.images['Render Result']
    # Render Result pixels are only readable through a saved copy
    tmp = os.path.join(out_dir, '_denoised.exr')
    rr.save_render(tmp, scene=sc)
    chk = bpy.data.images.load(tmp)
    chk.colorspace_settings.name = 'Non-Color'
    arr = read_pixels(chk)
    bpy.data.images.remove(chk)
    os.remove(tmp)
    log(f'denoise (OIDN compositor) {time.time() - t:.1f}s')
    return arr[:, :, :3].copy()


def save_atlas_files(rgb, atlas, scene):
    """lightmap.exr (half float) and lightmap-ldr.png (clip(rgb / ldrScale))."""
    lum = rgb[:, :, 0] * 0.2126 + rgb[:, :, 1] * 0.7152 + rgb[:, :, 2] * 0.0722
    covered = lum > 1e-6
    if covered.sum() == 0:
        raise SystemExit('atlas is empty after the bake (no covered texels)')
    ldr_scale = float(np.percentile(lum[covered], 99.5))
    stats = dict(
        coveredFraction=float(covered.mean()),
        lumMean=float(lum[covered].mean()),
        lumP50=float(np.percentile(lum[covered], 50)),
        lumP995=ldr_scale,
        lumMax=float(lum.max()),
        rgbMean=[float(rgb[:, :, c][covered].mean()) for c in range(3)],
        rgbP50=[float(np.percentile(rgb[:, :, c][covered], 50)) for c in range(3)],
        nanCount=int(np.isnan(rgb).sum()),
    )
    if stats['nanCount']:
        raise SystemExit(f'{stats["nanCount"]} NaN texels in the atlas')
    rgba = np.concatenate([rgb, np.ones((atlas, atlas, 1), np.float32)], axis=2)
    img = bpy.data.images.new('atlas-final', atlas, atlas, alpha=True, float_buffer=True, is_data=True)
    img.pixels.foreach_set(rgba.ravel())
    s = bpy.data.scenes.new('save')
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_depth = '16'
    s.render.image_settings.color_mode = 'RGB'
    s.render.image_settings.exr_codec = 'ZIP'
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    img.save_render(os.path.join(out_dir, 'lightmap.exr'), scene=s)
    ldr = np.clip(rgba / ldr_scale, 0.0, 1.0)
    ldr[:, :, 3] = 1.0
    li = bpy.data.images.new('atlas-ldr', atlas, atlas, alpha=False, float_buffer=False, is_data=True)
    li.colorspace_settings.name = 'Non-Color'
    li.pixels.foreach_set(ldr.ravel())
    li.filepath_raw = os.path.join(out_dir, 'lightmap-ldr.png')
    li.file_format = 'PNG'
    li.save()
    # human-readable preview (sRGB-encoded, same exposure as the LDR map); not shipped
    srgb = np.where(ldr[:, :, :3] <= 0.0031308, 12.92 * ldr[:, :, :3], 1.055 * np.power(ldr[:, :, :3], 1 / 2.4) - 0.055)
    pv = bpy.data.images.new('atlas-preview', atlas, atlas, alpha=False, float_buffer=False, is_data=True)
    pv.colorspace_settings.name = 'Non-Color'
    pv.pixels.foreach_set(np.concatenate([srgb, np.ones((atlas, atlas, 1), np.float32)], axis=2).ravel())
    pv.filepath_raw = os.path.join(out_dir, 'lightmap-preview.png')
    pv.file_format = 'PNG'
    pv.save()
    return ldr_scale, stats


def material_irradiance(rgb, objs, saved):
    """Colour-balance diagnostic: area-weighted mean baked irradiance per library material, sampled at each face's mean
    lightmap UV (rgb rows run bottom-up, like Blender image pixels). Goes into bake.json; nothing ships it."""
    h, w = rgb.shape[:2]
    acc = {}
    for o in objs:
        uvl = o.data.uv_layers['lightmap'].data
        mats = [m.name for m in saved[o]]
        for p in o.data.polygons:
            u = sum(uvl[i].uv[0] for i in p.loop_indices) / p.loop_total
            v = sum(uvl[i].uv[1] for i in p.loop_indices) / p.loop_total
            c = rgb[min(h - 1, max(0, int(v * h))), min(w - 1, max(0, int(u * w)))]
            a = acc.setdefault(f'{o.name} {mats[p.material_index].split(".")[0] if mats else ""}', [0.0, np.zeros(3)])
            a[0] += p.area
            a[1] += p.area * c
    return {k: [round(float(x), 4) for x in s / max(a, 1e-9)] for k, (a, s) in sorted(acc.items())}


# ----------------------------------------------------------------------------------------------------- export
def export_glb(path, objs, extra=None):
    set_active(objs)
    kw = dict(
        filepath=path, export_format='GLB', use_selection=True, export_extras=True, export_yup=True, export_apply=False,
        export_materials='EXPORT', export_image_format='AUTO', export_texcoords=True, export_normals=True,
        export_tangents=False, export_cameras=False, export_lights=False, export_animations=False,
        export_attributes=False, export_vertex_color='MATERIAL',
    )
    if extra:
        kw.update(extra)
    bpy.ops.export_scene.gltf(**kw)
    log(f'exported {path} ({os.path.getsize(path) / 1024:.0f} KB)')


def vertex_export_material(orig):
    """Export-only material for a vertex-baked mesh: the library colour times the baked colour attribute, so the
    glTF exporter writes the attribute as COLOR_0 (it only exports colour attributes a material actually reads)."""
    m = orig.copy()
    m.name = orig.name + '.vc'
    nt = m.node_tree
    pb = principled(m)
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = IRR
    base = pb.inputs['Base Color']
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    if base.is_linked:
        nt.links.new(base.links[0].from_socket, mix.inputs['A'])
    else:
        mix.inputs['A'].default_value = base.default_value
    nt.links.new(vc.outputs['Color'], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], base)
    return m


# ----------------------------------------------------------------------------------------------------- main
out_dir = os.path.abspath(arg('--out', required=True, default=None))
os.makedirs(out_dir, exist_ok=True)


def main():
    t_start = time.time()
    skeleton_path = os.path.abspath(arg('--skeleton', required=True))
    context_path = os.path.abspath(arg('--context', required=True))
    anchors = json.load(open(arg('--anchors', required=True)))
    assets_dir = os.path.abspath(arg('--assets', required=True))
    samples = int(arg('--samples', '256'))
    atlas = int(arg('--atlas', '2048'))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    device = setup_device(scene)
    setup_cycles(scene, samples)

    # --- skeleton
    sk = import_glb(skeleton_path)
    meshes = [o for o in sk if o.type == 'MESH']
    names = sorted(o.name for o in meshes)
    for o in meshes:
        o.data.name = o.name
        if o.get('bake') not in ('lightmap', 'vertex'):
            raise SystemExit(f'{o.name}: extras.bake must be lightmap or vertex, got {o.get("bake")!r}')
    lm_objs = sorted((o for o in meshes if o['bake'] == 'lightmap'), key=lambda o: o.name)
    vx_objs = sorted((o for o in meshes if o['bake'] == 'vertex'), key=lambda o: o.name)
    log(f'skeleton: {len(lm_objs)} lightmap objects, {len(vx_objs)} vertex objects')
    for o in meshes:
        if o.name != o.name.strip() or '.00' in o.name:
            raise SystemExit(f'unexpected object name after import: {o.name}')

    # --- context occluders (never selected for baking)
    cx = import_glb(context_path)
    cmeshes = [o for o in cx if o.type == 'MESH']
    cempties = [o.name for o in cx if o.type != 'MESH']
    n_cmeshes = len(cmeshes)
    set_active(cmeshes)
    gm = grey_material()
    for o in cmeshes:
        o.data.materials.clear()
        o.data.materials.append(gm)
    bpy.ops.object.join()
    ctx = bpy.context.view_layer.objects.active
    ctx.name = 'context'
    for n in cempties:
        if n in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[n])
    log(f'context: {n_cmeshes} meshes joined, {len(ctx.data.polygons)} polygons')

    # --- soft assets placed at the anchors
    assets = {}
    for key, fname, pos, yaw, scale in (
        ('sofa', 'sofa.glb', anchors['sofa'], anchors['sofaYaw'], 1.0),
        # the tree is baked at its final size and position (anchors.treeScale, anchors.tree), so the runtime and the bake agree
        ('tree', 'tree.glb', anchors['tree'], 0.0, float(anchors['treeScale'])),
    ):
        objs = import_glb(os.path.join(assets_dir, fname))
        root = next((o for o in objs if o.parent is None), None)
        if root is None or root.name != f'asset:{key}':
            raise SystemExit(f'{fname}: expected a root named asset:{key}, got {root.name if root else None}')
        root.location = bl(pos)
        root.rotation_mode = 'XYZ'
        root.rotation_euler = (0, 0, yaw)
        root.scale = (scale, scale, scale)
        assets[key] = (root, [o for o in objs if o.type == 'MESH'])
        for o in assets[key][1]:
            o.data.name = o.name
    bpy.context.view_layer.update()
    asset_meshes = [o for k in assets for o in assets[k][1]]

    build_world(scene, bl(anchors['sunDirection']).normalized())
    build_lights(anchors)

    # --- unwrap + atlas
    weld(lm_objs)
    unwrap_lightmap(lm_objs, atlas)
    coverage = uv_report(lm_objs, atlas)

    atlas_img = bpy.data.images.new('atlas', atlas, atlas, alpha=False, float_buffer=True, is_data=True)
    atlas_img.generated_color = (0, 0, 0, 1)

    # --- bake: lightmap objects -> atlas
    t_bake = time.time()
    saved_lm = swap_materials(lm_objs, lambda m: bake_material(m, atlas_img))
    saved_other = swap_materials(vx_objs + asset_meshes, lambda m: bake_material(m))
    bpy.context.view_layer.update()
    run_bake(
        lm_objs, target='IMAGE_TEXTURES', margin=MARGIN_PX, margin_type='EXTEND', use_clear=True,
        use_selected_to_active=False, uv_layer='lightmap', save_mode='INTERNAL',
    )
    raw_px = read_pixels(atlas_img)
    log(f'atlas raw: max {raw_px[:, :, :3].max():.3f}, NaN {int(np.isnan(raw_px).sum())}')

    # --- bake: vertex objects + soft assets -> colour attribute
    vtargets = vx_objs + asset_meshes
    for o in vtargets:
        ensure_color_attr(o)
    scene.cycles.samples = samples * VERTEX_SAMPLE_FACTOR
    run_bake(vtargets, target='VERTEX_COLORS', use_clear=True, use_selected_to_active=False)
    t_bake = time.time() - t_bake

    # --- denoise + save
    rgb = denoise_atlas(atlas_img, atlas)
    ldr_scale, atlas_stats = save_atlas_files(rgb, atlas, scene)
    log(f'ldrScale (99.5th percentile luminance of covered texels): {ldr_scale:.4f}')
    atlas_stats['materialIrradiance'] = material_irradiance(rgb, lm_objs, saved_lm)
    for k, v in atlas_stats['materialIrradiance'].items():
        log(f'irradiance {k}: {v}')

    # --- vertex colour range (exporter clamps / quantises, so measure and record)
    vmax = 0.0
    vstats = {}
    for o in vtargets:
        a = o.data.color_attributes[IRR]
        buf = np.empty(len(o.data.loops) * 4, dtype=np.float32)
        a.data.foreach_get('color', buf)
        buf = buf.reshape(-1, 4)[:, :3]
        if np.isnan(buf).any():
            raise SystemExit(f'{o.name}: NaN in baked vertex colours')
        hot = int(np.argmax(buf.max(axis=1)))
        hv = o.data.loops[hot].vertex_index
        hp = o.matrix_world @ o.data.vertices[hv].co
        vstats[o.name] = dict(min=float(buf.min()), mean=float(buf.mean()), p999=float(np.percentile(buf, 99.9)), max=float(buf.max()), hottest=[round(float(hp.x), 2), round(float(hp.y), 2), round(float(hp.z), 2)], hotCorners=int((buf.max(axis=1) > 20).sum()), corners=int(len(buf)))
        vmax = max(vmax, float(buf.max()))
    for k, v in vstats.items():
        log(f'vertex colours {k}: mean {v["mean"]:.3f}, p99.9 {v["p999"]:.2f}, max {v["max"]:.2f} at {v["hottest"]}, {v["hotCorners"]}/{v["corners"]} corners > 20')

    # --- restore original materials; vertex objects get export materials that read the colour attribute
    restore_materials(saved_lm)
    restore_materials(saved_other)
    for o in vtargets:
        for s in o.material_slots:
            s.material = vertex_export_material(s.material)
    export_glb(os.path.join(out_dir, 'room.glb'), [o for o in sk if o.type in ('MESH', 'EMPTY')])
    for key, (root, ms) in assets.items():
        root.location = (0, 0, 0)
        root.rotation_euler = (0, 0, 0)
        root.scale = (1, 1, 1)  # exported at the origin, unscaled: the runtime applies anchors.treeScale / position / yaw
        bpy.context.view_layer.update()
        export_glb(os.path.join(out_dir, f'{key}.glb'), [root] + ms)

    json.dump(
        dict(
            device=device, samples=samples, vertexSamples=samples * VERTEX_SAMPLE_FACTOR, atlas=atlas, atlasCoverage=float(coverage), bakeSecondsInternal=t_bake,
            totalSecondsInternal=time.time() - t_start, ldrScale=float(ldr_scale), atlasStats=atlas_stats,
            vertexStats=vstats, vertexMax=float(vmax), skeletonMeshes=names,
        ),
        open(os.path.join(out_dir, 'bake.json'), 'w'), indent=1,
    )
    log('done')


main()
