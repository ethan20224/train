"""Threshold v2 monolithic stone bench with a wood seat insert.

Blender -b --factory-startup --python scripts/blender/assets/metro/bench.py -- --out build/metro/assets
Node bench:south  ORIGIN AT THE CENTRE OF THE ARC (the oculus axis, y = floor); the bench stands 15.8 m away toward glTF -Z (south,
bearing 0), a 4.0 m arc segment (+-7.25 degrees), seat top 0.45, depth 0.55 radially (15.525 .. 16.075), facing the axis. The runtime
places bearing b (measured from south toward +x) by rotating the node about +Y by -b.
    :stone (metroStonePale)  monolithic body, 30 mm soft radii, pocket for the seat
    :foot  (metroStoneDark)  the recessed, dark plinth: a 30 mm shadow gap all round the foot
    :oak   (metroOakPale)    pale oak seat insert with a 3 mm reveal, UVs in metres/2.0 along the arc (grain follows the arc)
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

# ---- values mirrored from src/layoutMetro.ts THRESHOLD_BENCHES; edit there first, then here ----
BENCH = dict(r=15.8, arcLength=4.0, seatH=0.45, depth=0.55)
# ---- design values ----
B = dict(
    radius=0.03,                   # soft radius of the top edge
    plan_rc=0.045,                 # vertical corner radius (plan)
    foot_h=0.07, foot_in=0.03,     # recessed dark plinth
    pocket_r=0.12, pocket_a=0.26,  # pocket inset: radial, along the arc (m)
    pocket_rc=0.05, pocket_dz=0.012, reveal=0.003, oak_proud=0.0025, oak_bevel=0.0015,
    uv_m=2.0,
)
TRI_LIMITS = {'bench:south': 6000}
R0 = BENCH['r'] - BENCH['depth'] / 2
R1 = BENCH['r'] + BENCH['depth'] / 2
A = BENCH['arcLength'] / BENCH['r'] / 2


# ------------------------------------------------------------------ materials

def oak():
    m = bpy.data.materials.new('benchOak')
    m.use_nodes = True
    m['mat'] = 'metroOakPale'
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    root = os.path.join(C.TEX_ROOT, 'wood')
    L = nt.links
    d = C.tex_node(nt, C.load_image(os.path.join(root, 'diff.jpg'), 'sRGB'), 'sRGB')
    n = C.tex_node(nt, C.load_image(os.path.join(root, 'nor.jpg'), 'Non-Color'), 'Non-Color')
    a = C.tex_node(nt, C.load_image(os.path.join(root, 'arm.jpg'), 'Non-Color'), 'Non-Color')
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'UVMap'
    for t in (d, n, a):
        L.new(uv.outputs['UV'], t.inputs['Vector'])
    # pale European oak: desaturate the wood map, then scale its mean (linear lum .203) onto #c9a77c = linear (.584, .386, .202); mirrors library.ts
    hs = nt.nodes.new('ShaderNodeHueSaturation')
    hs.inputs['Saturation'].default_value = 0.05
    L.new(d.outputs['Color'], hs.inputs['Color'])
    tm = nt.nodes.new('ShaderNodeMix')
    tm.data_type = 'RGBA'
    tm.blend_type = 'MULTIPLY'
    tm.inputs['Factor'].default_value = 1.0
    tm.inputs['B'].default_value = (0.584 / 0.203, 0.386 / 0.203, 0.202 / 0.203, 1)
    L.new(hs.outputs['Color'], tm.inputs['A'])
    L.new(tm.outputs['Result'], b.inputs['Base Color'])
    sp = nt.nodes.new('ShaderNodeSeparateColor')
    L.new(a.outputs['Color'], sp.inputs['Color'])
    rm = nt.nodes.new('ShaderNodeMath')
    rm.operation = 'MULTIPLY'
    rm.inputs[1].default_value = 0.64
    L.new(sp.outputs['Green'], rm.inputs[0])
    L.new(rm.outputs[0], b.inputs['Roughness'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 0.6
    L.new(n.outputs['Color'], nm.inputs['Color'])
    L.new(nm.outputs['Normal'], b.inputs['Normal'])
    K._set_coat(b, 0.12, 0.25)
    return m


def slab_uv(bm):
    """UVs that stay inside ONE slab of the metroStonePale texture (it embeds slab joints), so the bench reads as a single block:
    isotropic 9.6 m per UV unit, anchored in the big slab at u .075-.49, v .555-.79. s = distance along the arc from its start, t = radial / height."""
    layer = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    bm.normal_update()
    for f in bm.faces:
        horiz = abs(f.normal.z) > 0.7
        for lp in f.loops:
            x, y, z = lp.vert.co
            rho, phi = math.hypot(x, y), math.atan2(x, y)
            s = phi * BENCH['r'] + BENCH['arcLength'] / 2
            t = (rho - R0) if horiz else z
            if not horiz and abs(f.normal.dot(__import__('mathutils').Vector((x, y, 0)).normalized())) < 0.3:
                s, t = rho - R0, z          # radial end faces
            lp[layer].uv = (0.075 + s / 9.6, 0.56 + t / 9.6)


def materials():
    stone = K.stone('metroStonePale', 'metroStonePale', tag='stone_pale', tile=3.7, slab=None, gloss=0.15, tint_var=0.0, box=True)
    dark = K.stone('metroStoneDark', 'metroStonePale', tag='stone_dark', tile=3.7, slab=None, gloss=0.22, tint=(0.0232, 0.0212, 0.0194), desat=0.1, box=True)
    for m in (stone, dark):      # preview samples by UV, like the runtime, so the slab-joint trick is judged for real
        nt = m.node_tree
        uvn = nt.nodes.new('ShaderNodeUVMap')
        uvn.uv_map = 'UVMap'
        for n in nt.nodes:
            if n.type == 'TEX_IMAGE':
                n.projection = 'FLAT'
                nt.links.new(uvn.outputs['UV'], n.inputs['Vector'])
    return dict(stone=stone, dark=dark, oak=oak())


# ------------------------------------------------------------------ plan

def pol(rho, phi):
    return (rho * math.sin(phi), rho * math.cos(phi))


def sector_outline(r0, r1, a, rc, n_long=28, n_corner=6):
    """Rounded annular sector (radii r0..r1, half angle a), CCW; fixed topology (same station count for any parameters)."""
    pts = []
    corners = []   # (centre, start vec, end vec) in CCW order starting at the outer corner of the -a end
    for rho, sgn_end, inner in ((r1, -1, False), (r1, 1, False), (r0, 1, True), (r0, -1, True)):
        rc_rho = rho - rc if not inner else rho + rc
        phic = sgn_end * (a - math.asin(rc / rc_rho))
        c = pol(rc_rho, phic)
        radial = (math.sin(phic), math.cos(phic))
        rv = radial if not inner else (-radial[0], -radial[1])
        endn = (math.cos(sgn_end * a) * sgn_end, -math.sin(sgn_end * a) * sgn_end)    # outward normal of the end line
        corners.append((c, rv, endn, phic))
    # order around the shape: outer(-a) -> outer(+a) along the outer arc, then end(+a) down to inner(+a), inner arc back, end(-a) up
    seq = []
    # corner 0: outer, -a end: from end normal to radial (CCW when walking the outer arc toward +phi means going clockwise in xy; fix orientation after)
    for idx in (0, 1, 2, 3):
        c, rv, en, phic = corners[idx]
        if idx in (0, 2):
            s_vec, e_vec = en, rv      # arriving along the end line, leaving along the arc
        else:
            s_vec, e_vec = rv, en
        sa, ea = math.atan2(s_vec[1], s_vec[0]), math.atan2(e_vec[1], e_vec[0])
        d = (ea - sa + math.pi) % (2 * math.pi) - math.pi
        seg = []
        for k in range(n_corner + 1):
            ang = sa + d * k / n_corner
            seg.append((c[0] + rc * math.cos(ang), c[1] + rc * math.sin(ang)))
        seq.append(seg)
    # walk: corner0 (outer -a) .. outer arc .. corner1 (outer +a) .. end +a .. corner2 (inner +a) .. inner arc .. corner3 (inner -a) .. end -a
    out = []
    out += seq[0]
    p0, p1 = seq[0][-1], seq[1][0]
    ph0, ph1 = math.atan2(p0[0], p0[1]), math.atan2(p1[0], p1[1])
    for k in range(1, n_long):
        ph = ph0 + (ph1 - ph0) * k / n_long
        out.append(pol(r1, ph))
    out += seq[1]
    out += seq[2]
    p0, p1 = seq[2][-1], seq[3][0]
    ph0, ph1 = math.atan2(p0[0], p0[1]), math.atan2(p1[0], p1[1])
    for k in range(1, n_long):
        ph = ph0 + (ph1 - ph0) * k / n_long
        out.append(pol(r0, ph))
    out += seq[3]
    area = sum(out[i][0] * out[(i + 1) % len(out)][1] - out[(i + 1) % len(out)][0] * out[i][1] for i in range(len(out)))
    if area < 0:
        out.reverse()
    return out


def stations(pts):
    out = []
    n = len(pts)
    for i in range(n):
        x0, y0 = pts[i - 1]
        x1, y1 = pts[(i + 1) % n]
        tx, ty = x1 - x0, y1 - y0
        L = math.hypot(tx, ty) or 1.0
        out.append(GT.St(pts[i][0], pts[i][1], ty / L, -tx / L))
    return out


def ring_verts(bm, st, z, d):
    return [bm.verts.new((s.x - d * s.nx, s.y - d * s.ny, z)) for s in st]


def band(bm, ra, rb):
    n = len(ra)
    for j in range(n):
        k = (j + 1) % n
        bm.faces.new((ra[j], ra[k], rb[k], rb[j]))


# ------------------------------------------------------------------ parts

def build_stone(M, root):
    r = B['radius']
    plan = sector_outline(R0, R1, A, B['plan_rc'])
    st = stations(plan)
    zt = BENCH['seatH']
    bm = bmesh.new()
    rows = []
    rings = [(B['foot_h'], 0.0), (0.22, 0.0), (zt - r, 0.0)]
    rings += [(z, d) for z, d, _ in GT.bevel_arc(r, 0.0, zt, up=True, steps=(20, 40, 60, 80, 90))]
    for z, d in rings:
        rows.append(ring_verts(bm, st, z, d))
    for i in range(len(rows) - 1):
        band(bm, rows[i], rows[i + 1])
    bm.faces.new(rows[0][::-1])                       # underside (overhangs the foot by 30 mm)
    # pocket: same topology, inset radially and along the arc
    ang_in = B['pocket_a'] / BENCH['r']
    pk = sector_outline(R0 + B['pocket_r'], R1 - B['pocket_r'], A - ang_in, B['pocket_rc'])
    top = rows[-1]
    pz0, pz1 = zt, zt - B['pocket_dz']
    prow0 = [bm.verts.new((x, y, pz0)) for x, y in pk]
    prow1 = [bm.verts.new((x, y, pz1)) for x, y in pk]
    band(bm, top, prow0)
    band(bm, prow0, prow1)
    bm.faces.new(prow1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    # smooth the round-over; keep the pocket rim and flat tops crisp
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(45):
            e.smooth = False
    slab_uv(bm)
    me = bpy.data.meshes.new('bench_stone')
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.materials.append(M['stone'])
    o = bpy.data.objects.new('bench:south:stone', me)
    o['mat'] = M['stone']['mat']
    C.link(o, root)
    return o, pk


def build_foot(M, root):
    plan = sector_outline(R0, R1, A, B['plan_rc'])
    st = stations(plan)
    bm = bmesh.new()
    a = ring_verts(bm, st, 0.0, B['foot_in'])
    b = ring_verts(bm, st, B['foot_h'] + 0.004, B['foot_in'])
    band(bm, a, b)
    bm.faces.new(b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    slab_uv(bm)
    me = bpy.data.meshes.new('bench_foot')
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.materials.append(M['dark'])
    o = bpy.data.objects.new('bench:south:foot', me)
    o['mat'] = M['dark']['mat']
    C.link(o, root)
    return o


def build_oak(M, root, pocket_pts):
    ang_in = B['pocket_a'] / BENCH['r']
    g = B['reveal']
    oak = sector_outline(R0 + B['pocket_r'] + g, R1 - B['pocket_r'] - g, A - ang_in - g / BENCH['r'], max(B['pocket_rc'] - g, 0.02))
    st = stations(oak)
    zt = BENCH['seatH'] - B['pocket_dz'] + 0.0005
    ztop = BENCH['seatH'] + B['oak_proud']
    bv = B['oak_bevel']
    bm = bmesh.new()
    rows = [ring_verts(bm, st, zt, 0.0), ring_verts(bm, st, ztop - bv, 0.0), ring_verts(bm, st, ztop - bv * 0.3, bv * 0.5), ring_verts(bm, st, ztop, bv)]
    for i in range(len(rows) - 1):
        band(bm, rows[i], rows[i + 1])
    bm.faces.new(rows[-1])
    bm.faces.new(rows[0][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uvl = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        f.smooth = True
        for lp in f.loops:
            x, y, z = lp.vert.co
            rho = math.hypot(x, y)
            phi = math.atan2(x, y)
            if abs(f.normal.z) > 0.7:
                lp[uvl].uv = (phi * BENCH['r'] / B['uv_m'], (rho - R0) / B['uv_m'])
            else:
                lp[uvl].uv = (phi * BENCH['r'] / B['uv_m'], z / B['uv_m'])
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(45):
            e.smooth = False
    me = bpy.data.meshes.new('bench_oak')
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.materials.append(M['oak'])
    o = bpy.data.objects.new('bench:south:oak', me)
    o['mat'] = 'metroOakPale'
    C.link(o, root)
    return o


def build_all():
    M = materials()
    root = GT.root_empty('bench:south')
    stone, pk = build_stone(M, root)
    foot = build_foot(M, root)
    oak_o = build_oak(M, root, pk)
    return M, {'bench:south': (root, [stone, foot, oak_o])}


def main():
    out = C.out_dir()
    C.remove_outputs(out, ['bench.glb'])
    C.reset_scene()
    M, parts = build_all()
    for name, (root, objs) in parts.items():
        C.report_tris(name, objs, TRI_LIMITS[name])
    glb = os.path.join(out, 'bench.glb')
    allobjs = []
    for root, objs in parts.values():
        allobjs += [root] + objs
    C.export_glb(glb, allobjs, images=False)
    if not os.path.isfile(glb):
        raise SystemExit('bench.glb missing')
    C.log('bench done')


if __name__ == '__main__':
    main()
