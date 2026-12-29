"""First-Class Lounge Grand Entrance — Threshold Assets (4 hero nodes in one GLB).

Run headless via Blender 5.2 LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python-exit-code 1 --python scripts/blender/assets/hall/lounge_threshold.py -- --out public/hall
Optional Cycles studio contact sheet:
    /opt/homebrew/bin/blender -b --factory-startup --python-exit-code 1 --python scripts/blender/assets/hall/lounge_threshold.py -- --out public/hall --sheet <abs_png_path> --samples 28

Coordinate & Export Contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  Blender front -Y -> glTF +Z.
  - lounge:marquee_sign:         origin at bottom-center-back (glTF y=0, z=0), front +Z (Blender -Y), UV plate [0..1] flipY=false
  - lounge:velvet_stanchion_run: 4.0 m run along glTF Z (Blender Y: -2.0, 0.0, +2.0), grounded z=0
  - lounge:valet_podium:         origin at floor center z=0, front -Y (glTF +Z), open ledger [0..1] flipY=false
  - lounge:valet_stand:          origin at floor center z=0, front -Y (glTF +Z)
"""
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)
sys.path.insert(0, os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..')))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import common as C  # noqa: E402
import vignettes as V  # noqa: E402

TRI_LIMITS = {
    'lounge:marquee_sign': 4000,
    'lounge:velvet_stanchion_run': 5400,
    'lounge:valet_podium': 6600,
    'lounge:valet_stand': 6500,
}

EXTRA_MATS = {'hallLoungeSign', 'hallVelvet', 'hallLedgerPage', 'hallWoolCharcoal'}
V.VALID_MATS.update(EXTRA_MATS)
V.UV_SCALE.update({
    'hallVelvet': 0.25,
    'hallWoolCharcoal': 0.45,
})


def make_materials():
    M = V.materials()
    M['hallLoungeSign'] = V.make_mat(
        'hallLoungeSign', (0.06, 0.11, 0.12), rough=0.18, coat=0.45,
        emit=(0.95, 0.78, 0.42), emit_str=0.55,
    )
    M['hallVelvet'] = V.make_mat('hallVelvet', (0.28, 0.022, 0.036), rough=0.88)
    M['hallLedgerPage'] = V.make_mat('hallLedgerPage', (0.90, 0.85, 0.74), rough=0.86)
    M['hallWoolCharcoal'] = V.make_mat('hallWoolCharcoal', (0.088, 0.090, 0.096), rough=0.88)
    # Procedural ruled/lettered preview textures ONLY for Cycles lookdev (export_glb uses images=False)
    for tag, bg, ink, accent in (
        ('hallLoungeSign', (0.055, 0.095, 0.105), (0.90, 0.72, 0.32), (0.14, 0.21, 0.20)),
        ('hallLedgerPage', (0.90, 0.85, 0.74), (0.24, 0.18, 0.12), (0.82, 0.77, 0.66)),
    ):
        m = M[tag]
        nt = m.node_tree
        b = C.principled(m)
        tc = nt.nodes.new('ShaderNodeTexCoord')
        br = nt.nodes.new('ShaderNodeTexBrick')
        br.inputs['Scale'].default_value = 6.0 if tag == 'hallLoungeSign' else 14.0
        br.inputs['Mortar Size'].default_value = 0.06 if tag == 'hallLoungeSign' else 0.08
        br.inputs['Color1'].default_value = (*bg, 1.0)
        br.inputs['Color2'].default_value = (*accent, 1.0)
        br.inputs['Mortar'].default_value = (*ink, 1.0)
        nt.links.new(tc.outputs['UV'], br.inputs['Vector'])
        nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    return M


def braided_rope_bm(p0, p1, sag=0.22, r=0.019, steps=26, nseg=9, twists=10):
    """Catenary velvet cord with subtle helical 3-strand braided modulation."""
    v0, v1 = Vector(p0), Vector(p1)
    pts = []
    for i in range(steps + 1):
        t = i / steps
        p = v0.lerp(v1, t)
        # Authentic soft catenary curve approximation (cosh normalized 0 at ends, 1 at center)
        u = (t - 0.5) * 2.0
        a = 1.65
        cat = (math.cosh(a) - math.cosh(a * u)) / (math.cosh(a) - 1.0)
        p.z -= sag * cat
        pts.append(p)

    # Parallel-transport frame with helical strand radius ripple
    m = len(pts)
    tangents = []
    for i in range(m):
        t = pts[1] - pts[0] if i == 0 else (pts[-1] - pts[-2] if i == m - 1 else pts[i + 1] - pts[i - 1])
        tangents.append(t.normalized())
    ref = Vector((1, 0, 0)) if abs(tangents[0].x) < 0.85 else Vector((0, 1, 0))
    n_vec = (ref - tangents[0] * ref.dot(tangents[0])).normalized()
    b_vec = tangents[0].cross(n_vec).normalized()

    bm = bmesh.new()
    rings = []
    for i in range(m):
        t = i / (m - 1)
        ti = tangents[i]
        if i > 0:
            axis = tangents[i - 1].cross(ti)
            if axis.length > 1e-6:
                ang = math.acos(max(-1.0, min(1.0, tangents[i - 1].dot(ti))))
                n_vec = (Matrix.Rotation(ang, 3, axis.normalized()) @ n_vec).normalized()
            n_vec = (n_vec - ti * n_vec.dot(ti)).normalized()
            b_vec = ti.cross(n_vec).normalized()
        row = []
        for k in range(nseg):
            ang = 2.0 * math.pi * k / nseg
            # Subtle 3-strand rope twist
            ripple = 1.0 + 0.14 * math.sin(3.0 * ang + t * twists * 2.0 * math.pi)
            rr = r * ripple
            row.append(pts[i] + (n_vec * math.cos(ang) + b_vec * math.sin(ang)) * rr)
        rings.append(row)
    V.loft_rings(bm, rings, cap_bot=True, cap_top=True)
    return bm


def open_ledger_uv_bm(w=0.42, d=0.28, arch_h=0.014, xform=None):
    """Gently arched double-page open ledger sheet facing local +Z with exact [0..1] upright UVs."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    nx, ny = 10, 4
    xf = xform if xform is not None else Matrix.Identity(4)
    grid = []
    for i in range(nx + 1):
        u = i / nx
        x = (u - 0.5) * w
        # Authentic open book gutter dip at u=0.5 + gentle arched left/right pages
        s = abs(u - 0.5) * 2.0
        z_page = arch_h * math.sin(math.pi * s) ** 0.85
        col = []
        for j in range(ny + 1):
            v = j / ny
            y = (v - 0.5) * d
            col.append(bm.verts.new(xf @ Vector((x, y, z_page))))
        grid.append(col)
    for i in range(nx):
        for j in range(ny):
            f = bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
            uvs = (
                (i / nx, j / ny),
                ((i + 1) / nx, j / ny),
                ((i + 1) / nx, (j + 1) / ny),
                (i / nx, (j + 1) / ny),
            )
            for lp, uv in zip(f.loops, uvs):
                lp[uvl].uv = uv
    bm.normal_update()
    exp_n = (xf.to_3x3() @ Vector((0, 0, 1))).normalized()
    if any(f.normal.dot(exp_n) < 0.0 for f in bm.faces):
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()
    return bm


# ------------------------------------------------------------------ 1. lounge:marquee_sign

def build_marquee_sign(M):
    """3.80 m W x 0.62 m H x 0.22 m D. Origin: bottom-center-back (0, 0, 0), front -Y (glTF +Z)."""
    root = V.make_root('lounge:marquee_sign')
    objs = []

    # Solid dark bronze transom backing box (y in [-0.115, 0.0], z in [0.02, 0.56])
    bronze_bms = [
        V.bevel_box(3.62, 0.115, 0.54, bev=0.006, center=(0.0, -0.0575, 0.29)),
        # Recessed lower wall mounting cleat bar
        V.bevel_box(3.52, 0.045, 0.055, bev=0.004, center=(0.0, -0.0225, 0.0275)),
    ]
    objs.append(V.finalize_mesh('lounge:marquee_sign:backing', V.merge_bms(bronze_bms), M['hallBronze'], root, sharp_deg=40.0))

    # Sculpted Beaux-Arts fluted-brass transom frame + deep stepped cornice (y in [-0.22, 0.0], z in [0.0, 0.62])
    brass_bms = [
        # Lower apron rail (z = 0.00..0.095)
        V.bevel_box(3.74, 0.195, 0.060, bev=0.008, center=(0.0, -0.0975, 0.030)),
        V.bevel_box(3.68, 0.175, 0.040, bev=0.006, center=(0.0, -0.0875, 0.075)),
        # Main front outer frame (hollow around sign window 3.36 x 0.36)
        V.make_frame_rect(
            3.66, 0.44, 0.065, 0.14,
            V.face_matrix((0.0, -0.145, 0.305), (1, 0, 0), (0, 0, 1), (0, -1, 0)),
        ),
        # Stepped Art Deco cornice top (y reaches exact -0.220, z reaches exact 0.620!)
        V.stepped_box([
            (3.66, 0.170, 0.505),
            (3.72, 0.192, 0.535),
            (3.80, 0.220, 0.568),
            (3.80, 0.220, 0.592),
            (3.72, 0.190, 0.608),
            (3.62, 0.165, 0.620),
        ], center=(0.0, -0.110)),
    ]
    # Wait: stepped_box centered at y=-0.110 spans -0.22..0.0 cleanly at tier width 0.220! Adjust narrower tiers back-flush:
    # Rebuild cornice back-flush at y=0
    brass_bms.pop()
    c_tiers = [
        (3.66, 0.170, 0.505),
        (3.72, 0.192, 0.535),
        (3.80, 0.220, 0.568),
        (3.80, 0.220, 0.594),
        (3.72, 0.192, 0.610),
        (3.62, 0.168, 0.620),
    ]
    c_rings = [[Vector((x, y - d / 2.0, z)) for x, y in V.rrect_pts(w / 2.0, d / 2.0, 0.0, n=0)] for w, d, z in c_tiers]
    cbm = bmesh.new()
    V.loft_rings(cbm, c_rings, cap_bot=True, cap_top=True)
    brass_bms.append(cbm)

    # Engaged fluted side brass pilasters (x = ±1.755, front at y = -0.175)
    for sx in (-1.755, 1.755):
        brass_bms.append(V.fluted_column(0.052, 0.048, 0.095, 0.495, n_flutes=8, flute_depth=0.0045, nz=3,
                                         xform=Matrix.Translation((sx, -0.145, 0.0))))
        brass_bms.append(V.bevel_box(0.118, 0.088, 0.032, bev=0.005, center=(sx, -0.145, 0.105)))
        brass_bms.append(V.bevel_box(0.122, 0.092, 0.036, bev=0.005, center=(sx, -0.145, 0.492)))
    # Classical dentil block row under cornice overhang (25 teeth across width)
    for i in range(25):
        dx = -1.68 + i * (3.36 / 24.0)
        brass_bms.append(V.bevel_box(0.048, 0.032, 0.032, bev=0.004, center=(dx, -0.184, 0.514)))
    objs.append(V.finalize_mesh('lounge:marquee_sign:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=36.0))

    # Gilt inner chamfered bezel, 4 Art Deco corner rosette medallions & side scallop bosses
    gilt_bms = [
        V.make_frame_rect(
            3.40, 0.39, 0.028, 0.024,
            V.face_matrix((0.0, -0.160, 0.305), (1, 0, 0), (0, 0, 1), (0, -1, 0)),
        ),
    ]
    for sx in (-1.755, 1.755):
        for sz in (0.155, 0.455):
            xf_r = Matrix.Translation((sx, -0.184, sz)) @ Matrix.Rotation(math.pi / 2.0, 4, 'X')
            gilt_bms.append(V.revolve_profile([
                (0.042, -0.006), (0.046, 0.008), (0.032, 0.018), (0.016, 0.022), (0.005, 0.024),
            ], nseg=12, xform=xf_r))
    # Subtle Deco ridge fillets on lower apron
    for sx in (-1.15, -0.58, 0.0, 0.58, 1.15):
        gilt_bms.append(V.bevel_box(0.32, 0.014, 0.016, bev=0.003, center=(sx, -0.182, 0.056)))
    objs.append(V.finalize_mesh('lounge:marquee_sign:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=36.0))

    # Recessed warm cove strip tucked neatly under cornice edge washing down over sign
    bulb_bm = V.sweep_tube([(-1.58, -0.172, 0.494), (1.58, -0.172, 0.494)], 0.008, nseg=8)
    objs.append(V.finalize_mesh('lounge:marquee_sign:bulb', bulb_bm, M['hallBulb'], root, sharp_deg=60.0))

    # Clean front UV-mapped glass sign plate (exact [0..1], outward normal Blender -Y / glTF +Z)
    xf_sign = V.face_matrix((0.0, -0.152, 0.305), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    objs.append(V.uv_quad('lounge:marquee_sign:plate', 3.36, 0.36, M['hallLoungeSign'], root, xf_sign))

    return root, objs


# ------------------------------------------------------------------ 2. lounge:velvet_stanchion_run

def build_velvet_stanchion_run(M):
    """4.0 m run along glTF Z (Blender Y: -2.0, 0.0, +2.0), h = 0.98 m, grounded z = 0."""
    root = V.make_root('lounge:velvet_stanchion_run')
    objs = []

    cast_bms = []
    brass_bms = []
    gilt_bms = []
    velvet_bms = []

    post_ys = (-2.0, 0.0, 2.0)
    for py in post_ys:
        xf = Matrix.Translation((0.0, py, 0.0))
        # Protective dark cast-iron floor pad (z = 0.000..0.012)
        cast_bms.append(V.revolve_profile([(0.166, 0.000), (0.166, 0.012), (0.154, 0.015)], nseg=20, xform=xf))
        # Heavy domed weighted brass base (z = 0.012..0.115)
        brass_bms.append(V.revolve_profile([
            (0.162, 0.012), (0.156, 0.036), (0.132, 0.068), (0.092, 0.092),
            (0.058, 0.104), (0.044, 0.120),
        ], nseg=20, xform=xf))
        # Tapered fluted brass shaft (10 flutes, z = 0.12..0.77)
        brass_bms.append(V.fluted_column(0.033, 0.027, 0.120, 0.775, n_flutes=10, flute_depth=0.0032, nz=4, xform=xf, entasis=0.002))
        # Mid-height waist astragal collar & upper cord-ring collar
        brass_bms.append(V.revolve_profile([
            (0.033, 0.432), (0.042, 0.445), (0.042, 0.459), (0.032, 0.472),
        ], nseg=16, xform=xf))
        brass_bms.append(V.revolve_profile([
            (0.030, 0.770), (0.048, 0.785), (0.050, 0.808), (0.050, 0.832), (0.036, 0.850),
        ], nseg=18, xform=xf))
        # Classical urn finial topping exact z = 0.980 m
        gilt_bms.append(V.revolve_profile([
            (0.030, 0.848), (0.044, 0.865), (0.050, 0.895), (0.040, 0.928),
            (0.024, 0.946), (0.030, 0.958), (0.014, 0.972), (0.005, 0.980),
        ], nseg=16, xform=xf))
        # Projecting snap-eye rings on facing rope sides
        sides = (1.0,) if py == -2.0 else ((-1.0,) if py == 2.0 else (-1.0, 1.0))
        for sy in sides:
            xf_eye = Matrix.Translation((0.0, py + sy * 0.052, 0.812)) @ Matrix.Rotation(math.pi / 2.0, 4, 'Y')
            brass_bms.append(V.sweep_tube([
                xf_eye @ Vector((0.018 * math.cos(a), 0.018 * math.sin(a), 0.0))
                for a in [2 * math.pi * k / 10 for k in range(10)]
            ], 0.0055, nseg=5, closed=True))

    # 2 catenary-draped crimson-velvet braided cords + brass end clasp ferrules
    for y0, y1 in ((-2.0, 0.0), (0.0, 2.0)):
        p0 = Vector((0.0, y0 + 0.095, 0.812))
        p1 = Vector((0.0, y1 - 0.095, 0.812))
        velvet_bms.append(braided_rope_bm(p0, p1, sag=0.205, r=0.020, steps=22, nseg=8, twists=9))
        # Brass ferrule clasps clamping cord ends and hooking to snap eyes
        for pa, sy_dir in ((p0, -1.0), (p1, 1.0)):
            xf_cl = Matrix.Translation(pa) @ Matrix.Rotation(math.radians(90.0 * sy_dir), 4, 'X')
            brass_bms.append(V.revolve_profile([
                (0.022, -0.022), (0.024, 0.002), (0.022, 0.022), (0.014, 0.036), (0.009, 0.048),
            ], nseg=12, xform=xf_cl))

    objs.append(V.finalize_mesh('lounge:velvet_stanchion_run:cast_iron', V.merge_bms(cast_bms), M['hallCastIron'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('lounge:velvet_stanchion_run:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('lounge:velvet_stanchion_run:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('lounge:velvet_stanchion_run:cords', V.merge_bms(velvet_bms), M['hallVelvet'], root, sharp_deg=55.0))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 3. lounge:valet_podium

def build_valet_podium(M):
    """0.78 m W x 0.56 m D x 1.18 m H sloped Maître d' / Valet podium grounded z = 0."""
    root = V.make_root('lounge:valet_podium')
    objs = []

    # Stepped verde-marble plinth (z = 0.00..0.115)
    verde_bms = [
        V.stepped_box([
            (0.68, 0.48, 0.000),
            (0.68, 0.48, 0.055),
            (0.63, 0.43, 0.088),
            (0.59, 0.39, 0.115),
        ]),
    ]

    # Sloped desk plane tilted 14 deg facing front -Y / +Z so open Guest Manifest reads gracefully on approach
    slope_deg = 14.0
    th = math.radians(slope_deg)
    desk_c = Vector((0.0, 0.0, 0.995))
    ex = Vector((1.0, 0.0, 0.0))
    ey = Vector((0.0, math.cos(th), math.sin(th)))
    nrm = Vector((0.0, -math.sin(th), math.cos(th)))
    xf_desk = V.face_matrix(desk_c, ex, ey, nrm)

    # Verde marble inlaid desk slab
    verde_bms.append(V.bevel_box(0.74, 0.52, 0.026, bev=0.005, center=(0, 0, 0.0), xform=xf_desk))

    # Dark walnut cabinet body (open recessed lower shelf at front + framed panels;
    # every sub-box is deliberately inset to avoid coplanar overlap / black corner normals)
    walnut_bms = [
        # Rear backing panel strictly behind the shelf/core (y in [0.095, 0.174])
        V.bevel_box(0.548, 0.079, 0.768, bev=0.006, center=(0.0, 0.1345, 0.505)),
        # Bottom shelf plinth box (z in [0.115, 0.235])
        V.bevel_box(0.560, 0.360, 0.120, bev=0.006, center=(0.0, 0.0, 0.175)),
        # Upper cabinet box (z in [0.495, 0.905])
        V.bevel_box(0.560, 0.360, 0.410, bev=0.007, center=(0.0, 0.0, 0.700)),
        # Inset alcove side cheeks strictly between bottom shelf & upper cabinet (no coplanar faces)
        V.bevel_box(0.072, 0.340, 0.256, bev=0.005, center=(-0.240, -0.004, 0.365)),
        V.bevel_box(0.072, 0.340, 0.256, bev=0.005, center=(0.240, -0.004, 0.365)),
        # Recessed front upper raised panel + side raised panels
        V.bevel_box(0.36, 0.022, 0.28, bev=0.006, center=(0.0, -0.184, 0.705)),
        V.bevel_box(0.020, 0.22, 0.58, bev=0.006, center=(-0.286, 0.0, 0.52)),
        V.bevel_box(0.020, 0.22, 0.58, bev=0.006, center=(0.286, 0.0, 0.52)),
        # Sloped cantilevered walnut desk tray framing the verde marble top
        V.bevel_box(0.78, 0.56, 0.056, bev=0.008, center=(0.0, 0.0, -0.024), xform=xf_desk),
    ]

    # Fluted brass corner colonnettes, base/capital moldings, book rail, service bell, inkwell trim, hood lamp
    brass_bms = [
        V.stepped_box([(0.60, 0.40, 0.115), (0.62, 0.42, 0.135), (0.58, 0.38, 0.160)]),
        V.stepped_box([(0.58, 0.38, 0.895), (0.64, 0.44, 0.925), (0.68, 0.46, 0.955)]),
        # Book-retaining rail along lower front edge of desk
        V.bevel_box(0.70, 0.018, 0.024, bev=0.004, center=(0.0, -0.248, 0.022), xform=xf_desk),
        # Brass perimeter desk banding
        V.make_frame_rect(0.785, 0.565, 0.016, 0.018, xf_desk @ Matrix.Translation((0.0, 0.0, -0.020))),
        # Brass drawer pull on rear attendant side
        V.bevel_box(0.11, 0.020, 0.018, bev=0.004, center=(0.0, 0.192, 0.785)),
    ]
    for sx in (-0.275, 0.275):
        for sy in (-0.175, 0.175):
            brass_bms.append(V.fluted_column(0.024, 0.022, 0.165, 0.895, n_flutes=8, flute_depth=0.0024, nz=3,
                                             xform=Matrix.Translation((sx, sy, 0.0))))
            brass_bms.append(V.uv_sphere_bm(0.015, seg=8, rings=4, zscale=0.65, center=(sx * 1.07, sy * 1.15, 0.060)))
    # Front panel gilt-brass frame molding
    gilt_bms = [
        V.make_frame_rect(0.39, 0.31, 0.016, 0.016, V.face_matrix((0.0, -0.184, 0.705), (1, 0, 0), (0, 0, 1), (0, -1, 0))),
        # Front upper medallion crest
        V.uv_sphere_bm(0.026, seg=10, rings=5, zscale=0.7,
                       xform=Matrix.Translation((0.0, -0.200, 0.705)) @ Matrix.Rotation(math.pi / 2.0, 4, 'X')),
    ]

    # Stacked luggage tags on open lower shelf alcove (z = 0.235)
    cream_bms = []
    for k in range(3):
        tx = -0.10 + k * 0.095
        rot = math.radians(-8 + k * 11)
        for j in range(4):
            cream_bms.append(V.bevel_box(0.068, 0.118, 0.010, bev=0.002,
                                         center=(tx, -0.02, 0.240 + j * 0.011),
                                         xform=Matrix.Rotation(rot, 4, 'Z')))
            brass_bms.append(V.uv_sphere_bm(0.007, seg=6, rings=3, zscale=0.5,
                                            center=(tx, -0.062, 0.245 + j * 0.011)))

    # Open leather Guest Manifest resting on center-left of sloped desk
    xf_book = xf_desk @ Matrix.Translation((-0.075, -0.015, 0.014)) @ Matrix.Rotation(math.radians(-4.0), 4, 'Z')
    ox_bms = [V.bevel_box(0.455, 0.315, 0.012, bev=0.003, center=(0, 0, 0.006), xform=xf_book)]
    cream_bms.append(V.bevel_box(0.428, 0.288, 0.016, bev=0.002, center=(0, 0, 0.016), xform=xf_book))
    ledger_bm = open_ledger_uv_bm(w=0.424, d=0.284, arch_h=0.012, xform=xf_book @ Matrix.Translation((0, 0, 0.025)))
    objs.append(V.finalize_mesh('lounge:valet_podium:ledger_page', ledger_bm, M['hallLedgerPage'], root,
                                sharp_deg=55.0, auto_uv=False, recalc_normals=False))

    # Turned brass service bell on front-right corner of desk
    xf_bell = xf_desk @ Matrix.Translation((0.265, -0.115, 0.013))
    brass_bms.append(V.revolve_profile([
        (0.044, 0.000), (0.044, 0.008), (0.040, 0.020), (0.030, 0.038), (0.014, 0.048), (0.006, 0.052),
    ], nseg=16, xform=xf_bell))
    gilt_bms.append(V.revolve_profile([(0.006, 0.050), (0.012, 0.058), (0.012, 0.064), (0.004, 0.066)], nseg=10, xform=xf_bell))

    # Fountain pen & crystal/brass inkwell on right rear of desk
    xf_ink = xf_desk @ Matrix.Translation((0.255, 0.095, 0.013))
    glass_bm = V.revolve_profile([(0.026, 0.000), (0.028, 0.028), (0.018, 0.038), (0.016, 0.048)], nseg=12, xform=xf_ink)
    brass_bms.append(V.revolve_profile([(0.020, 0.044), (0.022, 0.054), (0.012, 0.062)], nseg=12, xform=xf_ink))
    pen_p0 = xf_desk @ Vector((0.185, -0.020, 0.018))
    pen_p1 = xf_desk @ Vector((0.215, 0.145, 0.018))
    dark_bm = V.sweep_tube([pen_p0, pen_p1], [0.0045, 0.0065], nseg=8)
    brass_bms.append(V.sweep_tube([pen_p0, pen_p0.lerp(pen_p1, 0.18)], [0.0020, 0.0052], nseg=6))

    # Twin arched brass reading hood lamp rising along rear edge to exact z = 1.180 m
    opal_bms = []
    bulb_bms = []
    for sx in (-0.145, 0.145):
        p_b = xf_desk @ Vector((sx, 0.235, 0.014))
        brass_bms.append(V.revolve_profile([(0.020, -0.006), (0.022, 0.008), (0.014, 0.018)], nseg=10,
                                           xform=xf_desk @ Matrix.Translation((sx, 0.235, 0.014))))
        brass_bms.append(V.sweep_tube([
            p_b + Vector((0, 0, 0.008)),
            Vector((sx, 0.275, 1.130)),
            Vector((sx, 0.220, 1.174)),
            Vector((sx, 0.145, 1.158)),
            Vector((sx, 0.115, 1.132)),
        ], 0.0075, nseg=8, smooth_samples=4))
    tilt_h = Matrix.Translation((0.0, 0.112, 1.126)) @ Matrix.Rotation(math.radians(24.0), 4, 'X')
    brass_bms.append(V.revolve_profile([(0.032, -0.195), (0.034, 0.195)], nseg=14,
                                       xform=tilt_h @ Matrix.Rotation(math.pi / 2.0, 4, 'Y')))
    for sx in (-1.0, 1.0):
        brass_bms.append(V.uv_sphere_bm(0.013, seg=8, rings=4, xform=tilt_h @ Matrix.Translation((sx * 0.205, 0, 0))))
    opal_bms.append(V.sweep_tube([tilt_h @ Vector((-0.175, -0.012, -0.018)), tilt_h @ Vector((0.175, -0.012, -0.018))], 0.013, nseg=10))
    bulb_bms.append(V.sweep_tube([tilt_h @ Vector((-0.150, -0.012, -0.018)), tilt_h @ Vector((0.150, -0.012, -0.018))], 0.008, nseg=8))
    # Top finial hitting exact z = 1.180 m
    gilt_bms.append(V.uv_sphere_bm(0.010, seg=8, rings=4, center=(0.0, 0.220, 1.170)))

    objs.append(V.finalize_mesh('lounge:valet_podium:verde', V.merge_bms(verde_bms), M['hallVerde'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:walnut', V.merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=36.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:cream', V.merge_bms(cream_bms), M['hallFabricCream'], root, sharp_deg=45.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:ledger_cover', V.merge_bms(ox_bms), M['hallLeatherOxblood'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:glass', glass_bm, M['hallGlass'], root, sharp_deg=36.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:pen', dark_bm, M['hallLeatherDark'], root, sharp_deg=48.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:opal', V.merge_bms(opal_bms), M['hallOpal'], root, sharp_deg=55.0))
    objs.append(V.finalize_mesh('lounge:valet_podium:bulb', V.merge_bms(bulb_bms), M['hallBulb'], root, sharp_deg=60.0))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 4. lounge:valet_stand

def build_valet_stand(M):
    """0.96 m W x 0.54 m D x 1.72 m H brass & walnut valet luggage/coat stand grounded z = 0."""
    root = V.make_root('lounge:valet_stand')
    objs = []

    walnut_bms = []
    brass_bms = []
    gilt_bms = []
    dark_bms = []
    cream_bms = []
    cognac_bms = []
    green_bms = []
    burgundy_bms = []

    # 4 turned brass-saboted walnut feet (z = 0.00..0.15)
    for sx in (-0.41, 0.41):
        for sy in (-0.21, 0.21):
            xf_f = Matrix.Translation((sx, sy, 0.0))
            brass_bms.append(V.revolve_profile([(0.022, 0.000), (0.026, 0.045), (0.024, 0.056)], nseg=12, xform=xf_f))
            walnut_bms.append(V.revolve_profile([(0.024, 0.054), (0.036, 0.092), (0.028, 0.130), (0.034, 0.155)], nseg=12, xform=xf_f))

    # Slatted dark walnut luggage platform (0.96 x 0.54 outer via brass trim rail, z = 0.15..0.21)
    walnut_bms.append(V.make_frame_rect(0.92, 0.50, 0.055, 0.046, Matrix.Translation((0.0, 0.0, 0.175))))
    for k in range(5):
        sy = -0.175 + k * 0.0875
        walnut_bms.append(V.bevel_box(0.84, 0.056, 0.022, bev=0.004, center=(0.0, sy, 0.184)))
    brass_bms.append(V.make_frame_rect(0.96, 0.54, 0.028, 0.020, Matrix.Translation((0.0, 0.0, 0.175))))

    # Twin fluted brass side uprights + graceful arched coat-hanger bar (tops exact z = 1.720 m)
    for sx in (-0.42, 0.42):
        brass_bms.append(V.revolve_profile([(0.036, 0.200), (0.036, 0.228), (0.025, 0.252)], nseg=12,
                                           xform=Matrix.Translation((sx, 0.16, 0.0))))
        brass_bms.append(V.fluted_column(0.020, 0.017, 0.245, 1.48, n_flutes=8, flute_depth=0.0020, nz=4,
                                         xform=Matrix.Translation((sx, 0.16, 0.0))))
        brass_bms.append(V.revolve_profile([(0.017, 0.84), (0.028, 0.855), (0.028, 0.870), (0.017, 0.885)], nseg=12,
                                           xform=Matrix.Translation((sx, 0.16, 0.0))))
        gilt_bms.append(V.uv_sphere_bm(0.026, seg=10, rings=6, center=(sx, 0.16, 1.505)))
    # Sweeping arched coat-hanger rail joining both uprights + sculpted wood shoulder hanger inside coat
    arch_pts = [
        (-0.42, 0.16, 1.48), (-0.40, 0.16, 1.58), (-0.28, 0.16, 1.665),
        (0.0, 0.16, 1.705), (0.28, 0.16, 1.665), (0.40, 0.16, 1.58), (0.42, 0.16, 1.48),
    ]
    brass_bms.append(V.sweep_tube(arch_pts, 0.015, nseg=8, smooth_samples=4))
    gilt_bms.append(V.revolve_profile([(0.016, 1.695), (0.024, 1.708), (0.010, 1.720)], nseg=10,
                                      xform=Matrix.Translation((0.0, 0.16, 0.0))))

    # Curved wooden shoulder hanger with visible brass hook looping over the arched coat rail
    cx_c, cy_c = -0.08, 0.16
    brass_bms.append(V.sweep_tube([
        Vector((cx_c, cy_c - 0.020, 1.712)),
        Vector((cx_c, cy_c, 1.728)),
        Vector((cx_c, cy_c + 0.022, 1.706)),
        Vector((cx_c, cy_c, 1.674)),
        Vector((cx_c, cy_c, 1.635)),
    ], 0.0045, nseg=6, smooth_samples=3))
    walnut_bms.append(V.sweep_tube([
        Vector((cx_c - 0.215, cy_c, 1.568)),
        Vector((cx_c - 0.110, cy_c, 1.622)),
        Vector((cx_c, cy_c, 1.640)),
        Vector((cx_c + 0.110, cy_c, 1.622)),
        Vector((cx_c + 0.215, cy_c, 1.568)),
    ], [0.011, 0.014, 0.016, 0.014, 0.011], nseg=7, smooth_samples=3))

    # Tailored 1910s double-breasted matte charcoal wool overcoat
    wool_bms = []
    coat_bm = bmesh.new()
    c_rings = []
    nz_c, ns_c = 12, 22
    for i in range(nz_c):
        t = i / (nz_c - 1)  # 0=collar base at z=1.615, 1=hem at z=0.76
        z_nom = 1.615 - t * 0.855
        # Defined structured shoulders -> subtle waist taper -> graceful A-line hem flare
        if t < 0.16:
            u = t / 0.16
            rx = 0.088 + 0.132 * (u ** 0.65)
            ry = 0.056 + 0.048 * (u ** 0.70)
        else:
            waist = math.exp(-(((t - 0.44) / 0.20) ** 2))
            flare = max(0.0, (t - 0.48) / 0.52) ** 1.35
            rx = 0.220 - 0.028 * waist + 0.052 * flare
            ry = 0.104 - 0.010 * waist + 0.036 * flare
        row = []
        for j in range(ns_c):
            a = 2 * math.pi * j / ns_c
            ca, sa = math.cos(a), math.sin(a)
            # Soft vertical drapery folds increasing toward the hem
            pleat = (0.017 * math.sin(3 * a + 0.4 + t * 0.4) + 0.011 * math.cos(5 * a - 0.2)) * (t ** 1.25)
            # Subtle front V-opening chest placket indentation facing -Y
            v_open = 0.018 * math.exp(-((ca / 0.22) ** 2)) * (1.0 - V.smoothstep(0.0, 0.34, t)) if sa < -0.55 else 0.0
            center_seam = 0.008 * math.exp(-((ca / 0.08) ** 2)) * V.smoothstep(0.28, 0.42, t) if sa < -0.65 else 0.0
            hem_wave = (0.020 * math.sin(2 * a + 0.45) + 0.009 * math.cos(4 * a)) * (t ** 2.3)
            row.append(Vector((
                cx_c + (rx + pleat) * ca,
                cy_c + (ry + pleat * 0.72) * sa + v_open + center_seam,
                z_nom + hem_wave,
            )))
        c_rings.append(row)
    V.loft_rings(coat_bm, c_rings, cap_bot=True, cap_top=True)
    wool_bms.append(coat_bm)

    # Upturned folded tailored collar wrapping behind & beside the neck
    col_pts = [
        Vector((cx_c - 0.082, cy_c - 0.044, 1.592)),
        Vector((cx_c - 0.092, cy_c + 0.018, 1.622)),
        Vector((cx_c, cy_c + 0.068, 1.640)),
        Vector((cx_c + 0.092, cy_c + 0.018, 1.622)),
        Vector((cx_c + 0.082, cy_c - 0.044, 1.592)),
    ]
    wool_bms.append(V.sweep_tube(col_pts, 0.022, nseg=8, smooth_samples=3))
    # Twin crisp V-cut notched lapels framing front opening
    for side in (-1.0, 1.0):
        wool_bms.append(V.bevel_box(
            0.072, 0.026, 0.215, bev=0.008,
            center=(cx_c + side * 0.064, cy_c - 0.092, 1.468),
            xform=Matrix.Translation((cx_c + side * 0.064, cy_c - 0.092, 1.468))
            @ Matrix.Rotation(side * 0.24, 4, 'Y')
            @ Matrix.Rotation(-0.14, 4, 'X')
            @ Matrix.Translation((-(cx_c + side * 0.064), -(cy_c - 0.092), -1.468)),
        ))
    # Crisp front double-breasted overlap placket + 3 pairs of subtle brass buttons
    wool_bms.append(V.bevel_box(0.056, 0.018, 0.42, bev=0.005, center=(cx_c + 0.010, cy_c - 0.106, 1.155)))
    for bz in (1.305, 1.185, 1.065):
        for bx_off in (-0.036, 0.042):
            brass_bms.append(V.revolve_profile(
                [(0.010, -0.003), (0.010, 0.003)], nseg=8,
                xform=Matrix.Translation((cx_c + bx_off, cy_c - 0.118, bz)) @ Matrix.Rotation(math.pi / 2.0, 4, 'X'),
            ))

    # Naturally separated tapered sleeves tucked cleanly into torso shoulders with turned cuffs
    for side in (-1.0, 1.0):
        wool_bms.append(V.sweep_tube([
            Vector((cx_c + side * 0.168, cy_c + 0.004, 1.540)),
            Vector((cx_c + side * 0.244, cy_c - 0.008, 1.385)),
            Vector((cx_c + side * 0.252, cy_c - 0.024, 1.165)),
            Vector((cx_c + side * 0.232, cy_c - 0.036, 0.945)),
        ], [0.052, 0.045, 0.037, 0.032], nseg=10, smooth_samples=3))
        # Turned wool cuff band at sleeve end
        wool_bms.append(V.sweep_tube([
            Vector((cx_c + side * 0.238, cy_c - 0.034, 0.975)),
            Vector((cx_c + side * 0.234, cy_c - 0.038, 0.928)),
        ], [0.038, 0.037], nseg=10))

    # Flat ribbon-swept cream silk scarf wrapped organically around collar with asymmetric crossover & fringe
    def scarf_ribbon(pts, width=0.068, thick=0.012):
        bm_s = bmesh.new()
        rings_s = []
        m_s = len(pts)
        for i, p in enumerate(pts):
            pv = Vector(p)
            t_vec = (Vector(pts[1]) - Vector(pts[0])) if i == 0 else ((Vector(pts[-1]) - Vector(pts[-2])) if i == m_s - 1 else (Vector(pts[i + 1]) - Vector(pts[i - 1])))
            t_vec.normalize()
            ref = Vector((0, 1, 0)) if abs(t_vec.y) < 0.7 else Vector((0, 0, 1))
            w_dir = t_vec.cross(ref).normalized()
            th_dir = w_dir.cross(t_vec).normalized()
            hw, ht = width * 0.5, thick * 0.5
            rings_s.append([
                pv - w_dir * hw - th_dir * ht,
                pv + w_dir * hw - th_dir * ht,
                pv + w_dir * hw + th_dir * ht,
                pv - w_dir * hw + th_dir * ht,
            ])
        V.loft_rings(bm_s, rings_s, cap_bot=True, cap_top=True)
        return bm_s

    scarf_main = [
        (cx_c - 0.032, cy_c - 0.118, 1.245),
        (cx_c - 0.048, cy_c - 0.122, 1.375),
        (cx_c - 0.068, cy_c - 0.108, 1.505),
        (cx_c - 0.066, cy_c - 0.040, 1.608),
        (cx_c, cy_c + 0.064, 1.630),
        (cx_c + 0.072, cy_c - 0.038, 1.605),
        (cx_c + 0.042, cy_c - 0.114, 1.498),
        (cx_c - 0.008, cy_c - 0.128, 1.395),
        (cx_c + 0.018, cy_c - 0.130, 1.292),
    ]
    cream_bms.append(scarf_ribbon(scarf_main, width=0.068, thick=0.012))
    # Soft hanging fringe tassel threads at both scarf ends
    for fx, fy, fz in ((cx_c - 0.032, cy_c - 0.118, 1.242), (cx_c + 0.018, cy_c - 0.130, 1.289)):
        for k in range(5):
            fo = -0.024 + k * 0.012
            cream_bms.append(V.sweep_tube([
                Vector((fx + fo, fy, fz)),
                Vector((fx + fo * 1.1, fy - 0.004, fz - 0.042)),
            ], 0.0032, nseg=5))

    # Vintage Gladstone leather bag + round green hatbox strapped cleanly onto slatted walnut platform (z = 0.195)
    z_plat = 0.195
    xf_glad = Matrix.Translation((-0.14, -0.03, z_plat)) @ Matrix.Rotation(math.radians(7.0), 4, 'Z')
    # Tapered rounded Gladstone profile lofted bottom-to-top
    g_tiers = [
        (0.46, 0.24, 0.00),
        (0.48, 0.26, 0.07),
        (0.46, 0.23, 0.18),
        (0.40, 0.12, 0.28),
        (0.38, 0.07, 0.31),
    ]
    g_rings = [[xf_glad @ Vector((x, y, z)) for x, y in V.rrect_pts(w / 2.0, d / 2.0, 0.024, n=2)] for w, d, z in g_tiers]
    gbm = bmesh.new()
    V.loft_rings(gbm, g_rings, cap_bot=True, cap_top=True)
    cognac_bms.append(gbm)
    # Hinged brass mouth frame, straps & arched handle
    brass_bms.append(V.bevel_box(0.39, 0.042, 0.022, bev=0.004, center=(0, 0, 0.312), xform=xf_glad))
    dark_bms.append(V.sweep_tube([
        xf_glad @ Vector(p) for p in [(-0.085, 0, 0.315), (-0.068, 0, 0.375), (0, 0, 0.385), (0.068, 0, 0.375), (0.085, 0, 0.315)]
    ], 0.012, nseg=6, smooth_samples=3))
    for sx in (-0.13, 0.13):
        dark_bms.append(V.sweep_tube([
            xf_glad @ Vector(p) for p in [(sx, -0.128, 0.01), (sx, -0.132, 0.16), (sx, -0.050, 0.315), (sx, 0.050, 0.315), (sx, 0.132, 0.16), (sx, 0.128, 0.01)]
        ], 0.010, nseg=5))
        brass_bms.append(V.bevel_box(0.028, 0.012, 0.028, bev=0.002, center=(sx, -0.136, 0.15), xform=xf_glad))

    # Round green leather hatbox beside Gladstone bag
    xf_hb = Matrix.Translation((0.21, -0.03, z_plat)) @ Matrix.Rotation(math.radians(-18.0), 4, 'Z')
    hb_b, hb_br, hb_d = V.hatbox_parts(xf_hb, r=0.140, h=0.205)
    green_bms.extend(hb_b)
    brass_bms.extend(hb_br)
    dark_bms.extend(hb_d)

    # Brass umbrella ring mounted on right upright + drip tray + 2 furled umbrellas
    ux, uy = 0.405, -0.06
    brass_bms.append(V.sweep_tube([(0.42, 0.16, 0.58), (ux, uy + 0.075, 0.58)], 0.008, nseg=6))
    brass_bms.append(V.sweep_tube([
        (ux + 0.080 * math.cos(2 * math.pi * k / 16), uy + 0.080 * math.sin(2 * math.pi * k / 16), 0.58)
        for k in range(16)
    ], 0.009, nseg=6, closed=True))
    brass_bms.append(V.revolve_profile([(0.078, 0.195), (0.086, 0.218), (0.076, 0.218), (0.072, 0.202)], nseg=16,
                                       xform=Matrix.Translation((ux, uy, 0.0))))
    # Umbrella 1 (charcoal dark) & Umbrella 2 (burgundy)
    for (ox, oy, lean_x, lean_y, target_list) in (
        (-0.022, 0.010, -0.02, -0.02, dark_bms),
        (0.024, -0.018, 0.03, 0.02, burgundy_bms),
    ):
        u0 = Vector((ux + ox, uy + oy, 0.210))
        u1 = Vector((ux + ox + lean_x * 0.6, uy + oy + lean_y * 0.6, 0.68))
        u2 = Vector((ux + ox + lean_x, uy + oy + lean_y, 0.80))
        target_list.append(V.sweep_tube([u0, u1, u2], [0.006, 0.024, 0.016], nseg=8))
        brass_bms.append(V.sweep_tube([u0, u0 + Vector((0, 0, 0.045))], [0.005, 0.009], nseg=6))
        walnut_bms.append(V.sweep_tube([
            u2, u2 + Vector((0, 0, 0.07)), u2 + Vector((0.028, 0, 0.105)),
            u2 + Vector((0.062, 0, 0.095)), u2 + Vector((0.065, 0, 0.060)),
        ], 0.010, nseg=6, smooth_samples=3))

    objs.append(V.finalize_mesh('lounge:valet_stand:walnut', V.merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('lounge:valet_stand:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('lounge:valet_stand:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('lounge:valet_stand:overcoat', V.merge_bms(wool_bms), M['hallWoolCharcoal'], root, sharp_deg=54.0))
    objs.append(V.finalize_mesh('lounge:valet_stand:dark', V.merge_bms(dark_bms), M['hallLeatherDark'], root, sharp_deg=46.0))
    objs.append(V.finalize_mesh('lounge:valet_stand:cream', V.merge_bms(cream_bms), M['hallFabricCream'], root, sharp_deg=48.0))
    objs.append(V.finalize_mesh('lounge:valet_stand:gladstone', V.merge_bms(cognac_bms), M['hallLeatherCognac'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('lounge:valet_stand:hatbox', V.merge_bms(green_bms), M['hallLeatherGreen'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('lounge:valet_stand:burgundy', V.merge_bms(burgundy_bms), M['hallFabricBurgundy'], root, sharp_deg=48.0))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 2x2 Cycles contact sheet

def render_contact_sheet(parts, sheet_path, samples=28):
    os.makedirs(os.path.dirname(sheet_path), exist_ok=True)
    all_roots = [r for r, _ in parts.values()]

    def show_only(target):
        for r in all_roots:
            vis = (r == target)
            r.hide_render = not vis
            for ch in r.children:
                ch.hide_render = not vis

    C.setup_cycles(samples=samples, w=680, h=510)
    bpy.context.scene.cycles.device = 'CPU'
    C.set_world((0.28, 0.24, 0.20), strength=0.75)
    cyc = C.add_cyclorama(color=(0.48, 0.44, 0.39), back=7.5, radius=4.5, width=36.0, height=16.0, front=22.0, rough=0.82)
    C.add_area('key', (4.2, -5.8, 5.2), (0.0, 0.0, 0.8), 3.6, 1300.0, color=(1.0, 0.90, 0.76))
    C.add_area('fill', (-4.6, -4.0, 3.2), (0.0, 0.0, 0.7), 4.0, 480.0, color=(0.76, 0.85, 1.0))
    C.add_area('rim', (-1.5, 5.5, 4.4), (0.0, 0.0, 0.9), 3.2, 740.0, color=(1.0, 0.86, 0.66))

    views = [
        (parts['lounge:marquee_sign'][0], (1.2, -4.6, 0.45), (0.0, -0.1, 0.31), 38.0),
        (parts['lounge:velvet_stanchion_run'][0], (3.4, -3.6, 1.35), (0.0, 0.0, 0.56), 34.0),
        (parts['lounge:valet_podium'][0], (0.85, -2.05, 1.25), (0.0, 0.0, 0.65), 42.0),
        (parts['lounge:valet_stand'][0], (1.25, -2.85, 1.32), (0.0, 0.05, 0.88), 42.0),
    ]
    cam = C.add_camera((0, -4, 1.5), (0, 0, 0.7), 40.0)
    tmp_files = []
    for idx, (target, cloc, ctgt, lens) in enumerate(views):
        show_only(target)
        cam.location = Vector(cloc)
        cam.data.lens = lens
        C.look_at(cam, ctgt)
        tp = sheet_path + f'.tile{idx}.png'
        C.render_still(tp)
        tmp_files.append(tp)

    # Composite 2x2 contact sheet using Blender's built-in image pixel arrays (zero extra deps)
    imgs = [bpy.data.images.load(p, check_existing=False) for p in tmp_files]
    tw, th = imgs[0].size[0], imgs[0].size[1]
    sheet = bpy.data.images.new('_sheet', width=tw * 2, height=th * 2, alpha=False)
    out_buf = [0.0] * (tw * 2 * th * 2 * 4)
    # Row 1 (top in Blender bottom-up): tile0, tile1; Row 0 (bottom): tile2, tile3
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
    cyc.hide_render = True
    C.log(f'contact sheet {sheet_path}')


# ------------------------------------------------------------------ main

def main():
    out = os.path.abspath(C.arg_value('--out', os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..', '..', '..', 'public', 'hall'))))
    os.makedirs(out, exist_ok=True)
    sheet_path = C.arg_value('--sheet', None)
    samples = int(C.arg_value('--samples', '28'))

    C.reset_scene()
    M = make_materials()

    parts = {
        'lounge:marquee_sign': build_marquee_sign(M),
        'lounge:velvet_stanchion_run': build_velvet_stanchion_run(M),
        'lounge:valet_podium': build_valet_podium(M),
        'lounge:valet_stand': build_valet_stand(M),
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

    glb = os.path.join(out, 'lounge_threshold.glb')
    C.remove_outputs(out, ['lounge_threshold.glb'])
    C.export_glb(glb, allobjs, vertex_colors=False, images=False)
    if not os.path.isfile(glb):
        raise SystemExit('lounge_threshold.glb missing')

    if sheet_path:
        render_contact_sheet(parts, os.path.abspath(sheet_path), samples=samples)

    C.log('lounge_threshold done')


if __name__ == '__main__':
    main()
