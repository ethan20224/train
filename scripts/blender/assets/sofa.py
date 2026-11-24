"""Three-seat bouclé sofa on a walnut plinth, built entirely by script.

Every upholstered piece (seat/back cushions, arms, base, back shell) is a parametric "pillow": a rounded box whose
outline rings are lofted along a rolled profile, then given pillow crown, wall bulge, a sitting dip, low-amplitude
fabric lumps/wrinkles, a sewn-seam groove and a corded piping tube along the seam. Panels (top / boxing band) get
separate world-scale UVs, as cut fabric does.

Blender -b --factory-startup --python scripts/blender/assets/sofa.py -- --out build/flagship/assets
Objects: asset:sofa (empty) > asset:sofa:body (extras.mat flagshipBoucle), asset:sofa:plinth (flagshipWalnut).
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector, noise  # noqa: E402

import common as C  # noqa: E402

TRI_LIMIT = 40000
BOUCLE_TILE = 0.5   # metres per texture repeat
WOOD_TILE = 0.8
RNG = random.Random(7)


# ------------------------------------------------------------------ pillow generator

def outline_stations(hx, hy, r, nx, ny, nc):
    """CCW rounded-rectangle stations -> [(x, y, nx, ny, cornerness)]; same count for every (hx, hy, r)."""
    pts = []
    corners = [((1, 1), 0.0), ((-1, 1), math.pi / 2), ((-1, -1), math.pi), ((1, -1), 3 * math.pi / 2)]
    ex = [nx, ny, nx, ny]

    def arc(ci):
        (sx, sy), a0 = corners[ci]
        cx, cy = sx * (hx - r), sy * (hy - r)
        out = []
        for k in range(nc + 1):
            a = a0 + (math.pi / 2) * k / nc
            out.append((cx + r * math.cos(a), cy + r * math.sin(a), math.cos(a), math.sin(a), 1.0))
        return out

    arcs = [arc(i) for i in range(4)]
    edge_n = [(0, 1), (-1, 0), (0, -1), (1, 0)]
    for ci in range(4):
        pts.extend(arcs[ci])
        a, b = arcs[ci][-1], arcs[(ci + 1) % 4][0]
        for k in range(1, ex[ci] + 1):
            f = k / (ex[ci] + 1)
            pts.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, edge_n[ci][0], edge_n[ci][1], 0.0))
    return pts


def profile_rings(H, rt, rb, qmax, kt, nr, nw, nb):
    rings = []
    for k in range(kt, 0, -1):
        rings.append((rt + (qmax - rt) * (k / kt) ** 1.6, H, 'top'))
    for j in range(nr + 1):
        a = (math.pi / 2) * j / nr
        rings.append((rt - rt * math.sin(a), H - rt + rt * math.cos(a), 'roll'))
    zt, zb = H - rt, rb
    for w in range(1, nw + 1):
        rings.append((0.0, zt + (zb - zt) * w / (nw + 1), 'wall'))
    for j in range(nb + 1):
        a = (math.pi / 2) * j / nb
        rings.append((rb - rb * math.cos(a), rb - rb * math.sin(a), 'broll'))
    return rings


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def pillow(bm, uv, W, D, H, rc, rt, rb, nx, ny, nc, kt=6, nr=7, nw=3, nb=3, bulge=0.010, crown=0.008,
           sag=0.0, sag_c=(0.0, 0.0), sag_s=(0.2, 0.2), lump=0.003, wrink=0.0012, seam_frac=0.5,
           groove=0.0035, pipe=0.0062, place=Matrix.Identity(4), seed=0.0, rmin=0.012):
    qmax = min(W, D) / 2 - 0.02
    rt = min(rt, qmax)
    rings = profile_rings(H, rt, rb, qmax, kt if rt < qmax - 1e-6 else 0, nr, nw, nb)
    seam_i = next(i for i, r in enumerate(rings) if r[2] == 'roll') + int(round(nr * seam_frac))
    T = None
    ring_verts, meta = [], {}
    outer = None
    new_verts = []
    for ri, (q, z, tag) in enumerate(rings):
        st = outline_stations(max(W / 2 - q, 0.01), max(D / 2 - q, 0.01), max(rc - q, rmin), nx, ny, nc)
        T = len(st)
        if q == 0.0 and outer is None:
            outer = st
        row = []
        for ti, (x, y, nxx, nyy, cn) in enumerate(st):
            v = bm.verts.new((x, y, z))
            meta[v] = dict(ri=ri, ti=ti, q=q, tag=tag, n=(nxx, nyy), cn=cn, z0=z)
            row.append(v)
            new_verts.append(v)
        ring_verts.append(row)
    if outer is None:
        outer = outline_stations(W / 2, D / 2, rc, nx, ny, nc)
    # cumulative arc length of the outer outline (side-panel u)
    cum = [0.0]
    for i in range(1, T):
        cum.append(cum[-1] + math.hypot(outer[i][0] - outer[i - 1][0], outer[i][1] - outer[i - 1][1]))
    perim = cum[-1] + math.hypot(outer[0][0] - outer[-1][0], outer[0][1] - outer[-1][1])

    faces = []
    face_meta = {}
    for ri in range(len(rings) - 1):
        for ti in range(T):
            t1 = (ti + 1) % T
            f = bm.faces.new((ring_verts[ri][ti], ring_verts[ri][t1], ring_verts[ri + 1][t1], ring_verts[ri + 1][ti]))
            faces.append(f)
            face_meta[f] = ('top' if ri + 1 <= seam_i else 'side', ri, ti, t1)
    ctop = bm.faces.new(ring_verts[0])
    cbot = bm.faces.new(ring_verts[-1])
    faces += [ctop, cbot]
    face_meta[ctop] = ('top', 0, 0, 0)
    face_meta[cbot] = ('bottom', 0, 0, 0)

    bmesh.ops.recalc_face_normals(bm, faces=faces)

    # --- UVs (before any deformation: positions are still the clean parametric surface)
    ox, oy = RNG.random() * 3, RNG.random() * 3
    ang = RNG.random() * math.pi
    ca, sa = math.cos(ang), math.sin(ang)
    for f in faces:
        panel, ri, ti, t1 = face_meta[f]
        for lp in f.loops:
            v = lp.vert
            m = meta[v]
            x, y, z = v.co
            if panel == 'side':
                t = m['ti']
                u = (perim if (t == 0 and ti == T - 1) else cum[t]) / BOUCLE_TILE + ox
                lp[uv].uv = (u, z / BOUCLE_TILE + oy)
            else:
                xr, yr = x * ca - y * sa, x * sa + y * ca
                lp[uv].uv = (xr / BOUCLE_TILE + ox, yr / BOUCLE_TILE + oy)

    # --- deformation (local space)
    top_like = ('top', 'roll')
    for v in new_verts:
        m = meta[v]
        x, y, z = v.co
        nxx, nyy = m['n']
        w = math.sin(math.pi * min(1.0, max(0.0, m['z0'] / H))) ** 0.8
        b = bulge * w * (1.0 - 0.45 * m['cn'])
        x += nxx * b
        y += nyy * b
        if m['tag'] in top_like:
            s = smoothstep(0.0, qmax, m['q'])
            z += crown * s
            if sag:
                g = math.exp(-(((x - sag_c[0]) / sag_s[0]) ** 2 + ((y - sag_c[1]) / sag_s[1]) ** 2))
                z -= sag * g * s
        v.co = (x, y, z)
    bm.normal_update()
    for v in new_verts:
        m = meta[v]
        p = v.co
        l1 = noise.noise(Vector((p.x * 8.5 + seed, p.y * 8.5, p.z * 8.5))) * lump
        l2 = noise.noise(Vector((p.x * 15 + seed + 40, p.y * 15, p.z * 15))) * wrink
        edge = smoothstep(0.0, 0.03, m['q']) if m['tag'] in top_like else 1.0
        v.co = p + v.normal * (l1 + l2) * (0.35 + 0.65 * edge)
    # seam groove
    seam_row = ring_verts[seam_i]
    bm.normal_update()
    groove_off = {}
    for off, amt in ((-1, 0.35), (0, 1.0), (1, 0.35)):
        ri = seam_i + off
        if 0 <= ri < len(rings):
            for v in ring_verts[ri]:
                groove_off[v] = (v.normal.copy(), amt)
    for v, (n, amt) in groove_off.items():
        v.co = v.co - n * groove * amt

    # --- piping: half-buried cord following the seam ring
    bm.normal_update()
    pts = [v.co.copy() for v in seam_row]
    nrm = [v.normal.copy() for v in seam_row]
    n_pts = len(pts)
    angles = [math.radians(a) for a in (-105, -35, 35, 105)]
    run_len = [0.0]
    for i in range(1, n_pts + 1):
        run_len.append(run_len[-1] + (pts[i % n_pts] - pts[i - 1]).length)
    rows = []
    for i in range(n_pts):
        tan = (pts[(i + 1) % n_pts] - pts[i - 1]).normalized()
        n = nrm[i]
        bvec = n.cross(tan).normalized()
        c = pts[i] + n * (pipe * 0.55)
        row = [bm.verts.new(c + (n * math.cos(a) + bvec * math.sin(a)) * pipe) for a in angles]
        rows.append(row)
        new_verts.extend(row)
    pipe_faces = []
    for i in range(n_pts):
        j = (i + 1) % n_pts
        for k in range(len(angles) - 1):
            f = bm.faces.new((rows[i][k], rows[j][k], rows[j][k + 1], rows[i][k + 1]))
            pipe_faces.append(f)
            vi = {rows[i][k]: (i, k), rows[j][k]: (j, k), rows[j][k + 1]: (j, k + 1), rows[i][k + 1]: (i, k + 1)}
            for lp in f.loops:
                ii, kk = vi[lp.vert]
                ru = (run_len[n_pts] if (ii == 0 and i == n_pts - 1) else run_len[ii])
                lp[uv].uv = (ru / BOUCLE_TILE + ox, kk * pipe * 1.8 / BOUCLE_TILE + oy)
    faces += pipe_faces
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    # triangulate caps (thin n-gons) cleanly
    bmesh.ops.triangulate(bm, faces=[ctop, cbot], quad_method='BEAUTY', ngon_method='BEAUTY')
    bmesh.ops.transform(bm, matrix=place, verts=new_verts)
    return new_verts


# ------------------------------------------------------------------ plinth

def build_plinth():
    bm = bmesh.new()
    sx, sy, sz = 1.00, 0.375, 0.093
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = (v.co.x * 2 * sx, v.co.y * 2 * sy, (v.co.z + 0.5) * sz)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.004, segments=2, profile=0.5, affect='EDGES')
    uv = bm.loops.layers.uv.new('UVMap')
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for lp in f.loops:
            p = lp.vert.co
            if ax == 2:
                lp[uv].uv = (p.x / WOOD_TILE, p.y / WOOD_TILE)
            elif ax == 1:
                lp[uv].uv = (p.x / WOOD_TILE, p.z / WOOD_TILE + 0.37)
            else:
                lp[uv].uv = (p.y / WOOD_TILE + 0.11, p.z / WOOD_TILE + 0.62)
    return bm


# ------------------------------------------------------------------ materials (export = lean, preview = textured)

def export_materials():
    body = C.plain_material('flagshipBoucle', (0.86, 0.80, 0.70), rough=0.9, mat_tag='flagshipBoucle')
    wood = C.plain_material('flagshipWalnut', (0.30, 0.18, 0.10), rough=0.5, mat_tag='flagshipWalnut')
    return body, wood


def preview_materials():
    def textured(name, folder, rough_scale, normal_strength, sheen=0.0, coat=0.0, tint=None):
        m = bpy.data.materials.new(name)
        b = C.principled(m)
        nt = m.node_tree
        d = C.tex_node(nt, C.load_image(os.path.join(C.TEX_ROOT, folder, 'diff.jpg')), 'sRGB')
        n = C.tex_node(nt, C.load_image(os.path.join(C.TEX_ROOT, folder, 'nor.jpg'), 'Non-Color'), 'Non-Color')
        a = C.tex_node(nt, C.load_image(os.path.join(C.TEX_ROOT, folder, 'arm.jpg'), 'Non-Color'), 'Non-Color')
        for t in (d, n, a):
            t.extension = 'REPEAT'
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(a.outputs['Color'], sep.inputs['Color'])
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 0.8
        if tint is not None:
            tm = nt.nodes.new('ShaderNodeMix')
            tm.data_type = 'RGBA'
            tm.blend_type = 'MULTIPLY'
            tm.inputs['Factor'].default_value = 1.0
            tm.inputs['B'].default_value = (*tint, 1.0)
            nt.links.new(mix.outputs['Result'], tm.inputs['A'])
            base_out = tm.outputs['Result']
        else:
            base_out = mix.outputs['Result']
        nt.links.new(d.outputs['Color'], mix.inputs['A'])
        nt.links.new(sep.outputs['Red'], mix.inputs['B'])
        nt.links.new(base_out, b.inputs['Base Color'])
        mr = nt.nodes.new('ShaderNodeMath')
        mr.operation = 'MULTIPLY'
        mr.inputs[1].default_value = rough_scale
        nt.links.new(sep.outputs['Green'], mr.inputs[0])
        nt.links.new(mr.outputs['Value'], b.inputs['Roughness'])
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(n.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
        b.inputs['Sheen Weight'].default_value = sheen
        b.inputs['Sheen Roughness'].default_value = 0.5
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.25
        return m
    return textured('pv_boucle', 'flagshipBoucle', 1.0, 1.6, sheen=0.7), textured('pv_walnut', 'flagshipWalnut', 0.9, 0.7, coat=0.15, tint=(0.55, 0.47, 0.42))


# ------------------------------------------------------------------ assembly

def build_body():
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    # centre-bottom placement helper
    def at(x, y, z, tilt_deg=0.0):
        return Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(tilt_deg), 4, 'X')

    # base (hidden except front/back/under cushions)
    pillow(bm, uv, 2.188, 0.936, 0.185, 0.07, 0.035, 0.022, nx=40, ny=16, nc=3, kt=2, nr=4, nw=3, nb=2,
           bulge=0.004, crown=0.0, lump=0.0015, wrink=0.0006, groove=0.0, pipe=0.0001, place=at(0, 0, 0.09), seed=1.0)
    # back shell
    pillow(bm, uv, 1.80, 0.155, 0.59, 0.05, 0.07, 0.02, nx=48, ny=3, nc=4, kt=0, nr=6, nw=5, nb=2,
           bulge=0.006, crown=0.004, lump=0.0025, wrink=0.001, pipe=0.0055, place=at(0, 0.390, 0.09), seed=2.0)
    # arms
    for sgn, sd in ((-1, 3.0), (1, 4.0)):
        pillow(bm, uv, 0.215, 0.930, 0.535, 0.075, 0.095, 0.025, nx=3, ny=26, nc=4, kt=0, nr=8, nw=4, nb=3,
               bulge=0.010, crown=0.0, lump=0.003, wrink=0.0011, pipe=0.0062, place=at(sgn * 0.9825, 0.0, 0.09), seed=sd)
    # seat cushions
    for i, x in enumerate((-0.59, 0.0, 0.59)):
        dz = (0.002, -0.003, 0.001)[i]
        pillow(bm, uv, 0.585, 0.575, 0.150, 0.060, 0.066, 0.025, nx=17, ny=17, nc=4, kt=5, nr=7, nw=2, nb=2,
               bulge=0.016, crown=0.016, sag=0.012, sag_c=(0.0, 0.03), sag_s=(0.17, 0.17), lump=0.0035, wrink=0.0013,
               place=at(x + (0.002, 0.0, -0.002)[i], -0.1665 + (0.0, 0.004, -0.002)[i], 0.258 + dz), seed=10.0 + i * 7.3)
    # back cushions (leaning ~7 deg)
    for i, x in enumerate((-0.59, 0.0, 0.59)):
        pillow(bm, uv, 0.585, 0.215, 0.405, 0.07, 0.075, 0.03, nx=17, ny=5, nc=4, kt=3, nr=7, nw=4, nb=2,
               bulge=0.016, crown=0.020, sag=0.004, sag_c=(0.0, 0.0), sag_s=(0.2, 0.08), lump=0.0035, wrink=0.0013,
               place=at(x, 0.185 + (0.004, -0.002, 0.0)[i], 0.355, (6.0, 8.2, 7.0)[i]), seed=30.0 + i * 5.1)
    return bm


def main():
    out = C.out_dir()
    C.remove_outputs(out, ['sofa.glb', 'sofa-preview.png'])
    C.reset_scene()
    C.log('building sofa')
    bm_body = build_body()
    body_me = C.mesh_from_bmesh(bm_body, 'sofa_body')
    plinth_me = C.mesh_from_bmesh(build_plinth(), 'sofa_plinth')
    mat_body, mat_wood = export_materials()
    body_me.materials.append(mat_body)
    plinth_me.materials.append(mat_wood)

    root = bpy.data.objects.new('asset:sofa', None)
    root.empty_display_type = 'PLAIN_AXES'
    C.link(root)
    body = bpy.data.objects.new('asset:sofa:body', body_me)
    plinth = bpy.data.objects.new('asset:sofa:plinth', plinth_me)
    C.link(body, root)
    C.link(plinth, root)
    for m in (mat_body, mat_wood):
        m.use_backface_culling = True
    body['mat'] = 'flagshipBoucle'
    plinth['mat'] = 'flagshipWalnut'

    C.report_tris('asset:sofa', [body, plinth], TRI_LIMIT)
    bb = [body.matrix_world @ Vector(c) for c in body.bound_box]
    ext = (max(v.x for v in bb) - min(v.x for v in bb), max(v.y for v in bb) - min(v.y for v in bb), max(v.z for v in bb))
    C.log('body extent W=%.3f D=%.3f top=%.3f' % ext)
    seat_top = max(v.co.z for v in body_me.vertices if -0.45 < v.co.y < 0.0 and 0.3 < v.co.z < 0.5 and abs(v.co.x) < 0.85)
    C.log('seat cushion top z=%.3f (target 0.42)' % seat_top)

    glb = os.path.join(out, 'sofa.glb')
    C.export_glb(glb, [root, body, plinth])
    if not os.path.isfile(glb):
        raise SystemExit('sofa.glb missing')

    # ---- preview
    pv_body, pv_wood = preview_materials()
    body_me.materials[0] = pv_body
    plinth_me.materials[0] = pv_wood
    scene = C.setup_cycles(samples=int(C.arg_value('--samples', 128)), w=1200, h=900)
    C.set_world((0.55, 0.50, 0.46), 0.14)
    C.add_cyclorama((0.34, 0.30, 0.27), back=2.6, radius=2.5)
    C.add_area('key', (-3.0, -2.6, 2.6), (0, 0, 0.3), 1.5, 420, (1.0, 0.94, 0.86), size_y=1.6)
    C.add_area('fill', (3.6, -2.4, 1.4), (0, 0, 0.4), 3.0, 90, (1.0, 0.80, 0.60))
    C.add_area('rim', (1.4, 2.6, 2.6), (0, 0, 0.5), 1.6, 220, (1.0, 0.93, 0.85))
    C.add_area('top', (0, -0.3, 4.2), (0, 0, 0.3), 3.0, 50, (1.0, 0.97, 0.92))
    cam = C.add_camera((-2.15, -2.75, 1.0), (0.0, 0.0, 0.33), lens=40)
    if C.has_flag('--detail'):
        dc = [float(v) for v in C.arg_value('--detail', '-1.35,-1.25,0.75,-0.95,-0.35,0.33,50').split(',')] if C.arg_value('--detail') else [-1.35, -1.25, 0.75, -0.95, -0.35, 0.33, 50]
        C.add_camera(dc[0:3], dc[3:6], lens=dc[6], name='detail')
        C.render_still(os.path.join(out, 'sofa-detail.png'))
        bpy.context.scene.camera = cam
    C.render_still(os.path.join(out, 'sofa-preview.png'))
    C.log(f"preview settings: {scene.cycles.samples} spp, denoise={scene.cycles.use_denoising}")
    C.log('sofa done')


main()
