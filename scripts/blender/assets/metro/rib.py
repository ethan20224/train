"""Threshold v2 drum ribs, rib-gap panel and skirting.

Blender -b --factory-startup --python scripts/blender/assets/metro/rib.py -- --out build/metro/assets
All nodes share one frame (Blender Z up -> glTF +Y up): origin at the foot on the wall face (r = 20, y = -30), +X into the room (toward the
axis), Z up. Across (Blender Y, glTF -Z) is symmetric about the rib centre / the gap centre.
  rib:a / rib:portal_a   vertical blade, depth 0.35 at every height
  rib:b / rib:portal_b   leaning blade: the room face sweeps from 0.35 at the foot to 0.85 at the top in one continuous curve (t^2)
    :body (metroWhitePaint)   tapered blade, 15 mm rounded arrises, satin paint
    :gap  (metroStoneDark)    dark core behind the 10 mm wall gap and in the 14 mm floor gap (the slim shadow lines)
  rib:panel      gap centre; origin on the wall face at the foot (y = -30): spans one 6 degree gap, glass on an arc at r = 19.95, y -29.6 .. -22.4
    :glass (metroOpal; COLOR_0 = vertical gradient 0.82 at the bottom .. 1.0 at the top, multiply the emission in the runtime if wanted)
    :frame (metroStoneDark)   the 10 mm dark reveal (a recessed tray behind the glass)
  rib:skirting   same gap, 0.4 m dark polished stone (metroStoneDark), 50 mm proud of the wall, flush with the panel face
Portal ribs are the same blade at 1.5 x the width; the panel/skirting widths assume standard neighbours (scale y for a portal neighbour).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402

import common as C  # noqa: E402
import metro_kit as K  # noqa: E402
import gate as GT  # noqa: E402

# ---- values mirrored from src/layoutMetro.ts (THRESHOLD_RIBS; THRESHOLD.rOuter = 20); edit there first, then here ----
RIBS = dict(count=60, yFoot=-30.0, yTop=-22.0, footDepth=0.35, footWidth=0.22, topWidth=0.12)
R_WALL = 20.0
# ---- design values from the Task 6 brief / director ----
G = dict(
    topDepthB=0.85,              # variant B: depth at the top
    lean_pow=2.0,                # x_front(t) = footDepth + (topDepthB - footDepth) * t ** lean_pow: vertical tangent at the foot, one curve
    arris=0.015,                 # soft arris radius
    wall_gap=0.010,              # the blade stands this far off the wall (shadow line), dark core behind it
    foot_gap=0.014,              # shadow gap under the blade (dark core), 4 mm chamfer into the foot
    core_inset=0.006,
    portal=1.5,
    panel_r=19.95, panel_y0=0.4, panel_y1=7.6,      # y -29.6 .. -22.4 above the foot
    gap_deg=6.0, panel_clear=0.004, reveal=0.010, glass_t=0.012, frame_recess=0.012, glass_bevel=0.003,
    skirt_h=0.4, skirt_t=0.05, skirt_bevel=0.004,
    grad_lo=0.62, panel_cols=3, panel_joint=0.008,
)
H = RIBS['yTop'] - RIBS['yFoot']
TRI_LIMITS = {'rib:a': 3000, 'rib:b': 3000, 'rib:portal_a': 3000, 'rib:portal_b': 3000, 'rib:panel': 2500, 'rib:skirting': 1500}


# ------------------------------------------------------------------ materials

def materials():
    paint = K.white_paint()
    b = next(n for n in paint.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (0.88, 0.855, 0.80, 1)     # warm white
    b.inputs['Roughness'].default_value = 0.42                           # faint satin
    K._set_coat(b, 0.08, 0.2)
    stone = K.stone('metroStoneDark', 'metroStonePale', tag='stone_dark', tile=3.7, slab=(1.2, 1.2), joint=0.004, gloss=0.22,
                    tint=(0.0232, 0.0212, 0.0194), desat=0.1, box=True)
    opal = K.emitter('ribOpal', (1.0, 0.77, 0.54), 0.5, tag='metroOpal')   # runtime tag = HDR 1.6 at ~3500 K; preview strength is tuned for AgX
    nt = opal.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    mul.inputs['B'].default_value = (1.0, 0.77, 0.54, 1)
    nt.links.new(attr.outputs['Color'], mul.inputs['A'])
    nt.links.new(mul.outputs['Result'], bsdf.inputs['Emission Color'])
    return dict(paint=paint, stone=stone, opal=opal)


# ------------------------------------------------------------------ blade

def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def rrect(x0, x1, hw, r, seg=3):
    """CCW rounded-rectangle outline (x, y); returns points and a flat/corner flag per segment (i -> i+1)."""
    pts, tags = [], []
    corners = [((x1 - r, -hw + r), -90), ((x1 - r, hw - r), 0), ((x0 + r, hw - r), 90), ((x0 + r, -hw + r), 180)]
    for (cx, cy), a0 in corners:
        for k in range(seg + 1):
            a = math.radians(a0 + 90.0 * k / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
            tags.append(k < seg)            # True = corner segment (arris), the last point of a corner leads into a flat run
    return pts, tags


def blade_bm(width_mul, lean):
    """The blade as one lofted bmesh: z from the foot gap to the top, tapered width, rounded arrises, smooth lean for variant B."""
    r = G['arris']
    w0, w1 = RIBS['footWidth'] * width_mul, RIBS['topWidth'] * width_mul

    def hw_at(z):
        return (w0 + (w1 - w0) * (z / H)) / 2

    def x1_at(z):
        t = z / H
        return RIBS['footDepth'] + ((G['topDepthB'] - RIBS['footDepth']) * t ** G['lean_pow'] if lean else 0.0)

    zf = G['foot_gap']
    rings = [(zf, 0.004), (zf + 0.004, 0.0)]
    nbody = 34 if lean else 6
    for i in range(1, nbody + 1):
        z = zf + 0.004 + (H - r - zf - 0.004) * i / nbody
        rings.append((z, 0.0))
    for a in (25, 50, 70, 85, 90):
        ar = math.radians(a)
        rings.append((H - r + r * math.sin(ar), r * (1 - math.cos(ar))))
    bm = bmesh.new()
    rows, tag0 = [], None
    for z, e in rings:
        pts, tags = rrect(G['wall_gap'] + e, x1_at(z) - e, hw_at(z) - e, max(r - e, 0.0025))
        tag0 = tags
        rows.append([bm.verts.new((x, y, z)) for x, y in pts])
    n = len(rows[0])
    flat = set()
    for i in range(len(rows) - 1):
        for j in range(n):
            k = (j + 1) % n
            f = bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
            if not tag0[j]:
                flat.add(f)
    fb = bm.faces.new(rows[0][::-1])
    ft = bm.faces.new(rows[-1])
    flat.add(fb)
    flat.add(ft)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    return bm, flat


def finish_blade(bm, flat_faces):
    ids = {f.index for f in flat_faces if f.is_valid}
    GT.finish(bm, flat_fn=lambda f: f.index in ids)


def box_loft(x0, x1, hw0, hw1, z0, z1):
    bm = bmesh.new()
    vs = []
    for z, hw in ((z0, hw0), (z1, hw1)):
        vs.append([bm.verts.new(p) for p in ((x0, -hw, z), (x1, -hw, z), (x1, hw, z), (x0, hw, z))])
    for j in range(4):
        k = (j + 1) % 4
        bm.faces.new((vs[0][j], vs[0][k], vs[1][k], vs[1][j]))
    bm.faces.new(vs[0][::-1])
    bm.faces.new(vs[1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def merge(dst, src):
    mp = {}
    for v in src.verts:
        mp[v] = dst.verts.new(v.co)
    for f in src.faces:
        dst.faces.new([mp[v] for v in f.verts]).smooth = f.smooth
    src.free()


def build_rib(M, name, width_mul, lean):
    root = GT.root_empty(name)
    bm, flat = blade_bm(width_mul, lean)
    finish_blade(bm, flat)
    body = GT.new_obj(name + ':body', bm, M['paint'], root, do_finish=False)
    w0, w1 = RIBS['footWidth'] * width_mul, RIBS['topWidth'] * width_mul
    g = G['core_inset']
    core = box_loft(G['wall_gap'] + g, RIBS['footDepth'] - g, w0 / 2 - g, w0 / 2 - g, 0.0, G['foot_gap'] + 0.003)
    merge(core, box_loft(0.0, G['wall_gap'] + 0.003, w0 / 2 - 0.008, w1 / 2 - 0.008, 0.0, H - 0.02))
    K.box_uv(core)
    gap = GT.new_obj(name + ':gap', core, M['stone'], root, axes=((0, 0, 1), (0, 1, 0), (1, 0, 0)))
    return root, [body, gap]


# ------------------------------------------------------------------ panel + skirting

def arc_x(y, r=None):
    r = r or G['panel_r']
    return R_WALL - math.sqrt(r * r - y * y)


def half_gap(z, width_mul=1.0):
    """Half width of the clear gap between two standard ribs at height z (before the clearance)."""
    centre = R_WALL * math.sin(math.radians(G['gap_deg'] / 2))
    h = (RIBS['footWidth'] + (RIBS['topWidth'] - RIBS['footWidth']) * (z / H)) / 2
    return centre - h - G['panel_clear']


def slab_bm(z0, z1, inset, x_back, x_front, nseg=14, f0=0.0, f1=1.0, joint=0.0):
    """Slab between a back surface and a front surface (functions of y), spanning the gap trapezoid inset by `inset`; flat top and bottom, 4 sides."""
    bm = bmesh.new()
    cols = {}
    for zi, z in enumerate((z0, z1)):
        hw = half_gap(z) - inset
        ya = -hw + 2 * hw * f0 + (joint / 2 if f0 > 0 else 0.0)
        yb = -hw + 2 * hw * f1 - (joint / 2 if f1 < 1 else 0.0)
        for i in range(nseg + 1):
            y = ya + (yb - ya) * i / nseg
            cols[(zi, i, 0)] = bm.verts.new((x_back(y), y, z))
            cols[(zi, i, 1)] = bm.verts.new((x_front(y), y, z))
    for i in range(nseg):
        bm.faces.new((cols[(0, i, 1)], cols[(0, i + 1, 1)], cols[(1, i + 1, 1)], cols[(1, i, 1)]))       # front
        bm.faces.new((cols[(0, i + 1, 0)], cols[(0, i, 0)], cols[(1, i, 0)], cols[(1, i + 1, 0)]))       # back
        bm.faces.new((cols[(0, i, 0)], cols[(0, i + 1, 0)], cols[(0, i + 1, 1)], cols[(0, i, 1)]))       # bottom
        bm.faces.new((cols[(1, i, 1)], cols[(1, i + 1, 1)], cols[(1, i + 1, 0)], cols[(1, i, 0)]))       # top
    for end, i in ((0, 0), (1, nseg)):
        a = (cols[(0, i, 0)], cols[(0, i, 1)], cols[(1, i, 1)], cols[(1, i, 0)])
        bm.faces.new(a if end == 0 else a[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bevel_all(bm, offset, segs=2, min_angle=50):
    bm.edges.ensure_lookup_table()
    sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(min_angle)]
    bmesh.ops.bevel(bm, geom=sharp, offset=offset, offset_type='OFFSET', segments=segs, profile=0.5, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def build_panel(M):
    root = GT.root_empty('rib:panel')
    z0, z1 = G['panel_y0'], G['panel_y1']
    wall = lambda y: arc_x(y, R_WALL)
    face = lambda y: arc_x(y)
    # dark tray: reaches from the wall to 12 mm behind the glass front, spans the whole gap
    tray = slab_bm(z0, z1, 0.0, wall, lambda y: face(y) - G['frame_recess'])
    bevel_all(tray, 0.002, 2)
    K.box_uv(tray)
    frame = GT.new_obj('rib:panel:frame', tray, M['stone'], root, axes=((0, 0, 1), (0, 1, 0), (1, 0, 0)))
    # opal glass: inset 10 mm all round, front on the r = 19.95 arc, 12 mm thick, soft 3 mm edge
    gl = bmesh.new()
    cols = G['panel_cols']
    for c in range(cols):
        part = slab_bm(z0, z1, G['reveal'], lambda y: face(y) - G['glass_t'], face, nseg=6, f0=c / cols, f1=(c + 1) / cols, joint=G['panel_joint'])
        bevel_all(part, G['glass_bevel'], 2)
        merge(gl, part)
    layer = gl.loops.layers.float_color.new('Col')
    for f in gl.faces:
        for lp in f.loops:
            t = (lp.vert.co.z - z0) / (z1 - z0)
            c = G['grad_lo'] + (1.0 - G['grad_lo']) * max(0.0, min(1.0, t))
            lp[layer] = (c, c, c, 1.0)
    glass = GT.new_obj('rib:panel:glass', gl, M['opal'], root, do_finish=True, axes=((0, 0, 1),))
    return root, [glass, frame]


def build_skirting(M):
    root = GT.root_empty('rib:skirting')
    wall = lambda y: arc_x(y, R_WALL)
    face = lambda y: arc_x(y)
    bm = slab_bm(0.0, G['skirt_h'], 0.0, wall, face, nseg=14)
    bevel_all(bm, G['skirt_bevel'], 2)
    K.box_uv(bm)
    sk = GT.new_obj('rib:skirting:stone', bm, M['stone'], root, axes=((0, 0, 1), (0, 1, 0), (1, 0, 0)))
    return root, [sk]


def build_all():
    M = materials()
    out = {}
    out['rib:a'] = build_rib(M, 'rib:a', 1.0, False)
    out['rib:b'] = build_rib(M, 'rib:b', 1.0, True)
    out['rib:portal_a'] = build_rib(M, 'rib:portal_a', G['portal'], False)
    out['rib:portal_b'] = build_rib(M, 'rib:portal_b', G['portal'], True)
    out['rib:panel'] = build_panel(M)
    out['rib:skirting'] = build_skirting(M)
    return M, out


def main():
    out = C.out_dir()
    C.remove_outputs(out, ['rib.glb'])
    C.reset_scene()
    M, parts = build_all()
    for name, (root, objs) in parts.items():
        C.report_tris(name, objs, TRI_LIMITS[name])
    glb = os.path.join(out, 'rib.glb')
    allobjs = []
    for root, objs in parts.values():
        allobjs += [root] + objs
    C.export_glb(glb, allobjs, vertex_colors=True, images=False)
    if not os.path.isfile(glb):
        raise SystemExit('rib.glb missing')
    C.log('rib done')


if __name__ == '__main__':
    main()
