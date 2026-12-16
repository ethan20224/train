"""Metro kit: shared materials and preview helpers for the Threshold v2 hero objects.

Import from an asset script (after `sys.path.insert(0, <scripts/blender>)`):  import metro_kit as K
Every material builder returns a bpy Material with m['mat'] = the library MaterialName (glTF extras export contract)
and a full-fidelity Cycles preview shader (textures, polish, sheen) so renders judge the real look.
"""
import math
import os

import bpy
from mathutils import Vector

import common as C

# library material names (src/materials/library.ts)
MAT = dict(stone_pale='metroStonePale', stone_dark='metroStoneDark', steel_brushed='metroSteelBrushed',
           steel_satin='metroSteelSatin', glass_black='metroGlassBlack', glass_clear='metroGlassClear',
           white_paint='metroWhitePaint', emit='metroEmit', opal='metroOpal')


def _mat(name, tag):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m['mat'] = tag
    nt = m.node_tree
    return m, nt, next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')


def _val(nt, v):
    n = nt.nodes.new('ShaderNodeValue')
    n.outputs[0].default_value = v
    return n


def _world_coords(nt, tile):
    """Object-space coordinates (metres) / tile -> texture UV, so the scale is world-true and tiling is metric."""
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / tile, 1 / tile, 1 / tile)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    return mp


def _set_spec(b, v):
    for k in ('Specular IOR Level', 'Specular'):
        if k in b.inputs:
            b.inputs[k].default_value = v
            return


def _set_coat(b, w, r=0.03):
    if 'Coat Weight' in b.inputs:
        b.inputs['Coat Weight'].default_value = w
        b.inputs['Coat Roughness'].default_value = r


# ---------------------------------------------------------------- metals / paint

def _anisotropic_noise(nt, b, scale, strength, axis=(1.0, 0.0, 0.0)):
    """Fine streaked bump along one object axis (brushed grain), stretched noise -> Bump -> Normal."""
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale * 0.02, scale, scale)  # stretched along X = grain direction
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 1.0
    nz.inputs['Detail'].default_value = 8.0
    nz.inputs['Roughness'].default_value = 0.7
    nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = strength
    bp.inputs['Distance'].default_value = 0.0005
    nt.links.new(nz.outputs['Fac'], bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    # grain also modulates roughness along the streaks (visible in the highlights)
    mr = nt.nodes.new('ShaderNodeMapRange')
    base = b.inputs['Roughness'].default_value
    mr.inputs['To Min'].default_value = max(base - 0.10, 0.05)
    mr.inputs['To Max'].default_value = base + 0.12
    nt.links.new(nz.outputs['Fac'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    return nz


def brushed_steel(name='metroSteelBrushed'):
    m, nt, b = _mat(name, MAT['steel_brushed'])
    b.inputs['Base Color'].default_value = (0.50, 0.51, 0.52, 1)
    b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.24
    if 'Anisotropic' in b.inputs:
        b.inputs['Anisotropic'].default_value = 0.65
        # grain runs along the object's X axis: anisotropy tangent = object +X, in world space
        cx = nt.nodes.new('ShaderNodeCombineXYZ')
        cx.inputs['X'].default_value, cx.inputs['Y'].default_value, cx.inputs['Z'].default_value = 1.0, 0.0, 0.0
        vt = nt.nodes.new('ShaderNodeVectorTransform')
        vt.vector_type, vt.convert_from, vt.convert_to = 'VECTOR', 'OBJECT', 'WORLD'
        nt.links.new(cx.outputs['Vector'], vt.inputs['Vector'])
        nt.links.new(vt.outputs['Vector'], b.inputs['Tangent'])
    _anisotropic_noise(nt, b, 700.0, 0.9)   # ~1.4 mm grain lines, streaks ~8 cm long
    return m


def satin_steel(name='metroSteelSatin'):
    m, nt, b = _mat(name, MAT['steel_satin'])
    b.inputs['Base Color'].default_value = (0.70, 0.71, 0.72, 1)
    b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.2
    _anisotropic_noise(nt, b, 30.0, 0.05)
    return m


def black_glass(name='metroGlassBlack'):
    m, nt, b = _mat(name, MAT['glass_black'])
    b.inputs['Base Color'].default_value = (0.004, 0.005, 0.006, 1)
    b.inputs['Metallic'].default_value = 0.0
    b.inputs['Roughness'].default_value = 0.03
    b.inputs['IOR'].default_value = 1.5
    _set_spec(b, 0.9)
    return m


def clear_glass(name='metroGlassClear'):
    m, nt, b = _mat(name, MAT['glass_clear'])
    b.inputs['Base Color'].default_value = (0.92, 0.97, 0.96, 1)
    b.inputs['Roughness'].default_value = 0.02
    b.inputs['IOR'].default_value = 1.45
    for k in ('Transmission Weight', 'Transmission'):
        if k in b.inputs:
            b.inputs[k].default_value = 1.0
            break
    return m


def white_paint(name='metroWhitePaint'):
    m, nt, b = _mat(name, MAT['white_paint'])
    b.inputs['Base Color'].default_value = (0.86, 0.85, 0.82, 1)
    b.inputs['Roughness'].default_value = 0.42
    _set_spec(b, 0.5)
    _set_coat(b, 0.15, 0.2)
    return m


def emitter(name, rgb, strength, tag=None):
    """Emissive surface. tag defaults to metroEmit; pass 'metroOpal' for opal panels."""
    m, nt, b = _mat(name, MAT.get(tag, tag) if tag else MAT['emit'])
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = 0.5
    for ck, sk in (('Emission Color', 'Emission Strength'), ('Emission', None)):
        if ck in b.inputs:
            b.inputs[ck].default_value = (*rgb, 1)
            if sk and sk in b.inputs:
                b.inputs[sk].default_value = strength
            break
    return m


# ---------------------------------------------------------------- stone

def _mean_green(path):
    """Mean of the G (roughness) channel of an arm map, so `gloss` lands on the real mean."""
    import numpy as np
    im = bpy.data.images.load(path, check_existing=True)
    px = np.empty(im.size[0] * im.size[1] * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    return float(px.reshape(-1, 4)[:, 1].mean())


def stone(name, tset, tag='stone_pale', tile=2.0, slab=(1.2, 1.2), joint=0.004, gloss=0.15, bond=0.0,
          tint_var=0.04, value=1.0, lowfreq=0.0, tint=None, desat=0.1, box=False):
    """Polished stone from public/textures/<tset>/{diff,nor,arm}.jpg.

    tset: folder name. tag: key of MAT or a literal library name. tile: metres per texture repeat.
    slab: slab size in metres (None = no joints). joint: groove width m. gloss: target mean roughness (the map's
    variation is kept, scaled so its mean lands here). value: albedo multiplier (darken/lighten a set). bond: running-bond row offset 0..1. tint_var: per-slab value jitter.
    Per-slab random texture offset + 90-degree flips break up tiling and make every slab a different cut of the stone.
    """
    m, nt, b = _mat(name, MAT.get(tag, tag))
    N = nt.nodes
    L = nt.links
    root = os.path.join(C.TEX_ROOT, tset)
    mp = _world_coords(nt, 1.0)  # metres

    # floor patch lies in XY; walls/slabs in other planes still get the XY projection on a 6 m patch, fine for floors.
    if slab:
        br = N.new('ShaderNodeTexBrick')
        br.offset = bond
        br.offset_frequency = 2
        br.squash = 1.0
        br.inputs['Color1'].default_value = (0, 0, 0, 1)
        br.inputs['Color2'].default_value = (1, 1, 1, 1)
        br.inputs['Mortar'].default_value = (0, 0, 0, 1)
        br.inputs['Scale'].default_value = 1.0
        br.inputs['Mortar Size'].default_value = joint / slab[0]
        br.inputs['Mortar Smooth'].default_value = 0.06
        br.inputs['Bias'].default_value = 0.0
        br.inputs['Brick Width'].default_value = slab[0]
        br.inputs['Row Height'].default_value = slab[1]
        L.new(mp.outputs['Vector'], br.inputs['Vector'])
        rnd = br.outputs['Color']   # per-slab random 0..1
        # random offset in texture space (+ tile)
        o1 = N.new('ShaderNodeMath'); o1.operation = 'MULTIPLY'; o1.inputs[1].default_value = 7.31
        o2 = N.new('ShaderNodeMath'); o2.operation = 'MULTIPLY'; o2.inputs[1].default_value = 3.77
        L.new(rnd, o1.inputs[0]); L.new(rnd, o2.inputs[0])
        cmb = N.new('ShaderNodeCombineXYZ')
        L.new(o1.outputs[0], cmb.inputs['X']); L.new(o2.outputs[0], cmb.inputs['Y'])
        add = N.new('ShaderNodeVectorMath'); add.operation = 'ADD'
        scl = N.new('ShaderNodeVectorMath'); scl.operation = 'SCALE'; scl.inputs['Scale'].default_value = 1.0 / tile
        L.new(mp.outputs['Vector'], scl.inputs[0])
        L.new(scl.outputs[0], add.inputs[0]); L.new(cmb.outputs['Vector'], add.inputs[1])
        uvs = add.outputs[0]
        mortar_mask = br.outputs['Fac']  # 1 inside brick, 0 in mortar (inverted below)
    else:
        scl = N.new('ShaderNodeVectorMath'); scl.operation = 'SCALE'; scl.inputs['Scale'].default_value = 1.0 / tile
        L.new(mp.outputs['Vector'], scl.inputs[0])
        uvs = scl.outputs[0]
        rnd = None
        mortar_mask = None

    def tex(fn, cs):
        t = C.tex_node(nt, C.load_image(os.path.join(root, fn), cs), cs)
        if box:      # box projection: no streaks on vertical faces (objects without UVs, e.g. benches)
            t.projection = 'BOX'
            t.projection_blend = 0.12
        L.new(uvs, t.inputs['Vector'])
        return t

    d = tex('diff.jpg', 'sRGB')
    n = tex('nor.jpg', 'Non-Color')
    a = tex('arm.jpg', 'Non-Color')

    col = d.outputs['Color']
    if rnd is not None and tint_var:
        mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        gam = N.new('ShaderNodeMapRange')
        gam.inputs['From Min'].default_value = 0.0; gam.inputs['From Max'].default_value = 1.0
        gam.inputs['To Min'].default_value = 1.0 - tint_var; gam.inputs['To Max'].default_value = 1.0 + tint_var
        L.new(rnd, gam.inputs['Value'])
        comb = N.new('ShaderNodeCombineColor')
        for k in ('Red', 'Green', 'Blue'):
            L.new(gam.outputs['Result'], comb.inputs[k])
        L.new(col, mix.inputs['A']); L.new(comb.outputs['Color'], mix.inputs['B'])
        col = mix.outputs['Result']

    if lowfreq:
        # mirrors src/materials/antiTile.ts: two incommensurate low-frequency value fields (tile units) tint albedo
        def nz(sc, off):
            ad = N.new('ShaderNodeVectorMath'); ad.operation = 'ADD'; ad.inputs[1].default_value = off
            L.new(uvs, ad.inputs[0])
            t = N.new('ShaderNodeTexNoise'); t.noise_dimensions = '2D'; t.inputs['Scale'].default_value = sc
            t.inputs['Detail'].default_value = 0.0
            L.new(ad.outputs[0], t.inputs['Vector'])
            return t.outputs['Fac']
        n1, n2 = nz(0.37, (3.1, 7.7, 0)), nz(0.91, (11.3, 2.9, 0))
        mx = N.new('ShaderNodeMath'); mx.operation = 'ADD'
        a1 = N.new('ShaderNodeMath'); a1.operation = 'MULTIPLY'; a1.inputs[1].default_value = 0.65
        a2 = N.new('ShaderNodeMath'); a2.operation = 'MULTIPLY'; a2.inputs[1].default_value = 0.35
        L.new(n1, a1.inputs[0]); L.new(n2, a2.inputs[0]); L.new(a1.outputs[0], mx.inputs[0]); L.new(a2.outputs[0], mx.inputs[1])
        k = N.new('ShaderNodeMapRange')
        k.inputs['From Min'].default_value = 0.2; k.inputs['From Max'].default_value = 0.8   # Blender noise is narrow around 0.5
        k.inputs['To Min'].default_value = 1.0 - lowfreq; k.inputs['To Max'].default_value = 1.0 + lowfreq
        L.new(mx.outputs[0], k.inputs['Value'])
        lc = N.new('ShaderNodeCombineColor')
        L.new(k.outputs['Result'], lc.inputs['Red']); L.new(k.outputs['Result'], lc.inputs['Green'])
        bm_ = N.new('ShaderNodeMath'); bm_.operation = 'MULTIPLY'; bm_.inputs[1].default_value = 0.85
        L.new(k.outputs['Result'], bm_.inputs[0]); L.new(bm_.outputs[0], lc.inputs['Blue'])
        lm = N.new('ShaderNodeMix'); lm.data_type = 'RGBA'; lm.blend_type = 'MULTIPLY'; lm.inputs['Factor'].default_value = 1.0
        L.new(col, lm.inputs['A']); L.new(lc.outputs['Color'], lm.inputs['B'])
        col = lm.outputs['Result']

    sepc = N.new('ShaderNodeSeparateColor')
    L.new(a.outputs['Color'], sepc.inputs['Color'])
    # roughness: keep the map's variation, scale so its mean lands on `gloss` (clamped 0..1).
    rmul = N.new('ShaderNodeMath'); rmul.operation = 'MULTIPLY'; rmul.use_clamp = True
    rmul.inputs[1].default_value = gloss / max(_mean_green(os.path.join(root, 'arm.jpg')), 0.05)
    L.new(sepc.outputs['Green'], rmul.inputs[0])
    rough = rmul.outputs[0]
    ao_mul = N.new('ShaderNodeMix'); ao_mul.data_type = 'RGBA'; ao_mul.blend_type = 'MULTIPLY'
    ao_mul.inputs['Factor'].default_value = 0.6
    L.new(col, ao_mul.inputs['A'])
    aoc = N.new('ShaderNodeCombineColor')
    for k in ('Red', 'Green', 'Blue'):
        L.new(sepc.outputs['Red'], aoc.inputs[k])
    L.new(aoc.outputs['Color'], ao_mul.inputs['B'])
    col = ao_mul.outputs['Result']

    nm = N.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 0.6
    L.new(n.outputs['Color'], nm.inputs['Color'])

    if mortar_mask is not None:
        # joints: darker, rougher, normal pushed away -> hairline groove
        inv = N.new('ShaderNodeMath'); inv.operation = 'ADD'; inv.inputs[1].default_value = 0.0  # Fac is 1 on the joint
        L.new(mortar_mask, inv.inputs[0])
        jc = N.new('ShaderNodeMix'); jc.data_type = 'RGBA'; jc.inputs['B'].default_value = (0.03, 0.028, 0.026, 1)
        L.new(inv.outputs[0], jc.inputs['Factor']); L.new(col, jc.inputs['A'])
        col = jc.outputs['Result']
        jr = N.new('ShaderNodeMix'); jr.data_type = 'FLOAT'; jr.inputs['B'].default_value = 0.65
        L.new(inv.outputs[0], jr.inputs['Factor']); L.new(rough, jr.inputs['A'])
        rough = jr.outputs['Result']
        bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.6; bp.inputs['Distance'].default_value = 0.002
        L.new(mortar_mask, bp.inputs['Height'])
        L.new(nm.outputs['Normal'], bp.inputs['Normal'])
        nrm = bp.outputs['Normal']
    else:
        nrm = nm.outputs['Normal']

    if tint is not None:
        # dark honed stone from a pale set (mirrors src/materials/antiTile.ts darkenStone): desaturate, then scale so mid-grain
        # albedo (~0.46 linear luminance for marble_01) lands on `tint` (linear rgb)
        hs = N.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = desat
        L.new(col, hs.inputs['Color'])
        tm = N.new('ShaderNodeMix'); tm.data_type = 'RGBA'; tm.blend_type = 'MULTIPLY'; tm.inputs['Factor'].default_value = 1.0
        tm.inputs['B'].default_value = (tint[0] / 0.46, tint[1] / 0.46, tint[2] / 0.46, 1)
        L.new(hs.outputs['Color'], tm.inputs['A']); col = tm.outputs['Result']
    if value != 1.0:
        vm = N.new('ShaderNodeMix'); vm.data_type = 'RGBA'; vm.blend_type = 'MULTIPLY'; vm.inputs['Factor'].default_value = 1.0
        vm.inputs['B'].default_value = (value, value, value, 1)
        L.new(col, vm.inputs['A']); col = vm.outputs['Result']
    L.new(col, b.inputs['Base Color'])
    L.new(rough, b.inputs['Roughness'])
    L.new(nrm, b.inputs['Normal'])
    b.inputs['Metallic'].default_value = 0.0
    _set_spec(b, 0.55)
    _set_coat(b, 0.35, 0.04)   # polished-stone clear sheen over the pore roughness
    return m


# ---------------------------------------------------------------- preview rig

def _studio_world(top=(0.95, 0.96, 0.98), horizon=(0.80, 0.78, 0.74), ground=(0.35, 0.34, 0.33), strength=1.0, hdri=None):
    w = bpy.data.worlds.new('metro_studio')
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = strength
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    if hdri and os.path.isfile(hdri):
        env = nt.nodes.new('ShaderNodeTexEnvironment')
        env.image = bpy.data.images.load(hdri)
        nt.links.new(env.outputs['Color'], bg.inputs['Color'])
    else:
        tc = nt.nodes.new('ShaderNodeNewGeometry')   # in a world shader, Position = view direction
        sp = nt.nodes.new('ShaderNodeSeparateXYZ')
        nrm = nt.nodes.new('ShaderNodeVectorMath'); nrm.operation = 'NORMALIZE'
        nt.links.new(tc.outputs['Position'], nrm.inputs[0])
        nt.links.new(nrm.outputs['Vector'], sp.inputs['Vector'])
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.5
        ramp.color_ramp.elements[0].color = (*ground, 1)
        ramp.color_ramp.elements[1].position = 0.56
        ramp.color_ramp.elements[1].color = (*horizon, 1)
        e = ramp.color_ramp.elements.new(0.85)
        e.color = (*top, 1)
        nt.links.new(sp.outputs['Z'], ramp.inputs['Fac'])
        nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bpy.context.scene.world = w
    return w


def preview_rig(target=(0, 0, 0.5), size=1.0, samples=192, w=1280, h=800, hdri=None):
    """AgX + OIDN Cycles, bright neutral studio: gradient dome + big soft key and rim panels scaled by `size` (object extent, m).
    Uses an HDRI if `hdri` path is given (or public/textures/studio.hdr exists)."""
    s = C.setup_cycles(samples, w, h)
    s.cycles.sample_clamp_indirect = 10.0
    s.view_settings.exposure = -0.5
    s.cycles.glossy_bounces = 6
    hd = hdri or os.path.join(C.TEX_ROOT, 'studio.hdr')
    _studio_world(hdri=hd if os.path.isfile(hd) else None)
    t = Vector(target)
    C.add_area('key', t + Vector((-2.2, -3.2, 3.4)) * size, t, 3.0 * size, 600 * size * size, (1.0, 0.97, 0.92), size_y=2.0 * size)
    C.add_area('rim', t + Vector((3.0, 2.4, 2.4)) * size, t, 2.5 * size, 350 * size * size, (0.9, 0.95, 1.0), size_y=1.5 * size)
    C.add_area('fill', t + Vector((3.2, -3.0, 1.2)) * size, t, 3.0 * size, 120 * size * size, (1, 1, 1), size_y=3.0 * size)
    return s


def render_turntable(objs, out_dir, name, views=4, lens=50.0, elev_deg=18.0, dist=None):
    """Render `views` stills of `objs` orbiting the bounding box; writes <out_dir>/<name>_<k>.png, returns the paths."""
    os.makedirs(out_dir, exist_ok=True)
    pts = [o.matrix_world @ Vector(c) for o in objs if o.type == 'MESH' for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    ctr = (lo + hi) / 2
    ext = max((hi - lo).length, 0.1)
    dist = dist or ext * 1.25 * (lens / 35.0)
    el = math.radians(elev_deg)
    paths = []
    cam = None
    for k in range(views):
        a = 2 * math.pi * k / views + math.radians(35)
        loc = ctr + Vector((math.sin(a) * math.cos(el), -math.cos(a) * math.cos(el), math.sin(el))) * dist
        if cam is None:
            cam = C.add_camera(loc, ctr, lens)
        else:
            cam.location = loc
            C.look_at(cam, ctr)
        bpy.context.view_layer.update()
        p = os.path.join(out_dir, f'{name}_{k}.png')
        C.render_still(p)
        paths.append(p)
    return paths


# ---------------------------------------------------------------- UVs

def box_uv(bm, scale=1.0, name='UVMap'):
    """Metric box-projection UVs (1 UV unit = `scale` metres of object space): each face projects onto the plane of its dominant normal axis.
    The runtime stone materials (metroStonePale / metroStoneDark) sample by UV, so every stone mesh needs these."""
    layer = bm.loops.layers.uv.get(name) or bm.loops.layers.uv.new(name)
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for lp in f.loops:
            c = lp.vert.co
            u, v = ((c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y))
            lp[layer].uv = (u / scale, v / scale)
