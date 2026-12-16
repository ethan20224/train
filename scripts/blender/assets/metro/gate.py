"""Threshold v2 gate family: speed-gate cabinet, glass leaf (standard + wide) and wayfinding totem.

Blender -b --factory-startup --python scripts/blender/assets/metro/gate.py -- --out build/metro/assets
Objects (all at their own origin, Blender Z up, exported +Y up):
  gate:cabinet       footprint centre at floor level, +X = pass direction (unpaid -> paid), length along X
    :body (metroSteelBrushed) :plinth (metroGlassBlack) :deck (metroGlassBlack) :led (metroEmit) :ring (metroEmit)
  gate:leaf / gate:leaf_wide   origin on the hinge axis at the leaf bottom, extends along glTF +Z (Blender -Y) across the lane when closed, plan bows toward glTF +X
    :glass (metroGlassClear) :spine (metroSteelSatin, polished)
  gate:totem         footprint centre at floor level, faces on +-Y (recessed canvas planes), width along X
    :body (metroSteelBrushed) :plinth (metroGlassBlack)
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as C  # noqa: E402
import metro_kit as K  # noqa: E402

# ---- values mirrored from src/layoutMetro.ts (SPEED_GATES, TICKET_HALL.totem); edit there first, then here ----
SPEED_GATES = dict(laneClear=0.9, wideLaneClear=1.2, cabinetLength=1.6, cabinetThickness=0.2, cabinetHeight=1.0,
                   plinthH=0.06, leafHeight=1.35, leafThickness=0.01)
TOTEM = dict(height=2.4, width=0.56, depth=0.12, faceWidth=0.46, faceY0=1.1, faceY1=2.3)   # TICKET_HALL.totem
# ---- design values from the Task 4 brief / this model ----
G = dict(
    end_thick=0.17,            # plan: 0.2 at the centre, 0.17 at the ends, full half-round ends
    plinth_inset=0.03,         # 30 mm shadow gap (the runtime's 0.02 plinthGap is superseded by the brief)
    bevel=0.003,               # steel edge radius (3 segments)
    taper=0.014,               # lower body tucks in by this much toward the plinth (floating blade)
    deck_inset=0.008, deck_t=0.012, deck_drop=0.02,   # black-glass deck: 8 mm inset, 12 mm, 20 mm slope toward the unpaid end
    led_below_top=0.06, led_slot=0.0064, led_depth=0.005,
    ring_d=0.110, ring_x=-0.52, ring_w=0.0080,
    hinge_off=0.02, leaf_gap=0.005,                  # fareLine.ts: hinge 20 mm in front of the face, 12 mm clear at the lane centre
    leaf_R=1.8,                # plan arc radius of the leaf (chord bulge ~12 mm standard)
    spine_d=0.025,
)
TRI_LIMITS = {'gate:cabinet': 6000, 'gate:leaf': 500, 'gate:leaf_wide': 500, 'gate:totem': 3000}


# ------------------------------------------------------------------ outline + loft

class St:
    __slots__ = ('x', 'y', 'nx', 'ny', 'side')

    def __init__(self, x, y, nx, ny, side=None):
        self.x, self.y, self.nx, self.ny, self.side = x, y, nx, ny, side


def blade(L, tc, te, rc, side_xs, n_arc=8):
    """CCW outline stations of a blade plan: length L, thickness tc at the centre / te at the ends, end corner radius rc
    (rc = te/2 gives full half-rounds). side_xs: positive |x| of extra side stations between 0 and L/2 - rc."""
    xs = L / 2 - rc
    hy = te / 2

    def h(x):
        u = min(abs(x) / xs, 1.0)
        return hy + (tc - te) / 2 * (1 - u * u) ** 1.5

    def dh(x):
        u = min(abs(x) / xs, 1.0)
        return -(tc - te) / 2 * 3 * u * math.sqrt(max(1 - u * u, 0)) / xs * (1 if x >= 0 else -1)

    xl = [xs] + list(side_xs) + [0.0] + [-v for v in reversed(side_xs)] + [-xs]
    out = []

    def side_pt(x, sgn):
        m = dh(x)
        n = math.hypot(m, 1)
        out.append(St(x, sgn * h(x), -m / n, sgn / n, side=sgn))

    def arc(cx, cy, a0, a1, incl0, incl1):
        for k in range(n_arc + 1):
            if (k == 0 and not incl0) or (k == n_arc and not incl1):
                continue
            a = math.radians(a0 + (a1 - a0) * k / n_arc)
            out.append(St(cx + rc * math.cos(a), cy + rc * math.sin(a), math.cos(a), math.sin(a)))

    flat = hy - rc > 1e-6
    for x in xl:
        side_pt(x, 1)
    arc(-xs, hy - rc, 90, 180, False, True)
    arc(-xs, -(hy - rc), 180, 270, flat, False)
    for x in reversed(xl):
        side_pt(x, -1)
    arc(xs, -(hy - rc), 270, 360, False, True)
    arc(xs, hy - rc, 0, 90, flat, False)
    return out


def loft(st, rings, gfun=None, D=0.0, cap_bot=True, cap_top=True, bm=None):
    """Lofts `rings` [(z, d, gfrac)] through outline stations inset by d (+ gfrac * D * gfun(station) for grooves).
    Returns (bm, cap faces)."""
    bm = bm or bmesh.new()
    rows = []
    for (z, d, gf) in rings:
        row = []
        for s in st:
            dd = d + (gf * D * gfun(s) if gf else 0.0)
            row.append(bm.verts.new((s.x - dd * s.nx, s.y - dd * s.ny, z)))
        rows.append(row)
    n = len(st)
    for i in range(len(rows) - 1):
        for j in range(n):
            k = (j + 1) % n
            bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
    caps = []
    if cap_bot:
        caps.append(bm.faces.new(rows[0]))
    if cap_top:
        caps.append(bm.faces.new(rows[-1]))
    return bm, caps


def clean(bm, dist=1e-6):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()


def bevel_arc(r, d0, z0, up=True, steps=(0, 30, 60, 90), inward=True):
    """Rings of a quarter-round edge. up=True: top edge, wall (d0, z0 - r) rolling to the top face at (d0 + r, z0).
    up=False: bottom edge: top-face-side first: (d0 + r, z0) .. (d0, z0 + r)."""
    pts = []
    for a in steps:
        ar = math.radians(a)
        if up:
            pts.append((z0 - r + r * math.sin(ar), d0 + r * (1 - math.cos(ar)), 0))
        else:
            pts.append((z0 + r * (1 - math.cos(ar)), d0 + r * (1 - math.sin(ar)), 0))
    return pts


def finish(bm, axes=((0, 0, 1),), min_area=2e-5, angle=math.radians(40), flat_fn=None):
    """Smooth-shade everything; sharpen edges between big axis-flat faces and curved ones, and creases above `angle`."""
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    ax = [Vector(a) for a in axes]

    def flat(f):
        if flat_fn:
            return flat_fn(f)
        return f.calc_area() > min_area and any(abs(f.normal.dot(a)) > 0.998 for a in ax)

    for e in bm.edges:
        fs = e.link_faces
        if len(fs) != 2:
            continue
        a = e.calc_face_angle(0.0)
        # big faces keep their own shading (no tilted vertex normals smeared across a long quad)
        if flat(fs[0]) != flat(fs[1]) or a > angle or (a > math.radians(9) and max(fs[0].calc_area(), fs[1].calc_area()) > 2.5e-4 and abs(e.verts[0].co.z - e.verts[1].co.z) < 0.25 * e.calc_length()):
            e.smooth = False


def new_obj(name, bm, mat, parent, axes=((0, 0, 1),), do_finish=True, min_area=2e-5, flat_fn=None):
    if do_finish:
        finish(bm, axes, min_area, flat_fn=flat_fn)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    o['mat'] = mat['mat']
    C.link(o, parent)
    return o


def bm_of(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    return bm


def temp_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    C.link(o)
    return o


def drop_temp(*objs):
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)


def root_empty(name):
    r = bpy.data.objects.new(name, None)
    r.empty_display_type = 'PLAIN_AXES'
    C.link(r)
    return r


# ------------------------------------------------------------------ materials

def materials():
    pol = K.satin_steel('gatePolished')           # polished hinge steel: same runtime tag (metroSteelSatin), mirror finish in the preview
    b = next(n for n in pol.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 0.06
    for n in pol.node_tree.nodes:
        if n.type == 'BUMP':
            n.inputs['Strength'].default_value = 0.0
    return dict(
        brushed=K.brushed_steel(), polished=pol, black=K.black_glass(), plinth=K.black_glass('gatePlinth'),
        clear=K.clear_glass(), emit=K.emitter('gateEmit', (1.0, 0.70, 0.40), 7.0)   # ~3500 K warm white,
    )


# ------------------------------------------------------------------ cabinet

def shear(bm, zb, zt, k):
    """Tilt the top plane: z += k * x * (z - zb) / (zt - zb) for z above the body bottom (k < 0 slopes toward -X)."""
    for v in bm.verts:
        if v.co.z > zb:
            v.co.z += k * v.co.x * (v.co.z - zb) / (zt - zb)


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def build_cabinet(M):
    S = SPEED_GATES
    L, tc, te = S['cabinetLength'], S['cabinetThickness'], G['end_thick']
    zb = S['plinthH']
    zt = S['cabinetHeight'] - G['deck_drop'] / 2           # rim reference height; the slope adds +-deck_drop/2 at the ends
    k = G['deck_drop'] / L                                  # z += k * x -> +-10 mm over x = +-0.8
    r = G['bevel']
    st = blade(L, tc, te, te / 2, [0.66, 0.640, 0.635, 0.630, 0.625, 0.620, 0.45, 0.2], n_arc=8)
    gx = lambda s: smoothstep(0.640, 0.620, abs(s.x)) if s.side else 0.0   # groove depth weight: 0 at the capsule ends, 1 along the run
    root = root_empty('gate:cabinet')
    objs = []

    taper = lambda z: G['taper'] * (1 - smoothstep(zb, 0.62, z)) ** 2
    rings = []
    for z, d, _ in bevel_arc(r, G['taper'], zb, up=False):
        rings.append((z, d, 0))
    for z in (0.10, 0.28, 0.50):
        rings.append((z, taper(z), 0))
    for z, d in ((0.6180, 0.0), (0.6190, 0.0010), (0.6210, 0.0010), (0.6220, 0.0)):   # 3 mm x 1 mm shadow-line reveal at 0.62 m
        rings.append((z, d, 0))
    rings.append((0.78, 0.0, 0))
    zg = zt - G['led_below_top']
    prof = [(-0.0032, 0), (-0.00224, 0.55), (-0.0016, 0.95), (-0.0008, 1), (0.0008, 1),
            (0.0016, 0.95), (0.00224, 0.55), (0.0032, 0)]
    for dz, f in prof:
        rings.append((zg + dz, 0.0, f))
    for z, d, _ in bevel_arc(r, 0.0, zt, up=True, steps=(0, 45, 90)):
        rings.append((z, d, 0))
    rings += [(zt, 0.0065, 0), (zt - 0.00044, 0.00756, 0), (zt - 0.0015, G['deck_inset'], 0), (zt - 0.014, G['deck_inset'], 0)]
    bm, _ = loft(st, rings, gx, G['led_depth'])
    clean(bm)
    shear(bm, zb, zt, k)
    objs.append(new_obj('gate:cabinet:body', bm, M['brushed'], root))

    # plinth: dark, recessed 30 mm, 60 mm high
    pi = G['plinth_inset']
    bm, _ = loft(st, [(0.0, pi, 0), (zb - 0.002, pi, 0), (zb, pi + 0.002, 0)])
    clean(bm)
    objs.append(new_obj('gate:cabinet:plinth', bm, M['plinth'], root))

    # black glass deck, 12 mm, inset 8 mm; engraved validator ring cut with an exact boolean
    gt = zt - 0.002
    gr = 0.0015
    di = G['deck_inset'] + 0.0002
    rg = [(zt - 0.014, di, 0)] + [(z, di + dd, 0) for z, dd, _ in bevel_arc(gr, 0.0, gt, up=True)]
    bm, _ = loft(st, rg)
    clean(bm)
    glass = temp_obj('deck_tmp', bm)
    rm, rw = G['ring_d'] / 2 - G['ring_w'] / 2, G['ring_w']
    cb = bmesh.new()
    prof = [(rm - rw * 0.34, gt - 0.0015), (rm + rw * 0.34, gt - 0.0015), (rm + rw * 0.5 + 0.0016, gt + 0.0030), (rm - rw * 0.5 - 0.0016, gt + 0.0030)]
    rows = []
    NR = 56
    for j in range(NR):
        a = 2 * math.pi * j / NR
        rows.append([cb.verts.new((G['ring_x'] + p * math.cos(a), p * math.sin(a), z)) for p, z in prof])
    for j in range(NR):
        for i in range(4):
            cb.faces.new((rows[j][i], rows[(j + 1) % NR][i], rows[(j + 1) % NR][(i + 1) % 4], rows[j][(i + 1) % 4]))
    # faint engraved contactless glyph: dot + three arcs opening toward the paid end (+X), inside the ring
    gp = [(-0.0006, gt - 0.0006), (0.0006, gt - 0.0006), (0.0014, gt + 0.003), (-0.0014, gt + 0.003)]
    gcx = G['ring_x'] - 0.018

    def sweep(pts, closed):
        rws = []
        for (px, py, nx, ny) in pts:
            rws.append([cb.verts.new((px + nx * o, py + ny * o, z)) for o, z in gp])
        n = len(rws)
        for j in range(n if closed else n - 1):
            for i in range(4):
                cb.faces.new((rws[j][i], rws[(j + 1) % n][i], rws[(j + 1) % n][(i + 1) % 4], rws[j][(i + 1) % 4]))
        if not closed:
            cb.faces.new(rws[0])
            cb.faces.new(rws[-1])

    for rad in (0.011, 0.020, 0.029):
        arcp = []
        for q in range(8):
            a = math.radians(-42 + 84 * q / 7)
            arcp.append((gcx + rad * math.cos(a), rad * math.sin(a), math.cos(a), math.sin(a)))
        sweep(arcp, False)
    dotp = [(gcx + 0.0035 * math.cos(2 * math.pi * q / 12), 0.0035 * math.sin(2 * math.pi * q / 12),
             math.cos(2 * math.pi * q / 12), math.sin(2 * math.pi * q / 12)) for q in range(12)]
    sweep(dotp, True)
    bmesh.ops.recalc_face_normals(cb, faces=cb.faces)
    cut = temp_obj('ring_cut', cb)
    md = glass.modifiers.new('cut', 'BOOLEAN')
    md.operation = 'DIFFERENCE'
    md.object = cut
    md.solver = 'EXACT'
    bm = bm_of(glass)
    drop_temp(glass, cut)
    clean(bm)
    shear(bm, zb, zt, k)
    objs.append(new_obj('gate:cabinet:deck', bm, M['black'], root, min_area=0.0))

    # :ring emissive inlay in the engraving (3 rows across, slightly crowned)
    bm = bmesh.new()
    rows = []
    for j in range(NR):
        a = 2 * math.pi * j / NR
        rr = [(rm - 0.0032, gt - 0.0012), (rm, gt - 0.0010), (rm + 0.0032, gt - 0.0012)]
        rows.append([bm.verts.new((G['ring_x'] + p * math.cos(a), p * math.sin(a), z)) for p, z in rr])
    for j in range(NR):
        for i in range(2):
            bm.faces.new((rows[j][i], rows[(j + 1) % NR][i], rows[(j + 1) % NR][i + 1], rows[j][i + 1]))
    shear(bm, zb, zt, k)
    bm.normal_update()
    bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])
    objs.append(new_obj('gate:cabinet:ring', bm, M['emit'], root, do_finish=False))

    # :led one strip per long side, in the groove 60 mm under the top edge
    bm = bmesh.new()
    xl = [-0.605 + 1.21 * i / 12 for i in range(13)]
    rows_def = [(-0.0019, 0.70), (0.0, 0.94), (0.0019, 0.70)]
    for sg in (1, -1):
        cols = []
        for x in xl:
            u = min(abs(x) / (L / 2 - te / 2), 1.0)
            hh = te / 2 + (tc - te) / 2 * (1 - u * u) ** 1.5
            m = -(tc - te) / 2 * 3 * u * math.sqrt(max(1 - u * u, 0)) / (L / 2 - te / 2) * (1 if x >= 0 else -1)
            nn = math.hypot(m, 1)
            nx, ny = -m / nn, sg / nn
            col = []
            for dz, f in rows_def:
                dd = G['led_depth'] * f
                col.append(bm.verts.new((x - dd * nx, sg * hh - dd * ny, zg + dz)))
            cols.append(col)
        for a in range(len(cols) - 1):
            for i in range(2):
                bm.faces.new((cols[a][i], cols[a + 1][i], cols[a + 1][i + 1], cols[a][i + 1]))
    shear(bm, zb, zt, k)
    bm.normal_update()
    bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.y * math.copysign(1, f.calc_center_median().y) < 0])
    objs.append(new_obj('gate:cabinet:led', bm, M['emit'], root, do_finish=False))
    return root, objs


# ------------------------------------------------------------------ leaf

def build_leaf(M, L, name):
    H = SPEED_GATES['leafHeight']
    T = SPEED_GATES['leafThickness']
    R = G['leaf_R']
    z0 = 0.02
    root = root_empty(name)
    # glass: outline in (u, z), thickness through y; built flat as (x=u, y=z, z=t), then bent to the plan arc
    nu = max(3, int(math.ceil(L / 0.115)))
    rbr, rtr, rtl, rbl = 0.03, 0.12, 0.004, 0.004
    pts = []

    def arc(cx, cy, r, a0, a1, n):
        for k in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * k / n)
            pts.append(St(cx + r * math.cos(a), cy + r * math.sin(a), math.cos(a), math.sin(a)))

    arc(L - rbr, z0 + rbr, rbr, -90, 0, 3)
    arc(L - rtr, H - rtr, rtr, 0, 90, 6)
    for i in range(1, nu):                                   # top edge, right to left
        pts.append(St(L - rtr - (L - rtr - rtl) * i / nu, H, 0, 1))
    arc(rtl, H - rtl, rtl, 90, 180, 1)
    arc(rbl, z0 + rbl, rbl, 180, 270, 1)
    for i in range(1, nu):                                   # bottom edge, left to right
        pts.append(St(rbl + (L - rbr - rbl) * i / nu, z0, 0, -1))
    rr = 0.0035
    prof = [(-0.005, 0.0035), (-0.00397, 0.001025), (-0.0015, 0.0), (0.0015, 0.0), (0.00397, 0.001025), (0.005, 0.0035)]
    bm0 = bmesh.new()
    capl = bm0.faces.layers.int.new('cap')
    bm, caps = loft(st=pts, rings=[(t, d, 0) for t, d in prof], bm=bm0)
    for f in caps:
        f[capl] = 1
    cx = L / 2
    ycx = math.sqrt(R * R - cx * cx)
    for v in bm.verts:
        u, zz, t = v.co.x, v.co.y, v.co.z
        q = u - cx
        den = math.sqrt(R * R - q * q)
        m = -q / den
        nn = math.hypot(m, 1)
        bx, by = u + t * (-m / nn), den - ycx + t / nn
        v.co = Vector((by, -bx, zz))   # rotate -90 about Z: leaf now extends along Blender -Y (glTF +Z), bows toward +X
    clean(bm)
    # glass faces: smooth inside; bevel/cap boundary stays split by the finish pass on small angles only
    glass = new_obj(name + ':glass', bm, M['clear'], root, flat_fn=lambda f: f[capl] == 1)
    # polished hinge spine, 25 mm
    ns = 12
    sp = [St(math.cos(2 * math.pi * i / ns), math.sin(2 * math.pi * i / ns), math.cos(2 * math.pi * i / ns), math.sin(2 * math.pi * i / ns))
          for i in range(ns)]
    for s in sp:
        s.x *= G['spine_d'] / 2
        s.y *= G['spine_d'] / 2
    rg = [(0.0, 0.0075, 0), (0.0013, 0.0025, 0), (0.0035, 0.0, 0), (H - 0.0035, 0.0, 0), (H - 0.0013, 0.0025, 0), (H, 0.0075, 0)]
    bm, _ = loft(sp, rg)
    clean(bm)
    spine = new_obj(name + ':spine', bm, M['polished'], root, min_area=1e-5)
    return root, [glass, spine]


# ------------------------------------------------------------------ totem

def rrect_prism(x0, x1, z0, z1, rc, ya, yb, n=4):
    bm = bmesh.new()
    pts = []
    for cx, cz, a0 in ((x1 - rc, z1 - rc, 0), (x0 + rc, z1 - rc, 90), (x0 + rc, z0 + rc, 180), (x1 - rc, z0 + rc, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + rc * math.cos(a), cz + rc * math.sin(a)))
    va = [bm.verts.new((x, ya, z)) for x, z in pts]
    vb = [bm.verts.new((x, yb, z)) for x, z in pts]
    N = len(pts)
    for i in range(N):
        j = (i + 1) % N
        bm.faces.new((va[i], va[j], vb[j], vb[i]))
    bm.faces.new(va)
    bm.faces.new(vb)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_totem(M):
    T = TOTEM
    W, Dp, Ht = T['width'], T['depth'], T['height']
    zb = 0.04
    r = 0.003
    rc = 0.04
    st = blade(W, Dp, Dp, rc, [0.12], n_arc=4)
    root = root_empty('gate:totem')
    objs = []
    rings = [(z, d, 0) for z, d, _ in bevel_arc(r, 0.008, zb, up=False, steps=(0, 45, 90))]
    # shoulder tuck at the base, then wall
    rings += [(0.12, 0.003, 0), (0.22, 0.0, 0)]
    for zc in (1.0, 2.352):   # two 4 mm reveals (frame joints) below the face window and under the head
        for dz, f in ((-0.0026, 0), (-0.0010, 1.0), (0.0010, 1.0), (0.0026, 0)):
            rings.append((zc + dz - 0.0, 0.0, f))
    rings += [(z, d, 0) for z, d, _ in bevel_arc(r, 0.0, Ht, up=True, steps=(0, 45, 90))]
    rings.sort(key=lambda q: q[0])
    bm, _ = loft(st, rings, lambda s: 1.0, 0.003)
    clean(bm)
    body = temp_obj('totem_tmp', bm)
    cuts = []
    for ya, yb in ((0.02, 0.2), (-0.2, -0.02)):
        cb = rrect_prism(-T['faceWidth'] / 2, T['faceWidth'] / 2, T['faceY0'], T['faceY1'], 0.012, ya, yb, n=3)
        co = temp_obj('totem_cut', cb)
        md = body.modifiers.new('c', 'BOOLEAN')
        md.operation = 'DIFFERENCE'
        md.object = co
        md.solver = 'EXACT'
        cuts.append(co)
    bm = bm_of(body)
    drop_temp(body, *cuts)
    clean(bm)
    bm.edges.ensure_lookup_table()
    sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(60)]
    bmesh.ops.bevel(bm, geom=sharp, offset=0.0022, offset_type='OFFSET', segments=3, profile=0.5, affect='EDGES')
    clean(bm)
    objs.append(new_obj('gate:totem:body', bm, M['brushed'], root, axes=((0, 0, 1), (0, 1, 0), (1, 0, 0))))
    pi = G['plinth_inset']
    bm, _ = loft(st, [(0.0, pi, 0), (zb - 0.002, pi, 0), (zb, pi + 0.002, 0)])
    clean(bm)
    objs.append(new_obj('gate:totem:plinth', bm, M['plinth'], root))
    return root, objs


# ------------------------------------------------------------------ main

def build_all():
    M = materials()
    S = SPEED_GATES
    out = {}
    out['gate:cabinet'] = build_cabinet(M)
    out['gate:leaf'] = build_leaf(M, S['laneClear'] / 2 - G['hinge_off'] - G['leaf_gap'], 'gate:leaf')
    out['gate:leaf_wide'] = build_leaf(M, S['wideLaneClear'] / 2 - G['hinge_off'] - G['leaf_gap'], 'gate:leaf_wide')
    out['gate:totem'] = build_totem(M)
    return M, out


def main():
    out = C.out_dir()
    C.remove_outputs(out, ['gate.glb'])
    C.reset_scene()
    M, parts = build_all()
    for name, (root, objs) in parts.items():
        C.report_tris(name, objs, TRI_LIMITS[name])
    glb = os.path.join(out, 'gate.glb')
    allobjs = []
    for root, objs in parts.values():
        allobjs += [root] + objs
    C.export_glb(glb, allobjs)
    if not os.path.isfile(glb):
        raise SystemExit('gate.glb missing')
    C.log('gate done')


if __name__ == '__main__':
    main()
