"""Oculus Mega Lift interior architectural assets (display blade, Helm lectern, crescent bench, rail rest, dome horology ring).

Blender -b --factory-startup --python scripts/blender/assets/metro/oculus_interior.py -- --out build/metro/assets

Coordinate contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  oculus:screen_blade (<= 2,000 tris): origin at floor foot (0,0,0), screen face facing -Y in Blender (+Z in glTF).
  oculus:helm         (<= 3,500 tris): origin at floor (0,0,0), front facing -Y in Blender (+Z in glTF).
  oculus:bench        (<= 4,500 tris): origin at Oculus car center (0,0,0), arc centered at +Y in Blender (-Z / due North in glTF).
  oculus:rail_rest    (<= 1,000 tris): origin at Oculus car center (0,0,0), arc centered at +Y in Blender (-Z / due North in glTF), clamps r = 3.29 m, z = 1.00 m handrail.
  oculus:dome_ring    (<= 2,000 tris): origin at car axis (0,0,0) at z = 0 (place at glTF y = 2.74 m).

Every top-level root empty carries obj['name'] = '<node_name>'.
Every mesh carries obj['mat'] = <MaterialName> and obj['name'] = '<mesh_name>'.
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
import gate as GT  # noqa: E402
import bench as BN  # noqa: E402
import oculus_controls as OC  # noqa: E402

TRI_LIMITS = {
    'oculus:screen_blade': 2000,
    'oculus:helm': 3500,
    'oculus:bench': 4500,
    'oculus:rail_rest': 1000,
    'oculus:dome_ring': 2000,
}

# ---- Oculus bench parameters (mirrored from OCULUS_CONTROLS.interior.bench) ----
OBENCH = dict(
    r0=2.86,
    r1=3.26,
    half_angle_deg=26.0,
    seat_h=0.45,
    radius=0.028,
    plan_rc=0.045,
    foot_h=0.065,
    foot_in=0.040,
    pocket_r=0.085,
    pocket_a=0.18,
    pocket_rc=0.040,
    pocket_dz=0.012,
    reveal=0.003,
    oak_proud=0.0025,
    oak_bevel=0.0015,
    uv_m=2.0,
)

# ---- Helm parameters ----
HELM = dict(
    h=1.040,
    w=0.280,
    d=0.180,
    foot_h=0.040,
    foot_in=0.022,
    slope_deg=32.0,
    dial_w=0.144,
    dial_h=0.072,       # upper half of sloped glass console
    dial_s=0.050,
    btn_r=0.019,
    btn_h=0.0040,
    ring_r0=0.021,
    ring_r1=0.025,
    btn_row_x=0.058,
    btn_row_s=-0.018,
    btn_hold_s=-0.066,
)


# ------------------------------------------------------------------ materials

def materials():
    def aged_brass():
        m = bpy.data.materials.new('oculusDomeBrass')
        m.use_nodes = True
        m['mat'] = 'brass'
        b = C.principled(m)
        b.inputs['Base Color'].default_value = (0.72, 0.56, 0.30, 1.0)
        b.inputs['Metallic'].default_value = 1.0
        b.inputs['Roughness'].default_value = 0.22
        return m

    stone = K.stone('metroStonePale', 'metroStonePale', tag='stone_pale', tile=3.7, slab=None, gloss=0.15, tint_var=0.0, box=True)
    dark = K.stone('metroStoneDark', 'metroStonePale', tag='stone_dark', tile=3.7, slab=None, gloss=0.22,
                   tint=(0.0232, 0.0212, 0.0194), desat=0.1, box=True)
    for m in (stone, dark):
        nt = m.node_tree
        uvn = nt.nodes.new('ShaderNodeUVMap')
        uvn.uv_map = 'UVMap'
        for n in nt.nodes:
            if n.type == 'TEX_IMAGE':
                n.projection = 'FLAT'
                nt.links.new(uvn.outputs['UV'], n.inputs['Vector'])

    return dict(
        stone_pale=stone,
        stone_dark=dark,
        oak=BN.oak(),
        steel_brushed=K.brushed_steel(),
        steel_satin=K.satin_steel(),
        glass_black=K.black_glass(),
        brass=aged_brass(),
        emit_cool=K.emitter('oculusScreenEmit', (0.88, 0.94, 1.00), 4.5),
        emit_warm=K.emitter('oculusBenchGlow', (1.00, 0.72, 0.42), 5.0),
    )


def slab_uv_oculus(bm, r_mid, arc_len, r0):
    """Same single-slab isolation trick as bench.py so the stone bench reads as one monolithic block."""
    layer = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    bm.normal_update()
    for f in bm.faces:
        horiz = abs(f.normal.z) > 0.7
        for lp in f.loops:
            x, y, z = lp.vert.co
            rho, phi = math.hypot(x, y), math.atan2(x, y)
            s = phi * r_mid + arc_len / 2.0
            t = (rho - r0) if horiz else z
            if not horiz and abs(f.normal.dot(Vector((x, y, 0.0)).normalized())) < 0.3:
                s, t = rho - r0, z
            lp[layer].uv = (0.075 + s / 9.6, 0.56 + t / 9.6)


# ------------------------------------------------------------------ 1. oculus:screen_blade

def build_screen_blade(M):
    root = OC.make_root('oculus:screen_blade')
    objs = []

    # Base flange (0.16 x 0.10 x 0.014 m)
    fl_pts = OC.rrect_pts(0.080, 0.050, 0.008, n=3)
    fl_in = OC.rrect_pts(0.078, 0.048, 0.006, n=3)
    bm_fl = bmesh.new()
    OC.loft_rings(bm_fl, [
        [(x, y, 0.000) for x, y in fl_pts],
        [(x, y, 0.012) for x, y in fl_pts],
        [(x, y, 0.014) for x, y in fl_in],
    ])
    objs.append(OC.finalize_mesh('oculus:screen_blade:flange', bm_fl, M['steel_brushed'], root))

    # Slender chamfered leg (0.055 x 0.036 m, z = 0.012..0.850)
    lg_pts = OC.rrect_pts(0.0275, 0.018, 0.005, n=3)
    bm_lg = bmesh.new()
    OC.loft_rings(bm_lg, [
        [(x, y, 0.012) for x, y in lg_pts],
        [(x, y, 0.850) for x, y in lg_pts],
    ])
    objs.append(OC.finalize_mesh('oculus:screen_blade:leg', bm_lg, M['steel_brushed'], root))

    # Minimal satin base & neck collars (shadow-gap transitions)
    cl_pts = OC.rrect_pts(0.031, 0.021, 0.005, n=3)
    cl_in = OC.rrect_pts(0.030, 0.020, 0.004, n=3)
    bm_cl = bmesh.new()
    OC.loft_rings(bm_cl, [[(x, y, 0.014) for x, y in cl_pts], [(x, y, 0.022) for x, y in cl_in]])
    OC.loft_rings(bm_cl, [[(x, y, 0.832) for x, y in cl_in], [(x, y, 0.842) for x, y in cl_pts]])
    objs.append(OC.finalize_mesh('oculus:screen_blade:collars', bm_cl, M['steel_satin'], root))

    # Portrait monolith frame: 0.54 m wide x 1.24 m tall x 0.030 m thick (z = 0.84..2.08), facing -Y
    # Local frame matrix: local +X = Blender +X, local +Y = Blender +Z, local +Z = Blender -Y (toward viewer)
    xf = Matrix((
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, -1.0, 0.0),
        (0.0, 1.0, 0.0, 1.460),
        (0.0, 0.0, 0.0, 1.0),
    ))
    hw, hh, ht = 0.270, 0.620, 0.015  # 0.54 x 1.24 x 0.030 m

    # Outer brushed-steel perimeter frame (4 mm wall, chamfered 2 mm front & back, hollow front opening)
    fw = 0.004
    bm_fr = bmesh.new()
    out_r = OC.rrect_pts(hw, hh, 0.008, n=3)
    out_ch = OC.rrect_pts(hw - 0.0018, hh - 0.0018, 0.006, n=3)
    in_r = OC.rrect_pts(hw - fw, hh - fw, 0.005, n=3)
    rings_fr = [
        [xf @ Vector((x, y, -ht)) for x, y in out_ch],
        [xf @ Vector((x, y, -ht + 0.0018)) for x, y in out_r],
        [xf @ Vector((x, y, ht - 0.0018)) for x, y in out_r],
        [xf @ Vector((x, y, ht)) for x, y in out_ch],
        [xf @ Vector((x, y, ht)) for x, y in in_r],
        [xf @ Vector((x, y, ht - 0.004)) for x, y in in_r],
        [xf @ Vector((x, y, -ht + 0.004)) for x, y in in_r],
        [xf @ Vector((x, y, -ht)) for x, y in in_r],
    ]
    rows_fr = OC.loft_rings(bm_fr, rings_fr, cap_bot=False, cap_top=False)
    n = len(rows_fr[0])
    for j in range(n):
        k = (j + 1) % n
        bm_fr.faces.new((rows_fr[-1][j], rows_fr[-1][k], rows_fr[0][k], rows_fr[0][j]))
    objs.append(OC.finalize_mesh('oculus:screen_blade:frame', bm_fr, M['steel_brushed'], root))

    # Satin inner reveal stepping 2 mm inside front & back perimeter bezel
    bm_rv = OC.make_frame_with_window(
        hw - fw + 0.0002, hh - fw + 0.0002, hw - 0.007, hh - 0.007,
        z_front=ht - 0.0010, z_back=-ht + 0.0010, corner_r=0.005, xform=xf, n_corner=3,
    )
    objs.append(OC.finalize_mesh('oculus:screen_blade:reveal', bm_rv, M['steel_satin'], root))

    # Obsidian-glass back plate (z in [-ht+0.0015, -0.002]) + front bezel frame opening exactly 0.48 x 1.16 m
    bm_bk = OC.make_bevelled_slab(
        hw - 0.0068, hh - 0.0068, (ht - 0.0015) - 0.002,
        corner_r=0.004, xform=xf @ Matrix.Translation((0.0, 0.0, -0.002)),
        bevel_top=0.0005, bevel_bot=0.0008, n_corner=3,
    )
    objs.append(OC.finalize_mesh('oculus:screen_blade:back_glass', bm_bk, M['glass_black'], root))

    bm_bz = OC.make_frame_with_window(
        hw - 0.0068, hh - 0.0068, 0.240, 0.580,
        z_front=ht - 0.0016, z_back=ht - 0.0045, corner_r=0.004, xform=xf, n_corner=3,
    )
    objs.append(OC.finalize_mesh('oculus:screen_blade:bezel_glass', bm_bz, M['glass_black'], root))

    # Separate child mesh: exact 0.48 x 1.16 m planar display quad (inset behind bezel front, zero z-fighting)
    xf_face = xf @ Matrix.Translation((0.0, 0.0, ht - 0.0026))
    objs.append(OC.make_uv_quad('oculus:screen_face', 0.480, 1.160, M['emit_cool'], root, xf_face))
    return root, objs


# ------------------------------------------------------------------ 2. oculus:helm

def build_helm(M):
    root = OC.make_root('oculus:helm')
    objs = []

    hw, hd = HELM['w'] / 2.0, HELM['d'] / 2.0
    th = math.radians(HELM['slope_deg'])
    z_top_at = lambda y: HELM['h'] - (hd - y) * math.tan(th)

    # 1. Recessed dark stone foot (z = 0..0.042, inset 22 mm)
    fi = HELM['foot_in']
    f_pts = OC.rrect_pts(hw - fi, hd - fi, 0.010, n=3)
    bm_ft = bmesh.new()
    OC.loft_rings(bm_ft, [
        [(x, y, 0.0) for x, y in f_pts],
        [(x, y, HELM['foot_h'] + 0.003) for x, y in f_pts],
    ])
    OC.box_uv(bm_ft, scale=0.6)
    objs.append(OC.finalize_mesh('oculus:helm:foot', bm_ft, M['stone_dark'], root))

    # 2. Brushed-steel body (z = 0.040..1.040, 0.28 x 0.18 m, 12 mm corners, waist shadow reveal)
    b_out = OC.rrect_pts(hw, hd, 0.012, n=3)
    b_mid = OC.rrect_pts(hw - 0.0008, hd - 0.0008, 0.011, n=3)
    b_in = OC.rrect_pts(hw - 0.0025, hd - 0.0025, 0.010, n=3)
    b_grv = OC.rrect_pts(hw - 0.0018, hd - 0.0018, 0.010, n=3)

    bm_bd = bmesh.new()
    OC.loft_rings(bm_bd, [
        [(x, y, HELM['foot_h']) for x, y in b_in],
        [(x, y, HELM['foot_h'] + 0.0025) for x, y in b_out],
        [(x, y, 0.720) for x, y in b_out],
        [(x, y, 0.7215) for x, y in b_grv],
        [(x, y, 0.7245) for x, y in b_grv],
        [(x, y, 0.726) for x, y in b_out],
        [(x, y, z_top_at(y) - 0.008) for x, y in b_out],
        [(x, y, z_top_at(y) - 0.006) for x, y in b_in],
    ])
    objs.append(OC.finalize_mesh('oculus:helm:body', bm_bd, M['steel_brushed'], root))

    # 3. Satin steel trim rim collar cradling the sloped 32 deg black-glass deck
    z_mid = z_top_at(0.0)
    xf_trim = OC.slope_matrix((0.0, 0.0, z_mid - 0.0010), HELM['slope_deg'])
    slope_l = HELM['d'] / math.cos(th)
    bm_tr = OC.make_bevelled_slab(
        hw, slope_l / 2.0, 0.009, corner_r=0.012, xform=xf_trim,
        bevel_top=0.0018, bevel_bot=0.0010, n_corner=3,
    )
    objs.append(OC.finalize_mesh('oculus:helm:trim', bm_tr, M['steel_satin'], root))

    # 4. Sloped 32 deg black-glass instrument top
    xf_glass = xf_trim @ Matrix.Translation((0.0, 0.0, 0.0018))
    bm_gl = OC.make_bevelled_slab(
        hw - 0.009, slope_l / 2.0 - 0.009, 0.0020, corner_r=0.008, xform=xf_glass,
        bevel_top=0.0008, bevel_bot=0.0004, n_corner=3,
    )
    objs.append(OC.finalize_mesh('oculus:helm:glass', bm_gl, M['glass_black'], root))

    # 5. Upper dial display quad (clean [0..1] UVs)
    xf_dial = xf_glass @ Matrix.Translation((0.0, HELM['dial_s'], 0.0006))
    objs.append(OC.make_uv_quad('oculus:helm_dial', HELM['dial_w'], HELM['dial_h'], M['emit_cool'], root, xf_dial))

    # 6. Three separate milled button + ring pairs below dial
    btn_specs = [
        ('top', -HELM['btn_row_x'], HELM['btn_row_s']),
        ('bottom', HELM['btn_row_x'], HELM['btn_row_s']),
        ('hold', 0.0, HELM['btn_hold_s']),
    ]
    _, _, nrm = OC.slope_basis(HELM['slope_deg'])
    for key, bx, bs in btn_specs:
        xf_b = xf_glass @ Matrix.Translation((bx, bs, 0.0))
        btn, ring = OC.make_button_and_ring(
            f'oculus:helm_btn_{key}', M['steel_satin'], M['emit_cool'], root, xf_b,
            btn_r=HELM['btn_r'], btn_h=HELM['btn_h'], ring_r0=HELM['ring_r0'], ring_r1=HELM['ring_r1'], nseg=24,
        )
        # match exact requested mesh names: oculus:helm_btn_<k> and oculus:helm_ring_<k>
        btn.name = f'oculus:helm_btn_{key}'
        btn['name'] = f'oculus:helm_btn_{key}'
        btn.data.name = f'oculus:helm_btn_{key}'
        ring.name = f'oculus:helm_ring_{key}'
        ring['name'] = f'oculus:helm_ring_{key}'
        ring.data.name = f'oculus:helm_ring_{key}'
        objs.extend([btn, ring])
        p = xf_b.to_translation()
        C.log(f'helm btn_{key} Blender Z-up pos=({p.x:.4f}, {p.y:.4f}, {p.z:.4f}), '
              f'normal=({nrm.x:.4f}, {nrm.y:.4f}, {nrm.z:.4f}) | '
              f'glTF Y-up pos=({p.x:.4f}, {p.z:.4f}, {-p.y:.4f}), '
              f'normal=({nrm.x:.4f}, {nrm.z:.4f}, {-nrm.y:.4f})')
    return root, objs


# ------------------------------------------------------------------ 3. oculus:bench

def build_oculus_bench(M):
    root = OC.make_root('oculus:bench')
    objs = []

    r0, r1 = OBENCH['r0'], OBENCH['r1']
    r_mid = (r0 + r1) / 2.0
    a = math.radians(OBENCH['half_angle_deg'])
    arc_len = 2.0 * a * r_mid
    zt = OBENCH['seat_h']
    rad = OBENCH['radius']

    # 1. Pale stone monolithic body
    plan = BN.sector_outline(r0, r1, a, OBENCH['plan_rc'], n_long=28, n_corner=5)
    st = BN.stations(plan)
    bm = bmesh.new()
    rings = [(OBENCH['foot_h'], 0.0), (0.22, 0.0), (zt - rad, 0.0)]
    rings += [(z, d) for z, d, _ in GT.bevel_arc(rad, 0.0, zt, up=True, steps=(22, 45, 68, 90))]
    rows = [BN.ring_verts(bm, st, z, d) for z, d in rings]
    for i in range(len(rows) - 1):
        BN.band(bm, rows[i], rows[i + 1])
    bm.faces.new(rows[0][::-1])

    ang_in = OBENCH['pocket_a'] / r_mid
    pk = BN.sector_outline(r0 + OBENCH['pocket_r'], r1 - OBENCH['pocket_r'], a - ang_in, OBENCH['pocket_rc'], n_long=28, n_corner=5)
    prow0 = [bm.verts.new((x, y, zt)) for x, y in pk]
    prow1 = [bm.verts.new((x, y, zt - OBENCH['pocket_dz'])) for x, y in pk]
    BN.band(bm, rows[-1], prow0)
    BN.band(bm, prow0, prow1)
    bm.faces.new(prow1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(45):
            e.smooth = False
    slab_uv_oculus(bm, r_mid, arc_len, r0)
    me = bpy.data.meshes.new('oculus_bench_stone')
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.materials.append(M['stone_pale'])
    o_st = bpy.data.objects.new('oculus:bench:stone', me)
    o_st['name'] = 'oculus:bench:stone'
    o_st['mat'] = M['stone_pale']['mat']
    C.link(o_st, root)
    objs.append(o_st)

    # 2. Recessed 65 mm tall dark stone plinth (inset 40 mm)
    bm_ft = bmesh.new()
    fa = BN.ring_verts(bm_ft, st, 0.0, OBENCH['foot_in'])
    fb = BN.ring_verts(bm_ft, st, OBENCH['foot_h'] + 0.004, OBENCH['foot_in'])
    BN.band(bm_ft, fa, fb)
    bm_ft.faces.new(fb)
    bmesh.ops.recalc_face_normals(bm_ft, faces=bm_ft.faces)
    for f in bm_ft.faces:
        f.smooth = True
    slab_uv_oculus(bm_ft, r_mid, arc_len, r0)
    me_ft = bpy.data.meshes.new('oculus_bench_foot')
    bm_ft.to_mesh(me_ft)
    bm_ft.free()
    me_ft.update()
    me_ft.materials.append(M['stone_dark'])
    o_ft = bpy.data.objects.new('oculus:bench:foot', me_ft)
    o_ft['name'] = 'oculus:bench:foot'
    o_ft['mat'] = M['stone_dark']['mat']
    C.link(o_ft, root)
    objs.append(o_ft)

    # 3. Curved pale oak seat insert (3 mm reveal, arc-following UVs)
    g = OBENCH['reveal']
    oak_pts = BN.sector_outline(
        r0 + OBENCH['pocket_r'] + g, r1 - OBENCH['pocket_r'] - g,
        a - ang_in - g / r_mid, max(OBENCH['pocket_rc'] - g, 0.02),
        n_long=28, n_corner=5,
    )
    ost = BN.stations(oak_pts)
    ozt = zt - OBENCH['pocket_dz'] + 0.0005
    oztop = zt + OBENCH['oak_proud']
    bv = OBENCH['oak_bevel']
    bm_ok = bmesh.new()
    orows = [
        BN.ring_verts(bm_ok, ost, ozt, 0.0),
        BN.ring_verts(bm_ok, ost, oztop - bv, 0.0),
        BN.ring_verts(bm_ok, ost, oztop - bv * 0.3, bv * 0.5),
        BN.ring_verts(bm_ok, ost, oztop, bv),
    ]
    for i in range(len(orows) - 1):
        BN.band(bm_ok, orows[i], orows[i + 1])
    bm_ok.faces.new(orows[-1])
    bm_ok.faces.new(orows[0][::-1])
    bmesh.ops.recalc_face_normals(bm_ok, faces=bm_ok.faces)
    uvl = bm_ok.loops.layers.uv.new('UVMap')
    for f in bm_ok.faces:
        f.smooth = True
        for lp in f.loops:
            x, y, z = lp.vert.co
            rho = math.hypot(x, y)
            phi = math.atan2(x, y)
            if abs(f.normal.z) > 0.7:
                lp[uvl].uv = (phi * r_mid / OBENCH['uv_m'], (rho - r0) / OBENCH['uv_m'])
            else:
                lp[uvl].uv = (phi * r_mid / OBENCH['uv_m'], z / OBENCH['uv_m'])
    for e in bm_ok.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(45):
            e.smooth = False
    me_ok = bpy.data.meshes.new('oculus_bench_oak')
    bm_ok.to_mesh(me_ok)
    bm_ok.free()
    me_ok.update()
    me_ok.materials.append(M['oak'])
    o_ok = bpy.data.objects.new('oculus:bench:oak', me_ok)
    o_ok['name'] = 'oculus:bench:oak'
    o_ok['mat'] = 'metroOakPale'
    C.link(o_ok, root)
    objs.append(o_ok)

    # 4. Warm under-plinth recessed cove glow strip (faces downward under overhanging lip)
    bm_gl = bmesh.new()
    gl_in = OBENCH['foot_in'] - 0.012
    gl_out = OBENCH['foot_in'] - 0.022
    ga = BN.ring_verts(bm_gl, st, OBENCH['foot_h'] - 0.002, gl_in)
    gb = BN.ring_verts(bm_gl, st, OBENCH['foot_h'] - 0.002, gl_out)
    n = len(ga)
    for j in range(n):
        k = (j + 1) % n
        bm_gl.faces.new((ga[j], gb[j], gb[k], ga[k]))
    bm_gl.normal_update()
    # ensure downward-facing normal (-Z) so cove casts warm floor bounce without floating light leaks
    if any(f.normal.z > 0 for f in bm_gl.faces):
        bmesh.ops.reverse_faces(bm_gl, faces=bm_gl.faces)
    uvl_g = bm_gl.loops.layers.uv.new('UVMap')
    for f in bm_gl.faces:
        for lp in f.loops:
            lp[uvl_g].uv = (0.5, 0.5)
    me_gl = bpy.data.meshes.new('oculus_bench_glow')
    bm_gl.to_mesh(me_gl)
    bm_gl.free()
    me_gl.update()
    me_gl.materials.append(M['emit_warm'])
    o_gl = bpy.data.objects.new('oculus:bench_glow', me_gl)
    o_gl['name'] = 'oculus:bench_glow'
    o_gl['mat'] = M['emit_warm']['mat']
    C.link(o_gl, root)
    objs.append(o_gl)

    return root, objs


# ------------------------------------------------------------------ 4. oculus:rail_rest

def build_rail_rest(M):
    """Curved brushed-steel & pale-oak palm rest cuff clamping onto the r = 3.29 m, z = 1.00 m handrail.
    Origin at Oculus car center (0, 0, 0), centered at +Y in Blender (-Z / due North in glTF), 0.75 m arc span."""
    root = OC.make_root('oculus:rail_rest')
    objs = []

    R = 3.290
    zc = 1.000
    span_m = 0.750
    ha = (span_m / R) / 2.0
    n_arc = 16

    # Brushed steel clamping C-cuff wrapping around r = 3.29, z = 1.00 (inner radius 0.022 m, outer 0.028 m)
    prof_steel = [
        (0.022, -160), (0.022, -90), (0.022, -20), (0.022, 40),
        (0.029, 40), (0.029, -20), (0.029, -90), (0.029, -160),
    ]
    # Build proper closed C-shell profile in (dr, dz) around rail center
    c_in = [(0.021 * math.cos(math.radians(a)), 0.021 * math.sin(math.radians(a))) for a in range(150, 391, 40)]
    c_out = [(0.028 * math.cos(math.radians(a)), 0.028 * math.sin(math.radians(a))) for a in range(390, 149, -40)]
    # rotate so cuff cradles underside & sides, opening cleanly at top where oak pad clamps on
    def rot_c(pts, deg):
        rad = math.radians(deg)
        c, s = math.cos(rad), math.sin(rad)
        return [(x * c - y * s, x * s + y * c) for x, y in pts]

    cuff_prof = rot_c(c_in + c_out, 0.0)
    bm_st = bmesh.new()
    rings = []
    for i in range(n_arc + 1):
        t = i / n_arc
        phi = -ha + 2.0 * ha * t
        # gentle end chamfer on the outer 12 mm
        end_fade = 1.0 - 0.14 * (1.0 - min(OC.smoothstep(0.0, 0.03, t), OC.smoothstep(1.0, 0.97, t)))
        row = []
        for dr, dz in cuff_prof:
            rr = R + dr * end_fade
            row.append((rr * math.sin(phi), rr * math.cos(phi), zc + dz * end_fade))
        rings.append(row)
    OC.loft_rings(bm_st, rings, cap_bot=True, cap_top=True)
    objs.append(OC.finalize_mesh('oculus:rail_rest:steel', bm_st, M['steel_brushed'], root, sharp_deg=45.0))

    # Ergonomic curved pale-oak palm rest pad crowning the cuff (z = 1.012..1.035, 62 mm wide)
    oak_prof = [
        (-0.022, 0.011),
        (-0.030, 0.015),
        (-0.031, 0.024),
        (-0.024, 0.032),
        (-0.010, 0.035),
        (0.010, 0.035),
        (0.024, 0.032),
        (0.031, 0.024),
        (0.030, 0.015),
        (0.022, 0.011),
    ]
    bm_ok = bmesh.new()
    orings = []
    for i in range(n_arc + 1):
        t = i / n_arc
        phi = -ha + 2.0 * ha * t
        # graceful spoon taper at both ends over 6% of arc
        env = min(OC.smoothstep(0.0, 0.09, t), OC.smoothstep(1.0, 0.91, t))
        sx = 0.72 + 0.28 * env
        sz = 0.45 + 0.55 * env
        row = []
        for dr, dz in oak_prof:
            rr = R + dr * sx
            row.append((rr * math.sin(phi), rr * math.cos(phi), zc + 0.011 + (dz - 0.011) * sz))
        orings.append(row)
    OC.loft_rings(bm_ok, orings, cap_bot=True, cap_top=True)
    uvl = bm_ok.loops.layers.uv.new('UVMap')
    for f in bm_ok.faces:
        for lp in f.loops:
            x, y, z = lp.vert.co
            phi = math.atan2(x, y)
            rho = math.hypot(x, y)
            lp[uvl].uv = (phi * R / 1.5, (rho - R + z * 0.5) / 1.5)
    objs.append(OC.finalize_mesh('oculus:rail_rest:oak', bm_ok, M['oak'], root, sharp_deg=45.0))
    return root, objs


# ------------------------------------------------------------------ 5. oculus:dome_ring

def build_dome_ring(M):
    """Precision overhead mechanical depth/compass horology ring at origin (0,0,0), z=0.
    rInner = 1.02 m, rOuter = 1.16 m, height = 0.032 m, 36 milled graduation teeth, 4 cardinal brass fins, 8 spider struts to r = 1.24 m."""
    root = OC.make_root('oculus:dome_ring')
    objs = []

    ri, ro, hh = 1.020, 1.160, 0.016
    # Stepped chamfered ring cross-section (CCW in (r, z)) — 8 points x 60 segments = 960 tris
    prof = [
        (ri + 0.002, -hh),
        (ro - 0.003, -hh),
        (ro, -hh + 0.003),
        (ro, hh - 0.003),
        (ro - 0.003, hh),
        (ri + 0.022, hh),
        (ri, hh - 0.005),
        (ri, -hh + 0.002),
    ]
    nseg = 60
    bm_rg = bmesh.new()
    rings = []
    for k in range(nseg):
        ang = 2.0 * math.pi * k / nseg
        ca, sa = math.cos(ang), math.sin(ang)
        rings.append([(r * ca, r * sa, z) for (r, z) in prof])
    # loft closed tube around Z axis
    rows = [[bm_rg.verts.new(p) for p in ring] for ring in rings]
    np = len(prof)
    for k in range(nseg):
        kn = (k + 1) % nseg
        for j in range(np):
            jn = (j + 1) % np
            bm_rg.faces.new((rows[k][j], rows[kn][j], rows[kn][jn], rows[k][jn]))
    objs.append(OC.finalize_mesh('oculus:dome_ring:ring', bm_rg, M['steel_satin'], root, sharp_deg=42.0))

    # 36 precision milled graduation teeth + 8 hairline spider struts merged into satin detail mesh
    bm_dt = bmesh.new()
    for i in range(36):
        ang = math.radians(i * 10.0)
        major = (i % 3 == 0)
        length = 0.020 if major else 0.012
        hw_t = 0.0040 if major else 0.0026
        hz_t = 0.0060 if major else 0.0042
        m = Matrix.Rotation(ang, 4, 'Z') @ Matrix.Translation((ri - length / 2.0 + 0.003, 0.0, 0.0))
        bmesh.ops.create_cube(bm_dt, size=1.0, matrix=m @ Matrix.Diagonal((length + 0.006, hw_t * 2.0, hz_t * 2.0, 1.0)))

    # 8 hairline spider struts reaching to r = 1.24 m + tiny end lug pads
    for i in range(8):
        ang = math.radians(i * 45.0)
        rot = Matrix.Rotation(ang, 4, 'Z')
        # bar from r = 1.155 to 1.240
        m_bar = rot @ Matrix.Translation((1.1975, 0.0, 0.0)) @ Matrix.Diagonal((0.085, 0.008, 0.012, 1.0))
        bmesh.ops.create_cube(bm_dt, size=1.0, matrix=m_bar)
        # end lug pad at r = 1.240
        m_lug = rot @ Matrix.Translation((1.240, 0.0, 0.0))
        bmesh.ops.create_cone(bm_dt, cap_ends=True, cap_tris=False, segments=8, radius1=0.011, radius2=0.011, depth=0.018, matrix=m_lug)
    objs.append(OC.finalize_mesh('oculus:dome_ring:struts', bm_dt, M['steel_satin'], root, sharp_deg=45.0))

    # 4 cardinal brass/champagne pointer fins (mat='brass')
    bm_fn = bmesh.new()
    for i in range(4):
        ang = math.radians(i * 90.0)
        rot = Matrix.Rotation(ang, 4, 'Z')
        # sleek tapered knife-edge diamond fin from r = 1.028 inward to r = 0.942
        pts_base = [
            Vector((1.028, -0.012, -0.009)),
            Vector((1.028, 0.012, -0.009)),
            Vector((1.028, 0.012, 0.009)),
            Vector((1.028, -0.012, 0.009)),
        ]
        pts_tip = [
            Vector((0.942, -0.0012, -0.002)),
            Vector((0.942, 0.0012, -0.002)),
            Vector((0.942, 0.0012, 0.002)),
            Vector((0.942, -0.0012, 0.002)),
        ]
        vb = [bm_fn.verts.new(rot @ p) for p in pts_base]
        vt = [bm_fn.verts.new(rot @ p) for p in pts_tip]
        for j in range(4):
            k = (j + 1) % 4
            bm_fn.faces.new((vb[j], vb[k], vt[k], vt[j]))
        bm_fn.faces.new(vb[::-1])
        bm_fn.faces.new(vt)
    objs.append(OC.finalize_mesh('oculus:dome_ring:fins', bm_fn, M['brass'], root, sharp_deg=35.0))

    return root, objs


# ------------------------------------------------------------------ main

def build_all():
    M = materials()
    return M, {
        'oculus:screen_blade': build_screen_blade(M),
        'oculus:helm': build_helm(M),
        'oculus:bench': build_oculus_bench(M),
        'oculus:rail_rest': build_rail_rest(M),
        'oculus:dome_ring': build_dome_ring(M),
    }


def main():
    out = C.out_dir()
    C.remove_outputs(out, ['oculus_interior.glb'])
    C.reset_scene()
    M, parts = build_all()
    allobjs = []
    for name, (root, objs) in parts.items():
        C.report_tris(name, objs, TRI_LIMITS[name])
        allobjs += [root] + objs
    glb = os.path.join(out, 'oculus_interior.glb')
    C.export_glb(glb, allobjs, images=False)
    if not os.path.isfile(glb):
        raise SystemExit('oculus_interior.glb missing')
    C.log('oculus_interior done')


if __name__ == '__main__':
    main()
