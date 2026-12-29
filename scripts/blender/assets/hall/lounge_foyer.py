"""Grand Meridian First-Class Lounge Reception Foyer — 5 sculpted Beaux-Arts hero assets.

Run headless with Blender 5.2+ LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python scripts/blender/assets/hall/lounge_foyer.py -- --out public/hall
Optional Cycles studio contact sheet + per-asset previews:
    ... -- --out public/hall --sheet /abs/path/lounge_foyer_lookdev.png --samples 40

Coordinate & Export Contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  - Every top-level asset is an Empty root at (0, 0, 0) with root['name'] = '<node>'.
  - Bottom rests squarely at Blender z = 0 (glTF y = 0), front faces -Y (glTF +Z).
  - Every child mesh sets obj['name'], obj['mat'], and mat['mat'] using exact `hall*` vocabulary:
      Standard: hallWalnut, hallGilt, hallBrass, hallBronze, hallVerde, hallCream, hallOpal,
                hallBulb, hallGreenGlass, hallPorcelain, hallPalmStem, hallPalmFrond,
                hallFlowerWarm, hallLeatherOxblood, hallLeatherGreen, hallLeatherCognac,
                hallLeatherDark, hallFabricCream, hallFabricBurgundy.
      New foyer keys (reported to @integrator for bindHallMaterials):
                hallLedgerPage (upright [0..1] UVs for flipY=false), hallMirror (flat normals),
                hallCrystal (clear coupe glass), hallSilver (polished hammered silver),
                hallWoolCharcoal, hallWoolCamel, hallWoolNavy (matte tailored overcoat wool).
  - Export uses vertex_colors=False, images=False.

Nodes in public/hall/lounge_foyer.glb (~28k-32k tris target):
  1. lounge:checkin_desk        (<= 10,500 tris)  3.10m x 1.05m x 1.06m curved reception desk
  2. lounge:reception_credenza  (<=  6,500 tris)  2.90m x 0.52m x 2.05m back-wall hutch (back y=+0.26)
  3. lounge:cloak_alcove        (<=  8,200 tris)  2.80m x 0.68m x 2.15m valet cloakroom (back y=+0.34)
  4. lounge:champagne_console   (<=  5,800 tris)  1.75m x 0.62m x 0.88m curved champagne credenza
  5. lounge:foyer_centerpiece   (<=  5,200 tris)  1.62m diam x 0.78m table + low orchid bowl (<=1.24m!)
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402

import common as C  # noqa: E402

TRI_LIMITS = {
    'lounge:checkin_desk': 10500,
    'lounge:reception_credenza': 7500,
    'lounge:cloak_alcove': 15000,
    'lounge:champagne_console': 5800,
    'lounge:foyer_centerpiece': 5200,
}

UV_WOOD = 0.8
UV_LEATHER = 0.5
UV_MARBLE = 1.5
UV_METAL = 0.5
UV_PAPER = 0.35
UV_FABRIC = 0.45

ALLOWED_MATS = {
    'hallWalnut', 'hallGilt', 'hallBrass', 'hallBronze', 'hallVerde', 'hallCream',
    'hallOpal', 'hallBulb', 'hallGreenGlass', 'hallPorcelain', 'hallPalmStem',
    'hallPalmFrond', 'hallFlowerWarm', 'hallLeatherOxblood', 'hallLeatherGreen',
    'hallLeatherCognac', 'hallLeatherDark', 'hallFabricCream', 'hallFabricBurgundy',
    # New foyer material keys:
    'hallLedgerPage', 'hallMirror', 'hallCrystal', 'hallSilver',
    'hallWoolCharcoal', 'hallWoolCamel', 'hallWoolNavy',
}


# ------------------------------------------------------------------ core helpers

def smoothstep(a, b, x):
    if b == a:
        return 0.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def make_root(name):
    r = bpy.data.objects.new(name, None)
    r.empty_display_type = 'PLAIN_AXES'
    r['name'] = name
    C.link(r)
    return r


def ensure_uv(bm):
    return bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')


def box_uv(bm, scale=0.8, faces=None):
    uvl = ensure_uv(bm)
    bm.normal_update()
    target = faces if faces is not None else bm.faces
    for f in target:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for lp in f.loops:
            p = lp.vert.co
            u, v = (p.y, p.z) if ax == 0 else ((p.x, p.z) if ax == 1 else (p.x, p.y))
            lp[uvl].uv = (u / scale, v / scale)


def finalize_mesh(name, bm, mat, parent, sharp_deg=42.0, auto_uv_scale=None, weld=1e-5, recalc_normals=True):
    mat_tag = mat['mat']
    assert mat_tag in ALLOWED_MATS, f'Invalid material tag: {mat_tag}'
    if weld > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
    bad = [f for f in bm.faces if f.calc_area() < 1e-10]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context='FACES_ONLY')
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if auto_uv_scale is not None:
        box_uv(bm, scale=auto_uv_scale)
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    thresh = math.radians(sharp_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            if e.calc_face_angle(0.0) > thresh:
                e.smooth = False
        else:
            e.smooth = False
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    o['name'] = name
    o['mat'] = mat_tag
    C.link(o, parent)
    return o


def merge_bms(dst, src, xform=None):
    if xform is not None:
        bmesh.ops.transform(src, matrix=xform, verts=src.verts)
    uv_s = src.loops.layers.uv.get('UVMap')
    uv_d = ensure_uv(dst)
    vmap = {v: dst.verts.new(v.co) for v in src.verts}
    for f in src.faces:
        try:
            nf = dst.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        nf.smooth = f.smooth
        if uv_s is not None:
            for lp_s, lp_d in zip(f.loops, nf.loops):
                lp_d[uv_d].uv = lp_s[uv_s].uv
    src.free()


def rrect_pts(hw, hl, rc, n=3):
    pts = []
    rc = min(rc, hw - 1e-4, hl - 1e-4)
    if rc <= 1e-4:
        return [(hw, hl), (-hw, hl), (-hw, -hl), (hw, -hl)]
    for cx, cy, a0 in ((hw - rc, hl - rc, 0.0), (-hw + rc, hl - rc, 90.0),
                       (-hw + rc, -hl + rc, 180.0), (hw - rc, -hl + rc, 270.0)):
        for k in range(n + 1):
            a = math.radians(a0 + 90.0 * k / n)
            pts.append((cx + rc * math.cos(a), cy + rc * math.sin(a)))
    return pts


def loft_rings(bm, rings, cap_bot=True, cap_top=True, uv_scale=None, flip_caps=False):
    rows = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rows[0])
    faces = []
    for i in range(len(rows) - 1):
        for j in range(n):
            k = (j + 1) % n
            faces.append(bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j])))
    if cap_bot:
        faces.append(bm.faces.new(rows[0] if flip_caps else rows[0][::-1]))
    if cap_top:
        faces.append(bm.faces.new(rows[-1][::-1] if flip_caps else rows[-1]))
    if uv_scale is not None:
        uvl = ensure_uv(bm)
        cum_u = [0.0]
        for j in range(1, n + 1):
            cum_u.append(cum_u[-1] + (rows[0][j % n].co - rows[0][j - 1].co).length)
        cum_v = [0.0]
        for i in range(1, len(rows)):
            cum_v.append(cum_v[-1] + (rows[i][0].co - rows[i - 1][0].co).length)
        for i in range(len(rows) - 1):
            for j in range(n):
                f = faces[i * n + j]
                u0, u1 = cum_u[j] / uv_scale, cum_u[j + 1] / uv_scale
                v0, v1 = cum_v[i] / uv_scale, cum_v[i + 1] / uv_scale
                for lp, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                    lp[uvl].uv = uv
        if cap_bot:
            for lp in faces[-2 if cap_top else -1].loops:
                lp[uvl].uv = (lp.vert.co.x / uv_scale, lp.vert.co.y / uv_scale)
        if cap_top:
            for lp in faces[-1].loops:
                lp[uvl].uv = (lp.vert.co.x / uv_scale, lp.vert.co.y / uv_scale)
    return rows


def add_revolved(bm, profile, nseg=16, xform=Matrix.Identity(4), cap_bot=True, cap_top=True, uv_scale=UV_METAL, flute=0):
    if flute > 0:
        nseg = flute * 4
    z0, z1 = profile[0][1], profile[-1][1]
    span = max(z1 - z0, 1e-4)
    rings = []
    for r, z in profile:
        t = (z - z0) / span
        fade = smoothstep(0.06, 0.16, t) * (1.0 - smoothstep(0.84, 0.94, t)) if flute > 0 else 0.0
        row = []
        for k in range(nseg):
            a = 2.0 * math.pi * k / nseg
            rr = r
            if flute > 0 and r > 0.01:
                ph = k % 4
                depth = min(r * 0.11, 0.0040) * fade
                if ph == 2:
                    rr -= depth
                elif ph in (1, 3):
                    rr -= depth * 0.6
            row.append(xform @ Vector((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(row)
    loft_rings(bm, rings, cap_bot=cap_bot, cap_top=cap_top, uv_scale=uv_scale)


def add_fluted_tapered_leg(bm, z0, z1, r_bot, r_top, n_flutes=8, xform=Matrix.Identity(4), uv_scale=UV_WOOD):
    nseg = n_flutes * 4
    zs = [z0, z0 + 0.055, z1 - 0.055, z1]
    rings = []
    for z in zs:
        t = (z - z0) / max(z1 - z0, 1e-4)
        r_nom = r_bot + (r_top - r_bot) * t
        fade = smoothstep(z0 + 0.020, z0 + 0.055, z) * (1.0 - smoothstep(z1 - 0.055, z1 - 0.020, z))
        depth = min(r_nom * 0.115, 0.0038) * fade
        row = []
        for k in range(nseg):
            a = 2.0 * math.pi * k / nseg
            ph = k % 4
            dr = 0.0 if ph == 0 else (-depth if ph == 2 else -depth * 0.60)
            rr = r_nom + dr
            row.append(xform @ Vector((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(row)
    loft_rings(bm, rings, cap_bot=True, cap_top=True, uv_scale=uv_scale)


def add_bevel_box(bm, sx, sy, sz, center=(0, 0, 0), bevel=0.004, segs=1, rot=(0, 0, 0), uv_scale=UV_WOOD, xform=None):
    sub = bmesh.new()
    bmesh.ops.create_cube(sub, size=1.0)
    for v in sub.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    if bevel > 0:
        b = min(bevel, sx * 0.28, sy * 0.28, sz * 0.28)
        bmesh.ops.bevel(sub, geom=list(sub.edges), offset=b, segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(sub, faces=sub.faces)
    box_uv(sub, scale=uv_scale)
    xf = Matrix.Translation(center) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    if xform is not None:
        xf = xform @ xf
    merge_bms(bm, sub, xf)


def add_moulded_slab(bm, hw, hl, z0, z1, profile_pts, corner_r=0.014, n_corner=3, xform=Matrix.Identity(4), back_flat=False):
    rings = []
    for inset, fz in profile_pts:
        z = z0 + (z1 - z0) * fz
        pts = rrect_pts(hw - inset, hl - inset, max(corner_r - inset, 0.001), n=n_corner)
        if back_flat:
            pts = [(x, min(hl, y + inset) if y > 0.0 else y) for x, y in pts]
        rings.append([xform @ Vector((x, y, z)) for x, y in pts])
    loft_rings(bm, rings, cap_bot=True, cap_top=True, uv_scale=None)


def catmull_rom(pts, subs=2):
    if len(pts) < 3 or subs <= 1:
        return list(pts)
    ext = [pts[0] + (pts[0] - pts[1])] + list(pts) + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(subs):
            t = s / subs
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3))
    out.append(pts[-1])
    return out


def _sweep(bm, pts, radii, nseg=8, cap_start=True, cap_end=True, uv_scale=UV_METAL, up_hint=Vector((0, 0, 1)), rect_aspect=None):
    n = len(pts)
    rlist = [radii] * n if isinstance(radii, (int, float)) else list(radii)
    tangents = []
    for i in range(n):
        t = (pts[1] - pts[0]) if i == 0 else ((pts[-1] - pts[-2]) if i == n - 1 else (pts[i + 1] - pts[i - 1]))
        tangents.append(t.normalized() if t.length > 1e-6 else Vector((0, 0, 1)))
    ref = up_hint.normalized()
    if abs(tangents[0].dot(ref)) > 0.92:
        ref = Vector((1, 0, 0))
    b0 = tangents[0].cross(ref).normalized()
    n0 = b0.cross(tangents[0]).normalized()
    normals, binormals = [n0], [b0]
    for i in range(1, n):
        tp, tc = tangents[i - 1], tangents[i]
        axis = tp.cross(tc)
        if axis.length > 1e-6:
            ang = math.acos(max(-1.0, min(1.0, tp.dot(tc))))
            ni = (Matrix.Rotation(ang, 3, axis.normalized()) @ normals[-1]).normalized()
        else:
            ni = normals[-1]
        bi = tc.cross(ni).normalized()
        ni = bi.cross(tc).normalized()
        normals.append(ni)
        binormals.append(bi)
    if rect_aspect is not None:
        wr, hr = rect_aspect
        c = 0.28
        prof_2d = [(wr, hr * (1 - c)), (wr * (1 - c), hr), (-wr * (1 - c), hr), (-wr, hr * (1 - c)),
                   (-wr, -hr * (1 - c)), (-wr * (1 - c), -hr), (wr * (1 - c), -hr), (wr, -hr * (1 - c))]
    else:
        prof_2d = [(math.cos(2.0 * math.pi * k / nseg), math.sin(2.0 * math.pi * k / nseg)) for k in range(nseg)]
    rings = [[pts[i] + binormals[i] * (u * rlist[i]) + normals[i] * (v * rlist[i]) for u, v in prof_2d] for i in range(n)]
    loft_rings(bm, rings, cap_bot=cap_start, cap_top=cap_end, uv_scale=uv_scale)


def add_oblate_sphere(bm, radius, z_scale=1.0, segs=14, rings=8, xform=Matrix.Identity(4)):
    uvl = ensure_uv(bm)
    bot = bm.verts.new(xform @ Vector((0, 0, -radius * z_scale)))
    top = bm.verts.new(xform @ Vector((0, 0, radius * z_scale)))
    rows = []
    for i in range(1, rings):
        phi = -math.pi / 2.0 + math.pi * i / rings
        rr, zz = radius * math.cos(phi), radius * math.sin(phi) * z_scale
        rows.append([bm.verts.new(xform @ Vector((rr * math.cos(2 * math.pi * j / segs),
                                                  rr * math.sin(2 * math.pi * j / segs), zz)))
                     for j in range(segs)])
    for j in range(segs):
        jn = (j + 1) % segs
        f = bm.faces.new((bot, rows[0][jn], rows[0][j]))
        for lp in f.loops:
            lp[uvl].uv = (j / segs, 0.0)
    for i in range(len(rows) - 1):
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((rows[i][j], rows[i][jn], rows[i + 1][jn], rows[i + 1][j]))
            for lp, uv in zip(f.loops, ((j / segs, (i + 1) / rings), ((j + 1) / segs, (i + 1) / rings),
                                        ((j + 1) / segs, (i + 2) / rings), (j / segs, (i + 2) / rings))):
                lp[uvl].uv = uv
    for j in range(segs):
        jn = (j + 1) % segs
        f = bm.faces.new((rows[-1][j], rows[-1][jn], top))
        for lp in f.loops:
            lp[uvl].uv = (j / segs, 1.0)


def make_upright_uv_quad(name, verts_bl, mat, parent, expected_normal):
    """Single-face open quad with EXACT upright glTF UVs (flipY=false) and guaranteed outward normal!
    verts_bl: [bottom_left, bottom_right, top_right, top_left] as viewed FROM OUTSIDE.
    In Blender -> glTF (flipY=false): bottom gets v=0? Wait: Blender UV v=0 is bottom, glTF flips v -> 1-v,
    so Blender v=0 (bottom) becomes glTF v=1 (bottom of image with flipY=false)!
    Therefore assign (0,0)=BL, (1,0)=BR, (1,1)=TR, (0,1)=TL in Blender!
    """
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in verts_bl]
    f = bm.faces.new(vs)
    bm.normal_update()
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    if f.normal.dot(Vector(expected_normal).normalized()) < 0:
        bmesh.ops.reverse_faces(bm, faces=[f])
        uvs = uvs[::-1]
        # map reversed loop order cleanly by vertex coordinate match
        f.normal_update()
    uvl = ensure_uv(bm)
    v_to_uv = {vs[0]: (0.0, 0.0), vs[1]: (1.0, 0.0), vs[2]: (1.0, 1.0), vs[3]: (0.0, 1.0)}
    for lp in f.loops:
        lp[uvl].uv = v_to_uv[lp.vert]
    f.smooth = False
    return finalize_mesh(name, bm, mat, parent, sharp_deg=20.0, recalc_normals=False, weld=0.0)


# ------------------------------------------------------------------ reusable luxury lamps & props

def add_opal_dome_lamp(bm_brass, bm_gilt, bm_opal, bm_bulb, xform, scale=1.0):
    """Beaux-Arts urn-stem brass table lamp with smooth 20-seg double-walled opal dome."""
    s = scale
    prof = [
        (0.084 * s, 0.000), (0.084 * s, 0.014 * s), (0.070 * s, 0.026 * s),
        (0.040 * s, 0.044 * s), (0.025 * s, 0.074 * s), (0.046 * s, 0.140 * s),
        (0.052 * s, 0.184 * s), (0.042 * s, 0.224 * s), (0.022 * s, 0.258 * s),
        (0.013 * s, 0.300 * s), (0.013 * s, 0.372 * s),
    ]
    add_revolved(bm_brass, prof, nseg=14, xform=xform, uv_scale=UV_METAL)
    add_revolved(bm_gilt, [(0.025 * s, 0.254 * s), (0.031 * s, 0.264 * s), (0.025 * s, 0.274 * s)], nseg=12, xform=xform)
    add_revolved(bm_gilt, [(0.013 * s, 0.415 * s), (0.019 * s, 0.432 * s), (0.009 * s, 0.452 * s), (0.002 * s, 0.470 * s)], nseg=10, xform=xform)
    sh_prof = []
    for k in range(8):
        t = k / 7.0
        ang = t * math.pi * 0.44
        r = (0.150 - 0.110 * (math.sin(ang) ** 1.15)) * s
        z = (0.276 + 0.142 * math.sin(t * math.pi * 0.5)) * s
        sh_prof.append((r, z))
    for k in range(7, -1, -1):
        r, z = sh_prof[k]
        sh_prof.append((max(r - 0.005 * s, 0.034 * s), z - (0.004 * s if k > 0 else 0.0)))
    add_revolved(bm_opal, sh_prof, nseg=20, xform=xform, cap_bot=False, cap_top=False)
    rim_pts = [xform @ Vector((0.151 * s * math.cos(2 * math.pi * k / 20), 0.151 * s * math.sin(2 * math.pi * k / 20), 0.278 * s)) for k in range(21)]
    _sweep(bm_brass, rim_pts, 0.004 * s, nseg=6, cap_start=False, cap_end=False)
    add_oblate_sphere(bm_bulb, radius=0.030 * s, z_scale=1.18, segs=8, rings=5, xform=xform @ Matrix.Translation((0, 0, 0.340 * s)))


def add_curved_wall_loft(bm, x_fn, y_front_fn, y_back_fn, z0, z1, nx=20, uv_scale=UV_WOOD, cap_top=True, cap_bot=True):
    """Loft a curved-front solid block from z0..z1 across X (front bows along -Y, back stays flat/curved)."""
    xs = [x_fn(i / nx) for i in range(nx + 1)]
    ring_b, ring_t = [], []
    # CCW perimeter around bottom & top: front L->R, back R->L
    for x in xs:
        ring_b.append(Vector((x, y_front_fn(x), z0)))
        ring_t.append(Vector((x, y_front_fn(x), z1)))
    for x in reversed(xs):
        ring_b.append(Vector((x, y_back_fn(x), z0)))
        ring_t.append(Vector((x, y_back_fn(x), z1)))
    loft_rings(bm, [ring_b, ring_t], cap_bot=cap_bot, cap_top=cap_top, uv_scale=uv_scale)


def add_tailored_overcoat(bm_coat, bm_scarf, bm_brass, bm_wood, hanger_top, yaw=0.0, coat_len=1.06, has_scarf=False, seed=0.0):
    """Sculpted hanging tailored wool overcoat on a curved wood-and-brass shoulder hanger with claim tag & ribbon scarf."""
    xf = Matrix.Translation(hanger_top) @ Matrix.Rotation(yaw, 4, 'Z')
    # Brass hanger hook looping over z=0 coat rail (prominent & clearly visible above shoulders)
    hook_pts = catmull_rom([
        Vector((0.0, -0.020, 0.026)),
        Vector((0.0, 0.0, 0.044)),
        Vector((0.0, 0.024, 0.012)),
        Vector((0.0, 0.0, -0.028)),
        Vector((0.0, 0.0, -0.072)),
    ], subs=2)
    _sweep(bm_brass, [xf @ p for p in hook_pts], 0.0052, nseg=6)
    # Visible curved wooden shoulder hanger cradling the coat collar
    bar_pts = [xf @ Vector((x, 0.0, -0.074 - 0.058 * (x / 0.22) ** 2)) for x in (-0.215, -0.11, 0.0, 0.11, 0.215)]
    _sweep(bm_wood, bar_pts, 0.013, nseg=7, uv_scale=UV_WOOD)
    # Prominent gleaming oval brass claim-tag disc hanging neatly off the front of the hook
    tag_xf = xf @ Matrix.Translation((0.028, -0.030, -0.046)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    add_revolved(bm_brass, [(0.022, -0.0022), (0.022, 0.0022)], nseg=12, xform=tag_xf)
    _sweep(bm_brass, [xf @ Vector((0.0, -0.006, -0.010)), xf @ Vector((0.024, -0.028, -0.028))], 0.0022, nseg=5)

    # Coat body lofted hanging downward from collar (structured shoulders, waist taper, crisp A-line hem folds)
    nseg = 20
    levels = [
        (-0.088, 0.082, 0.058, 0.00),
        (-0.132, 0.210, 0.082, 0.03),
        (-0.260, 0.194, 0.098, 0.05),
        (-0.480, 0.178, 0.106, 0.09),
        (-0.740, 0.212, 0.128, 0.13),
        (-0.092 - coat_len, 0.242, 0.148, 0.18),
    ]
    rings = []
    for lz, rx, ry, pleat_amp in levels:
        row = []
        for k in range(nseg):
            a = 2.0 * math.pi * k / nseg
            ca, sa = math.cos(a), math.sin(a)
            pl = 1.0 + pleat_amp * math.sin(a * 5.0 + seed)
            px = rx * ca * pl
            lapel = 0.018 * math.exp(-((ca / 0.18) ** 2)) if (sa < -0.6 and lz < -0.14) else 0.0
            py = ry * sa * (1.0 + 0.06 * math.cos(a * 3.0 + seed * 1.7)) + lapel
            row.append(xf @ Vector((px, py, lz)))
        rings.append(row)
    loft_rings(bm_coat, rings, cap_bot=True, cap_top=True, uv_scale=UV_FABRIC)

    # Upturned tailored collar band framing the wooden hanger neck
    col_pts = catmull_rom([
        Vector((-0.072, -0.042, -0.105)),
        Vector((-0.082, 0.018, -0.080)),
        Vector((0.0, 0.060, -0.070)),
        Vector((0.082, 0.018, -0.080)),
        Vector((0.072, -0.042, -0.105)),
    ], subs=2)
    _sweep(bm_coat, [xf @ p for p in col_pts], 0.020, nseg=7, uv_scale=UV_FABRIC)

    # Separated tapered sleeves draping gently beside torso with turned cuffs
    for sgn in (-1.0, 1.0):
        sl_pts = catmull_rom([
            Vector((sgn * 0.190, 0.004, -0.145)),
            Vector((sgn * 0.236, -0.018, -0.345)),
            Vector((sgn * 0.224, -0.044, -0.585)),
            Vector((sgn * 0.206, -0.058, -0.715)),
        ], subs=2)
        sl_rads = [0.050, 0.048, 0.044, 0.040, 0.036, 0.033, 0.030]
        _sweep(bm_coat, [xf @ p for p in sl_pts], sl_rads[:len(sl_pts)], nseg=8, uv_scale=UV_FABRIC)
        _sweep(bm_coat, [xf @ Vector((sgn * 0.208, -0.056, -0.692)), xf @ Vector((sgn * 0.204, -0.060, -0.728))],
               [0.035, 0.034], nseg=8, uv_scale=UV_FABRIC)

    # Tailored folded notched lapels & twin rows of small brass buttons along front placket
    for sgn in (-1.0, 1.0):
        add_bevel_box(bm_coat, 0.064, 0.038, 0.175, (sgn * 0.052, -0.076, -0.185),
                      bevel=0.011, rot=(0.08, sgn * 0.24, sgn * 0.12), uv_scale=UV_FABRIC, xform=xf)
    for bz in (-0.34, -0.48, -0.62):
        add_revolved(bm_brass, [(0.0085, -0.003), (0.0085, 0.003)], nseg=6,
                     xform=xf @ Matrix.Translation((0.022, -0.106, bz)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))

    # Organically ribbon-draped cream silk scarf curving over collar with asymmetric crossover
    if has_scarf:
        sc_pts = catmull_rom([
            Vector((-0.038, -0.106, -0.46)),
            Vector((-0.058, -0.116, -0.28)),
            Vector((-0.062, -0.080, -0.105)),
            Vector((0.0, 0.058, -0.074)),
            Vector((0.066, -0.076, -0.105)),
            Vector((0.032, -0.120, -0.255)),
            Vector((-0.008, -0.124, -0.405)),
        ], subs=2)
        _sweep(bm_scarf, [xf @ p for p in sc_pts], 0.028, rect_aspect=(1.65, 0.26), uv_scale=UV_FABRIC)


def add_furled_umbrella(bm_cloth, bm_wood, bm_brass, base_pt, top_pt):
    """Slender furled umbrella leaning cleanly from base_pt up to curved J-handle at top_pt."""
    d = (top_pt - base_pt)
    ln = d.length
    dir_v = d.normalized()
    # Brass bottom ferrule tip
    _sweep(bm_brass, [base_pt, base_pt + dir_v * 0.085], [0.005, 0.0085], nseg=6)
    # Tapered furled silk canopy roll
    _sweep(bm_cloth, [base_pt + dir_v * 0.08, base_pt + dir_v * (ln - 0.18)], [0.009, 0.024], nseg=8, uv_scale=UV_FABRIC)
    # Brass strap band around middle
    mid = base_pt + dir_v * (ln * 0.56)
    _sweep(bm_brass, [mid - dir_v * 0.010, mid + dir_v * 0.010], 0.020, nseg=8)
    # Curved walnut crook handle
    ref = Vector((0, 1, 0)) if abs(dir_v.y) < 0.8 else Vector((1, 0, 0))
    side = dir_v.cross(ref).normalized()
    st = base_pt + dir_v * (ln - 0.19)
    cr = catmull_rom([
        st,
        st + dir_v * 0.13,
        st + dir_v * 0.21 + side * 0.032,
        st + dir_v * 0.21 + side * 0.072,
        st + dir_v * 0.15 + side * 0.088,
    ], subs=2)
    _sweep(bm_wood, cr, 0.0105, nseg=6, uv_scale=UV_WOOD)


def add_fedora(bm_felt, bm_band, xform):
    """Classic 1910s pinched-crown felt fedora with gently curved brim & ribbon band."""
    # Curved wide brim
    brim_prof = [
        (0.165, 0.006), (0.145, 0.000), (0.105, 0.004), (0.095, 0.018),
        (0.088, 0.082), (0.072, 0.118), (0.035, 0.122), (0.004, 0.112),
    ]
    add_revolved(bm_felt, brim_prof, nseg=18, xform=xform, cap_bot=True, cap_top=True, uv_scale=UV_FABRIC)
    # Grosgrain ribbon band
    add_revolved(bm_band, [(0.097, 0.016), (0.096, 0.044)], nseg=18, xform=xform, cap_bot=False, cap_top=False, uv_scale=UV_FABRIC)


# ------------------------------------------------------------------ material palette

def make_material(tag, base, rough=0.5, metal=0.0, coat=0.0, coat_rough=0.15, sheen=0.0, emit=None, emit_str=0.0, alpha=1.0, transmission=0.0):
    m = bpy.data.materials.new(tag)
    m['mat'] = tag
    b = C.principled(m)
    C.set_in(b, 'Base Color', (*base, 1.0))
    C.set_in(b, 'Roughness', rough)
    C.set_in(b, 'Metallic', metal)
    if coat > 0:
        C.set_in(b, 'Coat Weight', coat)
        C.set_in(b, 'Coat Roughness', coat_rough)
    if sheen > 0:
        C.set_in(b, 'Sheen Weight', sheen)
        C.set_in(b, 'Sheen Roughness', 0.45)
    if emit is not None and emit_str > 0:
        C.set_in(b, 'Emission Color', (*emit, 1.0))
        C.set_in(b, 'Emission Strength', emit_str)
    if transmission > 0:
        C.set_in(b, 'Transmission Weight', transmission)
    if alpha < 1.0:
        C.set_in(b, 'Alpha', alpha)
    m.use_backface_culling = False
    return m


def build_materials(preview=False):
    M = {
        'hallWalnut': make_material('hallWalnut', (0.145, 0.078, 0.042), rough=0.35, coat=0.34, coat_rough=0.22),
        'hallGilt': make_material('hallGilt', (0.84, 0.65, 0.25), rough=0.21, metal=1.0),
        'hallBrass': make_material('hallBrass', (0.72, 0.53, 0.22), rough=0.25, metal=1.0),
        'hallBronze': make_material('hallBronze', (0.17, 0.125, 0.085), rough=0.36, metal=0.90),
        'hallSilver': make_material('hallSilver', (0.84, 0.85, 0.87), rough=0.16, metal=1.0),
        'hallVerde': make_material('hallVerde', (0.040, 0.100, 0.072), rough=0.13, coat=0.58, coat_rough=0.07),
        'hallCream': make_material('hallCream', (0.86, 0.81, 0.72), rough=0.18, coat=0.48, coat_rough=0.10),
        'hallOpal': make_material('hallOpal', (0.97, 0.90, 0.74), rough=0.26, emit=(1.0, 0.84, 0.55), emit_str=2.6 if preview else 1.4),
        'hallBulb': make_material('hallBulb', (1.0, 0.86, 0.56), rough=0.10, emit=(1.0, 0.82, 0.45), emit_str=11.0 if preview else 6.0),
        'hallGreenGlass': make_material('hallGreenGlass', (0.014, 0.15, 0.052), rough=0.08, coat=0.78, coat_rough=0.04, transmission=0.25 if preview else 0.15),
        'hallCrystal': make_material('hallCrystal', (0.95, 0.97, 0.99), rough=0.04, coat=0.9, transmission=0.88 if preview else 0.75, alpha=0.35),
        'hallMirror': make_material('hallMirror', (0.92, 0.93, 0.92), rough=0.02, metal=1.0),
        'hallPorcelain': make_material('hallPorcelain', (0.93, 0.90, 0.84), rough=0.14, coat=0.65, coat_rough=0.06),
        'hallPalmStem': make_material('hallPalmStem', (0.09, 0.17, 0.06), rough=0.56),
        'hallPalmFrond': make_material('hallPalmFrond', (0.07, 0.19, 0.065), rough=0.44, coat=0.22),
        'hallFlowerWarm': make_material('hallFlowerWarm', (0.96, 0.92, 0.84), rough=0.52, sheen=0.25),
        'hallLeatherOxblood': make_material('hallLeatherOxblood', (0.21, 0.042, 0.036), rough=0.40, coat=0.18, coat_rough=0.32, sheen=0.15),
        'hallLeatherGreen': make_material('hallLeatherGreen', (0.052, 0.135, 0.085), rough=0.42, coat=0.16, coat_rough=0.34, sheen=0.15),
        'hallLeatherCognac': make_material('hallLeatherCognac', (0.38, 0.19, 0.078), rough=0.40, coat=0.20, coat_rough=0.28),
        'hallLeatherDark': make_material('hallLeatherDark', (0.072, 0.048, 0.038), rough=0.38, coat=0.20, coat_rough=0.30),
        'hallFabricCream': make_material('hallFabricCream', (0.90, 0.84, 0.72), rough=0.80, sheen=0.38),
        'hallFabricBurgundy': make_material('hallFabricBurgundy', (0.22, 0.042, 0.055), rough=0.84, sheen=0.45),
        'hallWoolCharcoal': make_material('hallWoolCharcoal', (0.088, 0.090, 0.096), rough=0.88, sheen=0.42),
        'hallWoolCamel': make_material('hallWoolCamel', (0.48, 0.34, 0.19), rough=0.88, sheen=0.45),
        'hallWoolNavy': make_material('hallWoolNavy', (0.046, 0.068, 0.145), rough=0.88, sheen=0.42),
        'hallLedgerPage': make_material('hallLedgerPage', (0.91, 0.85, 0.72), rough=0.78),
    }
    if preview:
        _pv_wood(M['hallWalnut'], (0.19, 0.10, 0.052), (0.072, 0.036, 0.018))
        _pv_marble(M['hallVerde'], (0.018, 0.062, 0.042), (0.21, 0.31, 0.24), scale=4.2)
        _pv_marble(M['hallCream'], (0.86, 0.80, 0.71), (0.64, 0.56, 0.46), scale=3.6)
        _pv_ledger(M['hallLedgerPage'])
    return M


def _pv_wood(mat, c1, c2):
    nt = mat.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1.5, 8.0, 2.0)
    ns = nt.nodes.new('ShaderNodeTexNoise')
    ns.inputs['Scale'].default_value = 12.0
    ns.inputs['Detail'].default_value = 6.0
    ns.inputs['Distortion'].default_value = 1.4
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].position, cr.color_ramp.elements[0].color = 0.30, (*c2, 1.0)
    cr.color_ramp.elements[1].position, cr.color_ramp.elements[1].color = 0.72, (*c1, 1.0)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], ns.inputs['Vector'])
    nt.links.new(ns.outputs['Fac'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])


def _pv_marble(mat, c_base, c_vein, scale=4.0):
    nt = mat.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    ns = nt.nodes.new('ShaderNodeTexNoise')
    ns.inputs['Scale'].default_value = scale
    ns.inputs['Detail'].default_value = 8.0
    ns.inputs['Distortion'].default_value = 2.5
    wv = nt.nodes.new('ShaderNodeTexWave')
    wv.wave_type = 'BANDS'
    wv.bands_direction = 'DIAGONAL'
    wv.inputs['Scale'].default_value = 2.4
    wv.inputs['Distortion'].default_value = 16.0
    wv.inputs['Detail'].default_value = 7.0
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].position, cr.color_ramp.elements[0].color = 0.0, (*c_base, 1.0)
    e1 = cr.color_ramp.elements.new(0.84)
    e1.color = (*c_base, 1.0)
    cr.color_ramp.elements[2].position, cr.color_ramp.elements[2].color = 0.96, (*c_vein, 1.0)
    nt.links.new(tc.outputs['Object'], ns.inputs['Vector'])
    nt.links.new(ns.outputs['Color'], wv.inputs['Vector'])
    nt.links.new(wv.outputs['Fac'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])


def _pv_ledger(mat):
    nt = mat.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    wv = nt.nodes.new('ShaderNodeTexWave')
    wv.wave_type = 'BANDS'
    wv.bands_direction = 'Y'
    wv.inputs['Scale'].default_value = 34.0
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].position, cr.color_ramp.elements[0].color = 0.0, (0.42, 0.36, 0.28, 1.0)
    cr.color_ramp.elements[1].position, cr.color_ramp.elements[1].color = 0.14, (0.93, 0.87, 0.74, 1.0)
    nt.links.new(tc.outputs['UV'], wv.inputs['Vector'])
    nt.links.new(wv.outputs['Fac'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(tc.outputs['UV'], sep.inputs['Vector'])


# ------------------------------------------------------------------ 1. lounge:checkin_desk

def build_checkin_desk(M):
    """3.10m x 1.05m x 1.06m curved-front First-Class Check-In Desk with twin lamps, register, bell, tray & bud vase."""
    root = make_root('lounge:checkin_desk')
    objs = []

    bm_wood = bmesh.new()
    bm_verde = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_silver = bmesh.new()
    bm_opal = bmesh.new()
    bm_bulb = bmesh.new()
    bm_dark = bmesh.new()
    bm_paper = bmesh.new()
    bm_porc = bmesh.new()
    bm_frond = bmesh.new()
    bm_flw = bmesh.new()

    W = 3.10
    hw = W * 0.5
    def y_bow(x, base=-0.31, amp=0.16):
        return base - amp * math.cos(math.pi * max(-1.0, min(1.0, x / hw)) * 0.5)

    # ---- A. Stepped walnut plinth, curved carcass & brass kickband (grounded z=0) ----
    add_curved_wall_loft(bm_wood, lambda t: -1.44 + 2.88 * t, lambda x: y_bow(x, -0.28, 0.15), lambda x: 0.34, 0.000, 0.095, nx=18)
    add_curved_wall_loft(bm_brass, lambda t: -1.45 + 2.90 * t, lambda x: y_bow(x, -0.292, 0.152), lambda x: -0.22, 0.000, 0.036, nx=18, uv_scale=UV_METAL)
    # Main curved carcass body (z = 0.092..0.990)
    add_curved_wall_loft(bm_wood, lambda t: -1.40 + 2.80 * t, lambda x: y_bow(x, -0.24, 0.15), lambda x: 0.32, 0.092, 0.990, nx=18)
    # Subtle brass mid-rail moulding strip along bowed front
    add_curved_wall_loft(bm_brass, lambda t: -1.42 + 2.84 * t, lambda x: y_bow(x, -0.268, 0.152), lambda x: -0.18, 0.855, 0.875, nx=18, uv_scale=UV_METAL)
    add_curved_wall_loft(bm_brass, lambda t: -1.42 + 2.84 * t, lambda x: y_bow(x, -0.268, 0.152), lambda x: -0.18, 0.245, 0.265, nx=18, uv_scale=UV_METAL)

    # 5 fluted vertical walnut pilasters hugging the curved front with brass collars
    for px in (-1.34, -0.68, 0.0, 0.68, 1.34):
        py = y_bow(px, -0.248, 0.15)
        add_fluted_tapered_leg(bm_wood, 0.135, 0.945, 0.044, 0.044, n_flutes=8,
                               xform=Matrix.Translation((px, py, 0.0)), uv_scale=UV_WOOD)
        for cz in (0.130, 0.950):
            add_revolved(bm_brass, [(0.048, cz - 0.022), (0.056, cz), (0.048, cz + 0.022)],
                         nseg=10, xform=Matrix.Translation((px, py, 0.0)), uv_scale=UV_METAL)

    # Staff-side lower return work counter (+Y side) & 4 drawers w/ brass pulls
    add_bevel_box(bm_wood, 2.74, 0.32, 0.040, (0, 0.36, 0.780), bevel=0.006, uv_scale=UV_WOOD)
    for dx in (-0.98, -0.34, 0.34, 0.98):
        add_bevel_box(bm_wood, 0.54, 0.018, 0.120, (dx, 0.330, 0.680), bevel=0.004, uv_scale=UV_WOOD)
        add_bevel_box(bm_brass, 0.068, 0.012, 0.022, (dx, 0.345, 0.680), bevel=0.002, uv_scale=UV_METAL)

    # ---- B. Curved cantilevered Verde Alpi marble transaction counter (top exact z = 1.060m!) ----
    # Sub-apron wood support + stepped marble overhang
    add_curved_wall_loft(bm_wood, lambda t: -1.49 + 2.98 * t, lambda x: y_bow(x, -0.34, 0.16), lambda x: 0.44, 0.960, 0.996, nx=20)
    add_curved_wall_loft(bm_verde, lambda t: -1.55 + 3.10 * t, lambda x: y_bow(x, -0.37, 0.16), lambda x: 0.49, 0.995, 1.032, nx=22, uv_scale=UV_MARBLE)
    add_curved_wall_loft(bm_verde, lambda t: -1.54 + 3.08 * t, lambda x: y_bow(x, -0.36, 0.158), lambda x: 0.48, 1.030, 1.060, nx=22, uv_scale=UV_MARBLE)

    # ---- C. Curved brass guest foot-rail & 5 floor brackets ----
    rail_pts = [Vector((-1.32 + 2.64 * i / 16, y_bow(-1.32 + 2.64 * i / 16, -0.44, 0.152), 0.185)) for i in range(17)]
    _sweep(bm_brass, rail_pts, 0.016, nseg=8)
    for bx in (-1.28, -0.64, 0.0, 0.64, 1.28):
        by_f = y_bow(bx, -0.44, 0.152)
        by_b = y_bow(bx, -0.26, 0.152)
        add_revolved(bm_brass, [(0.032, 0.000), (0.032, 0.012), (0.016, 0.032), (0.014, 0.185)],
                     nseg=8, xform=Matrix.Translation((bx, by_f, 0.0)))
        _sweep(bm_brass, [Vector((bx, by_f, 0.185)), Vector((bx, by_b, 0.185))], 0.013, nseg=6)

    # ---- D. Twin glowing brass-and-opal desk lamps (x = +-1.12) ----
    for lx in (-1.12, 1.12):
        add_opal_dome_lamp(bm_brass, bm_gilt, bm_opal, bm_bulb, Matrix.Translation((lx, -0.04, 1.060)), scale=0.95)

    # ---- E. Open leather First-Class Guest Register + upright UV-mapped double page + fountain pen ----
    rx, ry, rz = -0.18, -0.16, 1.060
    # Leather cover boards resting cleanly on marble
    add_bevel_box(bm_dark, 0.56, 0.34, 0.012, (rx, ry, rz + 0.006), bevel=0.003, uv_scale=UV_LEATHER)
    # Thick fanned cream page stack under the top double page
    add_bevel_box(bm_paper, 0.255, 0.312, 0.020, (rx - 0.132, ry, rz + 0.021), bevel=0.002, uv_scale=UV_PAPER)
    add_bevel_box(bm_paper, 0.255, 0.312, 0.020, (rx + 0.132, ry, rz + 0.021), bevel=0.002, uv_scale=UV_PAPER)
    # Center binding crease
    add_bevel_box(bm_dark, 0.022, 0.316, 0.014, (rx, ry, rz + 0.018), bevel=0.003, uv_scale=UV_LEATHER)
    # Upright UV-mapped guest register double-page (`hallLedgerPage`, front viewed from -Y!)
    objs.append(make_upright_uv_quad(
        'lounge:checkin_desk:ledger',
        [
            Vector((rx - 0.258, ry - 0.154, rz + 0.032)),  # bottom-left (near guest)
            Vector((rx + 0.258, ry - 0.154, rz + 0.032)),  # bottom-right
            Vector((rx + 0.258, ry + 0.154, rz + 0.034)),  # top-right (further toward +Y)
            Vector((rx - 0.258, ry + 0.154, rz + 0.034)),  # top-left
        ],
        M['hallLedgerPage'], root, expected_normal=(0, 0, 1),
    ))
    # Brass pen tray + fountain pen
    add_bevel_box(bm_brass, 0.20, 0.048, 0.006, (rx + 0.04, ry - 0.205, rz + 0.003), bevel=0.002)
    pen_xf = Matrix.Translation((rx + 0.04, ry - 0.205, rz + 0.010)) @ Matrix.Rotation(0.08, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    add_revolved(bm_dark, [(0.003, -0.075), (0.006, -0.048), (0.006, 0.036), (0.004, 0.058)], nseg=8, xform=pen_xf)
    add_revolved(bm_gilt, [(0.004, 0.056), (0.001, 0.076)], nseg=6, xform=pen_xf)

    # ---- F. Turned brass reception service bell (center-right x=+0.38, y=-0.24) ----
    bx_bell, by_bell = 0.38, -0.24
    bell_prof = [
        (0.056, 0.000), (0.056, 0.010), (0.046, 0.016), (0.048, 0.022),
        (0.045, 0.038), (0.034, 0.054), (0.018, 0.064), (0.006, 0.068),
    ]
    add_revolved(bm_brass, bell_prof, nseg=16, xform=Matrix.Translation((bx_bell, by_bell, rz)))
    add_revolved(bm_gilt, [(0.006, 0.066), (0.006, 0.078), (0.011, 0.081), (0.008, 0.084)],
                 nseg=10, xform=Matrix.Translation((bx_bell, by_bell, rz)))

    # ---- G. Silver boarding-pass tray with cream cards (x=+0.72, y=-0.12) ----
    tx, ty = 0.72, -0.12
    add_revolved(bm_silver, [(0.095, 0.000), (0.125, 0.004), (0.145, 0.018), (0.138, 0.022), (0.112, 0.009), (0.002, 0.007)],
                 nseg=18, xform=Matrix.Translation((tx, ty, rz)))
    for k, ang in enumerate((0.22, -0.15, 0.06)):
        add_bevel_box(bm_paper, 0.14, 0.068, 0.0025, (tx + (k - 1) * 0.012, ty + k * 0.006, rz + 0.011 + k * 0.003),
                      bevel=0.0005, rot=(0.03, -0.02, ang), uv_scale=UV_PAPER)

    # ---- H. Low porcelain bud vase w/ ivory blossoms (x=-0.72, y=-0.16) ----
    vx, vy = -0.72, -0.16
    vase_prof = [(0.036, 0.000), (0.048, 0.042), (0.044, 0.088), (0.022, 0.135), (0.028, 0.158), (0.022, 0.162)]
    add_revolved(bm_porc, vase_prof, nseg=14, xform=Matrix.Translation((vx, vy, rz)))
    add_revolved(bm_gilt, [(0.038, 0.000), (0.038, 0.010)], nseg=12, xform=Matrix.Translation((vx, vy, rz)))
    for k in range(3):
        a = k * 2.1 + 0.4
        top = Vector((vx + 0.045 * math.cos(a), vy + 0.045 * math.sin(a), rz + 0.23 + k * 0.018))
        _sweep(bm_frond, [Vector((vx, vy, rz + 0.14)), top], [0.004, 0.0025], nseg=5)
        add_oblate_sphere(bm_flw, radius=0.022, z_scale=0.65, segs=8, rings=5, xform=Matrix.Translation(top))

    objs.append(finalize_mesh('lounge:checkin_desk:wood', bm_wood, M['hallWalnut'], root, sharp_deg=42.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('lounge:checkin_desk:marble', bm_verde, M['hallVerde'], root, sharp_deg=38.0, auto_uv_scale=UV_MARBLE))
    objs.append(finalize_mesh('lounge:checkin_desk:brass', bm_brass, M['hallBrass'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:checkin_desk:gilt', bm_gilt, M['hallGilt'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:checkin_desk:silver', bm_silver, M['hallSilver'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:checkin_desk:opal', bm_opal, M['hallOpal'], root, sharp_deg=68.0))
    objs.append(finalize_mesh('lounge:checkin_desk:bulbs', bm_bulb, M['hallBulb'], root, sharp_deg=68.0))
    objs.append(finalize_mesh('lounge:checkin_desk:leather', bm_dark, M['hallLeatherDark'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('lounge:checkin_desk:paper', bm_paper, M['hallFabricCream'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('lounge:checkin_desk:porcelain', bm_porc, M['hallPorcelain'], root, sharp_deg=55.0))
    objs.append(finalize_mesh('lounge:checkin_desk:foliage', bm_frond, M['hallPalmFrond'], root, sharp_deg=55.0))
    objs.append(finalize_mesh('lounge:checkin_desk:flowers', bm_flw, M['hallFlowerWarm'], root, sharp_deg=58.0))
    return root, objs


# ------------------------------------------------------------------ 2. lounge:reception_credenza

def build_reception_credenza(M):
    """2.90m x 0.52m x 2.05m back-wall Suite & Key Credenza (back strictly flush at y=+0.26)."""
    root = make_root('lounge:reception_credenza')
    objs = []

    bm_wood = bmesh.new()
    bm_verde = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_opal = bmesh.new()
    bm_bulb = bmesh.new()
    bm_paper = bmesh.new()

    W, D = 2.90, 0.52

    # ---- A. Lower sideboard cabinet (z=0..0.92, back flush at y=+0.26) ----
    add_bevel_box(bm_wood, 2.82, 0.48, 0.088, (0, 0.020, 0.044), bevel=0.008, uv_scale=UV_WOOD)
    add_bevel_box(bm_brass, 2.84, 0.016, 0.022, (0, -0.222, 0.011), bevel=0.002)
    add_bevel_box(bm_wood, 2.78, 0.47, 0.800, (0, 0.025, 0.486), bevel=0.008, uv_scale=UV_WOOD)
    # 5 fluted vertical pilasters across lower cabinet
    for px in (-1.34, -0.68, 0.0, 0.68, 1.34):
        add_fluted_tapered_leg(bm_wood, 0.115, 0.845, 0.036, 0.036, n_flutes=6,
                               xform=Matrix.Translation((px, -0.215, 0.0)), uv_scale=UV_WOOD)
    # 4 recessed framed doors + 4 upper drawers w/ brass pulls
    for dx in (-1.01, -0.34, 0.34, 1.01):
        add_bevel_box(bm_wood, 0.56, 0.018, 0.440, (dx, -0.218, 0.365), bevel=0.005, uv_scale=UV_WOOD)
        add_bevel_box(bm_wood, 0.56, 0.018, 0.140, (dx, -0.218, 0.728), bevel=0.005, uv_scale=UV_WOOD)
        add_bevel_box(bm_brass, 0.068, 0.012, 0.020, (dx, -0.232, 0.728), bevel=0.002)
        add_revolved(bm_brass, [(0.014, 0.0), (0.012, 0.010), (0.018, 0.018), (0.008, 0.026)],
                     nseg=10, xform=Matrix.Translation((dx + (0.18 if dx < 0 else -0.18), -0.228, 0.380)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    # Ogee-bevelled verde-marble counter slab (back flush y=+0.26)
    m_prof = [(0.014, 0.00), (0.012, 0.25), (0.003, 0.55), (0.000, 0.86), (0.005, 1.00)]
    add_moulded_slab(bm_verde, W * 0.5, D * 0.5, 0.880, 0.920, m_prof, corner_r=0.014, n_corner=3, back_flat=True)

    # ---- B. Upper arched hutch (z=0.92..2.05, back strictly flush at y=+0.26, depth 0.28m) ----
    # Thin rear backboard panel ONLY (leaves left/right pigeonhole cubbies wide open!)
    add_bevel_box(bm_wood, 2.74, 0.024, 0.980, (0, 0.248, 1.410), bevel=0.004, uv_scale=UV_WOOD)
    # Center solid backing panel behind mirror
    add_bevel_box(bm_wood, 1.12, 0.255, 0.980, (0, 0.125, 1.410), bevel=0.006, uv_scale=UV_WOOD)
    # Side wings: dark Verde marble backing + crisp 3x4 cubby grid + forward brass suite keys & wax-sealed envelopes + cornice gallery light!
    for sgn in (-1.0, 1.0):
        # Rich verde marble recess lining behind the cubbies so brass fobs & cream mail pop vividly
        add_bevel_box(bm_verde, 0.735, 0.014, 0.945, (sgn * 0.93, 0.228, 1.400), bevel=0.002, uv_scale=UV_MARBLE)
        for dx in (0.56, 0.805, 1.05, 1.295):
            add_bevel_box(bm_wood, 0.020, 0.240, 0.955, (sgn * dx, 0.110, 1.400), bevel=0.003, uv_scale=UV_WOOD)
        for sz in (1.16, 1.40, 1.64):
            add_bevel_box(bm_wood, 0.74, 0.230, 0.018, (sgn * 0.93, 0.110, sz), bevel=0.002, uv_scale=UV_WOOD)
        # Front brass guard wires across all 4 rows
        for gz in (0.99, 1.23, 1.47, 1.71):
            _sweep(bm_brass, [Vector((sgn * 0.57, 0.005, gz)), Vector((sgn * 1.28, 0.005, gz))], 0.0038, nseg=6)
        # Prominent forward brass suite key-fobs + key stems & alternating wax-sealed cream envelopes
        for r_idx, row_top in enumerate((1.15, 1.39, 1.63, 1.87)):
            for c_idx, col_x in enumerate((0.682, 0.928, 1.172)):
                # Hook + ring + sculpted oval brass key fob brought clearly forward (y = 0.075)
                hook_z = row_top - 0.014
                _sweep(bm_brass, [Vector((sgn * col_x, 0.095, hook_z)), Vector((sgn * col_x, 0.075, hook_z - 0.032))], 0.0028, nseg=5)
                fob_xf = Matrix.Translation((sgn * col_x, 0.075, hook_z - 0.056)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
                add_revolved(bm_gilt, [(0.018, -0.0035), (0.018, 0.0035)], nseg=10, xform=fob_xf)
                # Key blade hanging beside fob
                add_bevel_box(bm_brass, 0.005, 0.004, 0.048, (sgn * (col_x + 0.012), 0.075, hook_z - 0.068), bevel=0.001)
                if (r_idx + c_idx) % 2 == 0:
                    add_bevel_box(bm_paper, 0.145, 0.010, 0.098, (sgn * col_x, 0.092, row_top - 0.175),
                                  bevel=0.001, rot=(-0.18, 0, sgn * 0.06), uv_scale=UV_PAPER)
        # Slim brass gallery light hood + glowing bulb bar tucked under each wing's upper cornice
        _sweep(bm_brass, [Vector((sgn * 0.62, -0.042, 1.898)), Vector((sgn * 1.24, -0.042, 1.898))], 0.016, nseg=8)
        _sweep(bm_bulb, [Vector((sgn * 0.64, -0.036, 1.884)), Vector((sgn * 1.22, -0.036, 1.884))], 0.0075, nseg=6)

    # ---- C. Stepped Beaux-Arts arched pediment crown peaking at exact z = 2.050m ----
    cap_rings = []
    for i in range(21):
        rx = -1.42 + 2.84 * i / 20
        arch = 0.130 * math.exp(-((rx / 0.62) ** 2))
        hz = 1.920 + arch
        cap_rings.append([
            Vector((rx, -0.035, 1.885)), Vector((rx, 0.260, 1.885)),
            Vector((rx, 0.260, hz)), Vector((rx, -0.035, hz)),
        ])
    loft_rings(bm_wood, cap_rings, cap_bot=True, cap_top=True, uv_scale=UV_WOOD)
    # Gilt keystone crest finial at apex
    add_bevel_box(bm_gilt, 0.12, 0.042, 0.095, (0, -0.038, 1.995), bevel=0.008)

    # ---- D. Optically flat beveled center mirror (`hallMirror`, facing -Y!) ----
    add_bevel_box(bm_wood, 1.06, 0.036, 0.92, (0, -0.012, 1.410), bevel=0.008, uv_scale=UV_WOOD)
    add_bevel_box(bm_gilt, 0.98, 0.022, 0.84, (0, -0.022, 1.410), bevel=0.004)
    # Flat-shaded mirror quad facing -Y (glTF +Z)
    objs.append(make_upright_uv_quad(
        'lounge:reception_credenza:mirror',
        [
            Vector((-0.46, -0.036, 1.02)),
            Vector((0.46, -0.036, 1.02)),
            Vector((0.46, -0.036, 1.80)),
            Vector((-0.46, -0.036, 1.80)),
        ],
        M['hallMirror'], root, expected_normal=(0, -1, 0),
    ))

    # ---- E. Twin warm brass wall sconces flanking the mirror (x = +-0.58, z = 1.54) ----
    for sgn in (-1.0, 1.0):
        sx = sgn * 0.57
        add_revolved(bm_brass, [(0.044, 0.0), (0.040, 0.012), (0.020, 0.024)], nseg=12,
                     xform=Matrix.Translation((sx, -0.020, 1.52)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
        arm = catmull_rom([
            Vector((sx, -0.030, 1.52)),
            Vector((sx, -0.105, 1.50)),
            Vector((sx, -0.145, 1.56)),
            Vector((sx, -0.145, 1.61)),
        ], subs=2)
        _sweep(bm_brass, arm, 0.0085, nseg=8)
        add_revolved(bm_gilt, [(0.016, 1.605), (0.034, 1.622), (0.042, 1.640)], nseg=12, xform=Matrix.Translation((sx, -0.145, 0.0)))
        add_oblate_sphere(bm_opal, radius=0.068, z_scale=0.95, segs=14, rings=9, xform=Matrix.Translation((sx, -0.145, 1.695)))
        add_oblate_sphere(bm_bulb, radius=0.024, z_scale=1.15, segs=6, rings=4, xform=Matrix.Translation((sx, -0.145, 1.695)))

    objs.append(finalize_mesh('lounge:reception_credenza:wood', bm_wood, M['hallWalnut'], root, sharp_deg=42.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('lounge:reception_credenza:marble', bm_verde, M['hallVerde'], root, sharp_deg=38.0, auto_uv_scale=UV_MARBLE))
    objs.append(finalize_mesh('lounge:reception_credenza:brass', bm_brass, M['hallBrass'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:reception_credenza:gilt', bm_gilt, M['hallGilt'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:reception_credenza:opal', bm_opal, M['hallOpal'], root, sharp_deg=68.0))
    objs.append(finalize_mesh('lounge:reception_credenza:bulbs', bm_bulb, M['hallBulb'], root, sharp_deg=68.0))
    objs.append(finalize_mesh('lounge:reception_credenza:paper', bm_paper, M['hallFabricCream'], root, sharp_deg=42.0))
    return root, objs


# ------------------------------------------------------------------ 3. lounge:cloak_alcove

def build_cloak_alcove(M):
    """2.80m x 0.68m x 2.15m walnut & brass Coat, Hat & Luggage Valet Cloister (back strictly flush y=+0.34)."""
    root = make_root('lounge:cloak_alcove')
    objs = []

    bm_wood = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_char = bmesh.new()
    bm_camel = bmesh.new()
    bm_navy = bmesh.new()
    bm_burg = bmesh.new()
    bm_cream = bmesh.new()
    bm_cog = bmesh.new()
    bm_grn = bmesh.new()
    bm_dark = bmesh.new()

    # ---- A. Panelled walnut alcove frame (back strictly flush at y=+0.34, top exact z=2.15m) ----
    # Plinth & back wainscot wall
    add_bevel_box(bm_wood, 2.76, 0.66, 0.085, (0, 0.010, 0.0425), bevel=0.008, uv_scale=UV_WOOD)
    add_bevel_box(bm_wood, 2.72, 0.045, 2.02, (0, 0.317, 1.095), bevel=0.006, uv_scale=UV_WOOD)
    # Recessed wainscot frame panels on back wall
    for px in (-0.90, -0.30, 0.30, 0.90):
        add_bevel_box(bm_wood, 0.50, 0.018, 0.92, (px, 0.290, 0.98), bevel=0.005, uv_scale=UV_WOOD)
    # Side walls & front fluted pilasters
    for sgn in (-1.0, 1.0):
        add_bevel_box(bm_wood, 0.068, 0.66, 2.02, (sgn * 1.335, 0.010, 1.095), bevel=0.008, uv_scale=UV_WOOD)
        add_fluted_tapered_leg(bm_wood, 0.100, 2.04, 0.046, 0.046, n_flutes=8,
                               xform=Matrix.Translation((sgn * 1.335, -0.305, 0.0)), uv_scale=UV_WOOD)
        for cz in (0.115, 2.045):
            add_revolved(bm_brass, [(0.050, cz - 0.020), (0.058, cz), (0.050, cz + 0.020)],
                         nseg=10, xform=Matrix.Translation((sgn * 1.335, -0.305, 0.0)))
    # Stepped Beaux-Arts cornice crowning at exact z = 2.150m
    add_bevel_box(bm_wood, 2.78, 0.68, 0.048, (0, 0.000, 2.085), bevel=0.006, uv_scale=UV_WOOD)
    add_bevel_box(bm_wood, 2.80, 0.70, 0.044, (0, -0.010, 2.128), bevel=0.007, uv_scale=UV_WOOD)
    add_bevel_box(bm_brass, 2.76, 0.018, 0.016, (0, -0.342, 2.078), bevel=0.002)

    # ---- B. Polished brass coat rail (z = 1.66) + 6 layered angled wool overcoats & silk scarves ----
    _sweep(bm_brass, [Vector((-1.31, 0.06, 1.66)), Vector((0.86, 0.06, 1.66))], 0.015, nseg=8)
    # Divider upright separating coat rail from right-side umbrella stand
    add_bevel_box(bm_wood, 0.036, 0.56, 1.98, (0.87, 0.05, 1.07), bevel=0.005, uv_scale=UV_WOOD)
    # Authentic cloakroom 3/4-angled hanger yaw so every coat shows collar, lapel, sleeve & brass claim tag with ZERO overlap
    coats = [
        (-1.02, 1.12, 1.08, bm_char, True, 0.2),
        (-0.71, 1.18, 0.99, bm_camel, False, 1.1),
        (-0.40, 1.10, 1.10, bm_burg, True, 2.3),
        (-0.08, 1.22, 1.03, bm_navy, False, 3.0),
        (0.24, 1.14, 1.07, bm_char, False, 4.1),
        (0.55, 1.20, 0.96, bm_camel, False, 5.2),
    ]
    for cx, yaw, clen, cbm, scarf, sd in coats:
        add_tailored_overcoat(cbm, bm_cream, bm_brass, bm_wood, Vector((cx, 0.06, 1.66)),
                              yaw=yaw, coat_len=clen, has_scarf=scarf, seed=sd)

    # ---- C. Upper slatted brass hat rack (z = 1.84) holding 2 fedoras & folded leather gloves ----
    for ry in (-0.12, 0.02, 0.16):
        _sweep(bm_brass, [Vector((-1.30, ry, 1.84)), Vector((0.86, ry, 1.84))], 0.009, nseg=6)
    for bx in (-1.28, -0.58, 0.12, 0.84):
        _sweep(bm_brass, [Vector((bx, -0.12, 1.84)), Vector((bx, 0.28, 1.84))], 0.009, nseg=6)
    add_fedora(bm_dark, bm_burg, Matrix.Translation((-0.82, 0.02, 1.852)) @ Matrix.Rotation(0.28, 4, 'Z'))
    add_fedora(bm_camel, bm_dark, Matrix.Translation((0.26, 0.00, 1.852)) @ Matrix.Rotation(-0.34, 4, 'Z'))
    # Folded cognac leather driving gloves
    add_bevel_box(bm_cog, 0.19, 0.10, 0.026, (-0.28, -0.02, 1.862), bevel=0.008, rot=(0, 0, 0.18), uv_scale=UV_LEATHER)
    add_bevel_box(bm_cog, 0.18, 0.095, 0.024, (-0.25, 0.02, 1.886), bevel=0.008, rot=(0, 0, -0.12), uv_scale=UV_LEATHER)

    # ---- D. Brass umbrella stand (right bay x = 1.09, y = -0.04) w/ 3 furled umbrellas ----
    ux, uy = 1.09, -0.04
    add_revolved(bm_brass, [(0.145, 0.085), (0.155, 0.115), (0.148, 0.135)], nseg=14, xform=Matrix.Translation((ux, uy, 0.0)))
    ring_u = [Vector((ux + 0.142 * math.cos(2 * math.pi * k / 16), uy + 0.142 * math.sin(2 * math.pi * k / 16), 0.56)) for k in range(17)]
    _sweep(bm_brass, ring_u, 0.009, nseg=6, cap_start=False, cap_end=False)
    for k in range(6):
        a = 2 * math.pi * k / 6
        _sweep(bm_brass, [Vector((ux + 0.142 * math.cos(a), uy + 0.142 * math.sin(a), 0.11)),
                          Vector((ux + 0.142 * math.cos(a), uy + 0.142 * math.sin(a), 0.56))], 0.007, nseg=6)
    add_furled_umbrella(bm_dark, bm_wood, bm_brass, Vector((ux - 0.05, uy + 0.03, 0.11)), Vector((ux - 0.09, uy - 0.06, 0.94)))
    add_furled_umbrella(bm_burg, bm_wood, bm_brass, Vector((ux + 0.04, uy - 0.03, 0.11)), Vector((ux + 0.09, uy - 0.08, 0.90)))
    add_furled_umbrella(bm_navy, bm_wood, bm_brass, Vector((ux + 0.01, uy + 0.06, 0.11)), Vector((ux + 0.02, uy - 0.03, 0.98)))

    # ---- E. Slatted lower luggage bench (z=0.34..0.38) + 2 leather steamer trunks ----
    for sy in (-0.18, -0.06, 0.06, 0.18):
        add_bevel_box(bm_wood, 2.14, 0.082, 0.032, (-0.22, sy, 0.365), bevel=0.006, uv_scale=UV_WOOD)
    for lx in (-1.20, -0.22, 0.72):
        add_bevel_box(bm_wood, 0.056, 0.44, 0.275, (lx, 0.0, 0.215), bevel=0.008, uv_scale=UV_WOOD)
    # Cognac steamer trunk (left)
    add_bevel_box(bm_cog, 0.74, 0.40, 0.24, (-0.72, -0.02, 0.502), bevel=0.018, rot=(0, 0, 0.05), uv_scale=UV_LEATHER)
    for bx in (-0.98, -0.72, -0.46):
        add_bevel_box(bm_wood, 0.036, 0.415, 0.252, (bx, -0.02, 0.502), bevel=0.004, rot=(0, 0, 0.05), uv_scale=UV_WOOD)
    add_bevel_box(bm_brass, 0.048, 0.014, 0.052, (-0.72, -0.228, 0.515), bevel=0.002, rot=(0, 0, 0.05))
    # Green leather valise (right)
    add_bevel_box(bm_grn, 0.58, 0.36, 0.20, (0.24, -0.01, 0.482), bevel=0.016, rot=(0, 0, -0.09), uv_scale=UV_LEATHER)
    for sx in (0.08, 0.40):
        add_bevel_box(bm_dark, 0.030, 0.374, 0.212, (sx, -0.01, 0.482), bevel=0.003, rot=(0, 0, -0.09), uv_scale=UV_LEATHER)

    objs.append(finalize_mesh('lounge:cloak_alcove:wood', bm_wood, M['hallWalnut'], root, sharp_deg=42.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('lounge:cloak_alcove:brass', bm_brass, M['hallBrass'], root, sharp_deg=48.0))
    bm_gilt.free()
    objs.append(finalize_mesh('lounge:cloak_alcove:coat_charcoal', bm_char, M['hallWoolCharcoal'], root, sharp_deg=58.0))
    objs.append(finalize_mesh('lounge:cloak_alcove:coat_camel', bm_camel, M['hallWoolCamel'], root, sharp_deg=58.0))
    objs.append(finalize_mesh('lounge:cloak_alcove:coat_navy', bm_navy, M['hallWoolNavy'], root, sharp_deg=58.0))
    objs.append(finalize_mesh('lounge:cloak_alcove:coat_burgundy', bm_burg, M['hallFabricBurgundy'], root, sharp_deg=58.0))
    objs.append(finalize_mesh('lounge:cloak_alcove:scarves', bm_cream, M['hallFabricCream'], root, sharp_deg=58.0))
    objs.append(finalize_mesh('lounge:cloak_alcove:leather_cognac', bm_cog, M['hallLeatherCognac'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('lounge:cloak_alcove:leather_green', bm_grn, M['hallLeatherGreen'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('lounge:cloak_alcove:leather_dark', bm_dark, M['hallLeatherDark'], root, sharp_deg=42.0))
    return root, objs


# ------------------------------------------------------------------ 4. lounge:champagne_console

def build_champagne_console(M):
    """1.75m x 0.62m x 0.88m curved fluted walnut & cream-marble Welcome Champagne Credenza."""
    root = make_root('lounge:champagne_console')
    objs = []

    bm_wood = bmesh.new()
    bm_cream = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_silver = bmesh.new()
    bm_crys = bmesh.new()
    bm_green = bmesh.new()
    bm_opal = bmesh.new()
    bm_bulb = bmesh.new()
    bm_paper = bmesh.new()
    bm_ox = bmesh.new()
    bm_lg = bmesh.new()

    W = 1.75
    hw = W * 0.5
    def y_bow(x, base=-0.19, amp=0.12):
        return base - amp * math.cos(math.pi * max(-1.0, min(1.0, x / hw)) * 0.5)

    # ---- A. 4 fluted tapered legs w/ brass sabots, collars & curved stretcher shelf ----
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            lx = sx * 0.72
            ly = -0.17 if sy < 0 else 0.19
            add_revolved(bm_brass, [(0.022, 0.000), (0.026, 0.014), (0.027, 0.068), (0.029, 0.082)],
                         nseg=10, xform=Matrix.Translation((lx, ly, 0.0)))
            add_fluted_tapered_leg(bm_wood, 0.078, 0.715, 0.026, 0.036, n_flutes=6,
                                   xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_WOOD)
            add_revolved(bm_brass, [(0.029, 0.195), (0.034, 0.208), (0.034, 0.232), (0.029, 0.244)],
                         nseg=10, xform=Matrix.Translation((lx, ly, 0.0)))
            add_revolved(bm_brass, [(0.036, 0.698), (0.042, 0.710), (0.040, 0.722)],
                         nseg=10, xform=Matrix.Translation((lx, ly, 0.0)))
    add_curved_wall_loft(bm_wood, lambda t: -0.74 + 1.48 * t, lambda x: y_bow(x, -0.14, 0.08), lambda x: 0.20, 0.208, 0.232, nx=14)
    _sweep(bm_brass, [Vector((-0.72, 0.19, 0.252)), Vector((0.72, 0.19, 0.252))], 0.0042, nseg=6)

    # ---- B. Bowed carved walnut apron w/ 2 brass ring-pull drawers ----
    add_curved_wall_loft(bm_wood, lambda t: -0.78 + 1.56 * t, lambda x: y_bow(x, -0.16, 0.10), lambda x: 0.24, 0.712, 0.842, nx=16)
    for dx in (-0.34, 0.34):
        dy = y_bow(dx, -0.16, 0.10)
        add_revolved(bm_brass, [(0.022, 0.0), (0.018, 0.006), (0.008, 0.010)],
                     nseg=10, xform=Matrix.Translation((dx, dy - 0.008, 0.778)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
        ring_p = [Vector((dx + 0.018 * math.cos(2 * math.pi * k / 10), dy - 0.018, 0.764 + 0.018 * math.sin(2 * math.pi * k / 10))) for k in range(11)]
        _sweep(bm_brass, ring_p, 0.0032, nseg=6, cap_start=False, cap_end=False)

    # ---- C. Curved ogee-bevelled cream marble top (exact height z = 0.880m!) ----
    add_curved_wall_loft(bm_cream, lambda t: -hw + W * t, lambda x: y_bow(x, -0.19, 0.12), lambda x: 0.31, 0.840, 0.864, nx=20, uv_scale=UV_MARBLE)
    add_curved_wall_loft(bm_cream, lambda t: -hw + 0.008 + (W - 0.016) * t, lambda x: y_bow(x, -0.184, 0.118), lambda x: 0.304, 0.862, 0.880, nx=20, uv_scale=UV_MARBLE)

    # ---- D. Hammered-silver ice bucket + faceted ice + gold-foil champagne bottle (x=-0.38) ----
    bx, by, rz = -0.38, -0.02, 0.880
    b_prof = [(0.068, 0.000), (0.072, 0.018), (0.056, 0.036), (0.088, 0.092), (0.105, 0.168), (0.114, 0.212), (0.106, 0.216), (0.098, 0.168), (0.084, 0.110)]
    add_revolved(bm_silver, b_prof, nseg=16, xform=Matrix.Translation((bx, by, rz)), cap_bot=True, cap_top=False)
    for sgn in (-1.0, 1.0):
        rp = [Vector((bx + sgn * 0.112, by + 0.024 * math.cos(2 * math.pi * k / 8), rz + 0.156 + 0.024 * math.sin(2 * math.pi * k / 8))) for k in range(9)]
        _sweep(bm_silver, rp, 0.005, nseg=6, cap_start=False, cap_end=False)
    # Faceted crystal ice mound inside bucket
    add_oblate_sphere(bm_crys, radius=0.090, z_scale=0.32, segs=10, rings=4, xform=Matrix.Translation((bx, by, rz + 0.188)))
    # Tilted emerald champagne bottle w/ gold-foil neck & cork
    bot_xf = Matrix.Translation((bx + 0.015, by, rz + 0.145)) @ Matrix.Rotation(math.radians(22.0), 4, 'Y')
    add_revolved(bm_green, [(0.044, -0.060), (0.044, 0.072), (0.030, 0.115), (0.016, 0.155)], nseg=14, xform=bot_xf)
    add_revolved(bm_gilt, [(0.017, 0.148), (0.016, 0.215), (0.019, 0.222), (0.016, 0.242)], nseg=12, xform=bot_xf)

    # ---- E. Silver gallery tray + 4 stemmed crystal coupe glasses (x=+0.14) ----
    tx, ty = 0.14, -0.06
    tray_m = [(0.008, 0.0), (0.006, 0.45), (0.000, 1.0)]
    add_moulded_slab(bm_silver, 0.22, 0.16, rz, rz + 0.018, tray_m, corner_r=0.045, n_corner=3, xform=Matrix.Translation((tx, ty, 0.0)))
    coupe_prof = [
        (0.034, 0.000), (0.034, 0.005), (0.007, 0.010), (0.005, 0.078),
        (0.022, 0.088), (0.052, 0.106), (0.056, 0.132), (0.052, 0.134),
        (0.048, 0.108), (0.014, 0.092),
    ]
    for cx, cy in ((-0.095, -0.055), (0.095, -0.055), (-0.085, 0.065), (0.085, 0.065)):
        add_revolved(bm_crys, coupe_prof, nseg=10, xform=Matrix.Translation((tx + cx, ty + cy, rz + 0.018)), cap_bot=True, cap_top=False)

    # ---- F. Folded linen napkins & 2 leather lounge menus ----
    for k in range(3):
        add_bevel_box(bm_paper, 0.14, 0.14, 0.008, (-0.12, -0.18 + k * 0.004, rz + 0.004 + k * 0.0085), bevel=0.003, rot=(0, 0, 0.08 * (k - 1)), uv_scale=UV_PAPER)
    add_bevel_box(bm_ox, 0.16, 0.22, 0.008, (-0.64, -0.06, rz + 0.004), bevel=0.002, rot=(0, 0, 0.24), uv_scale=UV_LEATHER)
    add_bevel_box(bm_lg, 0.16, 0.22, 0.008, (-0.60, -0.02, rz + 0.013), bevel=0.002, rot=(0, 0, 0.08), uv_scale=UV_LEATHER)

    # ---- G. Warm brass & opal table lamp (x=+0.60, y=+0.08) ----
    add_opal_dome_lamp(bm_brass, bm_gilt, bm_opal, bm_bulb, Matrix.Translation((0.60, 0.08, rz)), scale=0.98)

    objs.append(finalize_mesh('lounge:champagne_console:wood', bm_wood, M['hallWalnut'], root, sharp_deg=42.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('lounge:champagne_console:marble', bm_cream, M['hallCream'], root, sharp_deg=38.0, auto_uv_scale=UV_MARBLE))
    objs.append(finalize_mesh('lounge:champagne_console:brass', bm_brass, M['hallBrass'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:champagne_console:gilt', bm_gilt, M['hallGilt'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:champagne_console:silver', bm_silver, M['hallSilver'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:champagne_console:crystal', bm_crys, M['hallCrystal'], root, sharp_deg=65.0))
    objs.append(finalize_mesh('lounge:champagne_console:bottle', bm_green, M['hallGreenGlass'], root, sharp_deg=58.0))
    objs.append(finalize_mesh('lounge:champagne_console:opal', bm_opal, M['hallOpal'], root, sharp_deg=68.0))
    objs.append(finalize_mesh('lounge:champagne_console:bulbs', bm_bulb, M['hallBulb'], root, sharp_deg=68.0))
    objs.append(finalize_mesh('lounge:champagne_console:napkins', bm_paper, M['hallFabricCream'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('lounge:champagne_console:menu_ox', bm_ox, M['hallLeatherOxblood'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('lounge:champagne_console:menu_grn', bm_lg, M['hallLeatherGreen'], root, sharp_deg=42.0))
    return root, objs


# ------------------------------------------------------------------ 5. lounge:foyer_centerpiece

def add_orchid_blossom(bm_flw, center, normal, scale=1.0):
    """Sculpted 3D white Phalaenopsis orchid blossom (5 radiating curved petals)."""
    n = normal.normalized()
    ref = Vector((0, 0, 1)) if abs(n.z) < 0.85 else Vector((1, 0, 0))
    t1 = n.cross(ref).normalized()
    t2 = n.cross(t1).normalized()
    for k in range(5):
        a = k * (2.0 * math.pi / 5.0)
        d = t1 * math.cos(a) + t2 * math.sin(a)
        side = n.cross(d).normalized()
        pl = (0.044 if k in (1, 4) else 0.038) * scale
        pw = (0.022 if k in (1, 4) else 0.015) * scale
        v0 = bm_flw.verts.new(center)
        v1 = bm_flw.verts.new(center + d * (pl * 0.55) + side * pw + n * (0.008 * scale))
        v2 = bm_flw.verts.new(center + d * pl + n * (0.004 * scale))
        v3 = bm_flw.verts.new(center + d * (pl * 0.55) - side * pw + n * (0.008 * scale))
        bm_flw.faces.new((v0, v1, v2, v3))


def build_foyer_centerpiece(M):
    """1.62m diam x 0.78m round walnut & cream-marble pedestal table + low gilt-bronze bowl & white orchids (max z <= 1.24m!)."""
    root = make_root('lounge:foyer_centerpiece')
    objs = []

    bm_wood = bmesh.new()
    bm_cream = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_bronze = bmesh.new()
    bm_stem = bmesh.new()
    bm_frond = bmesh.new()
    bm_flw = bmesh.new()

    # ---- A. Sculpted central turned pedestal & 4 swept curved tripod/quad legs w/ brass sabots ----
    ped_prof = [
        (0.145, 0.140), (0.168, 0.180), (0.148, 0.240), (0.118, 0.340),
        (0.132, 0.440), (0.105, 0.540), (0.095, 0.620), (0.155, 0.680), (0.285, 0.710),
    ]
    add_revolved(bm_wood, ped_prof, nseg=18, uv_scale=UV_WOOD)
    add_revolved(bm_brass, [(0.152, 0.232), (0.160, 0.245), (0.152, 0.258)], nseg=16)
    add_revolved(bm_brass, [(0.102, 0.612), (0.112, 0.624), (0.102, 0.636)], nseg=16)
    # 4 sweeping Beaux-Arts curved legs resting squarely at z = 0.000
    for k in range(4):
        ang = math.radians(45.0 + k * 90.0)
        ca, sa = math.cos(ang), math.sin(ang)
        leg_raw = [
            Vector((0.12 * ca, 0.12 * sa, 0.230)),
            Vector((0.28 * ca, 0.28 * sa, 0.215)),
            Vector((0.46 * ca, 0.46 * sa, 0.135)),
            Vector((0.58 * ca, 0.58 * sa, 0.064)),
            Vector((0.63 * ca, 0.63 * sa, 0.042)),
        ]
        leg_pts = catmull_rom(leg_raw, subs=2)
        rads = [0.056 - 0.020 * (i / (len(leg_pts) - 1)) for i in range(len(leg_pts))]
        _sweep(bm_wood, leg_pts, rads, rect_aspect=(0.82, 1.0), uv_scale=UV_WOOD)
        # Cast-brass lion-paw sabot resting cleanly at z=0.000
        add_revolved(bm_brass, [(0.036, 0.000), (0.042, 0.016), (0.040, 0.046)],
                     nseg=10, xform=Matrix.Translation((0.63 * ca, 0.63 * sa, 0.0)))

    # ---- B. Circular moulded walnut apron w/ brass inlay band + cream marble top (1.62m diam, z=0.78m) ----
    add_revolved(bm_wood, [(0.74, 0.678), (0.76, 0.692), (0.76, 0.742), (0.74, 0.744)], nseg=36, uv_scale=UV_WOOD)
    add_revolved(bm_brass, [(0.762, 0.706), (0.766, 0.716), (0.762, 0.726)], nseg=36)
    add_revolved(bm_cream, [(0.788, 0.740), (0.810, 0.752), (0.810, 0.774), (0.798, 0.780)], nseg=40, uv_scale=UV_MARBLE)

    # ---- C. Low gilded-bronze floral chalice bowl (z=0.78..0.93m) ----
    bowl_prof = [
        (0.118, 0.780), (0.128, 0.794), (0.092, 0.812), (0.088, 0.836),
        (0.195, 0.862), (0.282, 0.905), (0.298, 0.928), (0.284, 0.934),
        (0.268, 0.908), (0.175, 0.868), (0.004, 0.848),
    ]
    add_revolved(bm_bronze, bowl_prof, nseg=24, cap_bot=True, cap_top=False)
    add_revolved(bm_gilt, [(0.282, 0.922), (0.304, 0.928), (0.298, 0.936)], nseg=24)
    for sgn in (-1.0, 1.0):
        hp = catmull_rom([
            Vector((sgn * 0.258, 0.0, 0.885)),
            Vector((sgn * 0.340, 0.0, 0.892)),
            Vector((sgn * 0.355, 0.0, 0.935)),
            Vector((sgn * 0.294, 0.0, 0.930)),
        ], subs=2)
        _sweep(bm_gilt, hp, 0.011, nseg=6)

    # ---- D. Lush LOW cascading white orchids & dark glossy arching foliage (STRICT max z <= 1.22m!) ----
    # 10 wide glossy curved orchid leaves rising cleanly INSIDE bowl rim & arching gracefully outward
    for k in range(10):
        ang = k * (2.0 * math.pi / 10.0) + (0.18 if k % 2 else 0.0)
        ca, sa = math.cos(ang), math.sin(ang)
        side = Vector((-sa, ca, 0.0))
        reach = 0.39 if k % 2 == 0 else 0.32
        z_peak = 1.015 if k % 2 == 0 else 1.038
        z_tip = 0.945 if k % 2 == 0 else 0.985
        leaf_pts = catmull_rom([
            Vector((0.08 * ca, 0.08 * sa, 0.895)),
            Vector((0.18 * ca, 0.18 * sa, z_peak)),
            Vector((reach * 0.78 * ca, reach * 0.78 * sa, z_peak - 0.018)),
            Vector((reach * ca, reach * sa, z_tip)),
        ], subs=2)
        rows = []
        for idx, p in enumerate(leaf_pts):
            t = idx / (len(leaf_pts) - 1)
            w = 0.036 * math.sin(math.pi * (0.18 + 0.80 * t))
            rows.append((bm_frond.verts.new(p - side * w), bm_frond.verts.new(p + side * w)))
        for idx in range(len(rows) - 1):
            bm_frond.faces.new((rows[idx][0], rows[idx][1], rows[idx + 1][1], rows[idx + 1][0]))

    # 6 silky low arching orchid sprays (strictly keeping max Z <= 1.22m — well below 1.7m eye level!)
    for k in range(6):
        ang = k * (2.0 * math.pi / 6.0) + 0.25
        ca, sa = math.cos(ang), math.sin(ang)
        peak_z = 1.150 + (0.028 if k % 2 == 0 else -0.020)
        reach = 0.44 if k % 2 == 0 else 0.38
        sp = catmull_rom([
            Vector((0.05 * ca, 0.05 * sa, 0.890)),
            Vector((0.14 * ca, 0.14 * sa, peak_z)),
            Vector((reach * 0.72 * ca, reach * 0.72 * sa, peak_z - 0.038)),
            Vector((reach * ca, reach * sa, peak_z - 0.130)),
        ], subs=3)
        rads = [0.0055 - 0.0036 * (i / (len(sp) - 1)) for i in range(len(sp))]
        _sweep(bm_stem, sp, rads, nseg=5)
        for idx, sc in ((3, 1.08), (5, 0.98), (7, 0.88), (9, 0.76)):
            p = sp[idx]
            nrm = Vector((ca * 0.55, sa * 0.55, 0.82)).normalized()
            add_orchid_blossom(bm_flw, p, nrm, scale=sc)
    for k in range(3):
        a = k * 2.09 + 0.6
        add_orchid_blossom(bm_flw, Vector((0.09 * math.cos(a), 0.09 * math.sin(a), 1.035)), Vector((0.2 * math.cos(a), 0.2 * math.sin(a), 1.0)), scale=1.15)

    objs.append(finalize_mesh('lounge:foyer_centerpiece:wood', bm_wood, M['hallWalnut'], root, sharp_deg=42.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('lounge:foyer_centerpiece:marble', bm_cream, M['hallCream'], root, sharp_deg=38.0, auto_uv_scale=UV_MARBLE))
    objs.append(finalize_mesh('lounge:foyer_centerpiece:brass', bm_brass, M['hallBrass'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:foyer_centerpiece:bronze', bm_bronze, M['hallBronze'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:foyer_centerpiece:gilt', bm_gilt, M['hallGilt'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('lounge:foyer_centerpiece:stems', bm_stem, M['hallPalmStem'], root, sharp_deg=55.0))
    objs.append(finalize_mesh('lounge:foyer_centerpiece:foliage', bm_frond, M['hallPalmFrond'], root, sharp_deg=65.0))
    objs.append(finalize_mesh('lounge:foyer_centerpiece:orchids', bm_flw, M['hallFlowerWarm'], root, sharp_deg=68.0))
    return root, objs


# ------------------------------------------------------------------ bbox & Cycles contact sheet

def bbox_world(objs):
    bpy.context.view_layer.update()
    pts = []
    for o in objs:
        if o.type != 'MESH':
            continue
        pts.extend(o.matrix_world @ Vector(c) for c in o.bound_box)
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def render_contact_sheet(sheet_path, parts, samples=40):
    os.makedirs(os.path.dirname(os.path.abspath(sheet_path)), exist_ok=True)
    pv_M = build_materials(preview=True)
    for _, (_, objs) in parts.items():
        for o in objs:
            if o.type == 'MESH' and o['mat'] in pv_M:
                o.data.materials[0] = pv_M[o['mat']]

    # Arrange all 5 hero assets cleanly in a staggered 2-row studio showcase on a seamless cyclorama!
    # Back row (tall wall pieces): reception_credenza (-2.0, +2.0), cloak_alcove (+2.0, +2.0)
    # Front row (low hero pieces): champagne_console (-3.2, -1.2), checkin_desk (0.0, -1.2), foyer_centerpiece (+3.1, -1.2)
    layout = {
        'lounge:reception_credenza': (-2.1, 2.2, 0.0),
        'lounge:cloak_alcove': (1.9, 2.2, 0.0),
        'lounge:champagne_console': (-3.25, -1.05, 0.0),
        'lounge:checkin_desk': (0.0, -1.10, 0.0),
        'lounge:foyer_centerpiece': (3.20, -1.05, 0.0),
    }
    for name, loc in layout.items():
        parts[name][0].location = loc

    C.setup_cycles(samples=samples, w=1600, h=960)
    bpy.context.scene.view_settings.exposure = 0.25
    C.set_world((0.46, 0.43, 0.40), 0.18)
    C.add_cyclorama((0.42, 0.39, 0.35), back=12.0, radius=4.5, width=100.0, height=18.0, rough=0.88)
    for lgt in (
        C.add_area('key', (-5.5, -6.5, 5.5), (0, 0, 0.9), 4.0, 1200, (1.0, 0.94, 0.84), size_y=3.0),
        C.add_area('fill', (6.5, -5.0, 3.0), (0, 0, 0.9), 4.8, 420, (0.94, 0.95, 1.0)),
        C.add_area('rim', (1.0, 6.5, 4.8), (0, 0.5, 1.1), 4.2, 620, (1.0, 0.90, 0.74)),
    ):
        lgt.visible_camera = False

    C.add_camera((-4.2, -8.8, 2.65), (0.0, 0.2, 0.88), lens=36, name='lookdev_sheet')
    C.render_still(sheet_path)

    # Also render optional close-up shots if --closeups <dir> is provided
    cdir = C.arg_value('--closeups', None)
    if cdir:
        os.makedirs(cdir, exist_ok=True)
        closeups = [
            ('lounge_desk_close.png', (-1.55, -3.55, 1.56), (0.0, -1.10, 0.96), 44),
            ('lounge_credenza_close.png', (-2.1, -0.85, 1.52), (-2.1, 2.2, 1.28), 40),
            ('lounge_cloak_close.png', (1.9, -0.95, 1.48), (1.9, 2.2, 1.12), 40),
            ('lounge_champagne_close.png', (-4.25, -2.95, 1.32), (-3.25, -1.05, 0.88), 46),
            ('lounge_centerpiece_close.png', (4.45, -3.05, 1.32), (3.20, -1.05, 0.78), 46),
        ]
        for fname, cloc, ctgt, lens in closeups:
            C.add_camera(cloc, ctgt, lens=lens, name=fname)
            C.render_still(os.path.join(cdir, fname))

    # Restore origins
    for name in parts:
        parts[name][0].location = (0, 0, 0)


def main():
    out = os.path.abspath(C.arg_value('--out', 'public/hall'))
    os.makedirs(out, exist_ok=True)
    C.remove_outputs(out, ['lounge_foyer.glb'])
    C.reset_scene()

    M = build_materials(preview=False)
    parts = {
        'lounge:checkin_desk': build_checkin_desk(M),
        'lounge:reception_credenza': build_reception_credenza(M),
        'lounge:cloak_alcove': build_cloak_alcove(M),
        'lounge:champagne_console': build_champagne_console(M),
        'lounge:foyer_centerpiece': build_foyer_centerpiece(M),
    }

    all_objs = []
    total_tris = 0
    for name, (root, objs) in parts.items():
        tris = C.report_tris(name, objs, TRI_LIMITS[name])
        total_tris += tris
        mn, mx = bbox_world(objs)
        sz = mx - mn
        C.log(f'{name} bbox BL(Z-up) min=({mn.x:.3f},{mn.y:.3f},{mn.z:.3f}) max=({mx.x:.3f},{mx.y:.3f},{mx.z:.3f}) '
              f'| glTF(+Y up) size=({sz.x:.3f}W, {sz.z:.3f}H, {sz.y:.3f}D) minY={mn.z:.4f}')
        for o in objs:
            C.log(f'   - {o["name"]} [{o["mat"]}] tris={C.tri_count([o])}')
        all_objs.extend([root] + objs)
    C.log(f'TOTAL lounge_foyer tris: {total_tris}')

    glb_path = os.path.join(out, 'lounge_foyer.glb')
    C.export_glb(glb_path, all_objs, vertex_colors=False, images=False)
    if not os.path.isfile(glb_path) or os.path.getsize(glb_path) < 1024:
        raise SystemExit('lounge_foyer.glb missing or empty')

    sheet_path = C.arg_value('--sheet', None)
    if sheet_path:
        render_contact_sheet(sheet_path, parts, samples=int(C.arg_value('--samples', 40)))
    C.log('lounge_foyer done')


if __name__ == '__main__':
    main()
