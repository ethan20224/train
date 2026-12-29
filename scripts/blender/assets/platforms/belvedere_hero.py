"""Grand Meridian Terminal — Restored Grandeur: Belvedere & Shared Ceremonial Platform Heroes.

Run headless with Blender 5.2 LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python-exit-code 1 \
      --python scripts/blender/assets/platforms/belvedere_hero.py -- --out public/platforms
Add `--sheet <abs_png_path> --samples 32` to render a 2x2 Cycles studio contact sheet.

Coordinate & Export Contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  - `plat:atrium_chandelier`  origin at top ceiling mounting rosette (z=0), hangs DOWN into -Z (glTF -Y).
  - `plat:belvedere_telescope` floor grounded z=0, faces -Y (glTF +Z), eyepiece height 1.42 m.
  - `plat:splitflap_totem`     floor grounded z=0, front -Y & back +Y, dual UV [0..1] screens (`platSplitFlap`).
  - `plat:planter_island`      floor grounded z=0, long axis along Blender Y (glTF Z), central lamp globe.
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
    'plat:atrium_chandelier': 22000,
    'plat:belvedere_telescope': 10000,
    'plat:splitflap_totem': 14000,
    'plat:planter_island': 26000,
}

EXTRA_MATS = {
    'hallSoil', 'hallPalmStem', 'hallPalmFrond', 'hallFlowerWarm', 'hallCrystal',
    'platSplitFlap', 'platTeak', 'platOliveLeaf',
}
V.VALID_MATS.update(EXTRA_MATS)
V.UV_SCALE.update({
    'platTeak': 0.65,
    'hallSoil': 0.8,
})


# ====================================================================== materials (Cycles look-dev)

def make_materials():
    M = V.materials()
    M['hallSoil'] = V.make_mat('hallSoil', (0.045, 0.030, 0.019), rough=0.94)
    M['hallPalmStem'] = V.make_mat('hallPalmStem', (0.115, 0.105, 0.048), rough=0.68)
    M['hallPalmFrond'] = V.make_mat('hallPalmFrond', (0.068, 0.175, 0.045), rough=0.44, coat=0.08)
    M['hallPalmFrond'].use_backface_culling = False
    M['hallFlowerWarm'] = V.make_mat('hallFlowerWarm', (0.92, 0.84, 0.69), rough=0.52)
    M['hallFlowerWarm'].use_backface_culling = False
    M['hallCrystal'] = V.make_mat('hallCrystal', (0.96, 0.97, 0.98), rough=0.04, transmission=0.92, ior=1.55)
    M['platTeak'] = V.make_mat('platTeak', (0.28, 0.145, 0.062), rough=0.42, coat=0.14)
    M['platOliveLeaf'] = V.make_mat('platOliveLeaf', (0.21, 0.27, 0.17), rough=0.54)
    M['platOliveLeaf'].use_backface_culling = False

    # Dedicated split-flap display screen material (charcoal-black mechanical flap preview for Cycles QA)
    sf = V.make_mat('platSplitFlap', (0.020, 0.022, 0.026), rough=0.34, coat=0.22,
                    emit=(0.92, 0.78, 0.48), emit_str=0.22)
    nt = sf.node_tree
    b = C.principled(sf)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    br = nt.nodes.new('ShaderNodeTexBrick')
    br.offset = 0.0
    br.inputs['Scale'].default_value = 4.2
    br.inputs['Brick Width'].default_value = 0.88
    br.inputs['Row Height'].default_value = 0.16
    br.inputs['Mortar Size'].default_value = 0.015
    br.inputs['Color1'].default_value = (0.018, 0.020, 0.024, 1.0)
    br.inputs['Color2'].default_value = (0.045, 0.042, 0.036, 1.0)
    br.inputs['Mortar'].default_value = (0.78, 0.64, 0.30, 1.0)
    nt.links.new(tc.outputs['UV'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    M['platSplitFlap'] = sf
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


def torus_bm(center, major_r, minor_r, maj_seg=32, min_seg=8, axis='Z', tilt_rad=0.0):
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


def stadium_pts(half_w, half_straight, n_arc=12):
    """Counter-clockwise stadium outline in XY with long axis along Y."""
    pts = []
    # +Y semicircle (0 -> pi)
    for i in range(n_arc + 1):
        a = math.pi * i / n_arc
        pts.append((half_w * math.cos(a), half_straight + half_w * math.sin(a)))
    # -Y semicircle (pi -> 2pi)
    for i in range(n_arc + 1):
        a = math.pi + math.pi * i / n_arc
        pts.append((half_w * math.cos(a), -half_straight + half_w * math.sin(a)))
    return pts


def fluted_lathe_bm(profile, segs=48, flute_fn=None, cap_bot=True, cap_top=True, uv_scale=0.6):
    bm = bmesh.new()
    B.add_lathe_gadroon(bm, profile, segs=segs, cap_bottom=cap_bot, cap_top=cap_top, uv_scale=uv_scale, flute_fn=flute_fn)
    return bm


def facet_prism_bm(top_pt, length, width, thickness, yaw=0.0):
    """Octagonal cut-crystal teardrop prism pendant hanging downward from top_pt."""
    bm = bmesh.new()
    xf = Matrix.Translation(top_pt) @ Matrix.Rotation(yaw, 4, 'Z')
    rings = [
        [xf @ Vector((width * 0.25 * math.cos(a), thickness * 0.25 * math.sin(a), 0.0)) for a in [math.tau * k / 6 for k in range(6)]],
        [xf @ Vector((width * 0.50 * math.cos(a), thickness * 0.50 * math.sin(a), -length * 0.28)) for a in [math.tau * k / 6 for k in range(6)]],
        [xf @ Vector((width * 0.44 * math.cos(a), thickness * 0.44 * math.sin(a), -length * 0.68)) for a in [math.tau * k / 6 for k in range(6)]],
    ]
    rows = [[bm.verts.new(p) for p in r] for r in rings]
    tip = bm.verts.new(xf @ Vector((0.0, 0.0, -length)))
    top_c = bm.verts.new(xf @ Vector((0.0, 0.0, 0.008)))
    for k in range(6):
        k1 = (k + 1) % 6
        bm.faces.new((top_c, rows[0][k], rows[0][k1]))
        bm.faces.new((rows[0][k], rows[1][k], rows[1][k1], rows[0][k1]))
        bm.faces.new((rows[1][k], rows[2][k], rows[2][k1], rows[1][k1]))
        bm.faces.new((rows[2][k], tip, rows[2][k1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def dwarf_palm_into(bm_stem, bm_frond, base_xy, z_soil, height_scale=1.0, seed=1):
    """Build a lush compact Kentia dwarf palm inside the planter island bed."""
    rng = random.Random(seed)
    bx, by = base_xy
    origin_xy = Vector((bx, by, 0.0))
    n_canes = 5
    cane_tops = []
    for ci in range(n_canes):
        az = math.tau * ci / n_canes + rng.uniform(-0.22, 0.22)
        base_r = 0.015 if ci == 0 else rng.uniform(0.032, 0.072)
        cane_h = (0.48 if ci == 0 else rng.uniform(0.28, 0.42)) * height_scale
        lean = (0.04 if ci == 0 else rng.uniform(0.07, 0.14)) * height_scale
        pts, rads = [], []
        for s in range(6):
            t = s / 5
            ro = base_r + lean * (t ** 1.35)
            sw = az + 0.12 * math.sin(t * math.pi)
            pts.append(origin_xy + Vector((ro * math.cos(sw), ro * math.sin(sw), z_soil - 0.03 + cane_h * t)))
            rads.append((0.020 - 0.008 * t) * height_scale)
        tip_dir = (pts[-1] - pts[-2]).normalized()
        B.add_tube(bm_stem, pts, rads, sides=5, cap_start=True, cap_end=True, uv_scale=0.35)
        cane_tops.append((pts[-1], tip_dir, rads[-1]))

    specs = []
    for k in range(5):
        specs.append((math.tau * k / 5 + 0.25, k % n_canes, 0.26 * height_scale, 0.56 * height_scale, 76, 46, 6, 0.20 * height_scale, 0.036))
    for k in range(5):
        specs.append((math.tau * k / 5 + 0.05, (k + 1) % n_canes, 0.18 * height_scale, 0.48 * height_scale, 54, 72, 6, 0.19 * height_scale, 0.036))

    for az, cidx, pet_l, rach_l, el0, droop_deg, n_pairs, llen_m, lw_m in specs:
        az += rng.uniform(-0.18, 0.18)
        ctop, cdir, cr = cane_tops[cidx]
        anchor = ctop - cdir * 0.05
        horiz = Vector((math.cos(az), math.sin(az), 0.0))
        side_h = Vector((-math.sin(az), math.cos(az), 0.0))
        total_l = pet_l + rach_l
        n_sp = 8
        spine = [anchor]
        cur = anchor.copy()
        for i in range(1, n_sp + 1):
            t = i / n_sp
            elev = math.radians(el0 - droop_deg * (t ** 1.45))
            sd = (horiz * math.cos(elev) + Vector((0, 0, math.sin(elev)))).normalized()
            if t < 0.28:
                sd = sd.lerp(cdir, 0.72 * (1.0 - t / 0.28)).normalized()
            cur = cur + sd * (total_l / n_sp)
            spine.append(cur.copy())
        pe = max(2, int(round(n_sp * (pet_l / total_l))))
        B.add_tube(bm_stem, spine[:pe + 1], [cr * 0.9 - 0.003 * (i / pe) for i in range(pe + 1)], sides=5, cap_start=True, cap_end=False)
        rach = spine[pe:]
        B.add_tube(bm_frond, rach, [0.0055 * (1.0 - 0.75 * i / max(1, len(rach) - 1)) for i in range(len(rach))], sides=3, cap_start=False, cap_end=True)
        rframes = B.parallel_frames(rach)
        for pi in range(n_pairs):
            u = (pi + 0.15) / (n_pairs + 0.25)
            fidx = u * (len(rach) - 1)
            i0 = min(int(fidx), len(rach) - 2)
            fr = fidx - i0
            pos = rach[i0].lerp(rach[i0 + 1], fr)
            tang = rframes[i0][0].lerp(rframes[i0 + 1][0], fr).normalized()
            lat = tang.cross(Vector((0, 0, 1)))
            lat = side_h.copy() if lat.length < 1e-4 else lat.normalized()
            up_l = lat.cross(tang).normalized()
            env = math.sin(math.pi * (0.12 + 0.84 * u)) ** 0.7
            llen = llen_m * env * rng.uniform(0.92, 1.06)
            lw = lw_m * (0.65 + 0.35 * env)
            fwd_a = math.radians(56.0 - 26.0 * u)
            for sgn in (-1.0, 1.0):
                ldir = (tang * math.cos(fwd_a) + lat * (sgn * math.sin(fwd_a) * 0.95) + up_l * (math.sin(fwd_a) * 0.24)).normalized()
                lside = ldir.cross(up_l)
                lside = tang.copy() if lside.length < 1e-4 else lside.normalized()
                lup = lside.cross(ldir).normalized()
                B.add_palm_leaflet(bm_frond, pos, ldir, lside, lup, llen, lw, droop=0.35 + 0.24 * u, vfold_angle=math.radians(20))


def fern_rosette_into(bm_frond, center, n_fronds=7, radius=0.46, seed=10):
    """Add arching sculpted Boston-fern fronds radiating smoothly outward from `center`."""
    rng = random.Random(seed)
    c = Vector(center)
    for k in range(n_fronds):
        az = math.tau * k / n_fronds + rng.uniform(-0.24, 0.24)
        horiz = Vector((math.cos(az), math.sin(az), 0.0))
        side_h = Vector((-math.sin(az), math.cos(az), 0.0))
        flen = radius * rng.uniform(0.82, 1.15)
        elev0 = math.radians(rng.uniform(42, 62))
        droop_tot = math.radians(rng.uniform(76, 102))
        pts = [c + horiz * 0.02]
        cur = pts[0].copy()
        steps = 6
        for i in range(1, steps + 1):
            t = i / steps
            el = elev0 - droop_tot * (t ** 1.38)
            cur = cur + (horiz * math.cos(el) + Vector((0, 0, math.sin(el)))) * (flen / steps)
            pts.append(cur.copy())
        B.add_tube(bm_frond, pts, [0.004 * (1 - 0.72 * i / steps) for i in range(steps + 1)], sides=3, cap_start=True, cap_end=True)
        frames = B.parallel_frames(pts)
        for pi in range(5):
            u = 0.22 + 0.74 * (pi / 4)
            fidx = u * (len(pts) - 1)
            i0 = min(int(fidx), len(pts) - 2)
            fr = fidx - i0
            pos = pts[i0].lerp(pts[i0 + 1], fr)
            tang = frames[i0][0].lerp(frames[i0 + 1][0], fr).normalized()
            lat = tang.cross(Vector((0, 0, 1)))
            lat = side_h.copy() if lat.length < 1e-4 else lat.normalized()
            up_l = lat.cross(tang).normalized()
            env = math.sin(math.pi * (0.14 + 0.80 * u)) ** 0.7
            llen = 0.135 * env * (radius / 0.46)
            for sgn in (-1.0, 1.0):
                ldir = (tang * 0.55 + lat * (sgn * 0.82) + up_l * 0.18).normalized()
                lside = ldir.cross(up_l)
                lside = tang.copy() if lside.length < 1e-4 else lside.normalized()
                lup = lside.cross(ldir).normalized()
                B.add_cupped_leaf(bm_frond, pos, ldir, lside, lup, llen, 0.040 * (0.7 + 0.3 * env), cup=0.22)


# ====================================================================== 1. plat:atrium_chandelier

def build_atrium_chandelier(M):
    """Ornate 1910 Beaux-Arts bronze & fluted opal-glass chandelier.
    Origin (0, 0, 0) at top ceiling mounting rosette; hangs DOWN into -Z to z = -1.25 m; Ø ~1.52 m.
    """
    root = V.make_root('plat:atrium_chandelier')
    bronze, gilt, brass, opal, bulb, crystal = [], [], [], [], [], []

    # Ceiling mounting rosette flush at z = 0.000 (no vertex above z = 0.0!)
    bronze.append(V.revolve_profile([
        (0.002, 0.000), (0.185, 0.000), (0.185, -0.024), (0.168, -0.044),
        (0.142, -0.068), (0.112, -0.088), (0.072, -0.106), (0.044, -0.126),
        (0.048, -0.148), (0.036, -0.168), (0.022, -0.180),
    ], nseg=32))
    gilt.append(torus_bm((0, 0, -0.024), 0.186, 0.010, maj_seg=32, min_seg=6))
    gilt.append(torus_bm((0, 0, -0.104), 0.078, 0.009, maj_seg=24, min_seg=6))

    # Central fluted downrod column & decorative urn hub (z = -0.16 .. -0.78)
    bronze.append(V.revolve_profile([
        (0.022, -0.168), (0.026, -0.24), (0.038, -0.27), (0.026, -0.30),
        (0.022, -0.44), (0.048, -0.48), (0.078, -0.52), (0.086, -0.56),
        (0.064, -0.60), (0.092, -0.64), (0.145, -0.68), (0.112, -0.74),
        (0.060, -0.78),
    ], nseg=28))
    gilt.append(torus_bm((0, 0, -0.27), 0.042, 0.009, maj_seg=22, min_seg=6))
    gilt.append(torus_bm((0, 0, -0.55), 0.088, 0.011, maj_seg=26, min_seg=6))
    gilt.append(torus_bm((0, 0, -0.68), 0.148, 0.012, maj_seg=28, min_seg=6))

    # Main monumental bronze corona crown ring (r = 0.56 .. 0.62, z = -0.63 .. -0.74)
    bronze.append(V.revolve_profile([
        (0.558, -0.630), (0.618, -0.630), (0.628, -0.652), (0.612, -0.678),
        (0.626, -0.708), (0.616, -0.735), (0.558, -0.735), (0.548, -0.700),
        (0.558, -0.630),
    ], nseg=48, cap_bot=False, cap_top=False))
    gilt.append(torus_bm((0, 0, -0.632), 0.622, 0.012, maj_seg=48, min_seg=6))
    gilt.append(torus_bm((0, 0, -0.734), 0.620, 0.012, maj_seg=48, min_seg=6))
    gilt.append(torus_bm((0, 0, -0.682), 0.620, 0.008, maj_seg=48, min_seg=5))

    # Upper inner gilt filigree ring (r = 0.34, z = -0.44) + 4 curved S-scroll braces
    brass.append(torus_bm((0, 0, -0.44), 0.32, 0.010, maj_seg=36, min_seg=6))
    for k in range(4):
        a = math.pi * 0.25 + k * math.pi * 0.5
        ca, sa = math.cos(a), math.sin(a)
        # Diagonal beaded suspension rod from rosette to main corona
        p_top = Vector((0.088 * ca, 0.088 * sa, -0.115))
        p_bot = Vector((0.578 * ca, 0.578 * sa, -0.635))
        bronze.append(tube_bm([p_top, p_bot], [0.009, 0.009], sides=7))
        for frac in (0.22, 0.45, 0.68, 0.88):
            bp = p_top.lerp(p_bot, frac)
            gilt.append(V.uv_sphere_bm(0.016, seg=10, rings=7, zscale=1.15, center=bp))
        # Sweeping gilt S-scroll struts tying hub to outer ring
        gilt.append(bezier_bm(
            (0.075 * ca, 0.075 * sa, -0.54),
            (0.24 * ca, 0.24 * sa, -0.39),
            (0.42 * ca, 0.42 * sa, -0.50),
            (0.555 * ca, 0.555 * sa, -0.64),
            0.011, 0.010, r_mid=0.008, steps=12, sides=6,
        ))
        # Inner delicate scroll connecting hub to underside of corona
        bronze.append(bezier_bm(
            (0.11 * ca, 0.11 * sa, -0.71),
            (0.26 * ca, 0.26 * sa, -0.82),
            (0.44 * ca, 0.44 * sa, -0.77),
            (0.56 * ca, 0.56 * sa, -0.73),
            0.011, 0.009, r_mid=0.010, steps=10, sides=6,
        ))

    # 16 embossed rosette bosses around corona perimeter
    for k in range(16):
        a = math.tau * k / 16
        ca, sa = math.cos(a), math.sin(a)
        xf = Matrix.Translation((0.632 * ca, 0.632 * sa, -0.682)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        gilt.append(V.revolve_profile([(0.028, -0.006), (0.030, 0.006), (0.018, 0.014), (0.004, 0.016)], nseg=10, xform=xf))

    # 8 outer scrolled candle arms with scalloped bobeches & fluted opal tulip globes (outer span Ø ~1.56 m!)
    for k in range(8):
        a = math.tau * k / 8
        ca, sa = math.cos(a), math.sin(a)
        p0 = (0.605 * ca, 0.605 * sa, -0.682)
        p1 = (0.725 * ca, 0.725 * sa, -0.735)
        p2 = (0.795 * ca, 0.795 * sa, -0.655)
        p3 = (0.710 * ca, 0.710 * sa, -0.545)
        bronze.append(bezier_bm(p0, p1, p2, p3, 0.017, 0.011, r_mid=0.013, steps=12, sides=7))
        # Underside curling volute flourish
        gilt.append(bezier_bm(
            (0.62 * ca, 0.62 * sa, -0.70),
            (0.69 * ca, 0.69 * sa, -0.77),
            (0.75 * ca, 0.75 * sa, -0.75),
            (0.73 * ca, 0.73 * sa, -0.68),
            0.008, 0.005, r_mid=0.006, steps=8, sides=5,
        ))
        gx, gy, gz = 0.710 * ca, 0.710 * sa, -0.545
        xf_g = Matrix.Translation((gx, gy, gz))
        # Scalloped gilt bobeche drip dish & gallery cup
        gilt.append(V.revolve_profile([
            (0.018, -0.012), (0.062, -0.004), (0.072, 0.012), (0.056, 0.018),
            (0.044, 0.028), (0.052, 0.042), (0.042, 0.045),
        ], nseg=16, xform=xf_g))
        # Fluted opal-glass tulip globe (real gentle vertical ribs!)
        t_prof = [
            (0.036, 0.034), (0.058, 0.062), (0.074, 0.112),
            (0.072, 0.165), (0.054, 0.210), (0.030, 0.240), (0.008, 0.248),
        ]
        bm_tulip = fluted_lathe_bm(
            t_prof, segs=24,
            flute_fn=lambda phi, r, z, i: 0.0045 * math.cos(12.0 * phi) * (0.3 + 0.7 * math.sin(math.pi * i / 6)),
            cap_bot=True, cap_top=True, uv_scale=0.35,
        )
        bm_tulip.transform(xf_g)
        opal.append(bm_tulip)
        # Warm glowing inner filament bulb core
        bulb.append(V.uv_sphere_bm(0.030, seg=10, rings=7, zscale=1.35, center=(gx, gy, gz + 0.125)))

    # Lower central fluted opal diffuser hemisphere bowl (z = -0.73 .. -1.07)
    bowl_prof = [
        (0.415, -0.725), (0.408, -0.785), (0.372, -0.865),
        (0.305, -0.945), (0.208, -1.008), (0.095, -1.045), (0.004, -1.056),
    ]
    bm_bowl = fluted_lathe_bm(
        bowl_prof, segs=40,
        flute_fn=lambda phi, r, z, i: 0.007 * math.cos(20.0 * phi) * math.sin(math.pi * i / 6),
        cap_bot=False, cap_top=True, uv_scale=0.5,
    )
    opal.append(bm_bowl)
    bulb.append(V.uv_sphere_bm(0.115, seg=14, rings=9, zscale=0.65, center=(0, 0, -0.86)))

    # Brass rim collar + 8 meridian cradle ribs hugging the diffuser bowl
    brass.append(torus_bm((0, 0, -0.730), 0.422, 0.016, maj_seg=40, min_seg=6))
    for k in range(8):
        a = math.tau * k / 8 + math.pi / 8
        ca, sa = math.cos(a), math.sin(a)
        pts = [( (r + 0.010) * ca, (r + 0.010) * sa, z ) for (r, z) in bowl_prof[:-1]]
        bronze.append(tube_bm(pts, [0.008] * len(pts), sides=5))

    # 24 delicate hanging faceted crystal prism drops along outer corona & diffuser rim
    for k in range(16):
        a = math.tau * k / 16 + math.pi / 32
        crystal.append(facet_prism_bm((0.592 * math.cos(a), 0.592 * math.sin(a), -0.742), 0.145, 0.036, 0.018, yaw=a))
    for k in range(12):
        a = math.tau * k / 12
        crystal.append(facet_prism_bm((0.402 * math.cos(a), 0.402 * math.sin(a), -0.742), 0.120, 0.032, 0.016, yaw=a))

    # Lathe-turned gilt acorn drop finial landing cleanly at exact z = -1.250 m!
    gilt.append(V.revolve_profile([
        (0.095, -1.045), (0.106, -1.062), (0.072, -1.088), (0.056, -1.112),
        (0.064, -1.148), (0.044, -1.188), (0.018, -1.224), (0.006, -1.246), (0.002, -1.250),
    ], nseg=20))

    objs = [
        merge_finalize('plat:atrium_chandelier:bronze', bronze, M['hallBronze'], root, sharp_deg=42.0),
        merge_finalize('plat:atrium_chandelier:gilt', gilt, M['hallGilt'], root, sharp_deg=42.0),
        merge_finalize('plat:atrium_chandelier:brass', brass, M['hallBrass'], root, sharp_deg=42.0),
        merge_finalize('plat:atrium_chandelier:opal', opal, M['hallOpal'], root, smooth_all=True),
        merge_finalize('plat:atrium_chandelier:bulb', bulb, M['hallBulb'], root, smooth_all=True),
        merge_finalize('plat:atrium_chandelier:crystal', crystal, M['hallCrystal'], root, sharp_deg=15.0),
    ]
    return root, objs


# ====================================================================== 2. plat:belvedere_telescope

def build_belvedere_telescope(M):
    """1910 brass coin-operated binocular viewing pedestal. Grounded z=0, faces -Y (glTF +Z), eyepiece z=1.42 m."""
    root = V.make_root('plat:belvedere_telescope')
    verde, bronze, brass, gilt, dark, glass = [], [], [], [], [], []

    # Stepped circular verde-marble plinth (z = 0.000 .. 0.145)
    verde.append(V.revolve_profile([
        (0.340, 0.000), (0.340, 0.055), (0.312, 0.072), (0.285, 0.095),
        (0.242, 0.118), (0.228, 0.145),
    ], nseg=36))
    brass.append(torus_bm((0, 0, 0.012), 0.341, 0.012, maj_seg=36, min_seg=6))
    brass.append(torus_bm((0, 0, 0.142), 0.228, 0.011, maj_seg=32, min_seg=6))

    # Moulded cast-bronze fluted classical column (z = 0.145 .. 1.075)
    bronze.append(V.revolve_profile([
        (0.185, 0.145), (0.198, 0.172), (0.165, 0.215), (0.132, 0.260),
        (0.116, 0.295), (0.116, 0.315),
    ], nseg=28))
    # Fluted tapered column shaft (14 flutes with subtle entasis)
    bronze.append(V.fluted_column(0.104, 0.084, 0.315, 0.945, n_flutes=14, flute_depth=0.0055, nz=7, entasis=0.004))
    # Waist collar & Classical capital
    brass.append(torus_bm((0, 0, 0.318), 0.114, 0.013, maj_seg=28, min_seg=6))
    brass.append(torus_bm((0, 0, 0.625), 0.102, 0.012, maj_seg=28, min_seg=6))
    bronze.append(V.revolve_profile([
        (0.086, 0.945), (0.112, 0.972), (0.138, 1.010), (0.148, 1.045), (0.128, 1.075),
    ], nseg=28))
    gilt.append(torus_bm((0, 0, 1.048), 0.148, 0.011, maj_seg=28, min_seg=6))

    # Brass coin-mechanism box mounted on +X side of column (z = 0.72 .. 0.92)
    brass.append(V.bevel_box(0.095, 0.145, 0.185, bev=0.008, center=(0.128, 0.0, 0.820)))
    gilt.append(V.bevel_box(0.022, 0.095, 0.115, bev=0.004, center=(0.178, 0.0, 0.830)))
    # Coin slot recessed dark bar & turn crank knob
    dark.append(V.bevel_box(0.010, 0.008, 0.044, bev=0.001, center=(0.189, -0.020, 0.848)))
    xf_kn = Matrix.Translation((0.186, 0.025, 0.805)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    brass.append(V.revolve_profile([(0.016, 0.0), (0.018, 0.012), (0.009, 0.022), (0.022, 0.036), (0.014, 0.044)], nseg=14, xform=xf_kn))

    # Azimuth rotating turret collar & cast-bronze elevation yoke (pivot trunnions at z = 1.38)
    brass.append(V.revolve_profile([
        (0.118, 1.075), (0.118, 1.115), (0.102, 1.132), (0.088, 1.158), (0.112, 1.178),
    ], nseg=28))
    for sx in (-1.0, 1.0):
        # Tapered curved U-fork yoke arm
        bronze.append(bezier_bm(
            (sx * 0.042, 0.0, 1.155),
            (sx * 0.145, 0.0, 1.168),
            (sx * 0.168, 0.0, 1.290),
            (sx * 0.162, 0.0, 1.395),
            0.032, 0.024, r_mid=0.028, steps=12, sides=10,
        ))
        # Pivot boss & knurled tension thumbwheel
        xf_tr = Matrix.Translation((sx * 0.162, 0.0, 1.395)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        gilt.append(V.revolve_profile([
            (0.032, -0.020 * sx), (0.032, 0.022 * sx), (0.018, 0.030 * sx), (0.028, 0.044 * sx), (0.012, 0.052 * sx),
        ], nseg=16, xform=xf_tr))

    # Tilted binocular optical assembly (facing -Y, elevated +3.5° toward golden sky/tracks, eyepiece z = 1.420!)
    pitch = math.radians(3.5)
    pivot = Vector((0.0, 0.0, 1.395))
    # Rotate around X so -Y tilts UP (+Z): +pitch around X sends (0,-1,0) -> (0, -cos, -sin), so use -pitch!
    xf_opt = Matrix.Translation(pivot) @ Matrix.Rotation(-pitch, 4, 'X')

    # Twin precision brass barrels aligned along local -Y (Rx(-90°) sends local -Z -> Blender -Y / glTF +Z!)
    for sx in (-1.0, 1.0):
        bx = sx * 0.068
        xf_b = xf_opt @ Matrix.Translation((bx, 0.0, 0.0)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')
        # Main tapered barrel from eyepiece (+0.27) to open hollow wide objective hood (-0.360)!
        brass.append(V.revolve_profile([
            (0.052, -0.312),  # inner hood wall meeting recessed objective lens!
            (0.056, -0.354),
            (0.064, -0.360),  # objective hood lip (-Y front!)
            (0.066, -0.295),
            (0.056, -0.280),
            (0.054, -0.155),
            (0.062, -0.140),  # prism housing shoulder
            (0.062, -0.010),
            (0.050, 0.045),
            (0.044, 0.145),
            (0.034, 0.175),
            (0.028, 0.228),
            (0.032, 0.258),
            (0.024, 0.270),
        ], nseg=28, xform=xf_b, cap_bot=False, cap_top=True))
        # Gilt knurled focusing rings & objective rim ring
        gilt.append(V.revolve_profile([(0.068, -0.352), (0.068, -0.338)], nseg=24, xform=xf_b, cap_bot=False, cap_top=False))
        gilt.append(V.revolve_profile([(0.059, -0.156), (0.059, -0.138)], nseg=24, xform=xf_b, cap_bot=False, cap_top=False))
        gilt.append(V.revolve_profile([(0.048, 0.118), (0.048, 0.138)], nseg=24, xform=xf_b, cap_bot=False, cap_top=False))
        # Recessed leather/rubber rear eyepiece cup (centered ~ z=1.42)
        dark.append(V.revolve_profile([
            (0.024, 0.262), (0.034, 0.268), (0.035, 0.296), (0.021, 0.298),
        ], nseg=20, xform=xf_b))
        # Deep dark optical baffle backing disc right behind objective glass lens so barrel reads deep!
        dark.append(V.revolve_profile([
            (0.002, -0.310), (0.053, -0.310),
        ], nseg=20, xform=xf_b, cap_bot=False, cap_top=False))
        # Deeply recessed tinted glass objective lens nested cleanly INSIDE wide front hood (y = -0.320)
        bm_lens = bmesh.new()
        bmesh.ops.create_cone(bm_lens, cap_ends=True, cap_tris=False, segments=22, radius1=0.052, radius2=0.052, depth=0.008)
        bm_lens.transform(xf_opt @ Matrix.Translation((bx, -0.322, 0.0)) @ Matrix.Rotation(-math.pi / 2, 4, 'X'))
        glass.append(bm_lens)
        # Eyepiece rear lens tucked inside leather eyepiece cup
        bm_el = bmesh.new()
        bmesh.ops.create_cone(bm_el, cap_ends=True, cap_tris=False, segments=16, radius1=0.018, radius2=0.018, depth=0.006)
        bm_el.transform(xf_opt @ Matrix.Translation((bx, 0.278, 0.0)) @ Matrix.Rotation(-math.pi / 2, 4, 'X'))
        glass.append(bm_el)

    # Central bridge housing linking left & right barrels + top sighting crest + brow shield
    bronze.append(V.bevel_box(0.145, 0.165, 0.072, bev=0.008, center=(0.0, -0.055, 0.0), xform=xf_opt))
    bronze.append(V.bevel_box(0.285, 0.068, 0.052, bev=0.008, center=(0.0, 0.0, 0.0), xform=xf_opt))
    # Rear molded brow visor hood above eyepieces
    dark.append(V.bevel_box(0.185, 0.048, 0.020, bev=0.005, center=(0.0, 0.258, 0.048), xform=xf_opt))
    # Top sighting ridge fin along center axis
    gilt.append(V.bevel_box(0.018, 0.220, 0.022, bev=0.004, center=(0.0, -0.145, 0.048), xform=xf_opt))

    objs = [
        merge_finalize('plat:belvedere_telescope:plinth', verde, M['hallVerde'], root, sharp_deg=38.0),
        merge_finalize('plat:belvedere_telescope:bronze', bronze, M['hallBronze'], root, sharp_deg=42.0),
        merge_finalize('plat:belvedere_telescope:brass', brass, M['hallBrass'], root, sharp_deg=44.0),
        merge_finalize('plat:belvedere_telescope:gilt', gilt, M['hallGilt'], root, sharp_deg=42.0),
        merge_finalize('plat:belvedere_telescope:dark', dark, M['hallLeatherDark'], root, sharp_deg=44.0),
        merge_finalize('plat:belvedere_telescope:glass', glass, M['hallGlass'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 3. plat:splitflap_totem

def build_splitflap_totem(M):
    """Beaux-Arts mechanical split-flap departure board totem (1.92 m W x 2.68 m H x 0.50 m D).
    Dual UV-mapped [0..1] display screens (`platSplitFlap`) on BOTH front (-Y) and back (+Y) faces.
    """
    root = V.make_root('plat:splitflap_totem')
    verde, walnut, brass, gilt, bronze, opal, bulb = [], [], [], [], [], [], []

    # Stepped dark verde-marble plinth (z = 0.000 .. 0.340)
    verde.append(V.stepped_box([
        (1.92, 0.52, 0.000),
        (1.92, 0.52, 0.145),
        (1.86, 0.48, 0.185),
        (1.82, 0.44, 0.310),
        (1.86, 0.46, 0.340),
    ]))
    # Brass kickplate molding around base
    brass.append(V.bevel_box(1.93, 0.53, 0.048, bev=0.005, center=(0.0, 0.0, 0.024)))
    gilt.append(V.bevel_box(1.88, 0.49, 0.020, bev=0.004, center=(0.0, 0.0, 0.342)))

    # Main walnut cabinet core (z = 0.35 .. 2.08, width 1.72, depth 0.36)
    walnut.append(V.bevel_box(1.72, 0.36, 1.73, bev=0.008, center=(0.0, 0.0, 1.215)))

    # Four fluted engaged corner pilasters (walnut shaft + brass collars + gilt capitals)
    for sx in (-0.825, 0.825):
        for sy in (-0.175, 0.175):
            xf = Matrix.Translation((sx, sy, 0.0))
            walnut.append(V.fluted_column(0.068, 0.064, 0.36, 2.01, n_flutes=10, flute_depth=0.0045, nz=5, xform=xf))
            brass.append(V.bevel_box(0.155, 0.155, 0.042, bev=0.006, center=(sx, sy, 0.375)))
            brass.append(torus_bm((sx, sy, 0.90), 0.072, 0.008, maj_seg=20, min_seg=5))
            gilt.append(V.bevel_box(0.162, 0.162, 0.056, bev=0.007, center=(sx, sy, 2.030)))

    # Lower wainscot fielded walnut panels + gilt pinstripe bead molding (both front & back!)
    for sy_sign in (-1.0, 1.0):
        yf = sy_sign * 0.184
        for px in (-0.42, 0.42):
            walnut.append(V.bevel_box(0.60, 0.024, 0.40, bev=0.006, center=(px, yf, 0.64)))
            gilt.append(V.make_frame_rect(
                0.65, 0.45, 0.018, 0.020,
                V.face_matrix((px, yf, 0.64), (1, 0, 0), (0, 0, 1), (0, sy_sign, 0)),
            ))
        # Horizontal moulded dado belt rail beneath split-flap display
        brass.append(V.bevel_box(1.66, 0.052, 0.056, bev=0.008, center=(0.0, sy_sign * 0.194, 0.910)))

        # Deep bevelled brass display frame surrounding split-flap screen (1.44 W x 0.96 H centered at z=1.46)
        xf_fr = V.face_matrix((0.0, sy_sign * 0.192, 1.460), (1, 0, 0), (0, 0, 1), (0, sy_sign, 0))
        brass.append(V.make_frame_rect(1.56, 1.08, 0.048, 0.064, xf_fr))
        xf_gl = V.face_matrix((0.0, sy_sign * 0.200, 1.460), (1, 0, 0), (0, 0, 1), (0, sy_sign, 0))
        gilt.append(V.make_frame_rect(1.47, 0.99, 0.024, 0.018, xf_gl))

    # Side cast-bronze mechanical louver ventilation grilles (x = ±0.865)
    for sx_sign in (-1.0, 1.0):
        bronze.append(V.bevel_box(0.026, 0.22, 0.72, bev=0.004, center=(sx_sign * 0.862, 0.0, 1.38)))
        for li in range(9):
            lz = 1.09 + li * 0.072
            brass.append(V.bevel_box(0.032, 0.175, 0.014, bev=0.002, center=(sx_sign * 0.868, 0.0, lz)))

    # Stepped Beaux-Arts / Deco walnut & brass cornice (z = 2.06 .. 2.40)
    walnut.append(V.stepped_box([
        (1.76, 0.42, 2.060),
        (1.88, 0.48, 2.135),
        (1.94, 0.52, 2.235),
        (1.88, 0.47, 2.310),
        (1.74, 0.40, 2.365),
    ]))
    brass.append(V.bevel_box(1.96, 0.54, 0.036, bev=0.005, center=(0.0, 0.0, 2.235)))
    brass.append(V.bevel_box(1.80, 0.44, 0.028, bev=0.005, center=(0.0, 0.0, 2.365)))
    # Classical dentil block teeth under cornice overhang on front & back
    for sy_sign in (-1.0, 1.0):
        for i in range(15):
            dx = -0.77 + i * (1.54 / 14.0)
            gilt.append(V.bevel_box(0.044, 0.028, 0.032, bev=0.003, center=(dx, sy_sign * 0.236, 2.185)))
        # Warm opal header sconce bar illuminating the departure board cornice
        brass.append(V.bevel_box(1.16, 0.068, 0.088, bev=0.008, center=(0.0, sy_sign * 0.232, 2.025)))
        opal.append(V.bevel_box(1.06, 0.056, 0.056, bev=0.012, center=(0.0, sy_sign * 0.242, 2.018)))
        bulb.append(V.bevel_box(0.96, 0.018, 0.018, bev=0.004, center=(0.0, sy_sign * 0.235, 2.018)))

    # Gilt sunburst crest finial rising to exact z = 2.680 m
    gilt.append(V.stepped_box([
        (0.92, 0.22, 2.375),
        (0.66, 0.17, 2.455),
        (0.36, 0.12, 2.525),
    ]))
    # Radiating fluted brass sunburst rays + central medallion & spire tip
    for ri in range(7):
        ang = math.radians(-60 + ri * 20)
        rlen = 0.22 - abs(ri - 3) * 0.024
        xf_r = Matrix.Translation((0.0, 0.0, 2.45)) @ Matrix.Rotation(ang, 4, 'Y')
        gilt.append(V.bevel_box(0.028, 0.042, rlen, bev=0.005, center=(0.0, 0.0, rlen * 0.5), xform=xf_r))
    xf_med = Matrix.Translation((0.0, 0.0, 2.48)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    brass.append(V.revolve_profile([(0.095, -0.048), (0.095, 0.048), (0.052, 0.062), (0.012, 0.066)], nseg=20, xform=xf_med))
    gilt.append(V.revolve_profile([
        (0.028, 2.525), (0.036, 2.560), (0.020, 2.620), (0.008, 2.668), (0.002, 2.680),
    ], nseg=14))

    objs = [
        merge_finalize('plat:splitflap_totem:plinth', verde, M['hallVerde'], root, sharp_deg=38.0),
        merge_finalize('plat:splitflap_totem:walnut', walnut, M['hallWalnut'], root, sharp_deg=40.0),
        merge_finalize('plat:splitflap_totem:brass', brass, M['hallBrass'], root, sharp_deg=38.0),
        merge_finalize('plat:splitflap_totem:gilt', gilt, M['hallGilt'], root, sharp_deg=38.0),
        merge_finalize('plat:splitflap_totem:bronze', bronze, M['hallBronze'], root, sharp_deg=40.0),
        merge_finalize('plat:splitflap_totem:opal', opal, M['hallOpal'], root, smooth_all=True),
        merge_finalize('plat:splitflap_totem:bulb', bulb, M['hallBulb'], root, smooth_all=True),
    ]

    # Dual upright planar UV [0..1] display screen quads (front -Y, back +Y readable left-to-right!)
    xf_front = V.face_matrix((0.0, -0.188, 1.460), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    xf_back = V.face_matrix((0.0, 0.188, 1.460), (-1, 0, 0), (0, 0, 1), (0, 1, 0))
    objs.append(V.uv_quad('plat:splitflap_totem:screen_front', 1.43, 0.95, M['platSplitFlap'], root, xf_front))
    objs.append(V.uv_quad('plat:splitflap_totem:screen_back', 1.43, 0.95, M['platSplitFlap'], root, xf_back))

    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 4. plat:planter_island

def build_planter_island(M):
    """Sculpted stadium-oval honed limestone planter island (~2.44 m W x 3.60 m L),
    built-in curved wrap-around slatted teak & scrolled bronze benches, lush palms/ferns/boxwood,
    and central fluted bronze Beaux-Arts lamp post with warm opal globe (~3.16 m tall).
    """
    rng = random.Random(1915)
    root = V.make_root('plat:planter_island')
    cream, brass, bronze, gilt, teak, soil, stems, fronds, olive, opal, bulb = (
        [], [], [], [], [], [], [], [], [], [], []
    )

    # --- 1. Stadium honed limestone curb (outer body 1.66 x 2.86, inner soil cavity 1.32 x 2.52, height 0.52)
    curb_levels = [
        (0.000, 0.855, 0.625),
        (0.075, 0.855, 0.625),
        (0.095, 0.810, 0.605),
        (0.140, 0.775, 0.585),
        (0.415, 0.775, 0.585),
        (0.440, 0.835, 0.625),
        (0.485, 0.862, 0.640),  # bullnose coping overhang
        (0.515, 0.840, 0.626),
        (0.525, 0.790, 0.595),
    ]
    bm_curb = bmesh.new()
    outer_rings = []
    for z, hw, hs in curb_levels:
        outer_rings.append([Vector((x, y, z)) for x, y in stadium_pts(hw, hs, n_arc=10)])
    # Inner vertical wall dropping cleanly back down to soil floor (so no hollow bottom gap!)
    inner_top = [Vector((x, y, 0.525)) for x, y in stadium_pts(0.665, 0.555, n_arc=10)]
    inner_bot = [Vector((x, y, 0.340)) for x, y in stadium_pts(0.655, 0.545, n_arc=10)]
    V.loft_rings(bm_curb, outer_rings + [inner_top, inner_bot], cap_bot=True, cap_top=True)
    cream.append(bm_curb)

    # Continuous stadium brass kick trim ring at z = 0.032
    kick_pts = [Vector((x, y, 0.036)) for x, y in stadium_pts(0.860, 0.626, n_arc=10)]
    bm_kick = V.sweep_tube(kick_pts, 0.018, nseg=5, closed=True)
    brass.append(bm_kick)

    # Subtle gilt framed architectural recess moldings along straight side walls (x = ±0.782)
    for sx in (-1.0, 1.0):
        gilt.append(V.make_frame_rect(
            0.96, 0.21, 0.018, 0.022,
            V.face_matrix((sx * 0.778, 0.0, 0.278), (0, sx, 0), (0, 0, 1), (sx, 0, 0)),
        ))

    # --- 2. Built-in curved wrap-around slatted teak & scrolled bronze benches (-X & +X long sides)
    # Each bench sweeps smoothly from y = -1.16 to +1.16 with gentle outward flare matching the island curve
    for sx in (-1.0, 1.0):
        ys = [-1.05 + i * (2.10 / 12.0) for i in range(13)]
        # Seat slats (5 ergonomic contoured horizontal slats following slight curve around ends)
        seat_prof = [
            (0.06, 0.452), (0.145, 0.440), (0.230, 0.436), (0.315, 0.444), (0.398, 0.458),
        ]
        for off_x, sz in seat_prof:
            pts = []
            for y in ys:
                # Follow stadium end taper slightly past |y| > 0.62
                dy = max(0.0, abs(y) - 0.58)
                curb_x = math.sqrt(max(0.0, 0.80 ** 2 - dy ** 2)) if dy > 0 else 0.80
                pts.append(Vector((sx * (curb_x + off_x), y, sz)))
            # Rectangular beveled slat lofted smoothly along curve
            bm_slat = bmesh.new()
            s_rings = []
            hw, hh = 0.032, 0.016
            for p in pts:
                s_rings.append([
                    Vector((p.x - hw, p.y, p.z - hh)),
                    Vector((p.x + hw, p.y, p.z - hh)),
                    Vector((p.x + hw, p.y, p.z + hh)),
                    Vector((p.x - hw, p.y, p.z + hh)),
                ])
            V.loft_rings(bm_slat, s_rings, cap_bot=True, cap_top=True)
            teak.append(bm_slat)

        # Reclined backrest slats (3 ergonomic rails tilted cleanly against stone curb wall)
        for off_x, bz in ((0.065, 0.60), (0.042, 0.70), (0.018, 0.80)):
            pts = []
            for y in ys:
                dy = max(0.0, abs(y) - 0.58)
                curb_x = math.sqrt(max(0.0, 0.82 ** 2 - dy ** 2)) if dy > 0 else 0.82
                pts.append(Vector((sx * (curb_x + off_x), y, bz)))
            bm_slat = bmesh.new()
            s_rings = []
            hw, hh = 0.015, 0.034
            for p in pts:
                s_rings.append([
                    Vector((p.x - hw, p.y, p.z - hh)),
                    Vector((p.x + hw, p.y, p.z - hh)),
                    Vector((p.x + hw, p.y, p.z + hh)),
                    Vector((p.x - hw, p.y, p.z + hh)),
                ])
            V.loft_rings(bm_slat, s_rings, cap_bot=True, cap_top=True)
            teak.append(bm_slat)

        # 4 sculpted scrolled cast-bronze bracket legs + curved end armrests (seated strictly at z = 0.0!)
        for ly in (-0.98, -0.34, 0.34, 0.98):
            dy = max(0.0, abs(ly) - 0.58)
            cx = math.sqrt(max(0.0, 0.80 ** 2 - dy ** 2)) if dy > 0 else 0.80
            # Front cabriole scrolled leg (z=0.00 -> z=0.44)
            bronze.append(bezier_bm(
                (sx * (cx + 0.39), ly, 0.015),
                (sx * (cx + 0.44), ly, 0.14),
                (sx * (cx + 0.33), ly, 0.32),
                (sx * (cx + 0.38), ly, 0.44),
                0.022, 0.020, r_mid=0.018, steps=10, sides=7,
            ))
            # Bronze foot pad seated flush at z=0.0
            bronze.append(V.bevel_box(0.068, 0.048, 0.024, bev=0.004, center=(sx * (cx + 0.39), ly, 0.012)))
            # Curved cradle rail supporting seat slats back to curb
            bronze.append(bezier_bm(
                (sx * (cx + 0.39), ly, 0.43),
                (sx * (cx + 0.24), ly, 0.41),
                (sx * (cx + 0.10), ly, 0.41),
                (sx * (cx + 0.02), ly, 0.44),
                0.018, 0.018, steps=8, sides=6,
            ))
            # Diagonal lower brace into curb plinth
            bronze.append(tube_bm([(sx * (cx + 0.36), ly, 0.18), (sx * (cx - 0.01), ly, 0.24)], [0.014, 0.014], sides=6))
            # Upright backrest strap mounting cleanly to coping
            bronze.append(bezier_bm(
                (sx * (cx + 0.05), ly, 0.43),
                (sx * (cx + 0.04), ly, 0.62),
                (sx * (cx + 0.01), ly, 0.78),
                (sx * (cx - 0.02), ly, 0.82),
                0.015, 0.014, steps=8, sides=6,
            ))
            # End armrests on outer brackets
            if abs(ly) > 0.8:
                gilt.append(bezier_bm(
                    (sx * (cx + 0.03), ly, 0.635),
                    (sx * (cx + 0.25), ly, 0.640),
                    (sx * (cx + 0.42), ly, 0.625),
                    (sx * (cx + 0.39), ly, 0.448),
                    0.018, 0.016, r_mid=0.018, steps=10, sides=7,
                ))

    # --- 3. Stadium dark mounded soil bed (strictly inside curb wall r=0.665, s=0.555)
    bm_soil = bmesh.new()
    s_rings = []
    for k, (frac, z) in enumerate(((0.98, 0.445), (0.76, 0.495), (0.48, 0.525), (0.22, 0.542))):
        s_rings.append([Vector((x, y, z + 0.008 * math.sin(i * 1.9 + k))) for i, (x, y) in enumerate(stadium_pts(0.65 * frac, 0.54 * frac, n_arc=10))])
    V.loft_rings(bm_soil, s_rings, cap_bot=False, cap_top=True)
    soil.append(bm_soil)

    # --- 4. Lush layered botanical bed (2 dwarf palms + 10 fern rosettes + 6 silver-green bay/olive tufts)
    bm_stems = bmesh.new()
    bm_fronds = bmesh.new()
    bm_olive = bmesh.new()

    dwarf_palm_into(bm_stems, bm_fronds, (0.0, 0.72), z_soil=0.49, height_scale=1.08, seed=11)
    dwarf_palm_into(bm_stems, bm_fronds, (0.0, -0.72), z_soil=0.49, height_scale=0.98, seed=23)

    fern_spots = [
        (0.0, 1.06, 0.44), (0.0, -1.06, 0.44),
        (0.42, 0.88, 0.40), (-0.42, 0.88, 0.40),
        (0.42, -0.88, 0.40), (-0.42, -0.88, 0.40),
        (0.46, 0.34, 0.42), (-0.46, 0.34, 0.42),
        (0.46, -0.34, 0.42), (-0.46, -0.34, 0.42),
    ]
    for idx, (fx, fy, fr) in enumerate(fern_spots):
        fern_rosette_into(bm_fronds, (fx, fy, 0.50), n_fronds=7, radius=fr, seed=40 + idx)

    # 6 soft silver-green boxwood/olive filler domes hugging the soil around the lamp base
    tuft_spots = [
        (0.28, 0.14, 0.62, 0.20), (-0.28, 0.14, 0.62, 0.20),
        (0.28, -0.14, 0.62, 0.20), (-0.28, -0.14, 0.62, 0.20),
        (0.0, 0.36, 0.64, 0.19), (0.0, -0.36, 0.64, 0.19),
    ]
    ga = math.pi * (3.0 - math.sqrt(5.0))
    for tx, ty, tz, rad in tuft_spots:
        tc = Vector((tx, ty, tz))
        for i in range(44):
            yv = 1.0 - 2.0 * (i + 0.5) / 62
            rxy = math.sqrt(max(0.0, 1.0 - yv * yv))
            th = ga * i + rng.uniform(-0.2, 0.2)
            ldir = Vector((rxy * math.cos(th), rxy * math.sin(th), yv)).normalized()
            pos = tc + ldir * (rad * rng.uniform(0.55, 1.08))
            fwd = (ldir + Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), 0.35))).normalized()
            up_r = Vector((0, 0, 1)) if abs(fwd.z) < 0.88 else Vector((1, 0, 0))
            side = fwd.cross(up_r).normalized()
            up_v = side.cross(fwd).normalized()
            B.add_cupped_leaf(bm_olive, pos, fwd, side, up_v, rng.uniform(0.075, 0.11), rng.uniform(0.036, 0.052), cup=0.25)

    stems.append(bm_stems)
    fronds.append(bm_fronds)
    olive.append(bm_olive)

    # --- 5. Central Beaux-Arts fluted bronze lamp post + warm opal globe (z = 0.48 .. 3.16 m)
    bronze.append(V.revolve_profile([
        (0.245, 0.460), (0.245, 0.550), (0.205, 0.625), (0.165, 0.720),
        (0.145, 0.820), (0.118, 0.900), (0.126, 0.945), (0.100, 0.975),
    ], nseg=24))
    bronze.append(V.fluted_column(0.088, 0.062, 0.975, 2.300, n_flutes=12, flute_depth=0.0045, nz=7, entasis=0.004))
    gilt.append(torus_bm((0, 0, 0.975), 0.104, 0.013, maj_seg=24, min_seg=6))
    gilt.append(torus_bm((0, 0, 1.560), 0.082, 0.012, maj_seg=22, min_seg=6))
    bronze.append(V.revolve_profile([
        (0.064, 2.300), (0.095, 2.345), (0.128, 2.415), (0.148, 2.495), (0.165, 2.535),
    ], nseg=24))
    gilt.append(torus_bm((0, 0, 2.535), 0.168, 0.014, maj_seg=28, min_seg=6))
    # 4 delicate gilt scroll collar brackets framing the opal globe cradle
    for k in range(4):
        a = k * math.pi * 0.5
        ca, sa = math.cos(a), math.sin(a)
        gilt.append(bezier_bm(
            (0.078 * ca, 0.078 * sa, 2.26),
            (0.195 * ca, 0.195 * sa, 2.32),
            (0.245 * ca, 0.245 * sa, 2.48),
            (0.175 * ca, 0.175 * sa, 2.55),
            0.011, 0.009, r_mid=0.009, steps=10, sides=6,
        ))
    # Large fluted opal globe (r = 0.25 m centered at z = 2.75 m)
    globe_prof = []
    for i in range(15):
        ph = -math.pi * 0.36 + (math.pi * 0.80) * (i / 14.0)
        globe_prof.append((max(0.02, 0.248 * math.cos(ph)), 2.75 + 0.248 * math.sin(ph)))
    opal.append(fluted_lathe_bm(
        globe_prof, segs=36,
        flute_fn=lambda phi, r, z, i: 0.004 * math.cos(18.0 * phi) * math.sin(math.pi * i / 14.0),
        cap_bot=True, cap_top=True, uv_scale=0.4,
    ))
    bulb.append(V.uv_sphere_bm(0.105, seg=12, rings=8, center=(0, 0, 2.75)))
    # Spun brass cap & spire finial (z = 2.98 .. 3.16 m)
    brass.append(V.revolve_profile([
        (0.115, 2.968), (0.095, 3.005), (0.056, 3.035), (0.036, 3.075),
        (0.044, 3.095), (0.018, 3.130), (0.004, 3.160),
    ], nseg=20))

    objs = [
        merge_finalize('plat:planter_island:curb', cream, M['hallCream'], root, sharp_deg=38.0),
        merge_finalize('plat:planter_island:brass', brass, M['hallBrass'], root, sharp_deg=40.0),
        merge_finalize('plat:planter_island:bronze', bronze, M['hallBronze'], root, sharp_deg=42.0),
        merge_finalize('plat:planter_island:gilt', gilt, M['hallGilt'], root, sharp_deg=42.0),
        merge_finalize('plat:planter_island:teak', teak, M['platTeak'], root, sharp_deg=36.0),
        merge_finalize('plat:planter_island:soil', soil, M['hallSoil'], root, smooth_all=True),
        merge_finalize('plat:planter_island:stems', stems, M['hallPalmStem'], root, sharp_deg=52.0),
        merge_finalize('plat:planter_island:fronds', fronds, M['hallPalmFrond'], root, smooth_all=True),
        merge_finalize('plat:planter_island:olive_tufts', olive, M['platOliveLeaf'], root, smooth_all=True),
        merge_finalize('plat:planter_island:opal', opal, M['hallOpal'], root, smooth_all=True),
        merge_finalize('plat:planter_island:bulb', bulb, M['hallBulb'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 2x2 Cycles studio contact sheet

def render_contact_sheet(parts, sheet_path, samples=32):
    os.makedirs(os.path.dirname(sheet_path), exist_ok=True)
    all_roots = [r for r, _ in parts.values()]

    def show_only(target):
        for r in all_roots:
            vis = (r == target)
            r.hide_render = not vis
            for ch in r.children:
                ch.hide_render = not vis

    C.setup_cycles(samples=samples, w=720, h=540)
    bpy.context.scene.cycles.device = 'CPU'
    C.set_world((0.28, 0.25, 0.22), strength=0.72)
    cyc = C.add_cyclorama(color=(0.48, 0.44, 0.39), back=10.0, radius=5.0, width=88.0, height=24.0, front=30.0, rough=0.84)
    C.add_area('key', (4.6, -6.2, 5.6), (0.0, 0.0, 1.0), 4.0, 1450.0, color=(1.0, 0.90, 0.76))
    C.add_area('fill', (-5.0, -4.4, 3.4), (0.0, 0.0, 1.0), 4.5, 520.0, color=(0.76, 0.85, 1.0))
    C.add_area('rim', (-1.5, 6.2, 5.0), (0.0, 0.0, 1.2), 3.6, 820.0, color=(1.0, 0.86, 0.66))

    # Shift chandelier up +1.6 m ONLY during studio preview so it floats neatly above floor!
    ch_root = parts['plat:atrium_chandelier'][0]
    saved_ch_z = ch_root.location.z
    ch_root.location.z = 2.05

    views = [
        (parts['plat:atrium_chandelier'][0], (1.85, -2.55, 1.05), (0.0, 0.0, 1.38), 38.0),
        (parts['plat:belvedere_telescope'][0], (1.42, -2.55, 1.50), (0.0, 0.0, 0.78), 40.0),
        (parts['plat:splitflap_totem'][0], (2.05, -4.65, 1.65), (0.0, 0.0, 1.32), 38.0),
        (parts['plat:planter_island'][0], (3.65, -4.85, 2.05), (0.0, 0.0, 1.25), 36.0),
    ]
    cam = C.add_camera((0, -4, 1.5), (0, 0, 1), 40.0)
    # Quick tile-only check option for fast targeted visual verification
    only_tile = C.arg_value('--only-tile', None)
    if only_tile is not None:
        idx = int(only_tile)
        target, cloc, ctgt, lens = views[idx]
        show_only(target)
        cam.location = Vector(cloc)
        cam.data.lens = lens
        C.look_at(cam, ctgt)
        C.render_still(sheet_path)
        ch_root.location.z = saved_ch_z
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
    sheet = bpy.data.images.new('_sheet', width=tw * 2, height=th * 2, alpha=False)
    out_buf = [0.0] * (tw * 2 * th * 2 * 4)
    slots = [(0, th), (tw, th), (0, 0), (tw, 0)]
    for im, (ox, oy) in zip(imgs, slots):
        px = list(im.pixels)
        for y in range(th):
            src0 = y * tw * 4
            dst0 = ((oy + y) * (tw * 2) + ox) * 4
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
    ch_root.location.z = saved_ch_z
    cyc.hide_render = True
    C.log(f'contact sheet {sheet_path}')


# ====================================================================== main

def main():
    out = os.path.abspath(C.arg_value('--out', os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..', '..', '..', 'public', 'platforms'))))
    os.makedirs(out, exist_ok=True)
    sheet_path = C.arg_value('--sheet', None)
    samples = int(C.arg_value('--samples', '32'))

    C.reset_scene()
    M = make_materials()

    parts = {
        'plat:atrium_chandelier': build_atrium_chandelier(M),
        'plat:belvedere_telescope': build_belvedere_telescope(M),
        'plat:splitflap_totem': build_splitflap_totem(M),
        'plat:planter_island': build_planter_island(M),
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

    C.log(f'TOTAL_TRIS {total_tris}')
    C.log(f'MATS_USED {sorted(mats_used)}')

    glb = os.path.join(out, 'belvedere_hero.glb')
    C.remove_outputs(out, ['belvedere_hero.glb'])
    C.export_glb(glb, allobjs, vertex_colors=False, images=False)
    if not os.path.isfile(glb) or os.path.getsize(glb) == 0:
        raise SystemExit('belvedere_hero.glb missing or empty')

    if sheet_path:
        render_contact_sheet(parts, os.path.abspath(sheet_path), samples=samples)

    C.log('belvedere_hero done')


if __name__ == '__main__':
    main()
