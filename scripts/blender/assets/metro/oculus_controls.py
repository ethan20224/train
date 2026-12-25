"""Oculus Mega Lift exterior call pedestals (Top 1910->2035 bridge + Bottom 2035 Monolith blade).

Blender -b --factory-startup --python scripts/blender/assets/metro/oculus_controls.py -- --out build/metro/assets

Coordinate contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  Both pedestals have origin at floor / collar surface center (0, 0, 0), front facing -Y in Blender (+Z in glTF).

Nodes & child meshes (every root keeps obj['name'], every mesh keeps obj['mat'] and obj['name']):
  oculus:pedestal_top  (<= 3,500 tris) — Grand Hall 1910->2035 bridge pedestal, h = 1.04 m
    oculus:pedestal_top:plinth       (castIron)        stepped dark-bronze base plinth
    oculus:pedestal_top:foot_brass   (brass)           stepped Beaux-Arts brass foot ring
    oculus:pedestal_top:column       (castIron)        slender tapered 12-flute dark-bronze column
    oculus:pedestal_top:collar_brass (brass)           stepped brass necking collar + angled saddle
    oculus:pedestal_top:crown        (metroSteelSatin) 36 deg sloped satin-steel crown housing
    oculus:pedestal_top:glass        (metroGlassBlack) recessed smoked obsidian faceplate
    oculus:pedestal_top_screen       (metroEmit)       0.040 x 0.120 m upper vertical strip, [0..1] UVs (v=0 bottom, v=1 top)
    oculus:pedestal_top_button       (metroSteelSatin) machined circular cap r = 0.032 m, 2 mm bevel
    oculus:pedestal_top_ring         (metroEmit)       concentric luminous halo ring r = 0.034..0.041 m

  oculus:pedestal_bottom (<= 2,500 tris) — The Crossing -70 m pure 2035 Monolith blade (ZERO bronze/brass), h = 1.06 m
    oculus:pedestal_bottom:foot      (metroStoneDark)    recessed 20 mm shadow-gap dark stone foot
    oculus:pedestal_bottom:body      (metroSteelBrushed) 0.22 x 0.075 m monolithic blade, 6 mm corner radii, 34 deg top wedge
    oculus:pedestal_bottom:glass_front (metroGlassBlack) flush vertical smoked-black front window
    oculus:pedestal_bottom:glass_top (metroGlassBlack)   flush 34 deg angled black-glass wedge top
    oculus:pedestal_bottom_screen    (metroEmit)         0.056 x 0.168 m front vertical strip, [0..1] UVs (v=0 bottom, v=1 top)
    oculus:pedestal_bottom_button    (metroSteelSatin)   milled circular cap r = 0.032 m, 2 mm bevel
    oculus:pedestal_bottom_ring      (metroEmit)         backlit halo ring r = 0.034..0.041 m
"""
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

TRI_LIMITS = {
    'oculus:pedestal_top': 3500,
    'oculus:pedestal_bottom': 2500,
}

# ---- Top pedestal parameters (1910 -> 2035 bridge) ----
TOP = dict(
    h=1.040,
    slope_deg=36.0,          # faceplate tilted 36 deg from horizontal toward -Y
    face_center=(0.0, 0.0, 0.956),
    housing_w=0.184,
    housing_l=0.268,
    housing_t=0.034,
    glass_w=0.158,
    glass_l=0.244,
    screen_w=0.040,
    screen_h=0.120,          # exact 1:3 portrait matching 128x384 atlas strip
    screen_s=0.048,          # upper half of sloped faceplate
    btn_s=-0.067,            # lower half of sloped faceplate (14 mm gap to screen & bottom)
    btn_r=0.032,
    btn_h=0.0042,
    ring_r0=0.034,
    ring_r1=0.041,
)

# ---- Bottom pedestal parameters (pure 2035 Monolith blade, ZERO bronze/brass) ----
BOT = dict(
    h=1.060,
    w=0.220,
    d=0.075,
    corner_r=0.006,
    foot_h=0.020,
    foot_in=0.012,
    slope_deg=34.0,          # top wedge cut at 34 deg from horizontal toward -Y
    screen_w=0.056,
    screen_h=0.168,          # exact 1:3 portrait matching 128x384 atlas strip
    screen_zc=0.875,         # vertical front glass window center
    btn_r=0.032,
    btn_h=0.0042,
    ring_r0=0.034,
    ring_r1=0.041,
)


# ------------------------------------------------------------------ helpers

def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else 0.0
    return t * t * (3.0 - 2.0 * t)


def make_root(name):
    r = bpy.data.objects.new(name, None)
    r.empty_display_type = 'PLAIN_AXES'
    r['name'] = name
    C.link(r)
    return r


def finalize_mesh(name, bm, mat, parent, sharp_deg=42.0):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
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


def box_uv(bm, scale=0.5):
    uvl = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for lp in f.loops:
            c = lp.vert.co
            u, v = ((c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y))
            lp[uvl].uv = (u / scale, v / scale)


def rrect_pts(hw, hl, rc, n=4):
    """CCW rounded rectangle points centered at (0, 0)."""
    pts = []
    rc = min(rc, hw - 1e-4, hl - 1e-4)
    for cx, cy, a0 in (
        (hw - rc, hl - rc, 0),
        (-hw + rc, hl - rc, 90),
        (-hw + rc, -hl + rc, 180),
        (hw - rc, -hl + rc, 270),
    ):
        for k in range(n + 1):
            a = math.radians(a0 + 90.0 * k / n)
            pts.append((cx + rc * math.cos(a), cy + rc * math.sin(a)))
    return pts


def loft_rings(bm, rings, cap_bot=True, cap_top=True):
    """rings: list of lists of (x, y, z) with equal count, CCW in XY."""
    rows = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rows[0])
    for i in range(len(rows) - 1):
        for j in range(n):
            k = (j + 1) % n
            bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
    if cap_bot:
        bm.faces.new(rows[0][::-1])
    if cap_top:
        bm.faces.new(rows[-1])
    return rows


def revolve_profile(profile, nseg=36):
    """profile: [(r, z), ...] bottom to top."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        rings.append([(r * math.cos(2.0 * math.pi * k / nseg), r * math.sin(2.0 * math.pi * k / nseg), z) for k in range(nseg)])
    loft_rings(bm, rings, cap_bot=True, cap_top=True)
    return bm


def slope_basis(slope_deg):
    """Right-handed basis on a faceplate tilted `slope_deg` from horizontal facing -Y (Blender Z-up)."""
    th = math.radians(slope_deg)
    ex = Vector((1.0, 0.0, 0.0))
    ey = Vector((0.0, math.cos(th), math.sin(th)))    # up the slope toward +Y / +Z
    n = Vector((0.0, -math.sin(th), math.cos(th)))    # outward normal facing visitor (-Y, +Z)
    return ex, ey, n


def slope_matrix(origin, slope_deg):
    ex, ey, n = slope_basis(slope_deg)
    m = Matrix.Identity(4)
    m[0][0], m[1][0], m[2][0] = ex.x, ex.y, ex.z
    m[0][1], m[1][1], m[2][1] = ey.x, ey.y, ey.z
    m[0][2], m[1][2], m[2][2] = n.x, n.y, n.z
    m[0][3], m[1][3], m[2][3] = origin[0], origin[1], origin[2]
    return m


def make_uv_quad(name, width, height, mat, parent, xform):
    """Flat planar quad in local XY facing +Z with clean [0..1] UVs (u=0 left/-X, u=1 right/+X, v=0 bottom, v=1 top)."""
    bm = bmesh.new()
    hw, hh = width / 2.0, height / 2.0
    vs = [
        bm.verts.new(xform @ Vector((-hw, -hh, 0.0))),
        bm.verts.new(xform @ Vector((hw, -hh, 0.0))),
        bm.verts.new(xform @ Vector((hw, hh, 0.0))),
        bm.verts.new(xform @ Vector((-hw, hh, 0.0))),
    ]
    f = bm.faces.new(vs)
    uvl = bm.loops.layers.uv.new('UVMap')
    uvs = ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))
    for lp, uv in zip(f.loops, uvs):
        lp[uvl].uv = uv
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


def make_button_and_ring(prefix, mat_btn, mat_ring, parent, xform, btn_r=0.032, btn_h=0.0042, ring_r0=0.034, ring_r1=0.041, nseg=28):
    """Machined circular button cap (2 mm top bevel) + concentric luminous halo ring flush in local z=0 plane."""
    # Button cap (sunk 1 mm below z=0 so pressing 2.5 mm never leaves an air gap)
    bev = 0.0020
    prof = [
        (btn_r, -0.0015),
        (btn_r, btn_h - bev),
        (btn_r - bev * 0.30, btn_h - bev * 0.25),
        (btn_r - bev, btn_h),
    ]
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        rings.append([xform @ Vector((r * math.cos(2.0 * math.pi * k / nseg), r * math.sin(2.0 * math.pi * k / nseg), z)) for k in range(nseg)])
    loft_rings(bm, rings, cap_bot=True, cap_top=True)
    # tiny radial concave dish highlight (center 0.35 mm lower feels like a finger-indexed watch pusher)
    btn_obj = finalize_mesh(f'{prefix}_button', bm, mat_btn, parent, sharp_deg=45.0)

    # Halo ring (0.3 mm proud of glass face at z = 0.0003 m so zero z-fighting)
    bm_r = bmesh.new()
    zr = 0.0004
    v_in = [bm_r.verts.new(xform @ Vector((ring_r0 * math.cos(2.0 * math.pi * k / nseg), ring_r0 * math.sin(2.0 * math.pi * k / nseg), zr))) for k in range(nseg)]
    v_out = [bm_r.verts.new(xform @ Vector((ring_r1 * math.cos(2.0 * math.pi * k / nseg), ring_r1 * math.sin(2.0 * math.pi * k / nseg), zr))) for k in range(nseg)]
    for k in range(nseg):
        kn = (k + 1) % nseg
        bm_r.faces.new((v_in[k], v_out[k], v_out[kn], v_in[kn]))
    uvl = bm_r.loops.layers.uv.new('UVMap')
    for f in bm_r.faces:
        f.smooth = False
        for lp in f.loops:
            lp[uvl].uv = (0.5, 0.5)
    bmesh.ops.recalc_face_normals(bm_r, faces=bm_r.faces)
    # ensure outward normal matches xform +Z
    zdir = (xform.to_3x3() @ Vector((0, 0, 1))).normalized()
    bm_r.normal_update()
    if any(f.normal.dot(zdir) < 0 for f in bm_r.faces):
        bmesh.ops.reverse_faces(bm_r, faces=bm_r.faces)
    me_r = bpy.data.meshes.new(f'{prefix}_ring')
    bm_r.to_mesh(me_r)
    bm_r.free()
    me_r.update()
    me_r.materials.append(mat_ring)
    ring_obj = bpy.data.objects.new(f'{prefix}_ring', me_r)
    ring_obj['name'] = f'{prefix}_ring'
    ring_obj['mat'] = mat_ring['mat']
    C.link(ring_obj, parent)
    return btn_obj, ring_obj


def make_bevelled_slab(hw, hl, thickness, corner_r, xform, bevel_top=0.0025, bevel_bot=0.0020, n_corner=4):
    """Slab occupying local z in [-thickness, 0], centered in XY."""
    bm = bmesh.new()
    outer = rrect_pts(hw, hl, corner_r, n=n_corner)
    in_top = rrect_pts(hw - bevel_top, hl - bevel_top, max(corner_r - bevel_top, 0.001), n=n_corner)
    mid_top = rrect_pts(hw - bevel_top * 0.30, hl - bevel_top * 0.30, max(corner_r - bevel_top * 0.30, 0.001), n=n_corner)
    in_bot = rrect_pts(hw - bevel_bot, hl - bevel_bot, max(corner_r - bevel_bot, 0.001), n=n_corner)
    rings_def = [
        (in_bot, -thickness),
        (outer, -thickness + bevel_bot),
        (outer, -bevel_top),
        (mid_top, -bevel_top * 0.30),
        (in_top, 0.0),
    ]
    rings = [[xform @ Vector((x, y, z)) for (x, y) in pts] for pts, z in rings_def]
    loft_rings(bm, rings, cap_bot=True, cap_top=True)
    return bm


def make_frame_with_window(hw, hl, iw, il, z_front, z_back, corner_r, xform, n_corner=3):
    """Hollow bevelled rectangular frame in local XY spanning z_back..z_front, cut cleanly for the inner window."""
    bm = bmesh.new()
    outer = rrect_pts(hw, hl, corner_r, n=n_corner)
    inner = rrect_pts(iw, il, 0.002, n=n_corner)
    # 4 rings: outer back, outer front, inner front, inner back (closed cycle without duplicate seam verts)
    r_ob = [xform @ Vector((x, y, z_back)) for x, y in outer]
    r_of = [xform @ Vector((x, y, z_front)) for x, y in outer]
    r_if = [xform @ Vector((x, y, z_front)) for x, y in inner]
    r_ib = [xform @ Vector((x, y, z_back)) for x, y in inner]
    rows = loft_rings(bm, [r_ob, r_of, r_if, r_ib], cap_bot=False, cap_top=False)
    n = len(rows[0])
    for j in range(n):
        k = (j + 1) % n
        bm.faces.new((rows[3][j], rows[3][k], rows[0][k], rows[0][j]))
    return bm


# ------------------------------------------------------------------ materials

def materials():
    def dark_bronze():
        m = bpy.data.materials.new('oculusCastIronBronze')
        m.use_nodes = True
        m['mat'] = 'castIron'
        b = C.principled(m)
        b.inputs['Base Color'].default_value = (0.075, 0.056, 0.042, 1.0)
        b.inputs['Metallic'].default_value = 0.92
        b.inputs['Roughness'].default_value = 0.34
        return m

    def aged_brass():
        m = bpy.data.materials.new('oculusBrass')
        m.use_nodes = True
        m['mat'] = 'brass'
        b = C.principled(m)
        b.inputs['Base Color'].default_value = (0.64, 0.46, 0.20, 1.0)
        b.inputs['Metallic'].default_value = 1.0
        b.inputs['Roughness'].default_value = 0.24
        return m

    return dict(
        cast_iron=dark_bronze(),
        brass=aged_brass(),
        steel_brushed=K.brushed_steel(),
        steel_satin=K.satin_steel(),
        stone_dark=K.stone('oculusStoneDark', 'metroStonePale', tag='stone_dark', tile=3.7, slab=None, gloss=0.22,
                           tint=(0.0232, 0.0212, 0.0194), desat=0.1, box=True),
        glass_black=K.black_glass(),
        emit_warm=K.emitter('oculusEmitWarm', (0.98, 0.80, 0.48), 5.5),
        emit_cool=K.emitter('oculusEmitCool', (0.92, 0.96, 1.00), 6.0),
    )


# ------------------------------------------------------------------ top pedestal (1910 -> 2035)

def build_pedestal_top(M):
    root = make_root('oculus:pedestal_top')
    objs = []

    # 1. Stepped dark-bronze base plinth (z = 0.000..0.040)
    plinth_prof = [
        (0.136, 0.000),
        (0.136, 0.006),
        (0.144, 0.008),
        (0.144, 0.028),
        (0.141, 0.031),
        (0.128, 0.033),
        (0.126, 0.042),
    ]
    bm = revolve_profile(plinth_prof, nseg=36)
    objs.append(finalize_mesh('oculus:pedestal_top:plinth', bm, M['cast_iron'], root, sharp_deg=38.0))

    # 2. Stepped brass foot ring (z = 0.040..0.098)
    foot_prof = [
        (0.124, 0.040),
        (0.124, 0.050),
        (0.118, 0.058),
        (0.112, 0.062),
        (0.104, 0.072),
        (0.096, 0.088),
        (0.092, 0.092),
        (0.089, 0.098),
    ]
    bm = revolve_profile(foot_prof, nseg=36)
    objs.append(finalize_mesh('oculus:pedestal_top:foot_brass', bm, M['brass'], root, sharp_deg=38.0))

    # 3. Slender tapered 12-flute dark-bronze column (z = 0.098..0.812)
    z0, z1 = 0.098, 0.812
    n_flutes = 12
    nseg = n_flutes * 4  # 48 radial segments: crisp concave flute + fillet
    zs = [0.098, 0.145, 0.195, 0.360, 0.560, 0.720, 0.768, 0.812]
    rings = []
    for z in zs:
        t = (z - z0) / (z1 - z0)
        # subtle classical entasis taper from r=0.085 to r=0.068
        r_nom = 0.085 + (0.068 - 0.085) * t + 0.0022 * math.sin(math.pi * t)
        fade = smoothstep(0.115, 0.190, z) * (1.0 - smoothstep(0.722, 0.790, z))
        depth = 0.0046 * fade
        row = []
        for k in range(nseg):
            ang = 2.0 * math.pi * k / nseg
            phase = k % 4
            # phase 0: fillet ridge, phase 1/3: flute shoulder, phase 2: flute trough
            if phase == 0:
                dr = 0.0
            elif phase == 2:
                dr = -depth
            else:
                dr = -depth * 0.62
            rr = r_nom + dr
            row.append((rr * math.cos(ang), rr * math.sin(ang), z))
        rings.append(row)
    bm = bmesh.new()
    loft_rings(bm, rings, cap_bot=True, cap_top=True)
    objs.append(finalize_mesh('oculus:pedestal_top:column', bm, M['cast_iron'], root, sharp_deg=24.0))

    # 4. Stepped brass necking collar + angled miter saddle embedded cleanly into underside of steel crown
    fc = Vector(TOP['face_center'])
    th = math.radians(TOP['slope_deg'])
    z_under = lambda y: fc.z + y * math.tan(th) - TOP['housing_t'] / math.cos(th)
    collar_prof = [
        (0.069, 0.810),
        (0.075, 0.814),
        (0.078, 0.822),
        (0.075, 0.830),
        (0.069, 0.834),
        (0.071, 0.858),
        (0.082, 0.868),
        (0.090, 0.878),
        (0.090, 0.900),
    ]
    bm = bmesh.new()
    c_rings = []
    n_col = 36
    for idx, (r, z) in enumerate(collar_prof):
        row = []
        for k in range(n_col):
            ang = 2.0 * math.pi * k / n_col
            x, y = r * math.cos(ang), r * math.sin(ang)
            zz = z_under(y) + 0.006 if idx == len(collar_prof) - 1 else min(z, z_under(y) + 0.004)
            row.append((x, y, zz))
        c_rings.append(row)
    loft_rings(bm, c_rings, cap_bot=True, cap_top=True)
    objs.append(finalize_mesh('oculus:pedestal_top:collar_brass', bm, M['brass'], root, sharp_deg=38.0))

    # 5. Precision satin-steel sloped crown housing (top vertex hits exact z = 1.040 m)
    xf_face = slope_matrix(fc, TOP['slope_deg'])
    # compute current max Z of housing slab and shift face_center slightly if needed so max Z = exact 1.040 m
    bm_cr = make_bevelled_slab(
        TOP['housing_w'] / 2.0, TOP['housing_l'] / 2.0, TOP['housing_t'],
        corner_r=0.014, xform=xf_face, bevel_top=0.0025, bevel_bot=0.0030, n_corner=4,
    )
    z_max = max(v.co.z for v in bm_cr.verts)
    dz_top = TOP['h'] - z_max
    for v in bm_cr.verts:
        v.co.z += dz_top
    fc_adj = Vector((fc.x, fc.y, fc.z + dz_top))
    xf_face = slope_matrix(fc_adj, TOP['slope_deg'])
    objs.append(finalize_mesh('oculus:pedestal_top:crown', bm_cr, M['steel_satin'], root, sharp_deg=38.0))

    # 6. Recessed smoked obsidian-glass faceplate sitting 1.2 mm proud of recess? Flush at z=+0.0008 (above crown top) with 2 mm bevel
    xf_glass = xf_face @ Matrix.Translation((0.0, 0.0, 0.0018))
    bm_gl = make_bevelled_slab(
        TOP['glass_w'] / 2.0, TOP['glass_l'] / 2.0, 0.0022,
        corner_r=0.009, xform=xf_glass, bevel_top=0.0010, bevel_bot=0.0005, n_corner=4,
    )
    objs.append(finalize_mesh('oculus:pedestal_top:glass', bm_gl, M['glass_black'], root, sharp_deg=38.0))

    # 7. Separate child mesh: vertical car-position strip in upper faceplate (clean [0..1] UVs)
    xf_scr = xf_glass @ Matrix.Translation((0.0, TOP['screen_s'], 0.0006))
    objs.append(make_uv_quad('oculus:pedestal_top_screen', TOP['screen_w'], TOP['screen_h'], M['emit_warm'], root, xf_scr))

    # 8. Separate child meshes: machined circular cap button + concentric luminous halo ring
    xf_btn = xf_glass @ Matrix.Translation((0.0, TOP['btn_s'], 0.0))
    btn, ring = make_button_and_ring(
        'oculus:pedestal_top', M['steel_satin'], M['emit_warm'], root, xf_btn,
        btn_r=TOP['btn_r'], btn_h=TOP['btn_h'], ring_r0=TOP['ring_r0'], ring_r1=TOP['ring_r1'], nseg=28,
    )
    objs.extend([btn, ring])

    ex, ey, nrm = slope_basis(TOP['slope_deg'])
    btn_bl = xf_btn.to_translation()
    C.log(f'top button Blender Z-up pos=({btn_bl.x:.4f}, {btn_bl.y:.4f}, {btn_bl.z:.4f}), '
          f'normal=({nrm.x:.4f}, {nrm.y:.4f}, {nrm.z:.4f}) | '
          f'glTF Y-up pos=({btn_bl.x:.4f}, {btn_bl.z:.4f}, {-btn_bl.y:.4f}), '
          f'normal=({nrm.x:.4f}, {nrm.z:.4f}, {-nrm.y:.4f})')
    return root, objs


# ------------------------------------------------------------------ bottom pedestal (pure 2035 Monolith)

def build_pedestal_bottom(M):
    root = make_root('oculus:pedestal_bottom')
    objs = []

    hw, hd = BOT['w'] / 2.0, BOT['d'] / 2.0
    th = math.radians(BOT['slope_deg'])
    z_top_at = lambda y: BOT['h'] - (hd - y) * math.tan(th)

    # 1. Recessed 20 mm shadow-gap dark stone foot (z = 0..0.022, inset 12 mm all around)
    fi = BOT['foot_in']
    f_pts = rrect_pts(hw - fi, hd - fi, max(BOT['corner_r'] - 0.002, 0.003), n=3)
    bm_ft = bmesh.new()
    loft_rings(bm_ft, [
        [(x, y, 0.0) for x, y in f_pts],
        [(x, y, BOT['foot_h'] + 0.003) for x, y in f_pts],
    ], cap_bot=True, cap_top=True)
    box_uv(bm_ft, scale=0.6)
    objs.append(finalize_mesh('oculus:pedestal_bottom:foot', bm_ft, M['stone_dark'], root, sharp_deg=42.0))

    # 2. Razor-thin brushed-stainless monolithic blade (z = 0.020..1.060, 0.22 x 0.075 m, 6 mm corners, 2 mm bevels)
    b_outer = rrect_pts(hw, hd, BOT['corner_r'], n=3)
    b_in = rrect_pts(hw - 0.0020, hd - 0.0020, max(BOT['corner_r'] - 0.0020, 0.002), n=3)
    b_mid = rrect_pts(hw - 0.0006, hd - 0.0006, max(BOT['corner_r'] - 0.0006, 0.002), n=3)

    bm_bd = bmesh.new()
    rings = [
        [(x, y, BOT['foot_h']) for x, y in b_in],
        [(x, y, BOT['foot_h'] + 0.0020) for x, y in b_outer],
        [(x, y, 0.720) for x, y in b_outer],
        # subtle 2 mm architectural shadow reveal at waist
        [(x, y, 0.721) for x, y in rrect_pts(hw - 0.0012, hd - 0.0012, BOT['corner_r'] - 0.001, n=3)],
        [(x, y, 0.723) for x, y in rrect_pts(hw - 0.0012, hd - 0.0012, BOT['corner_r'] - 0.001, n=3)],
        [(x, y, 0.724) for x, y in b_outer],
        [(x, y, z_top_at(y) - 0.0022) for x, y in b_outer],
        [(x, y, z_top_at(y) - 0.0006) for x, y in b_mid],
        [(x, y, z_top_at(y)) for x, y in b_in],
    ]
    loft_rings(bm_bd, rings, cap_bot=True, cap_top=True)
    objs.append(finalize_mesh('oculus:pedestal_bottom:body', bm_bd, M['steel_brushed'], root, sharp_deg=38.0))

    # 3. Flush vertical smoked-black glass window inset on upper front face (-Y) for the 1:3 vertical strip
    gl_w, gl_h = 0.096, 0.212
    xf_front = Matrix.Translation((0.0, -hd - 0.0009, BOT['screen_zc'])) @ Matrix.Rotation(math.pi / 2.0, 4, 'X')
    # Rotate so local +Z points along Blender -Y, local +X along +X, local +Y along +Z
    xf_front = Matrix((
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, -1.0, -hd - 0.0008),
        (0.0, 1.0, 0.0, BOT['screen_zc']),
        (0.0, 0.0, 0.0, 1.0),
    ))
    bm_gf = make_bevelled_slab(gl_w / 2.0, gl_h / 2.0, 0.0020, corner_r=0.005, xform=xf_front,
                               bevel_top=0.0008, bevel_bot=0.0004, n_corner=3)
    objs.append(finalize_mesh('oculus:pedestal_bottom:glass_front', bm_gf, M['glass_black'], root, sharp_deg=38.0))

    # 4. Separate child mesh: vertical car-position strip on front glass (clean [0..1] UVs)
    xf_scr = xf_front @ Matrix.Translation((0.0, 0.0, 0.0006))
    objs.append(make_uv_quad('oculus:pedestal_bottom_screen', BOT['screen_w'], BOT['screen_h'], M['emit_cool'], root, xf_scr))

    # 5. Flush 34 deg angled black-glass top wedge inlay
    z_mid = z_top_at(0.0)
    xf_top = slope_matrix((0.0, 0.0, z_mid + 0.0008), BOT['slope_deg'])
    wedge_l = (BOT['d'] - 0.0040) / math.cos(th)
    bm_gt = make_bevelled_slab((BOT['w'] - 0.006) / 2.0, wedge_l / 2.0, 0.0018, corner_r=0.004, xform=xf_top,
                               bevel_top=0.0008, bevel_bot=0.0004, n_corner=3)
    objs.append(finalize_mesh('oculus:pedestal_bottom:glass_top', bm_gt, M['glass_black'], root, sharp_deg=38.0))

    # 6. Separate child meshes: milled circular cap button + backlit halo ring on angled 34 deg top wedge
    btn, ring = make_button_and_ring(
        'oculus:pedestal_bottom', M['steel_satin'], M['emit_cool'], root, xf_top,
        btn_r=BOT['btn_r'], btn_h=BOT['btn_h'], ring_r0=BOT['ring_r0'], ring_r1=BOT['ring_r1'], nseg=28,
    )
    objs.extend([btn, ring])

    _, _, nrm = slope_basis(BOT['slope_deg'])
    btn_bl = xf_top.to_translation()
    C.log(f'bottom button Blender Z-up pos=({btn_bl.x:.4f}, {btn_bl.y:.4f}, {btn_bl.z:.4f}), '
          f'normal=({nrm.x:.4f}, {nrm.y:.4f}, {nrm.z:.4f}) | '
          f'glTF Y-up pos=({btn_bl.x:.4f}, {btn_bl.z:.4f}, {-btn_bl.y:.4f}), '
          f'normal=({nrm.x:.4f}, {nrm.z:.4f}, {-nrm.y:.4f})')
    return root, objs


# ------------------------------------------------------------------ main

def build_all():
    M = materials()
    return M, {
        'oculus:pedestal_top': build_pedestal_top(M),
        'oculus:pedestal_bottom': build_pedestal_bottom(M),
    }


def main():
    out = C.out_dir()
    C.remove_outputs(out, ['oculus_controls.glb'])
    C.reset_scene()
    M, parts = build_all()
    allobjs = []
    for name, (root, objs) in parts.items():
        C.report_tris(name, objs, TRI_LIMITS[name])
        allobjs += [root] + objs
    glb = os.path.join(out, 'oculus_controls.glb')
    C.export_glb(glb, allobjs, images=False)
    if not os.path.isfile(glb):
        raise SystemExit('oculus_controls.glb missing')
    C.log('oculus_controls done')


if __name__ == '__main__':
    main()
