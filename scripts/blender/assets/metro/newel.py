"""Threshold v2 escalator end assembly (glass-balustrade ending, no pier): glass end piece, handrail turnaround, inlet guard, deck nose, comb.

Blender -b --factory-startup --python scripts/blender/assets/metro/newel.py -- --out build/metro/assets
Node esc:newel (Blender Z up; glTF +Y up after export):
  origin   on the unit centreline at the END PLANE of the flight (u = 0 at the top end, u = run at the bottom end), at step-line height
           (v = 0 at the top end, v = -H at the bottom end): where escalators.ts starts a newel pier (gap 0.04 further out)
  +X       along the flight direction, away from the steps (the top end is the same node turned 180 degrees about Y)
  Y (Blender) / Z (glTF)  across the unit, symmetric: both balustrade ends (glass line |y| 0.62, deck |y| 0.505 .. 0.76) and the comb between
  children (all carry m['mat']):
    esc:newel:glass  (metroGlassClear)   glass end piece, D-shaped end, x .04 .. .56, end edge concentric inside the handrail semicircle
    esc:newel:rail   (metroSteelSatin)   handrail steel core (0.11 x 0.035 as the code profile) following the turnaround, under the rubber
    esc:newel:rubber (metroGlassBlack)   handrail rubber: the code ellipse (0.04 x 0.022, 12 sides): one R = .35 semicircle in the vertical plane, then back -x into the inlet mouth
    esc:newel:body   (metroSteelBrushed) deck nose (continues the code base, x .04 .. .40, rounded) + the inlet guard wedge (x -.10 .. .14, mouth face at x .14 facing +x, height .36) on it
    esc:newel:lip    (metroGlassBlack)   black rubber brush lip where the rail enters the guard
    esc:newel:comb   (metroSteelSatin)   toothed comb plate;  esc:newel:light (metroEmit) warm step-light line in a slot across it
Code keeps: base deck to x = .04, glass to x = .04 (glassOverrun), rail steel + rubber to x = .26 (railOverrun), steps, truss, skirt strip.
GLB replaces: the code newel piers and noses, the handrail loop tubes, and the champagne combplate.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as C  # noqa: E402
import metro_kit as K  # noqa: E402
import gate as GT  # noqa: E402

# ---- values mirrored from src/layoutMetro.ts ESCALATOR_VIS and src/world/metro/escalators.ts ESC_DETAIL; edit there first, then here ----
V = dict(skirtX=0.505, baseOuterX=0.76, baseTop=0.07, baseBottom=-0.3, glassX=0.62, glassThickness=0.012, glassTop=0.96,
         railProfileHalf=0.055, railProfileBottom=0.925, railProfileTop=0.96, rubberHalfW=0.04, rubberHalfH=0.022, rubberCentreV=0.978,
         newelLength=0.4, handrailLoopR=0.1, stepHalfWidth=0.497, combBody=0.4, combTeeth=0.1, combThickness=0.012)
D = dict(newelGap=0.04, railOverrun=0.26, glassOverrun=0.04, rubberSides=12, combPitch=0.019, combToothW=0.0105, plateTop=0.008)
# ---- design values of this model ----
N = dict(
    R=0.35,                     # handrail turnaround radius (centreline, vertical plane); top at the code rubber centre .978
    top_nom=0.36,               # guard height at the mouth face
    guard_xs=-0.10, guard_front=0.14, guard_x0=-0.08, guard_x1=0.11, guard_hw=0.105, n_front=3.0, guard_r=0.018,
    deck_xc=0.20, deck_n=2.3,
    steel_in0=0.018, steel_in1=0.053,    # steel profile spans these distances below the rubber centreline (v .96 .. .925 under .978)
    rubber_end=0.12, steel_end=0.145,
    comb_slot_x0=0.021, comb_slot_x1=0.0275, comb_bevel=0.0016,
)
TRI_LIMITS = {'esc:newel': 8000}
C0 = V['skirtX'] + (V['baseOuterX'] - V['skirtX']) / 2     # pier centre across
HW = (V['baseOuterX'] - V['skirtX']) / 2


# ------------------------------------------------------------------ materials

def materials():
    rubber = K.black_glass('newelRubber')
    b = next(n for n in rubber.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 0.5           # preview only: handrail rubber is a satin black; the runtime tag is metroGlassBlack
    brushed = K.brushed_steel()
    satin = K.satin_steel()
    for n in satin.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            n.inputs['Roughness'].default_value = 0.30
    return dict(brushed=brushed, satin=satin, rubber=rubber, boot=K.black_glass('newelBoot'), clear=K.clear_glass(),
                emit=K.emitter('newelEmit', (1.0, 0.70, 0.40), 12.0))


# ------------------------------------------------------------------ plan outlines

def spow(v, p):
    return math.copysign(abs(v) ** p, v)


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def superellipse(xc, yc, ab, af, hw, nb, nf, count=48, sgn=1):
    """CCW outline stations (GT.St with outward unit normals) of a superellipse that is `ab` long behind xc (exponent nb) and `af` ahead (nf)."""
    pts = []
    for k in range(count):
        th = 2 * math.pi * k / count
        c, s = math.cos(th), math.sin(th)
        n, a = (nf, af) if c >= 0 else (nb, ab)
        pts.append((xc + a * spow(c, 2.0 / n), hw * spow(s, 2.0 / n)))
    if sgn < 0:       # mirrored side keeps CCW order
        pts = [(x, -y) for x, y in reversed(pts)]
    return stations(pts, yc * sgn)


def stations(pts, yoff=0.0):
    out = []
    n = len(pts)
    for i in range(n):
        x0, y0 = pts[i - 1]
        x1, y1 = pts[(i + 1) % n]
        tx, ty = x1 - x0, y1 - y0
        L = math.hypot(tx, ty) or 1.0
        out.append(GT.St(pts[i][0], pts[i][1] + yoff, ty / L, -tx / L))
    return out


def miter_stations(pts):
    """Closed CCW polygon -> stations whose normal is the miter vector (length 1/cos(half angle)) so insets stay uniform at corners."""
    out = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        a = (p1[0] - p0[0], p1[1] - p0[1])
        b = (p2[0] - p1[0], p2[1] - p1[1])
        la, lb = math.hypot(*a) or 1.0, math.hypot(*b) or 1.0
        na = (a[1] / la, -a[0] / la)
        nb = (b[1] / lb, -b[0] / lb)
        mx, my = na[0] + nb[0], na[1] + nb[1]
        d = 1.0 + na[0] * nb[0] + na[1] * nb[1]
        out.append(GT.St(p1[0], p1[1], mx / max(d, 1e-6), my / max(d, 1e-6)))
    return out


def round_arc(r, z0, steps):
    return [(z, d, 0) for z, d, _ in GT.bevel_arc(r, 0.0, z0, up=True, steps=steps)]




def merge(dst, src):
    mp = {}
    for v in src.verts:
        mp[v] = dst.verts.new(v.co)
    for f in src.faces:
        dst.faces.new([mp[v] for v in f.verts]).smooth = f.smooth
    src.free()
    return dst


# ------------------------------------------------------------------ balustrade end

def sweep_bm(path, section, cap=True):
    """path: [(x, z, nx, nz)] stations (n = outward normal in the XZ plane); section: [(a, b)] a = across offset, b = offset along n.
    Closed section ring per station, quads between, flat caps. Returns bmesh at y = 0 (shift y after)."""
    bm = bmesh.new()
    rows = []
    for x, z, nx, nz in path:
        rows.append([bm.verts.new((x + nx * b, a, z + nz * b)) for a, b in section])
    m = len(section)
    for i in range(len(rows) - 1):
        for k in range(m):
            kk = (k + 1) % m
            bm.faces.new((rows[i][k], rows[i][kk], rows[i + 1][kk], rows[i + 1][k]))
    if cap:
        bm.faces.new(rows[-1])
        bm.faces.new(rows[0][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def turn_path(x_end):
    """Handrail centreline in the vertical plane (director diagram): top run (code) ends at x0 = railOverrun; a constant-radius
    semicircle R centred (x0, zc) with its top at the code rubber centre v .978; then straight back (-x) along its bottom to x_end."""
    R, x0, zc = N['R'], D['railOverrun'], V['rubberCentreV'] - N['R']
    pts = []
    for i in range(37):
        th = math.radians(90.0 - 180.0 * i / 36)
        pts.append((x0 + R * math.cos(th), zc + R * math.sin(th), math.cos(th), math.sin(th)))
    pts.append((x_end, zc - R, 0.0, -1.0))
    return pts


def shift_y(bm, dy):
    for v in bm.verts:
        v.co.y += dy


def rubber_bm(sgn):
    n = D['rubberSides']
    sec = [(V['rubberHalfW'] * math.cos(2 * math.pi * k / n), V['rubberHalfH'] * math.sin(2 * math.pi * k / n)) for k in range(n)]
    bm = sweep_bm(turn_path(N['rubber_end']), sec)
    shift_y(bm, sgn * V['glassX'])
    return bm


def steel_bm(sgn):
    hw, b0, b1, c = V['railProfileHalf'], -N['steel_in1'], -N['steel_in0'], 0.003
    sec = [(-hw + c, b0), (hw - c, b0), (hw, b0 + c), (hw, b1 - c), (hw - c, b1), (-hw + c, b1), (-hw, b1 - c), (-hw, b0 + c)]
    bm = sweep_bm(turn_path(N['steel_end']), sec)
    shift_y(bm, sgn * V['glassX'])
    return bm


def glass_bm(sgn):
    """D-shaped glass end: continues the code glass from x .04; top follows the steel core underside (z .925); the end edge is an arc concentric
    with the handrail semicircle (radius R - steel_in1) sitting just inside the loop; its lower run ends inside the inlet guard."""
    R, x0c = N['R'] - N['steel_in1'], D['railOverrun']
    zc = V['rubberCentreV'] - N['R']
    zt = V['railProfileBottom']
    prof = [(D['glassOverrun'], V['baseTop']), (N['guard_front'] - 0.01, V['baseTop']), (N['guard_front'] - 0.01, zc - R), (x0c, zc - R)]
    for i in range(1, 36):
        th = math.radians(-90 + 180.0 * i / 36)
        prof.append((x0c + R * math.cos(th), zc + R * math.sin(th)))
    prof.append((x0c, zt))
    prof.append((D['glassOverrun'], zt))
    t = V['glassThickness']
    bm = bmesh.new()
    va = [bm.verts.new((x, -t / 2, z)) for x, z in prof]
    vb = [bm.verts.new((x, t / 2, z)) for x, z in prof]
    m = len(prof)
    for i in range(m):
        j = (i + 1) % m
        bm.faces.new((va[i], vb[i], vb[j], va[j]))
    bm.faces.new(va[::-1])
    bm.faces.new(vb)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shift_y(bm, sgn * V['glassX'])
    return bm


def guard_height(x):
    return smoothstep(N['guard_x0'], N['guard_x1'], x)


def body_bm(sgn):
    """Deck nose (x .04 .. .40, rounded plan, the code base section) + the inlet guard wedge: mouth face at x = guard_front facing +x,
    height .07 -> .36 tapering back toward the steps."""
    r = 0.010
    st = superellipse(N['deck_xc'], 0.5 * (V['skirtX'] + V['baseOuterX']), N['deck_xc'] - D['newelGap'], V['newelLength'] - N['deck_xc'],
                      (V['baseOuterX'] - V['skirtX']) / 2, 6.0, N['deck_n'], count=48, sgn=sgn)
    rings = [(V['baseBottom'], 0.0, 0), (V['baseTop'] - r, 0.0, 0)] + [(z, d, 0) for z, d, _ in GT.bevel_arc(r, 0.0, V['baseTop'], up=True, steps=(30, 60, 90))]
    deck, _ = GT.loft(st, rings, None, 0.0, cap_bot=False)
    z0, ztop, gr = 0.06, N['top_nom'], N['guard_r']
    xs, xf = N['guard_xs'], N['guard_front']
    st2 = superellipse(xs + (xf - xs) * 0.55, V['glassX'], (xf - xs) * 0.55, (xf - xs) * 0.45, N['guard_hw'], 6.0, N['n_front'], count=44, sgn=sgn)
    rings2 = [(z0, 0.0, 0), (ztop - gr - 0.01, 0.0, 0)] + [(z, d, 0) for z, d, _ in GT.bevel_arc(gr, 0.0, ztop, up=True, steps=(20, 40, 60, 80, 90))]
    guard, _ = GT.loft(st2, rings2, None, 0.0, cap_bot=False)
    for v in guard.verts:
        v.co.z = z0 + (v.co.z - z0) * guard_height(v.co.x)
    bmesh.ops.remove_doubles(guard, verts=guard.verts, dist=2e-5)
    bmesh.ops.dissolve_degenerate(guard, dist=2e-5, edges=guard.edges)
    GT.clean(deck)
    GT.clean(guard)
    merge(deck, guard)
    return deck


def lip_bm(sgn):
    """Black rubber brush lip ringing the mouth: a soft rounded-rect collar protruding from the +x face at the rail entry."""
    zc = V['rubberCentreV'] - 2 * N['R']
    hw, hh, c = 0.056, 0.034, 0.014
    sec = []
    for (cx, cy, a0) in ((hw - c, hh - c, 0), (-hw + c, hh - c, 90), (-hw + c, -hh + c, 180), (hw - c, -hh + c, 270)):
        for k in range(5):
            a = math.radians(a0 + 90.0 * k / 4)
            sec.append((cx + c * math.cos(a), cy + c * math.sin(a)))
    xf = N['guard_front']
    path = [(xf - 0.02, zc, 0.0, 1.0), (xf + 0.010, zc, 0.0, 1.0)]
    bm = sweep_bm(path, sec)
    for v in bm.verts:           # front rolls in: shrink the last ring toward the rail
        if v.co.x > xf + 0.005:
            v.co.y = (v.co.y - 0) * 0.86
            v.co.z = zc + (v.co.z - zc) * 0.82
    shift_y(bm, sgn * V['glassX'])
    return bm


# ------------------------------------------------------------------ comb

def comb_outline(x_back, x_front):
    """Comb outline CCW (x = along the flight, y = across): solid from x_back to 0, teeth reaching to -combTeeth, then back."""
    hw = V['stepHalfWidth']
    nT = round(2 * hw / D['combPitch'])
    pitch = 2 * hw / nT
    tw = D['combToothW']
    tl = V['combTeeth'] if x_front is None else x_front
    pts = [(x_back, hw), (x_back, -hw)]
    # run across the front (teeth side) from -hw to +hw
    pts.append((0.0, -hw))
    for i in range(nT):
        yc = -hw + (i + 0.5) * pitch
        pts += [(0.0, yc - tw / 2), (-tl, yc - tw / 2), (-tl, yc + tw / 2), (0.0, yc + tw / 2)]
    pts.append((0.0, hw))
    # ensure CCW (x up-axis: x right, y up in this plan -> signed area positive)
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    if area < 0:
        pts.reverse()
    # drop duplicate points
    out = []
    for p in pts:
        if not out or abs(p[0] - out[-1][0]) > 1e-9 or abs(p[1] - out[-1][1]) > 1e-9:
            out.append(p)
    if abs(out[0][0] - out[-1][0]) < 1e-9 and abs(out[0][1] - out[-1][1]) < 1e-9:
        out.pop()
    return out


def build_comb(M, root):
    th, top, bv = V['combThickness'], D['plateTop'], N['comb_bevel']
    objs = []
    # teeth piece: the solid root strip x 0 .. slot_x0 plus the teeth; body: slot_x1 .. combBody
    rows = []
    pts = comb_outline(N['comb_slot_x0'], None)
    st = miter_stations(pts)
    rings = [(top - th, 0.0, 0), (top - bv * 1.4, 0.0, 0), (top, bv, 0)]
    bm, _ = GT.loft(st, rings, None, 0.0, cap_bot=False)
    GT.clean(bm)
    # body plate (rectangle with rounded far corners) with the far edge rolling down onto the landing
    hw = V['stepHalfWidth']
    x0, x1 = N['comb_slot_x1'], V['combBody']
    rc = 0.02
    body = [(x0, -hw), (x1 - rc, -hw)]
    for k in range(1, 5):
        a = math.pi / 2 * k / 5
        body.append((x1 - rc + rc * math.sin(a), -hw + rc - rc * math.cos(a)))
    body += [(x1, -hw + rc), (x1, hw - rc)]
    for k in range(1, 5):
        a = math.pi / 2 * k / 5
        body.append((x1 - rc + rc * math.cos(a), hw - rc + rc * math.sin(a)))
    body += [(x1 - rc, hw), (x0, hw)]
    st2 = miter_stations(body)
    rings2 = [(top - th, 0.0, 0), (top - bv * 1.4, 0.0, 0), (top, bv, 0)]
    bm2, _ = GT.loft(st2, rings2, None, 0.0, cap_bot=False)
    GT.clean(bm2)
    merge(bm, bm2)
    objs.append(GT.new_obj('esc:newel:comb', bm, M['satin'], root, axes=((0, 0, 1),)))
    # warm step-light line in the slot between the two pieces
    sl0, sl1 = N['comb_slot_x0'] + 0.0012, N['comb_slot_x1'] - 0.0012
    lb = bmesh.new()
    zl0, zl1 = 0.0015, 0.0071
    pts_l = [(sl0, -hw + 0.001, zl0), (sl1, -hw + 0.001, zl0), (sl1, hw - 0.001, zl0), (sl0, hw - 0.001, zl0)]
    vb = [lb.verts.new(p) for p in pts_l]
    vt = [lb.verts.new((p[0], p[1], zl1)) for p in pts_l]
    for i in range(4):
        j = (i + 1) % 4
        lb.faces.new((vb[i], vb[j], vt[j], vt[i]))
    lb.faces.new(vt)
    lb.faces.new(vb[::-1])
    bmesh.ops.recalc_face_normals(lb, faces=lb.faces)
    objs.append(GT.new_obj('esc:newel:light', lb, M['emit'], root, do_finish=False))
    return objs



# ------------------------------------------------------------------ assemble

def build_all():
    M = materials()
    root = GT.root_empty('esc:newel')
    acc = {k: bmesh.new() for k in ('glass', 'rail', 'rubber', 'body', 'lip')}
    for sgn in (1, -1):
        merge(acc['glass'], glass_bm(sgn))
        merge(acc['rail'], steel_bm(sgn))
        merge(acc['rubber'], rubber_bm(sgn))
        merge(acc['body'], body_bm(sgn))
        merge(acc['lip'], lip_bm(sgn))
    objs = [
        GT.new_obj('esc:newel:glass', acc['glass'], M['clear'], root, do_finish=False),
        GT.new_obj('esc:newel:rail', acc['rail'], M['satin'], root),
        GT.new_obj('esc:newel:rubber', acc['rubber'], M['rubber'], root, do_finish=False),
        GT.new_obj('esc:newel:body', acc['body'], M['brushed'], root, axes=((0, 0, 1),)),
        GT.new_obj('esc:newel:lip', acc['lip'], M['boot'], root),
    ]
    for o in objs:
        for p in o.data.polygons:
            if o.name.endswith(('rubber', 'glass')):
                p.use_smooth = o.name.endswith('rubber')
    objs += build_comb(M, root)
    return M, {'esc:newel': (root, objs)}


def main():
    out = C.out_dir()
    C.remove_outputs(out, ['newel.glb'])
    C.reset_scene()
    M, parts = build_all()
    for name, (root, objs) in parts.items():
        C.report_tris(name, objs, TRI_LIMITS[name])
    glb = os.path.join(out, 'newel.glb')
    allobjs = []
    for root, objs in parts.values():
        allobjs += [root] + objs
    C.export_glb(glb, allobjs)
    if not os.path.isfile(glb):
        raise SystemExit('newel.glb missing')
    C.log('newel done')


if __name__ == '__main__':
    main()
