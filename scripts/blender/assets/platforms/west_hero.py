"""Grand Meridian Terminal — Restored Grandeur: West Platforms Hero Pack (6 nodes in one GLB).

Run headless with Blender 5.2 LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python-exit-code 1 \
      --python scripts/blender/assets/platforms/west_hero.py -- --out public/platforms
Add `--sheet <abs_png_path> --samples 32` to render a 3x2 Cycles studio contact sheet.

Coordinate & Export Contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  - Every top-level asset is an Empty at (0, 0, 0) with root['name'] = '<node>', grounded z=0, front -Y (glTF +Z).
  - Nodes:
      1. plat:departure_terrace  Marble bistro table, 2 bentwood/cognac chairs, teapot & cups on tray,
                                 newspaper, brass menu easel (`platMenuBoard` UV [0..1]).
      2. plat:coffee_cart        Spoked wheels, panelled walnut body, marble counter, striped canopy
                                 (`platCanopyStripe`), copper espresso urn, glass pastry cloche,
                                 croissants & tarts, cup stack, tied newspaper stack.
      3. plat:palm_urn           Fluted bronze chalice urn on cream limestone plinth + Kentia palm.
      4. plat:olive_urn          Ribbed Tuscan terracotta & bronze planter + twisted Mediterranean olive tree.
      5. plat:cypress_urn        Carved limestone & bronze urn + slender Italian cypress.
      6. plat:floral_planter     Rectangular limestone & brass floral trough + cream/terracotta roses.
"""
import math
import os
import random
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
HALL_DIR = os.path.normpath(os.path.join(SCRIPT_DIR, '..', 'hall'))
BLENDER_DIR = os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..'))
sys.path.insert(0, HALL_DIR)
sys.path.insert(0, BLENDER_DIR)

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import botany as B  # noqa: E402
import common as C  # noqa: E402
import vignettes as V  # noqa: E402

TRI_LIMITS = {
    'plat:departure_terrace': 20000,
    'plat:coffee_cart': 22000,
    'plat:palm_urn': 14000,
    'plat:olive_urn': 14000,
    'plat:cypress_urn': 14000,
    'plat:floral_planter': 14000,
}

EXTRA_MATS = {
    'hallSoil', 'hallPalmStem', 'hallPalmFrond', 'hallFlowerWarm',
    'platMenuBoard', 'platCopper', 'platTerracotta', 'platCanopyStripe',
    'platOliveLeaf', 'platCypressLeaf', 'platPastry', 'platFlowerTerracotta',
}
V.VALID_MATS.update(EXTRA_MATS)
V.UV_SCALE.update({
    'platCopper': 0.55,
    'platTerracotta': 0.55,
    'platCanopyStripe': 0.6,
    'platPastry': 0.25,
    'hallSoil': 0.8,
})


# ====================================================================== materials (Cycles look-dev)

def make_materials():
    M = V.materials()
    M['hallSoil'] = V.make_mat('hallSoil', (0.045, 0.030, 0.019), rough=0.94)
    M['hallPalmStem'] = V.make_mat('hallPalmStem', (0.115, 0.105, 0.048), rough=0.68)
    M['hallPalmFrond'] = V.make_mat('hallPalmFrond', (0.068, 0.175, 0.045), rough=0.44, coat=0.08)
    M['hallPalmFrond'].use_backface_culling = False
    M['hallFlowerWarm'] = V.make_mat('hallFlowerWarm', (0.93, 0.86, 0.72), rough=0.52)
    M['hallFlowerWarm'].use_backface_culling = False

    M['platCopper'] = V.make_mat('platCopper', (0.82, 0.42, 0.22), rough=0.22, metal=0.96)
    M['platTerracotta'] = V.make_mat('platTerracotta', (0.28, 0.085, 0.038), rough=0.82)
    M['platOliveLeaf'] = V.make_mat('platOliveLeaf', (0.21, 0.27, 0.17), rough=0.54)
    M['platOliveLeaf'].use_backface_culling = False
    M['platCypressLeaf'] = V.make_mat('platCypressLeaf', (0.042, 0.102, 0.046), rough=0.58)
    M['platCypressLeaf'].use_backface_culling = False
    M['platPastry'] = V.make_mat('platPastry', (0.62, 0.34, 0.11), rough=0.44, coat=0.18)
    M['platFlowerTerracotta'] = V.make_mat('platFlowerTerracotta', (0.76, 0.28, 0.17), rough=0.52)
    M['platFlowerTerracotta'].use_backface_culling = False

    # Procedural striped awning canvas preview (cream & deep sunlit sage-verde stripes)
    can = V.make_mat('platCanopyStripe', (0.90, 0.84, 0.70), rough=0.86)
    can.use_backface_culling = False
    nt = can.node_tree
    b = C.principled(can)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'X'
    wave.inputs['Scale'].default_value = 3.2
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'CONSTANT'
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.14, 0.26, 0.20, 1.0)
    ramp.color_ramp.elements[1].position = 0.5
    ramp.color_ramp.elements[1].color = (0.92, 0.86, 0.72, 1.0)
    nt.links.new(tc.outputs['UV'], wave.inputs['Vector'])
    nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    M['platCanopyStripe'] = can

    # Procedural menu board preview (deep Prussian verde with fine gilt lines)
    mb = V.make_mat('platMenuBoard', (0.035, 0.072, 0.064), rough=0.38, coat=0.14)
    nt = mb.node_tree
    b = C.principled(mb)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    br = nt.nodes.new('ShaderNodeTexBrick')
    br.offset = 0.0
    br.inputs['Scale'].default_value = 3.2
    br.inputs['Row Height'].default_value = 0.22
    br.inputs['Brick Width'].default_value = 0.90
    br.inputs['Mortar Size'].default_value = 0.015
    br.inputs['Color1'].default_value = (0.032, 0.068, 0.060, 1.0)
    br.inputs['Color2'].default_value = (0.044, 0.088, 0.076, 1.0)
    br.inputs['Mortar'].default_value = (0.78, 0.62, 0.28, 1.0)
    nt.links.new(tc.outputs['UV'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    M['platMenuBoard'] = mb
    return M


def merge_finalize(name, bms, mat, root, sharp_deg=42.0, auto_uv=True, smooth_all=False):
    bm = V.merge_bms(bms)
    if smooth_all:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.normal_update()
        if auto_uv:
            V.box_uv(bm, scale=V.UV_SCALE.get(mat['mat'], 0.7))
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        me.update()
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        o['name'] = name
        o['mat'] = mat['mat']
        C.link(o, root)
        return o
    return V.finalize_mesh(name, bm, mat, root, sharp_deg=sharp_deg, auto_uv=auto_uv)


def torus_bm(center, major_r, minor_r, maj_seg=28, min_seg=7, axis='Z', tilt_rad=0.0):
    bm = bmesh.new()
    B.add_torus_ring(bm, center, major_r, minor_r, maj_seg=maj_seg, min_seg=min_seg, axis=axis, tilt_rad=tilt_rad)
    return bm


def tube_bm(pts, radii, sides=8, cap_start=True, cap_end=True):
    bm = bmesh.new()
    B.add_tube(bm, [Vector(p) for p in pts], radii, sides=sides, cap_start=cap_start, cap_end=cap_end)
    return bm


def bezier_bm(p0, p1, p2, p3, r0, r1, r_mid=None, steps=14, sides=8):
    p0, p1, p2, p3 = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
    pts = [B.cubic_bezier(p0, p1, p2, p3, i / steps) for i in range(steps + 1)]
    rads = []
    for i in range(steps + 1):
        t = i / steps
        if r_mid is None:
            rads.append(r0 + (r1 - r0) * t)
        else:
            rads.append((1 - t) ** 2 * r0 + 2 * (1 - t) * t * r_mid + t ** 2 * r1)
    return tube_bm(pts, rads, sides=sides)


def fluted_lathe_bm(profile, segs=48, flute_fn=None, cap_bot=True, cap_top=True, uv_scale=0.6):
    bm = bmesh.new()
    B.add_lathe_gadroon(bm, profile, segs=segs, cap_bottom=cap_bot, cap_top=cap_top, uv_scale=uv_scale, flute_fn=flute_fn)
    return bm


def add_bentwood_chair(walnut, brass, leather, center_xy, yaw_rad):
    """Sculpted 1910 Viennese bentwood & cognac-leather café chair grounded at z=0."""
    xf = Matrix.Translation((center_xy[0], center_xy[1], 0.0)) @ Matrix.Rotation(yaw_rad, 4, 'Z')
    # Circular bevelled wooden seat rim (z = 0.440 .. 0.466, r = 0.215)
    walnut.append(V.revolve_profile([
        (0.01, 0.436), (0.205, 0.436), (0.218, 0.446), (0.218, 0.460), (0.202, 0.466), (0.01, 0.466),
    ], nseg=24, xform=xf))
    # Plush cognac leather seat cushion (z = 0.460 .. 0.488)
    leather.append(V.revolve_profile([
        (0.188, 0.460), (0.194, 0.474), (0.172, 0.485), (0.095, 0.491), (0.008, 0.492),
    ], nseg=22, xform=xf, cap_bot=False))
    # Brass tack perimeter piping ring around cushion seam
    bm_br = torus_bm((0, 0, 0.466), 0.193, 0.005, maj_seg=24, min_seg=5)
    bm_br.transform(xf)
    brass.append(bm_br)

    # 2 flared turned front legs (front = local -Y)
    for sx in (-1.0, 1.0):
        p0 = xf @ Vector((sx * 0.175, -0.175, 0.0))
        p1 = xf @ Vector((sx * 0.155, -0.145, 0.16))
        p2 = xf @ Vector((sx * 0.142, -0.130, 0.36))
        p3 = xf @ Vector((sx * 0.142, -0.130, 0.446))
        walnut.append(bezier_bm(p0, p1, p2, p3, 0.012, 0.018, r_mid=0.015, steps=8, sides=7))
        bm_f = V.revolve_profile([(0.013, 0.0), (0.014, 0.028)], nseg=10, xform=Matrix.Translation(p0))
        brass.append(bm_f)

    # Circular steam-bent brass/wood leg stretcher ring at z = 0.18
    bm_str = torus_bm((0, -0.01, 0.185), 0.158, 0.008, maj_seg=22, min_seg=5)
    bm_str.transform(xf)
    walnut.append(bm_str)

    # Continuous sweeping steam-bent rear leg -> hoop backrest arch!
    hoop_pts = [
        (-0.185, 0.195, 0.0),
        (-0.155, 0.155, 0.24),
        (-0.152, 0.148, 0.46),
        (-0.168, 0.195, 0.65),
        (-0.152, 0.228, 0.80),
        (-0.082, 0.242, 0.875),
        (0.0,    0.246, 0.892),
        (0.082,  0.242, 0.875),
        (0.152,  0.228, 0.80),
        (0.168,  0.195, 0.65),
        (0.152,  0.148, 0.46),
        (0.155,  0.155, 0.24),
        (0.185,  0.195, 0.0),
    ]
    walnut.append(V.sweep_tube([xf @ Vector(p) for p in hoop_pts], 0.0145, nseg=7, smooth_samples=3))
    # Rear brass ferrules
    for sx in (-0.185, 0.185):
        p = xf @ Vector((sx, 0.195, 0.0))
        brass.append(V.revolve_profile([(0.014, 0.0), (0.015, 0.028)], nseg=10, xform=Matrix.Translation(p)))

    # Inner curved steam-bent backrest arch + horizontal waist brace
    inner_pts = [
        (-0.105, 0.168, 0.465),
        (-0.118, 0.212, 0.64),
        (-0.092, 0.232, 0.77),
        (0.0,    0.238, 0.818),
        (0.092,  0.232, 0.77),
        (0.118,  0.212, 0.64),
        (0.105,  0.168, 0.465),
    ]
    walnut.append(V.sweep_tube([xf @ Vector(p) for p in inner_pts], 0.011, nseg=6, smooth_samples=3))
    walnut.append(tube_bm([xf @ Vector((-0.148, 0.180, 0.56)), xf @ Vector((0.148, 0.180, 0.56))], [0.009, 0.009], sides=6))


# ====================================================================== 1. plat:departure_terrace

def build_departure_terrace(M):
    """Flagship West grand-hotel bistro seating vignette (~2.80 x 2.00 m), grounded z=0.
    Returns `(root, objs, teapot_spout_tip_blender)`.
    """
    root = V.make_root('plat:departure_terrace')
    cream, bronze, brass, gilt, walnut, leather, porc, news = [], [], [], [], [], [], [], []

    # --- 1. Circular honed cream marble bistro table (Ø 0.92 m, top z = 0.740 m)
    cream.append(V.revolve_profile([
        (0.01, 0.706), (0.456, 0.706), (0.462, 0.720), (0.460, 0.735), (0.448, 0.740), (0.01, 0.740),
    ], nseg=36))
    # Brass rim collar band hugging table edge
    brass.append(V.revolve_profile([
        (0.458, 0.704), (0.466, 0.708), (0.466, 0.734), (0.456, 0.738),
    ], nseg=36, cap_bot=False, cap_top=False))
    # Sculpted cast-bronze pedestal column & 3 arched cabriole tripod feet grounded at z=0.0
    bronze.append(V.revolve_profile([
        (0.088, 0.115), (0.105, 0.155), (0.072, 0.215), (0.056, 0.295),
        (0.074, 0.355), (0.052, 0.425), (0.044, 0.560), (0.076, 0.640),
        (0.145, 0.692), (0.175, 0.708),
    ], nseg=24))
    gilt.append(torus_bm((0, 0, 0.355), 0.075, 0.008, maj_seg=22, min_seg=5))
    for k in range(3):
        a = math.tau * k / 3 + math.pi / 6
        ca, sa = math.cos(a), math.sin(a)
        bronze.append(bezier_bm(
            (0.082 * ca, 0.082 * sa, 0.155),
            (0.195 * ca, 0.195 * sa, 0.195),
            (0.285 * ca, 0.285 * sa, 0.085),
            (0.325 * ca, 0.325 * sa, 0.022),
            0.028, 0.020, r_mid=0.022, steps=12, sides=7,
        ))
        # Gilt lion-paw foot disc seated flat at z=0.0
        gilt.append(V.revolve_profile([(0.030, 0.0), (0.032, 0.012), (0.022, 0.026)], nseg=12,
                                      xform=Matrix.Translation((0.328 * ca, 0.328 * sa, 0.0))))

    # --- 2. Two bentwood & cognac-leather café chairs angled conversationally
    add_bentwood_chair(walnut, brass, leather, (-0.79, 0.08), math.radians(-104.0))
    add_bentwood_chair(walnut, brass, leather, (0.76, -0.06), math.radians(108.0))

    # --- 3. Scalloped brass serving tray on table (z = 0.740 m) + porcelain teapot & 2 teacups
    tc = Vector((-0.09, 0.04, 0.740))
    xf_tray = Matrix.Translation(tc)
    brass.append(V.revolve_profile([
        (0.01, 0.0), (0.172, 0.0), (0.184, 0.010), (0.194, 0.022),
        (0.186, 0.024), (0.172, 0.008), (0.01, 0.008),
    ], nseg=28, xform=xf_tray))
    for sx in (-1.0, 1.0):
        brass.append(bezier_bm(
            tc + Vector((sx * 0.186, -0.038, 0.020)),
            tc + Vector((sx * 0.214, -0.022, 0.030)),
            tc + Vector((sx * 0.214,  0.022, 0.030)),
            tc + Vector((sx * 0.186,  0.038, 0.020)),
            0.0055, 0.0055, steps=8, sides=5,
        ))

    # Porcelain teapot centered slightly back on tray
    tp_base = tc + Vector((-0.055, 0.038, 0.008))
    xf_tp = Matrix.Translation(tp_base)
    porc.append(V.revolve_profile([
        (0.044, 0.0), (0.048, 0.012), (0.072, 0.044), (0.076, 0.078),
        (0.056, 0.114), (0.036, 0.130), (0.042, 0.138), (0.034, 0.144),
        (0.028, 0.156), (0.014, 0.168), (0.016, 0.176), (0.005, 0.186),
    ], nseg=22, xform=xf_tp))
    gilt.append(torus_bm(tp_base + Vector((0, 0, 0.138)), 0.042, 0.0035, maj_seg=20, min_seg=5))
    # Teapot S-curve spout facing front-right (-Y, +X) -> exact tip reported for steam!
    sp_dir = Vector((0.86, -0.51, 0.0)).normalized()
    p0 = tp_base + sp_dir * 0.062 + Vector((0, 0, 0.052))
    p1 = tp_base + sp_dir * 0.112 + Vector((0, 0, 0.048))
    p2 = tp_base + sp_dir * 0.125 + Vector((0, 0, 0.118))
    p3 = tp_base + sp_dir * 0.150 + Vector((0, 0, 0.142))
    porc.append(bezier_bm(p0, p1, p2, p3, 0.014, 0.007, r_mid=0.010, steps=10, sides=7))
    teapot_spout_tip = p3.copy()
    # Teapot curved ear handle opposite spout
    porc.append(bezier_bm(
        tp_base - sp_dir * 0.056 + Vector((0, 0, 0.115)),
        tp_base - sp_dir * 0.118 + Vector((0, 0, 0.128)),
        tp_base - sp_dir * 0.122 + Vector((0, 0, 0.050)),
        tp_base - sp_dir * 0.066 + Vector((0, 0, 0.046)),
        0.0075, 0.0075, steps=10, sides=6,
    ))

    # Two porcelain teacups & saucers on tray
    for ox, oy, hang in ((0.088, 0.048, 0.4), (0.040, -0.072, -1.1)):
        cp = tc + Vector((ox, oy, 0.008))
        xf_c = Matrix.Translation(cp)
        porc.append(V.revolve_profile([
            (0.032, 0.0), (0.056, 0.008), (0.062, 0.015), (0.040, 0.009),
        ], nseg=18, xform=xf_c))
        porc.append(V.revolve_profile([
            (0.024, 0.008), (0.036, 0.032), (0.042, 0.058), (0.038, 0.062), (0.030, 0.018),
        ], nseg=18, xform=xf_c))
        gilt.append(torus_bm(cp + Vector((0, 0, 0.058)), 0.041, 0.0022, maj_seg=18, min_seg=4))
        hd = Vector((math.cos(hang), math.sin(hang), 0.0))
        porc.append(bezier_bm(
            cp + hd * 0.036 + Vector((0, 0, 0.050)),
            cp + hd * 0.058 + Vector((0, 0, 0.048)),
            cp + hd * 0.058 + Vector((0, 0, 0.024)),
            cp + hd * 0.030 + Vector((0, 0, 0.022)),
            0.004, 0.004, steps=7, sides=5,
        ))

    # --- 4. Folded 1910 newspaper on table (clean planar [0..1] UV!)
    xf_news = Matrix.Translation((0.23, -0.17, 0.740)) @ Matrix.Rotation(math.radians(24.0), 4, 'Z')
    news.append(V.folded_newspaper_bm(w=0.27, d=0.20, arch_h=0.007, curl=0.004, xform=xf_news, thickness=0.005))

    # --- 5. Slim brass standing menu easel (balanced scale, spaced gracefully from right chair)
    ez_xf = Matrix.Translation((1.22, -0.22, 0.0)) @ Matrix.Rotation(math.radians(-18.0), 4, 'Z')
    # Front 2 tapered brass tripod legs + rear kickstand leg grounded cleanly at z=0.0
    for sx in (-1.0, 1.0):
        p_bot = ez_xf @ Vector((sx * 0.23, -0.12, 0.0))
        p_top = ez_xf @ Vector((sx * 0.04, 0.04, 1.32))
        brass.append(tube_bm([p_bot, p_top], [0.010, 0.008], sides=8))
        gilt.append(V.revolve_profile([(0.014, 0.0), (0.015, 0.016), (0.009, 0.028)], nseg=10, xform=Matrix.Translation(p_bot)))
    # Rear kickstand strut
    brass.append(tube_bm([ez_xf @ Vector((0.0, 0.30, 0.0)), ez_xf @ Vector((0.0, 0.04, 1.24))], [0.010, 0.008], sides=8))
    gilt.append(V.revolve_profile([(0.014, 0.0), (0.015, 0.016), (0.009, 0.028)], nseg=10, xform=Matrix.Translation(ez_xf @ Vector((0.0, 0.30, 0.0)))))
    # Crown ball finial + lower horizontal support ledge & stretcher
    gilt.append(V.uv_sphere_bm(0.019, seg=12, rings=8, center=ez_xf @ Vector((0.0, 0.04, 1.34))))
    brass.append(tube_bm([ez_xf @ Vector((-0.16, -0.065, 0.62)), ez_xf @ Vector((0.16, -0.065, 0.62))], [0.0085, 0.0085], sides=7))
    brass.append(tube_bm([ez_xf @ Vector((-0.20, -0.105, 0.30)), ez_xf @ Vector((0.20, -0.105, 0.30))], [0.0065, 0.0065], sides=6))

    # Sloped menu frame resting squarely on support ledge (0.44 W x 0.58 H)
    tilt = math.radians(10.0)
    xf_board = ez_xf @ Matrix.Translation((0.0, -0.032, 0.915)) @ Matrix.Rotation(-tilt, 4, 'X')
    walnut.append(V.bevel_box(0.46, 0.026, 0.60, bev=0.005, center=(0, 0, 0), xform=xf_board))
    xf_mf = xf_board @ V.face_matrix((0.0, -0.017, 0.0), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    brass.append(V.make_frame_rect(0.44, 0.58, 0.018, 0.026, xf_mf))

    objs = [
        merge_finalize('plat:departure_terrace:marble', cream, M['hallCream'], root, sharp_deg=38.0),
        merge_finalize('plat:departure_terrace:bronze', bronze, M['hallBronze'], root, sharp_deg=42.0),
        merge_finalize('plat:departure_terrace:brass', brass, M['hallBrass'], root, sharp_deg=40.0),
        merge_finalize('plat:departure_terrace:gilt', gilt, M['hallGilt'], root, sharp_deg=42.0),
        merge_finalize('plat:departure_terrace:walnut', walnut, M['hallWalnut'], root, sharp_deg=40.0),
        merge_finalize('plat:departure_terrace:leather', leather, M['hallLeatherCognac'], root, sharp_deg=48.0),
        merge_finalize('plat:departure_terrace:porcelain', porc, M['hallPorcelain'], root, smooth_all=True),
        merge_finalize('plat:departure_terrace:newspaper', news, M['hallPaperNews'], root, sharp_deg=60.0, auto_uv=False),
    ]

    # Planar UV [0..1] menu easel face (`platMenuBoard`)
    xf_quad = xf_board @ V.face_matrix((0.0, -0.020, 0.0), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    objs.append(V.uv_quad('plat:departure_terrace:menu_screen', 0.39, 0.53, M['platMenuBoard'], root, xf_quad))

    V.ground_root(root, 0.0)
    return root, objs, teapot_spout_tip


# ====================================================================== 2. plat:coffee_cart

def add_spoked_wheel(walnut, brass, iron, center, radius, width=0.036, n_spokes=12):
    """Carriage wheel facing Y axis (rolls along X) centered at `center`."""
    cx, cy, cz = center
    xf = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    # Dark iron outer tire & brass inner felloe rim
    bm_ir = torus_bm((0, 0, 0), radius - 0.011, 0.011, maj_seg=32, min_seg=6)
    bm_ir.transform(xf)
    iron.append(bm_ir)
    bm_br = torus_bm((0, 0, 0), radius - 0.028, 0.014, maj_seg=32, min_seg=6)
    bm_br.transform(xf)
    brass.append(bm_br)
    # Turned hub & brass end cap
    walnut.append(V.revolve_profile([(0.032, -width * 1.05), (0.046, -width * 0.6), (0.046, width * 0.6), (0.032, width * 1.05)], nseg=16, xform=xf))
    brass.append(V.revolve_profile([(0.028, -width * 1.15), (0.020, -width * 1.38), (0.005, -width * 1.48)], nseg=12, xform=xf))
    brass.append(V.revolve_profile([(0.028, width * 1.15), (0.020, width * 1.38), (0.005, width * 1.48)], nseg=12, xform=xf))
    # Turned wooden spokes
    for k in range(n_spokes):
        a = math.tau * k / n_spokes
        p0 = Vector((cx + 0.036 * math.cos(a), cy, cz + 0.036 * math.sin(a)))
        p1 = Vector((cx + (radius - 0.032) * math.cos(a), cy, cz + (radius - 0.032) * math.sin(a)))
        walnut.append(tube_bm([p0, p1], [0.009, 0.007], sides=6))


def add_croissant(pastry, center, yaw=0.0, scale=1.0):
    """Curved segmented golden croissant roll."""
    xf = Matrix.Translation(center) @ Matrix.Rotation(yaw, 4, 'Z')
    pts, rads = [], []
    for i in range(9):
        u = (i / 8.0) * 2.0 - 1.0
        a = u * 1.15
        pts.append(xf @ Vector((0.052 * math.sin(a) * scale, -0.028 * math.cos(a) * scale + 0.015 * scale, 0.016 * scale)))
        swell = 1.0 + 0.14 * (1 if i % 2 == 0 else -0.6)
        rads.append((0.022 - 0.014 * (u ** 2)) * swell * scale)
    pastry.append(tube_bm(pts, rads, sides=8, cap_start=True, cap_end=True))


def build_coffee_cart(M):
    """Platforms 1-2 sunlit open-air refreshment cart (2.12 m L x 1.12 m W x 2.28 m H).
    Returns `(root, objs, steam_nozzle_tip_blender)`.
    """
    root = V.make_root('plat:coffee_cart')
    walnut, brass, gilt, iron, cream, copper, glass, porc, pastry, news, canopy = (
        [], [], [], [], [], [], [], [], [], [], []
    )

    # --- 1. Four spoked carriage wheels resting cleanly at z = 0.000
    for sy in (-0.435, 0.435):
        add_spoked_wheel(walnut, brass, iron, (-0.56, sy, 0.34), radius=0.34, width=0.034, n_spokes=12)
        add_spoked_wheel(walnut, brass, iron, (0.56, sy, 0.21), radius=0.21, width=0.028, n_spokes=10)
        # Sculpted twin curved wrought-iron caster fork blades hugging front wheel hub
        for fx_off in (-0.022, 0.022):
            iron.append(bezier_bm(
                (0.56 + fx_off * 0.4, sy - 0.032, 0.365),
                (0.56 + fx_off * 1.1, sy - 0.038, 0.31),
                (0.56 + fx_off * 1.2, sy - 0.034, 0.25),
                (0.56, sy - 0.028, 0.21),
                0.011, 0.010, steps=6, sides=6,
            ))
            iron.append(bezier_bm(
                (0.56 + fx_off * 0.4, sy + 0.032, 0.365),
                (0.56 + fx_off * 1.1, sy + 0.038, 0.31),
                (0.56 + fx_off * 1.2, sy + 0.034, 0.25),
                (0.56, sy + 0.028, 0.21),
                0.011, 0.010, steps=6, sides=6,
            ))
        iron.append(V.bevel_box(0.068, 0.072, 0.020, bev=0.004, center=(0.56, sy, 0.358)))
    # Rear iron axle bar + front bolster beam
    iron.append(tube_bm([(-0.56, -0.45, 0.34), (-0.56, 0.45, 0.34)], [0.018, 0.018], sides=8))
    iron.append(tube_bm([(0.56, -0.43, 0.21), (0.56, 0.43, 0.21)], [0.015, 0.015], sides=8))
    # Lower slatted walnut luggage/bean crate shelf
    walnut.append(V.bevel_box(1.38, 0.72, 0.032, bev=0.004, center=(0.0, 0.0, 0.275)))
    iron.append(tube_bm([(-0.56, -0.35, 0.34), (-0.56, -0.35, 0.275)], [0.012, 0.012], sides=6))
    iron.append(tube_bm([(-0.56, 0.35, 0.34), (-0.56, 0.35, 0.275)], [0.012, 0.012], sides=6))

    # --- 2. Panelled walnut cabinet body (z = 0.36 .. 0.92, 1.56 L x 0.80 W)
    walnut.append(V.bevel_box(1.56, 0.80, 0.56, bev=0.008, center=(0.0, 0.0, 0.64)))
    # Recessed fielded panels & gilt pinstripe bead frames on front/back & ends
    for sy_sign in (-1.0, 1.0):
        for px in (-0.42, 0.42):
            walnut.append(V.bevel_box(0.62, 0.022, 0.38, bev=0.005, center=(px, sy_sign * 0.402, 0.64)))
            gilt.append(V.make_frame_rect(
                0.66, 0.42, 0.018, 0.020,
                V.face_matrix((px, sy_sign * 0.404, 0.64), (1, 0, 0), (0, 0, 1), (0, sy_sign, 0)),
            ))
    for sx_sign in (-1.0, 1.0):
        gilt.append(V.make_frame_rect(
            0.62, 0.42, 0.018, 0.020,
            V.face_matrix((sx_sign * 0.784, 0.0, 0.64), (0, sx_sign, 0), (0, 0, 1), (sx_sign, 0, 0)),
        ))
    # Brass corner guards & push handle bars extending to x = +1.05
    for sx in (-0.775, 0.775):
        for sy in (-0.395, 0.395):
            brass.append(V.bevel_box(0.044, 0.044, 0.568, bev=0.005, center=(sx, sy, 0.64)))
    for sy in (-0.31, 0.31):
        brass.append(bezier_bm((0.78, sy, 0.86), (0.90, sy, 0.86), (0.98, sy, 0.90), (1.03, sy, 0.94), 0.015, 0.014, steps=8, sides=7))
    walnut.append(tube_bm([(1.03, -0.32, 0.94), (1.03, 0.32, 0.94)], [0.018, 0.018], sides=8))

    # --- 3. Honed cream marble overhanging counter (top z = 0.968) + pierced brass rail
    cream.append(V.bevel_box(1.72, 0.94, 0.048, bev=0.008, center=(0.0, 0.0, 0.944)))
    brass.append(V.bevel_box(1.74, 0.96, 0.018, bev=0.004, center=(0.0, 0.0, 0.916)))
    # Low brass gallery rail along back & sides
    brass.append(tube_bm([(-0.79, 0.41, 1.045), (0.79, 0.41, 1.045)], [0.008, 0.008], sides=6))
    for rx in (-0.79, -0.39, 0.0, 0.39, 0.79):
        brass.append(tube_bm([(rx, 0.41, 0.968), (rx, 0.41, 1.045)], [0.006, 0.006], sides=6))

    # --- 4. Four turned fluted brass canopy poles + striped arched canvas canopy with scalloped valance
    for sx in (-0.79, 0.79):
        for sy in (-0.39, 0.39):
            brass.append(V.revolve_profile([
                (0.036, 0.968), (0.036, 0.992), (0.022, 1.020), (0.019, 1.885),
                (0.028, 1.908), (0.018, 1.930),
            ], nseg=14, xform=Matrix.Translation((sx, sy, 0.0))))
            gilt.append(torus_bm((sx, sy, 1.44), 0.024, 0.006, maj_seg=14, min_seg=5))
    # Horizontal canopy eave frame rods
    brass.append(tube_bm([(-0.88, -0.49, 1.91), (0.88, -0.49, 1.91)], [0.010, 0.010], sides=6))
    brass.append(tube_bm([(-0.88, 0.49, 1.91), (0.88, 0.49, 1.91)], [0.010, 0.010], sides=6))
    brass.append(tube_bm([(-0.88, -0.49, 1.91), (-0.88, 0.49, 1.91)], [0.010, 0.010], sides=6))
    brass.append(tube_bm([(0.88, -0.49, 1.91), (0.88, 0.49, 1.91)], [0.010, 0.010], sides=6))

    # Gently arched striped canvas canopy mesh with clean UV stripes along X (bands run front-to-back!)
    bm_can = bmesh.new()
    uvl = bm_can.loops.layers.uv.new('UVMap')
    nx, ny = 24, 12
    cw, cd = 1.94, 1.12
    grid = []
    for i in range(nx + 1):
        u = i / nx
        x = (u - 0.5) * cw
        col = []
        for j in range(ny + 1):
            v = j / ny
            y = (v - 0.5) * cd
            # Graceful barrel arch peaking at z = 2.280 m along center y=0
            z = 1.915 + 0.365 * math.cos((v - 0.5) * math.pi) ** 0.78
            col.append(bm_can.verts.new(Vector((x, y, z))))
        grid.append(col)
    for i in range(nx):
        for j in range(ny):
            f = bm_can.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
            for lp, uv in zip(f.loops, ((i / nx, j / ny), ((i + 1) / nx, j / ny), ((i + 1) / nx, (j + 1) / ny), (i / nx, (j + 1) / ny))):
                lp[uvl].uv = uv
    # Scalloped valance skirts along front (-Y) and back (+Y) eaves + closed end valance skirts
    for sy_idx, sy_sign in ((0, -1.0), (ny, 1.0)):
        skirt_bot = []
        for i in range(nx + 1):
            u = i / nx
            x = (u - 0.5) * cw
            scallop = 0.045 * abs(math.sin(u * math.pi * 12.0))
            skirt_bot.append(bm_can.verts.new(Vector((x, sy_sign * (cd * 0.5 + 0.008), 1.755 + scallop))))
        for i in range(nx):
            v0, v1 = grid[i][sy_idx], grid[i + 1][sy_idx]
            b0, b1 = skirt_bot[i], skirt_bot[i + 1]
            f = bm_can.faces.new((v0, b0, b1, v1) if sy_sign < 0 else (v1, b1, b0, v0))
            for lp, uv in zip(f.loops, ((i / nx, 0.0), (i / nx, 0.25), ((i + 1) / nx, 0.25), ((i + 1) / nx, 0.0))):
                lp[uvl].uv = uv
    # Closed arched canvas end tympanums + scalloped side skirts (zero hollow open tunnel ends!)
    for ix, sx_sign in ((0, -1.0), (nx, 1.0)):
        xc = sx_sign * (cw * 0.5)
        end_bot = []
        for j in range(ny + 1):
            v = j / ny
            y = (v - 0.5) * cd
            scallop = 0.036 * abs(math.sin(v * math.pi * 7.0))
            end_bot.append(bm_can.verts.new(Vector((xc + sx_sign * 0.004, y, 1.775 + scallop))))
        for j in range(ny):
            v0, v1 = grid[ix][j], grid[ix][j + 1]
            b0, b1 = end_bot[j], end_bot[j + 1]
            f = bm_can.faces.new((v0, v1, b1, b0) if sx_sign > 0 else (v1, v0, b0, b1))
            for lp, uv in zip(f.loops, ((j / ny, 0.0), ((j + 1) / ny, 0.0), ((j + 1) / ny, 0.45), (j / ny, 0.45))):
                lp[uvl].uv = uv
    canopy.append(bm_can)

    # --- 5. Gleaming hammered copper espresso urn (x = -0.44, y = +0.06, z = 0.968)
    ec = Vector((-0.44, 0.06, 0.968))
    xf_ec = Matrix.Translation(ec)
    brass.append(V.revolve_profile([
        (0.145, 0.0), (0.145, 0.024), (0.118, 0.048), (0.128, 0.088),
    ], nseg=24, xform=xf_ec))
    copper.append(V.revolve_profile([
        (0.126, 0.088), (0.148, 0.135), (0.150, 0.340), (0.142, 0.388),
        (0.118, 0.445), (0.072, 0.495), (0.028, 0.518),
    ], nseg=28, xform=xf_ec))
    brass.append(torus_bm(ec + Vector((0, 0, 0.15)), 0.151, 0.007, maj_seg=28, min_seg=5))
    brass.append(torus_bm(ec + Vector((0, 0, 0.36)), 0.148, 0.007, maj_seg=28, min_seg=5))
    gilt.append(V.revolve_profile([(0.030, 0.515), (0.036, 0.542), (0.018, 0.578), (0.006, 0.605)], nseg=14, xform=xf_ec))
    # Pressure gauge dial facing front (-Y)
    xf_g = Matrix.Translation(ec + Vector((0.0, -0.155, 0.385))) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    brass.append(V.revolve_profile([(0.038, -0.015), (0.040, 0.012), (0.032, 0.018)], nseg=16, xform=xf_g))
    porc.append(V.revolve_profile([(0.030, 0.014), (0.030, 0.019)], nseg=16, xform=xf_g))
    # Curved brass side carry handles
    for sx in (-1.0, 1.0):
        brass.append(bezier_bm(
            ec + Vector((sx * 0.145, 0.0, 0.30)),
            ec + Vector((sx * 0.215, 0.0, 0.28)),
            ec + Vector((sx * 0.215, 0.0, 0.18)),
            ec + Vector((sx * 0.145, 0.0, 0.16)),
            0.009, 0.009, steps=8, sides=6,
        ))
    # Drip tray & spigot tap at front
    brass.append(V.bevel_box(0.18, 0.11, 0.022, bev=0.004, center=(ec.x, ec.y - 0.175, ec.z + 0.011)))
    brass.append(tube_bm([ec + Vector((0.0, -0.145, 0.17)), ec + Vector((0.0, -0.205, 0.17)), ec + Vector((0.0, -0.210, 0.13))], [0.009, 0.008, 0.006], sides=6))
    # Curved brass steam wand nozzle projecting right-front -> exact tip logged for steam!
    s0 = ec + Vector((0.120, -0.088, 0.295))
    s1 = ec + Vector((0.185, -0.135, 0.285))
    s2 = ec + Vector((0.210, -0.172, 0.220))
    s3 = ec + Vector((0.224, -0.195, 0.175))
    brass.append(bezier_bm(s0, s1, s2, s3, 0.007, 0.005, steps=9, sides=6))
    steam_nozzle_tip = s3.copy()

    # --- 6. Tall glass pastry cloche with sculpted croissants & custard tarts (x = +0.18, y = +0.02, z = 0.968)
    pc = Vector((0.18, 0.02, 0.968))
    xf_pc = Matrix.Translation(pc)
    brass.append(V.revolve_profile([(0.095, 0.0), (0.095, 0.018), (0.044, 0.052), (0.036, 0.088), (0.095, 0.112)], nseg=22, xform=xf_pc))
    porc.append(V.revolve_profile([(0.165, 0.112), (0.175, 0.124), (0.155, 0.126), (0.01, 0.120)], nseg=26, xform=xf_pc))
    # Layered croissants & fluted tarts inside cloche
    add_croissant(pastry, pc + Vector((-0.055, -0.035, 0.122)), yaw=0.4, scale=0.95)
    add_croissant(pastry, pc + Vector((0.055, -0.028, 0.122)), yaw=-0.5, scale=0.92)
    add_croissant(pastry, pc + Vector((0.0, 0.055, 0.122)), yaw=1.4, scale=0.92)
    for tx, ty, tz in ((-0.042, 0.015, 0.148), (0.048, 0.028, 0.146)):
        pastry.append(V.revolve_profile([(0.036, 0.0), (0.042, 0.022), (0.038, 0.026), (0.008, 0.022)], nseg=14,
                                        xform=Matrix.Translation(pc + Vector((tx, ty, tz)))))
    # Clear domed bell jar glass cloche with top knob
    glass.append(V.revolve_profile([
        (0.154, 0.124), (0.154, 0.255), (0.138, 0.305), (0.098, 0.342), (0.038, 0.362), (0.008, 0.366),
    ], nseg=28, xform=xf_pc, cap_bot=False))
    glass.append(V.uv_sphere_bm(0.019, seg=12, rings=8, center=pc + Vector((0, 0, 0.382))))

    # --- 7. Stacked porcelain cups + neatly tied newspaper stack on right counter
    for ci in range(3):
        cc = Vector((-0.08, -0.22, 0.968 + ci * 0.042))
        porc.append(V.revolve_profile([(0.028, 0.0), (0.038, 0.032), (0.042, 0.048), (0.034, 0.048), (0.024, 0.012)], nseg=16, xform=Matrix.Translation(cc)))
    for si in range(6):
        ns = Matrix.Translation((0.60, -0.16, 0.968 + si * 0.012)) @ Matrix.Rotation(math.radians(-6.0 + (si % 2) * 3.0), 4, 'Z')
        news.append(V.folded_newspaper_bm(w=0.30, d=0.22, arch_h=0.002, curl=0.001, xform=ns, thickness=0.011))
    # Crossed brass/twine bundle strap wrapping newspaper stack
    brass.append(V.bevel_box(0.016, 0.232, 0.080, bev=0.002, center=(0.60, -0.16, 0.968 + 0.038)))
    brass.append(V.bevel_box(0.312, 0.016, 0.080, bev=0.002, center=(0.60, -0.16, 0.968 + 0.038)))

    objs = [
        merge_finalize('plat:coffee_cart:walnut', walnut, M['hallWalnut'], root, sharp_deg=40.0),
        merge_finalize('plat:coffee_cart:brass', brass, M['hallBrass'], root, sharp_deg=40.0),
        merge_finalize('plat:coffee_cart:gilt', gilt, M['hallGilt'], root, sharp_deg=40.0),
        merge_finalize('plat:coffee_cart:iron', iron, M['hallCastIron'], root, sharp_deg=42.0),
        merge_finalize('plat:coffee_cart:marble', cream, M['hallCream'], root, sharp_deg=38.0),
        merge_finalize('plat:coffee_cart:copper', copper, M['platCopper'], root, smooth_all=True),
        merge_finalize('plat:coffee_cart:glass', glass, M['hallGlass'], root, smooth_all=True),
        merge_finalize('plat:coffee_cart:porcelain', porc, M['hallPorcelain'], root, smooth_all=True),
        merge_finalize('plat:coffee_cart:pastries', pastry, M['platPastry'], root, smooth_all=True),
        merge_finalize('plat:coffee_cart:newspapers', news, M['hallPaperNews'], root, sharp_deg=60.0, auto_uv=False),
        merge_finalize('plat:coffee_cart:canopy', canopy, M['platCanopyStripe'], root, sharp_deg=60.0, auto_uv=False, smooth_all=True),
    ]

    V.ground_root(root, 0.0)
    return root, objs, steam_nozzle_tip


# ====================================================================== 3. plat:palm_urn

def build_palm_urn(M):
    """Tall fluted patinated-bronze chalice urn on cream limestone plinth + arching Kentia palm (~3.12 m tall)."""
    rng = random.Random(1911)
    root = V.make_root('plat:palm_urn')

    bm_plinth = bmesh.new()
    B.add_stepped_plinth(bm_plinth, [
        (0.000, 0.305), (0.062, 0.305), (0.072, 0.288), (0.095, 0.268),
        (0.118, 0.238), (0.132, 0.244), (0.144, 0.228), (0.335, 0.228),
        (0.348, 0.242), (0.372, 0.264), (0.398, 0.280), (0.425, 0.280), (0.435, 0.270),
    ], chamfer_scale=0.055, recess_band=6)

    bm_bowl = bmesh.new()
    bowl_profile = [
        (0.205, 0.435), (0.212, 0.455), (0.188, 0.482), (0.152, 0.514),
        (0.122, 0.550), (0.118, 0.578), (0.150, 0.608), (0.208, 0.640),
        (0.258, 0.676), (0.288, 0.716), (0.296, 0.756), (0.284, 0.792),
        (0.266, 0.832), (0.256, 0.876), (0.262, 0.922), (0.282, 0.964),
        (0.305, 0.996), (0.322, 1.022), (0.312, 1.036), (0.292, 1.018), (0.278, 0.972),
    ]

    def gadroon(phi, r, z, i):
        if 0.59 <= z <= 0.785:
            env = math.sin(math.pi * (z - 0.59) / 0.195) ** 0.75
            return 0.022 * env * ((abs(math.cos(8.0 * phi)) ** 0.72) - 0.42)
        if 0.82 <= z <= 0.965:
            env = math.sin(math.pi * (z - 0.82) / 0.145) ** 0.9
            return 0.0045 * env * math.cos(16.0 * phi)
        return 0.0

    B.add_lathe_gadroon(bm_bowl, bowl_profile, segs=64, cap_bottom=True, cap_top=True, uv_scale=0.65, flute_fn=gadroon)

    bm_gilt = bmesh.new()
    for rz, mr, nr in ((0.445, 0.210, 0.015), (0.568, 0.123, 0.013), (0.792, 0.285, 0.015), (1.006, 0.308, 0.015), (1.032, 0.320, 0.024)):
        B.add_torus_ring(bm_gilt, (0, 0, rz), major_r=mr, minor_r=nr, maj_seg=28, min_seg=6, axis='Z')
    for sx in (-1.0, 1.0):
        B.add_scroll_handle(bm_gilt, sx, z_bot=0.745, z_top=1.012, r_bot=0.295, r_top=0.312,
                            reach_x=0.405, tube_r=0.016, ring_r=0.068, ring_z=0.792, ring_x=0.292)

    bm_soil = bmesh.new()
    B.add_soil_mound(bm_soil, radius=0.264, z_edge=0.972, z_peak=1.042, rings=5, segs=22, seed=5.5)

    bm_stems = bmesh.new()
    bm_fronds = bmesh.new()
    n_canes = 7
    cane_tops = []
    for ci in range(n_canes):
        az = math.tau * ci / n_canes + rng.uniform(-0.22, 0.22)
        base_r = 0.018 if ci == 0 else rng.uniform(0.032, 0.080)
        cane_h = 0.90 if ci == 0 else rng.uniform(0.46, 0.78)
        lean = 0.04 if ci == 0 else rng.uniform(0.08, 0.17)
        pts, rads = [], []
        for s in range(9):
            t = s / 8
            ro = base_r + lean * (t ** 1.35)
            sw = az + 0.14 * math.sin(t * math.pi)
            pts.append(Vector((ro * math.cos(sw), ro * math.sin(sw), 0.94 + cane_h * t)))
            rads.append((0.025 - 0.012 * t) * (1.0 + (0.08 if s % 2 == 1 and 0 < s < 8 else 0.0)))
        tip_dir = (pts[-1] - pts[-2]).normalized()
        pts.append(pts[-1] + tip_dir * 0.01)
        rads.append(0.007)
        B.add_tube(bm_stems, pts, rads, sides=7, cap_start=True, cap_end=True, uv_scale=0.35)
        cane_tops.append((pts[-2], tip_dir, rads[-2]))

    frond_specs = []
    for k in range(5):
        frond_specs.append((0, math.tau * k / 5 + 0.18, k % n_canes, rng.uniform(0.44, 0.52), rng.uniform(0.80, 0.94), rng.uniform(81, 88), rng.uniform(34, 48), 11, rng.uniform(0.25, 0.30), 0.042))
    for k in range(7):
        frond_specs.append((1, math.tau * k / 7 + 0.42, (k + 1) % n_canes, rng.uniform(0.28, 0.36), rng.uniform(0.70, 0.84), rng.uniform(64, 75), rng.uniform(64, 80), 11, rng.uniform(0.27, 0.32), 0.046))
    for k in range(6):
        frond_specs.append((2, math.tau * k / 6 + 0.08, (k + 2) % n_canes, rng.uniform(0.20, 0.26), rng.uniform(0.60, 0.72), rng.uniform(46, 58), rng.uniform(70, 86), 10, rng.uniform(0.25, 0.30), 0.044))

    for tier, az, cidx, pet_l, rach_l, el0, droop_deg, n_pairs, llen_m, lw_m in frond_specs:
        az += rng.uniform(-0.18, 0.18)
        ctop, cdir, cr = cane_tops[cidx]
        anchor = ctop - cdir * 0.08
        horiz = Vector((math.cos(az), math.sin(az), 0.0))
        side_h = Vector((-math.sin(az), math.cos(az), 0.0))
        total_l = pet_l + rach_l
        n_sp = 13
        spine = [anchor]
        cur = anchor.copy()
        for i in range(1, n_sp + 1):
            t = i / n_sp
            el = math.radians(el0 - droop_deg * (t ** 1.48))
            sd = (horiz * math.cos(el) + Vector((0, 0, math.sin(el)))).normalized()
            if t < 0.28:
                sd = sd.lerp(cdir, 0.82 * (1.0 - t / 0.28)).normalized()
            cur = cur + sd * (total_l / n_sp)
            spine.append(cur.copy())
        pe = max(2, int(round(n_sp * (pet_l / total_l))))
        B.add_tube(bm_stems, spine[:pe + 1], [cr * 0.9 + (0.007 - cr * 0.9) * (i / pe) for i in range(pe + 1)], sides=6, cap_start=True, cap_end=False)
        rach = spine[pe:]
        B.add_tube(bm_fronds, rach, [0.007 * (1.0 - 0.78 * i / max(1, len(rach) - 1)) for i in range(len(rach))], sides=3, cap_start=False, cap_end=True)
        rf = B.parallel_frames(rach)
        for pi in range(n_pairs):
            u = (pi + 0.15) / (n_pairs + 0.25)
            fidx = u * (len(rach) - 1)
            i0 = min(int(fidx), len(rach) - 2)
            fr = fidx - i0
            pos = rach[i0].lerp(rach[i0 + 1], fr)
            tang = rf[i0][0].lerp(rf[i0 + 1][0], fr).normalized()
            lat = tang.cross(Vector((0, 0, 1)))
            lat = side_h.copy() if lat.length < 1e-4 else lat.normalized()
            up_l = lat.cross(tang).normalized()
            env = math.sin(math.pi * (0.10 + 0.86 * u)) ** 0.72
            llen = llen_m * env * rng.uniform(0.92, 1.07)
            lw = lw_m * (0.65 + 0.35 * env)
            fwd_a = math.radians(58.0 - 28.0 * u)
            for sgn in (-1.0, 1.0):
                ldir = (tang * math.cos(fwd_a) + lat * (sgn * math.sin(fwd_a) * 0.95) + up_l * (math.sin(fwd_a) * 0.22)).normalized()
                lside = ldir.cross(up_l)
                lside = tang.copy() if lside.length < 1e-4 else lside.normalized()
                lup = lside.cross(ldir).normalized()
                B.add_palm_leaflet(bm_fronds, pos, ldir, lside, lup, llen, lw, droop=0.28 + 0.26 * u + 0.08 * tier, vfold_angle=math.radians(20))

    objs = [
        merge_finalize('plat:palm_urn:plinth', [bm_plinth], M['hallCream'], root, sharp_deg=38.0),
        merge_finalize('plat:palm_urn:bowl', [bm_bowl], M['hallBronze'], root, sharp_deg=68.0),
        merge_finalize('plat:palm_urn:gilt', [bm_gilt], M['hallGilt'], root, sharp_deg=44.0),
        merge_finalize('plat:palm_urn:soil', [bm_soil], M['hallSoil'], root, smooth_all=True),
        merge_finalize('plat:palm_urn:stems', [bm_stems], M['hallPalmStem'], root, sharp_deg=55.0),
        merge_finalize('plat:palm_urn:fronds', [bm_fronds], M['hallPalmFrond'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 4. plat:olive_urn

def build_olive_urn(M):
    """Sculpted Mediterranean olive tree in an ornate ribbed terracotta & bronze planter (~2.62 m tall)."""
    rng = random.Random(1916)
    root = V.make_root('plat:olive_urn')

    # Bronze octagonal foot ring + terracotta ribbed amphora pot (z = 0.00 .. 0.76 m)
    bronze = [
        V.revolve_profile([(0.245, 0.000), (0.245, 0.036), (0.215, 0.068), (0.195, 0.095)], nseg=24),
        V.revolve_profile([(0.288, 0.708), (0.312, 0.735), (0.318, 0.758), (0.290, 0.764), (0.268, 0.715)], nseg=36),
    ]
    for sx in (-1.0, 1.0):
        xf_b = Matrix.Translation((sx * 0.305, 0.0, 0.56)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        bronze.append(V.revolve_profile([(0.032, -0.012), (0.034, 0.012), (0.018, 0.024)], nseg=12, xform=xf_b))
        bronze.append(torus_bm((sx * 0.322, 0.0, 0.505), 0.052, 0.009, maj_seg=16, min_seg=5, axis='X', tilt_rad=sx * math.radians(-10)))

    pot_prof = [
        (0.190, 0.088), (0.232, 0.145), (0.278, 0.245), (0.315, 0.365),
        (0.326, 0.465), (0.314, 0.565), (0.286, 0.655), (0.292, 0.712), (0.262, 0.700),
    ]
    bm_pot = fluted_lathe_bm(
        pot_prof, segs=54,
        flute_fn=lambda phi, r, z, i: (
            0.010 * math.sin(math.pi * (z - 0.14) / 0.49) * math.cos(18.0 * phi)
            if 0.14 <= z <= 0.63 else 0.0
        ),
        cap_bot=True, cap_top=True, uv_scale=0.55,
    )
    # Raised horizontal terracotta garland cordons
    terra_extra = [
        bm_pot,
        torus_bm((0, 0, 0.31), 0.304, 0.013, maj_seg=32, min_seg=6),
        torus_bm((0, 0, 0.61), 0.302, 0.014, maj_seg=32, min_seg=6),
    ]

    bm_soil = bmesh.new()
    B.add_soil_mound(bm_soil, radius=0.252, z_edge=0.700, z_peak=0.762, rings=4, segs=20, seed=7.1)

    # Twisted gnarled multi-stem Mediterranean olive trunk & crooked boughs
    bm_trunk = bmesh.new()
    crown_nodes = []
    for si in range(2):
        ph = si * math.pi + 0.4
        pts, rads = [], []
        for i in range(11):
            t = i / 10.0
            ang = ph + t * math.pi * 1.55
            tr = 0.042 * math.sin(t * math.pi * 0.9) + 0.012
            pts.append(Vector((tr * math.cos(ang) + 0.018 * math.sin(t * math.tau + si),
                               tr * math.sin(ang), 0.70 + 0.78 * t)))
            rads.append(0.042 * (1.0 - 0.42 * t))
        B.add_tube(bm_trunk, pts, rads, sides=8, cap_start=True, cap_end=True, uv_scale=0.35)
        fork = pts[-1]
        for bi in range(3):
            az = ph + bi * (math.tau / 3.0) + rng.uniform(-0.35, 0.35)
            el = math.radians(rng.uniform(32, 64))
            bl = rng.uniform(0.38, 0.56)
            d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
            p1 = fork + d * (bl * 0.52) + Vector((rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), 0.04))
            p2 = fork + d * bl + Vector((rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), 0.05))
            B.add_tube(bm_trunk, [fork - Vector((0, 0, 0.02)), p1, p2], [0.022, 0.015, 0.008], sides=6)
            crown_nodes.append((p2, rng.uniform(0.24, 0.30)))
            # Fine secondary twig fork
            az2 = az + rng.uniform(-0.7, 0.7)
            p3 = p1 + Vector((0.26 * math.cos(az2), 0.26 * math.sin(az2), rng.uniform(0.16, 0.28)))
            B.add_tube(bm_trunk, [p1, p3], [0.012, 0.006], sides=5)
            crown_nodes.append((p3, rng.uniform(0.20, 0.25)))

    # Tall sunlit central leader cloud
    pts_c = [Vector((0.0, 0.0, 1.38)), Vector((0.04, -0.03, 1.82)), Vector((-0.02, 0.02, 2.22))]
    B.add_tube(bm_trunk, pts_c, [0.024, 0.015, 0.007], sides=6)
    # Subtle lower mid-crown filler cluster nodes for fuller Mediterranean silhouette
    crown_nodes.extend([
        (Vector((0.0, 0.0, 2.34)), 0.28),
        (Vector((0.18, 0.14, 2.15)), 0.24),
        (Vector((-0.16, -0.14, 2.10)), 0.24),
        (Vector((-0.24, 0.16, 1.78)), 0.23),
        (Vector((0.24, -0.16, 1.80)), 0.23),
    ])

    # Airy organic silver-green olive foliage clusters (narrow lanceolate leaves, zero spheres!)
    bm_leaves = bmesh.new()
    ga = math.pi * (3.0 - math.sqrt(5.0))
    for cpos, crad in crown_nodes:
        n_l = 92
        for i in range(n_l):
            yv = 1.0 - 2.0 * (i + 0.5) / n_l
            rxy = math.sqrt(max(0.0, 1.0 - yv * yv))
            th = ga * i + rng.uniform(-0.25, 0.25)
            ldir = Vector((rxy * math.cos(th), rxy * math.sin(th), yv * 0.78)).normalized()
            pos = cpos + ldir * (crad * rng.uniform(0.45, 1.12))
            fwd = (ldir * 0.7 + Vector((rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), rng.uniform(-0.2, 0.5)))).normalized()
            up_r = Vector((0, 0, 1)) if abs(fwd.z) < 0.88 else Vector((1, 0, 0))
            side = fwd.cross(up_r).normalized()
            up_v = side.cross(fwd).normalized()
            llen = rng.uniform(0.088, 0.125)
            B.add_cupped_leaf(bm_leaves, pos - fwd * 0.02, fwd, side, up_v, llen, llen * 0.30, cup=0.22)

    objs = [
        merge_finalize('plat:olive_urn:bronze', bronze, M['hallBronze'], root, sharp_deg=42.0),
        merge_finalize('plat:olive_urn:terracotta', terra_extra, M['platTerracotta'], root, sharp_deg=60.0),
        merge_finalize('plat:olive_urn:soil', [bm_soil], M['hallSoil'], root, smooth_all=True),
        merge_finalize('plat:olive_urn:trunk', [bm_trunk], M['hallPalmStem'], root, sharp_deg=52.0),
        merge_finalize('plat:olive_urn:leaves', [bm_leaves], M['platOliveLeaf'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 5. plat:cypress_urn

def build_cypress_urn(M):
    """Tall slender Italian cypress in a carved honed limestone & bronze urn (~2.84 m tall)."""
    rng = random.Random(1918)
    root = V.make_root('plat:cypress_urn')

    # Carved square limestone plinth + wide fluted limestone urn bowl
    bm_plinth = bmesh.new()
    B.add_stepped_plinth(bm_plinth, [
        (0.000, 0.255), (0.055, 0.255), (0.072, 0.228), (0.098, 0.195),
        (0.118, 0.188), (0.295, 0.188), (0.312, 0.212), (0.340, 0.222),
    ], chamfer_scale=0.06, recess_band=4)
    bowl_prof = [
        (0.145, 0.395), (0.205, 0.440), (0.242, 0.505), (0.245, 0.575),
        (0.222, 0.648), (0.248, 0.708), (0.264, 0.735), (0.228, 0.738), (0.210, 0.695),
    ]
    bm_bowl = fluted_lathe_bm(
        bowl_prof, segs=48,
        flute_fn=lambda phi, r, z, i: 0.008 * math.sin(math.pi * (z - 0.42) / 0.26) * math.cos(16.0 * phi)
        if 0.42 <= z <= 0.68 else 0.0,
        cap_bot=True, cap_top=True, uv_scale=0.55,
    )

    bronze = [
        V.revolve_profile([(0.168, 0.340), (0.172, 0.365), (0.132, 0.398), (0.148, 0.415)], nseg=28),
        torus_bm((0, 0, 0.734), 0.264, 0.014, maj_seg=32, min_seg=6),
    ]
    for sx in (-1.0, 1.0):
        xf_b = Matrix.Translation((sx * 0.245, 0.0, 0.565)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        bronze.append(V.revolve_profile([(0.028, -0.010), (0.030, 0.010), (0.016, 0.022)], nseg=12, xform=xf_b))
        bronze.append(torus_bm((sx * 0.258, 0.0, 0.518), 0.044, 0.008, maj_seg=14, min_seg=5, axis='X', tilt_rad=sx * math.radians(-8)))

    bm_soil = bmesh.new()
    B.add_soil_mound(bm_soil, radius=0.205, z_edge=0.698, z_peak=0.742, rings=3, segs=16, seed=3.4)

    # Straight woody central cypress trunk
    bm_trunk = tube_bm([(0, 0, 0.70), (0, 0, 1.45), (0, 0, 2.25), (0, 0, 2.68)], [0.036, 0.028, 0.016, 0.006], sides=7)

    # Tall slender Italian cypress flame silhouette built from spiraling ascending 3D spray fronds
    bm_fol = bmesh.new()
    n_tiers = 28
    for ti in range(n_tiers):
        u = ti / (n_tiers - 1)
        z = 0.78 + u * 1.98
        # Classic slender Tuscan flame taper (widest around u = 0.22..0.38, gracefully pointed spire!)
        if u < 0.20:
            rad = 0.14 + 0.14 * (u / 0.20) ** 0.7
        else:
            rad = 0.28 * (1.0 - ((u - 0.20) / 0.80) ** 1.38)
        rad = max(0.025, rad)
        n_sprays = max(5, int(round(13 - 7 * u)))
        for k in range(n_sprays):
            az = math.tau * k / n_sprays + ti * 0.62 + rng.uniform(-0.18, 0.18)
            r_j = rad * rng.uniform(0.76, 1.12)
            base_p = Vector((r_j * 0.35 * math.cos(az), r_j * 0.35 * math.sin(az), z - 0.04))
            # Steep ascending feathery spray tuft angled steeply upward along the flame!
            el = math.radians(rng.uniform(52, 74) + 12 * u)
            fwd = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))).normalized()
            up_r = Vector((0, 0, 1)) if abs(fwd.z) < 0.90 else Vector((1, 0, 0))
            side = fwd.cross(up_r).normalized()
            up_v = side.cross(fwd).normalized()
            llen = rng.uniform(0.18, 0.27) * (1.0 - 0.42 * u) + r_j * 0.38
            lwid = llen * rng.uniform(0.32, 0.42)
            # Layer outer + slightly shifted inner tuft for dense velvet silhouette
            B.add_cupped_leaf(bm_fol, base_p, fwd, side, up_v, llen, lwid, cup=0.28)
            pos2 = Vector((r_j * 0.72 * math.cos(az), r_j * 0.72 * math.sin(az), z))
            fwd2 = (fwd + Vector((rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), 0.15))).normalized()
            s2 = fwd2.cross(up_r).normalized()
            u2 = s2.cross(fwd2).normalized()
            B.add_cupped_leaf(bm_fol, pos2, fwd2, s2, u2, llen * 0.85, lwid * 0.92, cup=0.32)

    # Full-rim base collar sprays covering soil neatly from eye-level
    for k in range(16):
        az = math.tau * k / 16 + rng.uniform(-0.15, 0.15)
        bp = Vector((0.12 * math.cos(az), 0.12 * math.sin(az), 0.725))
        fwd = Vector((math.cos(az) * 0.62, math.sin(az) * 0.62, 0.78)).normalized()
        up_r = Vector((0, 0, 1))
        side = fwd.cross(up_r).normalized()
        up_v = side.cross(fwd).normalized()
        B.add_cupped_leaf(bm_fol, bp, fwd, side, up_v, 0.19, 0.072, cup=0.28)

    objs = [
        merge_finalize('plat:cypress_urn:limestone', [bm_plinth, bm_bowl], M['hallCream'], root, sharp_deg=42.0),
        merge_finalize('plat:cypress_urn:bronze', bronze, M['hallBronze'], root, sharp_deg=42.0),
        merge_finalize('plat:cypress_urn:soil', [bm_soil], M['hallSoil'], root, smooth_all=True),
        merge_finalize('plat:cypress_urn:trunk', [bm_trunk], M['hallPalmStem'], root, sharp_deg=52.0),
        merge_finalize('plat:cypress_urn:foliage', [bm_fol], M['platCypressLeaf'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 6. plat:floral_planter

def build_floral_planter(M):
    """Low rectangular limestone & brass-trimmed floral trough (~1.52 x 0.56 x 0.86 m)
    with a real recessed soil bed brimming with lush pillowed foliage, cascading trailing sprigs,
    and richly angled multi-whorl cream/terracotta 3D sculpted garden roses.
    """
    rng = random.Random(1920)
    root = V.make_root('plat:floral_planter')
    cream, brass, gilt, soil, fronds, fl_warm, fl_terra = [], [], [], [], [], [], []

    # True hollow rectangular stepped limestone trough (outer 1.52 x 0.56, inner wall cavity 1.32 x 0.36!)
    outer_tiers = [
        (1.48, 0.52, 0.000),
        (1.48, 0.52, 0.065),
        (1.40, 0.46, 0.095),
        (1.40, 0.46, 0.385),
        (1.52, 0.56, 0.418),
        (1.52, 0.56, 0.456),
        (1.48, 0.52, 0.468),
    ]
    bm_tr = bmesh.new()
    rings = []
    for w, d, z in outer_tiers:
        rings.append([Vector((x, y, z)) for x, y in V.rrect_pts(w / 2.0, d / 2.0, 0.0, n=0)])
    # Inner bevelled rim dropping down to soil cavity floor at z = 0.34 (true stone coping lip!)
    rings.append([Vector((x, y, 0.468)) for x, y in V.rrect_pts(1.34 / 2.0, 0.38 / 2.0, 0.0, n=0)])
    rings.append([Vector((x, y, 0.340)) for x, y in V.rrect_pts(1.30 / 2.0, 0.34 / 2.0, 0.0, n=0)])
    V.loft_rings(bm_tr, rings, cap_bot=True, cap_top=True)
    cream.append(bm_tr)

    # Recessed brass kickplate base trim
    brass.append(V.bevel_box(1.50, 0.54, 0.044, bev=0.004, center=(0.0, 0.0, 0.022)))
    # Fielded gilt pinstripe frames on long sides (front -Y / back +Y) and short ends
    for sy_sign in (-1.0, 1.0):
        for px in (-0.36, 0.36):
            gilt.append(V.make_frame_rect(
                0.56, 0.21, 0.018, 0.020,
                V.face_matrix((px, sy_sign * 0.232, 0.240), (1, 0, 0), (0, 0, 1), (0, sy_sign, 0)),
            ))
    for sx_sign in (-1.0, 1.0):
        gilt.append(V.make_frame_rect(
            0.34, 0.21, 0.018, 0.020,
            V.face_matrix((sx_sign * 0.702, 0.0, 0.240), (0, sx_sign, 0), (0, 0, 1), (sx_sign, 0, 0)),
        ))
    # 4 corner brass rosette bosses
    for sx in (-0.708, 0.708):
        for sy in (-0.238, 0.238):
            brass.append(V.uv_sphere_bm(0.026, seg=10, rings=7, center=(sx, sy, 0.34)))

    # Rich mounded dark soil filling the entire inner cavity up to z = 0.495 m
    bm_soil = bmesh.new()
    nx, ny = 12, 5
    grid = []
    for i in range(nx + 1):
        u = i / nx
        x = (u - 0.5) * 1.32
        col = []
        for j in range(ny + 1):
            v = j / ny
            y = (v - 0.5) * 0.36
            mound = 0.072 * math.sin(math.pi * u) * math.sin(math.pi * v)
            col.append(bm_soil.verts.new(Vector((x, y, 0.422 + mound))))
        grid.append(col)
    for i in range(nx):
        for j in range(ny):
            bm_soil.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    soil.append(bm_soil)

    # Lush billowing pillow of cupped emerald leaves clustered along organic garden mounds (ZERO corn blades!)
    bm_fol = bmesh.new()
    ga = math.pi * (3.0 - math.sqrt(5.0))
    mounds = [
        (-0.56, 0.00, 0.52, 0.20, 0.16, 0.14),
        (-0.34, -0.05, 0.56, 0.22, 0.19, 0.17),
        (-0.12, 0.04, 0.60, 0.24, 0.21, 0.19),
        ( 0.12, -0.03, 0.59, 0.24, 0.21, 0.19),
        ( 0.36, 0.04, 0.56, 0.22, 0.19, 0.17),
        ( 0.56, -0.02, 0.52, 0.20, 0.16, 0.14),
    ]
    for mx, my, mz, rx, ry, rz in mounds:
        mc = Vector((mx, my, mz))
        n_l = 128
        for i in range(n_l):
            yv = 1.0 - 2.0 * (i + 0.5) / n_l
            # Focus lush foliage upper & outward over the trough walls
            if yv < -0.52:
                continue
            rxy = math.sqrt(max(0.0, 1.0 - yv * yv))
            th = ga * i + rng.uniform(-0.22, 0.22)
            ldir = Vector((rxy * math.cos(th), rxy * math.sin(th), yv)).normalized()
            pos = mc + Vector((ldir.x * rx, ldir.y * ry, ldir.z * rz)) * rng.uniform(0.55, 1.12)
            # Keep leaves cleanly above rim lip if over stone outer wall
            if abs(pos.y) < 0.27 and abs(pos.x) < 0.74 and pos.z < 0.48:
                pos.z = 0.485
            fwd = (ldir * 0.72 + Vector((rng.uniform(-0.45, 0.45), rng.uniform(-0.45, 0.45), rng.uniform(-0.15, 0.45)))).normalized()
            up_r = Vector((0, 0, 1)) if abs(fwd.z) < 0.88 else Vector((1, 0, 0))
            side = fwd.cross(up_r).normalized()
            up_v = side.cross(fwd).normalized()
            llen = rng.uniform(0.085, 0.130)
            B.add_cupped_leaf(bm_fol, pos - fwd * 0.02, fwd, side, up_v, llen, llen * rng.uniform(0.56, 0.72), cup=0.28)

    # Graceful cascading ivy vines arcing cleanly OVER the outer bullnose coping lip (zero wall clipping!)
    for sy_sign in (-1.0, 1.0):
        for px in (-0.52, -0.22, 0.14, 0.44):
            x0 = px + rng.uniform(-0.04, 0.04)
            drop = rng.uniform(0.16, 0.24)
            vine_pts = [
                Vector((x0, sy_sign * 0.18, 0.485)),
                Vector((x0 + rng.uniform(-0.015, 0.015), sy_sign * 0.275, 0.492)),
                Vector((x0 + rng.uniform(-0.025, 0.025), sy_sign * 0.305, 0.440)),
                Vector((x0 + rng.uniform(-0.035, 0.035), sy_sign * 0.302, 0.440 - drop * 0.52)),
                Vector((x0 + rng.uniform(-0.045, 0.045), sy_sign * 0.285, 0.440 - drop)),
            ]
            B.add_tube(bm_fol, vine_pts, [0.0045, 0.0040, 0.0036, 0.0030, 0.0022], sides=4, cap_start=True, cap_end=True)
            for si in range(1, 5):
                sp = vine_pts[si]
                # Keep trailing leaves positioned just outside the coping overhang (|y| >= 0.295!)
                for side_x in (-1.0, 1.0):
                    if si == 4 and side_x < 0:
                        continue
                    lp = sp + Vector((side_x * 0.014, sy_sign * 0.012, 0.0))
                    fwd = Vector((side_x * 0.58 + rng.uniform(-0.15, 0.15), sy_sign * 0.42, -0.68)).normalized()
                    side = fwd.cross(Vector((0, 0, 1)))
                    side = Vector((1, 0, 0)) if side.length < 1e-4 else side.normalized()
                    up_v = side.cross(fwd).normalized()
                    B.add_cupped_leaf(bm_fol, lp, fwd, side, up_v, rng.uniform(0.058, 0.082), 0.042, cup=0.26)

    # 22 sculpted 3D garden roses & ranunculus nested right inside the foliage dome, angled naturally outward!
    bm_warm = bmesh.new()
    bm_terra = bmesh.new()
    bloom_specs = [
        # Front-facing tier (-Y) so eye-level viewers see full velvety rose faces!
        (-0.56, -0.14, 0.59, 0.068, False, 0.55), (-0.38, -0.17, 0.64, 0.076, True,  0.60),
        (-0.19, -0.16, 0.67, 0.078, False, 0.52), ( 0.02, -0.17, 0.69, 0.080, True,  0.58),
        ( 0.22, -0.16, 0.66, 0.076, False, 0.55), ( 0.42, -0.16, 0.62, 0.072, True,  0.52),
        ( 0.58, -0.12, 0.57, 0.064, False, 0.58),
        # Upper crown ridge
        (-0.46,  0.00, 0.68, 0.074, True,  0.42), (-0.25,  0.02, 0.74, 0.082, True,  0.45),
        (-0.04,  0.00, 0.77, 0.084, False, 0.40), ( 0.16,  0.02, 0.76, 0.082, True,  0.44),
        ( 0.36,  0.00, 0.71, 0.076, False, 0.42), ( 0.52,  0.02, 0.64, 0.068, True,  0.46),
        (-0.60,  0.02, 0.60, 0.064, False, 0.48),
        # Back-facing tier (+Y) for 360° beauty!
        (-0.48,  0.15, 0.61, 0.070, False, 0.55), (-0.26,  0.17, 0.67, 0.076, True,  0.58),
        (-0.05,  0.16, 0.70, 0.078, False, 0.52), ( 0.15,  0.17, 0.68, 0.076, True,  0.56),
        ( 0.34,  0.16, 0.64, 0.072, False, 0.54), ( 0.52,  0.14, 0.59, 0.066, True,  0.55),
    ]
    for i, (bx, by, bz, rad, is_terra, tilt_f) in enumerate(bloom_specs):
        pos = Vector((bx, by, bz))
        axis = Vector((bx * 0.45, by * 4.8 * tilt_f, 0.72)).normalized()
        B.add_sculpted_rose(bm_terra if is_terra else bm_warm, pos, axis, rad,
                            n_inner=3, n_mid=4, n_outer=5, open_factor=0.32, seed=200 + i)

    objs = [
        merge_finalize('plat:floral_planter:trough', cream, M['hallCream'], root, sharp_deg=38.0),
        merge_finalize('plat:floral_planter:brass', brass, M['hallBrass'], root, sharp_deg=40.0),
        merge_finalize('plat:floral_planter:gilt', gilt, M['hallGilt'], root, sharp_deg=40.0),
        merge_finalize('plat:floral_planter:soil', soil, M['hallSoil'], root, smooth_all=True),
        merge_finalize('plat:floral_planter:foliage', [bm_fol], M['hallPalmFrond'], root, smooth_all=True),
        merge_finalize('plat:floral_planter:flowers_warm', [bm_warm], M['hallFlowerWarm'], root, smooth_all=True),
        merge_finalize('plat:floral_planter:flowers_terracotta', [bm_terra], M['platFlowerTerracotta'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 3x2 Cycles studio contact sheet

def render_contact_sheet(parts, sheet_path, samples=28):
    os.makedirs(os.path.dirname(sheet_path), exist_ok=True)
    all_roots = [r for r, _ in parts.values()]

    def show_only(target):
        for r in all_roots:
            vis = (r == target)
            r.hide_render = not vis
            for ch in r.children:
                ch.hide_render = not vis

    C.setup_cycles(samples=samples, w=600, h=480)
    bpy.context.scene.cycles.device = 'CPU'
    C.set_world((0.28, 0.25, 0.22), strength=0.72)
    cyc = C.add_cyclorama(color=(0.48, 0.44, 0.39), back=8.5, radius=4.8, width=42.0, height=20.0, front=24.0, rough=0.84)
    C.add_area('key', (4.6, -6.2, 5.6), (0.0, 0.0, 1.0), 4.0, 1450.0, color=(1.0, 0.90, 0.76))
    C.add_area('fill', (-5.0, -4.4, 3.4), (0.0, 0.0, 1.0), 4.5, 520.0, color=(0.76, 0.85, 1.0))
    C.add_area('rim', (-1.5, 6.2, 5.0), (0.0, 0.0, 1.2), 3.6, 820.0, color=(1.0, 0.86, 0.66))

    views = [
        (parts['plat:departure_terrace'][0], (1.35, -3.55, 1.45), (0.12, -0.05, 0.68), 38.0),
        (parts['plat:coffee_cart'][0], (1.55, -3.45, 1.55), (0.05, 0.0, 1.08), 36.0),
        (parts['plat:palm_urn'][0], (1.85, -4.35, 1.85), (0.0, 0.0, 1.48), 38.0),
        (parts['plat:olive_urn'][0], (1.65, -3.65, 1.65), (0.0, 0.0, 1.32), 40.0),
        (parts['plat:cypress_urn'][0], (1.85, -4.55, 1.80), (0.0, 0.0, 1.48), 38.0),
        (parts['plat:floral_planter'][0], (0.85, -2.05, 0.98), (0.0, 0.0, 0.44), 40.0),
    ]
    cam = C.add_camera((0, -4, 1.5), (0, 0, 1), 40.0)
    only_tile = C.arg_value('--only-tile', None)
    if only_tile is not None:
        idx = int(only_tile)
        target, cloc, ctgt, lens = views[idx]
        show_only(target)
        cam.location = Vector(cloc)
        cam.data.lens = lens
        C.look_at(cam, ctgt)
        C.render_still(sheet_path)
        cyc.hide_render = True
        return
    tmp_files = []
    for idx, (target, cloc, ctgt, lens) in enumerate(views):
        show_only(target)
        cam.location = Vector(cloc)
        cam.data.lens = lens
        C.look_at(cam, ctgt)
        tp = sheet_path + f'.tile{idx}.png'
        C.render_still(tp)
        tmp_files.append(tp)

    imgs = [bpy.data.images.load(p, check_existing=False) for p in tmp_files]
    tw, th = imgs[0].size[0], imgs[0].size[1]
    sheet = bpy.data.images.new('_sheet', width=tw * 3, height=th * 2, alpha=False)
    out_buf = [0.0] * (tw * 3 * th * 2 * 4)
    # Row 1 (top in Blender bottom-up): tile0, tile1, tile2; Row 0 (bottom): tile3, tile4, tile5
    slots = [(0, th), (tw, th), (tw * 2, th), (0, 0), (tw, 0), (tw * 2, 0)]
    for im, (ox, oy) in zip(imgs, slots):
        px = list(im.pixels)
        for y in range(th):
            src0 = y * tw * 4
            dst0 = ((oy + y) * (tw * 3) + ox) * 4
            out_buf[dst0:dst0 + tw * 4] = px[src0:src0 + tw * 4]
        bpy.data.images.remove(im)
    sheet.pixels.foreach_set(out_buf)
    sheet.filepath_raw = sheet_path
    sheet.file_format = 'PNG'
    sheet.save()
    bpy.data.images.remove(sheet)
    for p in tmp_files:
        try:
            os.remove(p)
        except OSError:
            pass
    cyc.hide_render = True
    C.log(f'contact sheet {sheet_path}')


# ====================================================================== main

def main():
    out = os.path.abspath(C.arg_value('--out', os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..', '..', '..', 'public', 'platforms'))))
    os.makedirs(out, exist_ok=True)
    sheet_path = C.arg_value('--sheet', None)
    samples = int(C.arg_value('--samples', '28'))

    C.reset_scene()
    M = make_materials()

    dt_root, dt_objs, spout_tip = build_departure_terrace(M)
    cc_root, cc_objs, nozzle_tip = build_coffee_cart(M)
    pm_root, pm_objs = build_palm_urn(M)
    ol_root, ol_objs = build_olive_urn(M)
    cy_root, cy_objs = build_cypress_urn(M)
    fl_root, fl_objs = build_floral_planter(M)

    parts = {
        'plat:departure_terrace': (dt_root, dt_objs),
        'plat:coffee_cart': (cc_root, cc_objs),
        'plat:palm_urn': (pm_root, pm_objs),
        'plat:olive_urn': (ol_root, ol_objs),
        'plat:cypress_urn': (cy_root, cy_objs),
        'plat:floral_planter': (fl_root, fl_objs),
    }

    allobjs = []
    mats_used = set()
    total_tris = 0
    for name, (root, objs) in parts.items():
        t = C.report_tris(name, objs, TRI_LIMITS[name])
        total_tris += t
        mn, mx = V.bbox_world(root)
        C.log(f'BBOX {name} BL min=({mn.x:.3f}, {mn.y:.3f}, {mn.z:.3f}) max=({mx.x:.3f}, {mx.y:.3f}, {mx.z:.3f}) '
              f'| glTF size=({mx.x - mn.x:.3f}W x {mx.z - mn.z:.3f}H x {mx.y - mn.y:.3f}D)')
        for o in objs:
            mats_used.add(o['mat'])
        allobjs += [root] + objs

    # Report exact local steam anchors in both Blender Z-up and glTF +Y-up (x, z, -y)
    C.log(f'STEAM teapot_spout blender=({spout_tip.x:.4f}, {spout_tip.y:.4f}, {spout_tip.z:.4f}) '
          f'gltf=({spout_tip.x:.4f}, {spout_tip.z:.4f}, {-spout_tip.y:.4f})')
    C.log(f'STEAM espresso_nozzle blender=({nozzle_tip.x:.4f}, {nozzle_tip.y:.4f}, {nozzle_tip.z:.4f}) '
          f'gltf=({nozzle_tip.x:.4f}, {nozzle_tip.z:.4f}, {-nozzle_tip.y:.4f})')
    C.log(f'TOTAL_TRIS {total_tris}')
    C.log(f'MATS_USED {sorted(mats_used)}')

    glb = os.path.join(out, 'west_hero.glb')
    C.remove_outputs(out, ['west_hero.glb'])
    C.export_glb(glb, allobjs, vertex_colors=False, images=False)
    if not os.path.isfile(glb) or os.path.getsize(glb) == 0:
        raise SystemExit('west_hero.glb missing or empty')

    if sheet_path:
        render_contact_sheet(parts, os.path.abspath(sheet_path), samples=samples)

    C.log('west_hero done')


if __name__ == '__main__':
    main()
