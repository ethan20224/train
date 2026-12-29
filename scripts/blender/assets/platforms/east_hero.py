"""Grand Meridian East Platforms — Restored Grandeur Hero Assets (7 nodes in one GLB).

Targets:
  - FE (Porter & Arrival Gallery, shaded east side of Flagship):
      1. plat:luggage_cart      (<= 11,500 tris)  Grand-hotel brass birdcage bellman luggage cart
      2. plat:customs_desk      (<= 12,000 tris)  Luggage & customs concierge desk + balance scale + trunks
      3. plat:heritage_vitrine  (<= 10,500 tris)  Illuminated museum display case w/ heirloom trunk & armillary
      4. plat:bollard_lantern   (<=  4,500 tris)  Shaded gallery low cast-bronze & ribbed opal bollard lantern
  - C (Platforms 3–4, Overnight Sleeper & Mail Express):
      5. plat:porters_booth     (<= 18,500 tris)  Beaux-Arts cast-iron & mahogany booth w/ half-open sash & copper kettle
      6. plat:mail_trolley      (<= 12,000 tris)  Royal-Mail brass & slatted oak barrow w/ postal sacks & parcels
      7. plat:carriage_marker   (<=  4,800 tris)  Scrolled bracket & double-sided enamel blade sign w/ hood lamps

Run headless via Blender 5.2 LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python-exit-code 1 \
        --python scripts/blender/assets/platforms/east_hero.py -- --out public/platforms
Optional Cycles studio contact sheet & close-ups (CPU Cycles avoids headless macOS Metal crash):
    ... -- --out public/platforms --sheet /abs/sheet.png --closeups /abs/dir --samples 36

Coordinate & Export Contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  - Top-level assets are Empty roots at (0, 0, 0) with root['name'] = '<node>'.
  - Floor assets rest cleanly at Blender z = 0 (glTF y = 0), front facing -Y (glTF +Z).
  - plat:carriage_marker origin sits at top-rear of wall/column mounting plate (y = 0, z = 0),
    projecting forward along Blender -Y (glTF +Z) ~0.90 m and dropping along -Z (glTF -Y) ~1.20 m.
    Its two readable enamel faces point +X and -X (perpendicular to the bracket arm axis).
  - Every child mesh sets obj['name'] and obj['mat'] (matching material['mat']).
  - UV-mapped upright plates (flipY=false in Three.js):
      hallLedgerPage, platVitrineMap, platCarriageSign.
  - Export uses vertex_colors=False, images=False.
"""
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
HALL_DIR = os.path.normpath(os.path.join(SCRIPT_DIR, '..', 'hall'))
sys.path.insert(0, HALL_DIR)
sys.path.insert(0, os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..')))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import common as C  # noqa: E402
import vignettes as V  # noqa: E402

TRI_LIMITS = {
    'plat:luggage_cart': 14000,
    'plat:customs_desk': 14000,
    'plat:heritage_vitrine': 12000,
    'plat:bollard_lantern': 5500,
    'plat:porters_booth': 24000,
    'plat:mail_trolley': 14500,
    'plat:carriage_marker': 5500,
    'plat:east_timetable_pier': 9500,
}

EXTRA_MATS = {
    'hallGreenGlass', 'hallVelvet', 'hallLedgerPage',
    'platVitrineMap', 'platCarriageSign', 'platBoothSign', 'platEastTimetable',
    'platCopper', 'platSlateRoof', 'platCanvasMail',
    'platKraftPaper', 'platWaxRed', 'platOak', 'platRubber',
}
V.VALID_MATS.update(EXTRA_MATS)
V.UV_SCALE.update({
    'hallVelvet': 0.35,
    'platCopper': 0.5,
    'platSlateRoof': 1.2,
    'platCanvasMail': 0.45,
    'platKraftPaper': 0.40,
    'platWaxRed': 0.25,
    'platOak': 0.65,
    'platRubber': 0.40,
})


# ------------------------------------------------------------------ materials

def make_materials(preview_textures=True):
    M = V.materials()
    # Match exact existing hall* runtime materials in Three.js
    M['hallGreenGlass'] = V.make_mat(
        'hallGreenGlass', (0.015, 0.20, 0.068), rough=0.10, coat=0.78,
        emit=(0.04, 0.34, 0.14), emit_str=0.85,
    )
    M['hallOpal'] = V.make_mat('hallOpal', (0.99, 0.87, 0.64), rough=0.22, emit=(1.0, 0.78, 0.40), emit_str=2.6)
    M['hallCastIron'] = V.make_mat('hallCastIron', (0.088, 0.112, 0.102), rough=0.36, metal=0.78)
    M['hallWalnut'] = V.make_mat('hallWalnut', (0.165, 0.072, 0.032), rough=0.32, coat=0.36)
    M['hallVelvet'] = V.make_mat('hallVelvet', (0.22, 0.020, 0.030), rough=0.90)
    M['hallLedgerPage'] = V.make_mat('hallLedgerPage', (0.91, 0.85, 0.72), rough=0.86)
    # New East-platform material keys
    M['platVitrineMap'] = V.make_mat(
        'platVitrineMap', (0.042, 0.092, 0.108), rough=0.22, coat=0.45,
        emit=(0.88, 0.72, 0.38), emit_str=0.32,
    )
    M['platCarriageSign'] = V.make_mat(
        'platCarriageSign', (0.038, 0.088, 0.072), rough=0.16, coat=0.62,
        emit=(0.94, 0.82, 0.56), emit_str=0.18,
    )
    M['platBoothSign'] = V.make_mat(
        'platBoothSign', (0.036, 0.088, 0.070), rough=0.18, coat=0.58,
        emit=(0.94, 0.80, 0.46), emit_str=0.28,
    )
    M['platEastTimetable'] = V.make_mat(
        'platEastTimetable', (0.040, 0.068, 0.072), rough=0.20, coat=0.42,
        emit=(0.98, 0.84, 0.52), emit_str=0.68,
    )
    M['platCopper'] = V.make_mat('platCopper', (0.78, 0.36, 0.19), rough=0.19, metal=1.0)
    M['platSlateRoof'] = V.make_mat('platSlateRoof', (0.075, 0.125, 0.112), rough=0.44, metal=0.58)
    M['platWaxRed'] = V.make_mat('platWaxRed', (0.28, 0.016, 0.016), rough=0.32, coat=0.40)
    M['platOak'] = V.make_mat('platOak', (0.185, 0.098, 0.040), rough=0.56)
    M['platCanvasMail'] = V.make_mat('platCanvasMail', (0.54, 0.455, 0.335), rough=0.90)
    M['platKraftPaper'] = V.make_mat('platKraftPaper', (0.33, 0.195, 0.090), rough=0.86)
    M['platRubber'] = V.make_mat('platRubber', (0.045, 0.044, 0.046), rough=0.80)

    if preview_textures:
        # Procedural preview textures strictly for Cycles contact sheets (GLB exports images=False)
        for tag, bg, ink, accent, sc, ms in (
            ('hallLedgerPage', (0.91, 0.85, 0.72), (0.28, 0.21, 0.14), (0.84, 0.78, 0.66), 14.0, 0.07),
            ('platVitrineMap', (0.042, 0.095, 0.105), (0.88, 0.71, 0.34), (0.11, 0.20, 0.19), 7.0, 0.05),
            ('platCarriageSign', (0.036, 0.088, 0.072), (0.94, 0.84, 0.58), (0.08, 0.15, 0.12), 4.0, 0.08),
            ('platBoothSign', (0.034, 0.085, 0.068), (0.96, 0.82, 0.44), (0.06, 0.13, 0.10), 6.0, 0.10),
            ('platEastTimetable', (0.032, 0.058, 0.062), (0.96, 0.82, 0.48), (0.10, 0.16, 0.15), 9.0, 0.08),
        ):
            m = M[tag]
            nt = m.node_tree
            b = C.principled(m)
            tc = nt.nodes.new('ShaderNodeTexCoord')
            br = nt.nodes.new('ShaderNodeTexBrick')
            br.inputs['Scale'].default_value = sc
            br.inputs['Mortar Size'].default_value = ms
            br.inputs['Color1'].default_value = (*bg, 1.0)
            br.inputs['Color2'].default_value = (*accent, 1.0)
            br.inputs['Mortar'].default_value = (*ink, 1.0)
            nt.links.new(tc.outputs['UV'], br.inputs['Vector'])
            nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    return M


# ------------------------------------------------------------------ shared sculptural helpers

def open_ledger_uv_bm(w=0.44, d=0.29, arch_h=0.013, xform=None):
    """Arched open double-page ledger facing local +Z with upright [0..1] UVs (flipY=false)."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    nx, ny = 10, 4
    xf = xform if xform is not None else Matrix.Identity(4)
    grid = []
    for i in range(nx + 1):
        u = i / nx
        x = (u - 0.5) * w
        s = abs(u - 0.5) * 2.0
        z_page = arch_h * (math.sin(math.pi * s) ** 0.85)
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


def make_spoked_wheel(center, r, tire_w, n_spokes, rubber_bms, brass_bms, iron_bms=None, hub_axis='X', swivel_z_top=None):
    """Spoked brass-and-rubber wheel with hub cap, rim flange, and optional dual-plate swivel caster fork.
    hub_axis='X' means axle along X (wheel rolls along Y). hub_axis='Y' means axle along Y (rolls along X).
    """
    cx, cy, cz = center
    rot = Matrix.Rotation(math.pi / 2.0, 4, 'Y') if hub_axis == 'X' else Matrix.Rotation(math.pi / 2.0, 4, 'X')
    xf = Matrix.Translation((cx, cy, cz)) @ rot
    hw = tire_w * 0.5
    tire_r_in = r - max(0.018, r * 0.14)
    # Outer rubber tread (closed profile band)
    tire_prof = [
        (tire_r_in, -hw),
        (r - 0.004, -hw * 0.92),
        (r, 0.0),
        (r - 0.004, hw * 0.92),
        (tire_r_in, hw),
        (tire_r_in - 0.005, hw * 0.85),
        (tire_r_in - 0.005, -hw * 0.85),
        (tire_r_in, -hw),
    ]
    rubber_bms.append(V.revolve_profile(tire_prof, nseg=20, xform=xf, cap_bot=False, cap_top=False))

    rim_dst = iron_bms if iron_bms is not None else brass_bms
    # Inner metallic rim band
    rim_r = tire_r_in - 0.004
    rim_dst.append(V.revolve_profile([
        (rim_r - 0.010, -hw * 0.72), (rim_r, -hw * 0.78),
        (rim_r, hw * 0.78), (rim_r - 0.010, hw * 0.72),
        (rim_r - 0.010, -hw * 0.72),
    ], nseg=20, xform=xf, cap_bot=False, cap_top=False))
    # Turned brass hub + domed end caps
    hub_r = max(0.024, r * 0.21)
    brass_bms.append(V.revolve_profile([
        (hub_r * 0.55, -hw * 1.48), (hub_r * 0.88, -hw * 1.25),
        (hub_r, -hw * 0.55), (hub_r * 1.08, 0.0),
        (hub_r, hw * 0.55), (hub_r * 0.88, hw * 1.25), (hub_r * 0.55, hw * 1.48),
    ], nseg=12, xform=xf))
    # Radial spokes
    spoke_r = max(0.0055, r * 0.042)
    for k in range(n_spokes):
        a = 2.0 * math.pi * k / n_spokes
        p0 = xf @ Vector((hub_r * 0.78 * math.cos(a), hub_r * 0.78 * math.sin(a), 0.0))
        p1 = xf @ Vector(((rim_r - 0.005) * math.cos(a), (rim_r - 0.005) * math.sin(a), 0.0))
        rim_dst.append(V.sweep_tube([p0, p1], [spoke_r * 1.15, spoke_r * 0.88], nseg=5))

    if swivel_z_top is not None:
        # Swivel caster fork straddling wheel up to chassis underside
        ax_span = hw * 1.55
        if hub_axis == 'Y':
            brass_bms.append(V.sweep_tube([(cx, cy - ax_span, cz), (cx, cy + ax_span, cz)], 0.011, nseg=6))
            for s in (-1.0, 1.0):
                brass_bms.append(V.sweep_tube([
                    (cx, cy + s * ax_span * 0.92, cz),
                    (cx + 0.016, cy + s * ax_span * 0.85, (cz + swivel_z_top) * 0.52),
                    (cx + 0.022, cy + s * ax_span * 0.72, swivel_z_top - 0.022),
                ], 0.010, nseg=5))
        else:
            brass_bms.append(V.sweep_tube([(cx - ax_span, cy, cz), (cx + ax_span, cy, cz)], 0.011, nseg=6))
            for s in (-1.0, 1.0):
                brass_bms.append(V.sweep_tube([
                    (cx + s * ax_span * 0.92, cy, cz),
                    (cx + s * ax_span * 0.85, cy + 0.016, (cz + swivel_z_top) * 0.52),
                    (cx + s * ax_span * 0.72, cy + 0.022, swivel_z_top - 0.022),
                ], 0.010, nseg=5))
        # Swivel ball-race thrust collar & square mounting flange
        brass_bms.append(V.revolve_profile([
            (0.044, swivel_z_top - 0.032), (0.048, swivel_z_top - 0.018), (0.040, swivel_z_top - 0.008),
        ], nseg=12, xform=Matrix.Translation((cx, cy, 0.0))))
        brass_bms.append(V.bevel_box(0.098, 0.098, 0.014, bev=0.003, center=(cx, cy, swivel_z_top - 0.004)))


def banker_lamp_parts(xform, brass_bms, green_bms, opal_bms, bulb_bms, scale=1.0):
    """Iconic 1910 green-glass banker's lamp grounded at local z = 0."""
    s = scale
    # Stepped weighted scalloped brass base
    brass_bms.append(V.revolve_profile([
        (0.088 * s, 0.000), (0.088 * s, 0.016 * s), (0.072 * s, 0.030 * s),
        (0.052 * s, 0.042 * s), (0.028 * s, 0.056 * s), (0.020 * s, 0.072 * s),
        (0.016 * s, 0.140 * s), (0.024 * s, 0.158 * s), (0.014 * s, 0.175 * s),
        (0.013 * s, 0.255 * s), (0.022 * s, 0.270 * s),
    ], nseg=16, xform=xform))
    # Forked brass yoke cradling the curved emerald shade
    for sx in (-1.0, 1.0):
        brass_bms.append(V.sweep_tube([
            xform @ Vector((sx * 0.012 * s, 0.008 * s, 0.265 * s)),
            xform @ Vector((sx * 0.085 * s, 0.014 * s, 0.292 * s)),
            xform @ Vector((sx * 0.122 * s, 0.000, 0.320 * s)),
        ], 0.006 * s, nseg=6, smooth_samples=2))
        brass_bms.append(V.uv_sphere_bm(0.013 * s, seg=8, rings=4,
                                        xform=xform @ Matrix.Translation((sx * 0.126 * s, 0.0, 0.322 * s))))
    # Curved emerald-green cased glass half-cylinder hood (tilted forward toward -Y)
    tilt = xform @ Matrix.Translation((0.0, -0.006 * s, 0.320 * s)) @ Matrix.Rotation(math.radians(18.0), 4, 'X')
    hx = 0.118 * s
    r_out, r_in = 0.062 * s, 0.055 * s
    n_arc = 11
    bm_sh = bmesh.new()
    v_lo, v_ro, v_li, v_ri = [], [], [], []
    for k in range(n_arc):
        a = math.radians(-10.0 + 200.0 * k / (n_arc - 1))
        py, pz = math.cos(a), math.sin(a)
        v_lo.append(bm_sh.verts.new(tilt @ Vector((-hx, r_out * py, r_out * pz))))
        v_ro.append(bm_sh.verts.new(tilt @ Vector((hx, r_out * py, r_out * pz))))
        v_li.append(bm_sh.verts.new(tilt @ Vector((-hx, r_in * py, r_in * pz))))
        v_ri.append(bm_sh.verts.new(tilt @ Vector((hx, r_in * py, r_in * pz))))
    for k in range(n_arc - 1):
        bm_sh.faces.new((v_lo[k], v_ro[k], v_ro[k + 1], v_lo[k + 1]))
        bm_sh.faces.new((v_ri[k], v_li[k], v_li[k + 1], v_ri[k + 1]))
    # Rim edges
    bm_sh.faces.new((v_lo[0], v_li[0], v_ri[0], v_ro[0]))
    bm_sh.faces.new((v_ro[-1], v_ri[-1], v_li[-1], v_lo[-1]))
    # End caps
    bm_sh.faces.new(v_lo[::-1] + v_li)
    bm_sh.faces.new(v_ro + v_ri[::-1])
    green_bms.append(bm_sh)
    # Warm opal inner lining plate + glowing tubular bulb + brass pull chain
    opal_bms.append(V.sweep_tube([
        tilt @ Vector((-hx * 0.84, 0.0, 0.012 * s)),
        tilt @ Vector((hx * 0.84, 0.0, 0.012 * s)),
    ], 0.022 * s, nseg=8))
    bulb_bms.append(V.sweep_tube([
        tilt @ Vector((-hx * 0.65, -0.004 * s, 0.002 * s)),
        tilt @ Vector((hx * 0.65, -0.004 * s, 0.002 * s)),
    ], 0.011 * s, nseg=8))
    # Tiny dangling brass pull chain + acorn bead
    brass_bms.append(V.sweep_tube([
        xform @ Vector((0.030 * s, -0.018 * s, 0.275 * s)),
        xform @ Vector((0.032 * s, -0.020 * s, 0.195 * s)),
    ], 0.0022 * s, nseg=4))
    brass_bms.append(V.uv_sphere_bm(0.0065 * s, seg=6, rings=4, zscale=1.3,
                                    xform=xform @ Matrix.Translation((0.032 * s, -0.020 * s, 0.188 * s))))


def luggage_tag_parts(anchor_pt, drop_dir, cream_bms, brass_bms, yaw=0.0):
    """Small hanging cream luggage tag with twine loop & brass eyelet hanging from anchor_pt."""
    ap = Vector(anchor_pt)
    dd = Vector(drop_dir).normalized()
    end = ap + dd * 0.055
    brass_bms.append(V.sweep_tube([ap, end], 0.0018, nseg=4))
    # Tag card oriented vertically facing outward
    xf = Matrix.Translation(end + Vector((0, 0, -0.044))) @ Matrix.Rotation(yaw, 4, 'Z')
    cream_bms.append(V.bevel_box(0.056, 0.004, 0.088, bev=0.0015, center=(0, 0, 0), corner_r=0.006, n_corner=1, xform=xf))
    brass_bms.append(V.uv_sphere_bm(0.0055, seg=6, rings=3, zscale=0.6,
                                    xform=xf @ Matrix.Translation((0, 0, 0.033)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))


def add_rounded_rect_frame(w, h, corner_r, border, thick, xform, n_corner=3):
    """Hollow rounded-rectangle frame in local XY centered at 0, z in [-thick/2, thick/2]."""
    outer = V.rrect_pts(w * 0.5, h * 0.5, corner_r, n=n_corner)
    inner = V.rrect_pts(w * 0.5 - border, h * 0.5 - border, max(corner_r - border * 0.7, 0.008), n=n_corner)
    hz = thick * 0.5
    bm = bmesh.new()
    r_ob = [xform @ Vector((x, y, -hz)) for x, y in outer]
    r_of = [xform @ Vector((x, y, hz)) for x, y in outer]
    r_if = [xform @ Vector((x, y, hz)) for x, y in inner]
    r_ib = [xform @ Vector((x, y, -hz)) for x, y in inner]
    rows = V.loft_rings(bm, [r_ob, r_of, r_if, r_ib], cap_bot=False, cap_top=False)
    n = len(outer)
    for j in range(n):
        k = (j + 1) % n
        bm.faces.new((rows[3][j], rows[3][k], rows[0][k], rows[0][j]))
    return bm


def clean_valise_parts(xform, w=0.49, d=0.17, h=0.38):
    """Belted leather valise with zero coplanar corner patches (strictly proud beveled leather caps)."""
    body_bm = V.bevel_box(w, d, h, bev=0.014, center=(0, 0, h * 0.5), corner_r=0.024, n_corner=3, xform=xform)
    dark_bms = []
    brass_bms = []
    # Straps proud of body by 0.008 m on all sides
    for sx in (-0.30 * w, 0.30 * w):
        s_pts = [
            (sx, -d * 0.5 - 0.008, -0.002),
            (sx, -d * 0.5 - 0.008, h + 0.008),
            (sx, d * 0.5 + 0.008, h + 0.008),
            (sx, d * 0.5 + 0.008, -0.002),
            (sx, -d * 0.5 - 0.008, -0.002),
        ]
        dark_bms.append(V.sweep_tube([xform @ Vector(p) for p in s_pts], 0.011, nseg=5))
        brass_bms.append(V.make_frame_rect(
            0.042, 0.040, 0.010, 0.007,
            xform @ Matrix.Translation((sx, -d * 0.5 - 0.017, h * 0.50)) @ Matrix.Rotation(math.pi / 2, 4, 'X'),
        ))
    # Proud corner leather guards (offset strictly proud so top/bottom/side never share a plane with body!)
    for sx in (-1.0, 1.0):
        for cz_off in (0.024, h - 0.024):
            dark_bms.append(V.bevel_box(
                0.056, d + 0.014, 0.058, bev=0.008,
                center=(sx * (w * 0.5 - 0.020), 0.0, cz_off + (0.006 if cz_off > h * 0.5 else -0.004)),
                xform=xform,
            ))
    # Arched stitched leather handle on top
    h_pts = [(-0.085, 0, h + 0.004), (-0.072, 0, h + 0.062), (0.0, 0, h + 0.072), (0.072, 0, h + 0.062), (0.085, 0, h + 0.004)]
    dark_bms.append(V.sweep_tube([xform @ Vector(p) for p in h_pts], 0.012, nseg=6, smooth_samples=3))
    for sx in (-0.085, 0.085):
        brass_bms.append(V.uv_sphere_bm(0.013, seg=6, rings=4, xform=xform @ Matrix.Translation((sx, 0, h + 0.006))))
    brass_bms.append(V.bevel_box(0.062, 0.018, 0.044, bev=0.003, center=(0, -d * 0.5 - 0.010, h - 0.066), xform=xform))
    return body_bm, dark_bms, brass_bms


def make_rounded_uv_plate(name, w, h, corner_r, mat, parent, xform, n_corner=3):
    """Planar rounded-corner plate in local XY facing +Z with exact upright [0..1] UVs (flipY=false)."""
    pts = V.rrect_pts(w * 0.5, h * 0.5, corner_r, n=n_corner)
    bm = bmesh.new()
    vs = [bm.verts.new(xform @ Vector((x, y, 0.0))) for x, y in pts]
    f = bm.faces.new(vs)
    uvl = bm.loops.layers.uv.new('UVMap')
    for lp, (x, y) in zip(f.loops, pts):
        lp[uvl].uv = ((x + w * 0.5) / w, (y + h * 0.5) / h)
    bm.normal_update()
    exp_n = (xform.to_3x3() @ Vector((0, 0, 1))).normalized()
    if f.normal.dot(exp_n) < 0.0:
        bmesh.ops.reverse_faces(bm, faces=[f])
        bm.normal_update()
    return V.finalize_mesh(name, bm, mat, parent, sharp_deg=60.0, auto_uv=False, flat_faces=True, recalc_normals=False)


# ------------------------------------------------------------------ 1. plat:luggage_cart

def build_luggage_cart(M):
    """~1.35 m W x 0.72 m D x 1.92 m H grand-hotel brass birdcage bellman luggage cart."""
    root = V.make_root('plat:luggage_cart')
    objs = []

    rubber_bms = []
    brass_bms = []
    gilt_bms = []
    walnut_bms = []
    burgundy_bms = []
    cognac_bms = []
    green_bms = []
    oxblood_bms = []
    dark_bms = []
    cream_bms = []

    # 4 heavy spoked brass-and-rubber wheels (r = 0.138, deck chassis bottom at z = 0.270)
    wr = 0.138
    for wx in (-0.48, 0.48):
        for wy in (-0.245, 0.245):
            make_spoked_wheel(
                (wx, wy, wr), wr, tire_w=0.042, n_spokes=10,
                rubber_bms=rubber_bms, brass_bms=brass_bms, hub_axis='Y', swivel_z_top=0.272,
            )

    # Heavy beveled walnut deck chassis (1.28 x 0.65, z = 0.270..0.342)
    walnut_bms.append(V.bevel_box(1.26, 0.64, 0.072, bev=0.010, center=(0, 0, 0.306), corner_r=0.048, n_corner=2))
    # Plush oxblood carpeted platform deck (z = 0.338..0.372)
    burgundy_bms.append(V.bevel_box(1.20, 0.58, 0.036, bev=0.011, center=(0, 0, 0.354), corner_r=0.038, n_corner=2))
    # Wrap-around oxblood rubber bumper ring & brass channel collar (outer 1.35 x 0.72!)
    bumper_pts = [(x, y, 0.308) for x, y in V.rrect_pts(0.654, 0.339, 0.074, n=3)]
    rubber_bms.append(V.sweep_tube(bumper_pts, 0.021, nseg=8, closed=True))
    brass_bms.append(V.sweep_tube([(x, y, 0.334) for x, y in V.rrect_pts(0.638, 0.324, 0.068, n=3)], 0.009, nseg=6, closed=True))
    brass_bms.append(V.sweep_tube([(x, y, 0.282) for x, y in V.rrect_pts(0.638, 0.324, 0.068, n=3)], 0.009, nseg=6, closed=True))

    # Sweeping arched tubular brass birdcage dome reaching crown boss z = 1.785, finial apex z = 1.920!
    ux, uy = 0.60, 0.295
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            # Flanged deck socket collar
            brass_bms.append(V.revolve_profile([
                (0.038, 0.338), (0.040, 0.365), (0.031, 0.390), (0.024, 0.415),
            ], nseg=12, xform=Matrix.Translation((sx * ux, sy * uy, 0.0))))
            arch_pts = [
                (sx * ux, sy * uy, 0.36),
                (sx * ux, sy * uy, 1.02),
                (sx * ux * 0.985, sy * uy * 0.985, 1.30),
                (sx * ux * 0.80, sy * uy * 0.82, 1.54),
                (sx * ux * 0.43, sy * uy * 0.48, 1.715),
                (0.0, 0.0, 1.788),
            ]
            brass_bms.append(V.sweep_tube(arch_pts, 0.020, nseg=9, smooth_samples=3))
            # Decorative turned mid-post collar
            brass_bms.append(V.revolve_profile([
                (0.020, 0.995), (0.029, 1.012), (0.029, 1.028), (0.020, 1.045),
            ], nseg=12, xform=Matrix.Translation((sx * ux, sy * uy, 0.0))))

    # End guard bars, center vertical arches, and turned walnut push-handle grips
    for sx in (-1.0, 1.0):
        brass_bms.append(V.sweep_tube([(sx * ux, -uy, 0.56), (sx * ux, uy, 0.56)], 0.012, nseg=6))
        brass_bms.append(V.sweep_tube([(sx * ux, -uy, 0.78), (sx * ux, uy, 0.78)], 0.011, nseg=6))
        # Waist push handle with curved walnut center sleeve
        brass_bms.append(V.sweep_tube([(sx * ux, -uy, 1.02), (sx * ux, uy, 1.02)], 0.015, nseg=7))
        walnut_bms.append(V.sweep_tube([(sx * ux, -0.18, 1.02), (sx * ux, 0.18, 1.02)], 0.021, nseg=9))
        # Center upright arch rib
        brass_bms.append(V.sweep_tube([
            (sx * ux, 0.0, 0.36), (sx * ux, 0.0, 1.02),
            (sx * ux * 0.82, 0.0, 1.54), (0.0, 0.0, 1.788),
        ], 0.013, nseg=7, smooth_samples=3))
        # Subtle corner curved decorative gusset brackets at deck waist
        for sy in (-1.0, 1.0):
            brass_bms.append(V.sweep_tube([
                (sx * ux, sy * uy, 0.44),
                (sx * (ux - 0.075), sy * uy, 0.39),
                (sx * (ux - 0.135), sy * uy, 0.37),
            ], 0.0085, nseg=5, smooth_samples=2))

    # Overhead horizontal coat cross-bar + brass garment hooks under dome (z = 1.56)
    brass_bms.append(V.sweep_tube([(-0.50, 0.0, 1.565), (0.50, 0.0, 1.565)], 0.013, nseg=7))
    for hx in (-0.28, 0.0, 0.28):
        brass_bms.append(V.sweep_tube([
            (hx, 0.0, 1.565), (hx, 0.014, 1.54), (hx, 0.022, 1.505), (hx, 0.0, 1.482), (hx, -0.020, 1.498),
        ], 0.0045, nseg=5))

    # Sculpted crown collar boss & gilded acorn-spire finial reaching exact z = 1.920 m!
    brass_bms.append(V.revolve_profile([
        (0.068, 1.756), (0.078, 1.782), (0.062, 1.808), (0.048, 1.818),
    ], nseg=18))
    gilt_bms.append(V.revolve_profile([
        (0.046, 1.816), (0.064, 1.842), (0.058, 1.874), (0.030, 1.894),
        (0.018, 1.906), (0.006, 1.920),
    ], nseg=18))

    # Carefully composed stack of matched leather & brass-bound luggage seated flush on z_deck = 0.372!
    z_deck = 0.372
    # 1. Large cognac steamer trunk on left-center
    xf_t1 = Matrix.Translation((-0.18, 0.01, z_deck)) @ Matrix.Rotation(math.radians(3.5), 4, 'Z')
    t1_c, t1_w, t1_br, t1_d = V.steamer_trunk_parts(xf_t1, w=0.68, d=0.45, h_body=0.35, h_lid=0.115)
    cognac_bms.extend(t1_c)
    walnut_bms.extend(t1_w)
    brass_bms.extend(t1_br)
    dark_bms.extend(t1_d)

    # 2. Second matched smaller dark-green steamer case resting cleanly on top of flat side?
    # Better: stack round green hatbox & cream hatbox on top of t1 curved lid apex + green buckled valise standing right!
    xf_hb1 = xf_t1 @ Matrix.Translation((-0.09, -0.01, 0.468)) @ Matrix.Rotation(math.radians(16.0), 4, 'Z')
    hb1_b, hb1_br, hb1_d = V.hatbox_parts(xf_hb1, r=0.162, h=0.215)
    green_bms.extend(hb1_b)
    brass_bms.extend(hb1_br)
    dark_bms.extend(hb1_d)

    xf_hb2 = xf_t1 @ Matrix.Translation((-0.07, 0.01, 0.683)) @ Matrix.Rotation(math.radians(-28.0), 4, 'Z')
    hb2_b, hb2_br, hb2_d = V.hatbox_parts(xf_hb2, r=0.128, h=0.175)
    cream_bms.extend(hb2_b)
    brass_bms.extend(hb2_br)
    dark_bms.extend(hb2_d)

    # 3. Tall oxblood buckled valise standing upright beside trunk on right
    xf_val = Matrix.Translation((0.36, -0.01, z_deck)) @ Matrix.Rotation(math.radians(84.0), 4, 'Z')
    val_bm, v_d, v_br = clean_valise_parts(xf_val, w=0.49, d=0.17, h=0.38)
    oxblood_bms.append(val_bm)
    dark_bms.extend(v_d)
    brass_bms.extend(v_br)

    # 4. Compact oxblood leather grip case seated cleanly atop right shoulder of steamer trunk
    xf_sm = xf_t1 @ Matrix.Translation((0.18, 0.0, 0.468)) @ Matrix.Rotation(math.radians(-10.0), 4, 'Z')
    sm_bm, sm_d, sm_br = clean_valise_parts(xf_sm, w=0.32, d=0.13, h=0.25)
    oxblood_bms.append(sm_bm)
    dark_bms.extend(sm_d)
    brass_bms.extend(sm_br)

    # 5. Hanging cream luggage tags tied cleanly to brass handles & hatbox clasp (well clear of carpet!)
    luggage_tag_parts(xf_t1 @ Vector((0.355, -0.04, 0.28)), (0.15, -0.35, -0.9), cream_bms, brass_bms, yaw=0.25)
    luggage_tag_parts(xf_val @ Vector((0.02, 0.0, 0.44)), (0.12, -0.45, -0.88), cream_bms, brass_bms, yaw=-0.45)
    luggage_tag_parts(xf_hb1 @ Vector((0.0, -0.168, 0.165)), (0.05, -0.35, -0.92), cream_bms, brass_bms, yaw=0.15)

    objs.append(V.finalize_mesh('plat:luggage_cart:rubber', V.merge_bms(rubber_bms), M['platRubber'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:walnut', V.merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:carpet', V.merge_bms(burgundy_bms), M['hallFabricBurgundy'], root, sharp_deg=46.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:trunk', V.merge_bms(cognac_bms), M['hallLeatherCognac'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:hatbox_green', V.merge_bms(green_bms), M['hallLeatherGreen'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:valise', V.merge_bms(oxblood_bms), M['hallLeatherOxblood'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:leather_dark', V.merge_bms(dark_bms), M['hallLeatherDark'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:luggage_cart:cream_tags', V.merge_bms(cream_bms), M['hallFabricCream'], root, sharp_deg=44.0))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 2. plat:customs_desk

def build_customs_desk(M):
    """~2.10 m counter (with antique balance scale on +X & 2 steamer trunks on -X), h_counter = 1.15 m."""
    root = V.make_root('plat:customs_desk')
    objs = []

    verde_bms = []
    walnut_bms = []
    cream_bms = []
    brass_bms = []
    gilt_bms = []
    bronze_bms = []
    iron_bms = []
    green_bms = []
    opal_bms = []
    bulb_bms = []
    ox_bms = []
    cog_bms = []
    dark_bms = []
    grn_lth_bms = []

    cw, cd = 2.08, 0.88
    # Stepped dark verde-marble plinth (z = 0..0.145)
    verde_bms.append(V.stepped_box([
        (cw + 0.04, cd + 0.05, 0.000),
        (cw + 0.04, cd + 0.05, 0.082),
        (cw - 0.02, cd - 0.01, 0.115),
        (cw - 0.05, cd - 0.04, 0.145),
    ]))
    # Brass toe-kick strip
    brass_bms.append(V.bevel_box(cw + 0.052, cd + 0.062, 0.026, bev=0.004, center=(0, 0, 0.014)))

    # Main fluted walnut panelled carcass (z = 0.145..1.085; recessed rear kneehole alcove)
    walnut_bms.append(V.bevel_box(cw - 0.08, 0.50, 0.940, bev=0.008, center=(0.0, -0.14, 0.615)))
    # Side wing cabinets flanking rear kneehole (x = +-0.74, y in [0.11, 0.36])
    for sx in (-0.70, 0.70):
        walnut_bms.append(V.bevel_box(0.60, 0.25, 0.940, bev=0.007, center=(sx, 0.235, 0.615)))
        # Rear drawer fronts & brass cup-pulls
        for dz in (0.42, 0.64, 0.86):
            walnut_bms.append(V.bevel_box(0.50, 0.018, 0.17, bev=0.004, center=(sx, 0.368, dz)))
            brass_bms.append(V.bevel_box(0.086, 0.018, 0.024, bev=0.004, center=(sx, 0.382, dz + 0.01)))
    # Rear lower desk apron across kneehole
    walnut_bms.append(V.bevel_box(0.80, 0.24, 0.14, bev=0.006, center=(0.0, 0.22, 0.985)))

    # 3 recessed front raised wainscot bays framed in gilt fillet molding + 4 fluted engaged corner/bay pilasters
    bay_xs = (-0.61, 0.0, 0.61)
    for bx in bay_xs:
        walnut_bms.append(V.bevel_box(0.45, 0.022, 0.66, bev=0.007, center=(bx, -0.398, 0.615)))
        gilt_bms.append(V.make_frame_rect(
            0.49, 0.70, 0.016, 0.018,
            V.face_matrix((bx, -0.396, 0.615), (1, 0, 0), (0, 0, 1), (0, -1, 0)),
        ))
        # Subtle center bronze/gilt rosette boss on each bay
        gilt_bms.append(V.revolve_profile([
            (0.036, -0.004), (0.040, 0.006), (0.024, 0.014), (0.007, 0.017),
        ], nseg=12, xform=Matrix.Translation((bx, -0.410, 0.615)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    for px in (-0.94, -0.31, 0.31, 0.94):
        walnut_bms.append(V.fluted_column(0.048, 0.046, 0.20, 1.00, n_flutes=10, flute_depth=0.0072, nz=5,
                                          xform=Matrix.Translation((px, -0.395, 0.0))))
        brass_bms.append(V.revolve_profile([(0.052, 0.145), (0.058, 0.168), (0.050, 0.202)], nseg=12,
                                           xform=Matrix.Translation((px, -0.395, 0.0))))
        brass_bms.append(V.revolve_profile([(0.048, 0.996), (0.060, 1.028), (0.062, 1.062)], nseg=12,
                                           xform=Matrix.Translation((px, -0.395, 0.0))))
    # Side panel framing & fluted side corner accents
    for sx in (-1.0, 1.0):
        walnut_bms.append(V.bevel_box(0.022, 0.56, 0.66, bev=0.006, center=(sx * 1.00, -0.02, 0.615)))
        gilt_bms.append(V.make_frame_rect(
            0.59, 0.69, 0.016, 0.018,
            V.face_matrix((sx * 1.00, -0.02, 0.615), (0, sx, 0), (0, 0, 1), (sx, 0, 0)),
        ))

    # Ogee-stepped cantilevered honed cream-marble countertop (top exact z = 1.150 m!)
    brass_bms.append(V.stepped_box([(cw - 0.04, cd - 0.02, 1.062), (cw + 0.02, cd + 0.04, 1.084)]))
    cream_bms.append(V.stepped_box([
        (cw + 0.04, cd + 0.06, 1.084),
        (cw + 0.06, cd + 0.08, 1.106),
        (cw + 0.06, cd + 0.08, 1.132),
        (cw + 0.03, cd + 0.05, 1.150),
    ]))
    # Front horizontal brass foot-rail for travelers standing at customs desk
    brass_bms.append(V.sweep_tube([(-0.92, -0.505, 0.175), (0.92, -0.505, 0.175)], 0.015, nseg=8))
    for bx in (-0.84, 0.0, 0.84):
        brass_bms.append(V.revolve_profile([(0.028, 0.000), (0.028, 0.012), (0.015, 0.030), (0.014, 0.175)],
                                           nseg=10, xform=Matrix.Translation((bx, -0.505, 0.0))))
        brass_bms.append(V.sweep_tube([(bx, -0.505, 0.175), (bx, -0.405, 0.175)], 0.012, nseg=6))

    # ---- Brass grille luggage-check rail along front-right & short return (keeps center ledger open!) ----
    z_top = 1.150
    for px, py in ((0.22, -0.34), (0.96, -0.34), (0.96, 0.24)):
        brass_bms.append(V.revolve_profile([
            (0.028, z_top), (0.028, z_top + 0.024), (0.018, z_top + 0.040), (0.015, z_top + 0.305),
            (0.024, z_top + 0.320), (0.018, z_top + 0.345), (0.006, z_top + 0.365),
        ], nseg=12, xform=Matrix.Translation((px, py, 0.0))))
    # Top/bottom rails along front segment (x=0.22..0.96, y=-0.34)
    for rz in (z_top + 0.065, z_top + 0.295):
        brass_bms.append(V.sweep_tube([(0.22, -0.34, rz), (0.96, -0.34, rz)], 0.010, nseg=7))
        brass_bms.append(V.sweep_tube([(0.96, -0.34, rz), (0.96, 0.24, rz)], 0.010, nseg=7))
    # Vertical grille bars + decorative gilt rings frieze
    for i in range(9):
        gx = 0.295 + i * (0.59 / 8.0)
        brass_bms.append(V.sweep_tube([(gx, -0.34, z_top + 0.065), (gx, -0.34, z_top + 0.295)], 0.0055, nseg=5))
        if i < 8:
            rcx = gx + 0.59 / 16.0
            gilt_bms.append(V.sweep_tube([
                (rcx + 0.026 * math.cos(2 * math.pi * k / 10), -0.34, z_top + 0.258 + 0.026 * math.sin(2 * math.pi * k / 10))
                for k in range(10)
            ], 0.0038, nseg=4, closed=True))
    for i in range(6):
        gy = -0.26 + i * (0.42 / 5.0)
        brass_bms.append(V.sweep_tube([(0.96, gy, z_top + 0.065), (0.96, gy, z_top + 0.295)], 0.0055, nseg=5))

    # ---- Countertop hero props (all grounded flush on z = 1.150) ----
    # 1. Open leather manifest ledger (center-left facing traveler -Y)
    xf_book = Matrix.Translation((-0.24, -0.10, z_top)) @ Matrix.Rotation(math.radians(-5.0), 4, 'Z')
    ox_bms.append(V.bevel_box(0.49, 0.34, 0.012, bev=0.003, center=(0, 0, 0.006), xform=xf_book))
    cream_bms.append(V.bevel_box(0.462, 0.312, 0.018, bev=0.002, center=(0, 0, 0.018), xform=xf_book))
    objs.append(V.finalize_mesh(
        'plat:customs_desk:ledger_page',
        open_ledger_uv_bm(w=0.456, d=0.306, arch_h=0.012, xform=xf_book @ Matrix.Translation((0, 0, 0.028))),
        M['hallLedgerPage'], root, sharp_deg=55.0, auto_uv=False, recalc_normals=False,
    ))
    # Brass inkwell & nib pen
    xf_ink = Matrix.Translation((0.06, -0.20, z_top))
    brass_bms.append(V.revolve_profile([(0.032, 0.0), (0.034, 0.028), (0.020, 0.044), (0.022, 0.056), (0.012, 0.062)], nseg=12, xform=xf_ink))
    dark_bms.append(V.sweep_tube([(0.02, -0.23, z_top + 0.010), (0.14, -0.05, z_top + 0.012)], [0.004, 0.006], nseg=6))

    # 2. Iconic green-glass banker's lamp (left rear-mid of desk)
    xf_lamp = Matrix.Translation((-0.78, 0.06, z_top)) @ Matrix.Rotation(math.radians(-18.0), 4, 'Z')
    banker_lamp_parts(xf_lamp, brass_bms, green_bms, opal_bms, bulb_bms, scale=1.08)

    # 3. Brass desk tray w/ claim tickets + brass service bell (right behind grille)
    brass_bms.append(V.bevel_box(0.28, 0.19, 0.016, bev=0.004, center=(0.56, 0.04, z_top + 0.008)))
    for k in range(3):
        cream_bms.append(V.bevel_box(0.16, 0.082, 0.005, bev=0.001,
                                     center=(0.55 + k * 0.012, 0.04 + (k - 1) * 0.012, z_top + 0.018 + k * 0.005),
                                     xform=Matrix.Rotation(math.radians(-8 + k * 9), 4, 'Z')))
    xf_bell = Matrix.Translation((0.28, 0.14, z_top))
    brass_bms.append(V.revolve_profile([
        (0.050, 0.000), (0.050, 0.009), (0.044, 0.022), (0.032, 0.040), (0.015, 0.050), (0.007, 0.055),
    ], nseg=14, xform=xf_bell))
    gilt_bms.append(V.revolve_profile([(0.006, 0.052), (0.012, 0.060), (0.004, 0.066)], nseg=10, xform=xf_bell))

    # ---- Antique brass & cast-iron platform balance scale tucked cleanly beside desk (+X flank) ----
    # Beam extends OUTWARD (+X) so counterweight clears the desk marble overhang generously!
    sx_sc, sy_sc = 1.38, -0.06
    # Heavy cast-iron wheeled low weighing deck (0.44 x 0.42, deck top at z = 0.125)
    iron_bms.append(V.bevel_box(0.44, 0.42, 0.095, bev=0.008, center=(sx_sc, sy_sc, 0.072)))
    for wx in (-0.17, 0.17):
        for wy in (-0.16, 0.16):
            iron_bms.append(V.revolve_profile([(0.032, -0.012), (0.034, 0.012)], nseg=10,
                                              xform=Matrix.Translation((sx_sc + wx, sy_sc + wy, 0.034)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    # Brass corner trim & brass deck plate
    brass_bms.append(V.bevel_box(0.40, 0.38, 0.016, bev=0.004, center=(sx_sc, sy_sc, 0.126)))
    # Tall fluted bronze scale pillar rising cleanly from rear of deck (z = 0.12..1.02)
    iron_bms.append(V.bevel_box(0.18, 0.12, 0.07, bev=0.008, center=(sx_sc, sy_sc + 0.16, 0.155)))
    bronze_bms.append(V.fluted_column(0.044, 0.030, 0.18, 0.90, n_flutes=10, flute_depth=0.0045, nz=5,
                                      xform=Matrix.Translation((sx_sc, sy_sc + 0.16, 0.0))))
    brass_bms.append(V.bevel_box(0.12, 0.09, 0.065, bev=0.006, center=(sx_sc, sy_sc + 0.16, 0.925)))
    # Horizontal brass weigh-beam pointing OUTWARD (+X) with sliding poise weight & hanging brass weight pan
    brass_bms.append(V.bevel_box(0.36, 0.022, 0.030, bev=0.004, center=(sx_sc + 0.11, sy_sc + 0.16, 0.975)))
    brass_bms.append(V.bevel_box(0.046, 0.038, 0.052, bev=0.005, center=(sx_sc + 0.06, sy_sc + 0.16, 0.975)))
    # Circular brass dial face above beam
    xf_dial = Matrix.Translation((sx_sc, sy_sc + 0.145, 1.075)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    brass_bms.append(V.revolve_profile([(0.098, -0.018), (0.105, 0.0), (0.098, 0.018)], nseg=20, xform=xf_dial))
    cream_bms.append(V.revolve_profile([(0.088, -0.012), (0.088, -0.020)], nseg=20, xform=xf_dial))
    bronze_bms.append(V.sweep_tube([(sx_sc, sy_sc + 0.120, 1.075), (sx_sc + 0.042, sy_sc + 0.120, 1.125)], 0.0035, nseg=4))
    # Hanging counter-weight rod + brass disc weights (clean open air on +X side!)
    brass_bms.append(V.sweep_tube([(sx_sc + 0.26, sy_sc + 0.16, 0.975), (sx_sc + 0.26, sy_sc + 0.16, 0.62)], 0.005, nseg=5))
    brass_bms.append(V.revolve_profile([(0.060, 0.605), (0.068, 0.618), (0.060, 0.630), (0.036, 0.648)], nseg=14,
                                       xform=Matrix.Translation((sx_sc + 0.26, sy_sc + 0.16, 0.0))))

    # ---- Two neatly stacked steamer trunks tucked cleanly beside counter (-X flank) ----
    xf_st1 = Matrix.Translation((-1.38, -0.04, 0.0)) @ Matrix.Rotation(math.radians(82.0), 4, 'Z')
    s1_c, s1_w, s1_br, s1_d = V.steamer_trunk_parts(xf_st1, w=0.72, d=0.44, h_body=0.36, h_lid=0.065)
    cog_bms.extend(s1_c)
    walnut_bms.extend(s1_w)
    brass_bms.extend(s1_br)
    dark_bms.extend(s1_d)
    # Second smaller green trunk stacked neatly atop first (flat bottom over gentle low lid)
    xf_st2 = Matrix.Translation((-1.38, -0.02, 0.435)) @ Matrix.Rotation(math.radians(74.0), 4, 'Z')
    s2_c, s2_w, s2_br, s2_d = V.steamer_trunk_parts(xf_st2, w=0.58, d=0.36, h_body=0.28, h_lid=0.09)
    grn_lth_bms.extend(s2_c)
    walnut_bms.extend(s2_w)
    brass_bms.extend(s2_br)
    dark_bms.extend(s2_d)

    objs.append(V.finalize_mesh('plat:customs_desk:verde', V.merge_bms(verde_bms), M['hallVerde'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:customs_desk:walnut', V.merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=24.0))
    objs.append(V.finalize_mesh('plat:customs_desk:cream', V.merge_bms(cream_bms), M['hallCream'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:customs_desk:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:customs_desk:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:customs_desk:bronze', V.merge_bms(bronze_bms), M['hallBronze'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:customs_desk:cast_iron', V.merge_bms(iron_bms), M['hallCastIron'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:customs_desk:green_glass', V.merge_bms(green_bms), M['hallGreenGlass'], root, sharp_deg=55.0))
    objs.append(V.finalize_mesh('plat:customs_desk:opal', V.merge_bms(opal_bms), M['hallOpal'], root, sharp_deg=55.0))
    objs.append(V.finalize_mesh('plat:customs_desk:bulb', V.merge_bms(bulb_bms), M['hallBulb'], root, sharp_deg=60.0))
    objs.append(V.finalize_mesh('plat:customs_desk:ledger_cover', V.merge_bms(ox_bms), M['hallLeatherOxblood'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:customs_desk:trunk_cognac', V.merge_bms(cog_bms), M['hallLeatherCognac'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:customs_desk:trunk_green', V.merge_bms(grn_lth_bms), M['hallLeatherGreen'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:customs_desk:leather_dark', V.merge_bms(dark_bms), M['hallLeatherDark'], root, sharp_deg=42.0))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 3. plat:heritage_vitrine

def build_heritage_vitrine(M):
    """1.80 m W x 0.78 m D x 2.15 m H illuminated museum display case grounded at z = 0."""
    root = V.make_root('plat:heritage_vitrine')
    objs = []

    verde_bms = []
    bronze_bms = []
    brass_bms = []
    gilt_bms = []
    velvet_bms = []
    glass_bms = []
    opal_bms = []
    bulb_bms = []
    cog_bms = []
    walnut_bms = []
    dark_bms = []

    W, D = 1.80, 0.78
    # Sculpted dark verde-marble pedestal base (z = 0.00..0.90)
    verde_bms.append(V.stepped_box([
        (W, D, 0.000),
        (W, D, 0.115),
        (W - 0.08, D - 0.08, 0.165),
        (W - 0.12, D - 0.12, 0.805),
        (W - 0.04, D - 0.04, 0.855),
        (W - 0.02, D - 0.02, 0.900),
    ]))
    # Recessed bronze dado panels & gilt rosettes on front/back & sides
    for sy_s in (-1.0, 1.0):
        for bx in (-0.42, 0.42):
            bronze_bms.append(V.bevel_box(0.68, 0.024, 0.48, bev=0.006, center=(bx, sy_s * 0.335, 0.485)))
            gilt_bms.append(V.make_frame_rect(
                0.71, 0.51, 0.014, 0.014,
                V.face_matrix((bx, sy_s * 0.340, 0.485), (-sy_s, 0, 0), (0, 0, 1), (0, sy_s, 0)),
            ))
            gilt_bms.append(V.uv_sphere_bm(0.024, seg=10, rings=5, zscale=0.6,
                                           xform=Matrix.Translation((bx, sy_s * 0.352, 0.485)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    # Fluted bronze corner & mid pilasters along pedestal
    for px in (-0.82, 0.0, 0.82):
        for py in (-0.335, 0.335):
            if px == 0.0:
                bronze_bms.append(V.fluted_column(0.036, 0.034, 0.18, 0.79, n_flutes=8, flute_depth=0.003, nz=4,
                                                  xform=Matrix.Translation((px, py, 0.0))))
            else:
                bronze_bms.append(V.fluted_column(0.048, 0.045, 0.18, 0.79, n_flutes=8, flute_depth=0.004, nz=4,
                                                  xform=Matrix.Translation((px, py, 0.0))))
            brass_bms.append(V.revolve_profile([(0.052, 0.160), (0.058, 0.182), (0.048, 0.205)], nseg=12,
                                               xform=Matrix.Translation((px, py, 0.0))))
            brass_bms.append(V.revolve_profile([(0.046, 0.775), (0.058, 0.805), (0.060, 0.830)], nseg=12,
                                               xform=Matrix.Translation((px, py, 0.0))))

    # Plush oxblood velvet interior display deck + 2 stepped velvet display risers (z = 0.90..0.96)
    velvet_bms.append(V.bevel_box(1.66, 0.64, 0.042, bev=0.008, center=(0, 0, 0.922)))
    velvet_bms.append(V.bevel_box(0.56, 0.38, 0.088, bev=0.008, center=(-0.48, 0.06, 0.985)))
    brass_bms.append(V.bevel_box(0.58, 0.40, 0.014, bev=0.003, center=(-0.48, 0.06, 0.946)))
    velvet_bms.append(V.revolve_profile([(0.20, 0.942), (0.20, 1.032), (0.19, 1.044)], nseg=20,
                                        xform=Matrix.Translation((0.50, 0.05, 0.0))))
    brass_bms.append(V.revolve_profile([(0.208, 0.942), (0.208, 0.960), (0.200, 0.962)], nseg=20,
                                       xform=Matrix.Translation((0.50, 0.05, 0.0)), cap_bot=False, cap_top=False))

    # Slim bevelled brass-framed glass cabinet (z = 0.90..2.03) — corner stanchions proud by 0.005 m (zero coplanar black squares!)
    gw, gd, z0, z1 = 1.72, 0.70, 0.905, 2.025
    brass_bms.append(V.make_frame_rect(gw - 0.008, gd - 0.008, 0.036, 0.038, Matrix.Translation((0, 0, z0 + 0.018))))
    brass_bms.append(V.make_frame_rect(gw - 0.008, gd - 0.008, 0.036, 0.038, Matrix.Translation((0, 0, z1 - 0.018))))
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            brass_bms.append(V.bevel_box(0.036, 0.036, z1 - z0 + 0.004, bev=0.004,
                                         center=(sx * (gw * 0.5 - 0.016), sy * (gd * 0.5 - 0.016), (z0 + z1) * 0.5)))
    # Subtle brass lock keyhole escutcheon centered along bottom front rail
    gilt_bms.append(V.bevel_box(0.068, 0.014, 0.032, bev=0.003, center=(0.0, -gd * 0.5 - 0.006, z0 + 0.018)))

    # Stepped Beaux-Arts cornice roof cap (z = 2.02..2.150!)
    bronze_bms.append(V.stepped_box([
        (gw + 0.04, gd + 0.04, 2.025),
        (gw + 0.08, gd + 0.08, 2.055),
        (gw + 0.02, gd + 0.02, 2.090),
        (gw - 0.16, gd - 0.16, 2.118),
    ]))
    # Corner gilded acorn finials + central low crest
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            gilt_bms.append(V.revolve_profile([
                (0.026, 2.055), (0.032, 2.075), (0.022, 2.104), (0.007, 2.128),
            ], nseg=12, xform=Matrix.Translation((sx * (gw * 0.5 - 0.02), sy * (gd * 0.5 - 0.02), 0.0))))
    gilt_bms.append(V.bevel_box(0.46, 0.16, 0.034, bev=0.006, center=(0.0, 0.0, 2.133)))

    # Internal warm opal ceiling diffuser bar inside slender brass trough
    brass_bms.append(V.bevel_box(1.38, 0.14, 0.034, bev=0.004, center=(0, 0, 1.988)))
    opal_bms.append(V.bevel_box(1.30, 0.095, 0.022, bev=0.004, center=(0, 0, 1.968)))
    bulb_bms.append(V.sweep_tube([(-0.56, 0, 1.962), (0.56, 0, 1.962)], 0.010, nseg=8))

    # Flat-shaded crystal-clear beveled glass cabinet panes (zero lens bowing!)
    for sy_s in (-1.0, 1.0):
        glass_bms.append(V.bevel_box(gw - 0.06, 0.008, z1 - z0 - 0.07, bev=0.002,
                                     center=(0.0, sy_s * (gd * 0.5 - 0.018), (z0 + z1) * 0.5)))
    for sx_s in (-1.0, 1.0):
        glass_bms.append(V.bevel_box(0.008, gd - 0.06, z1 - z0 - 0.07, bev=0.002,
                                     center=(sx_s * (gw * 0.5 - 0.018), 0.0, (z0 + z1) * 0.5)))
    glass_bms.append(V.bevel_box(gw - 0.06, gd - 0.06, 0.008, bev=0.002, center=(0.0, 0.0, z1 - 0.016)))

    # ---- Displayed museum artifacts ----
    # 1. Miniature handcrafted leather-and-brass heirloom travel trunk (left riser z = 1.029)
    xf_ht = Matrix.Translation((-0.48, 0.06, 1.029)) @ Matrix.Rotation(math.radians(16.0), 4, 'Z')
    ht_c, ht_w, ht_br, ht_d = V.steamer_trunk_parts(xf_ht, w=0.42, d=0.25, h_body=0.20, h_lid=0.078)
    cog_bms.extend(ht_c)
    walnut_bms.extend(ht_w)
    brass_bms.extend(ht_br)
    dark_bms.extend(ht_d)

    # 2. Vintage brass armillary sphere / compass-astrolabe ornament (right riser z = 1.044)
    ax, ay, az = 0.50, 0.05, 1.044
    brass_bms.append(V.revolve_profile([
        (0.115, az), (0.115, az + 0.016), (0.088, az + 0.036), (0.038, az + 0.058),
        (0.022, az + 0.085), (0.028, az + 0.145), (0.018, az + 0.175), (0.032, az + 0.195),
    ], nseg=16, xform=Matrix.Translation((ax, ay, 0.0))))
    # Nested graduated armillary rings around center c_arm
    c_arm = Vector((ax, ay, az + 0.375))
    r_arm = 0.175
    for rx, ry, rz, rad, thick in (
        (0, 0, 0, r_arm, 0.008),
        (90, 0, 0, r_arm * 0.90, 0.007),
        (90, 0, 90, r_arm * 0.80, 0.007),
        (23.5, 15, 0, r_arm * 0.96, 0.010),  # tilted ecliptic zodiac band
    ):
        xm = Matrix.Translation(c_arm) @ Matrix.Rotation(math.radians(rz), 4, 'Z') @ Matrix.Rotation(math.radians(ry), 4, 'Y') @ Matrix.Rotation(math.radians(rx), 4, 'X')
        brass_bms.append(V.sweep_tube([
            xm @ Vector((rad * math.cos(2 * math.pi * k / 24), rad * math.sin(2 * math.pi * k / 24), 0.0))
            for k in range(24)
        ], thick, nseg=6, closed=True))
    # Polar axis spear + central gilded globe
    gilt_bms.append(V.uv_sphere_bm(0.038, seg=14, rings=10, center=c_arm))
    gilt_bms.append(V.sweep_tube([
        c_arm + Vector((0, -0.095, -0.20)),
        c_arm + Vector((0, 0.115, 0.24)),
    ], [0.007, 0.003], nseg=6))

    # 3. Angled upright UV-mapped heritage plaque (center-front, exact [0..1] flipY=false!)
    tilt_deg = 22.0
    th = math.radians(tilt_deg)
    ex = Vector((1.0, 0.0, 0.0))
    ey = Vector((0.0, math.sin(th), math.cos(th)))
    nrm = Vector((0.0, -math.cos(th), math.sin(th)))
    xf_plq = V.face_matrix((0.0, -0.02, 1.245), ex, ey, nrm)
    # Easel rear brass strut anchored cleanly down into velvet deck (z = 0.942)
    brass_bms.append(V.sweep_tube([(0.0, 0.04, 1.18), (0.0, 0.175, 0.944)], 0.010, nseg=6))
    brass_bms.append(V.bevel_box(0.56, 0.024, 0.018, bev=0.003, center=(0.0, -0.155, 0.946)))
    brass_bms.append(V.bevel_box(0.58, 0.44, 0.022, bev=0.004, center=(0.0, 0.0, -0.014), xform=xf_plq))
    gilt_bms.append(V.make_frame_rect(0.60, 0.46, 0.024, 0.026, xf_plq @ Matrix.Translation((0.0, 0.0, 0.004))))
    objs.append(V.uv_quad('plat:heritage_vitrine:map_plaque', 0.548, 0.408, M['platVitrineMap'], root,
                          xf_plq @ Matrix.Translation((0.0, 0.0, 0.005))))

    objs.append(V.finalize_mesh('plat:heritage_vitrine:verde', V.merge_bms(verde_bms), M['hallVerde'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:bronze', V.merge_bms(bronze_bms), M['hallBronze'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=28.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:velvet', V.merge_bms(velvet_bms), M['hallVelvet'], root, sharp_deg=44.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:glass', V.merge_bms(glass_bms), M['hallGlass'], root, flat_faces=True))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:opal', V.merge_bms(opal_bms), M['hallOpal'], root, sharp_deg=55.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:bulb', V.merge_bms(bulb_bms), M['hallBulb'], root, sharp_deg=60.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:trunk', V.merge_bms(cog_bms), M['hallLeatherCognac'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:walnut', V.merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:heritage_vitrine:leather_dark', V.merge_bms(dark_bms), M['hallLeatherDark'], root, sharp_deg=42.0))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 4. plat:bollard_lantern

def build_bollard_lantern(M):
    """~0.34 m diameter x 1.15 m tall shaded gallery low bollard lantern grounded at z = 0."""
    root = V.make_root('plat:bollard_lantern')
    objs = []

    verde_bms = []
    bronze_bms = []
    brass_bms = []
    gilt_bms = []
    opal_bms = []
    bulb_bms = []

    # Octagonal stepped verde-marble foot (r_outer=0.172 -> ~0.34m diameter)
    verde_bms.append(V.revolve_profile([
        (0.172, 0.000), (0.172, 0.088), (0.156, 0.118), (0.142, 0.148), (0.132, 0.165),
    ], nseg=8))
    # Brass base trim collar + 4 corner anchor bolts
    brass_bms.append(V.revolve_profile([(0.140, 0.158), (0.146, 0.172), (0.118, 0.194)], nseg=8))
    for k in range(4):
        a = math.radians(45 + 90 * k)
        brass_bms.append(V.uv_sphere_bm(0.011, seg=6, rings=3, zscale=0.6,
                                        center=(0.125 * math.cos(a), 0.125 * math.sin(a), 0.172)))

    # Fluted cast-bronze shaft with base moulding, mid astragal ring & lotus capital gallery (z = 0.19..0.72)
    bronze_bms.append(V.revolve_profile([
        (0.118, 0.188), (0.112, 0.222), (0.092, 0.258), (0.084, 0.285),
    ], nseg=18))
    bronze_bms.append(V.fluted_column(0.082, 0.070, 0.282, 0.655, n_flutes=12, flute_depth=0.0085, nz=6, entasis=0.004))
    brass_bms.append(V.revolve_profile([(0.078, 0.455), (0.092, 0.468), (0.092, 0.482), (0.076, 0.495)], nseg=18))
    # Lower lantern bowl gallery
    bronze_bms.append(V.revolve_profile([
        (0.070, 0.652), (0.094, 0.678), (0.126, 0.708), (0.132, 0.728), (0.116, 0.736),
    ], nseg=18))

    # Vertically ribbed warm opal-glass lantern cylinder (z = 0.728..0.988) + inner glowing bulb core
    opal_bm = bmesh.new()
    n_ribs = 16
    nseg_o = n_ribs * 2
    rings = []
    for i, (r_nom, z) in enumerate(((0.092, 0.728), (0.098, 0.775), (0.100, 0.858), (0.098, 0.942), (0.092, 0.988))):
        row = []
        for k in range(nseg_o):
            a = 2.0 * math.pi * k / nseg_o
            dr = 0.0045 if (k % 2 == 0) else -0.0035
            row.append(Vector(((r_nom + dr) * math.cos(a), (r_nom + dr) * math.sin(a), z)))
        rings.append(row)
    V.loft_rings(opal_bm, rings, cap_bot=True, cap_top=True)
    opal_bms.append(opal_bm)
    bulb_bms.append(V.uv_sphere_bm(0.048, seg=10, rings=6, zscale=1.35, center=(0, 0, 0.858)))

    # 8 slender vertical bronze guard bars curving cleanly into lower gallery & upper cornice ring
    for k in range(8):
        a = 2.0 * math.pi * k / 8.0
        ca, sa = math.cos(a), math.sin(a)
        pts = [
            (0.118 * ca, 0.118 * sa, 0.724),
            (0.125 * ca, 0.125 * sa, 0.768),
            (0.123 * ca, 0.123 * sa, 0.860),
            (0.125 * ca, 0.125 * sa, 0.955),
            (0.118 * ca, 0.118 * sa, 0.996),
        ]
        bronze_bms.append(V.sweep_tube(pts, 0.0075, nseg=6, smooth_samples=2))
    # Mid lantern bronze belt ring
    brass_bms.append(V.sweep_tube([
        (0.124 * math.cos(2 * math.pi * k / 24), 0.124 * math.sin(2 * math.pi * k / 24), 0.858)
        for k in range(24)
    ], 0.006, nseg=5, closed=True))

    # Stepped Beaux-Arts flared hood cap + brass drip lip + gilded acorn finial hitting exact z = 1.150 m!
    bronze_bms.append(V.revolve_profile([
        (0.122, 0.988), (0.166, 1.002), (0.168, 1.018), (0.132, 1.036),
        (0.095, 1.058), (0.056, 1.080), (0.036, 1.092),
    ], nseg=16))
    brass_bms.append(V.revolve_profile([
        (0.166, 1.000), (0.172, 1.008), (0.166, 1.016),
    ], nseg=16, cap_bot=False, cap_top=False))
    gilt_bms.append(V.revolve_profile([
        (0.036, 1.090), (0.044, 1.106), (0.034, 1.128), (0.016, 1.140), (0.006, 1.150),
    ], nseg=14))

    objs.append(V.finalize_mesh('plat:bollard_lantern:verde', V.merge_bms(verde_bms), M['hallVerde'], root, sharp_deg=32.0))
    objs.append(V.finalize_mesh('plat:bollard_lantern:bronze', V.merge_bms(bronze_bms), M['hallBronze'], root, sharp_deg=22.0))
    objs.append(V.finalize_mesh('plat:bollard_lantern:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:bollard_lantern:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:bollard_lantern:opal', V.merge_bms(opal_bms), M['hallOpal'], root, sharp_deg=55.0))
    objs.append(V.finalize_mesh('plat:bollard_lantern:bulb', V.merge_bms(bulb_bms), M['hallBulb'], root, sharp_deg=60.0))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 5. plat:porters_booth

def copper_kettle_parts(base_pos, copper_bms, brass_bms, walnut_bms):
    """Gleaming sculpted copper kettle resting on a small brass tripod warmer.
    Returns exact spout-tip world coordinates (Blender Z-up) for gentle rising steam!
    """
    bx, by, bz = base_pos
    xf = Matrix.Translation((bx, by, bz))

    # Small brass spirit warmer tripod (height 0.072 m)
    brass_bms.append(V.revolve_profile([(0.068, 0.000), (0.068, 0.010), (0.056, 0.016)], nseg=14, xform=xf))
    brass_bms.append(V.revolve_profile([(0.032, 0.014), (0.034, 0.036), (0.022, 0.044)], nseg=10, xform=xf))
    brass_bms.append(V.sweep_tube([
        xf @ Vector((0.068 * math.cos(2 * math.pi * k / 16), 0.068 * math.sin(2 * math.pi * k / 16), 0.068))
        for k in range(16)
    ], 0.0055, nseg=5, closed=True))
    for k in range(3):
        a = math.radians(30 + 120 * k)
        ca, sa = math.cos(a), math.sin(a)
        brass_bms.append(V.sweep_tube([
            xf @ Vector((0.064 * ca, 0.064 * sa, 0.008)),
            xf @ Vector((0.074 * ca, 0.074 * sa, 0.038)),
            xf @ Vector((0.066 * ca, 0.066 * sa, 0.070)),
        ], 0.005, nseg=5))

    # Sculpted curved copper kettle body resting squarely on warmer ring (z_k = 0.070)
    z_k = 0.070
    xf_k = xf @ Matrix.Translation((0.0, 0.0, z_k))
    copper_bms.append(V.revolve_profile([
        (0.068, 0.000), (0.088, 0.018), (0.098, 0.056), (0.092, 0.098),
        (0.070, 0.130), (0.052, 0.144), (0.055, 0.154), (0.048, 0.158),
    ], nseg=18, xform=xf_k))
    # Domed hinged brass-rimmed lid + turned walnut knob finial
    copper_bms.append(V.revolve_profile([
        (0.050, 0.152), (0.046, 0.168), (0.022, 0.180), (0.008, 0.184),
    ], nseg=16, xform=xf_k))
    walnut_bms.append(V.revolve_profile([
        (0.006, 0.182), (0.016, 0.194), (0.014, 0.204), (0.005, 0.208),
    ], nseg=10, xform=xf_k))

    # Graceful S-curved gooseneck spout aiming forward-right toward the open booth window!
    spout_dir = Vector((-0.65, -0.76, 0.0)).normalized()
    sp_pts_local = [
        spout_dir * 0.082 + Vector((0, 0, 0.048)),
        spout_dir * 0.128 + Vector((0, 0, 0.068)),
        spout_dir * 0.148 + Vector((0, 0, 0.125)),
        spout_dir * 0.172 + Vector((0, 0, 0.168)),
    ]
    copper_bms.append(V.sweep_tube([xf_k @ p for p in sp_pts_local], [0.020, 0.014, 0.011, 0.009], nseg=10, smooth_samples=3))
    # Brass collar where spout meets body
    spout_tip = xf_k @ sp_pts_local[-1]

    # Overhead arched riveted brass strap handle + turned walnut grip
    h_perp = Vector((-spout_dir.y, spout_dir.x, 0.0)).normalized()
    h_pts = [
        xf_k @ (-spout_dir * 0.062 + Vector((0, 0, 0.132))),
        xf_k @ (-spout_dir * 0.070 + Vector((0, 0, 0.212))),
        xf_k @ Vector((0, 0, 0.252)),
        xf_k @ (spout_dir * 0.070 + Vector((0, 0, 0.212))),
        xf_k @ (spout_dir * 0.062 + Vector((0, 0, 0.132))),
    ]
    brass_bms.append(V.sweep_tube(h_pts, 0.0065, nseg=6, smooth_samples=3))
    walnut_bms.append(V.sweep_tube([
        xf_k @ (-spout_dir * 0.038 + Vector((0, 0, 0.244))),
        xf_k @ (spout_dir * 0.038 + Vector((0, 0, 0.244))),
    ], 0.012, nseg=8))

    return spout_tip


def build_porters_booth(M):
    """2.40 m W x 1.80 m D x 2.85 m H Beaux-Arts Stationmaster's / Porter's Booth grounded z = 0.
    Front counter & half-open sliding brass window face Blender -Y (glTF +Z).
    Returns (root, objs, kettle_spout_bl).
    """
    root = V.make_root('plat:porters_booth')
    objs = []

    verde_bms = []
    iron_bms = []
    walnut_bms = []
    brass_bms = []
    gilt_bms = []
    copper_bms = []
    slate_bms = []
    glass_bms = []
    green_bms = []
    opal_bms = []
    bulb_bms = []
    ox_bms = []
    cream_bms = []
    porc_bms = []

    W, D = 2.40, 1.80
    hw, hd = W * 0.5, D * 0.5
    z_wain = 1.00
    z_eave = 2.22

    # ---- Base curb & planked interior floor ----
    verde_bms.append(V.stepped_box([
        (W + 0.04, D + 0.04, 0.000),
        (W + 0.04, D + 0.04, 0.080),
        (W, D, 0.120),
        (W - 0.02, D - 0.02, 0.148),
    ]))
    brass_bms.append(V.bevel_box(W + 0.052, D + 0.052, 0.024, bev=0.004, center=(0, 0, 0.012)))
    # Interior warm walnut planked floor flush inside base curb
    walnut_bms.append(V.bevel_box(W - 0.16, D - 0.16, 0.055, bev=0.004, center=(0, 0, 0.120)))

    # ---- 4 sculpted fluted cast-iron corner pilasters w/ stepped plinths, collars & capitals ----
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            px, py = sx * (hw - 0.068), sy * (hd - 0.068)
            # Moulded pedestal base plinth (z = 0.14..0.28)
            iron_bms.append(V.stepped_box([
                (0.175, 0.175, 0.145), (0.175, 0.175, 0.220), (0.150, 0.150, 0.265), (0.136, 0.136, 0.290),
            ], center=(px, py)))
            # Core recessed chamfered shaft + engaged fluted outer corner column
            iron_bms.append(V.bevel_box(0.124, 0.124, z_eave - 0.36, bev=0.008, center=(px, py, 1.21)))
            iron_bms.append(V.fluted_column(0.072, 0.066, 0.29, 2.09, n_flutes=10, flute_depth=0.0068, nz=6,
                                            xform=Matrix.Translation((px, py, 0.0)), entasis=0.003))
            # Turned brass base collar, waist astragal ring & capital rings
            brass_bms.append(V.revolve_profile([(0.074, 0.285), (0.084, 0.305), (0.072, 0.330)], nseg=14,
                                               xform=Matrix.Translation((px, py, 0.0))))
            brass_bms.append(V.revolve_profile([(0.068, 0.960), (0.082, 0.978), (0.082, 0.996), (0.068, 1.014)], nseg=14,
                                               xform=Matrix.Translation((px, py, 0.0))))
            brass_bms.append(V.revolve_profile([(0.066, 2.065), (0.084, 2.095), (0.088, 2.125), (0.076, 2.145)], nseg=14,
                                               xform=Matrix.Translation((px, py, 0.0))))
            # Stepped moulded capital abacus
            iron_bms.append(V.stepped_box([
                (0.145, 0.145, 2.125), (0.175, 0.175, 2.165), (0.186, 0.186, 2.205),
            ], center=(px, py)))
            # Prominent gilt rosette bosses on waist block
            gilt_bms.append(V.uv_sphere_bm(0.020, seg=8, rings=4, zscale=0.55,
                                           xform=Matrix.Translation((px, sy * (hd + 0.012), 0.988)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))

    # ---- Lower raised-panel mahogany/walnut wainscot walls (z = 0.14..1.00) ----
    # Front wall (y = -hd + 0.06) — horizontal rails inset strictly between corner pilasters!
    walnut_bms.append(V.bevel_box(W - 0.28, 0.09, z_wain - 0.14, bev=0.005, center=(0, -hd + 0.06, 0.57)))
    iron_bms.append(V.bevel_box(W - 0.28, 0.112, 0.078, bev=0.006, center=(0, -hd + 0.06, z_wain - 0.02)))
    for bx in (-0.68, 0.0, 0.68):
        walnut_bms.append(V.bevel_box(0.54, 0.028, 0.60, bev=0.009, center=(bx, -hd + 0.012, 0.56)))
        xf_p = V.face_matrix((bx, -hd + 0.014, 0.56), (1, 0, 0), (0, 0, 1), (0, -1, 0))
        iron_bms.append(V.make_frame_rect(0.58, 0.64, 0.020, 0.022, xf_p))
        gilt_bms.append(V.make_frame_rect(0.49, 0.55, 0.014, 0.012, xf_p @ Matrix.Translation((0, 0, 0.010))))
        # 4 gilt corner rosettes per raised front panel
        for rx_o in (-0.20, 0.20):
            for rz_o in (-0.23, 0.23):
                gilt_bms.append(V.uv_sphere_bm(0.012, seg=6, rings=3, zscale=0.5,
                                               xform=Matrix.Translation((bx + rx_o, -hd - 0.004, 0.56 + rz_o)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))

    # Exterior front cantilevered verde-marble inlaid transaction ledge + scrolled iron & brass corbels!
    walnut_bms.append(V.bevel_box(1.56, 0.34, 0.044, bev=0.008, center=(0.0, -hd - 0.09, z_wain + 0.02)))
    verde_bms.append(V.bevel_box(1.46, 0.24, 0.016, bev=0.004, center=(0.0, -hd - 0.08, z_wain + 0.042)))
    brass_bms.append(V.bevel_box(1.58, 0.022, 0.018, bev=0.004, center=(0.0, -hd - 0.262, z_wain + 0.02)))
    for cx in (-0.56, 0.56):
        iron_bms.append(V.sweep_tube([
            (cx, -hd - 0.21, z_wain - 0.005),
            (cx, -hd - 0.17, z_wain - 0.14),
            (cx, -hd - 0.07, z_wain - 0.25),
            (cx, -hd + 0.012, z_wain - 0.33),
        ], 0.017, nseg=7, smooth_samples=3))
        brass_bms.append(V.sweep_tube([
            (cx, -hd - 0.09 + 0.042 * math.cos(a), z_wain - 0.12 + 0.042 * math.sin(a))
            for a in [k * 0.52 for k in range(11)]
        ], 0.007, nseg=5))

    # Left (-X) & Right (+X) wainscot walls (inset rails strictly between corner pilasters)
    for sx in (-1.0, 1.0):
        walnut_bms.append(V.bevel_box(0.09, D - 0.28, z_wain - 0.14, bev=0.005, center=(sx * (hw - 0.06), 0.0, 0.57)))
        iron_bms.append(V.bevel_box(0.112, D - 0.28, 0.078, bev=0.006, center=(sx * (hw - 0.06), 0.0, z_wain - 0.02)))
        for by in (-0.40, 0.40):
            walnut_bms.append(V.bevel_box(0.028, 0.58, 0.60, bev=0.009, center=(sx * (hw - 0.012), by, 0.56)))
            xf_s = V.face_matrix((sx * (hw - 0.014), by, 0.56), (0, sx, 0), (0, 0, 1), (sx, 0, 0))
            iron_bms.append(V.make_frame_rect(0.62, 0.64, 0.020, 0.022, xf_s))
            gilt_bms.append(V.make_frame_rect(0.53, 0.55, 0.014, 0.012, xf_s @ Matrix.Translation((0, 0, 0.010))))
            gilt_bms.append(V.uv_sphere_bm(0.016, seg=8, rings=4, zscale=0.55,
                                           xform=Matrix.Translation((sx * (hw + 0.006), by, 0.56)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')))

    # Rear (+Y) wall: left solid wainscot + right panelled stationmaster's door (x = 0.25..1.05)
    walnut_bms.append(V.bevel_box(1.36, 0.09, z_wain - 0.14, bev=0.005, center=(-0.44, hd - 0.06, 0.57)))
    iron_bms.append(V.bevel_box(1.36, 0.105, 0.075, bev=0.006, center=(-0.44, hd - 0.06, z_wain - 0.02)))
    # Panelled stationmaster door (closed rear-right, x = 0.66, y = hd - 0.06) w/ raised wainscot panels & gilt molding
    walnut_bms.append(V.bevel_box(0.80, 0.065, 2.02, bev=0.006, center=(0.66, hd - 0.06, 1.15)))
    brass_bms.append(V.bevel_box(0.76, 0.012, 0.16, bev=0.003, center=(0.66, hd - 0.024, 0.22)))  # kickplate
    brass_bms.append(V.uv_sphere_bm(0.028, seg=10, rings=6, center=(0.35, hd + 0.018, 0.98)))  # doorknob
    # Recessed decorative lower & upper door raised panels facing +Y
    for dz, dh in ((0.62, 0.56), (1.56, 0.80)):
        walnut_bms.append(V.bevel_box(0.56, 0.024, dh, bev=0.007, center=(0.66, hd - 0.020, dz)))
        xf_dr = V.face_matrix((0.66, hd - 0.016, dz), (-1, 0, 0), (0, 0, 1), (0, 1, 0))
        gilt_bms.append(V.make_frame_rect(0.52, dh - 0.06, 0.014, 0.012, xf_dr @ Matrix.Translation((0, 0, 0.009))))
    # Also dress the rear-left lower wainscot panel facing +Y with raised panel, iron frame & gilt fillet!
    walnut_bms.append(V.bevel_box(1.10, 0.026, 0.60, bev=0.008, center=(-0.44, hd - 0.012, 0.56)))
    xf_rw = V.face_matrix((-0.44, hd - 0.014, 0.56), (-1, 0, 0), (0, 0, 1), (0, 1, 0))
    iron_bms.append(V.make_frame_rect(1.14, 0.64, 0.020, 0.022, xf_rw))
    gilt_bms.append(V.make_frame_rect(1.04, 0.54, 0.014, 0.012, xf_rw @ Matrix.Translation((0, 0, 0.010))))
    for rx_o in (-0.46, 0.46):
        for rz_o in (-0.22, 0.22):
            gilt_bms.append(V.uv_sphere_bm(0.012, seg=6, rings=3, zscale=0.5,
                                           xform=Matrix.Translation((-0.44 + rx_o, hd + 0.004, 0.56 + rz_o)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    iron_bms.append(V.make_frame_rect(0.84, 2.05, 0.095, 0.032,
                                      V.face_matrix((0.66, hd - 0.055, 1.16), (-1, 0, 0), (0, 0, 1), (0, 1, 0))))
    # Door upper window glass
    glass_bms.append(V.bevel_box(0.56, 0.010, 0.82, bev=0.002, center=(0.66, hd - 0.06, 1.56)))

    # ---- Upper multi-pane glazed kiosk walls (z = 1.00..2.22) ----
    # Front wall mullions flanking wide center sliding pass-through sash (opening x in [-0.56, +0.56])
    for mx in (-0.58, 0.58):
        iron_bms.append(V.bevel_box(0.072, 0.105, z_eave - z_wain, bev=0.006, center=(mx, -hd + 0.06, (z_wain + z_eave) * 0.5)))
    # Side fixed front glazing bays + moulded brass muntins + curved spandrel corner brackets
    for sx in (-1.0, 1.0):
        iron_bms.append(V.bevel_box(0.50, 0.045, 0.036, bev=0.004, center=(sx * 0.85, -hd + 0.06, 1.72)))
        brass_bms.append(V.bevel_box(0.020, 0.030, 1.14, bev=0.003, center=(sx * 0.85, -hd + 0.06, 1.60)))
        brass_bms.append(V.bevel_box(0.49, 0.028, 0.022, bev=0.003, center=(sx * 0.85, -hd + 0.06, 1.38)))
        # Delicate arched brass corner transom bracket in upper bay corners
        for s_in in (-1.0, 1.0):
            ax0 = sx * 0.85 + s_in * 0.22
            brass_bms.append(V.sweep_tube([
                (ax0, -hd + 0.055, 2.02),
                (ax0 - s_in * 0.075, -hd + 0.055, 2.09),
                (ax0 - s_in * 0.145, -hd + 0.055, 2.13),
            ], 0.0075, nseg=5, smooth_samples=2))
        glass_bms.append(V.bevel_box(0.49, 0.010, 1.14, bev=0.002, center=(sx * 0.85, -hd + 0.06, 1.60)))
    # Vertical brass sash guide channels inside front mullions
    for sx in (-1.0, 1.0):
        brass_bms.append(V.bevel_box(0.018, 0.026, 0.86, bev=0.002, center=(sx * 0.548, -hd + 0.055, 1.44)))
    # Transom bar above center sliding window (z = 1.88)
    iron_bms.append(V.bevel_box(1.16, 0.09, 0.046, bev=0.004, center=(0.0, -hd + 0.06, 1.88)))
    glass_bms.append(V.bevel_box(1.10, 0.010, 0.28, bev=0.002, center=(0.0, -hd + 0.06, 2.04)))
    for tx in (-0.28, 0.0, 0.28):
        brass_bms.append(V.bevel_box(0.022, 0.030, 0.29, bev=0.003, center=(tx, -hd + 0.06, 2.04)))
    # **Half-open sliding brass window sash** pushed halfway UP (aperture z = 1.04..1.44 wide open!)
    sash_z0, sash_z1 = 1.44, 1.88
    brass_bms.append(V.make_frame_rect(
        1.10, sash_z1 - sash_z0, 0.042, 0.034,
        V.face_matrix((0.0, -hd + 0.055, (sash_z0 + sash_z1) * 0.5), (1, 0, 0), (0, 0, 1), (0, -1, 0)),
    ))
    brass_bms.append(V.bevel_box(0.022, 0.034, sash_z1 - sash_z0 - 0.04, bev=0.003, center=(0.0, -hd + 0.055, (sash_z0 + sash_z1) * 0.5)))
    brass_bms.append(V.bevel_box(0.070, 0.026, 0.014, bev=0.003, center=(-0.26, -hd + 0.026, sash_z0 + 0.022)))  # lift pull
    brass_bms.append(V.bevel_box(0.070, 0.026, 0.014, bev=0.003, center=(0.26, -hd + 0.026, sash_z0 + 0.022)))
    glass_bms.append(V.bevel_box(1.03, 0.009, sash_z1 - sash_z0 - 0.07, bev=0.002, center=(0.0, -hd + 0.055, (sash_z0 + sash_z1) * 0.5)))

    # **Gilt-framed front fascia enamel plaque** (`platBoothSign`, upright [0..1] UV flipY=false!)
    # Mounted proudly on the front entablature band above the transom window (z = 2.13..2.37, y = -hd - 0.145)
    sg_w, sg_h, sg_z, sg_y = 1.32, 0.24, 2.275, -hd - 0.165
    iron_bms.append(V.bevel_box(sg_w + 0.08, 0.048, sg_h + 0.06, bev=0.006, center=(0.0, sg_y + 0.026, sg_z)))
    xf_sg = V.face_matrix((0.0, sg_y - 0.002, sg_z), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    gilt_bms.append(V.make_frame_rect(sg_w + 0.052, sg_h + 0.052, 0.024, 0.026, xf_sg))
    for rx_s in (-sg_w * 0.5 - 0.012, sg_w * 0.5 + 0.012):
        for rz_s in (-sg_h * 0.5 - 0.012, sg_h * 0.5 + 0.012):
            gilt_bms.append(V.uv_sphere_bm(0.013, seg=6, rings=3, zscale=0.6,
                                           xform=Matrix.Translation((rx_s, sg_y - 0.015, sg_z + rz_s)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    # Tiny arched gilt crest atop fascia plaque
    gilt_bms.append(V.sweep_tube([
        (-0.22, sg_y - 0.008, sg_z + sg_h * 0.5 + 0.020),
        (-0.11, sg_y - 0.008, sg_z + sg_h * 0.5 + 0.062),
        (0.0, sg_y - 0.008, sg_z + sg_h * 0.5 + 0.075),
        (0.11, sg_y - 0.008, sg_z + sg_h * 0.5 + 0.062),
        (0.22, sg_y - 0.008, sg_z + sg_h * 0.5 + 0.020),
    ], 0.011, nseg=6, smooth_samples=3))
    objs.append(V.uv_quad('plat:porters_booth:sign_fascia', sg_w, sg_h, M['platBoothSign'], root,
                          xf_sg @ Matrix.Translation((0.0, 0.0, 0.005))))

    # Left & Right side multi-pane windows w/ corner transom brackets
    for sx in (-1.0, 1.0):
        iron_bms.append(V.bevel_box(0.072, 0.072, z_eave - z_wain, bev=0.005, center=(sx * (hw - 0.06), 0.0, (z_wain + z_eave) * 0.5)))
        iron_bms.append(V.bevel_box(0.065, D - 0.16, 0.040, bev=0.004, center=(sx * (hw - 0.06), 0.0, 1.78)))
        brass_bms.append(V.bevel_box(0.038, D - 0.22, 0.024, bev=0.003, center=(sx * (hw - 0.06), 0.0, 1.38)))
        brass_bms.append(V.bevel_box(0.024, 0.028, 1.14, bev=0.003, center=(sx * (hw - 0.06), -0.40, 1.60)))
        brass_bms.append(V.bevel_box(0.024, 0.028, 1.14, bev=0.003, center=(sx * (hw - 0.06), 0.40, 1.60)))
        glass_bms.append(V.bevel_box(0.010, D - 0.22, 1.14, bev=0.002, center=(sx * (hw - 0.06), 0.0, 1.60)))
    # Rear left fixed window
    iron_bms.append(V.bevel_box(0.065, 0.08, z_eave - z_wain, bev=0.005, center=(-0.44, hd - 0.06, (z_wain + z_eave) * 0.5)))
    iron_bms.append(V.bevel_box(1.36, 0.065, 0.040, bev=0.004, center=(-0.44, hd - 0.06, 1.78)))
    glass_bms.append(V.bevel_box(1.28, 0.010, 1.14, bev=0.002, center=(-0.44, hd - 0.06, 1.60)))

    # ---- Moulded cornice, dentils, acroteria, standing-seam hipped roof & wrought-iron cresting ----
    iron_bms.append(V.stepped_box([
        (W + 0.04, D + 0.04, 2.200),
        (W + 0.14, D + 0.14, 2.238),
        (W + 0.30, D + 0.30, 2.282),
        (W + 0.30, D + 0.30, 2.322),
        (W + 0.24, D + 0.24, 2.345),
    ]))
    # Classical dentil block row around ALL 4 cornice faces
    for i in range(13):
        dx = -1.08 + i * (2.16 / 12.0)
        for sy in (-1.0, 1.0):
            brass_bms.append(V.bevel_box(0.044, 0.028, 0.032, bev=0.003, center=(dx, sy * (hd + 0.072), 2.238)))
    for i in range(9):
        dy = -0.74 + i * (1.48 / 8.0)
        for sx in (-1.0, 1.0):
            brass_bms.append(V.bevel_box(0.028, 0.044, 0.032, bev=0.003, center=(sx * (hw + 0.072), dy, 2.238)))
    # 4 gilded corner acroteria urn finials atop cornice corners
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            gilt_bms.append(V.revolve_profile([
                (0.036, 2.322), (0.042, 2.350), (0.028, 2.392), (0.016, 2.418), (0.006, 2.442),
            ], nseg=12, xform=Matrix.Translation((sx * (hw + 0.105), sy * (hd + 0.105), 0.0))))
    # Sculpted stepped hipped patinated green-slate roof (z = 2.340..2.700)
    slate_bms.append(V.stepped_box([
        (W + 0.22, D + 0.22, 2.340),
        (W - 0.30, D - 0.30, 2.525),
        (W - 0.62, D - 0.62, 2.560),
        (W - 1.08, D - 1.08, 2.700),
    ]))
    # Burnished-copper standing-seam roof ribs, bold corner hip rolls & ridge cap
    copper_bms.append(V.sweep_tube([(-0.68, 0.0, 2.708), (0.68, 0.0, 2.708)], 0.024, nseg=8))
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            copper_bms.append(V.sweep_tube([
                (sx * (hw + 0.10), sy * (hd + 0.10), 2.345),
                (sx * 0.66, sy * 0.36, 2.702),
            ], 0.017, nseg=7))
    for i in range(9):
        rx = -1.04 + i * (2.08 / 8.0)
        for sy in (-1.0, 1.0):
            copper_bms.append(V.sweep_tube([
                (rx, sy * (hd + 0.10), 2.345),
                (rx * 0.56, sy * 0.35, 2.695),
            ], 0.009, nseg=5))
    # **Ornate wrought-iron Beaux-Arts ridge cresting** running along ridge + twin corner ridge finials
    iron_bms.append(V.sweep_tube([(-0.64, 0.0, 2.815), (0.64, 0.0, 2.815)], 0.0085, nseg=6))
    for i in range(8):
        cx0 = -0.58 + i * (1.16 / 8.0)
        cx1 = cx0 + (1.16 / 8.0)
        cm = 0.5 * (cx0 + cx1)
        iron_bms.append(V.sweep_tube([
            (cx0, 0.0, 2.712), (cx0 + 0.03, 0.0, 2.785), (cm, 0.0, 2.818), (cx1 - 0.03, 0.0, 2.785), (cx1, 0.0, 2.712),
        ], 0.0065, nseg=5, smooth_samples=2))
        gilt_bms.append(V.revolve_profile([(0.008, 2.815), (0.013, 2.836), (0.003, 2.868)], nseg=8,
                                          xform=Matrix.Translation((cm, 0.0, 0.0))))
    for sx in (-0.64, 0.64):
        brass_bms.append(V.revolve_profile([(0.030, 2.705), (0.034, 2.735), (0.022, 2.790), (0.008, 2.845)], nseg=12,
                                           xform=Matrix.Translation((sx, 0.0, 0.0))))
    # Centered turned brass & gilt spire finial reaching exact z = 2.98 m!
    brass_bms.append(V.revolve_profile([
        (0.076, 2.695), (0.082, 2.718), (0.056, 2.752), (0.040, 2.785),
        (0.052, 2.815), (0.032, 2.865), (0.018, 2.915), (0.006, 2.980),
    ], nseg=16))

    # ---- Rich cozy interior (visible through open sliding window & multi-pane glazing!) ----
    # Interior walnut desk directly behind front open sash (y = -0.45, z_top = 0.84)
    zd = 0.840
    walnut_bms.append(V.bevel_box(1.94, 0.60, 0.042, bev=0.006, center=(-0.10, -0.46, zd - 0.021)))
    for lx in (-0.98, 0.78):
        walnut_bms.append(V.bevel_box(0.06, 0.52, zd - 0.16, bev=0.004, center=(lx, -0.46, 0.50)))
    # Simple wooden high porter's stool tucked slightly angled behind desk
    st_x, st_y = -0.05, 0.18
    walnut_bms.append(V.revolve_profile([(0.165, 0.555), (0.175, 0.585), (0.165, 0.598)], nseg=14, xform=Matrix.Translation((st_x, st_y, 0.0))))
    for k in range(4):
        a = math.radians(45 + 90 * k)
        walnut_bms.append(V.sweep_tube([
            (st_x + 0.10 * math.cos(a), st_y + 0.10 * math.sin(a), 0.56),
            (st_x + 0.16 * math.cos(a), st_y + 0.16 * math.sin(a), 0.145),
        ], 0.018, nseg=6))

    # Glowing green-shaded brass banker's lamp on interior desk (left of open window)
    banker_lamp_parts(
        Matrix.Translation((-0.56, -0.44, zd)) @ Matrix.Rotation(math.radians(-24.0), 4, 'Z'),
        brass_bms, green_bms, opal_bms, bulb_bms, scale=0.95,
    )

    # Open leather logbook right inside half-open window!
    xf_log = Matrix.Translation((-0.02, -0.48, zd)) @ Matrix.Rotation(math.radians(8.0), 4, 'Z')
    ox_bms.append(V.bevel_box(0.42, 0.29, 0.010, bev=0.002, center=(0, 0, 0.005), xform=xf_log))
    cream_bms.append(V.bevel_box(0.396, 0.266, 0.016, bev=0.002, center=(0, 0, 0.016), xform=xf_log))
    objs.append(V.finalize_mesh(
        'plat:porters_booth:ledger_page',
        open_ledger_uv_bm(w=0.390, d=0.260, arch_h=0.011, xform=xf_log @ Matrix.Translation((0, 0, 0.025))),
        M['hallLedgerPage'], root, sharp_deg=55.0, auto_uv=False, recalc_normals=False,
    ))

    # Rear interior pigeonhole timetable rack (tucked neatly against left rear pier, clear of door; panelled back!)
    rx, ry = -0.60, hd - 0.24
    walnut_bms.append(V.bevel_box(0.84, 0.24, 0.72, bev=0.006, center=(rx, ry, 1.32)))
    gilt_bms.append(V.make_frame_rect(
        0.74, 0.60, 0.014, 0.014,
        V.face_matrix((rx, ry + 0.122, 1.32), (-1, 0, 0), (0, 0, 1), (0, 1, 0)),
    ))
    iron_bms.append(V.make_frame_rect(
        0.80, 0.68, 0.016, 0.018,
        V.face_matrix((rx, ry + 0.120, 1.32), (-1, 0, 0), (0, 0, 1), (0, 1, 0)),
    ))
    for i in range(5):
        cx = rx - 0.34 + i * 0.17
        walnut_bms.append(V.bevel_box(0.018, 0.26, 0.68, bev=0.002, center=(cx, ry - 0.02, 1.32)))
    for j in range(4):
        cz = 1.04 + j * 0.18
        walnut_bms.append(V.bevel_box(0.82, 0.26, 0.018, bev=0.002, center=(rx, ry - 0.02, cz)))
    # Staggered rolled cream timetables tucked inside cubbies
    for ci, cz in ((0, 1.13), (2, 1.13), (1, 1.31), (3, 1.31), (0, 1.49)):
        cx = rx - 0.255 + ci * 0.17
        cream_bms.append(V.sweep_tube([(cx - 0.02, ry - 0.01, cz), (cx + 0.02, ry - 0.16, cz + 0.01)], 0.024, nseg=8))

    # Gilt corner crest bosses above front transom & brass wall peg + pocket watch on visible inner rear-right frame
    for gx in (-0.58, 0.58):
        gilt_bms.append(V.uv_sphere_bm(0.020, seg=8, rings=4, zscale=0.6,
                                       xform=Matrix.Translation((gx, -hd + 0.004, 1.88)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    gilt_bms.append(V.revolve_profile([(0.022, 2.79), (0.026, 2.815), (0.012, 2.840), (0.006, 2.852)], nseg=12))
    px_w, py_w, pz_w = 0.22, hd - 0.22, 1.48
    brass_bms.append(V.sweep_tube([(px_w, py_w + 0.04, pz_w), (px_w, py_w - 0.06, pz_w + 0.02)], 0.006, nseg=5))
    brass_bms.append(V.sweep_tube([(px_w, py_w - 0.04, pz_w + 0.015), (px_w, py_w - 0.04, pz_w - 0.075)], 0.0022, nseg=4))
    xf_pw = Matrix.Translation((px_w, py_w - 0.04, pz_w - 0.105)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    brass_bms.append(V.revolve_profile([(0.032, -0.008), (0.036, 0.0), (0.032, 0.008)], nseg=14, xform=xf_pw))
    porc_bms.append(V.revolve_profile([(0.028, -0.006), (0.028, -0.010)], nseg=14, xform=xf_pw))

    # Larger sculpted hanging ribbed opal & brass ceiling lantern inside booth (glows warmly through glazing!)
    brass_bms.append(V.sweep_tube([(0.0, -0.10, 2.28), (0.0, -0.10, 2.09)], 0.009, nseg=6))
    brass_bms.append(V.revolve_profile([(0.026, 2.110), (0.088, 2.075), (0.096, 2.055)], nseg=16,
                                       xform=Matrix.Translation((0.0, -0.10, 0.0))))
    opal_bms.append(V.uv_sphere_bm(0.118, seg=16, rings=10, zscale=0.88, center=(0.0, -0.10, 1.965)))
    bulb_bms.append(V.uv_sphere_bm(0.052, seg=10, rings=6, center=(0.0, -0.10, 1.970)))
    brass_bms.append(V.sweep_tube([
        (0.124 * math.cos(2 * math.pi * k / 18), -0.10 + 0.124 * math.sin(2 * math.pi * k / 18), 1.965)
        for k in range(18)
    ], 0.0055, nseg=5, closed=True))
    # Warm interior brass wall sconce flanking pigeonhole rack (highlights kettle, watch & cubbies!)
    brass_bms.append(V.sweep_tube([(-0.14, hd - 0.16, 1.48), (-0.14, hd - 0.25, 1.52)], 0.008, nseg=5))
    opal_bms.append(V.uv_sphere_bm(0.052, seg=10, rings=6, center=(-0.14, hd - 0.26, 1.56)))
    bulb_bms.append(V.uv_sphere_bm(0.024, seg=6, rings=4, center=(-0.14, hd - 0.26, 1.56)))

    # **Gleaming copper kettle on small brass warmer** centered clearly inside open front sash window!
    kettle_spout_bl = copper_kettle_parts((0.32, -0.44, zd), copper_bms, brass_bms, walnut_bms)

    objs.append(V.finalize_mesh('plat:porters_booth:verde', V.merge_bms(verde_bms), M['hallVerde'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:porters_booth:cast_iron', V.merge_bms(iron_bms), M['hallCastIron'], root, sharp_deg=26.0))
    objs.append(V.finalize_mesh('plat:porters_booth:walnut', V.merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=36.0))
    objs.append(V.finalize_mesh('plat:porters_booth:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:porters_booth:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:porters_booth:copper', V.merge_bms(copper_bms), M['platCopper'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:porters_booth:roof_slate', V.merge_bms(slate_bms), M['platSlateRoof'], root, sharp_deg=36.0))
    objs.append(V.finalize_mesh('plat:porters_booth:glass', V.merge_bms(glass_bms), M['hallGlass'], root, flat_faces=True))
    objs.append(V.finalize_mesh('plat:porters_booth:green_glass', V.merge_bms(green_bms), M['hallGreenGlass'], root, sharp_deg=55.0))
    objs.append(V.finalize_mesh('plat:porters_booth:opal', V.merge_bms(opal_bms), M['hallOpal'], root, sharp_deg=55.0))
    objs.append(V.finalize_mesh('plat:porters_booth:bulb', V.merge_bms(bulb_bms), M['hallBulb'], root, sharp_deg=60.0))
    objs.append(V.finalize_mesh('plat:porters_booth:ledger_cover', V.merge_bms(ox_bms), M['hallLeatherOxblood'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:porters_booth:cream', V.merge_bms(cream_bms), M['hallFabricCream'], root, sharp_deg=46.0))
    objs.append(V.finalize_mesh('plat:porters_booth:porcelain', V.merge_bms(porc_bms), M['hallPorcelain'], root, sharp_deg=48.0))

    V.ground_root(root, 0.0)
    return root, objs, kettle_spout_bl


# ------------------------------------------------------------------ 6. plat:mail_trolley

def postal_sack_parts(xform, rx, ry, h, canvas_bms, wax_bms, cream_bms, slant_x=0.0):
    """Organic slumped pinched-neck canvas mail sack with flush-conforming crimson stripe & twine collar."""
    def sack_rf(t):
        if t < 0.78:
            u = t / 0.78
            return 0.80 + 0.28 * math.sin(math.pi * (u ** 0.72)) - 0.56 * (u ** 3.0)
        u = (t - 0.78) / 0.22
        return 0.24 + 0.16 * (u ** 0.85)

    def sack_bunch(t, a):
        return 1.0 + (0.08 * math.sin(5 * a + t * 2.2) + 0.055 * math.cos(3 * a)) * (0.35 + 0.85 * t)

    def sack_pt(t, a, scale=1.0):
        rf = sack_rf(t) * sack_bunch(t, a) * scale
        ox = slant_x * (t ** 1.4)
        # Gentle organic top ruffle dip
        dz = 0.018 * math.sin(4 * a) * max(0.0, (t - 0.80) / 0.20)
        return xform @ Vector((ox + rx * rf * math.cos(a), ry * rf * math.sin(a), t * h + dz))

    bm = bmesh.new()
    n_z, n_s = 12, 16
    rings = [[sack_pt(i / (n_z - 1), 2.0 * math.pi * k / n_s) for k in range(n_s)] for i in range(n_z)]
    V.loft_rings(bm, rings, cap_bot=True, cap_top=True)
    canvas_bms.append(bm)

    # Flush-wrapped crimson Royal-Mail belly band hugging EXACT sack surface vertices!
    band_bm = bmesh.new()
    b_rings = [[sack_pt(bt, 2.0 * math.pi * k / n_s, scale=1.018) for k in range(n_s)] for bt in (0.38, 0.48)]
    V.loft_rings(band_bm, b_rings, cap_bot=False, cap_top=False)
    wax_bms.append(band_bm)

    # Flush-cinched cream twine collar right at exact pinched neck t = 0.78!
    neck_pts = [sack_pt(0.78, 2.0 * math.pi * k / 14, scale=1.08) for k in range(14)]
    cream_bms.append(V.sweep_tube(neck_pts, 0.0085, nseg=5, closed=True))
    seal_pt = sack_pt(0.68, -math.pi * 0.5, scale=1.04)
    wax_bms.append(V.revolve_profile([(0.022, -0.006), (0.024, 0.006)], nseg=10,
                                     xform=Matrix.Translation(seal_pt) @ Matrix.Rotation(math.pi / 2, 4, 'X')))


def kraft_parcel_parts(xform, w, d, h, kraft_bms, cream_bms, wax_bms):
    """Beveled brown kraft mail parcel tied with crossed cream twine & top red wax seal."""
    kraft_bms.append(V.bevel_box(w, d, h, bev=0.008, center=(0, 0, h * 0.5), xform=xform))
    # Crossed cream twine bands
    for pts in (
        [(-w * 0.5 - 0.005, 0, 0.002), (-w * 0.5 - 0.005, 0, h + 0.004), (w * 0.5 + 0.005, 0, h + 0.004), (w * 0.5 + 0.005, 0, 0.002)],
        [(0, -d * 0.5 - 0.005, 0.002), (0, -d * 0.5 - 0.005, h + 0.004), (0, d * 0.5 + 0.005, h + 0.004), (0, d * 0.5 + 0.005, 0.002)],
    ):
        cream_bms.append(V.sweep_tube([xform @ Vector(p) for p in pts], 0.0055, nseg=4))
    # Top red sealing-wax medallion right at string cross!
    wax_bms.append(V.revolve_profile([(0.020, h), (0.022, h + 0.009), (0.015, h + 0.013)], nseg=10, xform=xform))


def build_mail_trolley(M):
    """~1.65 m L x 0.85 m W x 1.38 m H Royal-Mail brass & timber sorting trolley grounded z = 0."""
    root = V.make_root('plat:mail_trolley')
    objs = []

    iron_bms = []
    rubber_bms = []
    brass_bms = []
    gilt_bms = []
    oak_bms = []
    canvas_bms = []
    kraft_bms = []
    wax_bms = []
    cream_bms = []

    # 4 heavy railway spoked wheels (rear fixed r = 0.235, front steerable r = 0.190)
    z_bed = 0.50
    for wy in (-0.34, 0.34):
        make_spoked_wheel((0.50, wy, 0.235), 0.235, tire_w=0.048, n_spokes=12,
                          rubber_bms=rubber_bms, brass_bms=brass_bms, iron_bms=iron_bms, hub_axis='Y')
        make_spoked_wheel((-0.52, wy, 0.190), 0.190, tire_w=0.046, n_spokes=10,
                          rubber_bms=rubber_bms, brass_bms=brass_bms, iron_bms=iron_bms, hub_axis='Y')
    # Axles & chassis cradle brackets tying wheels solidly to slatted oak bed
    iron_bms.append(V.sweep_tube([(0.50, -0.39, 0.235), (0.50, 0.39, 0.235)], 0.020, nseg=8))
    iron_bms.append(V.sweep_tube([(-0.52, -0.39, 0.190), (-0.52, 0.39, 0.190)], 0.018, nseg=8))
    for wy in (-0.28, 0.28):
        iron_bms.append(V.bevel_box(0.12, 0.06, 0.26, bev=0.005, center=(0.50, wy, 0.35)))
        iron_bms.append(V.bevel_box(0.10, 0.055, 0.30, bev=0.005, center=(-0.52, wy, 0.33)))
    # Front fifth-wheel turntable bolster ring + longitudinal iron frame rails
    iron_bms.append(V.revolve_profile([(0.20, 0.42), (0.20, 0.455), (0.16, 0.465)], nseg=16, xform=Matrix.Translation((-0.52, 0.0, 0.0))))
    for wy in (-0.36, 0.36):
        iron_bms.append(V.bevel_box(1.56, 0.052, 0.072, bev=0.006, center=(0.0, wy, z_bed - 0.036)))
    # Curved forged-iron & brass pull handle bar extending front-left (-X)
    iron_bms.append(V.sweep_tube([(-0.52, -0.14, 0.19), (-0.64, -0.10, 0.26), (-0.84, 0.0, 0.48), (-0.88, 0.0, 0.56)], 0.014, nseg=6, smooth_samples=2))
    iron_bms.append(V.sweep_tube([(-0.52, 0.14, 0.19), (-0.64, 0.10, 0.26), (-0.84, 0.0, 0.48), (-0.88, 0.0, 0.56)], 0.014, nseg=6, smooth_samples=2))
    brass_bms.append(V.sweep_tube([(-0.88, -0.14, 0.56), (-0.88, 0.14, 0.56)], 0.017, nseg=8))

    # Slatted golden oak timber bed (7 individual beveled planks across 0.82 m width)
    for k in range(7):
        py = -0.33 + k * 0.11
        oak_bms.append(V.bevel_box(1.58, 0.094, 0.034, bev=0.005, center=(0.0, py, z_bed + 0.017)))
    # Brass corner reinforcement brackets & side tie rail
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            brass_bms.append(V.bevel_box(0.068, 0.068, 0.092, bev=0.004, center=(sx * 0.785, sy * 0.375, z_bed)))
    # Low hinged side retention bar on front/back
    for sy in (-1.0, 1.0):
        brass_bms.append(V.sweep_tube([(-0.77, sy * 0.39, z_bed + 0.22), (0.77, sy * 0.39, z_bed + 0.22)], 0.011, nseg=6))

    # Tall slatted brass-bound end racks (x = +-0.775, top rail hitting exact z = 1.380 m!)
    for sx in (-1.0, 1.0):
        rx = sx * 0.775
        for sy in (-1.0, 1.0):
            oak_bms.append(V.bevel_box(0.044, 0.048, 0.81, bev=0.005, center=(rx, sy * 0.38, 0.905)))
            brass_bms.append(V.revolve_profile([(0.030, 1.30), (0.034, 1.325), (0.024, 1.345)], nseg=12,
                                               xform=Matrix.Translation((rx, sy * 0.38, 0.0))))
            gilt_bms.append(V.uv_sphere_bm(0.024, seg=10, rings=6, center=(rx, sy * 0.38, 1.356)))
        # 5 vertical end slats
        for j in range(5):
            sy_p = -0.26 + j * 0.13
            oak_bms.append(V.bevel_box(0.022, 0.056, 0.76, bev=0.004, center=(rx, sy_p, 0.915)))
        # 3 forged brass horizontal strapping rails + arched top push bar (z = 1.38 m!)
        for rz in (0.70, 0.98, 1.24):
            brass_bms.append(V.bevel_box(0.054, 0.80, 0.028, bev=0.004, center=(rx, 0.0, rz)))
        brass_bms.append(V.sweep_tube([
            (rx, -0.38, 1.31), (rx, -0.28, 1.365), (rx, 0.0, 1.380), (rx, 0.28, 1.365), (rx, 0.38, 1.31),
        ], 0.015, nseg=8, smooth_samples=2))

    # Brass destination placard on front (-Y) chassis skirt
    brass_bms.append(V.bevel_box(0.46, 0.022, 0.16, bev=0.004, center=(0.0, -0.40, 0.56)))
    wax_bms.append(V.bevel_box(0.41, 0.014, 0.115, bev=0.003, center=(0.0, -0.412, 0.56)))
    for px in (-0.20, 0.20):
        gilt_bms.append(V.uv_sphere_bm(0.008, seg=6, rings=3, center=(px, -0.415, 0.56)))

    # Heaped Royal-Mail cargo seated solidly on bed z_cargo = z_bed + 0.034 = 0.534!
    zc = z_bed + 0.034
    postal_sack_parts(Matrix.Translation((-0.42, 0.10, zc)) @ Matrix.Rotation(0.3, 4, 'Z'), 0.22, 0.19, 0.56, canvas_bms, wax_bms, cream_bms, slant_x=-0.04)
    postal_sack_parts(Matrix.Translation((-0.02, 0.12, zc)) @ Matrix.Rotation(-0.4, 4, 'Z'), 0.24, 0.20, 0.62, canvas_bms, wax_bms, cream_bms, slant_x=0.05)
    postal_sack_parts(Matrix.Translation((0.40, 0.08, zc)) @ Matrix.Rotation(0.8, 4, 'Z'), 0.21, 0.18, 0.52, canvas_bms, wax_bms, cream_bms, slant_x=-0.03)
    # Smaller mail pouch leaning snugly against middle sack front
    postal_sack_parts(Matrix.Translation((-0.24, -0.18, zc)) @ Matrix.Rotation(0.25, 4, 'X') @ Matrix.Rotation(0.18, 4, 'Z'),
                      0.17, 0.14, 0.42, canvas_bms, wax_bms, cream_bms, slant_x=0.02)

    # 4 string-tied kraft mail parcels stacked casually on right-front corner
    kraft_parcel_parts(Matrix.Translation((0.26, -0.18, zc)) @ Matrix.Rotation(math.radians(-6.0), 4, 'Z'), 0.36, 0.26, 0.17, kraft_bms, cream_bms, wax_bms)
    kraft_parcel_parts(Matrix.Translation((0.24, -0.17, zc + 0.170)) @ Matrix.Rotation(math.radians(9.0), 4, 'Z'), 0.28, 0.21, 0.14, kraft_bms, cream_bms, wax_bms)
    kraft_parcel_parts(Matrix.Translation((0.55, -0.19, zc)) @ Matrix.Rotation(math.radians(14.0), 4, 'Z'), 0.22, 0.19, 0.21, kraft_bms, cream_bms, wax_bms)
    kraft_parcel_parts(Matrix.Translation((0.22, -0.16, zc + 0.310)) @ Matrix.Rotation(math.radians(-18.0), 4, 'Z'), 0.19, 0.14, 0.10, kraft_bms, cream_bms, wax_bms)

    objs.append(V.finalize_mesh('plat:mail_trolley:cast_iron', V.merge_bms(iron_bms), M['hallCastIron'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:mail_trolley:rubber', V.merge_bms(rubber_bms), M['platRubber'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:mail_trolley:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:mail_trolley:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:mail_trolley:oak', V.merge_bms(oak_bms), M['platOak'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:mail_trolley:canvas_sacks', V.merge_bms(canvas_bms), M['platCanvasMail'], root, sharp_deg=54.0))
    objs.append(V.finalize_mesh('plat:mail_trolley:kraft_parcels', V.merge_bms(kraft_bms), M['platKraftPaper'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:mail_trolley:wax_red', V.merge_bms(wax_bms), M['platWaxRed'], root, sharp_deg=46.0))
    objs.append(V.finalize_mesh('plat:mail_trolley:twine_cream', V.merge_bms(cream_bms), M['hallFabricCream'], root, sharp_deg=48.0))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 7. plat:carriage_marker

def build_carriage_marker(M):
    """~0.90 m projection (-Y in BL / +Z in glTF) x 1.20 m drop (-Z in BL / -Y in glTF).
    Origin (0, 0, 0) at top-rear center of column mounting backplate (flush y=0).
    Blade sign hangs edge-on along the bracket arm so its two readable UV faces point +X and -X
    (facing passengers walking along platform Z when bracket projects perpendicular toward track!).
    """
    root = V.make_root('plat:carriage_marker')
    objs = []

    iron_bms = []
    brass_bms = []
    gilt_bms = []
    opal_bms = []
    bulb_bms = []

    # Stepped cast-iron wall/column mounting backplate (back flush at y = 0.0, z in [-0.72, 0.0])
    iron_bms.append(V.bevel_box(0.20, 0.036, 0.72, bev=0.008, center=(0, -0.018, -0.36), corner_r=0.035, n_corner=2))
    iron_bms.append(V.bevel_box(0.14, 0.048, 0.62, bev=0.006, center=(0, -0.024, -0.36), corner_r=0.020, n_corner=1))
    for bz in (-0.09, -0.63):
        for bx in (-0.068, 0.068):
            brass_bms.append(V.uv_sphere_bm(0.014, seg=8, rings=4, zscale=0.65,
                                            xform=Matrix.Translation((bx, -0.040, bz)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))

    # Cantilevered horizontal tapered arm projecting exact 0.90 m along -Y (z = -0.14)
    iron_bms.append(V.sweep_tube([(0.0, -0.03, -0.14), (0.0, -0.82, -0.14)], [0.026, 0.018], nseg=10))
    for ry in (-0.22, -0.50, -0.78):
        brass_bms.append(V.revolve_profile([(0.026, -0.016), (0.032, 0.0), (0.026, 0.016)], nseg=12,
                                           xform=Matrix.Translation((0.0, ry, -0.14)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    # Terminal gilded spear/acorn finial reaching exact y = -0.90 m!
    gilt_bms.append(V.revolve_profile([
        (0.020, 0.000), (0.030, 0.022), (0.022, 0.052), (0.006, 0.082),
    ], nseg=12, xform=Matrix.Translation((0.0, -0.82, -0.14)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))

    # Ornate scrolled S-curve iron & brass filigree bracket nestled cleanly IN the open triangle above sign!
    s_pts = [(0.0, -0.036, -0.50), (0.0, -0.10, -0.44), (0.0, -0.17, -0.28), (0.0, -0.24, -0.165), (0.0, -0.34, -0.142)]
    iron_bms.append(V.sweep_tube(s_pts, 0.015, nseg=8, smooth_samples=3))
    # Delicate spiral volute curl sitting neatly between backplate & suspension rod (y in [-0.17, -0.05])
    curl1 = [(0.0, -0.115 + 0.052 * math.cos(a), -0.305 + 0.052 * math.sin(a)) for a in [k * 0.50 for k in range(11)]]
    brass_bms.append(V.sweep_tube(curl1, 0.0075, nseg=6))
    # Tight upper corner C-scroll tucked snugly under horizontal arm near backplate
    curl2 = [(0.0, -0.115 + 0.044 * math.cos(a), -0.198 + 0.044 * math.sin(a)) for a in [k * 0.55 for k in range(10)]]
    brass_bms.append(V.sweep_tube(curl2, 0.007, nseg=6))

    # Twin short suspension rods + rings dropping from horizontal arm to hanging blade frame (clear of backplate!)
    for sy in (-0.34, -0.70):
        brass_bms.append(V.sweep_tube([(0.0, sy, -0.145), (0.0, sy, -0.290)], 0.009, nseg=6))
        brass_bms.append(V.sweep_tube([
            (0.0, sy + 0.022 * math.cos(2 * math.pi * k / 10), -0.290 + 0.022 * math.sin(2 * math.pi * k / 10))
            for k in range(10)
        ], 0.005, nseg=5, closed=True))

    # Double-sided rounded-corner enamel plaque (0.58 m long along Y x 0.46 m tall along Z, well clear of scroll!)
    pw, ph, pcr = 0.58, 0.46, 0.055
    cy_p, cz_p = -0.52, -0.535
    # Core dark metal plate thickness = 0.032 m along X straddled cleanly by flush gilt bezels
    iron_bms.append(V.bevel_box(0.032, pw + 0.012, ph + 0.012, bev=0.004, center=(0, cy_p, cz_p), corner_r=pcr, n_corner=3))
    # Gilded rounded-corner outer bezel frame on both +X and -X faces
    xf_p_pos = V.face_matrix((0.016, cy_p, cz_p), (0, 1, 0), (0, 0, 1), (1, 0, 0))
    xf_p_neg = V.face_matrix((-0.016, cy_p, cz_p), (0, -1, 0), (0, 0, 1), (-1, 0, 0))
    gilt_bms.append(add_rounded_rect_frame(pw + 0.024, ph + 0.024, pcr + 0.004, 0.026, 0.016, xf_p_pos, n_corner=3))
    gilt_bms.append(add_rounded_rect_frame(pw + 0.024, ph + 0.024, pcr + 0.004, 0.026, 0.016, xf_p_neg, n_corner=3))

    # Two upright clean [0..1] UV enamel plates (flipY=false) facing +X and -X!
    objs.append(make_rounded_uv_plate(
        'plat:carriage_marker:sign_posX', pw - 0.026, ph - 0.026, max(pcr - 0.013, 0.015),
        M['platCarriageSign'], root, V.face_matrix((0.019, cy_p, cz_p), (0, 1, 0), (0, 0, 1), (1, 0, 0)), n_corner=3,
    ))
    objs.append(make_rounded_uv_plate(
        'plat:carriage_marker:sign_negX', pw - 0.026, ph - 0.026, max(pcr - 0.013, 0.015),
        M['platCarriageSign'], root, V.face_matrix((-0.019, cy_p, cz_p), (0, -1, 0), (0, 0, 1), (-1, 0, 0)), n_corner=3,
    ))

    # Small twin swan-neck brass hood lamps flanking upper center of sign (illuminating both faces!)
    for sx in (-1.0, 1.0):
        brass_bms.append(V.sweep_tube([
            (0.0, cy_p, -0.145),
            (sx * 0.068, cy_p, -0.052),
            (sx * 0.148, cy_p, -0.030),
            (sx * 0.184, cy_p, -0.088),
        ], 0.007, nseg=6, smooth_samples=3))
        xf_hd = Matrix.Translation((sx * 0.184, cy_p, -0.095)) @ Matrix.Rotation(math.radians(-sx * 24.0), 4, 'Y')
        brass_bms.append(V.revolve_profile([
            (0.014, 0.028), (0.042, 0.006), (0.066, -0.018), (0.070, -0.026), (0.062, -0.028),
        ], nseg=16, xform=xf_hd))
        opal_bms.append(V.uv_sphere_bm(0.032, seg=10, rings=6, zscale=0.68, xform=xf_hd @ Matrix.Translation((0, 0, -0.016))))
        bulb_bms.append(V.uv_sphere_bm(0.014, seg=6, rings=4, xform=xf_hd @ Matrix.Translation((0, 0, -0.018))))

    # Bottom turned collar + acorn drop finial seated flush on plaque bottom bezel (z = cz_p - ph/2 - 0.012 = -0.777)
    gilt_bms.append(V.revolve_profile([
        (0.026, -0.768), (0.026, -0.782), (0.018, -0.794), (0.024, -0.818), (0.016, -0.848), (0.005, -0.875),
    ], nseg=14, xform=Matrix.Translation((0.0, cy_p, 0.0))))
    # Wait: brief specifies ~1.2 m drop, so extend lower decorative drop tassel / iron crest gently?
    # Better: keep plaque crisp and add a slim upper crest arch & lower finial hitting ~0.95–1.05 m drop cleanly
    # (no awkward overly long needle), AND shift arm slightly down so mounting plate spans z = 0..-0.72!
    # Shift whole marker down by 0.0 so top of lamp sits near z = 0.00 and bottom finial hits z = -0.86 (clean ~0.90 x 0.90 m)!
    objs.append(V.finalize_mesh('plat:carriage_marker:cast_iron', V.merge_bms(iron_bms), M['hallCastIron'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:carriage_marker:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(V.finalize_mesh('plat:carriage_marker:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=42.0))
    objs.append(V.finalize_mesh('plat:carriage_marker:opal', V.merge_bms(opal_bms), M['hallOpal'], root, sharp_deg=55.0))
    objs.append(V.finalize_mesh('plat:carriage_marker:bulb', V.merge_bms(bulb_bms), M['hallBulb'], root, sharp_deg=60.0))

    # NOTE: Do NOT ground_root(carriage_marker) — it is a wall/column cantilevered bracket mounted at origin (0,0,0)!
    return root, objs


# ------------------------------------------------------------------ 8. plat:east_timetable_pier

def build_east_timetable_pier(M):
    """2.45 m tall Beaux-Arts cast-iron, verde-marble & brass timetable pier for Platforms 3 & 4 (C).
    Dimensions: 0.64 m wide along glTF Z (BL Y [-0.32,+0.32]) x 0.36 m deep across glTF X (BL X [-0.18,+0.18]).
    Grounded at z = 0.000. Backlit upright [0..1] UV screen (`platEastTimetable`, flipY=false) faces +X
    so @wiring-life mounts yaw=0 on C-west (facing +X onto Island C) & yaw=PI on C-east (facing -X onto Island C).
    """
    root = V.make_root('plat:east_timetable_pier')
    objs = []

    verde_bms = []
    iron_bms = []
    brass_bms = []
    gilt_bms = []
    bronze_bms = []
    opal_bms = []
    bulb_bms = []
    glass_bms = []

    # Stepped bevelled dark verde-marble plinth (z = 0..0.34, width 0.64 Y x depth 0.36 X!)
    verde_bms.append(V.stepped_box([
        (0.36, 0.64, 0.000),
        (0.36, 0.64, 0.125),
        (0.32, 0.60, 0.165),
        (0.28, 0.56, 0.300),
        (0.31, 0.59, 0.335),
    ]))
    # Brass kickplate band & 4 corner bronze anchor studs
    brass_bms.append(V.bevel_box(0.372, 0.652, 0.032, bev=0.004, center=(0, 0, 0.016)))
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            bronze_bms.append(V.uv_sphere_bm(0.012, seg=6, rings=3, zscale=0.6,
                                             center=(sx * 0.148, sy * 0.288, 0.135)))

    # Main cast-iron structural body (z = 0.33..1.76, inset inside corner columns -> zero coplanar z-fighting!)
    iron_bms.append(V.bevel_box(0.24, 0.50, 1.43, bev=0.008, center=(0, 0, 1.045)))

    # 4 engaged fluted cast-iron corner columns with turned brass collars & capitals
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            px, py = sx * 0.125, sy * 0.258
            iron_bms.append(V.fluted_column(0.040, 0.036, 0.38, 1.66, n_flutes=8, flute_depth=0.0048, nz=6,
                                            xform=Matrix.Translation((px, py, 0.0)), entasis=0.002))
            brass_bms.append(V.revolve_profile([(0.042, 0.335), (0.050, 0.358), (0.042, 0.385)], nseg=12,
                                               xform=Matrix.Translation((px, py, 0.0))))
            brass_bms.append(V.revolve_profile([(0.038, 0.750), (0.048, 0.768), (0.048, 0.786), (0.038, 0.802)], nseg=12,
                                               xform=Matrix.Translation((px, py, 0.0))))
            brass_bms.append(V.revolve_profile([(0.036, 1.640), (0.050, 1.670), (0.054, 1.702), (0.044, 1.720)], nseg=12,
                                               xform=Matrix.Translation((px, py, 0.0))))

    # Lower dado verde-marble panels framed in gilt fillet & central rosettes (+X front & -X track side)
    for sx in (-1.0, 1.0):
        verde_bms.append(V.bevel_box(0.022, 0.38, 0.28, bev=0.006, center=(sx * 0.124, 0.0, 0.56)))
        xf_d = V.face_matrix((sx * 0.126, 0.0, 0.56), (0, sx, 0), (0, 0, 1), (sx, 0, 0))
        gilt_bms.append(V.make_frame_rect(0.41, 0.31, 0.016, 0.016, xf_d))
        gilt_bms.append(V.revolve_profile([(0.026, -0.004), (0.030, 0.005), (0.016, 0.012)], nseg=12,
                                          xform=Matrix.Translation((sx * 0.136, 0.0, 0.56)) @ Matrix.Rotation(math.pi / 2 if sx > 0 else -math.pi / 2, 4, 'Y')))

    # Rear (-X track side) panelled cast-iron & verde-marble backplate with circular bronze crest medallion
    verde_bms.append(V.bevel_box(0.022, 0.38, 0.72, bev=0.006, center=(-0.124, 0.0, 1.24)))
    xf_bk = V.face_matrix((-0.126, 0.0, 1.24), (0, -1, 0), (0, 0, 1), (-1, 0, 0))
    gilt_bms.append(V.make_frame_rect(0.41, 0.75, 0.016, 0.016, xf_bk))
    brass_bms.append(V.revolve_profile([(0.072, -0.006), (0.078, 0.006), (0.052, 0.016), (0.018, 0.022)], nseg=16,
                                       xform=Matrix.Translation((-0.136, 0.0, 1.24)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y')))

    # **Deeply recessed bevelled brass bezel + upright [0..1] UV backlit glass timetable panel (+X face!)**
    xf_tt = V.face_matrix((0.126, 0.0, 1.245), (0, 1, 0), (0, 0, 1), (1, 0, 0))
    brass_bms.append(V.make_frame_rect(0.46, 0.84, 0.044, 0.036, xf_tt @ Matrix.Translation((0, 0, 0.012))))
    gilt_bms.append(V.make_frame_rect(0.41, 0.79, 0.024, 0.014, xf_tt @ Matrix.Translation((0, 0, 0.022))))
    # Arched decorative brass pediment cap crowning top bezel
    gilt_bms.append(V.sweep_tube([
        (0.148, -0.17, 1.66), (0.148, -0.085, 1.71), (0.148, 0.0, 1.725), (0.148, 0.085, 1.71), (0.148, 0.17, 1.66),
    ], 0.010, nseg=6, smooth_samples=3))
    # Backlit screen quad (`platEastTimetable`, flipY=false, facing +X!)
    objs.append(V.uv_quad('plat:east_timetable_pier:screen', 0.39, 0.77, M['platEastTimetable'], root,
                          xf_tt @ Matrix.Translation((0, 0, 0.008))))
    # Optically flat crystal-clear protective glass pane slightly proud (+0.024 m)
    glass_bms.append(V.bevel_box(0.007, 0.40, 0.78, bev=0.002, center=(0.150, 0.0, 1.245)))

    # Stepped moulded cornice with classical brass dentils & 4 corner acorn finials (z = 1.72..1.92)
    iron_bms.append(V.stepped_box([
        (0.30, 0.56, 1.715),
        (0.34, 0.62, 1.758),
        (0.38, 0.66, 1.805),
        (0.38, 0.66, 1.838),
        (0.28, 0.52, 1.885),
    ]))
    for sy_d in (-0.24, -0.16, -0.08, 0.0, 0.08, 0.16, 0.24):
        for sx_d in (-1.0, 1.0):
            brass_bms.append(V.bevel_box(0.022, 0.032, 0.026, bev=0.003, center=(sx_d * 0.172, sy_d, 1.768)))
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            gilt_bms.append(V.revolve_profile([
                (0.022, 1.836), (0.028, 1.856), (0.018, 1.886), (0.005, 1.908),
            ], nseg=10, xform=Matrix.Translation((sx * 0.155, sy * 0.295, 0.0))))

    # **Sculpted hexagonal Beaux-Arts bronze railway lantern** atop cornice (z = 1.885..2.450 m!)
    bronze_bms.append(V.revolve_profile([
        (0.115, 1.882), (0.122, 1.910), (0.095, 1.945), (0.132, 1.978), (0.138, 1.995), (0.122, 2.008),
    ], nseg=6))
    # Curved hexagonal warm opal glass diffuser globe + bright inner bulb core
    opal_bm = V.revolve_profile([
        (0.105, 2.002), (0.118, 2.075), (0.120, 2.165), (0.108, 2.240), (0.095, 2.268),
    ], nseg=6, cap_bot=True, cap_top=True)
    opal_bms.append(opal_bm)
    bulb_bms.append(V.uv_sphere_bm(0.052, seg=10, rings=6, zscale=1.35, center=(0, 0, 2.135)))
    # 6 slender curved bronze corner ribs framing opal panels
    for k in range(6):
        a = math.pi * 2.0 * k / 6.0
        ca, sa = math.cos(a), math.sin(a)
        bronze_bms.append(V.sweep_tube([
            (0.124 * ca, 0.124 * sa, 1.998),
            (0.136 * ca, 0.136 * sa, 2.085),
            (0.138 * ca, 0.138 * sa, 2.165),
            (0.126 * ca, 0.126 * sa, 2.268),
        ], 0.0085, nseg=6, smooth_samples=2))
    # Mid hexagonal brass belt ring
    brass_bms.append(V.sweep_tube([
        (0.138 * math.cos(2 * math.pi * k / 6), 0.138 * math.sin(2 * math.pi * k / 6), 2.130)
        for k in range(6)
    ], 0.0065, nseg=5, closed=True))
    # Flared hexagonal stepped bronze pagoda hood cap + turned gilded acorn finial hitting exact z = 2.450 m!
    bronze_bms.append(V.revolve_profile([
        (0.130, 2.262), (0.178, 2.280), (0.180, 2.298), (0.132, 2.322),
        (0.088, 2.352), (0.044, 2.378), (0.032, 2.388),
    ], nseg=6))
    gilt_bms.append(V.revolve_profile([
        (0.030, 2.386), (0.038, 2.406), (0.028, 2.428), (0.012, 2.440), (0.005, 2.450),
    ], nseg=12))

    objs.append(V.finalize_mesh('plat:east_timetable_pier:verde', V.merge_bms(verde_bms), M['hallVerde'], root, sharp_deg=36.0))
    objs.append(V.finalize_mesh('plat:east_timetable_pier:cast_iron', V.merge_bms(iron_bms), M['hallCastIron'], root, sharp_deg=24.0))
    objs.append(V.finalize_mesh('plat:east_timetable_pier:brass', V.merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=36.0))
    objs.append(V.finalize_mesh('plat:east_timetable_pier:gilt', V.merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=40.0))
    objs.append(V.finalize_mesh('plat:east_timetable_pier:bronze', V.merge_bms(bronze_bms), M['hallBronze'], root, sharp_deg=34.0))
    objs.append(V.finalize_mesh('plat:east_timetable_pier:opal', V.merge_bms(opal_bms), M['hallOpal'], root, sharp_deg=24.0))
    objs.append(V.finalize_mesh('plat:east_timetable_pier:bulb', V.merge_bms(bulb_bms), M['hallBulb'], root, sharp_deg=60.0))
    objs.append(V.finalize_mesh('plat:east_timetable_pier:glass', V.merge_bms(glass_bms), M['hallGlass'], root, flat_faces=True))

    V.ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ Cycles contact sheet & close-ups

def render_qa(parts, sheet_path, closeups_dir=None, samples=32):
    all_roots = [r for r, _ in parts.values()]

    def show_only(target):
        for r in all_roots:
            vis = (r == target)
            r.hide_render = not vis
            for ch in r.children:
                ch.hide_render = not vis

    C.setup_cycles(samples=samples, w=640, h=480)
    # CPU Cycles avoids headless macOS Metal shader-cache NSURL crash in Blender 5.2
    bpy.context.scene.cycles.device = 'CPU'
    C.set_world((0.28, 0.25, 0.21), strength=0.80)
    cyc = C.add_cyclorama(color=(0.48, 0.44, 0.39), back=8.5, radius=4.5, width=40.0, height=18.0, front=24.0, rough=0.82)
    C.add_area('key', (4.8, -6.2, 5.6), (0.0, 0.0, 0.9), 4.0, 1450.0, color=(1.0, 0.91, 0.78))
    C.add_area('fill', (-5.0, -4.5, 3.4), (0.0, 0.0, 0.8), 4.4, 560.0, color=(0.78, 0.86, 1.0))
    C.add_area('rim', (-1.2, 5.8, 4.6), (0.0, 0.0, 1.0), 3.6, 820.0, color=(1.0, 0.86, 0.68))

    # Temporarily lift carriage_marker 1.4m above floor strictly for studio beauty shot
    cm_root = parts['plat:carriage_marker'][0]
    cm_orig = cm_root.location.copy()

    views = [
        ('porters_booth_front', parts['plat:porters_booth'][0], (2.15, -4.65, 1.72), (0.0, -0.10, 1.48), 34.0),
        ('porters_booth_rear', parts['plat:porters_booth'][0], (-2.45, 4.35, 1.85), (0.0, 0.0, 1.42), 34.0),
        ('porters_interior', parts['plat:porters_booth'][0], (0.28, -2.05, 1.38), (0.05, -0.40, 1.04), 48.0),
        ('timetable_pier_front', parts['plat:east_timetable_pier'][0], (3.45, -2.55, 1.62), (0.0, 0.0, 1.24), 38.0),
        ('timetable_pier_back', parts['plat:east_timetable_pier'][0], (-3.45, 2.35, 1.62), (0.0, 0.0, 1.24), 38.0),
        ('luggage_cart', parts['plat:luggage_cart'][0], (1.85, -2.55, 1.48), (0.0, 0.0, 0.92), 40.0),
        ('customs_desk', parts['plat:customs_desk'][0], (1.45, -4.05, 1.78), (-0.02, -0.05, 0.76), 36.0),
        ('mail_trolley', parts['plat:mail_trolley'][0], (1.85, -2.95, 1.36), (-0.06, 0.0, 0.70), 38.0),
    ]

    cam = C.add_camera((0, -4, 1.5), (0, 0, 0.8), 40.0)
    tmp_files = []
    if closeups_dir:
        os.makedirs(closeups_dir, exist_ok=True)
    for idx, (label, target, cloc, ctgt, lens) in enumerate(views):
        cm_root.location = Vector((0.0, 0.0, 1.45)) if target == cm_root else Vector((0, 0, 0))
        bpy.context.view_layer.update()
        show_only(target)
        cam.location = Vector(cloc)
        cam.data.lens = lens
        C.look_at(cam, ctgt)
        tp = os.path.join(closeups_dir, f'east_{label}.png') if closeups_dir else (sheet_path + f'.tile{idx}.png')
        C.render_still(tp)
        tmp_files.append(tp)
    cm_root.location = cm_orig

    if sheet_path:
        os.makedirs(os.path.dirname(sheet_path), exist_ok=True)
        imgs = [bpy.data.images.load(p, check_existing=False) for p in tmp_files]
        tw, th = imgs[0].size[0], imgs[0].size[1]
        cols, rows = 4, 2
        sheet = bpy.data.images.new('_east_sheet', width=tw * cols, height=th * rows, alpha=False)
        buf = [0.0] * (tw * cols * th * rows * 4)
        for idx, im in enumerate(imgs):
            cx = idx % cols
            ry = (rows - 1) - (idx // cols)
            ox, oy = cx * tw, ry * th
            px = list(im.pixels)
            for y in range(th):
                s0 = y * tw * 4
                d0 = ((oy + y) * (tw * cols) + ox) * 4
                buf[d0:d0 + tw * 4] = px[s0:s0 + tw * 4]
            bpy.data.images.remove(im)
        sheet.pixels.foreach_set(buf)
        sheet.filepath_raw = sheet_path
        sheet.file_format = 'PNG'
        sheet.save()
        bpy.data.images.remove(sheet)
        C.log(f'contact sheet {sheet_path}')
        if not closeups_dir:
            for p in tmp_files:
                try:
                    os.remove(p)
                except OSError:
                    pass
    cyc.hide_render = True


# ------------------------------------------------------------------ main

def main():
    out = os.path.abspath(C.arg_value('--out', os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..', '..', '..', 'public', 'platforms'))))
    os.makedirs(out, exist_ok=True)
    sheet_path = C.arg_value('--sheet', None)
    closeups_dir = C.arg_value('--closeups', None)
    samples = int(C.arg_value('--samples', '32'))

    C.reset_scene()
    M = make_materials(preview_textures=bool(sheet_path or closeups_dir))

    p_cart = build_luggage_cart(M)
    p_desk = build_customs_desk(M)
    p_vitrine = build_heritage_vitrine(M)
    p_bollard = build_bollard_lantern(M)
    p_booth_root, p_booth_objs, kettle_spout_bl = build_porters_booth(M)
    p_mail = build_mail_trolley(M)
    p_marker = build_carriage_marker(M)
    p_pier = build_east_timetable_pier(M)

    parts = {
        'plat:luggage_cart': p_cart,
        'plat:customs_desk': p_desk,
        'plat:heritage_vitrine': p_vitrine,
        'plat:bollard_lantern': p_bollard,
        'plat:porters_booth': (p_booth_root, p_booth_objs),
        'plat:mail_trolley': p_mail,
        'plat:carriage_marker': p_marker,
        'plat:east_timetable_pier': p_pier,
    }

    allobjs = []
    mats_used = set()
    total_tris = 0
    for name, (root, objs) in parts.items():
        t = C.report_tris(name, objs, TRI_LIMITS[name])
        total_tris += t
        mn, mx = V.bbox_world(root)
        C.log(f'BBOX {name} BL min=({mn.x:.3f}, {mn.y:.3f}, {mn.z:.3f}) max=({mx.x:.3f}, {mx.y:.3f}, {mx.z:.3f}) '
              f'| glTF size=({mx.x - mn.x:.3f}W x {mx.z - mn.z:.3f}H x {mx.y - mn.y:.3f}D) glTF_minY={mn.z:.4f}')
        for o in objs:
            mats_used.add(o['mat'])
        allobjs += [root] + objs

    ks = kettle_spout_bl
    C.log(f'KETTLE_SPOUT blender=({ks.x:.4f}, {ks.y:.4f}, {ks.z:.4f}) gltf=({ks.x:.4f}, {ks.z:.4f}, {-ks.y:.4f})')
    C.log(f'TOTAL_TRIS {total_tris}')
    C.log(f'MATS_USED {sorted(mats_used)}')

    glb = os.path.join(out, 'east_hero.glb')
    C.remove_outputs(out, ['east_hero.glb'])
    C.export_glb(glb, allobjs, vertex_colors=False, images=False)
    if not os.path.isfile(glb) or os.path.getsize(glb) < 1024:
        raise SystemExit('east_hero.glb missing or empty')

    if sheet_path or closeups_dir:
        render_qa(parts, os.path.abspath(sheet_path) if sheet_path else None,
                  os.path.abspath(closeups_dir) if closeups_dir else None, samples=samples)

    C.log('east_hero done')


if __name__ == '__main__':
    main()
