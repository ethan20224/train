"""Grand Meridian Main Hall (Restored Grandeur) — 1910s Beaux-Arts / Art Deco sculpted furniture.

Run headless with Blender 5.2+ LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python scripts/blender/assets/hall/furniture.py -- --out public/hall
Optional preview renders:
    ... -- --out public/hall --preview /abs/path/to/dir --samples 64

Coordinate & Export Contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  - Every top-level asset is an Empty root at (0, 0, 0) with root['name'] = '<node>'.
  - Bottom rests cleanly at Blender z = 0, front faces -Y (glTF +Z).
  - Child meshes set obj['name'] and obj['mat'] strictly from the shared Hall vocabulary:
      hallWalnut, hallGilt, hallBrass, hallBronze, hallCastIron, hallVerde, hallCream,
      hallOpal, hallBulb, hallGreenGlass, hallLeatherOxblood, hallLeatherGreen,
      hallLeatherCognac, hallLeatherDark, hallFabricCream, hallPaperNews.
  - Export uses vertex_colors=False, images=False (lean materials; runtime binds full PBR textures).

Nodes (4 hero assets in public/hall/furniture.glb):
  1. hall:waiting_bench   (<= 14,000 tris)  5.00m x 1.72m double-sided bench + 3.15m triple-globe lamp
  2. hall:writing_desk    (<= 12,000 tris)  2.20m x 1.15m double-sided desk + rack + lamps + 2 chairs
  3. hall:balcony_bench   (<=  7,000 tris)  3.20m x 0.88m x 0.47m backless tufted mezzanine bench
  4. hall:console_table   (<=  7,000 tris)  1.90m x 0.52m x 0.86m wall console + pleated lamp + books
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
    'hall:waiting_bench': 14000,
    'hall:grand_couch': 12000,
    'hall:writing_desk': 9000,
    'hall:balcony_bench': 7000,
    'hall:console_table': 7000,
}

# World-scale UV tile sizes (metres per repeat)
UV_WOOD = 0.8
UV_LEATHER = 0.5
UV_MARBLE = 1.5
UV_METAL = 0.5
UV_PAPER = 0.35

ALLOWED_MATS = {
    'hallWalnut', 'hallGilt', 'hallBrass', 'hallBronze', 'hallCastIron',
    'hallVerde', 'hallCream', 'hallOpal', 'hallBulb', 'hallGreenGlass',
    'hallLeatherOxblood', 'hallLeatherGreen', 'hallLeatherCognac',
    'hallLeatherDark', 'hallFabricCream', 'hallPaperNews',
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


def box_uv(bm, scale=0.8, faces=None, rot_deg=0.0):
    uvl = ensure_uv(bm)
    bm.normal_update()
    ca, sa = math.cos(math.radians(rot_deg)), math.sin(math.radians(rot_deg))
    target = faces if faces is not None else bm.faces
    for f in target:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for lp in f.loops:
            p = lp.vert.co
            if ax == 0:
                u, v = p.y, p.z
            elif ax == 1:
                u, v = p.x, p.z
            else:
                u, v = p.x, p.y
            ur = u * ca - v * sa
            vr = u * sa + v * ca
            lp[uvl].uv = (ur / scale, vr / scale)


def finalize_mesh(name, bm, mat, parent, sharp_deg=42.0, auto_uv_scale=None, weld=1e-5):
    mat_tag = mat['mat']
    assert mat_tag in ALLOWED_MATS, f'Invalid material tag: {mat_tag}'
    if weld > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
    # Remove degenerate faces
    bad = [f for f in bm.faces if f.calc_area() < 1e-10]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context='FACES_ONLY')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if auto_uv_scale is not None:
        box_uv(bm, scale=auto_uv_scale)
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    thresh = math.radians(sharp_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            ang = e.calc_face_angle(0.0)
            if ang > thresh:
                e.smooth = False
        elif len(e.link_faces) != 2:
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
    """Copy src bmesh geometry (and UVMap) into dst with optional transform."""
    if xform is not None:
        bmesh.ops.transform(src, matrix=xform, verts=src.verts)
    uv_s = src.loops.layers.uv.get('UVMap')
    uv_d = ensure_uv(dst)
    vmap = {}
    for v in src.verts:
        vmap[v] = dst.verts.new(v.co)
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
    """CCW rounded rectangle points centered at (0, 0)."""
    pts = []
    rc = min(rc, hw - 1e-4, hl - 1e-4)
    if rc <= 1e-4:
        return [(hw, hl), (-hw, hl), (-hw, -hl), (hw, -hl)]
    for cx, cy, a0 in (
        (hw - rc, hl - rc, 0.0),
        (-hw + rc, hl - rc, 90.0),
        (-hw + rc, -hl + rc, 180.0),
        (hw - rc, -hl + rc, 270.0),
    ):
        for k in range(n + 1):
            a = math.radians(a0 + 90.0 * k / n)
            pts.append((cx + rc * math.cos(a), cy + rc * math.sin(a)))
    return pts


def loft_rings(bm, rings, cap_bot=True, cap_top=True, uv_scale=None):
    """rings: list of equal-length lists of 3D coords/Vectors, CCW around loft axis."""
    rows = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rows[0])
    faces = []
    for i in range(len(rows) - 1):
        for j in range(n):
            k = (j + 1) % n
            f = bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
            faces.append(f)
    if cap_bot:
        faces.append(bm.faces.new(rows[0][::-1]))
    if cap_top:
        faces.append(bm.faces.new(rows[-1]))
    if uv_scale is not None:
        uvl = ensure_uv(bm)
        # Cylindrical / arc-length UV for smooth wood/brass turnings
        cum_u = [0.0]
        for j in range(1, n + 1):
            p0 = rows[0][j - 1].co
            p1 = rows[0][j % n].co
            cum_u.append(cum_u[-1] + (p1 - p0).length)
        cum_v = [0.0]
        for i in range(1, len(rows)):
            p0 = rows[i - 1][0].co
            p1 = rows[i][0].co
            cum_v.append(cum_v[-1] + (p1 - p0).length)
        for i in range(len(rows) - 1):
            for j in range(n):
                k = (j + 1) % n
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


def add_revolved(bm, profile, nseg=20, xform=Matrix.Identity(4), cap_bot=True, cap_top=True, uv_scale=UV_METAL, flute=0):
    """Add a revolved lathe profile [(r, z), ...] (optional fluting) directly into bm."""
    rings = []
    if flute > 0:
        nseg = flute * 4
    z0, z1 = profile[0][1], profile[-1][1]
    span = max(z1 - z0, 1e-4)
    for idx, (r, z) in enumerate(profile):
        t = (z - z0) / span
        # fade flutes near ends
        fade = smoothstep(0.06, 0.16, t) * (1.0 - smoothstep(0.84, 0.94, t)) if flute > 0 else 0.0
        row = []
        for k in range(nseg):
            a = 2.0 * math.pi * k / nseg
            rr = r
            if flute > 0 and r > 0.01:
                ph = k % 4
                depth = min(r * 0.11, 0.0042) * fade
                if ph == 2:
                    rr -= depth
                elif ph in (1, 3):
                    rr -= depth * 0.6
            row.append(xform @ Vector((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(row)
    loft_rings(bm, rings, cap_bot=cap_bot, cap_top=cap_top, uv_scale=uv_scale)


def add_fluted_tapered_leg(bm, z0, z1, r_bot, r_top, n_flutes=8, xform=Matrix.Identity(4), uv_scale=UV_WOOD):
    """Carved Beaux-Arts tapered fluted leg (lean 4-ring profile keeping full crisp fluting)."""
    nseg = n_flutes * 4
    zs = [z0, z0 + 0.055, z1 - 0.055, z1]
    rings = []
    for z in zs:
        t = (z - z0) / max(z1 - z0, 1e-4)
        r_nom = r_bot + (r_top - r_bot) * t
        fade = smoothstep(z0 + 0.020, z0 + 0.055, z) * (1.0 - smoothstep(z1 - 0.055, z1 - 0.020, z))
        depth = min(r_nom * 0.115, 0.0040) * fade
        row = []
        for k in range(nseg):
            a = 2.0 * math.pi * k / nseg
            ph = k % 4
            dr = 0.0 if ph == 0 else (-depth if ph == 2 else -depth * 0.60)
            rr = r_nom + dr
            row.append(xform @ Vector((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(row)
    loft_rings(bm, rings, cap_bot=True, cap_top=True, uv_scale=uv_scale)


def add_bevel_box(bm, sx, sy, sz, center=(0, 0, 0), bevel=0.004, segs=2, rot=(0, 0, 0), uv_scale=UV_WOOD):
    """Add a cleanly bevelled box (full extents sx, sy, sz) centered at `center`."""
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
    merge_bms(bm, sub, xf)


def add_moulded_slab(bm, hw, hl, z0, z1, profile_pts, corner_r=0.012, n_corner=3, xform=Matrix.Identity(4), uv_scale=UV_MARBLE, back_flat=False):
    """Slab spanning z0..z1 with custom stepped/ogee perimeter profile [(inset, frac_z), ...].
    If back_flat=True, +Y back edge stays flush at y=+hl (for wall console marble).
    """
    rings = []
    for inset, fz in profile_pts:
        z = z0 + (z1 - z0) * fz
        pts = rrect_pts(hw - inset, hl - inset, max(corner_r - inset, 0.001), n=n_corner)
        if back_flat:
            adj = []
            for x, y in pts:
                # Flatten back edge (+Y) straight to +hl
                if y > 0.0:
                    adj.append((x, min(hl, y + inset)))
                else:
                    adj.append((x, y))
            pts = adj
        rings.append([xform @ Vector((x, y, z)) for x, y in pts])
    loft_rings(bm, rings, cap_bot=True, cap_top=True, uv_scale=None)
    # Apply clean world-scale box UVs to the whole slab via sub-bmesh if needed; caller typically uses box_uv


def add_sweep_tube(bm, pts, radii, nseg=10, cap_start=True, cap_end=True, uv_scale=UV_METAL, up_hint=Vector((0, 0, 1)), rect_aspect=None):
    """Sweep a circular (or bevelled rectangular when rect_aspect=(w_ratio, h_ratio)) profile along 3D curve pts."""
    n = len(pts)
    if isinstance(radii, (int, float)):
        rlist = [radii] * n
    else:
        rlist = list(radii)

    # Compute smooth parallel-transport frames
    tangents = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-6:
            t = Vector((0, 0, 1))
        tangents.append(t.normalized())

    normals, binormals = [], []
    ref = up_hint.normalized()
    if abs(tangents[0].dot(ref)) > 0.92:
        ref = Vector((1, 0, 0))
    b0 = tangents[0].cross(ref).normalized()
    n0 = b0.cross(tangents[0]).normalized()
    normals.append(n0)
    binormals.append(b0)
    for i in range(1, n):
        t_prev, t_cur = tangents[i - 1], tangents[i]
        axis = t_prev.cross(t_cur)
        if axis.length > 1e-6:
            ang = math.acos(max(-1.0, min(1.0, t_prev.dot(t_cur))))
            rot = Matrix.Rotation(ang, 3, axis.normalized())
            ni = (rot @ normals[-1]).normalized()
        else:
            ni = normals[-1]
        bi = t_cur.cross(ni).normalized()
        ni = bi.cross(t_cur).normalized()
        normals.append(ni)
        binormals.append(bi)

    if rect_aspect is not None:
        wr, hr = rect_aspect
        # 8-point chamfered rectangle in (binormal, normal)
        c = 0.28
        prof_2d = [
            (wr, hr * (1 - c)), (wr * (1 - c), hr),
            (-wr * (1 - c), hr), (-wr, hr * (1 - c)),
            (-wr, -hr * (1 - c)), (-wr * (1 - c), -hr),
            (wr * (1 - c), -hr), (wr, -hr * (1 - c)),
        ]
    else:
        prof_2d = [(math.cos(2.0 * math.pi * k / nseg), math.sin(2.0 * math.pi * k / nseg)) for k in range(nseg)]

    rings = []
    for i in range(n):
        p = pts[i]
        r = rlist[i]
        ni, bi = normals[i], binormals[i]
        rings.append([p + bi * (u * r) + ni * (v * r) for u, v in prof_2d])
    loft_rings(bm, rings, cap_bot=cap_start, cap_end=cap_end, uv_scale=uv_scale)


# NOTE: fix typo wrapper for loft_rings keyword arg
def _sweep(bm, pts, radii, nseg=10, cap_start=True, cap_end=True, uv_scale=UV_METAL, up_hint=Vector((0, 0, 1)), rect_aspect=None):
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
        prof_2d = [
            (wr, hr * (1 - c)), (wr * (1 - c), hr),
            (-wr * (1 - c), hr), (-wr, hr * (1 - c)),
            (-wr, -hr * (1 - c)), (-wr * (1 - c), -hr),
            (wr * (1 - c), -hr), (wr, -hr * (1 - c)),
        ]
    else:
        prof_2d = [(math.cos(2.0 * math.pi * k / nseg), math.sin(2.0 * math.pi * k / nseg)) for k in range(nseg)]
    rings = [[pts[i] + binormals[i] * (u * rlist[i]) + normals[i] * (v * rlist[i]) for u, v in prof_2d] for i in range(n)]
    loft_rings(bm, rings, cap_bot=cap_start, cap_top=cap_end, uv_scale=uv_scale)


def add_oblate_sphere(bm, radius, z_scale=1.0, segs=16, rings=10, xform=Matrix.Identity(4), uv_scale=UV_METAL):
    """Smooth UV sphere / oblate opal globe with clean poles."""
    uvl = ensure_uv(bm)
    bot = bm.verts.new(xform @ Vector((0, 0, -radius * z_scale)))
    top = bm.verts.new(xform @ Vector((0, 0, radius * z_scale)))
    rows = []
    for i in range(1, rings):
        phi = -math.pi / 2.0 + math.pi * i / rings
        rr = radius * math.cos(phi)
        zz = radius * math.sin(phi) * z_scale
        rows.append([bm.verts.new(xform @ Vector((rr * math.cos(2 * math.pi * j / segs),
                                                  rr * math.sin(2 * math.pi * j / segs), zz)))
                     for j in range(segs)])
    # bottom cap
    for j in range(segs):
        jn = (j + 1) % segs
        f = bm.faces.new((bot, rows[0][jn], rows[0][j]))
        for lp in f.loops:
            lp[uvl].uv = (j / segs, 0.0)
    # bands
    for i in range(len(rows) - 1):
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((rows[i][j], rows[i][jn], rows[i + 1][jn], rows[i + 1][j]))
            for lp, uv in zip(f.loops, ((j / segs, (i + 1) / rings), ((j + 1) / segs, (i + 1) / rings),
                                        ((j + 1) / segs, (i + 2) / rings), (j / segs, (i + 2) / rings))):
                lp[uvl].uv = uv
    # top cap
    for j in range(segs):
        jn = (j + 1) % segs
        f = bm.faces.new((rows[-1][j], rows[-1][jn], top))
        for lp in f.loops:
            lp[uvl].uv = (j / segs, 1.0)


def add_tuft_button(bm, center, normal, radius=0.0115, height=0.0065, segs=6, simple=True):
    """Low-poly domed upholstery button / brass nailhead aligned to local normal (simple=True: segs tris!)."""
    n = normal.normalized()
    ref = Vector((1, 0, 0)) if abs(n.x) < 0.8 else Vector((0, 1, 0))
    t1 = n.cross(ref).normalized()
    t2 = n.cross(t1).normalized()
    ring_b = [bm.verts.new(center + (t1 * math.cos(2 * math.pi * k / segs) + t2 * math.sin(2 * math.pi * k / segs)) * radius) for k in range(segs)]
    apex = bm.verts.new(center + n * height)
    uvl = ensure_uv(bm)
    if simple:
        for k in range(segs):
            kn = (k + 1) % segs
            ft = bm.faces.new((ring_b[k], ring_b[kn], apex))
            ft.smooth = True
            for lp in ft.loops:
                lp[uvl].uv = (0.5, 0.5)
        return ring_b + [apex]
    ring_m = [bm.verts.new(center + n * (height * 0.65) + (t1 * math.cos(2 * math.pi * k / segs) + t2 * math.sin(2 * math.pi * k / segs)) * (radius * 0.72)) for k in range(segs)]
    for k in range(segs):
        kn = (k + 1) % segs
        f = bm.faces.new((ring_b[k], ring_b[kn], ring_m[kn], ring_m[k]))
        f.smooth = True
        for lp in f.loops:
            lp[uvl].uv = (0.5, 0.5)
        ft = bm.faces.new((ring_m[k], ring_m[kn], apex))
        ft.smooth = True
        for lp in ft.loops:
            lp[uvl].uv = (0.5, 0.5)
    return ring_b + ring_m + [apex]


# ------------------------------------------------------------------ hero diamond-tufted cushion generator

def catmull_rom(pts, subs=3):
    """Smooth Catmull-Rom spline interpolation through 3D control points."""
    if len(pts) < 3 or subs <= 1:
        return list(pts)
    ext = [pts[0] + (pts[0] - pts[1])] + list(pts) + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(subs):
            t = s / subs
            t2 = t * t
            t3 = t2 * t
            p = 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)
            out.append(p)
    out.append(pts[-1])
    return out


def add_tufted_cushion(
    bm, W, D, H,
    rc=0.045, rt=0.042, rb=0.020,
    nu=10, nv=4,
    tuft_pattern='diamond',
    tuft_depth=0.030, puff=0.012,
    crown=0.022, bulge=0.014,
    pipe_r=0.0065, groove=0.0032,
    arch_z=None,
    place=Matrix.Identity(4),
    uv_scale=UV_LEATHER,
    with_buttons=True,
    button_r=0.0115,
    button_mat_bm=None,
    tuft_step=4,
):
    """Quad-grid rounded cushion with GRID-SNAPPED Chesterfield diamond tufting!
    Every tuft center lands EXACTLY on a grid vertex (i, j) so dimples are razor-crisp
    even at game-ready tri counts, while diamond center vertices puff boldly upward.
    Local space: centered in XY, bottom at z=0, top crown around z=H+crown.
    """
    uvl = ensure_uv(bm)
    rt = min(rt, W * 0.42, D * 0.42, H * 0.75)
    rb = min(rb, W * 0.42, D * 0.42, H * 0.45)

    iw = max(W * 0.5 - rt, 0.02)
    id_ = max(D * 0.5 - rt, 0.02)

    def corner_round(s, t, hx, hy, rc_loc):
        x = s * hx
        y = t * hy
        r = min(rc_loc, hx * 0.9, hy * 0.9)
        ax, ay = abs(x), abs(y)
        cx, cy = hx - r, hy - r
        if ax > cx and ay > cy:
            dx, dy = ax - cx, ay - cy
            d = math.hypot(dx, dy)
            if d > 1e-6:
                d_edge = max(dx, dy)
                fac = d_edge / d
                x = math.copysign(cx + dx * fac, x)
                y = math.copysign(cy + dy * fac, y)
        return x, y

    # Build regular interior grid of vertices on the top panel
    grid = []
    for j in range(nv + 1):
        tv = -1.0 + 2.0 * j / nv
        row = []
        for i in range(nu + 1):
            su = -1.0 + 2.0 * i / nu
            x, y = corner_round(su, tv, iw, id_, max(rc - rt * 0.55, 0.012))
            row.append(bm.verts.new((x, y, H)))
        grid.append(row)

    # Perimeter loop (CCW)
    b_verts = []
    for i in range(nu):
        b_verts.append(grid[0][i])
    for j in range(nv):
        b_verts.append(grid[j][nu])
    for i in range(nu, 0, -1):
        b_verts.append(grid[nv][i])
    for j in range(nv, 0, -1):
        b_verts.append(grid[j][0])
    nb = len(b_verts)

    b_xy = [(v.co.x, v.co.y) for v in b_verts]
    b_nrm = []
    for k in range(nb):
        px, py = b_xy[(k - 1) % nb]
        nx_, ny_ = b_xy[(k + 1) % nb]
        tx, ty = nx_ - px, ny_ - py
        ln = math.hypot(tx, ty) or 1.0
        b_nrm.append((ty / ln, -tx / ln))

    roll_profile = [
        (rt * 0.58, H - rt * 0.22),
        (rt, H - rt),
        (rt, rb),
        (rt - rb, 0.0),
    ]
    p_rings = [b_verts]
    for q_out, z in roll_profile:
        row = []
        for k in range(nb):
            x, y = b_xy[k]
            onx, ony = b_nrm[k]
            w = math.sin(math.pi * max(0.0, min(1.0, z / H))) ** 0.85
            bo = q_out + bulge * w
            row.append(bm.verts.new((x + onx * bo, y + ony * bo, z)))
        p_rings.append(row)

    # Create top faces with diagonal diamond-friendly triangulation where needed (quad flow!)
    top_faces = []
    for j in range(nv):
        for i in range(nu):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.smooth = True
            top_faces.append(f)

    side_faces = []
    for ri in range(len(p_rings) - 1):
        for k in range(nb):
            kn = (k + 1) % nb
            f = bm.faces.new((p_rings[ri][k], p_rings[ri + 1][k], p_rings[ri + 1][kn], p_rings[ri][kn]))
            f.smooth = True
            side_faces.append(f)

    bot_face = bm.faces.new(p_rings[-1][::-1])
    bmesh.ops.triangulate(bm, faces=[bot_face], quad_method='BEAUTY', ngon_method='BEAUTY')

    # --- Pick EXACT grid-snapped Chesterfield diamond tuft indices! ---
    tuft_ij = set()
    if tuft_pattern == 'diamond' and nv >= 4 and nu >= 4:
        # Row j=1 (front row) and j=nv-1 (back row) staggered by half a step!
        half = max(1, tuft_step // 2)
        for i in range(1, nu):
            if (i - 1) % tuft_step == 0:
                tuft_ij.add((i, 1))
        for i in range(1, nu):
            if (i - 1 - half) % tuft_step == 0 and (i, nv - 1) not in tuft_ij:
                tuft_ij.add((i, nv - 1))
        if nv >= 6:
            for j in range(3, nv - 2, 2):
                off = half if ((j // 2) % 2 == 1) else 0
                for i in range(1, nu):
                    if (i - 1 - off) % tuft_step == 0:
                        tuft_ij.add((i, j))
    elif tuft_pattern == 'grid' and nv >= 2 and nu >= 2:
        # Small chair cushion tufts (symmetrical 2x2 or 1x2 centered cleanly)
        if nv == 4 and nu == 4:
            for ti, tj in ((1, 1), (3, 1), (1, 3), (3, 3)):
                tuft_ij.add((ti, tj))
        elif nv == 3 and nu == 4:
            for ti, tj in ((1, 1), (3, 2)):
                tuft_ij.add((ti, tj))
        else:
            tuft_ij.add((nu // 3, nv // 2))
            tuft_ij.add((nu - nu // 3, nv // 2))

    # --- Apply smooth pillow crown + BOLD grid-snapped diamond puffs & deep conical dimples ---
    all_verts = [v for row in grid for v in row]
    for ri in range(1, len(p_rings)):
        all_verts.extend(p_rings[ri])

    smooth_dimple = (nu >= 20 and nv >= 6 and tuft_pattern == 'diamond')
    for j in range(nv + 1):
        for i in range(nu + 1):
            v = grid[j][i]
            x, y = v.co.x, v.co.y
            fx = max(0.0, 1.0 - (abs(x) / max(iw, 1e-4)) ** 2.2)
            fy = max(0.0, 1.0 - (abs(y) / max(id_, 1e-4)) ** 2.2)
            env = math.sqrt(fx * fy)
            dz = crown * env
            if smooth_dimple and tuft_ij:
                # Smooth C-infinity sum of Gaussian dimples (ZERO Voronoi creases!)
                if 0 < i < nu and 0 < j < nv:
                    dimp = 0.0
                    for (ti, tj) in tuft_ij:
                        d2 = ((i - ti) / 1.35) ** 2 + ((j - tj) / 1.25) ** 2
                        if d2 < 9.0:
                            dimp += tuft_depth * math.exp(-d2)
                    # Smooth diamond cushion swell peaking midway between tufts
                    sx = math.sin(math.pi * (i - 1) / max(tuft_step, 2))
                    sy = math.sin(math.pi * (j - 1) / max(nv - 2, 2))
                    swell = puff * (0.5 + 0.5 * sx * sy) * env
                    dz += (swell - dimp) * (0.35 + 0.65 * env)
            elif (i, j) in tuft_ij:
                dz -= tuft_depth
            elif 0 < i < nu and 0 < j < nv and tuft_ij:
                min_d = min(math.hypot(i - ti, j - tj) for (ti, tj) in tuft_ij)
                dz += puff * min(1.0, min_d / 1.8) * (0.45 + 0.55 * env)
            if arch_z is not None:
                dz += arch_z(x, y)
            v.co.z += dz

    if arch_z is not None:
        for ri in range(1, len(p_rings)):
            fz = 1.0 - (ri / len(p_rings)) * 0.85
            for v in p_rings[ri]:
                v.co.z += arch_z(v.co.x, v.co.y) * fz

    # --- Assign clean world-scale panel UVs BEFORE piping ---
    for f in top_faces:
        for lp in f.loops:
            p = lp.vert.co
            lp[uvl].uv = (p.x / uv_scale, p.y / uv_scale)
    cum = [0.0]
    for k in range(1, nb + 1):
        p0 = p_rings[2][k - 1].co
        p1 = p_rings[2][k % nb].co
        cum.append(cum[-1] + math.hypot(p1.x - p0.x, p1.y - p0.y))
    for ri in range(len(p_rings) - 1):
        for k in range(nb):
            kn = (k + 1) % nb
            f = side_faces[ri * nb + k]
            u0, u1 = cum[k] / uv_scale, cum[k + 1] / uv_scale
            for lp in f.loops:
                p = lp.vert.co
                u_sel = u1 if lp.vert in (p_rings[ri][kn], p_rings[ri + 1][kn]) else u0
                lp[uvl].uv = (u_sel, p.z / uv_scale)

    # --- Seam groove + corded piping along top roll ring ---
    seam_ring = p_rings[1]
    if groove > 0:
        for k in range(nb):
            onx, ony = b_nrm[k]
            seam_ring[k].co.x -= onx * groove * 0.7
            seam_ring[k].co.y -= ony * groove * 0.7
            seam_ring[k].co.z -= groove * 0.7
    if pipe_r > 0:
        pts_p = [v.co.copy() for v in seam_ring]
        rows_p = []
        angles = [math.radians(a) for a in (-95, 0, 95)]
        for k in range(nb):
            tan = (pts_p[(k + 1) % nb] - pts_p[(k - 1) % nb]).normalized()
            out_d = Vector((b_nrm[k][0] * 0.707, b_nrm[k][1] * 0.707, 0.707)).normalized()
            bvec = out_d.cross(tan).normalized()
            c = pts_p[k] + out_d * (pipe_r * 0.45)
            rows_p.append([bm.verts.new(c + (out_d * math.cos(a) + bvec * math.sin(a)) * pipe_r) for a in angles])
        for k in range(nb):
            kn = (k + 1) % nb
            for a_i in range(len(angles) - 1):
                f = bm.faces.new((rows_p[k][a_i], rows_p[kn][a_i], rows_p[kn][a_i + 1], rows_p[k][a_i + 1]))
                f.smooth = True
                for lp in f.loops:
                    lp[uvl].uv = (cum[k] / uv_scale, a_i * 0.02 / uv_scale)
        all_verts.extend(v for row in rows_p for v in row)

    # --- Place crisp buttons right at the bottom of every tuft dimple! ---
    btn_verts = []
    if with_buttons and tuft_ij:
        target_bm = button_mat_bm if button_mat_bm is not None else bm
        for (ti, tj) in sorted(tuft_ij):
            c_loc = grid[tj][ti].co.copy() + Vector((0, 0, 0.002))
            n_loc = Vector((0, 0, 1))
            if button_mat_bm is not None:
                add_tuft_button(target_bm, place @ c_loc, (place.to_3x3() @ n_loc).normalized(), radius=button_r, height=button_r * 0.72, segs=6, simple=True)
            else:
                btn_verts.extend(add_tuft_button(bm, c_loc, n_loc, radius=button_r, height=button_r * 0.72, segs=6, simple=True))

    all_verts.extend(btn_verts)
    bmesh.ops.transform(bm, matrix=place, verts=all_verts)
    return sorted(tuft_ij)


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
    """Export-clean Principled BSDF materials strictly matching the Hall shared vocabulary."""
    M = {
        'hallWalnut': make_material('hallWalnut', (0.145, 0.078, 0.042), rough=0.36, coat=0.32, coat_rough=0.22),
        'hallGilt': make_material('hallGilt', (0.83, 0.64, 0.25), rough=0.22, metal=1.0),
        'hallBrass': make_material('hallBrass', (0.72, 0.53, 0.22), rough=0.26, metal=1.0),
        'hallBronze': make_material('hallBronze', (0.17, 0.125, 0.085), rough=0.36, metal=0.90),
        'hallVerde': make_material('hallVerde', (0.045, 0.105, 0.078), rough=0.14, coat=0.55, coat_rough=0.08),
        'hallOpal': make_material('hallOpal', (0.97, 0.90, 0.74), rough=0.26, emit=(1.0, 0.84, 0.55), emit_str=2.6 if preview else 1.4),
        'hallBulb': make_material('hallBulb', (1.0, 0.86, 0.56), rough=0.1, emit=(1.0, 0.82, 0.45), emit_str=12.0 if preview else 6.0),
        'hallGreenGlass': make_material('hallGreenGlass', (0.008, 0.16, 0.055), rough=0.09, coat=0.78, coat_rough=0.05,
                                        transmission=0.18 if preview else 0.12,
                                        emit=(0.03, 0.34, 0.11), emit_str=0.32 if preview else 0.20),
        'hallLeatherOxblood': make_material('hallLeatherOxblood', (0.21, 0.042, 0.036), rough=0.40, coat=0.18, coat_rough=0.32, sheen=0.15),
        'hallLeatherGreen': make_material('hallLeatherGreen', (0.052, 0.135, 0.085), rough=0.42, coat=0.16, coat_rough=0.34, sheen=0.15),
        'hallLeatherDark': make_material('hallLeatherDark', (0.068, 0.045, 0.036), rough=0.38, coat=0.20, coat_rough=0.30),
        'hallFabricCream': make_material('hallFabricCream', (0.90, 0.84, 0.72), rough=0.82, sheen=0.35),
    }
    if preview:
        # Subtle procedural grain/veining in preview ONLY (never exported since export_glb uses images=False)
        _add_preview_wood_grain(M['hallWalnut'], (0.19, 0.10, 0.052), (0.075, 0.038, 0.020), scale=12.0, bump=0.06)
        _add_preview_marble_vein(M['hallVerde'], (0.032, 0.082, 0.058), (0.18, 0.28, 0.21), scale=5.5)
        _add_preview_leather_grain(M['hallLeatherOxblood'], (0.23, 0.044, 0.038), (0.12, 0.020, 0.018))
        _add_preview_leather_grain(M['hallLeatherGreen'], (0.055, 0.145, 0.090), (0.026, 0.075, 0.046))
    return M


def _add_preview_wood_grain(mat, c1, c2, scale=12.0, bump=0.06):
    nt = mat.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1.5, 8.0, 2.0)
    ns = nt.nodes.new('ShaderNodeTexNoise')
    ns.inputs['Scale'].default_value = scale
    ns.inputs['Detail'].default_value = 6.0
    ns.inputs['Distortion'].default_value = 1.4
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].position = 0.30
    cr.color_ramp.elements[0].color = (*c2, 1.0)
    cr.color_ramp.elements[1].position = 0.72
    cr.color_ramp.elements[1].color = (*c1, 1.0)
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = bump
    bp.inputs['Distance'].default_value = 0.002
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], ns.inputs['Vector'])
    nt.links.new(ns.outputs['Fac'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(ns.outputs['Fac'], bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])


def _add_preview_marble_vein(mat, base_c, vein_c, scale=4.2):
    """Organic Italian Verde Alpi fracture veining (preview only)."""
    nt = mat.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    ns = nt.nodes.new('ShaderNodeTexNoise')
    ns.inputs['Scale'].default_value = scale
    ns.inputs['Detail'].default_value = 9.0
    ns.inputs['Roughness'].default_value = 0.68
    ns.inputs['Distortion'].default_value = 2.6
    wv = nt.nodes.new('ShaderNodeTexWave')
    wv.wave_type = 'BANDS'
    wv.bands_direction = 'DIAGONAL'
    wv.inputs['Scale'].default_value = 2.4
    wv.inputs['Distortion'].default_value = 18.0
    wv.inputs['Detail'].default_value = 8.0
    wv.inputs['Detail Scale'].default_value = 1.8
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].position = 0.0
    cr.color_ramp.elements[0].color = (0.016, 0.056, 0.038, 1.0)
    e1 = cr.color_ramp.elements.new(0.84)
    e1.color = (0.024, 0.078, 0.052, 1.0)
    cr.color_ramp.elements[2].position = 0.96
    cr.color_ramp.elements[2].color = (0.20, 0.30, 0.23, 1.0)
    nt.links.new(tc.outputs['Object'], ns.inputs['Vector'])
    nt.links.new(ns.outputs['Color'], wv.inputs['Vector'])
    nt.links.new(wv.outputs['Fac'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])


def _add_preview_leather_grain(mat, c_high, c_low):
    nt = mat.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    ns = nt.nodes.new('ShaderNodeTexNoise')
    ns.inputs['Scale'].default_value = 18.0
    ns.inputs['Detail'].default_value = 5.0
    ns.inputs['Roughness'].default_value = 0.65
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].position = 0.28
    cr.color_ramp.elements[0].color = (*c_low, 1.0)
    cr.color_ramp.elements[1].position = 0.72
    cr.color_ramp.elements[1].color = (*c_high, 1.0)
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.055
    bp.inputs['Distance'].default_value = 0.0015
    nt.links.new(tc.outputs['Object'], ns.inputs['Vector'])
    nt.links.new(ns.outputs['Fac'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(ns.outputs['Fac'], bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])


# ------------------------------------------------------------------ 1. hall:waiting_bench

def bench_crest_z(x):
    """Triple-bay Beaux-Arts arched backrest crest height (centered at z=1.08m peak)."""
    ax = abs(x)
    # Central gentle triumphal arch peak around x=0 (for lamp standard spine)
    center = 0.075 * math.exp(-((ax / 0.68) ** 2))
    # Subtle side-bay arch sweeps peaking around x=+-1.55
    bay = 0.032 * math.exp(-(((ax - 1.56) / 0.56) ** 2))
    # Graceful shoulder drop right at ends
    end_drop = -0.055 * smoothstep(2.15, 2.50, ax)
    return 1.015 + center + bay + end_drop


def build_waiting_bench(M):
    """Grand 5.00m x 1.72m double-sided railway waiting bench with triple-globe fluted brass lamp to 3.15m."""
    root = make_root('hall:waiting_bench')
    objs = []

    bm_wood = bmesh.new()
    bm_ox = bmesh.new()
    bm_bronze = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_opal = bmesh.new()
    bm_bulb = bmesh.new()

    W = 5.00
    hw = W * 0.5
    D = 1.72
    hd = D * 0.5

    # ---- A. Walnut trestle piers, plinth bases, aprons, seat deck, arched backrest spine & end bolsters ----
    pier_xs = (-2.34, -0.78, 0.78, 2.34)
    for px in pier_xs:
        pw = 0.14 if abs(px) > 1.5 else 0.115
        # Stepped moulded base plinth resting squarely at z=0
        add_bevel_box(bm_wood, pw + 0.06, 1.50, 0.048, (px, 0, 0.024), bevel=0.008, segs=1, uv_scale=UV_WOOD)
        add_bevel_box(bm_wood, pw + 0.03, 1.44, 0.038, (px, 0, 0.067), bevel=0.006, segs=1, uv_scale=UV_WOOD)
        # Brass plinth trim collar band
        add_bevel_box(bm_brass, pw + 0.068, 1.512, 0.016, (px, 0, 0.008), bevel=0.003, segs=1, uv_scale=UV_METAL)
        # Twin sculpted pier legs supporting front/back aprons + central spine panel
        add_bevel_box(bm_wood, pw, 0.24, 0.215, (px, -0.58, 0.186), bevel=0.010, segs=1, uv_scale=UV_WOOD)
        add_bevel_box(bm_wood, pw, 0.24, 0.215, (px, 0.58, 0.186), bevel=0.010, segs=1, uv_scale=UV_WOOD)
        # Central pier web tying both sides together
        add_bevel_box(bm_wood, pw * 0.85, 0.92, 0.22, (px, 0.0, 0.19), bevel=0.008, segs=1, uv_scale=UV_WOOD)
        # Subtle recessed moulding ribs
        if abs(px) > 1.5:
            sgn = 1.0 if px > 0 else -1.0
            add_bevel_box(bm_wood, 0.024, 1.18, 0.145, (px + sgn * (pw * 0.5 + 0.008), 0, 0.19), bevel=0.006, segs=1, uv_scale=UV_WOOD)

    # Full-length sculpted longitudinal seat frame rails & recessed seat deck
    for sgn in (-1.0, 1.0):
        # Outer moulded front seat fascia rail
        add_bevel_box(bm_wood, 4.92, 0.068, 0.088, (0, sgn * 0.775, 0.300), bevel=0.010, segs=1, uv_scale=UV_WOOD)
        # Upper rounded bullnose lip framing cushion front edge
        add_bevel_box(bm_wood, 4.94, 0.082, 0.028, (0, sgn * 0.785, 0.336), bevel=0.009, segs=1, uv_scale=UV_WOOD)
        # Lower apron bead moulding
        add_bevel_box(bm_wood, 4.90, 0.048, 0.022, (0, sgn * 0.768, 0.258), bevel=0.005, segs=1, uv_scale=UV_WOOD)

    # Solid interior deck box (conceals gap beneath cushions)
    add_bevel_box(bm_wood, 4.86, 1.52, 0.075, (0, 0, 0.302), bevel=0.006, segs=1, uv_scale=UV_WOOD)

    # Sculpted arched central backrest core + curved moulded crest rail (swept loft along X)
    n_x = 20
    xs_arch = [-2.42 + 4.84 * i / n_x for i in range(n_x + 1)]
    spine_rings = []
    crest_rings = []
    for x in xs_arch:
        zt = bench_crest_z(x) - 0.035
        # Tapering wedge backrest spine thicker at bottom, sleeker under crest
        spine_rings.append([
            Vector((x, -0.145, 0.33)),
            Vector((x, 0.145, 0.33)),
            Vector((x, 0.092, zt)),
            Vector((x, -0.092, zt)),
        ])
        # Thick carved rounded crest rail capping the backrest spine
        zc = bench_crest_z(x)
        crest_rings.append([
            Vector((x, -0.118, zc - 0.056)),
            Vector((x, -0.130, zc - 0.030)),
            Vector((x, -0.112, zc - 0.006)),
            Vector((x, 0.0, zc + 0.018)),
            Vector((x, 0.112, zc - 0.006)),
            Vector((x, 0.130, zc - 0.030)),
            Vector((x, 0.118, zc - 0.056)),
        ])
    loft_rings(bm_wood, spine_rings, cap_bot=True, cap_top=True, uv_scale=UV_WOOD)
    loft_rings(bm_wood, crest_rings, cap_bot=True, cap_top=True, uv_scale=UV_WOOD)

    # Sculpted carved end cheeks/wings capping x = +-2.44
    for sgn in (-1.0, 1.0):
        ex = sgn * 2.435
        add_bevel_box(bm_wood, 0.092, 1.66, 0.095, (ex, 0.0, 0.305), bevel=0.014, segs=1, uv_scale=UV_WOOD)
        # Tapered curved side bolster wings hugging the backrests
        wing_pts = [
            (0.32, 0.78),
            (0.46, 0.72),
            (0.62, 0.42),
            (0.80, 0.24),
            (0.955, 0.155),
        ]
        w_rings = []
        for wz, hy_w in wing_pts:
            w_rings.append([
                Vector((ex - 0.044, -hy_w, wz)),
                Vector((ex + 0.044, -hy_w, wz)),
                Vector((ex + 0.044, hy_w, wz)),
                Vector((ex - 0.044, hy_w, wz)),
            ])
        loft_rings(bm_wood, w_rings, cap_bot=True, cap_top=True, uv_scale=UV_WOOD)
        # Slim brass finial caps on the end-wing crest corners
        for ys in (-0.115, 0.115):
            add_revolved(bm_brass, [(0.018, 0.0), (0.022, 0.010), (0.012, 0.022), (0.016, 0.032), (0.004, 0.048)],
                         nseg=10, xform=Matrix.Translation((ex, ys, 0.965)), uv_scale=UV_METAL)

    # Thin carved walnut bay divider strips separating the 3 cushions per side
    for dx in (-0.78, 0.78):
        add_bevel_box(bm_wood, 0.068, 1.56, 0.042, (dx, 0.0, 0.352), bevel=0.008, segs=1, uv_scale=UV_WOOD)

    # ---- B. Plush diamond-tufted leather seat & back cushions (3 bays x 2 sides = 12 cushions!) ----
    bay_centers = (-1.56, 0.0, 1.56)
    seat_w = 1.49
    seat_d = 0.625
    seat_h = 0.100  # sits at z=0.340, crown=0.020 -> exact seat top 0.460m!
    for sgn in (-1.0, 1.0):
        rot_z = 0.0 if sgn < 0 else math.pi
        for bx in bay_centers:
            # Seat cushion with deep grid-snapped Chesterfield diamond tufting
            xf_seat = Matrix.Translation((bx, sgn * 0.485, 0.340)) @ Matrix.Rotation(rot_z, 4, 'Z')
            add_tufted_cushion(
                bm_ox, seat_w, seat_d, seat_h,
                rc=0.042, rt=0.036, rb=0.018,
                nu=8, nv=4,
                tuft_pattern='diamond', tuft_step=4,
                tuft_depth=0.038, puff=0.016,
                crown=0.016, bulge=0.013,
                pipe_r=0.0068, groove=0.0032,
                place=xf_seat, uv_scale=UV_LEATHER, with_buttons=True, button_r=0.0155,
            )

            # Contoured backrest cushion leaning ~12 deg against the arched walnut spine
            # +78 deg around +X maps local +Z (tufted face!) toward -Y and slightly +Z (OUTWARD!)
            def _back_arch(lx, ly, _bx=bx, _sgn=sgn):
                wx = _bx + (-lx if _sgn > 0 else lx)
                return (bench_crest_z(wx) - 1.035) * 0.55

            lean = math.radians(78.0)  # +Z normal tilts toward -Y and slightly +Z (OUTWARD facing visitor!)
            xf_back = (
                Matrix.Translation((bx, sgn * 0.178, 0.678))
                @ Matrix.Rotation(rot_z, 4, 'Z')
                @ Matrix.Rotation(lean, 4, 'X')
                @ Matrix.Translation((0, 0, -0.045))
            )
            add_tufted_cushion(
                bm_ox, seat_w, 0.56, 0.092,
                rc=0.038, rt=0.034, rb=0.016,
                nu=8, nv=4,
                tuft_pattern='diamond', tuft_step=4,
                tuft_depth=0.040, puff=0.017,
                crown=0.014, bulge=0.013,
                pipe_r=0.0066, groove=0.0032,
                place=xf_back, uv_scale=UV_LEATHER, with_buttons=True, button_r=0.0155,
            )

    # ---- C. 4 cast-bronze scrolled armrests/dividers per side (8 total, silky Catmull-Rom curves!) ----
    arm_xs = (-2.33, -0.78, 0.78, 2.33)
    for sgn in (-1.0, 1.0):
        for ax in arm_xs:
            pts_raw = [
                Vector((ax, sgn * 0.775, 0.340)),
                Vector((ax, sgn * 0.806, 0.455)),
                Vector((ax, sgn * 0.742, 0.578)),
                Vector((ax, sgn * 0.600, 0.634)),
                Vector((ax, sgn * 0.390, 0.634)),
                Vector((ax, sgn * 0.160, 0.618)),
            ]
            pts = catmull_rom(pts_raw, subs=2)
            rads = [0.022 + 0.004 * math.sin(math.pi * i / (len(pts) - 1)) for i in range(len(pts))]
            _sweep(bm_bronze, pts, rads, cap_start=True, cap_end=True, uv_scale=UV_METAL,
                   up_hint=Vector((1, 0, 0)), rect_aspect=(1.05, 0.72))
            curl_raw = [
                Vector((ax, sgn * 0.772, 0.458)),
                Vector((ax, sgn * 0.655, 0.456)),
                Vector((ax, sgn * 0.580, 0.525)),
                Vector((ax, sgn * 0.575, 0.614)),
            ]
            curl_pts = catmull_rom(curl_raw, subs=2)
            _sweep(bm_bronze, curl_pts, 0.0125, nseg=6,
                   cap_start=True, cap_end=True, uv_scale=UV_METAL, up_hint=Vector((1, 0, 0)))
            # Moulded bronze mounting rosette plates on front rail & backrest
            add_bevel_box(bm_bronze, 0.068, 0.056, 0.022, (ax, sgn * 0.775, 0.348), bevel=0.004, segs=1, uv_scale=UV_METAL)
            add_bevel_box(bm_bronze, 0.058, 0.028, 0.068, (ax, sgn * 0.155, 0.618), bevel=0.004, segs=1, uv_scale=UV_METAL)

    # ---- D. Brass luggage rails underneath each seating face ----
    for sgn in (-1.0, 1.0):
        for ry in (0.64, 0.50):
            _sweep(bm_brass,
                   [Vector((-2.38, sgn * ry, 0.138)), Vector((2.38, sgn * ry, 0.138))],
                   0.0125, nseg=10, cap_start=True, cap_end=True, uv_scale=UV_METAL)
        # Bracket collars anchoring rails into the 4 walnut trestle piers
        for px in pier_xs:
            add_bevel_box(bm_brass, 0.036, 0.22, 0.022, (px, sgn * 0.57, 0.138), bevel=0.004, segs=1, uv_scale=UV_METAL)
            add_revolved(bm_brass, [(0.020, 0.105), (0.014, 0.115), (0.014, 0.155)],
                         nseg=6, xform=Matrix.Translation((px, sgn * 0.64, 0.0)), uv_scale=UV_METAL)

    # ---- E. Central fluted-brass triple-globe reading lamp standard (rising to exact z = 3.15m) ----
    # Moulded plinth saddle wrapping crest rail
    add_bevel_box(bm_wood, 0.44, 0.29, 0.125, (0, 0, 1.075), bevel=0.016, segs=1, uv_scale=UV_WOOD)
    add_bevel_box(bm_brass, 0.36, 0.25, 0.026, (0, 0, 1.148), bevel=0.005, segs=1, uv_scale=UV_METAL)

    # Turned brass base bell + stepped collar (z = 1.155..1.38)
    base_prof = [
        (0.118, 1.155), (0.118, 1.182), (0.100, 1.202),
        (0.082, 1.255), (0.068, 1.310), (0.078, 1.335), (0.060, 1.375),
    ]
    add_revolved(bm_brass, base_prof, nseg=14, uv_scale=UV_METAL)
    # Tapered 8-fluted brass column shaft (z = 1.37..2.62)
    shaft_prof = [
        (0.056, 1.370), (0.051, 1.780), (0.046, 2.220), (0.042, 2.620),
    ]
    add_revolved(bm_brass, shaft_prof, uv_scale=UV_METAL, flute=8)
    # Twin decorative mid-shaft knop rings
    for kz, kr in ((1.92, 0.066), (2.42, 0.058)):
        knop = [(kr * 0.72, kz - 0.024), (kr, kz - 0.008), (kr, kz + 0.008), (kr * 0.72, kz + 0.024)]
        add_revolved(bm_gilt, knop, nseg=12, uv_scale=UV_METAL)
    # Capital gallery hub (z = 2.60..2.80)
    cap_prof = [
        (0.044, 2.600), (0.068, 2.620), (0.092, 2.665),
        (0.096, 2.725), (0.072, 2.752), (0.042, 2.835),
    ]
    add_revolved(bm_brass, cap_prof, nseg=14, uv_scale=UV_METAL)
    # Gilt collar band around hub
    add_revolved(bm_gilt, [(0.098, 2.685), (0.105, 2.705), (0.098, 2.725)], nseg=12, uv_scale=UV_METAL)

    # 3 sweeping gooseneck lamp arms at 120 deg intervals (front arm centered toward -Y!)
    for k in range(3):
        ang = math.radians(-90.0 + k * 120.0)
        ca, sa = math.cos(ang), math.sin(ang)
        def _pt(r, z):
            return Vector((r * ca, r * sa, z))
        arm_raw = [
            _pt(0.082, 2.705),
            _pt(0.215, 2.768),
            _pt(0.358, 2.788),
            _pt(0.452, 2.716),
            _pt(0.465, 2.625),
        ]
        arm_pts = catmull_rom(arm_raw, subs=3)
        arm_rads = [0.019 - 0.005 * (i / (len(arm_pts) - 1)) for i in range(len(arm_pts))]
        _sweep(bm_brass, arm_pts, arm_rads,
               nseg=8, cap_start=True, cap_end=True, uv_scale=UV_METAL)
        # Tulip brass globe fitter cup
        gx, gy = 0.465 * ca, 0.465 * sa
        cup_prof = [
            (0.018, 2.635), (0.044, 2.606), (0.068, 2.568), (0.062, 2.558),
        ]
        add_revolved(bm_gilt, cup_prof, nseg=14, xform=Matrix.Translation((gx, gy, 0.0)), uv_scale=UV_METAL)
        # Silky glowing milky opal globe (oblate spheroid)
        add_oblate_sphere(bm_opal, radius=0.132, z_scale=0.92, segs=18, rings=11,
                          xform=Matrix.Translation((gx, gy, 2.465)), uv_scale=UV_METAL)
        # Inner incandescent bulb core (lean inside opal globe)
        add_oblate_sphere(bm_bulb, radius=0.044, z_scale=1.18, segs=6, rings=4,
                          xform=Matrix.Translation((gx, gy, 2.478)), uv_scale=UV_METAL)

    # Central gilded finial spire hitting exact z = 3.150m
    finial_prof = [
        (0.042, 2.830), (0.054, 2.865), (0.028, 2.928),
        (0.042, 2.990), (0.022, 3.058), (0.002, 3.150),
    ]
    add_revolved(bm_gilt, finial_prof, nseg=12, uv_scale=UV_METAL)

    # Finalize child meshes (softer sharp_deg on curved tubes so 8-sided brass arms stay seamless!)
    objs.append(finalize_mesh('hall:waiting_bench:wood', bm_wood, M['hallWalnut'], root, sharp_deg=42.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('hall:waiting_bench:cushions', bm_ox, M['hallLeatherOxblood'], root, sharp_deg=60.0))
    objs.append(finalize_mesh('hall:waiting_bench:armrests', bm_bronze, M['hallBronze'], root, sharp_deg=54.0))
    objs.append(finalize_mesh('hall:waiting_bench:brass', bm_brass, M['hallBrass'], root, sharp_deg=54.0))
    objs.append(finalize_mesh('hall:waiting_bench:gilt', bm_gilt, M['hallGilt'], root, sharp_deg=52.0))
    objs.append(finalize_mesh('hall:waiting_bench:opal', bm_opal, M['hallOpal'], root, sharp_deg=68.0))
    objs.append(finalize_mesh('hall:waiting_bench:bulbs', bm_bulb, M['hallBulb'], root, sharp_deg=68.0))
    return root, objs


# ------------------------------------------------------------------ 2. hall:writing_desk

def add_banker_lamp(bm_brass, bm_green, bm_bulb, xform):
    """Iconic 1910s emerald-glass cased banker's lamp (height ~0.34m above desktop)."""
    # Stepped circular weighted brass base
    base_prof = [
        (0.084, 0.000), (0.084, 0.012), (0.072, 0.020), (0.062, 0.026),
        (0.044, 0.036), (0.022, 0.048), (0.018, 0.070),
    ]
    add_revolved(bm_brass, base_prof, nseg=16, xform=xform, uv_scale=UV_METAL)
    # Curved swan-neck brass stem leaning gently over writing area (-Y local)
    pts = [
        xform @ Vector((0, 0.0, 0.068)),
        xform @ Vector((0, 0.024, 0.145)),
        xform @ Vector((0, 0.036, 0.228)),
        xform @ Vector((0, 0.018, 0.292)),
        xform @ Vector((0, -0.022, 0.318)),
        xform @ Vector((0, -0.042, 0.305)),
    ]
    _sweep(bm_brass, pts, [0.011, 0.009, 0.0085, 0.0085, 0.0085, 0.010], nseg=8, uv_scale=UV_METAL)
    # Twin side bracket yokes holding the emerald shade ends
    shade_c = Vector((0, -0.042, 0.278))
    sub_b = bmesh.new()
    for sgn in (-1.0, 1.0):
        add_bevel_box(sub_b, 0.012, 0.016, 0.036, (sgn * 0.118, -0.042, 0.295), bevel=0.002, segs=1, uv_scale=UV_METAL)
        # pivot knob
        add_revolved(bm_brass, [(0.009, -0.006), (0.009, 0.006)], nseg=8,
                     xform=xform @ Matrix.Translation((sgn * 0.125, -0.042, 0.285)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
    merge_bms(bm_brass, sub_b, xform)
    # Cross bar spanning top of shade
    _sweep(bm_brass, [xform @ Vector((-0.118, -0.042, 0.308)), xform @ Vector((0.118, -0.042, 0.308))],
           0.006, nseg=8, uv_scale=UV_METAL)
    # Cased emerald-green half-cylinder shade tilted gracefully toward writer (-Y)
    sub = bmesh.new()
    n_arc = 10
    r_out, r_in = 0.068, 0.062
    hw = 0.114
    tilt = Matrix.Translation(shade_c) @ Matrix.Rotation(math.radians(-22.0), 4, 'X')
    ring_l, ring_r = [], []
    # Closed U-section crescent extruded along X
    for k in range(n_arc + 1):
        a = math.radians(-10.0 + 200.0 * k / n_arc)
        ring_l.append(Vector((-hw, -r_out * math.cos(a), r_out * math.sin(a))))
    for k in range(n_arc, -1, -1):
        a = math.radians(-10.0 + 200.0 * k / n_arc)
        ring_l.append(Vector((-hw, -r_in * math.cos(a), r_in * math.sin(a))))
    ring_r = [Vector((hw, p.y, p.z)) for p in ring_l]
    loft_rings(sub, [[xform @ (tilt @ p) for p in ring_l], [xform @ (tilt @ p) for p in ring_r]],
               cap_bot=True, cap_top=True, uv_scale=UV_METAL)
    merge_bms(bm_green, sub)
    # Warm incandescent bulb tucked inside the emerald shade
    add_oblate_sphere(bm_bulb, radius=0.025, z_scale=0.85, segs=10, rings=6,
                      xform=xform @ tilt @ Matrix.Translation((0, 0, 0.014)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))


def add_desk_chair(bm_wood, bm_ox, bm_brass, xform):
    """Sculpted 1910s Beaux-Arts carved walnut chair with tufted oxblood seat & padded shield backrest."""
    # Front tapered fluted legs with brass sabots
    for sgn in (-1.0, 1.0):
        lx, ly = sgn * 0.215, -0.205
        # Brass sabot foot resting at z=0
        add_revolved(bm_brass, [(0.016, 0.0), (0.019, 0.055), (0.021, 0.068)],
                     nseg=8, xform=xform @ Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
        add_fluted_tapered_leg(bm_wood, 0.065, 0.395, 0.019, 0.025, n_flutes=6,
                               xform=xform @ Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_WOOD)
        add_revolved(bm_brass, [(0.025, 0.382), (0.027, 0.392), (0.025, 0.402)],
                     nseg=8, xform=xform @ Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)

        # Swept rear saber leg rising continuously into curved balloon-back crest rail (silky Catmull-Rom!)
        stile_raw = [
            xform @ Vector((lx * 0.94, 0.242, 0.004)),
            xform @ Vector((lx * 0.94, 0.218, 0.145)),
            xform @ Vector((lx * 0.94, 0.194, 0.310)),
            xform @ Vector((lx * 0.94, 0.188, 0.420)),
            xform @ Vector((lx * 0.92, 0.205, 0.560)),
            xform @ Vector((lx * 0.92, 0.242, 0.720)),
            xform @ Vector((lx * 0.84, 0.268, 0.858)),
            xform @ Vector((lx * 0.50, 0.278, 0.904)),
            xform @ Vector((0.0, 0.282, 0.920)),
        ]
        stile_pts = catmull_rom(stile_raw, subs=2)
        _sweep(bm_wood, stile_pts, 0.020, nseg=8, cap_start=True, cap_end=True,
               uv_scale=UV_WOOD, up_hint=Vector((0, 1, 0)), rect_aspect=(0.86, 1.0))
        # Brass rear leg sabot cap (resting solidly at z=0.000)
        add_revolved(bm_brass, [(0.015, 0.000), (0.018, 0.048)],
                     nseg=8, xform=xform @ Matrix.Translation((lx * 0.94, 0.242, 0.0)), uv_scale=UV_METAL)

    # Moulded curved seat rail apron frame
    sub = bmesh.new()
    add_bevel_box(sub, 0.485, 0.445, 0.056, (0, -0.008, 0.402), bevel=0.009, segs=2, uv_scale=UV_WOOD)
    merge_bms(bm_wood, sub, xform)

    # Lower horizontal H-stretcher rails for visual solidity
    _sweep(bm_wood, [xform @ Vector((-0.205, -0.205, 0.14)), xform @ Vector((-0.200, 0.215, 0.14))], 0.012, nseg=6, uv_scale=UV_WOOD)
    _sweep(bm_wood, [xform @ Vector((0.205, -0.205, 0.14)), xform @ Vector((0.200, 0.215, 0.14))], 0.012, nseg=6, uv_scale=UV_WOOD)
    _sweep(bm_wood, [xform @ Vector((-0.202, 0.02, 0.14)), xform @ Vector((0.202, 0.02, 0.14))], 0.012, nseg=6, uv_scale=UV_WOOD)

    # Plush crowned tufted leather seat cushion (seat top ~0.460m)
    add_tufted_cushion(
        bm_ox, 0.468, 0.435, 0.044,
        rc=0.048, rt=0.026, rb=0.010,
        nu=4, nv=4,
        tuft_pattern='grid',
        tuft_depth=0.014, puff=0.005,
        crown=0.014, bulge=0.008,
        pipe_r=0.0042, groove=0.0018,
        place=xform @ Matrix.Translation((0, -0.010, 0.412)),
        uv_scale=UV_LEATHER, with_buttons=True, button_r=0.0095,
    )

    # Backrest padded oval/shield frame + tufted oxblood leather insert facing FRONT (-Y)
    sub_f = bmesh.new()
    _sweep(sub_f, [Vector((-0.195, 0.210, 0.560)), Vector((0.0, 0.228, 0.548)), Vector((0.195, 0.210, 0.560))],
           0.016, nseg=8, uv_scale=UV_WOOD)
    add_bevel_box(sub_f, 0.34, 0.022, 0.30, (0, 0.258, 0.720), bevel=0.010, segs=1, rot=(math.radians(-11.0), 0, 0), uv_scale=UV_WOOD)
    merge_bms(bm_wood, sub_f, xform)

    # +79 deg around +X tilts local +Z tufted face toward -Y (toward the seated writer!)
    xf_pad = (
        xform
        @ Matrix.Translation((0, 0.244, 0.718))
        @ Matrix.Rotation(math.radians(79.0), 4, 'X')
    )
    add_tufted_cushion(
        bm_ox, 0.320, 0.270, 0.036,
        rc=0.048, rt=0.022, rb=0.010,
        nu=4, nv=3,
        tuft_pattern='grid',
        tuft_depth=0.016, puff=0.006,
        crown=0.014, bulge=0.006,
        pipe_r=0.0040, groove=0.0016,
        place=xf_pad, uv_scale=UV_LEATHER, with_buttons=True, button_r=0.0110,
    )


def add_couch_reading_lamp(bm_brass, bm_gilt, bm_opal, bm_bulb, xform):
    """Sculpted Beaux-Arts brass-and-opal reading lamp (height ~0.46m above spine ledge)."""
    # Turned stepped brass urn base & fluted-feel neck
    lamp_prof = [
        (0.088, 0.000), (0.088, 0.015), (0.074, 0.028), (0.044, 0.046),
        (0.026, 0.078), (0.048, 0.145), (0.054, 0.190), (0.044, 0.232),
        (0.022, 0.268), (0.014, 0.312), (0.014, 0.388),
    ]
    add_revolved(bm_brass, lamp_prof, nseg=14, xform=xform, uv_scale=UV_METAL)
    # Gilt collar + finial
    add_revolved(bm_gilt, [(0.026, 0.264), (0.032, 0.274), (0.026, 0.284)], nseg=12, xform=xform, uv_scale=UV_METAL)
    add_revolved(bm_gilt, [(0.014, 0.432), (0.020, 0.450), (0.010, 0.470), (0.002, 0.490)], nseg=10, xform=xform, uv_scale=UV_METAL)
    # Classic Beaux-Arts flared domed opal glass library shade (silky double-walled dome)
    sh_prof = []
    for k in range(10):
        t = k / 9.0
        ang = t * math.pi * 0.44
        r = 0.158 - 0.116 * math.sin(ang) ** 1.15
        z = 0.286 + 0.148 * math.sin(t * math.pi * 0.5)
        sh_prof.append((r, z))
    for k in range(9, -1, -1):
        r, z = sh_prof[k]
        sh_prof.append((max(r - 0.006, 0.036), z - 0.004 if k > 0 else z))
    add_revolved(bm_opal, sh_prof, nseg=24, xform=xform, cap_bot=False, cap_top=False, uv_scale=UV_METAL)
    # Crisp gilt rim ring around bottom lip of shade
    rim_pts = [xform @ Vector((0.159 * math.cos(2 * math.pi * k / 24), 0.159 * math.sin(2 * math.pi * k / 24), 0.288)) for k in range(25)]
    _sweep(bm_brass, rim_pts, 0.0045, nseg=6, cap_start=False, cap_end=False, uv_scale=UV_METAL)
    # Inner incandescent bulb core
    add_oblate_sphere(bm_bulb, radius=0.032, z_scale=1.18, segs=8, rings=5, xform=xform @ Matrix.Translation((0, 0, 0.352)))


def build_grand_couch(M):
    """Monumental 4.40m x 1.88m double-sided Beaux-Arts Chesterfield lobby couch
    with rolled scroll arms, C-infinity diamond-tufted oxblood leather, central
    verde-marble spine ledge at z=0.88m, and twin brass-and-opal reading lamps at x=+-1.15.
    """
    root = make_root('hall:grand_couch')
    objs = []

    bm_wood = bmesh.new()
    bm_verde = bmesh.new()
    bm_ox = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_opal = bmesh.new()
    bm_bulb = bmesh.new()

    W, D = 4.40, 1.88

    # ---- A. Moulded walnut plinth base & 6 sculpted feet with brass sabots (grounded z=0) ----
    # Recessed lower apron frame
    add_bevel_box(bm_wood, 4.18, 1.70, 0.155, (0, 0, 0.245), bevel=0.012, segs=1, uv_scale=UV_WOOD)
    add_bevel_box(bm_wood, 4.24, 1.76, 0.036, (0, 0, 0.320), bevel=0.009, segs=1, uv_scale=UV_WOOD)
    add_bevel_box(bm_wood, 4.22, 1.74, 0.026, (0, 0, 0.172), bevel=0.006, segs=1, uv_scale=UV_WOOD)
    # Subtle brass trim band along front & back lower walnut apron
    for sgn in (-1.0, 1.0):
        add_bevel_box(bm_brass, 4.20, 0.014, 0.018, (0, sgn * 0.872, 0.184), bevel=0.003, segs=1, uv_scale=UV_METAL)
    # 6 stout sculpted walnut bracket/turned feet with turned brass sabot ferrules resting cleanly at z=0
    for fx in (-1.92, 0.0, 1.92):
        for fy in (-0.74, 0.74):
            add_revolved(bm_brass, [(0.036, 0.000), (0.042, 0.016), (0.045, 0.058), (0.048, 0.072)],
                         nseg=12, xform=Matrix.Translation((fx, fy, 0.0)), uv_scale=UV_METAL)
            add_revolved(bm_wood, [(0.046, 0.068), (0.058, 0.105), (0.050, 0.132), (0.062, 0.168)],
                         nseg=12, xform=Matrix.Translation((fx, fy, 0.0)), uv_scale=UV_WOOD)
            add_bevel_box(bm_wood, 0.145, 0.145, 0.036, (fx, fy, 0.170), bevel=0.006, segs=1, uv_scale=UV_WOOD)

    # Central solid interior walnut spine core (conceals back gap, rises cleanly to ledge at z=0.84)
    add_bevel_box(bm_wood, 3.86, 0.28, 0.54, (0, 0, 0.57), bevel=0.008, segs=1, uv_scale=UV_WOOD)
    # Moulded walnut cap collar directly beneath the Verde Alpi marble ledge
    add_bevel_box(bm_wood, 3.96, 0.34, 0.028, (0, 0, 0.832), bevel=0.006, segs=1, uv_scale=UV_WOOD)
    # Ogee-bevelled Italian Verde Alpi marble spine ledge (top exact z = 0.880m!)
    ledge_prof = [(0.012, 0.00), (0.010, 0.25), (0.002, 0.55), (0.000, 0.86), (0.005, 1.00)]
    add_moulded_slab(bm_verde, 1.98, 0.185, 0.844, 0.880, ledge_prof, corner_r=0.014, n_corner=3)

    # ---- B. Monumental rolled Chesterfield scroll arms at both ends (x = +-1.96..+-2.20) ----
    # Cross-section profile of a lush curled scroll arm swept along full couch depth Y in [-0.92, +0.92]
    arm_prof_local = [
        (0.000, 0.320),   # inner base tucked onto deck
        (0.000, 0.580),   # inner vertical cheek
        (0.028, 0.675),   # upper inner roll
        (0.095, 0.742),   # crown of scroll
        (0.188, 0.752),   # outer upper scroll crest
        (0.268, 0.712),   # voluptuous rolled outer lip
        (0.296, 0.635),   # scroll overhang cheek
        (0.264, 0.555),   # tuck under scroll curl
        (0.218, 0.492),   # sweeping waist
        (0.220, 0.320),   # lower outer skirt meeting plinth
    ]
    y_stations = [-0.915, -0.885, -0.60, 0.0, 0.60, 0.885, 0.915]
    for sgn in (-1.0, 1.0):
        rings = []
        for idx, ys in enumerate(y_stations):
            # Subtle end taper/rounding right at the front/back faces (-Y and +Y)
            end_f = 0.92 if abs(ys) > 0.90 else 1.0
            row = []
            for dx, dz in arm_prof_local:
                px = sgn * (1.90 + dx * end_f)
                pz = dz if end_f == 1.0 else (0.535 + (dz - 0.535) * 0.94)
                row.append(Vector((px, ys, pz)))
            if sgn < 0:
                row = row[::-1]
            rings.append(row)
        loft_rings(bm_ox, rings, cap_bot=True, cap_top=True, uv_scale=UV_LEATHER)
        # Carved walnut scroll facing panel + gleaming OUTWARD-facing brass rosette medallion on BOTH sides
        for sy in (-1.0, 1.0):
            add_bevel_box(bm_wood, 0.145, 0.028, 0.320, (sgn * 2.025, sy * 0.916, 0.525), bevel=0.012, segs=1, uv_scale=UV_WOOD)
            # -sy * pi/2 maps local +Z OUTWARD along sy*Y!
            add_revolved(bm_brass, [(0.028, 0.000), (0.026, 0.008), (0.018, 0.016), (0.005, 0.022)],
                         nseg=12, xform=Matrix.Translation((sgn * 2.025, sy * 0.930, 0.625)) @ Matrix.Rotation(-sy * math.pi / 2, 4, 'X'))
            add_tuft_button(bm_brass, Vector((sgn * 2.025, sy * 0.931, 0.435)), Vector((0, sy, 0)), radius=0.011, height=0.0065, segs=6, simple=True)

    # ---- C. Double-sided C-infinity Gaussian-sum diamond-tufted seats & curved backs ----
    cush_w = 3.84
    for sgn in (-1.0, 1.0):
        rot_z = 0.0 if sgn < 0 else math.pi
        # Seat cushion: base z=0.326, H=0.112, crown=0.022 -> exact seat top 0.460m!
        xf_seat = Matrix.Translation((0.0, sgn * 0.555, 0.326)) @ Matrix.Rotation(rot_z, 4, 'Z')
        add_tufted_cushion(
            bm_ox, cush_w, 0.720, 0.112,
            rc=0.056, rt=0.044, rb=0.018,
            nu=24, nv=6,
            tuft_pattern='diamond', tuft_step=4,
            tuft_depth=0.026, puff=0.013,
            crown=0.022, bulge=0.016,
            pipe_r=0.0072, groove=0.0034,
            place=xf_seat, uv_scale=UV_LEATHER, with_buttons=True, button_r=0.0145,
        )
        # Curved plush diamond-tufted backrest cushion leaning comfortably outward (+78 deg around +X)
        xf_back = (
            Matrix.Translation((0.0, sgn * 0.195, 0.618))
            @ Matrix.Rotation(rot_z, 4, 'Z')
            @ Matrix.Rotation(math.radians(78.0), 4, 'X')
            @ Matrix.Translation((0, 0, -0.055))
        )
        add_tufted_cushion(
            bm_ox, cush_w, 0.475, 0.110,
            rc=0.052, rt=0.042, rb=0.018,
            nu=24, nv=6,
            tuft_pattern='diamond', tuft_step=4,
            tuft_depth=0.024, puff=0.012,
            crown=0.020, bulge=0.015,
            pipe_r=0.0068, groove=0.0032,
            place=xf_back, uv_scale=UV_LEATHER, with_buttons=True, button_r=0.0145,
        )

    # ---- D. Twin warm brass-and-opal reading lamps atop the verde-marble spine ledge at x = +-1.15m ----
    for lx in (-1.15, 1.15):
        add_couch_reading_lamp(bm_brass, bm_gilt, bm_opal, bm_bulb, Matrix.Translation((lx, 0.0, 0.880)))

    objs.append(finalize_mesh('hall:grand_couch:wood', bm_wood, M['hallWalnut'], root, sharp_deg=42.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('hall:grand_couch:marble', bm_verde, M['hallVerde'], root, sharp_deg=38.0, auto_uv_scale=UV_MARBLE))
    objs.append(finalize_mesh('hall:grand_couch:cushions', bm_ox, M['hallLeatherOxblood'], root, sharp_deg=72.0))
    objs.append(finalize_mesh('hall:grand_couch:brass', bm_brass, M['hallBrass'], root, sharp_deg=50.0))
    objs.append(finalize_mesh('hall:grand_couch:gilt', bm_gilt, M['hallGilt'], root, sharp_deg=50.0))
    objs.append(finalize_mesh('hall:grand_couch:opal', bm_opal, M['hallOpal'], root, sharp_deg=68.0))
    objs.append(finalize_mesh('hall:grand_couch:bulbs', bm_bulb, M['hallBulb'], root, sharp_deg=68.0))
    return root, objs


def build_writing_desk(M):
    """Single-sided 2.40m x 0.72m Beaux-Arts side-wall writing table (back flush at y=+0.36, front -Y)
    paired with a matching 1.85m x 0.46m carved-walnut & tufted oxblood leather bench (slightly off-center & angled 2°).
    """
    root = make_root('hall:writing_desk')
    objs = []

    bm_wood = bmesh.new()
    bm_verde = bmesh.new()
    bm_lg = bmesh.new()
    bm_ox = bmesh.new()
    bm_dark = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_green = bmesh.new()
    bm_bulb = bmesh.new()
    bm_paper = bmesh.new()

    W, D, H = 2.40, 0.72, 0.78

    # ---- A. 4 fluted tapered walnut legs with brass sabots & capital collars ----
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            lx, ly = sx * 1.04, sy * 0.255
            add_revolved(bm_brass, [(0.025, 0.000), (0.029, 0.015), (0.031, 0.072), (0.033, 0.092)],
                         nseg=10, xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
            add_fluted_tapered_leg(bm_wood, 0.088, 0.566, 0.031, 0.042, n_flutes=8,
                                   xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_WOOD)
            add_revolved(bm_brass, [(0.041, 0.548), (0.048, 0.560), (0.046, 0.574)],
                         nseg=10, xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
            add_bevel_box(bm_wood, 0.112, 0.112, 0.168, (lx, ly, 0.650), bevel=0.007, segs=1, uv_scale=UV_WOOD)

    # ---- B. Carved panelled apron & 3 front drawers (-Y face) with cast-brass bail pulls ----
    add_bevel_box(bm_wood, 2.18, 0.610, 0.156, (0, 0.008, 0.650), bevel=0.007, segs=1, uv_scale=UV_WOOD)
    add_bevel_box(bm_wood, 2.22, 0.640, 0.020, (0, 0.008, 0.570), bevel=0.005, segs=1, uv_scale=UV_WOOD)
    add_bevel_box(bm_wood, 2.28, 0.680, 0.026, (0, 0.008, 0.728), bevel=0.006, segs=1, uv_scale=UV_WOOD)
    for dx in (-0.64, 0.0, 0.64):
        pw = 0.58 if dx == 0.0 else 0.52
        add_bevel_box(bm_wood, pw, 0.018, 0.104, (dx, -0.304, 0.650), bevel=0.005, segs=1, uv_scale=UV_WOOD)
        add_bevel_box(bm_brass, 0.072, 0.008, 0.024, (dx, -0.316, 0.650), bevel=0.002, segs=1, uv_scale=UV_METAL)
        _sweep(bm_brass, [
            Vector((dx - 0.030, -0.320, 0.650)),
            Vector((dx - 0.025, -0.340, 0.640)),
            Vector((dx, -0.344, 0.634)),
            Vector((dx + 0.025, -0.340, 0.640)),
            Vector((dx + 0.030, -0.320, 0.650)),
        ], 0.0045, nseg=6, uv_scale=UV_METAL)
    for sgn in (-1.0, 1.0):
        add_bevel_box(bm_wood, 0.018, 0.42, 0.104, (sgn * 1.096, 0.008, 0.650), bevel=0.005, segs=1, uv_scale=UV_WOOD)

    # ---- C. Ogee-bevelled verde-marble desktop slab (back strictly flush at y = +0.360m!) ----
    marble_prof = [
        (0.016, 0.00), (0.014, 0.25), (0.004, 0.46), (0.000, 0.62), (0.000, 0.88), (0.006, 1.00),
    ]
    add_moulded_slab(bm_verde, W * 0.5, D * 0.5, 0.736, H, marble_prof, corner_r=0.016, n_corner=3, back_flat=True)

    # ---- D. Twin inlaid dark-green leather writing blotters with slim gilt border frames ----
    for bx in (-0.56, 0.56):
        add_bevel_box(bm_gilt, 0.765, 0.405, 0.004, (bx, -0.105, H + 0.002), bevel=0.001, segs=1, uv_scale=UV_METAL)
        add_bevel_box(bm_lg, 0.735, 0.378, 0.006, (bx, -0.105, H + 0.003), bevel=0.002, segs=1, uv_scale=UV_LEATHER)

    # ---- E. Low walnut & brass pigeonhole rail strictly along the back edge (y = +0.20..+0.34, h = 1.04m) ----
    rack_w, rack_d, rack_y = 1.66, 0.14, 0.27
    add_bevel_box(bm_wood, rack_w + 0.04, rack_d + 0.02, 0.022, (0, rack_y, H + 0.011), bevel=0.004, segs=1, uv_scale=UV_WOOD)
    # Backboard flush near y = +0.34
    add_bevel_box(bm_wood, rack_w, 0.018, 0.215, (0, 0.334, H + 0.128), bevel=0.003, segs=1, uv_scale=UV_WOOD)
    for dx in (-0.82, -0.41, 0.0, 0.41, 0.82):
        tk = 0.024 if abs(dx) > 0.7 else 0.015
        add_bevel_box(bm_wood, tk, rack_d, 0.218, (dx, rack_y, H + 0.130), bevel=0.003, segs=1, uv_scale=UV_WOOD)
    # Horizontal mid shelf dividing upper/lower cubbies
    add_bevel_box(bm_wood, rack_w - 0.02, rack_d - 0.02, 0.013, (0, rack_y, H + 0.128), bevel=0.002, segs=1, uv_scale=UV_WOOD)
    # Sculpted arched walnut pediment cap crowning at exact z = 1.040m
    cap_rings = []
    for i in range(17):
        rx = -0.85 + 1.70 * i / 16
        hz = 1.016 + 0.024 * math.cos(math.pi * rx / 1.70)
        cap_rings.append([
            Vector((rx, 0.192, 0.996)), Vector((rx, 0.348, 0.996)),
            Vector((rx, 0.348, hz)), Vector((rx, 0.192, hz)),
        ])
    loft_rings(bm_wood, cap_rings, cap_bot=True, cap_top=True, uv_scale=UV_WOOD)
    # Brass gallery guard rails across front face + twin gilt finials
    for gz in (H + 0.064, H + 0.172):
        _sweep(bm_brass, [Vector((-0.815, 0.205, gz)), Vector((0.815, 0.205, gz))], 0.0038, nseg=6, uv_scale=UV_METAL)
    for fx in (-0.82, 0.82):
        add_revolved(bm_gilt, [(0.011, 1.016), (0.015, 1.028), (0.012, 1.040), (0.005, 1.058), (0.001, 1.068)],
                     nseg=10, xform=Matrix.Translation((fx, rack_y, 0.0)), uv_scale=UV_METAL)
    # Cream telegram slips tucked neatly in cubbies
    for sx, sz, rz in ((-0.62, H + 0.080, 0.08), (-0.21, H + 0.078, -0.06), (0.21, H + 0.186, 0.05), (0.62, H + 0.082, -0.08)):
        add_bevel_box(bm_paper, 0.20, 0.012, 0.102, (sx, 0.258, sz), bevel=0.001, segs=1, rot=(-0.10, 0, rz), uv_scale=UV_PAPER)

    # ---- F. Twin glowing emerald banker's lamps illuminating both blotters ----
    add_banker_lamp(bm_brass, bm_green, bm_bulb, Matrix.Translation((-1.02, 0.11, H)) @ Matrix.Rotation(math.radians(-18.0), 4, 'Z'))
    add_banker_lamp(bm_brass, bm_green, bm_bulb, Matrix.Translation((1.02, 0.11, H)) @ Matrix.Rotation(math.radians(18.0), 4, 'Z'))

    # ---- G. Center brass inkwell tray, cut-emerald inkwells, fountain pens & stationery ----
    add_bevel_box(bm_brass, 0.28, 0.085, 0.008, (0.0, 0.02, H + 0.004), bevel=0.002, segs=1, uv_scale=UV_METAL)
    for ix in (-0.075, 0.075):
        add_bevel_box(bm_green, 0.048, 0.048, 0.044, (ix, 0.02, H + 0.030), bevel=0.006, segs=1, uv_scale=UV_METAL)
        add_revolved(bm_brass, [(0.018, 0.044), (0.020, 0.052), (0.014, 0.062), (0.005, 0.068)],
                     nseg=10, xform=Matrix.Translation((ix, 0.02, H + 0.008)), uv_scale=UV_METAL)
    for px, yaw_p in ((-0.54, 0.24), (0.58, -0.32)):
        pen_xf = Matrix.Translation((px, -0.18, H + 0.012)) @ Matrix.Rotation(yaw_p, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        add_revolved(bm_dark, [(0.003, -0.075), (0.0055, -0.055), (0.006, 0.035), (0.0045, 0.060)], nseg=8, xform=pen_xf, uv_scale=UV_METAL)
        add_revolved(bm_gilt, [(0.0062, -0.010), (0.0062, 0.000)], nseg=8, xform=pen_xf, uv_scale=UV_METAL)
        add_revolved(bm_gilt, [(0.0045, 0.058), (0.001, 0.078)], nseg=6, xform=pen_xf, uv_scale=UV_METAL)
    for sx, yaw_s in ((-0.62, 0.08), (0.48, -0.10)):
        for k in range(3):
            add_bevel_box(bm_paper, 0.20, 0.26, 0.0025, (sx + k * 0.004, -0.10 + k * 0.003, H + 0.007 + k * 0.0025),
                          bevel=0.0005, segs=1, rot=(0, 0, yaw_s + k * 0.04), uv_scale=UV_PAPER)

    # ---- H. Matching carved-walnut & tufted oxblood leather writing bench (1.85 x 0.46 x 0.46m) ----
    # Placed off-center by +0.06m and angled +2 deg yaw at y = -0.62 for lived-in poise!
    xf_b = Matrix.Translation((0.06, -0.62, 0.0)) @ Matrix.Rotation(math.radians(2.0), 4, 'Z')
    bw, bd = 1.85, 0.46
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            lx, ly = sx * 0.79, sy * 0.165
            add_revolved(bm_brass, [(0.020, 0.000), (0.023, 0.014), (0.025, 0.052), (0.027, 0.065)],
                         nseg=10, xform=xf_b @ Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
            add_fluted_tapered_leg(bm_wood, 0.062, 0.285, 0.025, 0.034, n_flutes=8,
                                   xform=xf_b @ Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_WOOD)
            add_revolved(bm_brass, [(0.034, 0.270), (0.039, 0.280), (0.036, 0.292)],
                         nseg=10, xform=xf_b @ Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
    # H-stretcher tie rails
    for sx in (-1.0, 1.0):
        _sweep(bm_wood, [xf_b @ Vector((sx * 0.79, -0.165, 0.118)), xf_b @ Vector((sx * 0.79, 0.165, 0.118))], 0.015, nseg=6, uv_scale=UV_WOOD)
    _sweep(bm_wood, [xf_b @ Vector((-0.79, 0.0, 0.118)), xf_b @ Vector((0.79, 0.0, 0.118))], 0.015, nseg=6, uv_scale=UV_WOOD)
    # Moulded walnut bench apron
    apron_prof = [(0.016, 0.00), (0.012, 0.25), (0.004, 0.55), (0.000, 1.00)]
    add_moulded_slab(bm_wood, bw * 0.5 - 0.02, bd * 0.5 - 0.02, 0.282, 0.352, apron_prof, corner_r=0.024, n_corner=3, xform=xf_b)
    # Buttery smooth C-infinity diamond-tufted oxblood leather seat cushion (top exact z = 0.460m!)
    add_tufted_cushion(
        bm_ox, bw, bd, 0.088,
        rc=0.042, rt=0.034, rb=0.014,
        nu=24, nv=6,
        tuft_pattern='diamond', tuft_step=4,
        tuft_depth=0.022, puff=0.010,
        crown=0.022, bulge=0.014,
        pipe_r=0.0062, groove=0.0028,
        place=xf_b @ Matrix.Translation((0, 0, 0.350)),
        uv_scale=UV_LEATHER, with_buttons=True, button_r=0.0125,
    )
    # Gleaming brass nailhead trim around bench lower skirt
    b_perim = rrect_pts(bw * 0.5 - 0.016, bd * 0.5 - 0.016, 0.024, n=2)
    for i in range(len(b_perim)):
        p0 = Vector((b_perim[i][0], b_perim[i][1], 0.0))
        p1 = Vector((b_perim[(i + 1) % len(b_perim)][0], b_perim[(i + 1) % len(b_perim)][1], 0.0))
        seg_l = (p1 - p0).length
        steps = max(1, int(round(seg_l / 0.090)))
        nrm = Vector((p1.y - p0.y, -(p1.x - p0.x), 0.0)).normalized()
        for s in range(steps):
            pt = p0.lerp(p1, s / steps)
            p_out = Vector((pt.x, pt.y, 0.344)) + nrm * 0.002
            add_tuft_button(bm_brass, xf_b @ p_out, (xf_b.to_3x3() @ nrm).normalized(), radius=0.0072, height=0.0046, segs=6, simple=True)

    objs.append(finalize_mesh('hall:writing_desk:wood', bm_wood, M['hallWalnut'], root, sharp_deg=42.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('hall:writing_desk:marble', bm_verde, M['hallVerde'], root, sharp_deg=38.0, auto_uv_scale=UV_MARBLE))
    objs.append(finalize_mesh('hall:writing_desk:blotter', bm_lg, M['hallLeatherGreen'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('hall:writing_desk:cushions', bm_ox, M['hallLeatherOxblood'], root, sharp_deg=72.0))
    objs.append(finalize_mesh('hall:writing_desk:pens', bm_dark, M['hallLeatherDark'], root, sharp_deg=45.0))
    objs.append(finalize_mesh('hall:writing_desk:brass', bm_brass, M['hallBrass'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('hall:writing_desk:gilt', bm_gilt, M['hallGilt'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('hall:writing_desk:green_glass', bm_green, M['hallGreenGlass'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('hall:writing_desk:bulbs', bm_bulb, M['hallBulb'], root, sharp_deg=65.0))
    objs.append(finalize_mesh('hall:writing_desk:stationery', bm_paper, M['hallFabricCream'], root, sharp_deg=42.0))
    return root, objs


# ------------------------------------------------------------------ 3. hall:balcony_bench

def build_balcony_bench(M):
    """3.20m x 0.88m x 0.47m low backless mezzanine promenade bench (tufted green leather + brass nailheads)."""
    root = make_root('hall:balcony_bench')
    objs = []

    bm_wood = bmesh.new()
    bm_lg = bmesh.new()
    bm_brass = bmesh.new()

    W, D = 3.20, 0.88
    hw, hd = W * 0.5, D * 0.5

    # ---- A. 6 turned walnut legs with brass sabots & upper collars ----
    leg_xs = (-1.36, 0.0, 1.36)
    leg_ys = (-0.315, 0.315)
    for lx in leg_xs:
        for ly in leg_ys:
            # Brass sabot foot resting squarely at z=0
            add_revolved(bm_brass, [(0.025, 0.0), (0.029, 0.014), (0.031, 0.056), (0.034, 0.068)],
                         nseg=12, xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
            # Turned baluster walnut leg (z = 0.065..0.248)
            leg_prof = [
                (0.031, 0.065), (0.034, 0.100), (0.030, 0.125),
                (0.044, 0.165), (0.046, 0.188), (0.034, 0.215),
                (0.040, 0.228), (0.035, 0.240), (0.039, 0.250),
            ]
            add_revolved(bm_wood, leg_prof, nseg=14, xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_WOOD)
            # Upper brass necking collar
            add_revolved(bm_brass, [(0.039, 0.236), (0.044, 0.244), (0.040, 0.252)],
                         nseg=12, xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)

    # Low sculpted H-stretcher rails for structural authenticity
    for lx in leg_xs:
        _sweep(bm_wood, [Vector((lx, -0.315, 0.118)), Vector((lx, 0.315, 0.118))], 0.019, nseg=8, uv_scale=UV_WOOD)
    _sweep(bm_wood, [Vector((-1.36, 0.0, 0.118)), Vector((1.36, 0.0, 0.118))], 0.019, nseg=8, uv_scale=UV_WOOD)

    # ---- B. Moulded walnut apron frame (z = 0.244..0.335m) ----
    apron_prof = [
        (0.022, 0.00), (0.018, 0.18), (0.006, 0.35), (0.008, 0.65), (0.000, 0.85), (0.000, 1.00),
    ]
    add_moulded_slab(bm_wood, 1.565, 0.415, 0.244, 0.336, apron_prof, corner_r=0.032, n_corner=3)

    # ---- C. Generously crowned buttery-smooth Chesterfield diamond-tufted leather cushion ----
    add_tufted_cushion(
        bm_lg, W, D, 0.105,
        rc=0.052, rt=0.044, rb=0.016,
        nu=36, nv=12,
        tuft_pattern='diamond', tuft_step=6,
        tuft_depth=0.026, puff=0.012,
        crown=0.028, bulge=0.018,
        pipe_r=0.0075, groove=0.0035,
        place=Matrix.Translation((0, 0, 0.330)),
        uv_scale=UV_LEATHER, with_buttons=True, button_r=0.0155,
    )

    # ---- D. Gleaming brass nailhead trim seated visibly around the walnut/leather skirt perimeter ----
    perimeter = rrect_pts(1.568, 0.418, 0.034, n=3)
    def sample_loop(pts, spacing):
        out = []
        n = len(pts)
        for i in range(n):
            p0 = Vector((pts[i][0], pts[i][1], 0.0))
            p1 = Vector((pts[(i + 1) % n][0], pts[(i + 1) % n][1], 0.0))
            seg_l = (p1 - p0).length
            steps = max(1, int(round(seg_l / spacing)))
            nrm = Vector((p1.y - p0.y, -(p1.x - p0.x), 0.0)).normalized()
            for s in range(steps):
                out.append((p0.lerp(p1, s / steps), nrm))
        return out

    nails = sample_loop(perimeter, 0.072)
    for pos, nrm in nails:
        p_out = Vector((pos.x, pos.y, 0.326)) + nrm * 0.002
        add_tuft_button(bm_brass, p_out, nrm, radius=0.0080, height=0.0052, segs=6, simple=True)

    objs.append(finalize_mesh('hall:balcony_bench:wood', bm_wood, M['hallWalnut'], root, sharp_deg=40.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('hall:balcony_bench:cushion', bm_lg, M['hallLeatherGreen'], root, sharp_deg=75.0))
    objs.append(finalize_mesh('hall:balcony_bench:brass', bm_brass, M['hallBrass'], root, sharp_deg=42.0))
    return root, objs


# ------------------------------------------------------------------ 4. hall:console_table

def _add_book(bm_cov, bm_pages, bm_gilt, w, d, h, xform):
    sub_c = bmesh.new()
    sub_p = bmesh.new()
    sub_g = bmesh.new()
    # Overhanging top & bottom boards
    bt = 0.0045
    add_bevel_box(sub_c, w, d, bt, (0, 0, bt * 0.5), bevel=0.0012, segs=1, uv_scale=UV_LEATHER)
    add_bevel_box(sub_c, w, d, bt, (0, 0, h - bt * 0.5), bevel=0.0012, segs=1, uv_scale=UV_LEATHER)
    # Rounded leather spine facing -Y (front toward hall)
    sp_pts = []
    for k in range(5):
        a = math.radians(-90.0 + 180.0 * k / 4.0)
        sp_pts.append(Vector((-w * 0.5, -d * 0.5 + 0.002 - 0.009 * math.cos(a), h * 0.5 + (h * 0.5 - 0.001) * math.sin(a))))
    # Loft spine along X
    rings = [sp_pts, [Vector((w * 0.5, p.y, p.z)) for p in sp_pts]]
    # Build spine quad strip manually
    vrows = [[sub_c.verts.new(p) for p in r] for r in rings]
    for k in range(4):
        sub_c.faces.new((vrows[0][k], vrows[1][k], vrows[1][k + 1], vrows[0][k + 1]))
    # Page block slightly inset on +Y and +-X
    add_bevel_box(sub_p, w - 0.016, d - 0.014, h - bt * 2.0 + 0.001, (0, 0.004, h * 0.5), bevel=0.001, segs=1, uv_scale=UV_PAPER)
    # Raised gilt spine bands
    for bx_f in (-0.36, -0.18, 0.18, 0.36):
        add_bevel_box(sub_g, 0.008, 0.012, h - 0.004, (w * bx_f, -d * 0.5 - 0.005, h * 0.5), bevel=0.001, segs=1, uv_scale=UV_METAL)
    # Subtle gilt title label frame on top cover
    add_bevel_box(sub_g, w * 0.42, d * 0.32, 0.0018, (0, 0, h + 0.0004), bevel=0.0005, segs=1, uv_scale=UV_METAL)
    merge_bms(bm_cov, sub_c, xform)
    merge_bms(bm_pages, sub_p, xform)
    merge_bms(bm_gilt, sub_g, xform)


def build_console_table(M):
    """1.90m x 0.52m x 0.86m wall console table (back flush at y = +0.26) + pleated brass lamp + timetable books."""
    root = make_root('hall:console_table')
    objs = []

    bm_wood = bmesh.new()
    bm_verde = bmesh.new()
    bm_brass = bmesh.new()
    bm_gilt = bmesh.new()
    bm_opal = bmesh.new()
    bm_bulb = bmesh.new()
    bm_ox = bmesh.new()
    bm_lg = bmesh.new()
    bm_paper = bmesh.new()

    W, D, H = 1.90, 0.52, 0.86

    # ---- A. 4 fluted tapered walnut legs with brass sabots, ankle collars & capital collars ----
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            lx, ly = sx * 0.78, sy * 0.178
            # Brass sabot foot resting cleanly at z=0
            add_revolved(bm_brass, [(0.021, 0.0), (0.025, 0.015), (0.026, 0.068), (0.028, 0.082)],
                         nseg=10, xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
            add_fluted_tapered_leg(bm_wood, 0.080, 0.700, 0.026, 0.036, n_flutes=8,
                                   xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_WOOD)
            # Brass ankle collar framing stretcher shelf
            add_revolved(bm_brass, [(0.029, 0.194), (0.034, 0.205), (0.034, 0.232), (0.029, 0.242)],
                         nseg=10, xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
            # Upper brass capital collar
            add_revolved(bm_brass, [(0.035, 0.684), (0.042, 0.696), (0.040, 0.708)],
                         nseg=10, xform=Matrix.Translation((lx, ly, 0.0)), uv_scale=UV_METAL)
            # Die block at apron corner
            add_bevel_box(bm_wood, 0.092, 0.092, 0.122, (lx, ly, 0.762), bevel=0.006, segs=1, uv_scale=UV_WOOD)

    # ---- B. Lower stretcher shelf with slim brass gallery rails ----
    add_bevel_box(bm_wood, 1.62, 0.405, 0.026, (0, 0.0, 0.218), bevel=0.006, segs=2, uv_scale=UV_WOOD)
    _sweep(bm_brass, [Vector((-0.78, 0.185, 0.248)), Vector((0.78, 0.185, 0.248))], 0.0042, nseg=6, uv_scale=UV_METAL)
    for sx in (-1.0, 1.0):
        _sweep(bm_brass, [Vector((sx * 0.78, -0.175, 0.248)), Vector((sx * 0.78, 0.185, 0.248))], 0.0042, nseg=6, uv_scale=UV_METAL)
        for py in (-0.175, 0.0, 0.185):
            _sweep(bm_brass, [Vector((sx * 0.78, py, 0.228)), Vector((sx * 0.78, py, 0.248))], 0.0040, nseg=6, uv_scale=UV_METAL)

    # ---- C. Panelled walnut apron with 2 brass-ringed drawers facing -Y ----
    add_bevel_box(bm_wood, 1.66, 0.415, 0.118, (0, 0.012, 0.762), bevel=0.006, segs=1, uv_scale=UV_WOOD)
    add_bevel_box(bm_wood, 1.72, 0.452, 0.020, (0, 0.014, 0.706), bevel=0.004, segs=1, uv_scale=UV_WOOD)
    for dx in (-0.36, 0.36):
        add_bevel_box(bm_wood, 0.64, 0.016, 0.082, (dx, -0.200, 0.762), bevel=0.004, segs=1, uv_scale=UV_WOOD)
        # Cast-brass rosette plate + hanging ring pull
        add_revolved(bm_brass, [(0.022, 0.0), (0.019, 0.006), (0.008, 0.010)],
                     nseg=12, xform=Matrix.Translation((dx, -0.208, 0.762)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
        ring_pts = [Vector((dx + 0.018 * math.cos(2 * math.pi * k / 12), -0.218, 0.748 + 0.018 * math.sin(2 * math.pi * k / 12)))
                    for k in range(13)]
        _sweep(bm_brass, ring_pts, 0.0032, nseg=6, cap_start=False, cap_end=False, uv_scale=UV_METAL)

    # ---- D. Beveled verde-marble top (back flush at y = +0.26, exact top z = 0.860m) ----
    marble_prof = [
        (0.014, 0.00), (0.012, 0.25), (0.004, 0.46), (0.000, 0.62), (0.000, 0.88), (0.005, 1.00),
    ]
    add_moulded_slab(bm_verde, W * 0.5, D * 0.5, 0.820, H, marble_prof, corner_r=0.014, n_corner=3, back_flat=True)

    # ---- E. Warm pleated-shade brass table lamp (left-of-center at x = -0.52, y = +0.02) ----
    lx, ly = -0.52, 0.02
    xf_lamp = Matrix.Translation((lx, ly, H))
    lamp_prof = [
        (0.095, 0.000), (0.095, 0.016), (0.082, 0.028), (0.068, 0.036),
        (0.038, 0.056), (0.028, 0.085), (0.058, 0.160), (0.066, 0.215),
        (0.056, 0.268), (0.028, 0.305), (0.016, 0.332), (0.024, 0.348),
        (0.014, 0.372), (0.014, 0.440),
    ]
    add_revolved(bm_brass, lamp_prof, nseg=20, xform=xf_lamp, uv_scale=UV_METAL)
    # Finial peeking above shade
    add_revolved(bm_gilt, [(0.012, 0.545), (0.018, 0.562), (0.010, 0.580), (0.002, 0.598)],
                 nseg=10, xform=xf_lamp, uv_scale=UV_METAL)
    # Glowing inner bulb core
    add_oblate_sphere(bm_bulb, radius=0.030, z_scale=1.25, segs=10, rings=6, xform=xf_lamp @ Matrix.Translation((0, 0, 0.425)))

    # Real 3D pleated opal empire shade (24 crisp accordion pleats!)
    n_pleats = 24
    n_ring = n_pleats * 2
    sh_z0, sh_z1 = 0.335, 0.540
    r_b0, r_t0 = 0.172, 0.098
    amp_b, amp_t = 0.011, 0.007
    sub_sh = bmesh.new()
    rings_out, rings_in = [], []
    thick = 0.003
    for zz, r_nom, amp in ((sh_z0, r_b0, amp_b), (sh_z1, r_t0, amp_t)):
        ro, ri = [], []
        for k in range(n_ring):
            a = 2.0 * math.pi * k / n_ring
            dr = amp if (k % 2 == 0) else -amp
            rr = r_nom + dr
            ro.append(xf_lamp @ Vector((rr * math.cos(a), rr * math.sin(a), zz)))
            ri.append(xf_lamp @ Vector(((rr - thick) * math.cos(a), (rr - thick) * math.sin(a), zz)))
        rings_out.append(ro)
        rings_in.append(ri)
    # Outer + inner pleated surfaces + top/bottom rims
    v_ob = [sub_sh.verts.new(p) for p in rings_out[0]]
    v_ot = [sub_sh.verts.new(p) for p in rings_out[1]]
    v_ib = [sub_sh.verts.new(p) for p in rings_in[0]]
    v_it = [sub_sh.verts.new(p) for p in rings_in[1]]
    for k in range(n_ring):
        kn = (k + 1) % n_ring
        sub_sh.faces.new((v_ob[k], v_ob[kn], v_ot[kn], v_ot[k]))
        sub_sh.faces.new((v_ib[kn], v_ib[k], v_it[k], v_it[kn]))
        sub_sh.faces.new((v_ob[kn], v_ob[k], v_ib[k], v_ib[kn]))
        sub_sh.faces.new((v_ot[k], v_ot[kn], v_it[kn], v_it[k]))
    merge_bms(bm_opal, sub_sh)
    # Crisp brass trim wire rings top & bottom
    for zz, rr in ((sh_z0, r_b0 + amp_b * 0.4), (sh_z1, r_t0 + amp_t * 0.4)):
        rpts = [xf_lamp @ Vector((rr * math.cos(2 * math.pi * k / 24), rr * math.sin(2 * math.pi * k / 24), zz)) for k in range(25)]
        _sweep(bm_brass, rpts, 0.0042, nseg=6, cap_start=False, cap_end=False, uv_scale=UV_METAL)

    # ---- F. Neat stack of leather-bound railway timetable volumes (right side x = +0.44) ----
    books = [
        (0.32, 0.24, 0.044, 0.0, bm_ox),
        (0.29, 0.22, 0.038, 10.0, bm_lg),
        (0.27, 0.20, 0.034, -7.0, bm_ox),
        (0.23, 0.175, 0.028, 15.0, bm_lg),
    ]
    z_cur = H
    for bw, bd, bh, yaw_deg, cov_bm in books:
        _add_book(cov_bm, bm_paper, bm_gilt, bw, bd, bh,
                  Matrix.Translation((0.46, 0.01, z_cur)) @ Matrix.Rotation(math.radians(yaw_deg), 4, 'Z'))
        z_cur += bh

    # Small sculpted brass calling-card dish centered slightly forward with 2 cream cards
    add_revolved(bm_brass, [(0.055, 0.0), (0.072, 0.004), (0.095, 0.018), (0.090, 0.022), (0.064, 0.010), (0.002, 0.008)],
                 nseg=16, xform=Matrix.Translation((0.02, -0.05, H)), uv_scale=UV_METAL)
    add_bevel_box(bm_paper, 0.088, 0.052, 0.002, (0.018, -0.052, H + 0.014), bevel=0.0005, segs=1, rot=(0.06, -0.08, 0.28), uv_scale=UV_PAPER)
    add_bevel_box(bm_paper, 0.088, 0.052, 0.002, (0.026, -0.045, H + 0.017), bevel=0.0005, segs=1, rot=(0.08, -0.04, -0.18), uv_scale=UV_PAPER)

    objs.append(finalize_mesh('hall:console_table:wood', bm_wood, M['hallWalnut'], root, sharp_deg=40.0, auto_uv_scale=UV_WOOD))
    objs.append(finalize_mesh('hall:console_table:marble', bm_verde, M['hallVerde'], root, sharp_deg=38.0, auto_uv_scale=UV_MARBLE))
    objs.append(finalize_mesh('hall:console_table:brass', bm_brass, M['hallBrass'], root, sharp_deg=40.0))
    objs.append(finalize_mesh('hall:console_table:gilt', bm_gilt, M['hallGilt'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('hall:console_table:shade', bm_opal, M['hallOpal'], root, sharp_deg=26.0))
    objs.append(finalize_mesh('hall:console_table:bulb', bm_bulb, M['hallBulb'], root, sharp_deg=65.0))
    objs.append(finalize_mesh('hall:console_table:books_ox', bm_ox, M['hallLeatherOxblood'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('hall:console_table:books_green', bm_lg, M['hallLeatherGreen'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('hall:console_table:pages', bm_paper, M['hallFabricCream'], root, sharp_deg=42.0))
    return root, objs


# ------------------------------------------------------------------ QA bbox & previews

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


def render_previews(preview_dir, parts, samples=64):
    os.makedirs(preview_dir, exist_ok=True)
    # Build fresh textured preview materials and swap onto existing meshes without changing exported GLB
    pv_M = build_materials(preview=True)
    for _, (_, objs) in parts.items():
        for o in objs:
            if o.type == 'MESH' and o['mat'] in pv_M:
                o.data.materials[0] = pv_M[o['mat']]

    C.setup_cycles(samples=samples, w=1200, h=900)
    bpy.context.scene.view_settings.exposure = 0.22
    C.set_world((0.46, 0.43, 0.40), 0.16)
    cyc = C.add_cyclorama((0.42, 0.39, 0.35), back=14.0, radius=5.0, width=120.0, height=20.0, rough=0.88)
    l_key = C.add_area('key', (-4.2, -4.2, 4.4), (0, 0, 0.8), 2.8, 760, (1.0, 0.94, 0.84), size_y=2.2)
    l_fill = C.add_area('fill', (4.6, -3.4, 2.2), (0, 0, 0.6), 3.6, 230, (0.94, 0.95, 1.0))
    l_rim = C.add_area('rim', (1.8, 4.2, 3.8), (0, 0, 1.0), 2.4, 380, (1.0, 0.90, 0.74))
    for lgt in (l_key, l_fill, l_rim):
        lgt.visible_camera = False

    def show_only(target_name):
        for name, (root, objs) in parts.items():
            vis = (name == target_name)
            root.hide_render = not vis
            for o in objs:
                o.hide_render = not vis
        cyc.hide_render = False
        l_key.hide_render = False
        l_fill.hide_render = False
        l_rim.hide_render = False

    shots = [
        ('hall:waiting_bench', 'waiting_bench_hero.png', (-4.2, -5.0, 2.05), (0.0, 0.0, 1.25), 36),
        ('hall:waiting_bench', 'waiting_bench_detail.png', (-1.85, -2.15, 0.96), (-0.78, -0.35, 0.56), 48),
        ('hall:waiting_bench', 'waiting_bench_lamp.png', (-1.6, -2.0, 2.55), (0.0, 0.0, 2.68), 44),
        ('hall:grand_couch', 'grand_couch_hero.png', (-3.45, -4.25, 1.65), (0.0, 0.0, 0.62), 38),
        ('hall:grand_couch', 'grand_couch_detail.png', (-2.15, -2.10, 1.28), (-1.10, -0.25, 0.72), 46),
        ('hall:writing_desk', 'writing_desk_v2_hero.png', (-2.25, -2.85, 1.42), (0.0, -0.18, 0.56), 38),
        ('hall:writing_desk', 'writing_desk_v2_detail.png', (1.25, -1.55, 1.16), (0.15, -0.12, 0.74), 46),
        ('hall:balcony_bench', 'balcony_bench_hero.png', (-2.35, -2.75, 1.08), (0.0, 0.0, 0.30), 38),
        ('hall:balcony_bench', 'balcony_bench_detail.png', (-1.45, -1.25, 0.68), (-0.85, -0.10, 0.38), 48),
        ('hall:console_table', 'console_table_hero.png', (-1.92, -2.72, 1.28), (0.0, 0.0, 0.68), 40),
    ]
    only_raw = C.arg_value('--only', None)
    only_set = set(s.strip() for s in only_raw.split(',')) if only_raw else None
    for node_name, fname, cloc, ctgt, lens in shots:
        if only_set is not None and fname.replace('.png', '') not in only_set:
            continue
        show_only(node_name)
        C.add_camera(cloc, ctgt, lens=lens, name=fname)
        C.render_still(os.path.join(preview_dir, fname))


def main():
    out = C.arg_value('--out', 'public/hall')
    out = os.path.abspath(out)
    os.makedirs(out, exist_ok=True)
    C.remove_outputs(out, ['furniture.glb'])
    C.reset_scene()

    M = build_materials(preview=False)
    parts = {
        'hall:waiting_bench': build_waiting_bench(M),
        'hall:grand_couch': build_grand_couch(M),
        'hall:writing_desk': build_writing_desk(M),
        'hall:balcony_bench': build_balcony_bench(M),
        'hall:console_table': build_console_table(M),
    }

    all_objs = []
    for name, (root, objs) in parts.items():
        tris = C.report_tris(name, objs, TRI_LIMITS[name])
        mn, mx = bbox_world(objs)
        sz = mx - mn
        C.log(f'{name} bbox BL(Z-up) min=({mn.x:.3f},{mn.y:.3f},{mn.z:.3f}) max=({mx.x:.3f},{mx.y:.3f},{mx.z:.3f}) '
              f'size=({sz.x:.3f},{sz.y:.3f},{sz.z:.3f}) | '
              f'glTF(+Y up) size=({sz.x:.3f}W, {sz.z:.3f}H, {sz.y:.3f}D) minY={mn.z:.4f}')
        for o in objs:
            C.log(f'   - {o["name"]} [{o["mat"]}] tris={C.tri_count([o])}')
        all_objs.extend([root] + objs)

    glb_path = os.path.join(out, 'furniture.glb')
    C.export_glb(glb_path, all_objs, vertex_colors=False, images=False)
    if not os.path.isfile(glb_path) or os.path.getsize(glb_path) < 1024:
        raise SystemExit('furniture.glb missing or empty')

    preview_dir = C.arg_value('--preview', None)
    if preview_dir:
        samples = int(C.arg_value('--samples', 64))
        render_previews(preview_dir, parts, samples=samples)
    C.log('furniture done')


if __name__ == '__main__':
    main()
