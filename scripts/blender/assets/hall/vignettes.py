"""Grand Meridian Main Hall — Restored Grandeur hero vignettes (6 nodes in one GLB).

Run headless via Blender 5.2 LTS:
    /opt/homebrew/bin/blender -b --factory-startup --python scripts/blender/assets/hall/vignettes.py -- --out public/hall
Optional Cycles QA previews:
    /opt/homebrew/bin/blender -b --factory-startup --python scripts/blender/assets/hall/vignettes.py -- --out public/hall --preview-dir <abs_dir> --samples 48

Coordinate & Export Contract (Blender Z-up -> glTF +Y up via (x, y, z) -> (x, z, -y)):
  Every top-level asset is an Empty root at (0, 0, 0) with root['name'] = '<node>',
  resting cleanly at Blender z = 0 with front facing -Y (glTF +Z).
  Every child mesh sets obj['name'] and obj['mat'] strictly from the shared hall vocabulary.
  hallMapPanel & hallPaperNews meshes author clean planar [0..1] UVs (u=0 left, v=0 bottom).
"""
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..')))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402

import common as C  # noqa: E402

TRI_LIMITS = {
    'hall:directory_totem': 8000,
    'hall:timetable_lectern': 5000,
    'hall:telescope': 5000,
    'hall:luggage_cluster': 8000,
    'hall:porter_trolley': 9000,
    'hall:cafe_terrace': 11000,
}

VALID_MATS = {
    'hallWalnut', 'hallGilt', 'hallBrass', 'hallBronze', 'hallCastIron',
    'hallVerde', 'hallCream', 'hallOpal', 'hallBulb', 'hallGlass',
    'hallLeatherOxblood', 'hallLeatherGreen', 'hallLeatherCognac', 'hallLeatherDark',
    'hallFabricCream', 'hallFabricBurgundy', 'hallPorcelain',
    'hallMapPanel', 'hallPaperNews',
}

UV_SCALE = {
    'hallWalnut': 0.8,
    'hallVerde': 1.2,
    'hallCream': 1.2,
    'hallLeatherOxblood': 0.5,
    'hallLeatherGreen': 0.5,
    'hallLeatherCognac': 0.5,
    'hallLeatherDark': 0.5,
    'hallFabricCream': 0.4,
    'hallFabricBurgundy': 0.5,
}


# ------------------------------------------------------------------ core helpers

def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else 0.0
    return t * t * (3.0 - 2.0 * t)


def make_root(name):
    r = bpy.data.objects.new(name, None)
    r.empty_display_type = 'PLAIN_AXES'
    r['name'] = name
    C.link(r)
    return r


def box_uv(bm, scale=0.8):
    uvl = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for lp in f.loops:
            c = lp.vert.co
            u, v = ((c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y))
            lp[uvl].uv = (u / scale, v / scale)


def finalize_mesh(name, bm, mat, parent, sharp_deg=42.0, auto_uv=True, flat_faces=False, recalc_normals=True):
    tag = mat['mat']
    assert tag in VALID_MATS, f'Invalid material tag: {tag}'
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    if auto_uv:
        box_uv(bm, scale=UV_SCALE.get(tag, 0.7))
    for f in bm.faces:
        f.smooth = not flat_faces
    if not flat_faces:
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
    o['mat'] = tag
    C.link(o, parent)
    return o


def merge_bms(bms):
    out = bmesh.new()
    for bm in bms:
        tmp = bpy.data.meshes.new('_tmp_merge')
        bm.to_mesh(tmp)
        bm.free()
        out.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    return out


def loft_rings(bm, rings, cap_bot=True, cap_top=True, close_loop=False):
    rows = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rows[0])
    m = len(rows)
    for i in range(m - 1):
        for j in range(n):
            k = (j + 1) % n
            bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
    if close_loop:
        for j in range(n):
            k = (j + 1) % n
            bm.faces.new((rows[-1][j], rows[-1][k], rows[0][k], rows[0][j]))
    else:
        if cap_bot and n >= 3:
            bm.faces.new(rows[0][::-1])
        if cap_top and n >= 3:
            bm.faces.new(rows[-1])
    return rows


def revolve_profile(profile, nseg=24, xform=None, cap_bot=True, cap_top=True):
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        rr = max(r, 1e-4)
        row = []
        for k in range(nseg):
            a = 2.0 * math.pi * k / nseg
            p = Vector((rr * math.cos(a), rr * math.sin(a), z))
            row.append(xform @ p if xform else p)
        rings.append(row)
    loft_rings(bm, rings, cap_bot=cap_bot, cap_top=cap_top)
    return bm


def fluted_column(r_bot, r_top, z0, z1, n_flutes=10, flute_depth=0.005, nz=7, xform=None, entasis=0.002):
    bm = bmesh.new()
    nseg = n_flutes * 4
    rings = []
    for i in range(nz):
        t = i / (nz - 1)
        z = z0 + (z1 - z0) * t
        r_nom = r_bot + (r_top - r_bot) * t + entasis * math.sin(math.pi * t)
        fade = smoothstep(0.05, 0.16, t) * (1.0 - smoothstep(0.84, 0.95, t))
        d = flute_depth * fade
        row = []
        for k in range(nseg):
            a = 2.0 * math.pi * k / nseg
            phase = k % 4
            dr = 0.0 if phase == 0 else (-d if phase == 2 else -d * 0.58)
            p = Vector(((r_nom + dr) * math.cos(a), (r_nom + dr) * math.sin(a), z))
            row.append(xform @ p if xform else p)
        rings.append(row)
    loft_rings(bm, rings, cap_bot=True, cap_top=True)
    return bm


def rrect_pts(hw, hl, rc, n=3):
    if n <= 0 or rc <= 1e-4:
        return [(hw, hl), (-hw, hl), (-hw, -hl), (hw, -hl)]
    rc = min(rc, max(hw - 1e-4, 1e-4), max(hl - 1e-4, 1e-4))
    pts = []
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


def bevel_box(w, d, h, bev=0.004, center=(0, 0, 0), corner_r=None, n_corner=0, xform=None):
    """Box with real chamfered top/bottom & optional rounded XY corners, centered in XY, z in [-h/2, h/2] around center."""
    hw, hd, hh = w / 2.0, d / 2.0, h / 2.0
    bev = min(bev, hw * 0.35, hd * 0.35, hh * 0.4)
    cr = corner_r if corner_r is not None else (max(bev * 1.1, 0.002) if n_corner > 0 else 0.0)
    outer = rrect_pts(hw, hd, cr, n=n_corner)
    inner = rrect_pts(hw - bev, hd - bev, max(cr - bev, 0.001) if n_corner > 0 else 0.0, n=n_corner)
    cx, cy, cz = center
    xf = xform if xform is not None else Matrix.Identity(4)
    rings = [
        [xf @ Vector((cx + x, cy + y, cz - hh)) for x, y in inner],
        [xf @ Vector((cx + x, cy + y, cz - hh + bev)) for x, y in outer],
        [xf @ Vector((cx + x, cy + y, cz + hh - bev)) for x, y in outer],
        [xf @ Vector((cx + x, cy + y, cz + hh)) for x, y in inner],
    ]
    bm = bmesh.new()
    loft_rings(bm, rings, cap_bot=True, cap_top=True)
    return bm


def stepped_box(tiers, center=(0, 0), xform=None):
    """tiers: [(w, d, z), ...] bottom to top, chamfered profile loft."""
    cx, cy = center
    xf = xform if xform is not None else Matrix.Identity(4)
    rings = []
    for w, d, z in tiers:
        pts = rrect_pts(w / 2.0, d / 2.0, 0.0, n=0)
        rings.append([xf @ Vector((cx + x, cy + y, z)) for x, y in pts])
    bm = bmesh.new()
    loft_rings(bm, rings, cap_bot=True, cap_top=True)
    return bm


def eval_catmull(pts, samples_per_seg=8):
    if len(pts) < 2:
        return [Vector(p) for p in pts]
    P = [Vector(pts[0])] + [Vector(p) for p in pts] + [Vector(pts[-1])]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        n = samples_per_seg
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            v = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(v)
    out.append(Vector(pts[-1]))
    return out


def sweep_tube(points, radii, nseg=10, closed=False, cap=True, smooth_samples=0):
    """Sweep a circular cross-section along 3D polyline using parallel transport (zero twist)."""
    if smooth_samples > 0 and len(points) >= 3:
        pts = eval_catmull(points, smooth_samples)
        if isinstance(radii, (int, float)):
            rads = [float(radii)] * len(pts)
        else:
            rads = []
            for i in range(len(pts)):
                u = i / max(1, len(pts) - 1)
                fi = u * (len(radii) - 1)
                i0 = int(fi)
                i1 = min(i0 + 1, len(radii) - 1)
                rads.append(radii[i0] + (radii[i1] - radii[i0]) * (fi - i0))
    else:
        pts = [Vector(p) for p in points]
        rads = [float(radii)] * len(pts) if isinstance(radii, (int, float)) else list(radii)

    m = len(pts)
    tangents = []
    for i in range(m):
        if closed:
            t = pts[(i + 1) % m] - pts[(i - 1) % m]
        elif i == 0:
            t = pts[1] - pts[0]
        elif i == m - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-8:
            t = Vector((0, 0, 1))
        tangents.append(t.normalized())

    t0 = tangents[0]
    ref = Vector((1, 0, 0)) if abs(t0.x) < 0.85 else Vector((0, 1, 0))
    n_vec = (ref - t0 * ref.dot(t0)).normalized()
    b_vec = t0.cross(n_vec).normalized()

    rings = []
    for i in range(m):
        ti = tangents[i]
        if i > 0:
            axis = tangents[i - 1].cross(ti)
            if axis.length > 1e-6:
                ang = math.acos(max(-1.0, min(1.0, tangents[i - 1].dot(ti))))
                rot = Matrix.Rotation(ang, 3, axis.normalized())
                n_vec = (rot @ n_vec).normalized()
            n_vec = (n_vec - ti * n_vec.dot(ti)).normalized()
            b_vec = ti.cross(n_vec).normalized()
        r = rads[i]
        p = pts[i]
        ring = []
        for k in range(nseg):
            a = 2.0 * math.pi * k / nseg
            ring.append(p + (n_vec * math.cos(a) + b_vec * math.sin(a)) * r)
        rings.append(ring)

    bm = bmesh.new()
    loft_rings(bm, rings, cap_bot=(cap and not closed), cap_top=(cap and not closed), close_loop=closed)
    return bm


def make_frame_rect(w, d, thick, border, xform):
    """Hollow rectangular frame in local XY centered at 0, z in [-thick/2, thick/2]."""
    hw, hd = w / 2.0, d / 2.0
    iw, id_ = hw - border, hd - border
    hz = thick / 2.0
    outer = [(hw, hd), (-hw, hd), (-hw, -hd), (hw, -hd)]
    inner = [(iw, id_), (-iw, id_), (-iw, -id_), (iw, -id_)]
    bm = bmesh.new()
    r_ob = [xform @ Vector((x, y, -hz)) for x, y in outer]
    r_of = [xform @ Vector((x, y, hz)) for x, y in outer]
    r_if = [xform @ Vector((x, y, hz)) for x, y in inner]
    r_ib = [xform @ Vector((x, y, -hz)) for x, y in inner]
    rows = loft_rings(bm, [r_ob, r_of, r_if, r_ib], cap_bot=False, cap_top=False)
    for j in range(4):
        k = (j + 1) % 4
        bm.faces.new((rows[3][j], rows[3][k], rows[0][k], rows[0][j]))
    return bm


def uv_quad(name, width, height, mat, parent, xform):
    """Planar quad in local XY facing +Z with clean [0..1] UVs (u=0 left/-X, u=1 right/+X, v=0 bottom, v=1 top)."""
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
    for lp, uv in zip(f.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
        lp[uvl].uv = uv
    bm.normal_update()
    expected_n = (xform.to_3x3() @ Vector((0.0, 0.0, 1.0))).normalized()
    if f.normal.dot(expected_n) < 0.0:
        bmesh.ops.reverse_faces(bm, faces=[f])
        bm.normal_update()
    return finalize_mesh(name, bm, mat, parent, sharp_deg=60.0, auto_uv=False, flat_faces=True, recalc_normals=False)


def folded_newspaper_bm(w=0.29, d=0.22, arch_h=0.008, curl=0.004, xform=None, thickness=0.005):
    """Layered gently-folded broadsheet newspaper with clean planar [0..1] UVs on top page."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    nx, ny = 5, 4
    xf = xform if xform is not None else Matrix.Identity(4)

    def surf(u, v, zoff):
        x = (u - 0.5) * w
        y = (v - 0.5) * d
        # slight fold crease down center u=0.5 + organic corner curl
        crease = -arch_h * 0.45 * math.exp(-((u - 0.5) / 0.08) ** 2)
        billow = arch_h * math.sin(math.pi * u) * 0.55
        edge_curl = curl * ((max(0.0, u - 0.65) / 0.35) ** 2) * (1.0 - v)
        return xf @ Vector((x, y, zoff + crease + billow + edge_curl))

    # bottom sheet stack + top sheet with clean [0..1] UVs
    top_grid = [[bm.verts.new(surf(i / nx, j / ny, thickness)) for j in range(ny + 1)] for i in range(nx + 1)]
    bot_grid = [[bm.verts.new(surf(i / nx, j / ny, 0.0)) for j in range(ny + 1)] for i in range(nx + 1)]
    for i in range(nx):
        for j in range(ny):
            f_t = bm.faces.new((top_grid[i][j], top_grid[i + 1][j], top_grid[i + 1][j + 1], top_grid[i][j + 1]))
            uvs = ((i / nx, j / ny), ((i + 1) / nx, j / ny), ((i + 1) / nx, (j + 1) / ny), (i / nx, (j + 1) / ny))
            for lp, uv in zip(f_t.loops, uvs):
                lp[uvl].uv = uv
            f_b = bm.faces.new((bot_grid[i][j], bot_grid[i][j + 1], bot_grid[i + 1][j + 1], bot_grid[i + 1][j]))
            for lp in f_b.loops:
                lp[uvl].uv = (0.05, 0.05)
    # stitch edges
    for i in range(nx):
        for f in (
            bm.faces.new((bot_grid[i][0], bot_grid[i + 1][0], top_grid[i + 1][0], top_grid[i][0])),
            bm.faces.new((bot_grid[i + 1][ny], bot_grid[i][ny], top_grid[i][ny], top_grid[i + 1][ny])),
        ):
            for lp in f.loops:
                lp[uvl].uv = (0.02, 0.02)
    for j in range(ny):
        for f in (
            bm.faces.new((bot_grid[0][j + 1], bot_grid[0][j], top_grid[0][j], top_grid[0][j + 1])),
            bm.faces.new((bot_grid[nx][j], bot_grid[nx][j + 1], top_grid[nx][j + 1], top_grid[nx][j])),
        ):
            for lp in f.loops:
                lp[uvl].uv = (0.02, 0.02)
    return bm


def face_matrix(pos, ex, ey, n):
    m = Matrix.Identity(4)
    m[0][0], m[1][0], m[2][0] = ex[0], ex[1], ex[2]
    m[0][1], m[1][1], m[2][1] = ey[0], ey[1], ey[2]
    m[0][2], m[1][2], m[2][2] = n[0], n[1], n[2]
    m[0][3], m[1][3], m[2][3] = pos[0], pos[1], pos[2]
    return m


def uv_sphere_bm(r, seg=18, rings=12, zscale=1.0, center=(0, 0, 0), xform=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    xf = xform if xform is not None else Matrix.Identity(4)
    cx, cy, cz = center
    for v in bm.verts:
        p = Vector((cx + v.co.x, cy + v.co.y, cz + v.co.z * zscale))
        v.co = xf @ p
    return bm


def ground_root(root, target_z=0.0):
    """Shift all child meshes cleanly so the assembly's min Z sits at exact target_z."""
    bpy.context.view_layer.update()
    zmin = float('inf')
    for ch in root.children:
        if ch.type == 'MESH':
            for v in ch.data.vertices:
                z = (ch.matrix_world @ v.co).z
                if z < zmin:
                    zmin = z
    if zmin != float('inf') and abs(zmin - target_z) > 1e-5:
        dz = target_z - zmin
        for ch in root.children:
            if ch.type == 'MESH':
                for v in ch.data.vertices:
                    v.co.z += dz
                ch.data.update()


def bbox_world(root):
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for ch in root.children:
        if ch.type == 'MESH':
            for v in ch.data.vertices:
                p = ch.matrix_world @ v.co
                mn.x, mn.y, mn.z = min(mn.x, p.x), min(mn.y, p.y), min(mn.z, p.z)
                mx.x, mx.y, mx.z = max(mx.x, p.x), max(mx.y, p.y), max(mx.z, p.z)
    return mn, mx


# ------------------------------------------------------------------ materials (Cycles look-dev)

def make_mat(tag, base, rough=0.45, metal=0.0, coat=0.0, emit=None, emit_str=0.0, alpha=1.0, transmission=0.0, ior=1.45):
    m = bpy.data.materials.new(tag)
    m['mat'] = tag
    b = C.principled(m)
    C.set_in(b, 'Base Color', (*base, 1.0))
    C.set_in(b, 'Roughness', rough)
    C.set_in(b, 'Metallic', metal)
    if 'Coat Weight' in b.inputs and coat > 0:
        C.set_in(b, 'Coat Weight', coat)
        C.set_in(b, 'Coat Roughness', 0.14)
    if 'IOR' in b.inputs:
        C.set_in(b, 'IOR', ior)
    if transmission > 0 and 'Transmission Weight' in b.inputs:
        C.set_in(b, 'Transmission Weight', transmission)
    if alpha < 1.0:
        C.set_in(b, 'Alpha', alpha)
    if emit is not None and emit_str > 0:
        C.set_in(b, 'Emission Color', (*emit, 1.0))
        C.set_in(b, 'Emission Strength', emit_str)
    return m


def materials():
    M = {
        'hallWalnut': make_mat('hallWalnut', (0.095, 0.044, 0.020), rough=0.34, coat=0.26),
        'hallGilt': make_mat('hallGilt', (0.85, 0.64, 0.24), rough=0.20, metal=1.0),
        'hallBrass': make_mat('hallBrass', (0.74, 0.54, 0.20), rough=0.22, metal=1.0),
        'hallBronze': make_mat('hallBronze', (0.16, 0.11, 0.06), rough=0.32, metal=0.92),
        'hallCastIron': make_mat('hallCastIron', (0.045, 0.045, 0.050), rough=0.44, metal=0.72),
        'hallVerde': make_mat('hallVerde', (0.028, 0.072, 0.052), rough=0.20, coat=0.42),
        'hallCream': make_mat('hallCream', (0.80, 0.75, 0.66), rough=0.20, coat=0.35),
        'hallOpal': make_mat('hallOpal', (0.98, 0.90, 0.74), rough=0.24, emit=(1.0, 0.85, 0.56), emit_str=3.0),
        'hallBulb': make_mat('hallBulb', (1.0, 0.92, 0.74), rough=0.10, emit=(1.0, 0.86, 0.52), emit_str=14.0),
        'hallGlass': make_mat('hallGlass', (0.90, 0.95, 0.95), rough=0.03, transmission=0.94, alpha=1.0, ior=1.48),
        'hallLeatherOxblood': make_mat('hallLeatherOxblood', (0.17, 0.028, 0.024), rough=0.38, coat=0.18),
        'hallLeatherGreen': make_mat('hallLeatherGreen', (0.028, 0.102, 0.058), rough=0.40, coat=0.15),
        'hallLeatherCognac': make_mat('hallLeatherCognac', (0.26, 0.108, 0.040), rough=0.38, coat=0.20),
        'hallLeatherDark': make_mat('hallLeatherDark', (0.052, 0.032, 0.022), rough=0.44),
        'hallFabricCream': make_mat('hallFabricCream', (0.76, 0.70, 0.58), rough=0.80),
        'hallFabricBurgundy': make_mat('hallFabricBurgundy', (0.18, 0.026, 0.034), rough=0.82),
        'hallPorcelain': make_mat('hallPorcelain', (0.93, 0.91, 0.87), rough=0.12, coat=0.55),
        'hallMapPanel': make_mat('hallMapPanel', (0.04, 0.09, 0.13), rough=0.28, emit=(0.14, 0.22, 0.26), emit_str=0.45),
        'hallPaperNews': make_mat('hallPaperNews', (0.82, 0.76, 0.65), rough=0.88),
    }
    # Procedural vintage map/news tint texture ONLY for Cycles readability (export_glb uses images=False)
    for tag, bg, ink, accent in (
        ('hallMapPanel', (0.045, 0.095, 0.145), (0.82, 0.66, 0.30), (0.12, 0.22, 0.26)),
        ('hallPaperNews', (0.82, 0.76, 0.65), (0.14, 0.12, 0.10), (0.58, 0.52, 0.44)),
    ):
        m = M[tag]
        nt = m.node_tree
        b = C.principled(m)
        tc = nt.nodes.new('ShaderNodeTexCoord')
        ck = nt.nodes.new('ShaderNodeTexBrick')
        ck.inputs['Scale'].default_value = 9.0 if tag == 'hallMapPanel' else 18.0
        ck.inputs['Mortar Size'].default_value = 0.04 if tag == 'hallMapPanel' else 0.10
        ck.inputs['Color1'].default_value = (*bg, 1.0)
        ck.inputs['Color2'].default_value = (*accent, 1.0)
        ck.inputs['Mortar'].default_value = (*ink, 1.0)
        nt.links.new(tc.outputs['UV'], ck.inputs['Vector'])
        nt.links.new(ck.outputs['Color'], b.inputs['Base Color'])
    return M


# ------------------------------------------------------------------ 1. hall:directory_totem

def build_directory_totem(M):
    """3.35m tall x 1.15m wide x 0.54m deep double-sided Beaux-Arts / Art Deco directory stele."""
    root = make_root('hall:directory_totem')
    objs = []

    verde_bms = [
        # Lower stepped verde-marble plinth (z = 0..0.46)
        stepped_box([
            (1.15, 0.54, 0.000),
            (1.15, 0.54, 0.110),
            (1.11, 0.50, 0.135),
            (1.04, 0.44, 0.165),
            (1.04, 0.44, 0.365),
            (1.09, 0.48, 0.395),
            (1.09, 0.48, 0.445),
            (1.03, 0.42, 0.465),
        ]),
        # Recessed plinth dado panels (front & back relief plaques)
        bevel_box(0.76, 0.025, 0.145, bev=0.008, center=(0, -0.222, 0.265)),
        bevel_box(0.76, 0.025, 0.145, bev=0.008, center=(0, 0.222, 0.265)),
    ]
    objs.append(finalize_mesh('hall:directory_totem:plinth', merge_bms(verde_bms), M['hallVerde'], root, sharp_deg=42.0))

    walnut_bms = [
        # Central cabinet core behind vitrines (z = 0.48..2.30)
        bevel_box(0.88, 0.23, 1.82, bev=0.008, center=(0, 0, 1.39)),
        # Cornice frieze core (z = 2.26..2.44)
        bevel_box(1.00, 0.38, 0.18, bev=0.008, center=(0, 0, 2.35)),
    ]
    # Sculpted fluted walnut side pilasters (4 vertical pilasters at corners)
    for sx in (-0.47, 0.47):
        walnut_bms.append(bevel_box(0.125, 0.34, 1.66, bev=0.010, center=(sx, 0, 1.38)))
        for sy in (-0.115, 0.115):
            # engaged half-fluted corner columns
            xf = Matrix.Translation((sx, sy, 0.0))
            walnut_bms.append(fluted_column(0.068, 0.062, 0.56, 2.16, n_flutes=8, flute_depth=0.0055, nz=4, xform=xf))
        # side horizontal decorative wainscot molding
        walnut_bms.append(bevel_box(0.145, 0.36, 0.055, bev=0.006, center=(sx, 0, 0.78)))
        walnut_bms.append(bevel_box(0.145, 0.36, 0.055, bev=0.006, center=(sx, 0, 2.16)))
    objs.append(finalize_mesh('hall:directory_totem:casing', merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=32.0))

    brass_bms = [
        # Base marble collar & skirt molding (z = 0.46..0.55)
        stepped_box([
            (1.05, 0.43, 0.460),
            (1.07, 0.45, 0.480),
            (1.02, 0.40, 0.510),
            (0.99, 0.37, 0.555),
        ]),
        # Lower sill bar & upper transom molding framing vitrines
        bevel_box(0.96, 0.34, 0.048, bev=0.007, center=(0, 0, 0.795)),
        bevel_box(0.96, 0.34, 0.048, bev=0.007, center=(0, 0, 2.165)),
        # Stepped Art Deco cornice (z = 2.42..2.66)
        stepped_box([
            (1.02, 0.40, 2.425),
            (1.10, 0.48, 2.460),
            (1.14, 0.52, 2.505),
            (1.14, 0.52, 2.535),
            (1.04, 0.44, 2.570),
            (0.92, 0.36, 2.615),
            (0.72, 0.28, 2.660),
            (0.54, 0.24, 2.710),
            (0.36, 0.22, 2.755),
        ]),
        # Base brass collars & capitals for corner columns
    ]
    for sx in (-0.47, 0.47):
        for sy in (-0.115, 0.115):
            brass_bms.append(revolve_profile([
                (0.082, 0.510), (0.082, 0.535), (0.074, 0.550), (0.072, 0.570),
            ], nseg=12, xform=Matrix.Translation((sx, sy, 0.0))))
            brass_bms.append(revolve_profile([
                (0.068, 2.135), (0.078, 2.155), (0.084, 2.185), (0.080, 2.220),
            ], nseg=12, xform=Matrix.Translation((sx, sy, 0.0))))
        # Vertical side brass inlay rib
        brass_bms.append(bevel_box(0.016, 0.036, 1.56, bev=0.003, center=(sx + (0.064 if sx > 0 else -0.064), 0, 1.38)))
    # Front and back outer vitrine frames + lower header plaques
    for sy_sign in (-1.0, 1.0):
        xf_fr = face_matrix((0.0, sy_sign * 0.148, 1.48), (-sy_sign, 0, 0), (0, 0, 1), (0, sy_sign, 0))
        brass_bms.append(make_frame_rect(0.92, 1.40, 0.038, 0.040, xf_fr))
        # Lower brass ribbed deco apron panel
        brass_bms.append(bevel_box(0.84, 0.022, 0.16, bev=0.005, center=(0, sy_sign * 0.132, 0.665)))
        for rx in (-0.34, -0.22, -0.10, 0.10, 0.22, 0.34):
            brass_bms.append(bevel_box(0.022, 0.016, 0.115, bev=0.003, center=(rx, sy_sign * 0.144, 0.665)))
        # Corner mounting rivets on vitrine frame
        for rx in (-0.438, 0.438):
            for rz in (0.80, 1.48, 2.16):
                brass_bms.append(uv_sphere_bm(0.012, seg=6, rings=3, center=(rx, sy_sign * 0.168, rz)))
    # Lantern gallery cup + spire cap + ribbed cage
    brass_bms.append(revolve_profile([
        (0.165, 2.745), (0.175, 2.775), (0.148, 2.815), (0.155, 2.845), (0.138, 2.865),
    ], nseg=18))
    brass_bms.append(revolve_profile([
        (0.125, 3.165), (0.132, 3.185), (0.095, 3.215), (0.072, 3.240), (0.022, 3.270), (0.007, 3.350),
    ], nseg=16))
    for k in range(6):
        a = 2.0 * math.pi * k / 6.0
        pts = []
        for t_i in range(6):
            t = t_i / 5.0
            z = 2.855 + t * 0.320
            r = 0.145 + 0.040 * math.sin(math.pi * t)
            pts.append((r * math.cos(a), r * math.sin(a), z))
        brass_bms.append(sweep_tube(pts, 0.007, nseg=5))
    objs.append(finalize_mesh('hall:directory_totem:brass', merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))

    # Gilt Art Deco fillets, frieze dentils, sunburst cresting fans & corner acroteria
    gilt_bms = []
    for sy_sign in (-1.0, 1.0):
        xf_in = face_matrix((0.0, sy_sign * 0.128, 1.48), (-sy_sign, 0, 0), (0, 0, 1), (0, sy_sign, 0))
        gilt_bms.append(make_frame_rect(0.865, 1.345, 0.020, 0.016, xf_in))
        # Frieze vertical Art Deco dentil ribs
        for i in range(11):
            dx = -0.40 + i * 0.08
            gilt_bms.append(bevel_box(0.022, 0.022, 0.12, bev=0.003, center=(dx, sy_sign * 0.195, 2.345)))
        # Stepped Art Deco sunburst cresting fan atop front/back cornice
        for rank, (w_f, h_f, z_f) in enumerate(((0.56, 0.09, 2.58), (0.38, 0.11, 2.66), (0.20, 0.12, 2.74))):
            gilt_bms.append(bevel_box(w_f, 0.036, h_f, bev=0.005, center=(0, sy_sign * (0.175 - rank * 0.02), z_f)))
        # Fan rays
        for a_deg in (-55, -35, -18, 0, 18, 35, 55):
            a = math.radians(a_deg)
            p0 = Vector((0.0, sy_sign * 0.192, 2.545))
            p1 = Vector((0.26 * math.sin(a), sy_sign * 0.185, 2.545 + 0.22 * math.cos(a)))
            gilt_bms.append(sweep_tube([p0, p1], [0.008, 0.004], nseg=4))
        # Header medallion boss
        gilt_bms.append(uv_sphere_bm(0.030, seg=8, rings=4, zscale=0.9, center=(0, sy_sign * 0.155, 0.665)))
    # Corner acroteria finials on cornice
    for sx in (-0.49, 0.49):
        for sy in (-0.20, 0.20):
            gilt_bms.append(revolve_profile([
                (0.038, 2.535), (0.044, 2.565), (0.028, 2.615), (0.012, 2.665), (0.005, 2.705),
            ], nseg=8, xform=Matrix.Translation((sx, sy, 0.0))))
    objs.append(finalize_mesh('hall:directory_totem:gilt', merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=38.0))

    # Bronze rosette plaques on sides & plinth accents
    bronze_bms = []
    for sx in (-0.542, 0.542):
        for rz in (0.64, 1.48, 2.28):
            bronze_bms.append(revolve_profile([
                (0.038, -0.010), (0.042, 0.004), (0.028, 0.016), (0.008, 0.020),
            ], nseg=10, xform=Matrix.Translation((sx, 0, rz)) @ Matrix.Rotation(math.pi / 2 if sx > 0 else -math.pi / 2, 4, 'Y')))
    objs.append(finalize_mesh('hall:directory_totem:bronze', merge_bms(bronze_bms), M['hallBronze'], root, sharp_deg=36.0))

    # Opal globe & inner glowing bulb
    opal_bm = revolve_profile([
        (0.118, 2.860),
        (0.152, 2.910),
        (0.172, 2.990),
        (0.168, 3.070),
        (0.145, 3.135),
        (0.112, 3.175),
    ], nseg=18, cap_bot=True, cap_top=True)
    objs.append(finalize_mesh('hall:directory_totem:opal', opal_bm, M['hallOpal'], root, sharp_deg=55.0))
    objs.append(finalize_mesh('hall:directory_totem:bulb', uv_sphere_bm(0.070, seg=8, rings=5, center=(0, 0, 3.02)), M['hallBulb'], root, sharp_deg=60.0))

    # Double-sided crisp [0..1] UV hallMapPanel planes (0.84m x 1.32m) facing -Y and +Y
    xf_map_f = face_matrix((0.0, -0.119, 1.48), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    xf_map_b = face_matrix((0.0, 0.119, 1.48), (-1, 0, 0), (0, 0, 1), (0, 1, 0))
    objs.append(uv_quad('hall:directory_totem:map_front', 0.84, 1.32, M['hallMapPanel'], root, xf_map_f))
    objs.append(uv_quad('hall:directory_totem:map_back', 0.84, 1.32, M['hallMapPanel'], root, xf_map_b))

    # Thin beveled glass panes sitting slightly proud of maps inside brass bezels (optically flat normals!)
    glass_bms = [
        bevel_box(0.848, 0.008, 1.328, bev=0.003, center=(0, -0.152, 1.48)),
        bevel_box(0.848, 0.008, 1.328, bev=0.003, center=(0, 0.152, 1.48)),
    ]
    objs.append(finalize_mesh('hall:directory_totem:glass', merge_bms(glass_bms), M['hallGlass'], root, flat_faces=True))

    ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 2. hall:timetable_lectern

def build_timetable_lectern(M):
    """1.28m tall x 0.78m wide x 0.56m deep sculpted walnut & brass slanted timetable lectern."""
    root = make_root('hall:timetable_lectern')
    objs = []

    # Stepped verde-marble foot (z = 0..0.13)
    verde_bm = stepped_box([
        (0.64, 0.48, 0.000),
        (0.64, 0.48, 0.068),
        (0.58, 0.42, 0.098),
        (0.52, 0.36, 0.132),
    ])
    objs.append(finalize_mesh('hall:timetable_lectern:plinth', verde_bm, M['hallVerde'], root, sharp_deg=40.0))

    # Fluted walnut pedestal + sloped reading desk frame
    slope_deg = 28.0
    th = math.radians(slope_deg)
    desk_c = Vector((0.0, 0.00, 0.99))
    ex = Vector((1.0, 0.0, 0.0))
    ey = Vector((0.0, math.cos(th), math.sin(th)))
    nrm = Vector((0.0, -math.sin(th), math.cos(th)))
    xf_desk = face_matrix(desk_c, ex, ey, nrm)

    walnut_bms = [
        fluted_column(0.118, 0.088, 0.22, 0.77, n_flutes=12, flute_depth=0.006, nz=8, entasis=0.010),
        # Tapered walnut pedestal collar block under desk
        bevel_box(0.52, 0.28, 0.075, bev=0.008, center=(0, 0.01, 0.895)),
        # Solid sloped reading desk tray (thick walnut body, bottom under desk plane)
        bevel_box(0.78, 0.56, 0.068, bev=0.009, center=(0, 0, -0.036), xform=xf_desk),
    ]
    # Raised outer molded walnut border cheeks around the timetable plate
    walnut_bms.append(make_frame_rect(0.76, 0.54, 0.022, 0.048, xf_desk @ Matrix.Translation((0, 0, 0.006))))
    objs.append(finalize_mesh('hall:timetable_lectern:walnut', merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=35.0))

    # Brass base rings, side scroll buttresses, desk lip, arched reading hood lamp (reaches exact z=1.28)
    brass_bms = [
        # Turned base collar
        revolve_profile([
            (0.165, 0.128), (0.172, 0.145), (0.146, 0.172), (0.152, 0.192), (0.126, 0.228),
        ], nseg=24),
        # Mid-column astragal ring
        revolve_profile([
            (0.112, 0.455), (0.125, 0.470), (0.125, 0.486), (0.110, 0.502),
        ], nseg=24),
        # Capital collar supporting desk saddle
        revolve_profile([
            (0.090, 0.755), (0.116, 0.778), (0.130, 0.812), (0.138, 0.855), (0.145, 0.880),
        ], nseg=24),
        # Front retaining brass book lip along lower desk edge
        bevel_box(0.68, 0.024, 0.032, bev=0.004, center=(0, -0.232, 0.015), xform=xf_desk),
        # Slim brass edge trim band around top/bottom of walnut desk
        make_frame_rect(0.785, 0.565, 0.014, 0.016, xf_desk @ Matrix.Translation((0, 0, -0.026))),
    ]
    # Twin brass corner studs on marble plinth
    for sx in (-0.275, 0.275):
        for sy in (-0.195, 0.195):
            brass_bms.append(uv_sphere_bm(0.016, seg=10, rings=6, zscale=0.65, center=(sx, sy, 0.072)))
    # Twin sculpted brass scroll brackets under desk sides
    for sx in (-0.22, 0.22):
        pts = [(sx * 0.42, 0.0, 0.62), (sx * 0.72, -0.02, 0.72), (sx * 1.05, 0.01, 0.86), (sx * 1.05, 0.02, 0.91)]
        brass_bms.append(sweep_tube(pts, [0.014, 0.012, 0.011, 0.015], nseg=8, smooth_samples=5))
    # Rear twin swan-neck arched reading lamp arms rising from upper desk edge to z=1.255
    for sx in (-0.155, 0.155):
        p_base = xf_desk @ Vector((sx, 0.232, 0.014))
        brass_bms.append(revolve_profile([(0.022, -0.008), (0.024, 0.008), (0.016, 0.020)], nseg=12, xform=xf_desk @ Matrix.Translation((sx, 0.232, 0.015))))
        arm_pts = [
            p_base + Vector((0, 0, 0.008)),
            Vector((sx, 0.275, 1.185)),
            Vector((sx, 0.235, 1.265)),
            Vector((sx, 0.155, 1.262)),
            Vector((sx, 0.118, 1.225)),
        ]
        brass_bms.append(sweep_tube(arm_pts, 0.0085, nseg=8, smooth_samples=6))
    # Sculpted curved banker/picture-lamp brass hood (length 0.42m along X, centered at y=0.115, z=1.225)
    hood_bm = bmesh.new()
    hx_l = 0.215
    n_arc = 11
    hood_r = 0.036
    tilt_h = Matrix.Translation((0.0, 0.116, 1.220)) @ Matrix.Rotation(math.radians(32.0), 4, 'X')
    ring_l, ring_r = [], []
    for k in range(n_arc):
        a = math.radians(-20.0 + 210.0 * k / (n_arc - 1))
        py, pz = hood_r * math.cos(a), hood_r * math.sin(a)
        ring_l.append(tilt_h @ Vector((-hx_l, py, pz)))
        ring_r.append(tilt_h @ Vector((hx_l, py, pz)))
    # give thin shell thickness
    ring_l_in, ring_r_in = [], []
    for k in range(n_arc):
        a = math.radians(-20.0 + 210.0 * k / (n_arc - 1))
        py, pz = (hood_r - 0.004) * math.cos(a), (hood_r - 0.004) * math.sin(a)
        ring_l_in.append(tilt_h @ Vector((-hx_l, py, pz)))
        ring_r_in.append(tilt_h @ Vector((hx_l, py, pz)))
    v_lo = [hood_bm.verts.new(p) for p in ring_l]
    v_ro = [hood_bm.verts.new(p) for p in ring_r]
    v_li = [hood_bm.verts.new(p) for p in ring_l_in]
    v_ri = [hood_bm.verts.new(p) for p in ring_r_in]
    for k in range(n_arc - 1):
        hood_bm.faces.new((v_lo[k], v_ro[k], v_ro[k + 1], v_lo[k + 1]))
        hood_bm.faces.new((v_ri[k], v_li[k], v_li[k + 1], v_ri[k + 1]))
    hood_bm.faces.new(v_lo[::-1])
    hood_bm.faces.new(v_ro)
    brass_bms.append(hood_bm)
    # Turned end finials on lamp hood
    for sx in (-1.0, 1.0):
        brass_bms.append(uv_sphere_bm(0.014, seg=8, rings=6, xform=tilt_h @ Matrix.Translation((sx * (hx_l + 0.012), 0.0, 0.008))))
    # Top decorative brass crest finial right at apex z=1.280
    brass_bms.append(revolve_profile([
        (0.018, 1.242), (0.020, 1.258), (0.010, 1.274), (0.004, 1.280),
    ], nseg=10, xform=Matrix.Translation((0.0, 0.228, 0.0))))
    objs.append(finalize_mesh('hall:timetable_lectern:brass', merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))

    # Gilt inner frame fillet around timetable plate
    gilt_bm = make_frame_rect(0.665, 0.465, 0.014, 0.016, xf_desk @ Matrix.Translation((0, 0, 0.005)))
    objs.append(finalize_mesh('hall:timetable_lectern:gilt', gilt_bm, M['hallGilt'], root, sharp_deg=40.0))

    # Warm bulb tube inside hood
    bulb_bm = sweep_tube([tilt_h @ Vector((-0.175, 0, 0.002)), tilt_h @ Vector((0.175, 0, 0.002))], 0.012, nseg=10)
    objs.append(finalize_mesh('hall:timetable_lectern:bulb', bulb_bm, M['hallBulb'], root, sharp_deg=60.0))

    # Bronze front & rear pedestal medallions
    bronze_bms = []
    for sy_sign in (-1.0, 1.0):
        xf_m = Matrix.Translation((0.0, sy_sign * 0.118, 0.60)) @ Matrix.Rotation(math.pi / 2 if sy_sign < 0 else -math.pi / 2, 4, 'X')
        bronze_bms.append(revolve_profile([(0.032, -0.006), (0.035, 0.006), (0.022, 0.014), (0.008, 0.018)], nseg=12, xform=xf_m))
    objs.append(finalize_mesh('hall:timetable_lectern:bronze', merge_bms(bronze_bms), M['hallBronze'], root, sharp_deg=36.0))

    # Upright clean [0..1] UV hallMapPanel plate (0.64m x 0.44m) facing -Y/+Z
    objs.append(uv_quad('hall:timetable_lectern:map_plate', 0.64, 0.44, M['hallMapPanel'], root, xf_desk @ Matrix.Translation((0, 0, 0.004))))

    ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 3. hall:telescope

def build_telescope(M):
    """1.48m tall 1910s polished-brass balcony observation telescope aimed toward -Y (-6 deg down)."""
    root = make_root('hall:telescope')
    objs = []

    # Octagonal/circular chamfered verde-marble plinth (z = 0..0.105)
    verde_bm = revolve_profile([
        (0.355, 0.000), (0.355, 0.068), (0.335, 0.090), (0.312, 0.105),
    ], nseg=12)
    objs.append(finalize_mesh('hall:telescope:plinth', verde_bm, M['hallVerde'], root, sharp_deg=32.0))

    # Tripod walnut legs + central fluted walnut pillar anchored cleanly to plinth + grip sleeve on main barrel
    walnut_bms = [
        fluted_column(0.072, 0.056, 0.18, 0.94, n_flutes=8, flute_depth=0.0042, nz=4, entasis=0.004),
    ]
    bronze_bms = []
    brass_bms = [
        # Marble plinth inlaid brass trim ring (open center so rich verde marble top shows cleanly!)
        revolve_profile([(0.312, 0.092), (0.340, 0.092), (0.342, 0.105), (0.316, 0.108), (0.304, 0.105), (0.304, 0.092)],
                        nseg=18, cap_bot=False, cap_top=False),
        # Central pedestal stepped foot seated solidly on verde marble plinth (z = 0.105)
        revolve_profile([(0.125, 0.102), (0.128, 0.118), (0.106, 0.142), (0.092, 0.165), (0.076, 0.188)], nseg=16),
        revolve_profile([(0.070, 0.465), (0.084, 0.478), (0.084, 0.492), (0.068, 0.506)], nseg=16),
        revolve_profile([(0.060, 0.925), (0.084, 0.950), (0.096, 0.985), (0.090, 1.020), (0.078, 1.060)], nseg=18),
        # Azimuth drum & vernier scale ring
        revolve_profile([(0.102, 1.060), (0.106, 1.080), (0.095, 1.110), (0.066, 1.135)], nseg=18),
    ]
    # Stretcher ring tray at z = 0.48
    ring_pts = [(0.168 * math.cos(2 * math.pi * k / 18), 0.168 * math.sin(2 * math.pi * k / 18), 0.48) for k in range(18)]
    brass_bms.append(sweep_tube(ring_pts, 0.011, nseg=6, closed=True))

    # 3 gracefully sweeping curved tripod legs at 30, 150, 270 deg (keeping front -Y open for visual balance)
    for k in range(3):
        a = math.radians(90 + 120 * k)
        ca, sa = math.cos(a), math.sin(a)
        leg_pts = [
            Vector((0.258 * ca, 0.258 * sa, 0.115)),
            Vector((0.228 * ca, 0.228 * sa, 0.340)),
            Vector((0.172 * ca, 0.172 * sa, 0.540)),
            Vector((0.115 * ca, 0.115 * sa, 0.780)),
            Vector((0.068 * ca, 0.068 * sa, 0.960)),
        ]
        walnut_bms.append(sweep_tube(leg_pts, [0.028, 0.024, 0.021, 0.019, 0.022], nseg=8, smooth_samples=3))
        # Bronze claw foot shoe on plinth
        bronze_bms.append(revolve_profile([
            (0.046, 0.102), (0.048, 0.118), (0.036, 0.155), (0.030, 0.175),
        ], nseg=10, xform=Matrix.Translation((0.258 * ca, 0.258 * sa, 0.0))))
        # Brass upper yoke leg socket collar
        brass_bms.append(revolve_profile([
            (0.028, 0.915), (0.034, 0.945), (0.032, 0.980),
        ], nseg=10, xform=Matrix.Translation((0.068 * ca, 0.068 * sa, 0.0))))
        # Radial brass stretcher strut tying leg to center hub
        brass_bms.append(sweep_tube([
            Vector((0.065 * ca, 0.065 * sa, 0.48)),
            Vector((0.185 * ca, 0.185 * sa, 0.48)),
        ], 0.009, nseg=6))

    # Sculpted bronze altitude elevation yoke fork rising to pivot z = 1.355
    pivot = Vector((0.0, 0.02, 1.355))
    yoke_pts = [
        Vector((-0.096, 0.02, 1.355)),
        Vector((-0.098, 0.02, 1.245)),
        Vector((-0.072, 0.02, 1.155)),
        Vector((0.000, 0.02, 1.125)),
        Vector((0.072, 0.02, 1.155)),
        Vector((0.098, 0.02, 1.245)),
        Vector((0.096, 0.02, 1.355)),
    ]
    bronze_bms.append(sweep_tube(yoke_pts, 0.017, nseg=8, smooth_samples=3))
    # Trunnion pivot bearing caps & locking handwheel on +X
    for sx in (-1.0, 1.0):
        xf_tr = Matrix.Translation((sx * 0.096, 0.02, 1.355)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        brass_bms.append(revolve_profile([(0.032, -0.018), (0.034, 0.018), (0.020, 0.028)], nseg=10, xform=xf_tr))
    # Locking vernier knob
    xf_kn = Matrix.Translation((0.132, 0.02, 1.355)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    brass_bms.append(revolve_profile([(0.012, -0.015), (0.012, 0.005), (0.028, 0.010), (0.028, 0.022), (0.018, 0.028)], nseg=10, xform=xf_kn))

    # Main optical refractor barrel aimed toward -Y pitched -6 deg down
    # Local +Z along barrel toward objective (-Y, -sin 6 deg Z)
    pitch = math.radians(-6.0)
    fwd = Vector((0.0, -math.cos(pitch), math.sin(pitch))).normalized()
    up = Vector((0.0, math.sin(pitch), math.cos(pitch))).normalized()
    right = Vector((1.0, 0.0, 0.0))
    xf_bar = face_matrix(pivot, right, up, fwd)

    # Multi-ring tapered brass barrel with TRUE HOLLOW open dew shield revealing recessed objective lens
    barrel_prof = [
        (0.018, -0.465), (0.024, -0.455), (0.020, -0.432),   # flared eyepiece cup
        (0.024, -0.420), (0.024, -0.355),                    # focuser drawtube
        (0.044, -0.340), (0.046, -0.220),                    # rear cell
        (0.052, -0.205), (0.057, 0.195),                     # tapered main tube
        (0.060, 0.210), (0.062, 0.410),                      # objective cell
        (0.067, 0.420), (0.067, 0.568), (0.071, 0.578),      # outer flared dew shield + rolled lip
        (0.066, 0.580), (0.061, 0.572), (0.061, 0.438),      # hollow inner wall back to objective lens!
    ]
    brass_bms.append(revolve_profile(barrel_prof, nseg=20, xform=xf_bar, cap_bot=True, cap_top=False))

    # Walnut hand-grip sleeve wrapping center section of main barrel
    walnut_bms.append(revolve_profile([
        (0.055, -0.115), (0.058, -0.105), (0.060, 0.095), (0.057, 0.105),
    ], nseg=18, xform=xf_bar, cap_bot=False, cap_top=False))

    # 4 bronze reinforcing collars + central trunnion cradle band
    for s_pos, r_col, w_col in ((-0.335, 0.049, 0.026), (-0.125, 0.061, 0.022), (0.110, 0.063, 0.022), (0.410, 0.069, 0.028)):
        bronze_bms.append(revolve_profile([
            (r_col, s_pos - w_col / 2), (r_col + 0.004, s_pos - w_col / 3),
            (r_col + 0.004, s_pos + w_col / 3), (r_col, s_pos + w_col / 2),
        ], nseg=16, xform=xf_bar, cap_bot=False, cap_top=False))
    # Cradle yoke pivot saddle block
    brass_bms.append(bevel_box(0.180, 0.088, 0.092, bev=0.008, center=(0, 0, 0.0), xform=xf_bar))

    # Twin milled brass focusing handwheels near eyepiece
    for sx in (-1.0, 1.0):
        xf_fw = xf_bar @ Matrix.Translation((sx * 0.044, -0.020, -0.355)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        brass_bms.append(revolve_profile([(0.008, -0.015), (0.008, 0.008), (0.022, 0.012), (0.022, 0.020), (0.014, 0.022)], nseg=10, xform=xf_fw))

    # Parallel finder scope above main barrel (reaching ~1.48m at top turret!)
    f_off = Vector((0.028, 0.092, 0.02))  # local +X slight, +up = 0.092
    xf_f = xf_bar @ Matrix.Translation(f_off)
    brass_bms.append(revolve_profile([
        (0.010, -0.220), (0.013, -0.200), (0.016, -0.140), (0.019, 0.140), (0.022, 0.155), (0.022, 0.215), (0.020, 0.220),
    ], nseg=12, xform=xf_f))
    # Twin finder scope ring mounts tying cleanly into main barrel
    for s_m in (-0.115, 0.088):
        p_a = xf_bar @ Vector((0.012, 0.048, s_m))
        p_b = xf_bar @ Vector((f_off.x, f_off.y - 0.012, s_m))
        brass_bms.append(sweep_tube([p_a, p_b], 0.008, nseg=6))
        brass_bms.append(revolve_profile([(0.023, s_m - 0.012), (0.025, s_m), (0.023, s_m + 0.012)], nseg=12, xform=xf_f, cap_bot=False, cap_top=False))
    # Tiny finder elevation turret knob (tops out right at ~1.48m)
    brass_bms.append(revolve_profile([(0.008, 0.0), (0.008, 0.014), (0.013, 0.018), (0.013, 0.026)], nseg=8,
                                     xform=xf_f @ Matrix.Translation((0.0, 0.018, 0.088)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')))

    objs.append(finalize_mesh('hall:telescope:walnut', merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=35.0))
    objs.append(finalize_mesh('hall:telescope:bronze', merge_bms(bronze_bms), M['hallBronze'], root, sharp_deg=36.0))
    objs.append(finalize_mesh('hall:telescope:brass', merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=36.0))

    # Recessed glass objective lens + ocular lens + finder objective
    glass_bms = [
        revolve_profile([(0.059, 0.425), (0.059, 0.440)], nseg=16, xform=xf_bar, cap_bot=True, cap_top=True),
        revolve_profile([(0.015, -0.460), (0.015, -0.452)], nseg=10, xform=xf_bar, cap_bot=True, cap_top=True),
        revolve_profile([(0.018, 0.200), (0.018, 0.210)], nseg=10, xform=xf_f, cap_bot=True, cap_top=True),
    ]
    objs.append(finalize_mesh('hall:telescope:glass', merge_bms(glass_bms), M['hallGlass'], root, sharp_deg=55.0))

    ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 4. hall:luggage_cluster

def steamer_trunk_parts(xform, w=0.84, d=0.48, h_body=0.38, h_lid=0.14):
    """Build reusable curved-lid steamer trunk bmeshes: (cognac_bm, walnut_bm, brass_bm, dark_bm)."""
    cognac_bms = [
        bevel_box(w, d, h_body, bev=0.010, center=(0, 0, h_body / 2 + 0.016), xform=xform),
    ]
    # Vaulted curved steamer trunk lid (lofted arch along X)
    lid_bm = bmesh.new()
    nx, ny = 8, 9
    grid_x = [-w / 2 + w * i / nx for i in range(nx + 1)]
    rows = []
    for x in grid_x:
        row = []
        for j in range(ny + 1):
            a = math.pi * j / ny
            y = -math.cos(a) * (d / 2)
            z = h_body + 0.012 + math.sin(a) * h_lid
            row.append(lid_bm.verts.new(xform @ Vector((x, y, z))))
        rows.append(row)
    for i in range(nx):
        for j in range(ny):
            lid_bm.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
    # cap ends & bottom
    lid_bm.faces.new(rows[0][::-1])
    lid_bm.faces.new(rows[-1])
    cognac_bms.append(lid_bm)

    # 4 walnut wooden binding slats wrapping over body & curved lid
    walnut_bms = []
    for sx in (-0.34 * w, -0.115 * w, 0.115 * w, 0.34 * w):
        slat_pts = [(sx, -d / 2 - 0.008, 0.018), (sx, -d / 2 - 0.008, h_body + 0.012)]
        for j in range(1, 8):
            a = math.pi * j / 8
            slat_pts.append((sx, -math.cos(a) * (d / 2 + 0.008), h_body + 0.012 + math.sin(a) * (h_lid + 0.009)))
        slat_pts.extend([(sx, d / 2 + 0.008, h_body + 0.012), (sx, d / 2 + 0.008, 0.018)])
        slat_world = [xform @ Vector(p) for p in slat_pts]
        walnut_bms.append(sweep_tube(slat_world, 0.014, nseg=6))
    # Horizontal side & front slats
    for sy_sign in (-1.0, 1.0):
        walnut_bms.append(bevel_box(w + 0.014, 0.018, 0.028, bev=0.003, center=(0, sy_sign * (d / 2 + 0.007), 0.16), xform=xform))

    # Brass corner protectors, lid seam band, central lock, twin latches, feet, side handles
    brass_bms = [
        # Brass lid-to-body split molding
        bevel_box(w + 0.018, d + 0.018, 0.022, bev=0.004, center=(0, 0, h_body + 0.012), xform=xform),
        # Central front lock escutcheon plate
        bevel_box(0.095, 0.018, 0.105, bev=0.004, center=(0, -d / 2 - 0.011, h_body - 0.01), xform=xform),
    ]
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            # Foot resting cleanly at z = 0
            brass_bms.append(bevel_box(0.048, 0.048, 0.022, bev=0.004, center=(sx * (w / 2 - 0.03), sy * (d / 2 - 0.03), 0.011), xform=xform))
            # Corner protectors (bottom & mid)
            for cz in (0.045, h_body - 0.010):
                brass_bms.append(bevel_box(0.068, 0.068, 0.056, bev=0.005, center=(sx * (w / 2 - 0.015), sy * (d / 2 - 0.015), cz), xform=xform))
        # Side carry handles
        p0 = xform @ Vector((sx * (w / 2 + 0.006), -0.075, h_body * 0.56))
        p1 = xform @ Vector((sx * (w / 2 + 0.042), -0.065, h_body * 0.52))
        p2 = xform @ Vector((sx * (w / 2 + 0.042), 0.065, h_body * 0.52))
        p3 = xform @ Vector((sx * (w / 2 + 0.006), 0.075, h_body * 0.56))
        brass_bms.append(sweep_tube([p0, p1, p2, p3], 0.009, nseg=8, smooth_samples=4))
    # Front twin draw-latches
    for lx in (-0.23 * w, 0.23 * w):
        brass_bms.append(bevel_box(0.042, 0.022, 0.078, bev=0.004, center=(lx, -d / 2 - 0.012, h_body + 0.004), xform=xform))

    dark_bms = [
        # Stitched leather strap loops wrapping both ends of front lock area
        bevel_box(0.038, 0.012, 0.070, bev=0.002, center=(-0.34 * w, -d / 2 - 0.013, h_body - 0.04), xform=xform),
        bevel_box(0.038, 0.012, 0.070, bev=0.002, center=(0.34 * w, -d / 2 - 0.013, h_body - 0.04), xform=xform),
    ]
    return cognac_bms, walnut_bms, brass_bms, dark_bms


def suitcase_parts(xform, w=0.56, d=0.18, h=0.39):
    """Reusable belted leather suitcase centered in XY, bottom at local z = 0."""
    body_bm = bevel_box(w, d, h, bev=0.012, center=(0, 0, h / 2), corner_r=0.024, n_corner=3, xform=xform)
    # Dark leather buckled straps wrapping around the suitcase + stitched corner patches
    dark_bms = []
    brass_bms = []
    for sx in (-0.30 * w, 0.30 * w):
        s_pts = [
            (sx, -d / 2 - 0.006, 0.006),
            (sx, -d / 2 - 0.006, h + 0.006),
            (sx, d / 2 + 0.006, h + 0.006),
            (sx, d / 2 + 0.006, 0.006),
            (sx, -d / 2 - 0.006, 0.006),
        ]
        dark_bms.append(sweep_tube([xform @ Vector(p) for p in s_pts], 0.013, nseg=5))
        # Brass roller buckle on front
        brass_bms.append(make_frame_rect(0.044, 0.042, 0.012, 0.008,
                                         xform @ Matrix.Translation((sx, -d / 2 - 0.014, h * 0.52)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    # Corner leather patches
    for sx in (-1.0, 1.0):
        for cz in (0.028, h - 0.028):
            dark_bms.append(bevel_box(0.062, d + 0.008, 0.056, bev=0.006, center=(sx * (w / 2 - 0.026), 0, cz), xform=xform))
    # Arched stitched leather handle on top
    h_pts = [(-0.085, 0, h + 0.002), (-0.072, 0, h + 0.060), (0.0, 0, h + 0.070), (0.072, 0, h + 0.060), (0.085, 0, h + 0.002)]
    dark_bms.append(sweep_tube([xform @ Vector(p) for p in h_pts], 0.013, nseg=6, smooth_samples=3))
    for sx in (-0.085, 0.085):
        brass_bms.append(uv_sphere_bm(0.014, seg=6, rings=4, xform=xform @ Matrix.Translation((sx, 0, h + 0.006))))
    # Center brass clasp
    brass_bms.append(bevel_box(0.065, 0.018, 0.046, bev=0.003, center=(0, -d / 2 - 0.009, h - 0.068), xform=xform))
    return body_bm, dark_bms, brass_bms


def hatbox_parts(xform, r=0.18, h=0.23):
    """Round cylindrical hatbox with flanged overhanging lid, brass clasp & leather carry strap."""
    body_bms = [
        revolve_profile([(r * 0.98, 0.0), (r, 0.008), (r, h * 0.78), (r * 1.035, h * 0.785), (r * 1.035, h * 0.98), (r * 1.01, h)], nseg=24, xform=xform),
    ]
    brass_bms = [
        revolve_profile([(r * 1.042, h * 0.785), (r * 1.046, h * 0.798), (r * 1.042, h * 0.812)], nseg=24, xform=xform, cap_bot=False, cap_top=False),
        bevel_box(0.032, 0.014, 0.038, bev=0.003, center=(0, -r * 1.04, h * 0.77), xform=xform),
    ]
    dark_bms = [
        sweep_tube([xform @ Vector(p) for p in [(-r * 0.55, 0, h), (-r * 0.42, 0, h + 0.085), (0, 0, h + 0.100), (r * 0.42, 0, h + 0.085), (r * 0.55, 0, h)]],
                   0.010, nseg=6, smooth_samples=4),
    ]
    return body_bms, brass_bms, dark_bms


def build_luggage_cluster(M):
    """~1.35m x 0.95m 'just stepped away' traveler vignette resting squarely at z = 0."""
    root = make_root('hall:luggage_cluster')
    objs = []

    # 1. Steamer trunk angled ~8 deg near center-back
    xf_trunk = Matrix.Translation((-0.08, 0.12, 0.0)) @ Matrix.Rotation(math.radians(8.0), 4, 'Z')
    cognac_bms, walnut_bms, brass_bms, dark_bms = steamer_trunk_parts(xf_trunk, w=0.84, d=0.48, h_body=0.38, h_lid=0.14)

    # 2. Angled oxblood leather suitcase leaning against front-right of steamer trunk
    xf_case = Matrix.Translation((0.36, -0.18, 0.0)) @ Matrix.Rotation(math.radians(-26.0), 4, 'Z') @ Matrix.Rotation(math.radians(-14.0), 4, 'X')
    ox_bm, d_c, b_c = suitcase_parts(xf_case, w=0.54, d=0.18, h=0.38)
    dark_bms.extend(d_c)
    brass_bms.extend(b_c)
    objs.append(finalize_mesh('hall:luggage_cluster:suitcase', ox_bm, M['hallLeatherOxblood'], root, sharp_deg=38.0))

    # 3. Two stacked round hatboxes (green lower, cream upper) left-front beside trunk
    xf_hb1 = Matrix.Translation((-0.46, -0.20, 0.0)) @ Matrix.Rotation(math.radians(22.0), 4, 'Z')
    hb1_b, hb1_br, hb1_d = hatbox_parts(xf_hb1, r=0.185, h=0.235)
    brass_bms.extend(hb1_br)
    dark_bms.extend(hb1_d)
    objs.append(finalize_mesh('hall:luggage_cluster:hatbox_lower', merge_bms(hb1_b), M['hallLeatherGreen'], root, sharp_deg=42.0))

    xf_hb2 = Matrix.Translation((-0.44, -0.18, 0.235)) @ Matrix.Rotation(math.radians(-38.0), 4, 'Z')
    hb2_b, hb2_br, hb2_d = hatbox_parts(xf_hb2, r=0.142, h=0.185)
    brass_bms.extend(hb2_br)
    dark_bms.extend(hb2_d)
    objs.append(finalize_mesh('hall:luggage_cluster:hatbox_upper', merge_bms(hb2_b), M['hallFabricCream'], root, sharp_deg=42.0))

    # 4. Folded broadsheet newspaper resting casually & flush atop the curved steamer trunk lid
    xf_news = xf_trunk @ Matrix.Translation((0.06, -0.02, 0.528)) @ Matrix.Rotation(math.radians(-16.0), 4, 'Z') @ Matrix.Rotation(math.radians(5.0), 4, 'X')
    objs.append(finalize_mesh('hall:luggage_cluster:newspaper', folded_newspaper_bm(w=0.31, d=0.23, arch_h=0.014, curl=0.008, xform=xf_news, thickness=0.006),
                              M['hallPaperNews'], root, sharp_deg=60.0, auto_uv=False))

    # 5. Rolled dark umbrella leaning naturally against the front-left corner of the steamer trunk
    umb_pts = [
        Vector((-0.24, -0.34, 0.008)),  # ferrule tip on floor
        Vector((-0.18, -0.22, 0.26)),
        Vector((-0.12, -0.10, 0.50)),
        Vector((-0.09, -0.04, 0.64)),
    ]
    dark_bms.append(sweep_tube(umb_pts, [0.006, 0.028, 0.032, 0.020], nseg=10))
    # Brass ferrule + snap collar
    brass_bms.append(sweep_tube([Vector((-0.242, -0.344, 0.002)), Vector((-0.230, -0.320, 0.055))], [0.005, 0.009], nseg=8))
    brass_bms.append(sweep_tube([Vector((-0.100, -0.060, 0.60)), Vector((-0.088, -0.036, 0.65))], 0.013, nseg=8))
    # Curved walnut crook handle
    crook = [
        Vector((-0.088, -0.036, 0.645)),
        Vector((-0.066, -0.002, 0.725)),
        Vector((-0.050, 0.026, 0.768)),
        Vector((-0.010, 0.036, 0.778)),
        Vector((0.020, 0.022, 0.752)),
        Vector((0.024, 0.008, 0.715)),
    ]
    walnut_bms.append(sweep_tube(crook, 0.012, nseg=8, smooth_samples=5))

    objs.append(finalize_mesh('hall:luggage_cluster:trunk', merge_bms(cognac_bms), M['hallLeatherCognac'], root, sharp_deg=38.0))
    objs.append(finalize_mesh('hall:luggage_cluster:walnut', merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=38.0))
    objs.append(finalize_mesh('hall:luggage_cluster:brass', merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(finalize_mesh('hall:luggage_cluster:leather_dark', merge_bms(dark_bms), M['hallLeatherDark'], root, sharp_deg=38.0))

    ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 5. hall:porter_trolley

def build_porter_trolley(M):
    """1.24m wide (X) x 0.68m deep (Y) x 1.84m tall brass birdcage bellman's luggage trolley."""
    root = make_root('hall:porter_trolley')
    objs = []

    cast_bms = []
    brass_bms = []
    gilt_bms = []
    walnut_bms = []

    # 4 spoked rubber-rimmed brass-hubbed wheels (r = 0.125, center z = 0.125)
    wheel_r = 0.125
    for wx in (-0.43, 0.43):
        for wy in (-0.23, 0.23):
            xf_w = Matrix.Translation((wx, wy, wheel_r)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
            # Outer rubber tire tread (torus-like profile)
            tire_prof = [(wheel_r - 0.022, -0.018), (wheel_r, -0.016), (wheel_r + 0.002, 0.0), (wheel_r, 0.016), (wheel_r - 0.022, 0.018)]
            cast_bms.append(revolve_profile(tire_prof, nseg=18, xform=xf_w, cap_bot=False, cap_top=False))
            # Inner dark tire wall closure
            cast_bms.append(revolve_profile([(wheel_r - 0.022, -0.018), (wheel_r - 0.022, 0.018)], nseg=18, xform=xf_w, cap_bot=False, cap_top=False))
            # Brass rim, hub cap & 8 spokes
            brass_bms.append(revolve_profile([(0.028, -0.024), (0.032, 0.0), (0.028, 0.024)], nseg=10, xform=xf_w))
            for k in range(8):
                a = 2 * math.pi * k / 8
                p0 = xf_w @ Vector((0.022 * math.cos(a), 0.022 * math.sin(a), 0.0))
                p1 = xf_w @ Vector(((wheel_r - 0.020) * math.cos(a), (wheel_r - 0.020) * math.sin(a), 0.0))
                brass_bms.append(sweep_tube([p0, p1], 0.0065, nseg=4))
            # Caster fork & axle connecting solidly up into deck bottom (z = 0.24)
            brass_bms.append(sweep_tube([(wx, wy - 0.032, wheel_r), (wx, wy + 0.032, wheel_r)], 0.011, nseg=6))
            for sy_f in (-0.030, 0.030):
                brass_bms.append(sweep_tube([(wx, wy + sy_f, wheel_r), (wx, wy + sy_f, 0.235)], 0.011, nseg=5))
            brass_bms.append(bevel_box(0.088, 0.088, 0.022, bev=0.004, center=(wx, wy, 0.235)))

    # Beveled walnut chassis frame (1.20 x 0.64, z = 0.235..0.315)
    walnut_bms.append(bevel_box(1.18, 0.62, 0.082, bev=0.010, center=(0, 0, 0.276), corner_r=0.045, n_corner=2))

    # Plush burgundy carpeted platform deck (z = 0.305..0.336)
    carpet_bm = bevel_box(1.12, 0.56, 0.036, bev=0.010, center=(0, 0, 0.318), corner_r=0.036, n_corner=2)
    objs.append(finalize_mesh('hall:porter_trolley:carpet', carpet_bm, M['hallFabricBurgundy'], root, sharp_deg=45.0))

    # Tubular brass bumper rail around perimeter (1.24 x 0.68 outer bounds!)
    b_pts = rrect_pts(0.600, 0.320, 0.068, n=3)
    bumper_pts = [(x, y, 0.278) for x, y in b_pts]
    brass_bms.append(sweep_tube(bumper_pts, 0.020, nseg=8, closed=True))

    # Sweeping arched brass birdcage dome (4 corner tubes converging to z = 1.72 apex boss)
    ux, uy = 0.56, 0.28
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            # Flanged socket base on deck corner
            brass_bms.append(revolve_profile([(0.034, 0.315), (0.034, 0.345), (0.026, 0.370)], nseg=10,
                                             xform=Matrix.Translation((sx * ux, sy * uy, 0.0))))
            arch = [
                (sx * ux, sy * uy, 0.34),
                (sx * ux, sy * uy, 0.96),
                (sx * ux * 0.98, sy * uy * 0.98, 1.24),
                (sx * ux * 0.80, sy * uy * 0.82, 1.48),
                (sx * ux * 0.44, sy * uy * 0.48, 1.65),
                (0.0, 0.0, 1.725),
            ]
            brass_bms.append(sweep_tube(arch, 0.019, nseg=8, smooth_samples=3))
    # Crosswise center arched brass ribs (left & right end decorative arches + push handles)
    for sx in (-1.0, 1.0):
        # Lower luggage guard bar & waist push handle bar
        brass_bms.append(sweep_tube([(sx * ux, -uy, 0.52), (sx * ux, uy, 0.52)], 0.012, nseg=6))
        brass_bms.append(sweep_tube([(sx * ux, -uy, 0.96), (sx * ux, uy, 0.96)], 0.016, nseg=6))
        # Mid vertical center stanchion on each end
        end_st = [(sx * ux, 0.0, 0.34), (sx * ux, 0.0, 0.96), (sx * ux * 0.82, 0.0, 1.48), (0.0, 0.0, 1.725)]
        brass_bms.append(sweep_tube(end_st, 0.013, nseg=6, smooth_samples=3))
    # Straight overhead garment rail crossbar under dome (z = 1.54)
    brass_bms.append(sweep_tube([(-0.46, 0.0, 1.53), (0.46, 0.0, 1.53)], 0.012, nseg=6))
    # Central crown collar boss & gilded ball-spire finial hitting exact z = 1.84m
    brass_bms.append(revolve_profile([(0.056, 1.695), (0.068, 1.722), (0.048, 1.750)], nseg=18))
    gilt_bms.append(revolve_profile([
        (0.042, 1.748), (0.058, 1.775), (0.052, 1.805), (0.022, 1.824), (0.008, 1.840),
    ], nseg=18))

    # Richly stacked luggage resting cleanly on carpeted deck (z = 0.336)
    z_deck = 0.336
    xf_tr = Matrix.Translation((-0.14, 0.02, z_deck)) @ Matrix.Rotation(math.radians(4.0), 4, 'Z')
    cog_bms, tr_w, tr_br, tr_d = steamer_trunk_parts(xf_tr, w=0.64, d=0.42, h_body=0.34, h_lid=0.115)
    walnut_bms.extend(tr_w)
    brass_bms.extend(tr_br)
    dark_bms = list(tr_d)

    # Green leather valise standing upright beside trunk on right
    xf_val = Matrix.Translation((0.33, -0.02, z_deck)) @ Matrix.Rotation(math.radians(82.0), 4, 'Z') @ Matrix.Rotation(math.radians(5.0), 4, 'X')
    val_bm, v_d, v_br = suitcase_parts(xf_val, w=0.46, d=0.15, h=0.35)
    dark_bms.extend(v_d)
    brass_bms.extend(v_br)
    objs.append(finalize_mesh('hall:porter_trolley:valise', val_bm, M['hallLeatherGreen'], root, sharp_deg=38.0))

    # Cream round hatbox stacked atop steamer trunk lid
    xf_hb = xf_tr @ Matrix.Translation((-0.04, 0.0, 0.455)) @ Matrix.Rotation(math.radians(-18.0), 4, 'Z')
    hb_b, hb_br, hb_d = hatbox_parts(xf_hb, r=0.155, h=0.205)
    brass_bms.extend(hb_br)
    dark_bms.extend(hb_d)
    objs.append(finalize_mesh('hall:porter_trolley:hatbox', merge_bms(hb_b), M['hallFabricCream'], root, sharp_deg=42.0))

    # Compact dark leather satchel standing neatly clear in front of steamer trunk (zero clipping!)
    xf_sat = Matrix.Translation((-0.02, -0.252, z_deck)) @ Matrix.Rotation(math.radians(-8.0), 4, 'Z') @ Matrix.Rotation(math.radians(-5.0), 4, 'X')
    sat_bm, s_d, s_br = suitcase_parts(xf_sat, w=0.32, d=0.075, h=0.23)
    dark_bms.append(sat_bm)
    dark_bms.extend(s_d)
    brass_bms.extend(s_br)

    objs.append(finalize_mesh('hall:porter_trolley:cast_iron', merge_bms(cast_bms), M['hallCastIron'], root, sharp_deg=40.0))
    objs.append(finalize_mesh('hall:porter_trolley:walnut', merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=36.0))
    objs.append(finalize_mesh('hall:porter_trolley:brass', merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=36.0))
    objs.append(finalize_mesh('hall:porter_trolley:gilt', merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=36.0))
    objs.append(finalize_mesh('hall:porter_trolley:trunk', merge_bms(cog_bms), M['hallLeatherCognac'], root, sharp_deg=38.0))
    objs.append(finalize_mesh('hall:porter_trolley:leather_dark', merge_bms(dark_bms), M['hallLeatherDark'], root, sharp_deg=38.0))

    ground_root(root, 0.0)
    return root, objs


# ------------------------------------------------------------------ 6. hall:cafe_terrace

def build_bistro_table(x, y, variant, M_bms):
    """Circular cream-marble bistro table (h = 0.74m, r = 0.44m) + full tabletop dressing.
    Returns exact local (x, y, z) coordinates of the espresso cup top for rising steam."""
    cast_bms, brass_bms, cream_bms, opal_bms, bulb_bms, porc_bms, glass_bms, news_bms = M_bms

    # Ornate cast-iron tripod pedestal base
    cast_bms.append(revolve_profile([
        (0.068, 0.095), (0.072, 0.135), (0.056, 0.210), (0.044, 0.410),
        (0.054, 0.445), (0.042, 0.480), (0.038, 0.680), (0.090, 0.708),
    ], nseg=10, xform=Matrix.Translation((x, y, 0.0))))
    for k in range(3):
        a = math.radians(30 + 120 * k + variant * 25)
        ca, sa = math.cos(a), math.sin(a)
        leg = [
            Vector((x + 0.042 * ca, y + 0.042 * sa, 0.22)),
            Vector((x + 0.145 * ca, y + 0.145 * sa, 0.165)),
            Vector((x + 0.255 * ca, y + 0.255 * sa, 0.070)),
            Vector((x + 0.295 * ca, y + 0.295 * sa, 0.012)),
        ]
        cast_bms.append(sweep_tube(leg, [0.022, 0.020, 0.018, 0.022], nseg=6, smooth_samples=2))

    # Circular beveled cream-marble tabletop (top exactly z = 0.74m, r = 0.44m) + brass rim
    z_top = 0.740
    cream_bms.append(revolve_profile([
        (0.425, z_top - 0.030), (0.436, z_top - 0.024), (0.436, z_top - 0.004), (0.430, z_top),
    ], nseg=22, xform=Matrix.Translation((x, y, 0.0))))
    brass_bms.append(revolve_profile([
        (0.436, z_top - 0.029), (0.444, z_top - 0.024), (0.444, z_top - 0.004), (0.436, z_top - 0.001),
    ], nseg=22, xform=Matrix.Translation((x, y, 0.0)), cap_bot=False, cap_top=False))

    # Miniature glowing brass-and-opal table lamp (rear-outer corner)
    lx = x + (-0.08 if variant == 0 else 0.09)
    ly = y + 0.16
    brass_bms.append(revolve_profile([
        (0.056, z_top), (0.052, z_top + 0.014), (0.018, z_top + 0.032),
        (0.014, z_top + 0.145), (0.026, z_top + 0.165),
    ], nseg=10, xform=Matrix.Translation((lx, ly, 0.0))))
    opal_bms.append(revolve_profile([
        (0.078, z_top + 0.165), (0.068, z_top + 0.215), (0.044, z_top + 0.242), (0.016, z_top + 0.250),
    ], nseg=18, xform=Matrix.Translation((lx, ly, 0.0))))
    bulb_bms.append(uv_sphere_bm(0.020, seg=5, rings=3, center=(lx, ly, z_top + 0.195)))
    brass_bms.append(uv_sphere_bm(0.012, seg=6, rings=4, center=(lx, ly, z_top + 0.255)))

    # Bone-china espresso cup on saucer
    cx = x + (0.16 if variant == 0 else -0.15)
    cy = y - 0.10
    porc_bms.append(revolve_profile([
        (0.032, z_top), (0.064, z_top + 0.012), (0.066, z_top + 0.016), (0.028, z_top + 0.008),
    ], nseg=12, xform=Matrix.Translation((cx, cy, 0.0))))
    porc_bms.append(revolve_profile([
        (0.020, z_top + 0.008), (0.028, z_top + 0.022), (0.033, z_top + 0.062), (0.035, z_top + 0.068), (0.030, z_top + 0.068),
    ], nseg=12, xform=Matrix.Translation((cx, cy, 0.0))))
    # Tiny cup loop handle
    porc_bms.append(sweep_tube([
        (cx + 0.030, cy, z_top + 0.056),
        (cx + 0.049, cy, z_top + 0.052),
        (cx + 0.049, cy, z_top + 0.028),
        (cx + 0.028, cy, z_top + 0.024),
    ], 0.0045, nseg=4))
    cup_top = (cx, cy, z_top + 0.068)

    # Small glass pastry cloche on porcelain pedestal plate
    px = x + (-0.21 if variant == 0 else 0.19)
    py = y - 0.03
    porc_bms.append(revolve_profile([
        (0.044, z_top), (0.032, z_top + 0.012), (0.095, z_top + 0.024), (0.098, z_top + 0.029),
    ], nseg=12, xform=Matrix.Translation((px, py, 0.0))))
    glass_bms.append(revolve_profile([
        (0.082, z_top + 0.028), (0.082, z_top + 0.082), (0.068, z_top + 0.125), (0.032, z_top + 0.150), (0.008, z_top + 0.156),
    ], nseg=16, xform=Matrix.Translation((px, py, 0.0))))
    brass_bms.append(uv_sphere_bm(0.012, seg=6, rings=4, center=(px, py, z_top + 0.168)))

    # Folded broadsheet newspaper resting casually on tabletop front edge
    nx = x + (-0.02 if variant == 0 else 0.03)
    ny = y - 0.24
    rot_n = math.radians(14.0 if variant == 0 else -18.0)
    xf_n = Matrix.Translation((nx, ny, z_top + 0.001)) @ Matrix.Rotation(rot_n, 4, 'Z')
    news_bms.append(folded_newspaper_bm(w=0.25, d=0.18, arch_h=0.005, curl=0.003, xform=xf_n, thickness=0.004))

    return cup_top


def build_bentwood_chair(x, y, rot_deg, walnut_bms, oxblood_bms):
    """Graceful Viennese Thonet No. 14 curved bentwood café chair resting at z = 0."""
    xf = Matrix.Translation((x, y, 0.0)) @ Matrix.Rotation(math.radians(rot_deg), 4, 'Z')
    z_seat = 0.450
    r_seat = 0.205

    # Circular bentwood seat frame ring
    ring_pts = [xf @ Vector((r_seat * math.cos(2 * math.pi * k / 14), r_seat * math.sin(2 * math.pi * k / 14), z_seat)) for k in range(14)]
    walnut_bms.append(sweep_tube(ring_pts, 0.015, nseg=5, closed=True))

    # Plush crowned oxblood leather seat cushion
    seat_bm = revolve_profile([
        (0.005, z_seat + 0.024), (0.095, z_seat + 0.022), (0.168, z_seat + 0.016),
        (0.194, z_seat + 0.006), (0.194, z_seat - 0.008), (0.005, z_seat - 0.008),
    ], nseg=12, xform=xf)
    oxblood_bms.append(seat_bm)

    # 4 gracefully splayed curved tapered bentwood legs (leaner samples to spend tris on the iconic arches!)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            top = Vector((sx * 0.140, sy * 0.140, z_seat - 0.008))
            mid = Vector((sx * 0.165, sy * 0.172, 0.22))
            foot = Vector((sx * 0.202, sy * 0.214, 0.008))
            walnut_bms.append(sweep_tube([xf @ top, xf @ mid, xf @ foot], [0.015, 0.013, 0.010], nseg=4, smooth_samples=1))

    # Characteristic circular bentwood stretcher hoop joining legs at z = 0.18
    str_pts = [xf @ Vector((0.172 * math.cos(2 * math.pi * k / 12), 0.180 * math.sin(2 * math.pi * k / 12), 0.18)) for k in range(12)]
    walnut_bms.append(sweep_tube(str_pts, 0.0095, nseg=4, closed=True))

    # Silky-smooth outer hairpin arched backrest (extra points across the tight upper arc!)
    outer_pts = [
        xf @ Vector((-0.142, 0.145, z_seat - 0.008)),
        xf @ Vector((-0.168, 0.195, 0.65)),
        xf @ Vector((-0.156, 0.224, 0.78)),
        xf @ Vector((-0.120, 0.236, 0.840)),
        xf @ Vector((-0.066, 0.244, 0.871)),
        xf @ Vector((0.0, 0.246, 0.880)),
        xf @ Vector((0.066, 0.244, 0.871)),
        xf @ Vector((0.120, 0.236, 0.840)),
        xf @ Vector((0.156, 0.224, 0.78)),
        xf @ Vector((0.168, 0.195, 0.65)),
        xf @ Vector((0.142, 0.145, z_seat - 0.008)),
    ]
    walnut_bms.append(sweep_tube(outer_pts, 0.014, nseg=5, smooth_samples=2))

    # Silky-smooth inner classic Thonet loop arch
    inner_pts = [
        xf @ Vector((-0.095, 0.165, z_seat + 0.008)),
        xf @ Vector((-0.106, 0.205, 0.62)),
        xf @ Vector((-0.096, 0.221, 0.725)),
        xf @ Vector((-0.072, 0.229, 0.774)),
        xf @ Vector((-0.038, 0.234, 0.798)),
        xf @ Vector((0.0, 0.236, 0.805)),
        xf @ Vector((0.038, 0.234, 0.798)),
        xf @ Vector((0.072, 0.229, 0.774)),
        xf @ Vector((0.096, 0.221, 0.725)),
        xf @ Vector((0.106, 0.205, 0.62)),
        xf @ Vector((0.095, 0.165, z_seat + 0.008)),
    ]
    walnut_bms.append(sweep_tube(inner_pts, 0.011, nseg=5, smooth_samples=2))


def build_cafe_terrace(M):
    """6.6m wide x 1.55m deep Parisian/Viennese sunlit café terrace vignette."""
    root = make_root('hall:cafe_terrace')
    objs = []

    verde_bms = []
    brass_bms = []
    gilt_bms = []
    glass_bms = []
    cast_bms = []
    cream_bms = []
    opal_bms = []
    bulb_bms = []
    porc_bms = []
    news_bms = []
    walnut_bms = []
    oxblood_bms = []
    burgundy_bms = []
    dark_bms = []

    # ---- Low sculpted brass & beveled-glass balustrade enclosure (h = 0.88m, exact 6.60m x 1.55m bounds) ----
    # Front line y = -0.685 with generous 1.50m central entry opening x in [-0.75, +0.75]
    main_posts = [
        (-3.21, -0.685), (-0.75, -0.685), (0.75, -0.685), (3.21, -0.685),
        (-3.21, 0.685), (3.21, 0.685),
    ]
    mid_posts = [(-1.98, -0.685), (1.98, -0.685)]

    for px, py in main_posts:
        # Verde-marble plinth block under corner/entry post
        verde_bms.append(stepped_box([
            (0.18, 0.18, 0.000), (0.18, 0.18, 0.125), (0.15, 0.15, 0.160),
        ], center=(px, py)))
        # Turned brass balustrade post rising to 0.88m + gilded ball finial
        brass_bms.append(revolve_profile([
            (0.056, 0.158), (0.060, 0.185), (0.036, 0.215), (0.028, 0.500),
            (0.042, 0.525), (0.028, 0.550), (0.026, 0.790), (0.046, 0.818), (0.036, 0.840),
        ], nseg=10, xform=Matrix.Translation((px, py, 0.0))))
        gilt_bms.append(uv_sphere_bm(0.036, seg=8, rings=5, zscale=1.08, center=(px, py, 0.868)))

    for px, py in mid_posts:
        verde_bms.append(stepped_box([(0.13, 0.13, 0.000), (0.13, 0.13, 0.135)], center=(px, py)))
        brass_bms.append(revolve_profile([
            (0.038, 0.132), (0.024, 0.180), (0.022, 0.800), (0.034, 0.825),
        ], nseg=10, xform=Matrix.Translation((px, py, 0.0))))

    # Balustrade bays: (p0, p1)
    bays = [
        ((-3.21, -0.685), (-1.98, -0.685)),
        ((-1.98, -0.685), (-0.75, -0.685)),
        ((0.75, -0.685), (1.98, -0.685)),
        ((1.98, -0.685), (3.21, -0.685)),
        ((-3.21, -0.685), (-3.21, 0.685)),
        ((3.21, -0.685), (3.21, 0.685)),
    ]
    for p0, p1 in bays:
        v0, v1 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
        dvec = v1 - v0
        L = dvec.length
        mid = (v0 + v1) * 0.5
        ang = math.atan2(dvec.y, dvec.x)
        xf_b = Matrix.Translation((mid.x, mid.y, 0.0)) @ Matrix.Rotation(ang, 4, 'Z')
        # Low verde-marble curb
        verde_bms.append(bevel_box(L, 0.11, 0.095, bev=0.006, center=(0, 0, 0.0475), xform=xf_b))
        # Lower brass channel & top brass handrail
        brass_bms.append(bevel_box(L, 0.048, 0.034, bev=0.005, center=(0, 0, 0.195), xform=xf_b))
        brass_bms.append(bevel_box(L, 0.064, 0.042, bev=0.008, center=(0, 0, 0.818), xform=xf_b))
        # Thin beveled glass wind-screen panel (explicit flat-shaded planar faces -> zero lens bowing!)
        gp_bm = bevel_box(L - 0.10, 0.012, 0.59, bev=0.002, center=(0, 0, 0.505), xform=xf_b)
        for gf in gp_bm.faces:
            gf.smooth = False
        glass_bms.append(gp_bm)

    # ---- Two circular cream-marble bistro tables + full dressings ----
    m_bms = (cast_bms, brass_bms, cream_bms, opal_bms, bulb_bms, porc_bms, glass_bms, news_bms)
    cup1 = build_bistro_table(-1.80, -0.10, 0, m_bms)
    cup2 = build_bistro_table(1.80, -0.10, 1, m_bms)

    # ---- Four curved bentwood café chairs (one pushed back & angled ~28 deg!) ----
    # Note: chair front faces local -Y; rotate so local -Y points toward its table
    build_bentwood_chair(-2.42, -0.04, -84.0, walnut_bms, oxblood_bms)   # Left of west table, facing +X
    build_bentwood_chair(-1.08, -0.26, 62.0, walnut_bms, oxblood_bms)    # Right of west table, pushed back & angled ~28 deg!
    build_bentwood_chair(1.18, -0.06, -96.0, walnut_bms, oxblood_bms)    # Left of east table, facing +X
    build_bentwood_chair(2.40, -0.04, 82.0, walnut_bms, oxblood_bms)     # Right of east table, facing -X

    # ---- Tall sculpted brass coat tree (x = +2.85, y = +0.25, h = 1.85m) ----
    tx, ty = 2.85, 0.25
    verde_bms.append(revolve_profile([(0.23, 0.000), (0.23, 0.045), (0.19, 0.072)], nseg=14, xform=Matrix.Translation((tx, ty, 0.0))))
    brass_bms.append(revolve_profile([
        (0.088, 0.068), (0.095, 0.092), (0.056, 0.140), (0.040, 0.220),
        (0.030, 0.560), (0.048, 0.580), (0.028, 0.600),
        (0.024, 1.540), (0.040, 1.565), (0.024, 1.595), (0.020, 1.750), (0.034, 1.775),
    ], nseg=10, xform=Matrix.Translation((tx, ty, 0.0))))
    gilt_bms.append(revolve_profile([
        (0.028, 1.772), (0.042, 1.800), (0.026, 1.832), (0.008, 1.850),
    ], nseg=10, xform=Matrix.Translation((tx, ty, 0.0))))
    # 3 scrolled tripod feet on base
    for k in range(3):
        a = math.radians(20 + 120 * k)
        ca, sa = math.cos(a), math.sin(a)
        brass_bms.append(sweep_tube([
            (tx + 0.04 * ca, ty + 0.04 * sa, 0.22),
            (tx + 0.14 * ca, ty + 0.14 * sa, 0.14),
            (tx + 0.20 * ca, ty + 0.20 * sa, 0.07),
        ], 0.015, nseg=5, smooth_samples=2))
    # Lower umbrella ring
    umb_ring = [(tx + 0.145 * math.cos(2 * math.pi * k / 12), ty + 0.145 * math.sin(2 * math.pi * k / 12), 0.58) for k in range(12)]
    brass_bms.append(sweep_tube(umb_ring, 0.009, nseg=5, closed=True))
    # 4 upper double-scroll coat hooks
    for k in range(4):
        a = math.radians(35 + 90 * k)
        ca, sa = math.cos(a), math.sin(a)
        hook_pts = [
            (tx + 0.02 * ca, ty + 0.02 * sa, 1.56),
            (tx + 0.09 * ca, ty + 0.09 * sa, 1.60),
            (tx + 0.14 * ca, ty + 0.14 * sa, 1.69),
            (tx + 0.115 * ca, ty + 0.115 * sa, 1.72),
        ]
        brass_bms.append(sweep_tube(hook_pts, [0.009, 0.008, 0.007, 0.010], nseg=5, smooth_samples=2))

    # Tailored draped burgundy wool overcoat hanging naturally from rear-left hook (soft sloped shoulders, pleated flare, tapered sleeves)
    coat_bm = bmesh.new()
    hx, hy = tx - 0.102, ty + 0.068
    c_rings = []
    nz_c, ns_c = 8, 12
    for i in range(nz_c):
        t = i / (nz_c - 1)  # 0=collar loop on hook, 1=draped pleated hem
        z_nom = 1.65 - t * 0.89
        # Natural gravity drape: pinched collar -> gently sloping wool shoulders -> slight waist tuck -> soft A-line pleated flare
        shoulder = smoothstep(0.0, 0.34, t)
        flare = 0.048 * (t ** 1.6)
        waist = -0.016 * math.sin(math.pi * smoothstep(0.18, 0.72, t))
        rx = 0.022 + 0.108 * shoulder + flare + waist
        ry = 0.020 + 0.056 * shoulder + flare * 0.65
        row = []
        for j in range(ns_c):
            a = 2 * math.pi * j / ns_c
            # Deeper cascading wool drapery folds growing smoothly downward toward the hem
            pleat = (0.022 * math.sin(3 * a + t * 0.7) + 0.013 * math.cos(5 * a - t * 0.9)) * (t ** 1.15)
            hem_wave = (0.036 * math.sin(2 * a + 0.4) + 0.018 * math.cos(4 * a)) * (t ** 2.6)
            px = hx - 0.024 * (t ** 1.2) + (rx + pleat) * math.cos(a)
            py = hy + 0.022 * (t ** 1.2) + (ry + pleat * 0.85) * math.sin(a)
            row.append(Vector((px, py, z_nom + hem_wave)))
        c_rings.append(row)
    loft_rings(coat_bm, c_rings, cap_bot=True, cap_top=True)
    burgundy_bms.append(coat_bm)
    # Soft tapered wool sleeves tucked seamlessly into the sloped shoulders and curving gently forward/inward
    for side in (-1.0, 1.0):
        sl_pts = [
            Vector((hx + side * 0.095, hy + 0.008, 1.47)),
            Vector((hx + side * 0.148, hy + 0.012, 1.32)),
            Vector((hx + side * 0.152, hy - 0.004, 1.12)),
            Vector((hx + side * 0.132, hy - 0.018, 0.92)),
        ]
        burgundy_bms.append(sweep_tube(sl_pts, [0.044, 0.040, 0.034, 0.027], nseg=6, smooth_samples=2))

    # Classic dark fedora hat tilted playfully on upper front-right hook
    xf_hat = Matrix.Translation((tx + 0.11, ty - 0.075, 1.71)) @ Matrix.Rotation(math.radians(-26.0), 4, 'Y') @ Matrix.Rotation(math.radians(22.0), 4, 'X')
    hat_bm = revolve_profile([
        (0.145, -0.004), (0.148, 0.002), (0.118, 0.006), (0.088, 0.002),
        (0.084, 0.072), (0.074, 0.106), (0.048, 0.112), (0.012, 0.098),
    ], nseg=18, xform=xf_hat)
    dark_bms.append(hat_bm)

    objs.append(finalize_mesh('hall:cafe_terrace:verde', merge_bms(verde_bms), M['hallVerde'], root, sharp_deg=40.0))
    objs.append(finalize_mesh('hall:cafe_terrace:brass', merge_bms(brass_bms), M['hallBrass'], root, sharp_deg=38.0))
    objs.append(finalize_mesh('hall:cafe_terrace:gilt', merge_bms(gilt_bms), M['hallGilt'], root, sharp_deg=38.0))
    objs.append(finalize_mesh('hall:cafe_terrace:glass', merge_bms(glass_bms), M['hallGlass'], root, sharp_deg=32.0))
    objs.append(finalize_mesh('hall:cafe_terrace:cast_iron', merge_bms(cast_bms), M['hallCastIron'], root, sharp_deg=38.0))
    objs.append(finalize_mesh('hall:cafe_terrace:marble_cream', merge_bms(cream_bms), M['hallCream'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('hall:cafe_terrace:opal', merge_bms(opal_bms), M['hallOpal'], root, sharp_deg=55.0))
    objs.append(finalize_mesh('hall:cafe_terrace:bulb', merge_bms(bulb_bms), M['hallBulb'], root, sharp_deg=60.0))
    objs.append(finalize_mesh('hall:cafe_terrace:porcelain', merge_bms(porc_bms), M['hallPorcelain'], root, sharp_deg=45.0))
    objs.append(finalize_mesh('hall:cafe_terrace:newspapers', merge_bms(news_bms), M['hallPaperNews'], root, sharp_deg=60.0, auto_uv=False))
    objs.append(finalize_mesh('hall:cafe_terrace:walnut', merge_bms(walnut_bms), M['hallWalnut'], root, sharp_deg=42.0))
    objs.append(finalize_mesh('hall:cafe_terrace:seat_pads', merge_bms(oxblood_bms), M['hallLeatherOxblood'], root, sharp_deg=48.0))
    objs.append(finalize_mesh('hall:cafe_terrace:coat', merge_bms(burgundy_bms), M['hallFabricBurgundy'], root, sharp_deg=55.0))
    objs.append(finalize_mesh('hall:cafe_terrace:fedora', merge_bms(dark_bms), M['hallLeatherDark'], root, sharp_deg=48.0))

    ground_root(root, 0.0)
    return root, objs, (cup1, cup2)


# ------------------------------------------------------------------ Cycles visual QA previews

def render_previews(parts, preview_dir, samples=48):
    os.makedirs(preview_dir, exist_ok=True)
    all_roots = [r for r, _ in parts.values()]

    def show_only(target_roots):
        for r in all_roots:
            vis = r in target_roots
            r.hide_render = not vis
            for ch in r.children:
                ch.hide_render = not vis

    C.setup_cycles(samples=samples, w=1100, h=820)
    # Use CPU Cycles on headless macOS to avoid Blender 5.2 Metal shader-cache NSURL crash
    bpy.context.scene.cycles.device = 'CPU'
    C.set_world((0.28, 0.24, 0.20), strength=0.75)
    cyc = C.add_cyclorama(color=(0.48, 0.44, 0.39), back=7.5, radius=4.5, width=40.0, height=18.0, front=24.0, rough=0.82)
    C.add_area('key', (4.8, -6.5, 5.8), (0.0, 0.0, 1.0), 4.0, 1450.0, color=(1.0, 0.90, 0.76))
    C.add_area('fill', (-5.0, -4.5, 3.6), (0.0, 0.0, 0.9), 4.5, 520.0, color=(0.76, 0.85, 1.0))
    C.add_area('rim', (-1.5, 6.0, 4.8), (0.0, 0.0, 1.2), 3.6, 820.0, color=(1.0, 0.86, 0.66))

    shots = [
        ('vignettes_totem_lectern_telescope', [parts['hall:directory_totem'][0], parts['hall:timetable_lectern'][0], parts['hall:telescope'][0]],
         [(parts['hall:directory_totem'][0], -1.18), (parts['hall:timetable_lectern'][0], 0.05), (parts['hall:telescope'][0], 1.18)],
         (0.6, -6.5, 2.05), (0.0, 0.0, 1.55), 40.0),
        ('vignettes_luggage_trolley', [parts['hall:luggage_cluster'][0], parts['hall:porter_trolley'][0]],
         [(parts['hall:luggage_cluster'][0], -0.95), (parts['hall:porter_trolley'][0], 0.85)],
         (1.4, -4.1, 1.55), (-0.05, 0.0, 0.78), 44.0),
        ('vignettes_cafe_terrace', [parts['hall:cafe_terrace'][0]],
         [(parts['hall:cafe_terrace'][0], 0.0)],
         (1.2, -7.8, 2.35), (0.15, 0.0, 0.82), 34.0),
        ('vignettes_cafe_closeup', [parts['hall:cafe_terrace'][0]],
         [(parts['hall:cafe_terrace'][0], 0.0)],
         (-0.65, -2.55, 1.32), (-1.75, -0.08, 0.76), 48.0),
    ]

    saved_locs = {r: r.location.copy() for r in all_roots}
    cam = C.add_camera((0, -5, 2), (0, 0, 1), 42.0)
    for fname, targets, placements, cloc, ctgt, lens in shots:
        show_only(targets)
        for r, ox in placements:
            r.location = Vector((ox, 0.0, 0.0))
        bpy.context.view_layer.update()
        cam.location = Vector(cloc)
        cam.data.lens = lens
        C.look_at(cam, ctgt)
        out_png = os.path.join(preview_dir, f'{fname}.png')
        C.render_still(out_png)

    # Restore exact origin positions & visibility
    for r, loc in saved_locs.items():
        r.location = loc
    show_only(all_roots)
    cyc.hide_render = True
    bpy.context.view_layer.update()


# ------------------------------------------------------------------ main

def main():
    out = C.arg_value('--out', os.path.normpath(os.path.join(SCRIPT_DIR, '..', '..', '..', '..', 'public', 'hall')))
    out = os.path.abspath(out)
    os.makedirs(out, exist_ok=True)
    preview_dir = C.arg_value('--preview-dir', None)
    samples = int(C.arg_value('--samples', '48'))

    C.reset_scene()
    M = materials()

    t_root, t_objs = build_directory_totem(M)
    l_root, l_objs = build_timetable_lectern(M)
    sc_root, sc_objs = build_telescope(M)
    lg_root, lg_objs = build_luggage_cluster(M)
    tr_root, tr_objs = build_porter_trolley(M)
    cf_root, cf_objs, cups = build_cafe_terrace(M)

    parts = {
        'hall:directory_totem': (t_root, t_objs),
        'hall:timetable_lectern': (l_root, l_objs),
        'hall:telescope': (sc_root, sc_objs),
        'hall:luggage_cluster': (lg_root, lg_objs),
        'hall:porter_trolley': (tr_root, tr_objs),
        'hall:cafe_terrace': (cf_root, cf_objs),
    }

    allobjs = []
    for name, (root, objs) in parts.items():
        C.report_tris(name, objs, TRI_LIMITS[name])
        mn, mx = bbox_world(root)
        C.log(f'BBOX {name} min=({mn.x:.3f}, {mn.y:.3f}, {mn.z:.3f}) max=({mx.x:.3f}, {mx.y:.3f}, {mx.z:.3f}) '
              f'size=({mx.x - mn.x:.3f} x {mx.y - mn.y:.3f} x {mx.z - mn.z:.3f})')
        allobjs += [root] + objs

    for i, c in enumerate(cups):
        # Also print glTF +Y-up coordinates (x, z, -y) for Three.js steam wisps
        C.log(f'CAFE_CUP_{i + 1} blender=({c[0]:.4f}, {c[1]:.4f}, {c[2]:.4f}) gltf=({c[0]:.4f}, {c[2]:.4f}, {-c[1]:.4f})')

    glb = os.path.join(out, 'vignettes.glb')
    C.remove_outputs(out, ['vignettes.glb'])
    C.export_glb(glb, allobjs, vertex_colors=False, images=False)
    if not os.path.isfile(glb):
        raise SystemExit('vignettes.glb missing')

    if preview_dir:
        render_previews(parts, os.path.abspath(preview_dir), samples=samples)

    C.log('vignettes done')


if __name__ == '__main__':
    main()
