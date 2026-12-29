"""Grand Meridian Terminal — Restored Grandeur Round 2: Sculpted Portal Arches & Pavilion Banquette.

Run headless with Blender 5.2 LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python-exit-code 1 \
      --python scripts/blender/assets/platforms/portal_arch_hero.py -- --out public/platforms
Add `--sheet <abs_png_path> --samples 32` to render a 2x2 Cycles studio contact sheet
(Atrium 3/4, Atrium side profile, Guest 3/4, Pavilion Banquette 3/4).

Coordinate & Export Contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  - `plat:atrium_portal_arch`:
      Standing freestanding Beaux-Arts ceremonial gateway arch centered at local (0, 0, 0), z=0 grounded.
      Clear opening runs along Blender Y (glTF Z): Y in [-2.00, +2.00] (4.00 m clear!).
      Pier footprints: |Y| in [2.00, 2.78], depth X in [-0.52, +0.52] (1.04 m deep).
      Mount at world FW [-4.10, 0, 296.60] & FE [+4.10, 0, 296.60] (yaw=0) -> >=0.58 m clear of hull |x|=3.00!
      Chandelier mounting boss face at EXACT local (0, 0, 4.95) Blender / [0, 4.95, 0] glTF.
  - `plat:guest_portal_arch`:
      Clear opening Y in [-0.80, +0.80] (1.60 m clear!), piers |Y| in [0.80, 1.18], depth X in [-0.26, +0.26].
      Mount at world |x|=3.72 (yaw=0) -> >=0.46 m clear of hull |x|=3.00! Height ~3.78 m.
  - `plat:pavilion_banquette`:
      3.40 m wide along X, depth 0.72 m along Y, grounded z=0, facing -Y (glTF +Z).
      Seat/back cushion tagged `hallLeatherCognac` (cloneable to oxblood velvet for Sleeper C).
"""
import math
import os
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
    'plat:atrium_portal_arch': 32000,
    'plat:guest_portal_arch': 20000,
    'plat:pavilion_banquette': 18000,
}

# Reuses 100% shared hall* material tags so dressing.ts binds zero extra shaders!
EXTRA_MATS = {'hallGlass', 'hallOpal', 'hallBulb', 'hallLeatherCognac'}
V.VALID_MATS.update(EXTRA_MATS)


# ====================================================================== look-dev materials (Cycles QA)

def make_materials():
    M = V.materials()
    # Slightly richer bronze & calm honed cream limestone for Cycles preview legibility
    for tag, col, rough, metal in (
        ('hallBronze', (0.28, 0.20, 0.11), 0.30, 0.90),
        ('hallBrass', (0.78, 0.58, 0.24), 0.22, 0.96),
        ('hallGilt', (0.90, 0.69, 0.28), 0.20, 1.0),
        ('hallCream', (0.82, 0.77, 0.68), 0.36, 0.0),
        ('hallWalnut', (0.14, 0.068, 0.030), 0.36, 0.0),
    ):
        b = C.principled(M[tag])
        C.set_in(b, 'Base Color', (*col, 1.0))
        C.set_in(b, 'Roughness', rough)
        C.set_in(b, 'Metallic', metal)
    return M


def merge_finalize(name, bms, mat, root, sharp_deg=40.0, auto_uv=True, smooth_all=False):
    bm = V.merge_bms(bms)
    if smooth_all:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.normal_update()
        if auto_uv:
            V.box_uv(bm, scale=V.UV_SCALE.get(mat['mat'], 0.8))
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


def tube_bm(pts, radii, sides=7, cap_start=True, cap_end=True):
    bm = bmesh.new()
    B.add_tube(bm, [Vector(p) for p in pts], radii, sides=sides, cap_start=cap_start, cap_end=cap_end)
    return bm


def bezier_bm(p0, p1, p2, p3, r0, r1, r_mid=None, steps=12, sides=7):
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


def sweep_arch_profile(profile_2d, r_center, z_spring, n_arc=32, a0=0.0, a1=math.pi):
    """Sweep a 2D moulding cross-section `(local_x, local_r_off)` along a semicircular arch
    in the YZ plane (`y = (r_center + r_off)*cos(a)`, `z = z_spring + (r_center + r_off)*sin(a)`).
    Cross-section wraps cleanly around the arch (closed loop) so all faces are watertight!
    """
    bm = bmesh.new()
    rings = []
    for i in range(n_arc + 1):
        a = a0 + (a1 - a0) * (i / n_arc)
        ca, sa = math.cos(a), math.sin(a)
        row = []
        for lx, lr in profile_2d:
            rr = r_center + lr
            row.append(bm.verts.new(Vector((lx, rr * ca, z_spring + rr * sa))))
        rings.append(row)
    m = len(profile_2d)
    for i in range(n_arc):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(m):
            j1 = (j + 1) % m
            bm.faces.new((r0[j], r0[j1], r1[j1], r1[j]))
    # end caps at a0 / a1
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def classical_column(bronze, brass, gilt, x, y, z0, z1, r_bot, r_top, n_flutes=14):
    """Sculpted Attic base + entasis fluted shaft + astragal + flared Corinthian/Beaux-Arts bell capital."""
    xf = Matrix.Translation((x, y, 0.0))
    # Attic base moulding (plinth torus + scotia + upper torus)
    base_h = min(0.14, (z1 - z0) * 0.075)
    cap_h = min(0.24, (z1 - z0) * 0.115)
    shaft_z0 = z0 + base_h
    shaft_z1 = z1 - cap_h
    bronze.append(V.revolve_profile([
        (r_bot * 1.44, z0),
        (r_bot * 1.44, z0 + base_h * 0.25),
        (r_bot * 1.32, z0 + base_h * 0.45),
        (r_bot * 1.12, z0 + base_h * 0.65),
        (r_bot * 1.24, z0 + base_h * 0.85),
        (r_bot * 1.04, shaft_z0),
    ], nseg=16, xform=xf))
    brass.append(torus_bm((x, y, z0 + base_h * 0.30), r_bot * 1.40, r_bot * 0.11, maj_seg=16, min_seg=5))
    # Fluted entasis column shaft
    bronze.append(V.fluted_column(r_bot, r_top, shaft_z0, shaft_z1,
                                  n_flutes=n_flutes, flute_depth=r_bot * 0.072, nz=5,
                                  xform=xf, entasis=r_bot * 0.055))
    # Gilt astragal necking ring
    gilt.append(torus_bm((x, y, shaft_z1 + cap_h * 0.05), r_top * 1.14, r_top * 0.13, maj_seg=16, min_seg=5))
    # Flared Beaux-Arts bell capital + sculpted corner volute buds + abacus block
    bronze.append(V.revolve_profile([
        (r_top * 1.02, shaft_z1),
        (r_top * 1.10, shaft_z1 + cap_h * 0.25),
        (r_top * 1.26, shaft_z1 + cap_h * 0.56),
        (r_top * 1.48, shaft_z1 + cap_h * 0.78),
        (r_top * 1.40, shaft_z1 + cap_h * 0.84),
    ], nseg=16, xform=xf))
    # 8 small carved acanthus leaf ribs ringing the bell capital
    for k in range(8):
        a = math.tau * k / 8
        ca, sa = math.cos(a), math.sin(a)
        gilt.append(bezier_bm(
            (x + r_top * 1.02 * ca, y + r_top * 1.02 * sa, shaft_z1 + cap_h * 0.10),
            (x + r_top * 1.28 * ca, y + r_top * 1.28 * sa, shaft_z1 + cap_h * 0.36),
            (x + r_top * 1.48 * ca, y + r_top * 1.48 * sa, shaft_z1 + cap_h * 0.62),
            (x + r_top * 1.38 * ca, y + r_top * 1.38 * sa, shaft_z1 + cap_h * 0.76),
            r_top * 0.15, r_top * 0.08, r_mid=r_top * 0.13, steps=4, sides=4,
        ))
    # Moulded square abacus cap
    gilt.append(V.bevel_box(r_top * 3.10, r_top * 3.10, cap_h * 0.22, bev=0.008,
                            center=(x, y, z1 - cap_h * 0.11)))


def wall_sconce(bronze, gilt, brass, opal, bulb, mount_pt, out_dir_x, scale=1.0):
    """Sculpted Beaux-Arts curved bronze arm sconce with fluted opal globe projecting along X."""
    mx, my, mz = mount_pt
    sx = 1.0 if out_dir_x >= 0 else -1.0
    xf_b = Matrix.Translation((mx, my, mz)) @ Matrix.Rotation(sx * math.pi / 2, 4, 'Y')
    # Oval mounting escutcheon backplate
    bronze.append(V.revolve_profile([
        (0.068 * scale, 0.0), (0.062 * scale, 0.016 * scale), (0.028 * scale, 0.032 * scale),
    ], nseg=14, xform=xf_b))
    gilt.append(torus_bm((mx + sx * 0.008 * scale, my, mz), 0.064 * scale, 0.006 * scale, maj_seg=14, min_seg=5, axis='X'))
    # Sweeping curved S-arm
    p0 = (mx + sx * 0.025 * scale, my, mz)
    p1 = (mx + sx * 0.125 * scale, my, mz - 0.045 * scale)
    p2 = (mx + sx * 0.195 * scale, my, mz + 0.025 * scale)
    p3 = (mx + sx * 0.175 * scale, my, mz + 0.105 * scale)
    bronze.append(bezier_bm(p0, p1, p2, p3, 0.013 * scale, 0.009 * scale, r_mid=0.011 * scale, steps=9, sides=6))
    gx, gy, gz = p3
    gilt.append(V.revolve_profile([
        (0.014 * scale, -0.01 * scale), (0.056 * scale, 0.005 * scale), (0.062 * scale, 0.016 * scale), (0.044 * scale, 0.026 * scale),
    ], nseg=14, xform=Matrix.Translation((gx, gy, gz))))
    # Fluted warm opal globe
    bm_g = bmesh.new()
    gp = [(max(0.012, 0.092 * scale * math.cos(ph)), gz + 0.112 * scale + 0.098 * scale * math.sin(ph))
          for ph in [-math.pi * 0.38 + math.pi * 0.86 * i / 10 for i in range(11)]]
    B.add_lathe_gadroon(bm_g, gp, segs=20, cap_bottom=True, cap_top=True, uv_scale=0.35,
                        flute_fn=lambda phi, r, z, i: 0.004 * scale * math.cos(10 * phi))
    bm_g.transform(Matrix.Translation((gx, gy, 0.0)))
    opal.append(bm_g)
    bulb.append(V.uv_sphere_bm(0.036 * scale, seg=8, rings=6, center=(gx, gy, gz + 0.112 * scale)))
    brass.append(V.revolve_profile([
        (0.032 * scale, gz + 0.205 * scale), (0.014 * scale, gz + 0.238 * scale), (0.004 * scale, gz + 0.258 * scale),
    ], nseg=10, xform=Matrix.Translation((gx, gy, 0.0))))


def classical_urn_finial(bronze, gilt, brass, center, scale=1.0):
    """Turned Beaux-Arts finial urn crowning portal pier entablatures."""
    cx, cy, cz = center
    xf = Matrix.Translation((cx, cy, cz))
    # Pedestal socle
    bronze.append(V.revolve_profile([
        (0.115 * scale, 0.0), (0.115 * scale, 0.045 * scale), (0.088 * scale, 0.072 * scale),
        (0.068 * scale, 0.118 * scale), (0.082 * scale, 0.145 * scale),
        (0.128 * scale, 0.215 * scale), (0.136 * scale, 0.295 * scale),
        (0.112 * scale, 0.365 * scale), (0.082 * scale, 0.420 * scale),
        (0.098 * scale, 0.455 * scale), (0.074 * scale, 0.495 * scale),
        (0.032 * scale, 0.545 * scale), (0.008 * scale, 0.585 * scale),
    ], nseg=20, xform=xf))
    gilt.append(torus_bm((cx, cy, cz + 0.295 * scale), 0.137 * scale, 0.011 * scale, maj_seg=20, min_seg=5))
    brass.append(torus_bm((cx, cy, cz + 0.455 * scale), 0.098 * scale, 0.008 * scale, maj_seg=18, min_seg=5))
    gilt.append(V.uv_sphere_bm(0.036 * scale, seg=10, rings=7, zscale=1.45, center=(cx, cy, cz + 0.615 * scale)))


# ====================================================================== 1. plat:atrium_portal_arch

def sculpted_keystone(gilt, bronze, x_depth, r_in, z_spring, y_bot, y_top, h_key, z_extra=0.0):
    """Tapered Beaux-Arts trapezoidal keystone with projecting crown cap & embossed medallion bosses."""
    # Flared classical keystone body (narrower at soffit, wider toward crown cornice!)
    bm = bmesh.new()
    hx0 = x_depth * 0.48
    hx1 = x_depth * 0.54
    z0 = z_spring + r_in - 0.04
    z1 = z_spring + r_in + h_key
    rings = [
        [Vector((-hx0, -y_bot, z0)), Vector((hx0, -y_bot, z0)), Vector((hx0, y_bot, z0)), Vector((-hx0, y_bot, z0))],
        [Vector((-hx1, -y_bot * 1.12, z0 + h_key * 0.25)), Vector((hx1, -y_bot * 1.12, z0 + h_key * 0.25)),
         Vector((hx1, y_bot * 1.12, z0 + h_key * 0.25)), Vector((-hx1, y_bot * 1.12, z0 + h_key * 0.25))],
        [Vector((-hx1 * 1.04, -y_top, z1 - 0.08)), Vector((hx1 * 1.04, -y_top, z1 - 0.08)),
         Vector((hx1 * 1.04, y_top, z1 - 0.08)), Vector((-hx1 * 1.04, y_top, z1 - 0.08))],
        [Vector((-hx1 * 1.12, -y_top * 1.14, z1)), Vector((hx1 * 1.12, -y_top * 1.14, z1)),
         Vector((hx1 * 1.12, y_top * 1.14, z1)), Vector((-hx1 * 1.12, y_top * 1.14, z1))],
        [Vector((-hx1 * 0.94, -y_top * 0.96, z1 + 0.08 + z_extra)), Vector((hx1 * 0.94, -y_top * 0.96, z1 + 0.08 + z_extra)),
         Vector((hx1 * 0.94, y_top * 0.96, z1 + 0.08 + z_extra)), Vector((-hx1 * 0.94, y_top * 0.96, z1 + 0.08 + z_extra))],
    ]
    V.loft_rings(bm, rings, cap_bot=True, cap_top=True)
    gilt.append(bm)
    # Embossed oval bronze/gilt cartouche medallions on BOTH ±X faces
    zc = (z0 + z1) * 0.52
    for sx in (-1.0, 1.0):
        xf_m = Matrix.Translation((sx * hx1 * 1.02, 0.0, zc)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        bronze.append(V.revolve_profile([
            (y_top * 0.52, -0.01 * sx), (y_top * 0.56, 0.025 * sx), (y_top * 0.36, 0.048 * sx), (0.01, 0.056 * sx),
        ], nseg=14, xform=xf_m))
        gilt.append(torus_bm((sx * hx1 * 1.04, 0.0, zc), y_top * 0.54, 0.012, maj_seg=14, min_seg=5, axis='X'))


def pier_side_panel(brass, gilt, y_face, sy_sign, x_span, z_bot, z_top):
    """Recessed gilt-beaded fielded panel + horizontal mid waist molding on outer ±Y pier face."""
    zm = (z_bot + z_top) * 0.5
    h_tot = z_top - z_bot
    # Mid-height waist belt molding across full side face
    brass.append(V.bevel_box(x_span + 0.06, 0.048, 0.068, bev=0.008, center=(0.0, y_face, zm)))
    gilt.append(V.bevel_box(x_span + 0.08, 0.058, 0.024, bev=0.004, center=(0.0, y_face, zm)))
    # Upper & lower framed recessed rectangular reliefs
    for z0, z1 in ((z_bot + 0.14, zm - 0.12), (zm + 0.12, z_top - 0.14)):
        ph = z1 - z0
        if ph > 0.25:
            gilt.append(V.make_frame_rect(
                x_span * 0.66, ph, 0.024, 0.028,
                V.face_matrix((0.0, y_face + sy_sign * 0.008, (z0 + z1) * 0.5), (-sy_sign, 0, 0), (0, 0, 1), (0, sy_sign, 0)),
            ))
            # Center cast rosette boss in panel
            xf_r = Matrix.Translation((0.0, y_face + sy_sign * 0.014, (z0 + z1) * 0.5)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
            brass.append(V.revolve_profile([(0.042, -0.006), (0.046, 0.012), (0.022, 0.022), (0.005, 0.026)], nseg=12, xform=xf_r))


def build_atrium_portal_arch(M):
    """Grand Beaux-Arts freestanding ceremonial boarding arch (4.00 m clear opening along Y / glTF Z).
    World mount: FW [-4.10, 0, 296.60] & FE [+4.10, 0, 296.60], yaw=0.
    Exact X footprint: [-0.52, +0.52] -> 0.58 m unmistakable open air from Flagship hull |x|=3.00!
    Chandelier boss: local (0, 0, 4.95) Blender / [0, 4.95, 0] glTF!
    """
    root = V.make_root('plat:atrium_portal_arch')
    cream, bronze, brass, gilt, opal, bulb, glass = [], [], [], [], [], [], []

    y_clear = 2.00
    y_outer = 2.78
    y_mid = (y_clear + y_outer) * 0.5  # 2.39
    pier_w = y_outer - y_clear         # 0.78
    depth_half = 0.46                  # core body [-0.46, +0.46], moldings reach exact ±0.52!
    z_plinth = 0.56
    z_spring = 3.00                    # semicircular arch radius = 2.00 -> crown soffit at z = 5.00!

    # --- 1. Twin Stepped Honed Cream-Limestone Plinths (calm architectural stone, bevelled edges)
    for sy in (-1.0, 1.0):
        py = sy * y_mid
        cream.append(V.stepped_box([
            (1.04, pier_w + 0.10, 0.00),
            (1.04, pier_w + 0.10, 0.12),
            (0.96, pier_w + 0.04, 0.17),
            (0.90, pier_w - 0.02, 0.46),
            (0.98, pier_w + 0.06, 0.51),
            (1.00, pier_w + 0.08, z_plinth),
        ], center=(0.0, py)))
        # Brass kickplate collar at base & gilt dado cap ring
        brass.append(V.bevel_box(1.048, pier_w + 0.108, 0.048, bev=0.005, center=(0.0, py, 0.024)))
        gilt.append(V.bevel_box(0.985, pier_w + 0.065, 0.024, bev=0.004, center=(0.0, py, z_plinth - 0.012)))
        # Recessed architectural dado frame on platform faces (-X and +X)
        for sx in (-1.0, 1.0):
            brass.append(V.make_frame_rect(
                0.56, 0.22, 0.016, 0.022,
                V.face_matrix((sx * 0.455, py, 0.315), (0, sx, 0), (0, 0, 1), (sx, 0, 0)),
            ))

    # --- 2. Monumental Pier Cores + Paired Fluted Classical Bronze Columns + Open Side Lancet Windows!
    for sy in (-1.0, 1.0):
        py = sy * y_mid
        # Twin slender vertical bronze piers flanking an OPEN glazed lancet slot (lets sunset glow through!)
        for dy in (-0.28, 0.28):
            bronze.append(V.bevel_box(0.76, 0.21, z_spring - z_plinth - 0.24, bev=0.010,
                                      center=(0.0, py + dy, z_plinth + (z_spring - z_plinth - 0.24) * 0.5)))
        # Glazed narrow lancet window pane between twin pier ribs + delicate brass muntins
        glass.append(V.bevel_box(0.032, 0.35, 1.98, bev=0.002, center=(0.0, py, 1.66)))
        brass.append(V.make_frame_rect(
            0.38, 2.02, 0.042, 0.024,
            V.face_matrix((0.0, py, 1.66), (0, 1, 0), (0, 0, 1), (1, 0, 0)),
        ))
        for mz in (1.02, 1.48, 1.94, 2.40):
            brass.append(V.bevel_box(0.056, 0.36, 0.020, bev=0.003, center=(0.0, py, mz)))
        brass.append(V.bevel_box(0.052, 0.020, 2.00, bev=0.003, center=(0.0, py, 1.66)))

        # Four proud 3/4 freestanding fluted classical bronze columns framing BOTH faces (±X) of each pier!
        for sx in (-1.0, 1.0):
            cx = sx * 0.42
            for dy in (-0.275, 0.275):
                classical_column(bronze, brass, gilt, cx, py + dy, z_plinth, z_spring - 0.22,
                                 r_bot=0.088, r_top=0.074, n_flutes=12)
            # Wall-bracket warm opal sconce centered cleanly between the twin columns at y=2.25
            wall_sconce(bronze, gilt, brass, opal, bulb, (sx * 0.38, py, 2.18), sx, scale=1.08)

        # Recessed fluted bronze pilaster strips on the inner doorway jamb (facing arch opening!)
        ji = -sy * (y_clear + 0.01)
        for dx in (-0.24, 0.24):
            bronze.append(V.fluted_column(0.048, 0.046, z_plinth + 0.06, z_spring - 0.24,
                                          n_flutes=8, flute_depth=0.004, nz=4,
                                          xform=Matrix.Translation((dx, ji, 0.0))))

        # Carved multi-tier entablature cornice cap at z = 2.78 .. 3.04 (impost block)
        bronze.append(V.stepped_box([
            (0.92, pier_w + 0.04, z_spring - 0.24),
            (1.04, pier_w + 0.14, z_spring - 0.14),
            (1.04, pier_w + 0.14, z_spring - 0.04),
            (0.98, pier_w + 0.08, z_spring + 0.02),
        ], center=(0.0, py)))
        gilt.append(V.bevel_box(1.055, pier_w + 0.155, 0.028, bev=0.005, center=(0.0, py, z_spring - 0.08)))
        # Classical dentils under impost cornice on both ±X faces
        for sx in (-1.0, 1.0):
            for di in range(7):
                dy = -0.30 + di * 0.10
                gilt.append(V.bevel_box(0.036, 0.048, 0.042, bev=0.004, center=(sx * 0.47, py + dy, z_spring - 0.205)))

        # Moulded cornice ledge + turned classical bronze & gilt urn finial flanking arch springing
        classical_urn_finial(bronze, gilt, brass, (0.0, sy * (y_outer + 0.01), z_spring + 0.02), scale=0.88)
        # Ornate gilt-beaded fielded panels & waist astragal on outer ±Y side pier face (seen walking down platform!)
        pier_side_panel(brass, gilt, sy * (y_outer - 0.005), sy, 0.72, z_plinth + 0.04, z_spring - 0.24)

    # --- 3. Openwork Deeply Coffered Bronze Archivolt + Glazed Leaded Fanlight (NO flat chocolate box!)
    # Twin parallel carved archivolts (±X faces) connected by spaced coffered radial bronze ribs!
    r_in = y_clear        # 2.00 m clear soffit radius
    r_out = y_outer       # 2.78 m outer archivolt radius
    inner_face_prof = [
        (-0.44, 0.00), (-0.44, 0.14), (-0.49, 0.18), (-0.49, 0.34),
        (-0.44, 0.38), (-0.44, 0.50), (-0.51, 0.56), (-0.51, 0.68),
        (-0.32, 0.68), (-0.32, 0.00),
    ]
    outer_face_prof = [(-lx, lr) for lx, lr in reversed(inner_face_prof)]
    bronze.append(sweep_arch_profile(inner_face_prof, r_in, z_spring, n_arc=26))
    bronze.append(sweep_arch_profile(outer_face_prof, r_in, z_spring, n_arc=26))

    # Gilt inner soffit fillet & outer crown moulding rings hugging BOTH faces!
    for sx in (-1.0, 1.0):
        gilt.append(sweep_arch_profile([
            (sx * 0.46, 0.02), (sx * 0.505, 0.02), (sx * 0.505, 0.068), (sx * 0.46, 0.068),
        ], r_in, z_spring, n_arc=26))
        gilt.append(sweep_arch_profile([
            (sx * 0.49, 0.58), (sx * 0.535, 0.58), (sx * 0.535, 0.635), (sx * 0.49, 0.635),
        ], r_in, z_spring, n_arc=26))

    # Sculpted curved glazed skylight shell spanning X in [-0.32, +0.32] inside the openwork archivolt!
    # Low-opacity glass lets golden sunset rays illuminate the bronze coffers & chandelier!
    bm_gl = sweep_arch_profile([(-0.02, 0.34), (0.02, 0.34), (0.02, 0.66), (-0.02, 0.66)], r_in, z_spring, n_arc=28)
    # Also inner arched glazed barrel ceiling skin so sunlight refracts across thin leaded bays
    glass.append(bm_gl)
    glass.append(sweep_arch_profile([(-0.34, 0.52), (0.34, 0.52), (0.34, 0.55), (-0.34, 0.55)], r_in, z_spring, n_arc=28))

    # 13 radial sculpted coffered bronze voussoir ribs + recessed gilt rosette bosses bridging the twin faces!
    n_ribs = 13
    for i in range(n_ribs):
        a = math.pi * (i + 0.5) / n_ribs
        ca, sa = math.cos(a), math.sin(a)
        xf_rib = Matrix.Translation((0.0, (r_in + 0.30) * ca, z_spring + (r_in + 0.30) * sa)) @ Matrix.Rotation(a - math.pi / 2, 4, 'X')
        # Deep bronze coffer divider rib (open glass windows glow between ribs!)
        bronze.append(V.bevel_box(0.86, 0.088, 0.62, bev=0.008, center=(0, 0, 0), xform=xf_rib))
        # Gilt beaded rosette button visible on BOTH platform & train faces of every arch bay
        if i != n_ribs // 2:
            a_mid = math.pi * i / n_ribs
            if a_mid > 0.14 and a_mid < math.pi - 0.14:
                cm, sm = math.cos(a_mid), math.sin(a_mid)
                for sx in (-1.0, 1.0):
                    xf_ros = Matrix.Translation((sx * 0.495, (r_in + 0.25) * cm, z_spring + (r_in + 0.25) * sm)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
                    gilt.append(V.revolve_profile([(0.068, -0.008), (0.072, 0.014), (0.042, 0.028), (0.012, 0.032)], nseg=12, xform=xf_ros))
                # Delicate circular brass openwork scroll ring tucked inside each glazing bay!
                brass.append(torus_bm((0.0, (r_in + 0.26) * cm, z_spring + (r_in + 0.26) * sm), 0.14, 0.010, maj_seg=14, min_seg=5, axis='X'))

    # Longitudinal upper bronze crown ridge beam + sculpted inner soffit purlin bars
    for a_deg in (24, 52, 90, 128, 156):
        ar = math.radians(a_deg)
        rr = r_in + 0.56
        bronze.append(tube_bm([(-0.46, rr * math.cos(ar), z_spring + rr * math.sin(ar)),
                               (0.46, rr * math.cos(ar), z_spring + rr * math.sin(ar))], [0.022, 0.022], sides=6))

    # --- 4. Monumental Sculpted Gilded Keystone Cartouche Crest (apex crown z = 5.42 .. 5.92)
    sculpted_keystone(gilt, bronze, 1.06, r_in, z_spring, y_bot=0.17, y_top=0.28, h_key=0.72, z_extra=0.04)
    # Sunburst crest fan atop keystone on BOTH faces
    for ri in range(5):
        ang = math.radians(-38 + ri * 19)
        rl = 0.21 - abs(ri - 2) * 0.022
        xf_r = Matrix.Translation((0.0, 0.0, z_spring + r_in + 0.76)) @ Matrix.Rotation(ang, 4, 'X')
        gilt.append(V.bevel_box(0.085, 0.044, rl, bev=0.006, center=(0.0, 0.0, rl * 0.5), xform=xf_r))
    # Central chandelier hanger bar + gilded ceiling mounting boss landing EXACTLY at z = 4.950 m!
    bronze.append(V.bevel_box(0.84, 0.14, 0.055, bev=0.008, center=(0.0, 0.0, 5.025)))
    gilt.append(V.revolve_profile([
        (0.215, 5.005), (0.215, 4.980), (0.195, 4.962), (0.175, 4.950), (0.002, 4.950),
    ], nseg=28))

    objs = [
        merge_finalize('plat:atrium_portal_arch:limestone', cream, M['hallCream'], root, sharp_deg=38.0),
        merge_finalize('plat:atrium_portal_arch:bronze', bronze, M['hallBronze'], root, sharp_deg=40.0),
        merge_finalize('plat:atrium_portal_arch:brass', brass, M['hallBrass'], root, sharp_deg=40.0),
        merge_finalize('plat:atrium_portal_arch:gilt', gilt, M['hallGilt'], root, sharp_deg=42.0),
        merge_finalize('plat:atrium_portal_arch:opal', opal, M['hallOpal'], root, smooth_all=True),
        merge_finalize('plat:atrium_portal_arch:bulb', bulb, M['hallBulb'], root, smooth_all=True),
        merge_finalize('plat:atrium_portal_arch:glass', glass, M['hallGlass'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 2. plat:guest_portal_arch

def build_guest_portal_arch(M):
    """Freestanding sculpted Beaux-Arts boarding portal for Guest Doors (1.60 m clear opening along Y / glTF Z).
    World mount: |x|=3.72, z=153.60 / 496.80 (yaw=0). Exact X footprint: [-0.26, +0.26] -> >=0.46 m clear of hull!
    """
    root = V.make_root('plat:guest_portal_arch')
    cream, bronze, brass, gilt, opal, bulb, glass = [], [], [], [], [], [], []

    y_clear = 0.80
    y_outer = 1.18
    y_mid = (y_clear + y_outer) * 0.5  # 0.99
    pier_w = y_outer - y_clear         # 0.38
    z_plinth = 0.44
    z_spring = 2.48                    # semicircular fanlight radius 0.80 -> crown soffit 3.28, crest ~3.78!

    for sy in (-1.0, 1.0):
        py = sy * y_mid
        # Stepped bevelled cream limestone plinth
        cream.append(V.stepped_box([
            (0.52, pier_w + 0.06, 0.00),
            (0.52, pier_w + 0.06, 0.10),
            (0.46, pier_w + 0.02, 0.14),
            (0.42, pier_w - 0.02, 0.38),
            (0.48, pier_w + 0.04, z_plinth),
        ], center=(0.0, py)))
        brass.append(V.bevel_box(0.526, pier_w + 0.066, 0.036, bev=0.004, center=(0.0, py, 0.018)))
        gilt.append(V.bevel_box(0.49, pier_w + 0.045, 0.020, bev=0.003, center=(0.0, py, z_plinth - 0.01)))

        # Sculpted bronze pier core
        bronze.append(V.bevel_box(0.38, pier_w - 0.04, z_spring - z_plinth - 0.14, bev=0.008,
                                  center=(0.0, py, z_plinth + (z_spring - z_plinth - 0.14) * 0.5)))
        # Engaged fluted classical bronze pilasters on BOTH ±X faces
        for sx in (-1.0, 1.0):
            classical_column(bronze, brass, gilt, sx * 0.19, py, z_plinth, z_spring - 0.14,
                             r_bot=0.060, r_top=0.052, n_flutes=10)
            # Wall-bracket opal sconce facing platform/train at z=2.02
            wall_sconce(bronze, gilt, brass, opal, bulb, (sx * 0.21, py, 2.02), sx, scale=0.80)

        # Moulded entablature impost cap
        bronze.append(V.stepped_box([
            (0.46, pier_w + 0.04, z_spring - 0.15),
            (0.52, pier_w + 0.10, z_spring - 0.06),
            (0.52, pier_w + 0.10, z_spring + 0.02),
        ], center=(0.0, py)))
        gilt.append(V.bevel_box(0.53, pier_w + 0.11, 0.022, bev=0.004, center=(0.0, py, z_spring - 0.02)))
        classical_urn_finial(bronze, gilt, brass, (0.0, sy * (y_outer - 0.02), z_spring + 0.02), scale=0.58)
        pier_side_panel(brass, gilt, sy * (y_outer - 0.022), sy, 0.34, z_plinth + 0.04, z_spring - 0.14)

    # Openwork arched bronze archivolt & glazed fanlight transom
    r_in = y_clear  # 0.80
    arch_prof = [
        (-0.24, 0.00), (-0.24, 0.10), (-0.26, 0.14), (-0.26, 0.28),
        (-0.20, 0.34), (0.20, 0.34), (0.26, 0.28), (0.26, 0.14),
        (0.24, 0.10), (0.24, 0.00),
    ]
    bronze.append(sweep_arch_profile(arch_prof, r_in, z_spring, n_arc=26))
    for sx in (-1.0, 1.0):
        gilt.append(sweep_arch_profile([
            (sx * 0.24, 0.02), (sx * 0.27, 0.02), (sx * 0.27, 0.055), (sx * 0.24, 0.055),
        ], r_in, z_spring, n_arc=26))
        gilt.append(sweep_arch_profile([
            (sx * 0.24, 0.24), (sx * 0.275, 0.24), (sx * 0.275, 0.285), (sx * 0.24, 0.285),
        ], r_in, z_spring, n_arc=26))

    # Clear leaded fanlight transom glass + delicate radiating brass sunburst muntins!
    bm_fan = bmesh.new()
    vc = bm_fan.verts.new(Vector((0.0, 0.0, z_spring)))
    arc_vs = [bm_fan.verts.new(Vector((0.0, r_in * math.cos(math.pi * i / 18), z_spring + r_in * math.sin(math.pi * i / 18)))) for i in range(19)]
    for i in range(18):
        bm_fan.faces.new((vc, arc_vs[i], arc_vs[i + 1]))
    glass.append(bm_fan)

    # Transom crossbar & 5 radial fanlight muntin bars + inner semicircular filigree ring
    bronze.append(V.bevel_box(0.14, y_clear * 2.02, 0.055, bev=0.006, center=(0.0, 0.0, z_spring + 0.028)))
    for i in range(1, 6):
        a = math.pi * i / 6
        brass.append(tube_bm([(0.0, 0.14 * math.cos(a), z_spring + 0.14 * math.sin(a)),
                              (0.0, r_in * math.cos(a), z_spring + r_in * math.sin(a))], [0.011, 0.009], sides=6))
    brass.append(sweep_arch_profile([(-0.02, 0.0), (0.02, 0.0), (0.02, 0.028), (-0.02, 0.028)], 0.36, z_spring, n_arc=20))
    # Sculpted Beaux-Arts trapezoidal gilt keystone cartouche crest (apex ~3.78 m)
    sculpted_keystone(gilt, bronze, 0.52, r_in, z_spring, y_bot=0.10, y_top=0.17, h_key=0.40, z_extra=0.02)

    objs = [
        merge_finalize('plat:guest_portal_arch:limestone', cream, M['hallCream'], root, sharp_deg=38.0),
        merge_finalize('plat:guest_portal_arch:bronze', bronze, M['hallBronze'], root, sharp_deg=40.0),
        merge_finalize('plat:guest_portal_arch:brass', brass, M['hallBrass'], root, sharp_deg=40.0),
        merge_finalize('plat:guest_portal_arch:gilt', gilt, M['hallGilt'], root, sharp_deg=42.0),
        merge_finalize('plat:guest_portal_arch:opal', opal, M['hallOpal'], root, smooth_all=True),
        merge_finalize('plat:guest_portal_arch:bulb', bulb, M['hallBulb'], root, smooth_all=True),
        merge_finalize('plat:guest_portal_arch:glass', glass, M['hallGlass'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 3. plat:pavilion_banquette

def tufted_cushion_bm(w, d, h, nx, ny, puff_h, btn_depth, center, xf=None):
    """Sculpted diamond-tufted cushion mesh with plump pillowy cells and recessed tuft dimples.
    Returns `(cushion_bm, button_centers_world)` so brass/leather buttons seat cleanly in dimples!
    """
    bm = bmesh.new()
    cx, cy, cz = center
    mat = xf if xf is not None else Matrix.Identity(4)
    grid_x, grid_y = nx * 4, ny * 4
    verts = []
    buttons = []
    for i in range(grid_x + 1):
        u = i / grid_x
        lx = (u - 0.5) * w
        # Soft pillow edge round-off
        ex = math.sin(math.pi * u) ** 0.35
        col = []
        for j in range(grid_y + 1):
            v = j / grid_y
            ly = (v - 0.5) * d
            ey = math.sin(math.pi * v) ** 0.35
            # Diamond quilting waves
            fx = u * nx
            fy = v * ny
            d_wave = abs(math.sin(math.pi * fx)) * abs(math.sin(math.pi * fy))
            # Alternate dimples cleanly at interior tuft points
            lz = h * 0.5 + ex * ey * (puff_h * (0.45 + 0.55 * (d_wave ** 0.65)) - btn_depth * ((1.0 - d_wave) ** 3.0))
            col.append(bm.verts.new(mat @ Vector((cx + lx, cy + ly, cz + lz))))
        verts.append(col)
    for i in range(grid_x):
        for j in range(grid_y):
            bm.faces.new((verts[i][j], verts[i + 1][j], verts[i + 1][j + 1], verts[i][j + 1]))

    # Skirt walls dropping smoothly to flat underside z = -h/2
    bot_z = cz - h * 0.5
    perim_top = (
        [verts[i][0] for i in range(grid_x)]
        + [verts[grid_x][j] for j in range(grid_y)]
        + [verts[i][grid_y] for i in range(grid_x, 0, -1)]
        + [verts[0][j] for j in range(grid_y, 0, -1)]
    )
    perim_bot = [bm.verts.new(mat @ Vector(((mat.inverted() @ v.co).x, (mat.inverted() @ v.co).y, bot_z))) for v in perim_top]
    n_p = len(perim_top)
    for k in range(n_p):
        k1 = (k + 1) % n_p
        bm.faces.new((perim_bot[k], perim_bot[k1], perim_top[k1], perim_top[k]))
    bm.faces.new(perim_bot[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Record tuft button dimple positions
    for bi in range(1, nx):
        for bj in range(1, ny):
            u = bi / nx
            v = bj / ny
            ex = math.sin(math.pi * u) ** 0.35
            ey = math.sin(math.pi * v) ** 0.35
            lx = (u - 0.5) * w
            ly = (v - 0.5) * d
            lz = h * 0.5 + ex * ey * (puff_h * 0.45 - btn_depth) + 0.004
            buttons.append(mat @ Vector((cx + lx, cy + ly, cz + lz)))
    return bm, buttons


def build_pavilion_banquette(M):
    """3.40 m W x 0.72 m D x 1.02 m H Beaux-Arts tufted waiting-room banquette.
    Grounded at z=0, front facing -Y (glTF +Z). Cushions tagged `hallLeatherCognac`.
    """
    root = V.make_root('plat:pavilion_banquette')
    walnut, brass, gilt, bronze, leather = [], [], [], [], []

    bw = 3.40
    # --- 1. Moulded dark walnut base apron box (z = 0.20 .. 0.35) + inlaid gilt bead trim
    walnut.append(V.bevel_box(bw - 0.12, 0.64, 0.145, bev=0.010, center=(0.0, 0.02, 0.275)))
    gilt.append(V.make_frame_rect(
        bw - 0.24, 0.088, 0.014, 0.014,
        V.face_matrix((0.0, -0.302, 0.275), (1, 0, 0), (0, 0, 1), (0, -1, 0)),
    ))
    # Rear panelled walnut backing board (visible through pavilion glass walls!)
    walnut.append(V.bevel_box(bw - 0.08, 0.068, 0.72, bev=0.012, center=(0.0, 0.315, 0.64)))
    for px in (-1.05, 0.0, 1.05):
        gilt.append(V.make_frame_rect(
            0.88, 0.50, 0.014, 0.018,
            V.face_matrix((px, 0.352, 0.64), (-1, 0, 0), (0, 0, 1), (0, 1, 0)),
        ))

    # --- 2. Eight turned fluted walnut legs with brass sabots/ferrules grounded strictly at z=0.0
    for lx in (-1.52, -0.52, 0.52, 1.52):
        for ly in (-0.23, 0.27):
            xf_l = Matrix.Translation((lx, ly, 0.0))
            brass.append(V.revolve_profile([
                (0.024, 0.000), (0.026, 0.016), (0.028, 0.055), (0.032, 0.064),
            ], nseg=14, xform=xf_l))
            walnut.append(V.revolve_profile([
                (0.029, 0.060), (0.036, 0.115), (0.044, 0.155), (0.036, 0.185), (0.046, 0.215),
            ], nseg=14, xform=xf_l))
    # Graceful horizontal bronze tie stretcher running under apron
    bronze.append(tube_bm([(-1.52, 0.02, 0.115), (1.52, 0.02, 0.115)], [0.012, 0.012], sides=6))

    # --- 3. Sculpted diamond-tufted seat & reclined backrest cushions (`hallLeatherCognac`)
    seat_bm, seat_btns = tufted_cushion_bm(bw - 0.22, 0.56, 0.115, nx=10, ny=2, puff_h=0.044, btn_depth=0.022,
                                           center=(0.0, -0.02, 0.405))
    leather.append(seat_bm)
    for bp in seat_btns:
        gilt.append(V.uv_sphere_bm(0.011, seg=8, rings=5, zscale=0.55, center=bp))

    # Front bullnose stitched leather seat bolster roll
    leather.append(tube_bm([(-(bw * 0.5 - 0.11), -0.295, 0.422), (bw * 0.5 - 0.11, -0.295, 0.422)], [0.058, 0.058], sides=10))

    # Slightly reclined tufted backrest facing front (-Y)
    back_xf = Matrix.Translation((0.0, 0.225, 0.725)) @ Matrix.Rotation(math.radians(78.0), 4, 'X')
    back_bm, back_btns = tufted_cushion_bm(bw - 0.22, 0.56, 0.115, nx=10, ny=3, puff_h=0.042, btn_depth=0.020,
                                           center=(0.0, 0.0, 0.0), xf=back_xf)
    leather.append(back_bm)
    for bp in back_btns:
        gilt.append(V.uv_sphere_bm(0.011, seg=8, rings=5, center=bp))

    # Sculpted curved arched dark-walnut crest rail topping backrest at z = 1.02 m
    crest_pts = [
        (-1.62, 0.31, 0.995), (-0.85, 0.31, 1.022), (0.0, 0.31, 1.032),
        (0.85, 0.31, 1.022), (1.62, 0.31, 0.995),
    ]
    walnut.append(V.sweep_tube(crest_pts, 0.036, nseg=8, smooth_samples=3))
    # Subtle arched brass crest ribbon trim flanking center rosette medallion
    gilt.append(V.sweep_tube([(-0.34, 0.286, 1.012), (0.0, 0.286, 1.032), (0.34, 0.286, 1.012)], 0.0085, nseg=6, smooth_samples=3))
    gilt.append(V.revolve_profile([(0.032, 0.0), (0.036, 0.018), (0.014, 0.030)], nseg=12,
                                  xform=Matrix.Translation((0.0, 0.285, 1.028)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))

    # --- 4. Curved scrolled walnut & bronze armrests (both ends + central divider!)
    for ax in (-1.62, 0.0, 1.62):
        # Sweeping scrolled wooden arm cap
        walnut.append(bezier_bm(
            (ax, 0.29, 0.68),
            (ax, 0.12, 0.69),
            (ax, -0.18, 0.675),
            (ax, -0.29, 0.635),
            0.034, 0.038, r_mid=0.032, steps=10, sides=8,
        ))
        # Rolled leather armrest cushion strip
        if abs(ax) > 0.5:
            leather.append(bezier_bm(
                (ax, 0.24, 0.708), (ax, 0.05, 0.718), (ax, -0.14, 0.704), (ax, -0.24, 0.672),
                0.028, 0.028, steps=8, sides=7,
            ))
        # Graceful cast-bronze front scroll upright tying armrest into moulded apron (zero floating!)
        bronze.append(bezier_bm(
            (ax, -0.29, 0.635),
            (ax, -0.34, 0.54),
            (ax, -0.29, 0.42),
            (ax, -0.26, 0.34),
            0.020, 0.022, r_mid=0.018, steps=8, sides=7,
        ))
        brass.append(V.uv_sphere_bm(0.022, seg=8, rings=6, center=(ax, -0.295, 0.635)))

    # End walnut wing side panels closing outer armrest flanks cleanly
    for sx in (-1.0, 1.0):
        walnut.append(V.bevel_box(0.068, 0.62, 0.36, bev=0.012, center=(sx * 1.62, 0.02, 0.49)))
        gilt.append(V.make_frame_rect(
            0.46, 0.22, 0.014, 0.016,
            V.face_matrix((sx * 1.658, 0.02, 0.49), (0, sx, 0), (0, 0, 1), (sx, 0, 0)),
        ))

    objs = [
        merge_finalize('plat:pavilion_banquette:walnut', walnut, M['hallWalnut'], root, sharp_deg=40.0),
        merge_finalize('plat:pavilion_banquette:brass', brass, M['hallBrass'], root, sharp_deg=40.0),
        merge_finalize('plat:pavilion_banquette:gilt', gilt, M['hallGilt'], root, sharp_deg=42.0),
        merge_finalize('plat:pavilion_banquette:bronze', bronze, M['hallBronze'], root, sharp_deg=42.0),
        merge_finalize('plat:pavilion_banquette:cushions', leather, M['hallLeatherCognac'], root, smooth_all=True),
    ]
    V.ground_root(root, 0.0)
    return root, objs


# ====================================================================== 2x2 Cycles contact sheet

def render_contact_sheet(parts, sheet_path, samples=28):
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
    C.set_world((0.30, 0.26, 0.22), strength=0.78)
    cyc = C.add_cyclorama(color=(0.48, 0.44, 0.39), back=16.0, radius=7.0, width=140.0, height=34.0, front=40.0, rough=0.84)
    C.add_area('key', (6.5, -8.5, 7.5), (0.0, 0.0, 2.2), 5.5, 2800.0, color=(1.0, 0.90, 0.76))
    C.add_area('fill', (-6.5, -5.5, 4.2), (0.0, 0.0, 1.8), 5.5, 950.0, color=(0.76, 0.85, 1.0))
    C.add_area('rim', (-2.0, 8.0, 6.2), (0.0, 0.0, 2.4), 4.8, 1500.0, color=(1.0, 0.86, 0.66))

    views = [
        # Tile 0: Atrium portal 3/4 view (clear opening & coffered openwork archivolt!)
        (parts['plat:atrium_portal_arch'][0], (7.4, -6.2, 3.2), (0.0, 0.0, 2.85), 34.0),
        # Tile 1: Atrium portal close-up on pier columns, capitals, sconce & openwork fanlight
        (parts['plat:atrium_portal_arch'][0], (3.4, -3.9, 2.75), (0.0, 1.85, 2.55), 38.0),
        # Tile 2: Guest portal 3/4 view
        (parts['plat:guest_portal_arch'][0], (4.9, -4.1, 2.2), (0.0, 0.0, 1.95), 36.0),
        # Tile 3: Pavilion tufted banquette 3/4 view
        (parts['plat:pavilion_banquette'][0], (2.1, -3.7, 1.35), (0.0, 0.0, 0.52), 40.0),
    ]
    cam = C.add_camera((6, -6, 3), (0, 0, 2), 36.0)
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

    parts = {
        'plat:atrium_portal_arch': build_atrium_portal_arch(M),
        'plat:guest_portal_arch': build_guest_portal_arch(M),
        'plat:pavilion_banquette': build_pavilion_banquette(M),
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

    glb = os.path.join(out, 'portal_arch_hero.glb')
    C.remove_outputs(out, ['portal_arch_hero.glb'])
    C.export_glb(glb, allobjs, vertex_colors=False, images=False)
    if not os.path.isfile(glb) or os.path.getsize(glb) == 0:
        raise SystemExit('portal_arch_hero.glb missing or empty')

    if sheet_path:
        render_contact_sheet(parts, os.path.abspath(sheet_path), samples=samples)

    C.log('portal_arch_hero done')


if __name__ == '__main__':
    main()
