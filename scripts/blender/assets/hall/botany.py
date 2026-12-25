"""Sculpted Beaux-Arts neoclassical urns & hero botanicals for the Grand Meridian Main Hall (Restored Grandeur).

Run headless with Blender 5.2 LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python scripts/blender/assets/hall/botany.py -- --out public/hall
Add `--preview <dir>` to render Cycles QA stills (eye-level 3/4, elevated balcony view, and floral/urn closeups).

Coordinate contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  - Every top-level node is an Empty at (0, 0, 0) with root['name'] = '<node>', resting squarely at Blender z = 0.
  - Every child mesh sets obj['name'] and obj['mat'] strictly from the shared hall vocabulary:
      hallBronze, hallGilt, hallBrass, hallVerde, hallCream, hallPorcelain, hallSoil,
      hallPalmStem, hallPalmFrond, hallFlowerWarm, hallFlowerCrimson
  - NO flat X-crossed alpha billboards: all fronds, leaflets, topiary leaves, and rose petals are real 3D geometry.

Nodes exported in ONE GLB (public/hall/botany.glb):
  1. hall:palm_urn    (<= 14,000 tris)  3.1 m tall sculpted pedestal urn & lush arching Kentia palm
  2. hall:bay_urn     (<=  8,000 tris)  1.75 m tall doorway bronze/marble urn & clipped bay/olive topiary
  3. hall:floral_vase (<=  6,000 tris)  0.72 m tall bone-china & gilt-bronze centerpiece vase with 1910s bouquet
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector, noise  # noqa: E402

import common as C  # noqa: E402

TRI_LIMITS = {
    'hall:palm_urn': 14000,
    'hall:bay_urn': 8000,
    'hall:floral_vase': 6000,
}

PREVIEW_DIR = C.arg_value('--preview', None)
EXPORT_OUT = os.path.abspath(C.arg_value('--out', os.path.join(os.path.dirname(__file__), '..', '..', '..', '..', 'public', 'hall')))
GLB_NAME = 'botany.glb'


# ====================================================================== material builders (Cycles look-dev + glTF tags)

def _new_mat(tag):
    m = bpy.data.materials.new(tag)
    if m.node_tree is None:
        m.use_nodes = True
    m['mat'] = tag
    return m


def _set_bsdf(bsdf, name, value):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = value


def build_materials():
    """Create rich procedural Cycles preview materials tagged with exact shared hall vocabulary names."""
    mats = {}

    # hallVerde — deep green-black veined marble matching hallKit.ts
    m = _new_mat('hallVerde')
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (2.6, 2.6, 2.6)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 3.8
    nz.inputs['Detail'].default_value = 6.0
    nz.inputs['Distortion'].default_value = 1.6
    nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    els[0].position = 0.25
    els[0].color = (0.012, 0.030, 0.021, 1.0)
    els[1].position = 0.72
    els[1].color = (0.036, 0.088, 0.064, 1.0)
    e2 = els.new(0.86)
    e2.color = (0.34, 0.30, 0.19, 1.0)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    _set_bsdf(b, 'Roughness', 0.14)
    _set_bsdf(b, 'Coat Weight', 0.45)
    _set_bsdf(b, 'Coat Roughness', 0.06)
    mats['hallVerde'] = m

    # hallCream — warm honed cream marble
    m = _new_mat('hallCream')
    b = C.principled(m)
    _set_bsdf(b, 'Base Color', (0.86, 0.76, 0.60, 1.0))
    _set_bsdf(b, 'Roughness', 0.22)
    mats['hallCream'] = m

    # hallBronze — warm patinated architectural bronze with subtle bump variation
    m = _new_mat('hallBronze')
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 18.0
    nz.inputs['Detail'].default_value = 5.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = (0.14, 0.10, 0.055, 1.0)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.39, 0.28, 0.14, 1.0)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    _set_bsdf(b, 'Metallic', 0.96)
    _set_bsdf(b, 'Roughness', 0.34)
    bmp = nt.nodes.new('ShaderNodeBump')
    bmp.inputs['Strength'].default_value = 0.06
    bmp.inputs['Distance'].default_value = 0.002
    nt.links.new(nz.outputs['Fac'], bmp.inputs['Height'])
    nt.links.new(bmp.outputs['Normal'], b.inputs['Normal'])
    mats['hallBronze'] = m

    # hallGilt — soft warm old water-gilding matching hallKit.ts (0xf2cf88)
    m = _new_mat('hallGilt')
    b = C.principled(m)
    _set_bsdf(b, 'Base Color', (0.89, 0.65, 0.26, 1.0))
    _set_bsdf(b, 'Metallic', 1.0)
    _set_bsdf(b, 'Roughness', 0.27)
    m.use_backface_culling = False
    mats['hallGilt'] = m

    # hallBrass — satin antique brass
    m = _new_mat('hallBrass')
    b = C.principled(m)
    _set_bsdf(b, 'Base Color', (0.76, 0.54, 0.21, 1.0))
    _set_bsdf(b, 'Metallic', 1.0)
    _set_bsdf(b, 'Roughness', 0.30)
    mats['hallBrass'] = m

    # hallPorcelain — glazed ivory bone-china
    m = _new_mat('hallPorcelain')
    b = C.principled(m)
    _set_bsdf(b, 'Base Color', (0.93, 0.89, 0.80, 1.0))
    _set_bsdf(b, 'Roughness', 0.08)
    _set_bsdf(b, 'Coat Weight', 0.85)
    _set_bsdf(b, 'Coat Roughness', 0.04)
    _set_bsdf(b, 'Subsurface Weight', 0.12)
    mats['hallPorcelain'] = m

    # hallSoil — dark rich potting soil
    m = _new_mat('hallSoil')
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 35.0
    nz.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.018, 0.012, 0.008, 1.0)
    ramp.color_ramp.elements[1].color = (0.055, 0.036, 0.022, 1.0)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    _set_bsdf(b, 'Roughness', 0.94)
    bmp = nt.nodes.new('ShaderNodeBump')
    bmp.inputs['Strength'].default_value = 0.25
    bmp.inputs['Distance'].default_value = 0.005
    nt.links.new(nz.outputs['Fac'], bmp.inputs['Height'])
    nt.links.new(bmp.outputs['Normal'], b.inputs['Normal'])
    mats['hallSoil'] = m

    # hallPalmStem — fibrous olive-brown cane & woody olive bark
    m = _new_mat('hallPalmStem')
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 18.0
    nz.inputs['Detail'].default_value = 5.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.068, 0.062, 0.030, 1.0)
    ramp.color_ramp.elements[1].color = (0.145, 0.130, 0.060, 1.0)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    _set_bsdf(b, 'Roughness', 0.66)
    mats['hallPalmStem'] = m

    # hallPalmFrond — rich waxy botanical emerald with subtle subsurface/translucency for Cycles look-dev
    m = _new_mat('hallPalmFrond')
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 6.5
    nz.inputs['Detail'].default_value = 4.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.032, 0.105, 0.028, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.095, 0.220, 0.052, 1.0)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    _set_bsdf(b, 'Roughness', 0.42)
    _set_bsdf(b, 'Coat Weight', 0.10)
    _set_bsdf(b, 'Coat Roughness', 0.34)
    _set_bsdf(b, 'Subsurface Weight', 0.24)
    m.use_backface_culling = False
    mats['hallPalmFrond'] = m

    # hallFlowerWarm — champagne ivory garden roses
    m = _new_mat('hallFlowerWarm')
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 14.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.82, 0.66, 0.48, 1.0)
    ramp.color_ramp.elements[1].color = (0.96, 0.90, 0.76, 1.0)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    _set_bsdf(b, 'Roughness', 0.52)
    _set_bsdf(b, 'Subsurface Weight', 0.30)
    m.use_backface_culling = False
    mats['hallFlowerWarm'] = m

    # hallFlowerCrimson — rich damask velvet crimson roses
    m = _new_mat('hallFlowerCrimson')
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 16.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.19, 0.015, 0.030, 1.0)
    ramp.color_ramp.elements[1].color = (0.50, 0.045, 0.075, 1.0)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    _set_bsdf(b, 'Roughness', 0.54)
    _set_bsdf(b, 'Subsurface Weight', 0.25)
    m.use_backface_culling = False
    mats['hallFlowerCrimson'] = m

    return mats


# ====================================================================== geometry helpers

def make_root(name):
    r = bpy.data.objects.new(name, None)
    r.empty_display_type = 'PLAIN_AXES'
    r['name'] = name
    C.link(r)
    return r


def finalize_mesh(name, bm, mat, parent, sharp_deg=42.0, smooth_all=False, auto_uv_scale=None):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    if not smooth_all:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    if auto_uv_scale is not None:
        assign_box_uvs(bm, auto_uv_scale)
    for f in bm.faces:
        f.smooth = True
    if not smooth_all:
        thresh = math.radians(sharp_deg)
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > thresh:
                e.smooth = False
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    o['name'] = name
    o['mat'] = mat['mat']
    C.link(o, parent)
    return o


def ensure_uv(bm):
    return bm.loops.layers.uv.verify()


def assign_box_uvs(bm, tile=1.0):
    uv = ensure_uv(bm)
    inv = 1.0 / max(tile, 1e-4)
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv].uv = (co.x * inv, co.y * inv)
            elif ax >= ay:
                lp[uv].uv = (co.y * inv, co.z * inv)
            else:
                lp[uv].uv = (co.x * inv, co.z * inv)


def chamfer_square_ring(hw, chamfer, z):
    """8-point chamfered square counter-clockwise in XY at height z."""
    c = min(chamfer, hw * 0.45)
    pts = [
        (-hw + c, -hw), (hw - c, -hw),
        (hw, -hw + c), (hw, hw - c),
        (hw - c, hw), (-hw + c, hw),
        (-hw, hw - c), (-hw, -hw + c),
    ]
    return [Vector((x, y, z)) for (x, y) in pts]


def add_stepped_plinth(bm, levels, chamfer_scale=0.055, recess_band=None):
    """Loft a chamfered square Beaux-Arts plinth from a list of (z, half_width) levels.
    Optionally carve recessed frame panels on the 4 flat vertical sides of a die segment.
    """
    uv = ensure_uv(bm)
    rings = []
    for z, hw in levels:
        ch = max(0.008, hw * chamfer_scale)
        rings.append([bm.verts.new(p) for p in chamfer_square_ring(hw, ch, z)])
    n = len(rings[0])
    # bottom cap
    bm.faces.new(list(reversed(rings[0])))
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        is_recess_seg = (recess_band is not None and i == recess_band)
        for k in range(n):
            k1 = (k + 1) % n
            f = bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))
            if is_recess_seg and (k % 2 == 0):
                # carve a tasteful recessed architectural panel on each wide flat face
                res = bmesh.ops.inset_individual(bm, faces=[f], thickness=0.032, depth=0.0, use_even_offset=True)
                bmesh.ops.translate(bm, verts=list({v for lp in f.loops for v in (lp.vert,)}), vec=-f.normal * 0.012)
                for nf in res['faces']:
                    nf.smooth = False
    # top cap
    bm.faces.new(rings[-1])
    bm.normal_update()
    assign_box_uvs(bm, 1.2)
    return uv


def add_lathe_gadroon(bm, profile, segs=64, cap_bottom=True, cap_top=True, uv_scale=1.0, flute_fn=None):
    """Revolve a list of (r, z) points around Z.
    Optional flute_fn(phi, r, z, i) returns radial offset delta_r for real 3D gadrooning/fluting.
    """
    uv = ensure_uv(bm)
    rings = []
    s_acc = [0.0]
    for i in range(1, len(profile)):
        dr = profile[i][0] - profile[i - 1][0]
        dz = profile[i][1] - profile[i - 1][1]
        s_acc.append(s_acc[-1] + math.hypot(dr, dz))
    for i, (r, z) in enumerate(profile):
        ring = []
        for k in range(segs):
            phi = math.tau * k / segs
            rr = r + (flute_fn(phi, r, z, i) if flute_fn else 0.0)
            ring.append(bm.verts.new(Vector((rr * math.cos(phi), rr * math.sin(phi), z))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        v0 = s_acc[i] / uv_scale
        v1 = s_acc[i + 1] / uv_scale
        for k in range(segs):
            k1 = (k + 1) % segs
            f = bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))
            f.smooth = True
            u0 = k / segs
            u1 = (k + 1) / segs
            for lp, uvv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                lp[uv].uv = uvv
    if cap_bottom:
        f = bm.faces.new(list(reversed(rings[0])))
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x * 2 + 0.5, lp.vert.co.y * 2 + 0.5)
    if cap_top:
        f = bm.faces.new(rings[-1])
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x * 2 + 0.5, lp.vert.co.y * 2 + 0.5)


def add_torus_ring(bm, center, major_r, minor_r, maj_seg=28, min_seg=10, axis='Z', tilt_rad=0.0, uv_scale=0.5):
    """Add a clean torus ring centered at `center`, oriented perpendicular to axis ('Z' or 'Y' or 'X')."""
    uv = ensure_uv(bm)
    cx, cy, cz = center
    rot = Matrix.Identity(4)
    if axis == 'X':
        rot = Matrix.Rotation(math.pi / 2, 4, 'Y')
    elif axis == 'Y':
        rot = Matrix.Rotation(math.pi / 2, 4, 'X')
    if tilt_rad != 0.0:
        rot = Matrix.Rotation(tilt_rad, 4, 'Y') @ rot
    rings = []
    for i in range(maj_seg):
        th = math.tau * i / maj_seg
        ct, st = math.cos(th), math.sin(th)
        ring = []
        for j in range(min_seg):
            ph = math.tau * j / min_seg
            rr = major_r + minor_r * math.cos(ph)
            p = Vector((rr * ct, rr * st, minor_r * math.sin(ph)))
            p = rot @ p + Vector((cx, cy, cz))
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for i in range(maj_seg):
        i1 = (i + 1) % maj_seg
        for j in range(min_seg):
            j1 = (j + 1) % min_seg
            f = bm.faces.new((rings[i][j], rings[i1][j], rings[i1][j1], rings[i][j1]))
            f.smooth = True
            for lp, uvv in zip(f.loops, (
                (i / maj_seg / uv_scale, j / min_seg),
                ((i + 1) / maj_seg / uv_scale, j / min_seg),
                ((i + 1) / maj_seg / uv_scale, (j + 1) / min_seg),
                (i / maj_seg / uv_scale, (j + 1) / min_seg),
            )):
                lp[uv].uv = uvv


def parallel_frames(pts):
    """Compute smooth parallel-transport (tangent, normal, binormal) frames along a polyline."""
    n = len(pts)
    tangents = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-7:
            t = Vector((0, 0, 1))
        tangents.append(t.normalized())
    ref = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.88 else Vector((1, 0, 0))
    nrm = tangents[0].cross(ref).normalized()
    frames = []
    for t in tangents:
        nrm = nrm - t * nrm.dot(t)
        if nrm.length < 1e-6:
            alt = Vector((1, 0, 0)) if abs(t.x) < 0.8 else Vector((0, 1, 0))
            nrm = t.cross(alt)
        nrm.normalize()
        bn = t.cross(nrm).normalized()
        frames.append((t, nrm, bn))
    return frames


def add_tube(bm, pts, radii, sides=8, cap_start=True, cap_end=True, uv_scale=0.6):
    """Sweep a circular tapering tube along `pts` with `radii` using parallel transport frames."""
    if len(pts) < 2:
        return
    uv = ensure_uv(bm)
    frames = parallel_frames(pts)
    rings = []
    s = 0.0
    v_coords = []
    for i, (p, r, (t, nrm, bn)) in enumerate(zip(pts, radii, frames)):
        if i > 0:
            s += (pts[i] - pts[i - 1]).length
        v_coords.append(s / uv_scale)
        ring = []
        for k in range(sides):
            a = math.tau * k / sides
            ring.append(bm.verts.new(p + (nrm * math.cos(a) + bn * math.sin(a)) * r))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(sides):
            k1 = (k + 1) % sides
            f = bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))
            f.smooth = True
            for lp, uvv in zip(f.loops, (
                (k / sides, v_coords[i]),
                ((k + 1) / sides, v_coords[i]),
                ((k + 1) / sides, v_coords[i + 1]),
                (k / sides, v_coords[i + 1]),
            )):
                lp[uv].uv = uvv
    if cap_start:
        f = bm.faces.new(list(reversed(rings[0])))
        for lp in f.loops:
            lp[uv].uv = (0.5, 0.0)
    if cap_end:
        f = bm.faces.new(rings[-1])
        for lp in f.loops:
            lp[uv].uv = (0.5, 1.0)


def cubic_bezier(p0, p1, p2, p3, t):
    u = 1.0 - t
    return (u ** 3) * p0 + 3 * (u ** 2) * t * p1 + 3 * u * (t ** 2) * p2 + (t ** 3) * p3


def add_scroll_handle(bm, side_x, z_bot, z_top, r_bot, r_top, reach_x, tube_r=0.015, ring_r=0.068, ring_z=0.77, ring_x=0.312):
    """Sculpted Beaux-Arts S-scroll urn handle + rosette mounting boss + hanging laurel torus ring on side_x (+1/-1)."""
    sx = side_x
    # Rosette mounting boss on the bowl belly
    boss_r = tube_r * 2.55
    boss_pts = [
        Vector((sx * (ring_x - 0.025), 0.0, ring_z)),
        Vector((sx * (ring_x + 0.008), 0.0, ring_z)),
        Vector((sx * (ring_x + 0.024), 0.0, ring_z)),
        Vector((sx * (ring_x + 0.032), 0.0, ring_z)),
    ]
    boss_rad = [boss_r * 0.95, boss_r, boss_r * 0.68, boss_r * 0.25]
    add_tube(bm, boss_pts, boss_rad, sides=12, cap_start=True, cap_end=True)

    # Ornate lower-to-upper sweeping S-scroll arm
    p0 = Vector((sx * (r_bot - 0.018), 0.0, z_bot))
    p1 = Vector((sx * (reach_x + 0.015), 0.0, z_bot + 0.02))
    p2 = Vector((sx * (reach_x + 0.038), 0.0, z_top - 0.04))
    p3 = Vector((sx * (r_top - 0.010), 0.0, z_top))
    steps = 12
    pts = [cubic_bezier(p0, p1, p2, p3, i / steps) for i in range(steps + 1)]
    rads = [tube_r * (0.78 + 0.42 * math.sin(math.pi * (i / steps) ** 0.85)) for i in range(steps + 1)]
    add_tube(bm, pts, rads, sides=7, cap_start=True, cap_end=True)

    # Tight upper scroll volute eye curl
    eye_c = Vector((sx * (reach_x - 0.010), 0.0, z_top - 0.035))
    eye_pts = []
    eye_rads = []
    for i in range(8):
        t = i / 7.0
        ang = t * math.pi * 1.65
        rr = 0.028 * (1.0 - 0.45 * t)
        eye_pts.append(eye_c + Vector((sx * rr * math.cos(ang), 0.0, rr * math.sin(ang))))
        eye_rads.append(tube_r * (0.72 - 0.30 * t))
    add_tube(bm, eye_pts, eye_rads, sides=6, cap_start=True, cap_end=True)

    # Hanging laurel torus ring suspended beneath the rosette boss
    if ring_r > 0:
        ring_center = Vector((sx * (ring_x + 0.028), 0.0, ring_z - ring_r * 0.90))
        add_torus_ring(
            bm, ring_center, major_r=ring_r, minor_r=tube_r * 0.62,
            maj_seg=18, min_seg=6, axis='X', tilt_rad=sx * math.radians(-10.0),
        )


def add_soil_mound(bm, radius, z_edge, z_peak, rings=5, segs=22, seed=1.0):
    uv = ensure_uv(bm)
    center_v = bm.verts.new(Vector((0.0, 0.0, z_peak + 0.008 * noise.noise(Vector((seed, 0.0, 0.0))))))
    ring_vs = []
    for ri in range(1, rings + 1):
        t = ri / rings
        rr = radius * t
        z_base = z_peak + (z_edge - z_peak) * (t ** 1.65)
        row = []
        for k in range(segs):
            a = math.tau * k / segs
            x = rr * math.cos(a)
            y = rr * math.sin(a)
            bump = 0.011 * (1.0 - 0.65 * t) * noise.noise(Vector((x * 11.0 + seed, y * 11.0, seed * 2.0)))
            row.append(bm.verts.new(Vector((x, y, z_base + bump))))
        ring_vs.append(row)
    # center fan
    for k in range(segs):
        k1 = (k + 1) % segs
        f = bm.faces.new((center_v, ring_vs[0][k], ring_vs[0][k1]))
        f.smooth = True
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x * 3 + 0.5, lp.vert.co.y * 3 + 0.5)
    for ri in range(len(ring_vs) - 1):
        r0, r1 = ring_vs[ri], ring_vs[ri + 1]
        for k in range(segs):
            k1 = (k + 1) % segs
            f = bm.faces.new((r0[k], r1[k], r1[k1], r0[k1]))
            f.smooth = True
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co.x * 3 + 0.5, lp.vert.co.y * 3 + 0.5)


# ====================================================================== 1. hall:palm_urn

def add_palm_leaflet(bm, origin, dir_vec, side_vec, up_vec, length, max_width, droop, vfold_angle):
    """Add a graceful 3D curved, tapering, V-folded Kentia palm leaflet (10 tris, 3 curved segments + tip)."""
    uv = ensure_uv(bm)
    # 3 stations along leaflet length + pointed tip
    stations = [
        (0.00, 0.22,  0.00),
        (0.32, 1.00,  0.09),
        (0.68, 0.68, -0.18),
    ]
    rows = []
    sin_v = math.sin(vfold_angle)
    cos_v = math.cos(vfold_angle)
    for s, wf, arch in stations:
        hw = max_width * 0.5 * wf
        pos = origin + dir_vec * (length * s) + up_vec * (length * (arch * 0.42 - droop * (s ** 2.05)))
        v_left = bm.verts.new(pos - side_vec * (hw * cos_v) + up_vec * (hw * sin_v))
        v_mid = bm.verts.new(pos)
        v_right = bm.verts.new(pos + side_vec * (hw * cos_v) + up_vec * (hw * sin_v))
        rows.append((s, v_left, v_mid, v_right))
    tip_pos = origin + dir_vec * length + up_vec * (length * (-droop * 1.15 - 0.04))
    v_tip = bm.verts.new(tip_pos)

    for i in range(len(rows) - 1):
        s0, l0, m0, r0 = rows[i]
        s1, l1, m1, r1 = rows[i + 1]
        f1 = bm.faces.new((l0, m0, m1, l1))
        f2 = bm.faces.new((m0, r0, r1, m1))
        f1.smooth = True
        f2.smooth = True
        for lp, uvv in zip(f1.loops, ((0.0, s0), (0.5, s0), (0.5, s1), (0.0, s1))):
            lp[uv].uv = uvv
        for lp, uvv in zip(f2.loops, ((0.5, s0), (1.0, s0), (1.0, s1), (0.5, s1))):
            lp[uv].uv = uvv
    s_last, ll, ml, rl = rows[-1]
    f1 = bm.faces.new((ll, ml, v_tip))
    f2 = bm.faces.new((ml, rl, v_tip))
    f1.smooth = True
    f2.smooth = True
    for lp, uvv in zip(f1.loops, ((0.0, s_last), (0.5, s_last), (0.5, 1.0))):
        lp[uv].uv = uvv
    for lp, uvv in zip(f2.loops, ((0.5, s_last), (1.0, s_last), (0.5, 1.0))):
        lp[uv].uv = uvv


def build_palm_urn(mats):
    rng = random.Random(1910)
    root = make_root('hall:palm_urn')

    # --- 1. Stepped verde-marble plinth (z = 0.000 .. 0.422, base 0.62 x 0.62)
    bm_plinth = bmesh.new()
    plinth_levels = [
        (0.000, 0.310),
        (0.062, 0.310),
        (0.072, 0.292),
        (0.095, 0.272),
        (0.118, 0.240),
        (0.132, 0.246),
        (0.144, 0.232),
        (0.326, 0.232),  # die block (index 6 -> 7 gets recessed panels)
        (0.338, 0.244),
        (0.362, 0.266),
        (0.386, 0.282),
        (0.414, 0.282),
        (0.422, 0.272),
    ]
    add_stepped_plinth(bm_plinth, plinth_levels, chamfer_scale=0.055, recess_band=6)
    finalize_mesh('hall:palm_urn:plinth', bm_plinth, mats['hallVerde'], root, sharp_deg=38.0)

    # --- 2. Turned & gadrooned fluted patinated-bronze chalice bowl (z = 0.422 .. 1.028)
    bm_bowl = bmesh.new()
    bowl_profile = [
        (0.205, 0.422),
        (0.212, 0.442),
        (0.188, 0.468),
        (0.152, 0.500),
        (0.122, 0.538),
        (0.118, 0.566),
        (0.150, 0.596),
        (0.208, 0.628),
        (0.258, 0.665),
        (0.288, 0.706),
        (0.296, 0.746),
        (0.284, 0.782),
        (0.266, 0.822),
        (0.256, 0.866),
        (0.262, 0.912),
        (0.282, 0.954),
        (0.305, 0.986),
        (0.322, 1.012),
        (0.312, 1.026),
        (0.292, 1.008),
        (0.278, 0.962),
    ]

    def palm_gadroon(phi, r, z, i):
        # 16 bold rounded classical gadroon lobes on lower belly (z = 0.58..0.775)
        if 0.58 <= z <= 0.775:
            t = (z - 0.58) / (0.775 - 0.58)
            env = math.sin(math.pi * t) ** 0.75
            lobe = (abs(math.cos(8.0 * phi)) ** 0.72) - 0.42
            return 0.022 * env * lobe
        # Subtle delicate upright concave fluting on upper neck (z = 0.81..0.955)
        if 0.81 <= z <= 0.955:
            t = (z - 0.81) / (0.955 - 0.81)
            env = math.sin(math.pi * t) ** 0.9
            flute = math.cos(16.0 * phi)
            return 0.0045 * env * flute
        return 0.0

    add_lathe_gadroon(bm_bowl, bowl_profile, segs=64, cap_bottom=True, cap_top=True, uv_scale=0.65, flute_fn=palm_gadroon)
    finalize_mesh('hall:palm_urn:bowl', bm_bowl, mats['hallBronze'], root, sharp_deg=68.0)

    # --- 3. Gilt mouldings, waist collar, beaded lip, & twin scrolled laurel-ring handles
    bm_gilt = bmesh.new()
    # 5 torus collar rings — seated cleanly into the bronze curve (zero dark shadow gap)
    add_torus_ring(bm_gilt, (0, 0, 0.432), major_r=0.210, minor_r=0.015, maj_seg=28, min_seg=6, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 0.556), major_r=0.123, minor_r=0.013, maj_seg=24, min_seg=6, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 0.782), major_r=0.285, minor_r=0.015, maj_seg=28, min_seg=6, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 0.996), major_r=0.308, minor_r=0.015, maj_seg=32, min_seg=6, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 1.022), major_r=0.320, minor_r=0.024, maj_seg=32, min_seg=6, axis='Z')
    # Twin monumental scrolled handles + rosette bosses + hanging laurel rings
    for sx in (-1.0, 1.0):
        add_scroll_handle(
            bm_gilt, sx,
            z_bot=0.735, z_top=1.002,
            r_bot=0.295, r_top=0.312, reach_x=0.405,
            tube_r=0.016, ring_r=0.068, ring_z=0.782, ring_x=0.292,
        )
    finalize_mesh('hall:palm_urn:gilt', bm_gilt, mats['hallGilt'], root, sharp_deg=44.0)

    # --- 4. Dark soil mound inside the rim (kept well inside bronze inner wall r ~ 0.278..0.292!)
    bm_soil = bmesh.new()
    add_soil_mound(bm_soil, radius=0.264, z_edge=0.962, z_peak=1.032, rings=5, segs=22, seed=4.2)
    finalize_mesh('hall:palm_urn:soil', bm_soil, mats['hallSoil'], root, smooth_all=True)

    # --- 5. Kentia Palm canes & arching petioles (hallPalmStem)
    bm_stems = bmesh.new()
    bm_fronds = bmesh.new()

    # 8 gracefully curving fibrous ringed canes fanning outward from the soil
    n_canes = 8
    cane_tops = []
    for ci in range(n_canes):
        az = math.tau * ci / n_canes + rng.uniform(-0.22, 0.22)
        base_r = 0.018 if ci == 0 else rng.uniform(0.032, 0.082)
        cane_h = 0.92 if ci == 0 else rng.uniform(0.46, 0.80)
        lean = 0.04 if ci == 0 else rng.uniform(0.08, 0.17)
        r0 = rng.uniform(0.022, 0.028)
        r_top = rng.uniform(0.012, 0.0155)
        pts = []
        rads = []
        steps = 8
        for s in range(steps + 1):
            t = s / steps
            rad_out = base_r + lean * (t ** 1.35)
            swirl = az + 0.14 * math.sin(t * math.pi) * rng.uniform(-1, 1)
            z = 0.93 + cane_h * t
            pts.append(Vector((rad_out * math.cos(swirl), rad_out * math.sin(swirl), z)))
            # subtle bamboo-like Kentia leaf-scar rings along the cane, tapering gently at crownshaft
            ring_swell = 1.0 + (0.09 if s % 2 == 1 and 0 < s < steps else 0.0)
            rads.append((r0 + (r_top - r0) * t) * ring_swell)
        # Smooth rounded dome cap on the cane tip so no flat horizontal step ever shows beside petioles
        tip_dir = (pts[-1] - pts[-2]).normalized()
        pts.append(pts[-1] + tip_dir * (r_top * 0.8))
        rads.append(r_top * 0.48)
        add_tube(bm_stems, pts, rads, sides=7, cap_start=True, cap_end=True, uv_scale=0.35)
        cane_tops.append((pts[-2], tip_dir, az, r_top))

    # 19 lush arching pinnate fronds in 3 balanced radial tiers + base rosette cover (3.12m tall x ~1.12m radius!)
    frond_specs = []
    # Tier A: 5 inner upright fountain fronds (crown peak z ~ 3.12m)
    for k in range(5):
        frond_specs.append(dict(
            tier=0,
            az=math.tau * k / 5 + 0.18 + rng.uniform(-0.18, 0.18),
            cane_idx=k % n_canes,
            petiole_len=rng.uniform(0.44, 0.54),
            rachis_len=rng.uniform(0.82, 0.96),
            elev_start=math.radians(rng.uniform(82, 88)),
            droop_total=math.radians(rng.uniform(34, 48)),
            n_pairs=12,
            max_leaf_len=rng.uniform(0.25, 0.30),
            max_leaf_w=rng.uniform(0.038, 0.046),
        ))
    # Tier B: 8 mid broad sweeping canopy fronds (canopy radius ~ 1.05..1.16m)
    for k in range(8):
        frond_specs.append(dict(
            tier=1,
            az=math.tau * k / 8 + 0.42 + rng.uniform(-0.16, 0.16),
            cane_idx=(k + 1) % n_canes,
            petiole_len=rng.uniform(0.28, 0.38),
            rachis_len=rng.uniform(0.72, 0.84),
            elev_start=math.radians(rng.uniform(66, 76)),
            droop_total=math.radians(rng.uniform(64, 80)),
            n_pairs=12,
            max_leaf_len=rng.uniform(0.27, 0.33),
            max_leaf_w=rng.uniform(0.042, 0.050),
        ))
    # Tier C: 6 lower graceful skirt fronds fanning outward & covering urn soil from balcony view!
    for k in range(6):
        frond_specs.append(dict(
            tier=2,
            az=math.tau * k / 6 + 0.08 + rng.uniform(-0.18, 0.18),
            cane_idx=(k + 2) % n_canes,
            petiole_len=rng.uniform(0.20, 0.28),
            rachis_len=rng.uniform(0.62, 0.74),
            elev_start=math.radians(rng.uniform(48, 60)),
            droop_total=math.radians(rng.uniform(70, 86)),
            n_pairs=11,
            max_leaf_len=rng.uniform(0.25, 0.31),
            max_leaf_w=rng.uniform(0.040, 0.048),
        ))

    # Remove stiff upright agave-like spikes; replace with 8 softly arching trailing understory fern blades
    for k in range(8):
        az = math.tau * k / 8 + 0.28 + rng.uniform(-0.20, 0.20)
        elev = math.radians(rng.uniform(12, 26))
        horiz = Vector((math.cos(az), math.sin(az), 0.0))
        fwd = (horiz * math.cos(elev) + Vector((0, 0, math.sin(elev)))).normalized()
        side = Vector((-math.sin(az), math.cos(az), 0.0))
        up = side.cross(fwd).normalized()
        origin = Vector((0.055 * math.cos(az), 0.055 * math.sin(az), 1.012))
        # Graceful outward-arching small palm leaflet curving naturally over the inner rim
        add_palm_leaflet(bm_fronds, origin, fwd, side, up, rng.uniform(0.24, 0.34), rng.uniform(0.055, 0.072), droop=0.58, vfold_angle=math.radians(22))

    for fs in frond_specs:
        c_top, c_dir, _c_az, c_rtop = cane_tops[fs['cane_idx']]
        # Anchor petiole centered cleanly INSIDE the cane crownshaft axis (zero flat step notch!)
        anchor = c_top - c_dir * 0.09
        az = fs['az']
        horiz = Vector((math.cos(az), math.sin(az), 0.0))
        side_h = Vector((-math.sin(az), math.cos(az), 0.0))
        sway_roll = rng.uniform(-0.14, 0.14)

        # Smooth unified spine across petiole + rachis
        total_len = fs['petiole_len'] + fs['rachis_len']
        pet_frac = fs['petiole_len'] / total_len
        n_spine = 14
        spine_pts = [anchor]
        cur = anchor.copy()
        seg_len = total_len / n_spine
        for i in range(1, n_spine + 1):
            t = i / n_spine
            elev = fs['elev_start'] - fs['droop_total'] * (t ** 1.48)
            step_dir = horiz * math.cos(elev) + Vector((0, 0, math.sin(elev)))
            step_dir = (step_dir + side_h * (sway_roll * 0.25 * math.sin(t * math.pi))).normalized()
            # Smoothly blend base of petiole with cane axis so there is zero kink at the crownshaft
            if t < 0.28:
                blend = (1.0 - (t / 0.28)) ** 1.2
                step_dir = step_dir.lerp(c_dir, 0.85 * blend).normalized()
            cur = cur + step_dir * seg_len
            spine_pts.append(cur.copy())

        pet_end_idx = max(2, int(round(n_spine * pet_frac)))
        # Petiole mesh (hallPalmStem) — matches cane crownshaft width cleanly for seamless transition
        pet_pts = spine_pts[:pet_end_idx + 1]
        pet_rads = [c_rtop * 0.90 + (0.0070 - c_rtop * 0.90) * (i / max(1, len(pet_pts) - 1)) for i in range(len(pet_pts))]
        add_tube(bm_stems, pet_pts, pet_rads, sides=6, cap_start=True, cap_end=False, uv_scale=0.35)

        # Rachis mesh (hallPalmFrond) — slim tapering central ridge
        rach_pts = spine_pts[pet_end_idx:]
        rach_rads = [0.0072 * (1.0 - 0.78 * (i / max(1, len(rach_pts) - 1))) for i in range(len(rach_pts))]
        add_tube(bm_fronds, rach_pts, rach_rads, sides=3, cap_start=False, cap_end=True, uv_scale=0.5)

        # Sample smooth spline positions along rachis for pairs of V-folded leaflets
        rframes = parallel_frames(rach_pts)
        n_pairs = fs['n_pairs']
        for pi in range(n_pairs):
            u = (pi + 0.15) / (n_pairs + 0.25)
            fidx = u * (len(rach_pts) - 1)
            i0 = min(int(fidx), len(rach_pts) - 2)
            frac = fidx - i0
            pos = rach_pts[i0].lerp(rach_pts[i0 + 1], frac)
            tang = rframes[i0][0].lerp(rframes[i0 + 1][0], frac).normalized()
            world_up = Vector((0, 0, 1))
            lat = tang.cross(world_up)
            if lat.length < 1e-4:
                lat = side_h.copy()
            else:
                lat.normalize()
            up_loc = lat.cross(tang).normalized()

            # Natural Kentia silhouette envelope: shorter at base & tip, lush in middle
            env = math.sin(math.pi * (0.10 + 0.86 * u)) ** 0.72
            llen = fs['max_leaf_len'] * env * rng.uniform(0.92, 1.07)
            lw = fs['max_leaf_w'] * (0.65 + 0.35 * env) * rng.uniform(0.92, 1.08)
            # Forward sweep angle sharpens toward frond tip
            fwd_ang = math.radians(58.0 - 28.0 * u + rng.uniform(-4.0, 4.0))
            vfold = math.radians(rng.uniform(17.0, 26.0))
            # Outer leaflets droop more gracefully than erect inner leaflets
            l_droop = (0.28 + 0.26 * u + 0.10 * fs['tier']) * rng.uniform(0.85, 1.15)

            for sgn in (-1.0, 1.0):
                dihedral = math.radians(rng.uniform(8.0, 20.0))
                ldir = (
                    tang * math.cos(fwd_ang)
                    + lat * (sgn * math.sin(fwd_ang) * math.cos(dihedral))
                    + up_loc * (math.sin(fwd_ang) * math.sin(dihedral))
                ).normalized()
                lside = ldir.cross(up_loc)
                if lside.length < 1e-4:
                    lside = tang.copy()
                else:
                    lside.normalize()
                lup = lside.cross(ldir).normalized()
                add_palm_leaflet(bm_fronds, pos, ldir, lside, lup, llen, lw, l_droop, vfold)

    finalize_mesh('hall:palm_urn:stems', bm_stems, mats['hallPalmStem'], root, sharp_deg=55.0)
    finalize_mesh('hall:palm_urn:fronds', bm_fronds, mats['hallPalmFrond'], root, smooth_all=True)
    return root


# ====================================================================== 2. hall:bay_urn

def add_cupped_leaf(bm, origin, forward, side, up, length, width, cup=0.22):
    """4-tri rounded elliptical cupped 3D bay/olive leaf (6 perimeter verts — zero spiky diamond corners!)."""
    uv = ensure_uv(bm)
    hw = width * 0.5
    v_base = bm.verts.new(origin)
    p_low = origin + forward * (length * 0.30) + up * (length * 0.05)
    p_high = origin + forward * (length * 0.72) + up * (length * 0.02)
    v_ll = bm.verts.new(p_low - side * (hw * 0.90) + up * (hw * cup))
    v_lr = bm.verts.new(p_low + side * (hw * 0.90) + up * (hw * cup))
    v_hl = bm.verts.new(p_high - side * (hw * 0.84) + up * (hw * cup * 0.85))
    v_hr = bm.verts.new(p_high + side * (hw * 0.84) + up * (hw * cup * 0.85))
    v_tip = bm.verts.new(origin + forward * length - up * (length * 0.10))

    tris = [
        ((v_base, v_ll, v_hl), ((0.5, 0.0), (0.08, 0.30), (0.10, 0.72))),
        ((v_base, v_hl, v_tip), ((0.5, 0.0), (0.10, 0.72), (0.5, 1.0))),
        ((v_base, v_hr, v_lr), ((0.5, 0.0), (0.90, 0.72), (0.92, 0.30))),
        ((v_base, v_tip, v_hr), ((0.5, 0.0), (0.5, 1.0), (0.90, 0.72))),
    ]
    for verts, uvs in tris:
        f = bm.faces.new(verts)
        f.smooth = True
        for lp, uvv in zip(f.loops, uvs):
            lp[uv].uv = uvv


def build_bay_urn(mats):
    rng = random.Random(1914)
    root = make_root('hall:bay_urn')

    # --- 1. Stepped verde-marble plinth (z = 0.000 .. 0.312, base 0.44 x 0.44)
    bm_plinth = bmesh.new()
    plinth_levels = [
        (0.000, 0.220),
        (0.046, 0.220),
        (0.056, 0.204),
        (0.074, 0.186),
        (0.090, 0.168),
        (0.100, 0.162),
        (0.242, 0.162),  # die block (recessed faces)
        (0.254, 0.174),
        (0.278, 0.194),
        (0.304, 0.198),
        (0.312, 0.190),
    ]
    add_stepped_plinth(bm_plinth, plinth_levels, chamfer_scale=0.06, recess_band=5)
    finalize_mesh('hall:bay_urn:plinth', bm_plinth, mats['hallVerde'], root, sharp_deg=38.0)

    # --- 2. Gadrooned bronze doorway urn (z = 0.312 .. 0.766)
    bm_bowl = bmesh.new()
    bowl_profile = [
        (0.148, 0.312),
        (0.152, 0.330),
        (0.128, 0.354),
        (0.096, 0.388),
        (0.090, 0.416),
        (0.126, 0.444),
        (0.176, 0.482),
        (0.208, 0.526),
        (0.214, 0.568),
        (0.198, 0.614),
        (0.178, 0.660),
        (0.184, 0.706),
        (0.206, 0.742),
        (0.224, 0.762),
        (0.202, 0.768),
        (0.182, 0.735),
    ]

    def bay_gadroon(phi, r, z, i):
        if 0.435 <= z <= 0.605:
            t = (z - 0.435) / (0.605 - 0.435)
            env = math.sin(math.pi * t) ** 0.78
            lobe = (abs(math.cos(6.0 * phi)) ** 0.72) - 0.42  # 12 bold lobes aligned to 48 segs!
            return 0.017 * env * lobe
        return 0.0

    add_lathe_gadroon(bm_bowl, bowl_profile, segs=48, cap_bottom=True, cap_top=True, uv_scale=0.55, flute_fn=bay_gadroon)
    finalize_mesh('hall:bay_urn:bowl', bm_bowl, mats['hallBronze'], root, sharp_deg=68.0)

    # --- 3. Gilt rim, waist collars & twin compact ring handles
    bm_gilt = bmesh.new()
    add_torus_ring(bm_gilt, (0, 0, 0.322), major_r=0.154, minor_r=0.011, maj_seg=22, min_seg=5, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 0.408), major_r=0.095, minor_r=0.010, maj_seg=20, min_seg=5, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 0.608), major_r=0.203, minor_r=0.011, maj_seg=24, min_seg=5, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 0.768), major_r=0.224, minor_r=0.016, maj_seg=26, min_seg=6, axis='Z')
    for sx in (-1.0, 1.0):
        # Rosette boss + hanging laurel ring (clean compact doorway silhouette)
        boss_pts = [
            Vector((sx * 0.194, 0.0, 0.606)),
            Vector((sx * 0.214, 0.0, 0.606)),
            Vector((sx * 0.226, 0.0, 0.606)),
        ]
        add_tube(bm_gilt, boss_pts, [0.028, 0.030, 0.014], sides=8, cap_start=True, cap_end=True)
        add_torus_ring(
            bm_gilt, (sx * 0.222, 0.0, 0.556), major_r=0.048, minor_r=0.008,
            maj_seg=14, min_seg=5, axis='X', tilt_rad=sx * math.radians(-8.0),
        )
    finalize_mesh('hall:bay_urn:gilt', bm_gilt, mats['hallGilt'], root, sharp_deg=44.0)

    # --- 4. Dark soil mound (kept safely inside bronze inner wall r ~ 0.182..0.198!)
    bm_soil = bmesh.new()
    add_soil_mound(bm_soil, radius=0.174, z_edge=0.728, z_peak=0.772, rings=4, segs=18, seed=9.7)
    finalize_mesh('hall:bay_urn:soil', bm_soil, mats['hallSoil'], root, smooth_all=True)

    # --- 5. Twisted multi-stem Mediterranean bay/olive trunk & inner branches
    bm_trunk = bmesh.new()
    branch_tips = []
    # Two intertwined sinuous primary stems rising from soil to z ~ 1.12
    for si in range(2):
        phase = si * math.pi + 0.3
        pts = []
        rads = []
        steps = 10
        for i in range(steps + 1):
            t = i / steps
            ang = phase + t * math.pi * 1.45
            twist_r = 0.028 * math.sin(t * math.pi * 0.92) + 0.008
            z = 0.71 + 0.44 * t
            wob = 0.012 * math.sin(t * math.tau + si)
            pts.append(Vector((twist_r * math.cos(ang) + wob, twist_r * math.sin(ang), z)))
            rads.append(0.025 * (1.0 - 0.38 * t))
        add_tube(bm_trunk, pts, rads, sides=7, cap_start=True, cap_end=True, uv_scale=0.35)
        fork_origin = pts[-1]
        # 4 organic crooked branches radiating from each intertwined stem top
        for bi in range(4):
            baz = phase + bi * (math.tau / 4) + rng.uniform(-0.35, 0.35)
            belev = math.radians(rng.uniform(28, 66))
            blen = rng.uniform(0.24, 0.36)
            mid_dir = Vector((math.cos(baz) * math.cos(belev), math.sin(baz) * math.cos(belev), math.sin(belev)))
            p0 = fork_origin + Vector((0, 0, -0.02))
            p1 = p0 + mid_dir * (blen * 0.52) + Vector((rng.uniform(-0.025, 0.025), rng.uniform(-0.025, 0.025), 0.02))
            p2 = p0 + mid_dir * blen + Vector((rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03), 0.01))
            add_tube(bm_trunk, [p0, p1, p2], [0.013, 0.009, 0.005], sides=5, cap_start=True, cap_end=True, uv_scale=0.3)
            branch_tips.append(p1)
            branch_tips.append(p2)

    # Central slender upright leader stem for height
    pts_c = [Vector((0.006, -0.008, 0.72)), Vector((-0.014, 0.012, 1.04)), Vector((0.008, 0.006, 1.38)), Vector((0.0, 0.0, 1.56))]
    add_tube(bm_trunk, pts_c, [0.017, 0.013, 0.009, 0.005], sides=6, cap_start=True, cap_end=True, uv_scale=0.35)
    branch_tips.extend([Vector((0, 0, 1.56)), Vector((0.02, 0.01, 1.44))])

    finalize_mesh('hall:bay_urn:trunk', bm_trunk, mats['hallPalmStem'], root, sharp_deg=52.0)

    # --- 6. Sculpted airy layered Mediterranean crown (960 individual 3D rounded elliptical bay leaves!)
    bm_leaves = bmesh.new()
    crown_center = Vector((0.0, 0.0, 1.345))
    rx, ry, rz = 0.425, 0.425, 0.340

    # Build 14 sculpted sub-cluster lobes distributed organically around the crown shell so it reads
    # airy, hand-clipped, and multi-layered — NEVER a smooth sphere!
    cluster_centers = []
    # Top cap lobe
    cluster_centers.append((Vector((0.0, 0.0, 1.345 + rz * 0.72)), 0.140, 72))
    # Upper ring (5 lobes)
    for k in range(5):
        a = math.tau * k / 5 + rng.uniform(-0.20, 0.20)
        rr = rx * rng.uniform(0.46, 0.56)
        zz = 1.345 + rz * rng.uniform(0.32, 0.52)
        cluster_centers.append((Vector((rr * math.cos(a), rr * math.sin(a), zz)), rng.uniform(0.140, 0.168), 76))
    # Equatorial ring (6 lobes)
    for k in range(6):
        a = math.tau * k / 6 + 0.35 + rng.uniform(-0.18, 0.18)
        rr = rx * rng.uniform(0.60, 0.72)
        zz = 1.345 + rz * rng.uniform(-0.10, 0.14)
        cluster_centers.append((Vector((rr * math.cos(a), rr * math.sin(a), zz)), rng.uniform(0.145, 0.178), 78))
    # Lower rim tufts (4 lobes slightly tucked to glimpse the twisted trunk underneath)
    for k in range(4):
        a = math.tau * k / 4 + 0.15 + rng.uniform(-0.22, 0.22)
        rr = rx * rng.uniform(0.42, 0.54)
        zz = 1.345 - rz * rng.uniform(0.34, 0.46)
        cluster_centers.append((Vector((rr * math.cos(a), rr * math.sin(a), zz)), rng.uniform(0.120, 0.145), 54))

    total_leaves_target = 960
    raw_sum = sum(n for _, _, n in cluster_centers)
    for cpos, crad, count in cluster_centers:
        n_leaves = max(30, int(round(count * total_leaves_target / raw_sum)))
        # Golden-angle Fibonacci distribution over the organic sub-tuft surface
        ga = math.pi * (3.0 - math.sqrt(5.0))
        for i in range(n_leaves):
            t = (i + 0.5) / n_leaves
            y_loc = 1.0 - 2.0 * t
            rad_xy = math.sqrt(max(0.0, 1.0 - y_loc * y_loc))
            th = ga * i + rng.uniform(-0.25, 0.25)
            local_dir = Vector((rad_xy * math.cos(th), rad_xy * math.sin(th), y_loc)).normalized()
            shell_r = crad * rng.uniform(0.55, 1.08)
            pos = cpos + local_dir * shell_r
            # Clamp gently within overall sculpted clipped egg profile with slight natural tufts
            rel = Vector(((pos.x - crown_center.x) / rx, (pos.y - crown_center.y) / ry, (pos.z - crown_center.z) / rz))
            if rel.length > 1.08:
                rel = rel.normalized() * rng.uniform(0.94, 1.06)
                pos = Vector((crown_center.x + rel.x * rx, crown_center.y + rel.y * ry, crown_center.z + rel.z * rz))

            out_dir = (pos - crown_center).normalized()
            # Slightly tilted upward & randomized so individual leaves catch sparkling light facets
            jitter = Vector((rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), rng.uniform(-0.35, 0.60)))
            fwd = (out_dir * 0.72 + local_dir * 0.35 + jitter * 0.55).normalized()
            up_ref = Vector((0, 0, 1)) if abs(fwd.z) < 0.88 else Vector((1, 0, 0))
            side = fwd.cross(up_ref).normalized()
            up = side.cross(fwd).normalized()
            roll = rng.uniform(-0.65, 0.65)
            side, up = (side * math.cos(roll) + up * math.sin(roll)), (up * math.cos(roll) - side * math.sin(roll))
            llen = rng.uniform(0.068, 0.105)
            lwid = llen * rng.uniform(0.42, 0.54)
            add_cupped_leaf(bm_leaves, pos - fwd * (llen * 0.18), fwd, side, up, llen, lwid, cup=rng.uniform(0.18, 0.34))

    finalize_mesh('hall:bay_urn:leaves', bm_leaves, mats['hallPalmFrond'], root, smooth_all=True)
    return root


# ====================================================================== 3. hall:floral_vase

def add_sculpted_rose(bm, center, axis_dir, radius, n_inner=4, n_mid=5, n_outer=6, open_factor=1.0, seed=0):
    """Build a lush, tightly cupped 3D Victorian garden rose / peony from 4 staggered nested whorls
    of broad, overlapping, velvety inward-cradled petals (zero flat origami star flare!)."""
    rng = random.Random(seed)
    uv = ensure_uv(bm)
    up = axis_dir.normalized()
    ref = Vector((1, 0, 0)) if abs(up.x) < 0.85 else Vector((0, 1, 0))
    tx = up.cross(ref).normalized()
    ty = up.cross(tx).normalized()

    whorls = [
        # (count, base_r, petal_len, petal_w, tilt_deg, curl_out, phase, z_lift)
        (n_inner,     radius * 0.08, radius * 0.42, radius * 0.56,  8.0 +  6.0 * open_factor, -0.22, 0.00, 0.08),
        (n_inner + 1, radius * 0.14, radius * 0.54, radius * 0.72, 18.0 +  9.0 * open_factor, -0.10, 0.62, 0.04),
        (n_mid,       radius * 0.21, radius * 0.66, radius * 0.86, 30.0 + 11.0 * open_factor,  0.04, 1.18, 0.00),
        (n_outer,     radius * 0.28, radius * 0.76, radius * 0.96, 44.0 + 12.0 * open_factor,  0.16, 1.75,-0.04),
    ]
    for cnt, br, plen, pw, tilt_deg, curl_out, ph, zl in whorls:
        tilt = math.radians(tilt_deg)
        for k in range(cnt):
            az = ph + math.tau * k / cnt + rng.uniform(-0.12, 0.12)
            radial = tx * math.cos(az) + ty * math.sin(az)
            tangent = -tx * math.sin(az) + ty * math.cos(az)
            base_p = center + radial * br + up * (radius * zl)

            pdir = (up * math.cos(tilt) + radial * math.sin(tilt)).normalized()
            pnorm = (radial * math.cos(tilt) - up * math.sin(tilt)).normalized()
            pl = plen * rng.uniform(0.95, 1.06)
            hw = pw * 0.52 * rng.uniform(0.95, 1.06)
            # Plush cupped petal cradling inward around the center bud, lip curling softly outward
            p_mid = base_p + pdir * (pl * 0.52) + pnorm * (hw * 0.18)
            p_rim = base_p + pdir * (pl * 0.88) + pnorm * (pl * curl_out * 0.65)
            tip_p = base_p + pdir * pl + pnorm * (pl * curl_out)

            v_b = bm.verts.new(base_p)
            v_ll = bm.verts.new(p_mid - tangent * (hw * 0.92) - pnorm * (hw * 0.36))
            v_lr = bm.verts.new(p_mid + tangent * (hw * 0.92) - pnorm * (hw * 0.36))
            v_hl = bm.verts.new(p_rim - tangent * (hw * 0.72) - pnorm * (hw * 0.16))
            v_hr = bm.verts.new(p_rim + tangent * (hw * 0.72) - pnorm * (hw * 0.16))
            v_t = bm.verts.new(tip_p)

            for verts, uvs in (
                ((v_b, v_ll, v_hl), ((0.5, 0.0), (0.06, 0.50), (0.18, 0.88))),
                ((v_b, v_hl, v_t), ((0.5, 0.0), (0.18, 0.88), (0.5, 1.0))),
                ((v_b, v_hr, v_lr), ((0.5, 0.0), (0.82, 0.88), (0.94, 0.50))),
                ((v_b, v_t, v_hr), ((0.5, 0.0), (0.5, 1.0), (0.82, 0.88))),
            ):
                f = bm.faces.new(verts)
                f.smooth = True
                for lp, uvv in zip(f.loops, uvs):
                    lp[uv].uv = uvv


def build_floral_vase(mats):
    rng = random.Random(1912)
    root = make_root('hall:floral_vase')

    # --- 1. Fluted bone-china pedestal urn body (z = 0.048 .. 0.362)
    bm_porc = bmesh.new()
    vase_profile = [
        (0.068, 0.048),
        (0.056, 0.072),
        (0.048, 0.098),
        (0.066, 0.125),
        (0.118, 0.168),
        (0.144, 0.214),
        (0.140, 0.256),
        (0.110, 0.296),
        (0.094, 0.328),
        (0.114, 0.356),
        (0.126, 0.366),
        (0.088, 0.325),
    ]

    def vase_flute(phi, r, z, i):
        if 0.125 <= z <= 0.275:
            t = (z - 0.125) / (0.275 - 0.125)
            env = math.sin(math.pi * t) ** 0.85
            return 0.0075 * env * math.cos(12.0 * phi)  # 12 silky sinusoidal flutes (zero flat facets!)
        return 0.0

    add_lathe_gadroon(bm_porc, vase_profile, segs=72, cap_bottom=True, cap_top=True, uv_scale=0.35, flute_fn=vase_flute)
    finalize_mesh('hall:floral_vase:porcelain', bm_porc, mats['hallPorcelain'], root, smooth_all=True)

    # --- 2. Gilt-bronze pedestal foot (r = 0.13m), collars, lip rim & twin delicate swan-scroll handles
    bm_gilt = bmesh.new()
    foot_profile = [
        (0.130, 0.000),
        (0.130, 0.016),
        (0.116, 0.024),
        (0.098, 0.036),
        (0.072, 0.048),
    ]
    add_lathe_gadroon(bm_gilt, foot_profile, segs=28, cap_bottom=True, cap_top=False, uv_scale=0.3)
    # Waist, shoulder & lip collars
    add_torus_ring(bm_gilt, (0, 0, 0.098), major_r=0.052, minor_r=0.007, maj_seg=22, min_seg=5, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 0.260), major_r=0.141, minor_r=0.0075, maj_seg=26, min_seg=5, axis='Z')
    add_torus_ring(bm_gilt, (0, 0, 0.368), major_r=0.132, minor_r=0.010, maj_seg=28, min_seg=6, axis='Z')
    # Twin elegant high-arched swan/scroll handles
    for sx in (-1.0, 1.0):
        p0 = Vector((sx * 0.132, 0.0, 0.228))
        p1 = Vector((sx * 0.190, 0.0, 0.258))
        p2 = Vector((sx * 0.186, 0.0, 0.398))
        p3 = Vector((sx * 0.102, 0.0, 0.352))
        pts = [cubic_bezier(p0, p1, p2, p3, i / 12.0) for i in range(13)]
        rads = [0.0065 + 0.0028 * math.sin(math.pi * (i / 12.0)) for i in range(13)]
        add_tube(bm_gilt, pts, rads, sides=6, cap_start=True, cap_end=True, uv_scale=0.25)
    finalize_mesh('hall:floral_vase:gilt', bm_gilt, mats['hallGilt'], root, sharp_deg=42.0)

    # --- 3. Arching lush emerald foliage collar, stems & graceful ruscus sprigs (hallPalmFrond)
    bm_fol = bmesh.new()
    # Recessed dark green stem-bed disk inside mouth (safely inside inner porcelain wall!)
    add_soil_mound(bm_fol, radius=0.084, z_edge=0.335, z_peak=0.366, rings=2, segs=12, seed=2.0)

    # 12 broad glossy camellia/rose collar leaves rising cleanly OVER the gilt rim (zero rim clipping!)
    for k in range(12):
        az = math.tau * k / 12 + rng.uniform(-0.18, 0.18)
        elev = math.radians(rng.uniform(18, 38))
        horiz = Vector((math.cos(az), math.sin(az), 0.0))
        fwd = (horiz * math.cos(elev) + Vector((0, 0, math.sin(elev)))).normalized()
        side = Vector((-math.sin(az), math.cos(az), 0.0))
        up = side.cross(fwd).normalized()
        origin = Vector((0.058 * math.cos(az), 0.058 * math.sin(az), 0.378))
        add_cupped_leaf(bm_fol, origin, fwd, side, up, rng.uniform(0.11, 0.155), rng.uniform(0.056, 0.078), cup=0.28)

    # 9 arching ruscus/eucalyptus sprigs rising to ~0.72m & arching clearly above the gilt lip
    sprig_specs = [
        # (az_deg, elev_deg, droop_deg, length, n_pairs)
        (18,  80, 32, 0.39, 6),
        (110, 76, 36, 0.37, 6),
        (215, 78, 34, 0.38, 6),
        (305, 72, 40, 0.33, 5),
        (55,  54, 52, 0.28, 5),
        (145, 50, 56, 0.29, 5),
        (235, 52, 54, 0.27, 5),
        (332, 56, 50, 0.26, 5),
        (85,  42, 54, 0.24, 4),
    ]
    for az_d, el_d, dr_d, slen, npairs in sprig_specs:
        az = math.radians(az_d + rng.uniform(-10, 10))
        horiz = Vector((math.cos(az), math.sin(az), 0.0))
        side_h = Vector((-math.sin(az), math.cos(az), 0.0))
        pts = [Vector((0.025 * math.cos(az), 0.025 * math.sin(az), 0.365))]
        cur = pts[0].copy()
        nseg = 6
        for i in range(1, nseg + 1):
            t = i / nseg
            elev = math.radians(el_d) - math.radians(dr_d) * (t ** 1.35)
            d = (horiz * math.cos(elev) + Vector((0, 0, math.sin(elev)))).normalized()
            cur = cur + d * (slen / nseg)
            pts.append(cur.copy())
        rads = [0.0042 * (1.0 - 0.65 * (i / nseg)) for i in range(nseg + 1)]
        add_tube(bm_fol, pts, rads, sides=4, cap_start=False, cap_end=True, uv_scale=0.25)
        for pi in range(npairs):
            u = 0.25 + 0.72 * (pi / max(1, npairs - 1))
            fidx = u * (len(pts) - 1)
            i0 = min(int(fidx), len(pts) - 2)
            p = pts[i0].lerp(pts[i0 + 1], fidx - i0)
            tang = (pts[i0 + 1] - pts[i0]).normalized()
            for sgn in (-1.0, 1.0):
                ldir = (tang * 0.62 + side_h * (sgn * 0.78) + Vector((0, 0, 0.14))).normalized()
                lside = ldir.cross(Vector((0, 0, 1)))
                if lside.length < 1e-4:
                    lside = tang
                else:
                    lside.normalize()
                lup = lside.cross(ldir).normalized()
                scale = 1.0 - 0.35 * u
                add_cupped_leaf(bm_fol, p, ldir, lside, lup, 0.056 * scale, 0.028 * scale, cup=0.22)

    finalize_mesh('hall:floral_vase:foliage', bm_fol, mats['hallPalmFrond'], root, smooth_all=True)

    # --- 4. Multi-petal 3D sculpted blossoms in Warm Ivory/Champagne & Deep Crimson
    bm_warm = bmesh.new()
    bm_crim = bmesh.new()

    # Hand-choreographed asymmetric 1910s floral dome (base z = 0.37 .. apex z = 0.68, lush from all 360 deg + top!)
    blooms = [
        # (x, y, z, radius, is_crimson, open_factor)
        # Crown hero blooms
        ( 0.00,  0.00, 0.635, 0.068, False, 1.00),
        ( 0.075, 0.035, 0.595, 0.062, True,  0.92),
        (-0.068, 0.042, 0.585, 0.060, True,  0.88),
        ( 0.012,-0.080, 0.578, 0.060, False, 0.90),
        (-0.025, 0.088, 0.568, 0.056, False, 0.86),
        # Upper mid ring (alternating ivory & crimson)
        ( 0.132,-0.020, 0.525, 0.058, False, 0.95),
        ( 0.095, 0.108, 0.518, 0.054, False, 0.84),
        (-0.098, 0.105, 0.510, 0.056, True,  0.90),
        (-0.138,-0.018, 0.506, 0.058, False, 0.94),
        (-0.085,-0.112, 0.498, 0.058, True,  0.92),
        ( 0.078,-0.115, 0.504, 0.056, True,  0.88),
        # Lower overflowing skirt ring embracing the gilt rim
        ( 0.165, 0.065, 0.438, 0.054, True,  0.85),
        ( 0.145,-0.105, 0.432, 0.052, False, 0.82),
        ( 0.005,-0.168, 0.426, 0.056, False, 0.88),
        (-0.142,-0.105, 0.434, 0.054, False, 0.85),
        (-0.168, 0.058, 0.438, 0.054, True,  0.86),
        (-0.085, 0.155, 0.440, 0.052, False, 0.80),
        ( 0.062, 0.158, 0.436, 0.054, True,  0.84),
        # Tight accent buds peeking higher/wider for naturalistic floral rhythm
        ( 0.048,-0.032, 0.658, 0.038, True,  0.22),
        (-0.048,-0.025, 0.642, 0.038, False, 0.25),
        ( 0.115, 0.040, 0.558, 0.040, False, 0.30),
        (-0.115,-0.060, 0.548, 0.040, True,  0.28),
        ( 0.042, 0.118, 0.556, 0.040, True,  0.26),
        (-0.042,-0.132, 0.542, 0.038, False, 0.28),
    ]
    dome_origin = Vector((0.0, 0.0, 0.36))
    for i, (x, y, z, rad, is_crim, open_f) in enumerate(blooms):
        pos = Vector((x, y, z))
        axis = (pos - dome_origin + Vector((0, 0, 0.14))).normalized()
        target_bm = bm_crim if is_crim else bm_warm
        if rad >= 0.058:
            add_sculpted_rose(target_bm, pos, axis, rad, n_inner=4, n_mid=5, n_outer=6, open_factor=open_f, seed=100 + i)
        elif rad >= 0.048:
            add_sculpted_rose(target_bm, pos, axis, rad, n_inner=4, n_mid=5, n_outer=5, open_factor=open_f, seed=100 + i)
        else:
            add_sculpted_rose(target_bm, pos, axis, rad, n_inner=4, n_mid=4, n_outer=4, open_factor=open_f, seed=100 + i)

    finalize_mesh('hall:floral_vase:flowers_warm', bm_warm, mats['hallFlowerWarm'], root, smooth_all=True)
    finalize_mesh('hall:floral_vase:flowers_crimson', bm_crim, mats['hallFlowerCrimson'], root, smooth_all=True)
    return root


# ====================================================================== bounds / QA / preview renders

def world_bounds(root):
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in root.children_recursive:
        if o.type != 'MESH':
            continue
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mn.x = min(mn.x, wc.x)
            mn.y = min(mn.y, wc.y)
            mn.z = min(mn.z, wc.z)
            mx.x = max(mx.x, wc.x)
            mx.y = max(mx.y, wc.y)
            mx.z = max(mx.z, wc.z)
    return mn, mx


def render_previews(roots, preview_dir):
    os.makedirs(preview_dir, exist_ok=True)
    C.setup_cycles(samples=48, w=1200, h=900)
    C.set_world((0.28, 0.25, 0.22), strength=0.65)
    C.add_cyclorama(color=(0.56, 0.52, 0.47), back=6.5, radius=4.0, width=40.0, height=16.0, front=20.0, rough=0.88)

    # Warm museum sunlit gallery lighting (key sun + soft warm fill + cool rim)
    C.add_area('key', (-3.2, -3.6, 5.2), (0.0, 0.0, 1.4), size=2.8, energy=520.0, color=(1.0, 0.90, 0.74))
    C.add_area('fill', (3.6, -2.2, 2.8), (0.0, 0.0, 1.2), size=3.5, energy=180.0, color=(0.82, 0.89, 1.0))
    C.add_area('rim', (0.8, 3.8, 4.0), (0.0, 0.0, 1.5), size=2.6, energy=260.0, color=(1.0, 0.94, 0.84))

    def set_visible(root_obj, visible):
        root_obj.hide_render = not visible
        for ch in root_obj.children_recursive:
            ch.hide_render = not visible

    # Layout the 3 hero assets side-by-side cleanly for lineup shots
    palm, bay, vase = roots
    palm.location = Vector((-1.35, 0.0, 0.0))
    bay.location = Vector((0.72, 0.0, 0.0))
    vase.location = Vector((1.78, -0.25, 0.0))

    # 1. Eye-level 3/4 lineup shot
    C.add_camera(loc=(0.45, -5.25, 1.65), target=(0.15, 0.0, 1.38), lens=42.0, name='cam_lineup')
    C.render_still(os.path.join(preview_dir, 'botany_lineup_eye.png'))

    # 2. Elevated balcony-angle view (matching looking down from 6m balcony!)
    C.add_camera(loc=(0.60, -4.60, 4.85), target=(0.15, 0.0, 1.15), lens=40.0, name='cam_balcony')
    C.render_still(os.path.join(preview_dir, 'botany_lineup_balcony.png'))

    # 3. Close-up of Palm Urn + Gadrooning + Handles + Fronds
    set_visible(palm, True)
    set_visible(bay, False)
    set_visible(vase, False)
    palm.location = Vector((0.0, 0.0, 0.0))
    C.add_camera(loc=(1.55, -2.25, 1.22), target=(0.0, 0.0, 0.92), lens=50.0, name='cam_palm_urn')
    C.render_still(os.path.join(preview_dir, 'botany_palm_urn_closeup.png'))

    # 4. Close-up of Bay Urn topiary crown & twisted trunk
    set_visible(palm, False)
    set_visible(bay, True)
    bay.location = Vector((0.0, 0.0, 0.0))
    C.add_camera(loc=(1.15, -1.95, 1.30), target=(0.0, 0.0, 1.05), lens=50.0, name='cam_bay_closeup')
    C.render_still(os.path.join(preview_dir, 'botany_bay_urn_closeup.png'))

    # 5. Close-up of Floral Vase bouquet (eye-level 3/4)
    set_visible(bay, False)
    set_visible(vase, True)
    vase.location = Vector((0.0, 0.0, 0.0))
    C.add_camera(loc=(0.48, -0.88, 0.62), target=(0.0, 0.0, 0.36), lens=52.0, name='cam_vase_closeup')
    C.render_still(os.path.join(preview_dir, 'botany_floral_vase_closeup.png'))

    # Restore exact export state
    for r in roots:
        set_visible(r, True)
        r.location = Vector((0.0, 0.0, 0.0))


# ====================================================================== main

def main():
    C.reset_scene()
    mats = build_materials()
    roots = [
        build_palm_urn(mats),
        build_bay_urn(mats),
        build_floral_vase(mats),
    ]

    bpy.context.view_layer.update()
    all_export = []
    over_budget = []
    for r in roots:
        children = [o for o in r.children_recursive if o.type == 'MESH']
        for ch in children:
            C.log(f"  part {ch['name']} ({ch['mat']}): {C.tri_count([ch])} tris")
        t = C.tri_count(children)
        lim = TRI_LIMITS[r['name']]
        print(f"TRIS {r['name']} {t}", flush=True)
        C.log(f"{r['name']}: {t} triangles, {C.vert_count(children)} vertices (limit {lim})")
        if t > lim:
            over_budget.append(f"{r['name']}: {t} > {lim}")
        mn, mx = world_bounds(r)
        dims = mx - mn
        C.log(f"{r['name']} bounds min=({mn.x:.3f}, {mn.y:.3f}, {mn.z:.3f}) max=({mx.x:.3f}, {mx.y:.3f}, {mx.z:.3f}) dims=({dims.x:.3f} x {dims.y:.3f} x {dims.z:.3f})")
        all_export.append(r)
        all_export.extend(children)
    if over_budget:
        raise SystemExit('TRI LIMIT EXCEEDED: ' + ', '.join(over_budget))

    os.makedirs(EXPORT_OUT, exist_ok=True)
    glb_path = os.path.join(EXPORT_OUT, GLB_NAME)
    C.remove_outputs(EXPORT_OUT, [GLB_NAME])
    C.export_glb(glb_path, all_export, vertex_colors=False, images=False)

    if PREVIEW_DIR:
        render_previews(roots, os.path.abspath(PREVIEW_DIR))


if __name__ == '__main__':
    main()
