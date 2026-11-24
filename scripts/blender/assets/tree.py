"""Multi-stem Japanese maple study (5.5 m), built entirely by script.

Skeleton: 4 stems seeded at a shared root flare, then grown by space colonisation towards attraction points laid out in
layered, slightly weeping horizontal tiers (the umbrella crown of Acer palmatum). Radii follow the pipe model,
thin branches droop under gravity. Bark is a hand-meshed tapering tube network (the beveled-curve look without the
curve datablock) with world-scale UVs; the bark texture is a procedural shader baked with Cycles to 1k images.
Leaves are alpha-tested folded cards clustered at twig tips; their atlas (9 palmate 5/7-lobe leaves, red to gold) is drawn
with numpy.

Blender -b --factory-startup --python scripts/blender/assets/tree.py -- --out build/flagship/assets
Objects: asset:tree (empty) > asset:tree:wood (extras.mat asset:bark), asset:tree:leaves (extras.mat asset:leaf).
"""
import math
import os
import random
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector, noise  # noqa: E402
from mathutils.kdtree import KDTree  # noqa: E402

import common as C  # noqa: E402

TRI_LIMIT = 150000
SEED = int(C.arg_value('--seed', 11))
RNG = random.Random(SEED)
HEIGHT = 5.5
N_STEMS = 4
ATLAS = 1024
CELL = ATLAS // 3


# ====================================================================== skeleton (space colonisation)

class Skeleton:
    def __init__(self):
        self.pos = []
        self.parent = []

    def add(self, p, parent):
        self.pos.append(Vector(p))
        self.parent.append(parent)
        return len(self.pos) - 1


ZS = 3.0  # vertical stretch for attraction distances -> branches prefer the horizontal


def scaled(v):
    return (v.x, v.y, v.z * ZS)


TIERS = []
TIER_PHASE = {}


def tier_snap(p, strength=0.55, max_shift=0.16):
    """Pull a leaf site towards the nearest crown tier plane so foliage reads as layered plates."""
    if not TIERS:
        return p
    rr = math.hypot(p.x, p.y)
    a = math.atan2(p.y, p.x)
    best, bz = 1e9, p.z
    for (zc, R, _), ph in zip(TIERS, TIER_PHASE.values()):
        wave = 0.16 * math.sin(a * 3 + ph) + 0.09 * math.sin(a * 5 + ph * 2)
        zt = zc + wave - 0.42 * (min(rr / R, 1.2)) ** 3.2 * 0.8
        if abs(zt - p.z) < best:
            best, bz = abs(zt - p.z), zt
    dz = max(-max_shift, min(max_shift, (bz - p.z) * strength))
    return Vector((p.x, p.y, p.z + dz))


def make_attractors(n_total):
    tiers = [(1.75, 2.05, 0.9), (2.30, 2.55, 1.0), (2.85, 2.80, 1.05), (3.40, 2.85, 1.05), (3.95, 2.75, 1.0),
             (4.40, 2.50, 0.9), (4.75, 2.15, 0.8), (5.03, 1.65, 0.7), (5.24, 0.95, 0.4)]
    TIERS[:] = tiers
    w = [t[1] ** 2 * t[2] for t in tiers]
    sw = sum(w)
    pts = []
    for (zc, R, _), wi in zip(tiers, w):
        n = int(n_total * wi / sw)
        phase = RNG.random() * 6.28
        TIER_PHASE[zc] = phase
        for _ in range(n):
            a = RNG.random() * math.tau
            u = RNG.random()
            rr = R * (0.34 + 0.66 * u ** 0.50)
            # tier surface undulates; outer edge weeps
            wave = 0.16 * math.sin(a * 3 + phase) + 0.09 * math.sin(a * 5 + phase * 2)
            droop = 0.42 * (rr / R) ** 3.2
            z = zc + wave - droop + RNG.gauss(0, 0.085)
            pts.append(Vector((rr * math.cos(a), rr * math.sin(a), max(z, 1.3))))
    return pts


def grow(attractors, D=0.088, infl=0.95, kill=0.21, max_it=600):
    sk = Skeleton()
    az0 = RNG.random() * math.tau
    for k in range(N_STEMS):
        a = az0 + math.tau * k / N_STEMS + RNG.uniform(-0.25, 0.25)
        lean = math.radians(RNG.uniform(11, 21))
        d = Vector((math.sin(lean) * math.cos(a), math.sin(lean) * math.sin(a), math.cos(lean)))
        p = Vector((0.07 * math.cos(a), 0.07 * math.sin(a), -0.12))
        prev = -1
        target_z = RNG.uniform(1.15, 1.7)
        s = RNG.random() * 10
        while p.z < target_z:
            prev = sk.add(p, prev)
            curl = Vector((noise.noise(Vector((p.x * 1.7 + s, p.y * 1.7, p.z * 1.7))),
                           noise.noise(Vector((p.x * 1.7, p.y * 1.7 + s, p.z * 1.7 + 5))), 0.0)) * 0.55
            d = (d + curl * 0.45 + Vector((0, 0, 0.10))).normalized()
            p = p + d * D
        sk.add(p, prev)

    def node_dir(i):
        par = sk.parent[i]
        if par < 0:
            return Vector((0, 0, 1))
        return (sk.pos[i] - sk.pos[par]).normalized()

    atts = list(attractors)
    for it in range(max_it):
        kd = KDTree(len(sk.pos))
        for i, p in enumerate(sk.pos):
            kd.insert(scaled(p), i)
        kd.balance()
        acc, cnt, keep = {}, {}, []
        for a in atts:
            co, idx, dist = kd.find(scaled(a))
            if dist < kill:
                continue
            keep.append(a)
            if dist < infl:
                v = (a - sk.pos[idx]).normalized()
                acc[idx] = acc.get(idx, Vector((0, 0, 0))) + v
                cnt[idx] = cnt.get(idx, 0) + 1
        atts = keep
        if not acc:
            break
        for idx, v in acc.items():
            nd = node_dir(idx)
            jit = Vector((RNG.gauss(0, 1), RNG.gauss(0, 1), RNG.gauss(0, 1))) * 0.10
            dv = (v.normalized() + nd * 0.40 + jit)
            if dv.length < 1e-6:
                continue
            dv.z *= 0.72
            dv.normalize()
            sk.add(sk.pos[idx] + dv * D, idx)
    C.log(f'space colonisation: {len(sk.pos)} nodes, {it + 1} iterations, {len(atts)} unreached attractors')
    return sk


def children_of(sk):
    ch = [[] for _ in sk.pos]
    for i, p in enumerate(sk.parent):
        if p >= 0:
            ch[p].append(i)
    return ch


def prune_stubs(sk, min_len=0.16):
    """Remove short terminal twigs (< min_len from the tip back to the previous fork)."""
    ch = children_of(sk)
    dead = set()
    for i in range(len(sk.pos)):
        if ch[i]:
            continue
        chain, n, length = [i], i, 0.0
        while True:
            par = sk.parent[n]
            if par < 0:
                break
            length += (sk.pos[n] - sk.pos[par]).length
            if len(ch[par]) != 1:
                break
            n = par
            chain.append(n)
        if length < min_len and sk.parent[n] >= 0 and len(ch[sk.parent[n]]) > 1:
            dead.update(chain)
    remap, npos, npar = {}, [], []
    for i, p in enumerate(sk.pos):
        if i in dead:
            continue
        remap[i] = len(npos)
        npos.append(p)
        npar.append(remap[sk.parent[i]] if sk.parent[i] >= 0 else -1)
    sk.pos, sk.parent = npos, npar
    C.log(f'pruned {len(dead)} stub nodes -> {len(sk.pos)}')


def smooth(sk, passes=3, lam=0.5):
    ch = children_of(sk)
    for _ in range(passes):
        newp = [p.copy() for p in sk.pos]
        for i in range(len(sk.pos)):
            if sk.parent[i] < 0 or not ch[i] or sk.pos[i].z < 0.5:
                continue
            nb = [sk.pos[sk.parent[i]]] + [sk.pos[c] for c in ch[i]]
            avg = sum(nb, Vector((0, 0, 0))) / len(nb)
            newp[i] = sk.pos[i].lerp(avg, lam)
        sk.pos = newp


def compute_radii(sk, r_tip=0.0026, n=2.35, grow_per_m=0.0030):
    ch = children_of(sk)
    r = [0.0] * len(sk.pos)
    for i in range(len(sk.pos) - 1, -1, -1):
        if not ch[i]:
            r[i] = r_tip
        else:
            s = sum(r[c] ** n for c in ch[i]) ** (1.0 / n)
            seg = sum((sk.pos[c] - sk.pos[i]).length for c in ch[i]) / len(ch[i])
            r[i] = s + grow_per_m * seg
    return r


def droop(sk, r, amp=0.062):
    """Gravity: thin, long branches sag. Offset depends only on path length s and radius, so it stays continuous."""
    s = [0.0] * len(sk.pos)
    for i in range(len(sk.pos)):
        par = sk.parent[i]
        s[i] = 0.0 if par < 0 else s[par] + (sk.pos[i] - sk.pos[par]).length
    for i, p in enumerate(sk.pos):
        if p.z < 1.2:
            continue
        w = max(0.0, 1.0 - r[i] / 0.04) ** 1.5
        hdist = math.hypot(p.x, p.y)
        dz = amp * (hdist ** 2) * w * (0.4 + 0.6 * min(1.0, max(s[i] - 1.0, 0.0) / 2.5))
        p.z = max(p.z - dz, min(p.z, 1.15))


# ====================================================================== wood mesh

def sides_for(r):
    if r >= 0.05:
        return 12
    if r >= 0.028:
        return 10
    if r >= 0.014:
        return 8
    if r >= 0.007:
        return 6
    if r >= 0.0035:
        return 5
    return 4


def extract_chains(sk, r):
    ch = children_of(sk)
    chains = []
    for i in range(len(sk.pos)):
        par = sk.parent[i]
        if par >= 0 and len(ch[par]) < 2:
            continue
        pts, rad = [], []
        if par >= 0:
            pts.append(sk.pos[par])
            rad.append(r[i])
        n = i
        while True:
            pts.append(sk.pos[n])
            rad.append(r[n])
            if len(ch[n]) != 1:
                break
            n = ch[n][0]
        chains.append((pts, rad, par < 0))
    return chains


def thin_chain(pts, rad, keep_every=2, thr=0.0075):
    """Drop interior points of very thin runs (they are long, nearly straight twig sections)."""
    if len(pts) < 5 or max(rad) > thr:
        return pts, rad
    idx = [0] + [i for i in range(1, len(pts) - 1) if i % keep_every == 0] + [len(pts) - 1]
    return [pts[i] for i in idx], [rad[i] for i in idx]


def build_tube(bm, uv, pts, rad, is_stem, tile=0.45, flare=True):
    n = len(pts)
    if n < 2:
        return
    sides = sides_for(max(rad))
    # parallel-transport frames
    t0 = (pts[1] - pts[0]).normalized()
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    nrm = t0.cross(ref).normalized()
    rows, run = [], 0.0
    vcoord = []
    uo, vo = RNG.random(), RNG.random() * 10
    s_acc = 0.0
    for i in range(n):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[i] - pts[i - 1]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        nrm = (nrm - t * nrm.dot(t))
        if nrm.length < 1e-6:
            nrm = t.cross(Vector((1, 0.3, 0.2))).normalized()
        nrm.normalize()
        bn = t.cross(nrm).normalized()
        rr = rad[i] * (1.0 + 0.10 * noise.noise(Vector((pts[i].x * 2.3 + uo * 9, pts[i].y * 2.3, pts[i].z * 2.3))) * min(1.0, rad[i] / 0.02))
        if i > 0:
            s_acc += (pts[i] - pts[i - 1]).length
        if is_stem and flare:
            rr *= 1.0 + 0.62 * math.exp(-max(s_acc - 0.12, 0.0) / 0.22)
        circ = math.tau * rr
        ring = []
        for k in range(sides):
            a = math.tau * k / sides
            ring.append(bm.verts.new(pts[i] + (nrm * math.cos(a) + bn * math.sin(a)) * rr))
        rows.append(ring)
        if i > 0:
            run += (pts[i] - pts[i - 1]).length / max(0.5 * (circ + prev_circ), 0.11)
        prev_circ = circ
        vcoord.append(run)
    n_u = lambda rr: max(1, round(math.tau * rr / 0.30))  # noqa: E731
    nu = n_u(max(rad) * 1.0)
    for i in range(n - 1):
        for k in range(sides):
            k1 = (k + 1) % sides
            f = bm.faces.new((rows[i][k], rows[i][k1], rows[i + 1][k1], rows[i + 1][k]))
            f.smooth = True
            us = [k, k + 1 if k1 else sides, k + 1 if k1 else sides, k]
            vs = [vcoord[i], vcoord[i], vcoord[i + 1], vcoord[i + 1]]
            for lp, uu, vv in zip(f.loops, us, vs):
                lp[uv].uv = (uu / sides * nu + uo, vv / tile * 0.5 + vo)
    # tip
    tp = pts[-1] + (pts[-1] - pts[-2]).normalized() * rad[-1] * 2.0
    tv = bm.verts.new(tp)
    for k in range(sides):
        k1 = (k + 1) % sides
        f = bm.faces.new((rows[-1][k], rows[-1][k1], tv))
        f.smooth = True
        for lp in f.loops:
            lp[uv].uv = ((k + 0.5) / sides * nu + uo, vcoord[-1] / tile * 0.5 + vo)
    # root cap (buried)
    if is_stem:
        f = bm.faces.new(list(reversed(rows[0])))
        for lp in f.loops:
            lp[uv].uv = (0.5, 0.5)


def root_spurs(sk, r):
    """Short buttress roots splaying from each stem base."""
    spurs = []
    ch = children_of(sk)
    roots = [i for i in range(len(sk.pos)) if sk.parent[i] < 0]
    for ri in roots:
        base = sk.pos[ri]
        r0 = r[ri]
        n_sp = RNG.choice((2, 3))
        a0 = math.atan2(base.y, base.x) + RNG.uniform(-0.5, 0.5)
        for j in range(n_sp):
            a = a0 + math.tau * j / n_sp + RNG.uniform(-0.35, 0.35)
            length = RNG.uniform(0.35, 0.65)
            pts, rad = [], []
            p = Vector((base.x, base.y, 0.10))
            d = Vector((math.cos(a), math.sin(a), -0.16))
            steps = 5
            for s in range(steps + 1):
                pts.append(p.copy())
                rad.append(max(r0 * (0.62 * (1 - s / steps) ** 1.3) + 0.012, 0.010))
                p = p + d.normalized() * (length / steps)
                d = (d + Vector((RNG.gauss(0, 0.12), RNG.gauss(0, 0.12), -0.05))).normalized()
            spurs.append((pts, rad))
    return spurs


# ====================================================================== leaves

def vnoise(n, cells, seed):
    rng = np.random.default_rng(seed)
    g = rng.random((cells + 1, cells + 1))
    xs = np.linspace(0, cells, n, endpoint=False)
    i0 = xs.astype(int)
    f = xs - i0
    f = f * f * (3 - 2 * f)
    a = g[i0][:, i0] * (1 - f)[None, :] * (1 - f)[:, None]
    b = g[i0][:, i0 + 1] * f[None, :] * (1 - f)[:, None]
    c = g[i0 + 1][:, i0] * (1 - f)[None, :] * f[:, None]
    d = g[i0 + 1][:, i0 + 1] * f[None, :] * f[:, None]
    return a + b + c + d


PALETTES = [
    # (inner, outer, vein)  sRGB
    ((0.66, 0.11, 0.07), (0.40, 0.05, 0.05), (0.86, 0.34, 0.13)),   # crimson
    ((0.82, 0.15, 0.06), (0.54, 0.06, 0.04), (0.97, 0.45, 0.13)),   # red
    ((0.86, 0.20, 0.06), (0.58, 0.07, 0.04), (1.00, 0.52, 0.16)),   # scarlet
    ((0.93, 0.32, 0.06), (0.68, 0.11, 0.03), (1.00, 0.66, 0.20)),   # orange-red
    ((0.96, 0.46, 0.07), (0.76, 0.19, 0.04), (1.00, 0.76, 0.28)),   # amber
    ((0.94, 0.62, 0.11), (0.80, 0.30, 0.05), (1.00, 0.87, 0.42)),   # gold
    ((0.48, 0.07, 0.08), (0.27, 0.03, 0.05), (0.72, 0.22, 0.12)),   # burgundy
    ((0.88, 0.40, 0.07), (0.62, 0.13, 0.04), (1.00, 0.70, 0.24)),   # tangerine
    ((0.80, 0.66, 0.12), (0.68, 0.28, 0.05), (0.96, 0.90, 0.42)),   # gold-green edge
]
LOBES = [5, 7, 5, 7, 7, 5, 7, 5, 7]
SINUS = [0.46, 0.34, 0.52, 0.40, 0.30, 0.48, 0.36, 0.42, 0.33]


def draw_leaf_cell(idx, ss=3):
    S = CELL
    n = S * ss
    rng = np.random.default_rng(100 + idx)
    ys, xs = np.mgrid[0:n, 0:n]
    px = (xs + 0.5) / ss
    py = (ys + 0.5) / ss
    cx, cy = S * 0.5, S * 0.36
    dx, dy = px - cx, py - cy
    rho = np.hypot(dx, dy)
    theta = np.arctan2(dx, dy)
    R = S * 0.425
    N = LOBES[idx]
    Ac = 1.22 if N == 5 else 1.42
    A_tot = Ac + 0.62
    cen = np.linspace(-Ac, Ac, N) + rng.uniform(-0.04, 0.04, N)
    spacing = (2 * Ac) / (N - 1)
    hw = spacing * 0.64
    floor_r = R * SINUS[idx]
    r = np.zeros_like(rho)
    near = np.full(rho.shape, 1e9)
    near_k = np.zeros(rho.shape, dtype=int)
    L = []
    for k in range(N):
        Lk = R * (1.0 - 0.30 * (abs(cen[k]) / Ac) ** 1.6) * rng.uniform(0.94, 1.05)
        L.append(Lk)
        dth = np.abs(theta - cen[k])
        t = np.clip(dth / hw, 0, 1)
        lobe = floor_r + (Lk - floor_r) * (1 - t) ** 0.78
        r = np.maximum(r, np.where(dth < hw, lobe, 0.0))
        sel = dth < near
        near = np.where(sel, dth, near)
        near_k = np.where(sel, k, near_k)
    fade = np.clip((A_tot - np.abs(theta)) / 0.30, 0, 1) ** 0.6
    r = np.maximum(r, floor_r * fade)
    # serration
    tooth = np.sin((rho / (S * 0.030) + theta * 4.3) * math.tau) * (S * 0.006)
    s = (r - rho) + tooth * np.clip(rho / (S * 0.2), 0, 1)
    alpha = np.clip(s * 0.55 * ss / 2 + 0.5, 0, 1) * (np.abs(theta) < A_tot + 0.05)
    # petiole
    pet_x = np.clip(2.1 - np.abs(dx), 0, 1)
    pet_y = ((py > cy - S * 0.20) & (py < cy + S * 0.02)).astype(float)
    alpha = np.maximum(alpha, pet_x * pet_y)
    # veins
    dk = theta - cen[near_k]
    uu = rho * np.cos(dk)
    vv = rho * np.sin(dk)
    main = np.clip(1.5 - np.abs(vv), 0, 1) * (uu > 0) * (rho < np.array(L)[near_k] * 0.96)
    sp = S * 0.058
    ph = (uu - np.abs(vv) * 0.95) / sp
    sec = np.clip(1.0 - np.abs(ph - np.round(ph)) * sp * 0.85, 0, 1) ** 2 * (rho > S * 0.07) * (uu > 0)
    sec *= np.clip(1.0 - np.abs(vv) / (hw * rho + 1.0) * 0.95, 0, 1) * 0.55
    vein = np.clip(main * 0.85 + sec, 0, 1) * (alpha > 0.2)
    # colour
    inner, outer, vcol = (np.array(c) for c in PALETTES[idx])
    te = np.clip(rho / np.maximum(r, 1.0), 0, 1) ** 1.6
    mott = vnoise(n, 18, 200 + idx) * 0.6 + vnoise(n, 60, 300 + idx) * 0.4
    base = inner[None, None, :] * (1 - te[..., None]) + outer[None, None, :] * te[..., None]
    base = base * (0.86 + 0.28 * mott[..., None])
    shade = 1.0 - 0.10 * (0.5 + 0.5 * np.cos(ph * math.tau)) * (alpha > 0.2)
    col = base * shade[..., None]
    col = col * (1 - 0.75 * vein[..., None]) + vcol[None, None, :] * 0.75 * vein[..., None]
    petcol = inner * 0.55 + np.array([0.28, 0.14, 0.05]) * 0.45
    ispet = (pet_x * pet_y > 0.2) & (rho < S * 0.21) & (py < cy)
    col = np.where(ispet[..., None], petcol[None, None, :], col)
    rgba = np.concatenate([col, alpha[..., None]], axis=-1)
    # box downsample
    rgba = rgba.reshape(S, ss, S, ss, 4)
    a = rgba[..., 3]
    w = a[..., None] + 1e-6
    rgb = (rgba[..., :3] * w).sum(axis=(1, 3)) / w.sum(axis=(1, 3))
    alp = a.mean(axis=(1, 3))
    # bleed colour into transparent texels (no dark mip halos)
    mean_col = (rgb * alp[..., None]).sum(axis=(0, 1)) / max(alp.sum(), 1e-6)
    rgb = np.where(alp[..., None] > 0.02, rgb, mean_col[None, None, :])
    return np.clip(np.concatenate([rgb, alp[..., None]], axis=-1), 0, 1)


def make_leaf_atlas():
    arr = np.zeros((ATLAS, ATLAS, 4), dtype=np.float32)
    arr[..., :3] = 0.5
    for idx in range(9):
        ci, cj = idx % 3, idx // 3
        arr[cj * CELL:(cj + 1) * CELL, ci * CELL:(ci + 1) * CELL] = draw_leaf_cell(idx)
    img = bpy.data.images.new('asset_leaf_atlas', ATLAS, ATLAS, alpha=True)
    img.colorspace_settings.name = 'sRGB'
    img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(arr.reshape(-1))
    img.update()
    img.pack()
    return img, arr


def leaf_sites(sk, r, target):
    """Terminal leaf clusters plus opposite pairs every ~0.17 m for the last ~0.4 m of each twig (maple phyllotaxis).
    Nodes already claimed by a neighbouring tip are skipped so leaves never pile up on shared limbs."""
    ch = children_of(sk)
    tips = [i for i in range(len(sk.pos)) if not ch[i] and sk.pos[i].z > 1.3]
    RNG.shuffle(tips)
    claimed = set()
    sites = []
    for t in tips:
        sites.append((tier_snap(sk.pos[t]), twig_dir(sk, t), 1))
        sites.append((tier_snap(sk.pos[t]), twig_dir(sk, t), 2))
        n, acc, walked = t, 0.0, 0.0
        while walked < 0.62:
            par = sk.parent[n]
            if par < 0:
                break
            seg = (sk.pos[n] - sk.pos[par]).length
            acc += seg
            walked += seg
            n = par
            if n in claimed or len(ch[n]) > 1:
                break
            if acc >= 0.105 and sk.pos[n].z > 1.3:
                acc = 0.0
                claimed.add(n)
                sites.append((tier_snap(sk.pos[n]), twig_dir(sk, n), 0))
    RNG.shuffle(sites)
    per_site = 4
    max_sites = max(1, target // per_site)
    return sites[:max_sites]


def twig_dir(sk, i):
    par = sk.parent[i]
    d = (sk.pos[i] - sk.pos[par]) if par >= 0 else Vector((1, 0, 0))
    d.z = 0
    if d.length < 1e-5:
        d = Vector((sk.pos[i].x, sk.pos[i].y, 0))
    if d.length < 1e-5:
        d = Vector((1, 0, 0))
    return d.normalized()


def leaf_mesh(sites, scale_fn):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rows_u = (0.0, 0.5, 1.0)
    rows_v = (0.0, 1.0)
    weights = [1.0, 1.5, 1.5, 1.5, 1.2, 1.2, 0.7, 1.2, 0.6]
    for p, tdir, terminal in sites:
        base_yaw = math.atan2(tdir.y, tdir.x)
        for side, sub in ((-1, 0), (1, 0), (-1, 1), (1, 1)):
            spread = math.radians(RNG.uniform(48, 85)) if not terminal else math.radians(RNG.uniform(14, 48))
            if terminal == 2:
                spread += math.radians(35)
            if sub:
                spread = spread * 0.55 + math.radians(RNG.uniform(-10, 14))
                pp = p + tdir * RNG.uniform(0.02, 0.05) + Vector((0, 0, RNG.uniform(-0.03, 0.05)))
            else:
                pp = p
            yaw = base_yaw + side * spread + RNG.gauss(0, 0.28)
            pitch = math.radians(RNG.uniform(-4, 18))
            f = Vector((math.cos(yaw) * math.cos(pitch), math.sin(yaw) * math.cos(pitch), -math.sin(pitch)))
            right = f.cross(Vector((0, 0, 1))).normalized()
            nrm = right.cross(f).normalized()
            roll = math.radians(RNG.gauss(0, 9))
            right, nrm = (right * math.cos(roll) + nrm * math.sin(roll)), (nrm * math.cos(roll) - right * math.sin(roll))
            W = scale_fn()
            cell = RNG.choices(range(9), weights)[0]
            ci, cj = cell % 3, cell // 3
            flip = RNG.random() < 0.5
            origin = pp + Vector((RNG.gauss(0, 0.008), RNG.gauss(0, 0.008), RNG.gauss(0, 0.008)))
            verts = []
            for v in rows_v:
                row = []
                for u in rows_u:
                    uo = (u - 0.5) * W
                    vo = v * 0.70 * W - 0.06 * W
                    off = right * uo + f * vo + nrm * (0.22 * abs(uo) + 0.10 * max(vo, 0))
                    row.append(bm.verts.new(origin + off))
                verts.append(row)
            for iu in range(2):
                fc = bm.faces.new((verts[0][iu], verts[0][iu + 1], verts[1][iu + 1], verts[1][iu]))
                fc.smooth = True
                for lp, (uu, vv) in zip(fc.loops, ((iu, 0), (iu + 1, 0), (iu + 1, 1), (iu, 1))):
                    ug = (1 - uu / 2) if flip else (uu / 2)
                    lp[uv].uv = ((ci + ug) * CELL / ATLAS, (cj + 0.10 + 0.70 * vv) * CELL / ATLAS)
    return bm


# ====================================================================== bark texture (Cycles bake)

def bake_bark():
    scene = bpy.context.scene
    size = 1024
    # plane covering the full 0..1 UV square
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    vs = [bm.verts.new(c) for c in ((0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0))]
    f = bm.faces.new(vs)
    for lp, uvv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp[uv].uv = uvv
    me = C.mesh_from_bmesh(bm, 'bake_plane', smooth=False)
    plane = bpy.data.objects.new('bake_plane', me)
    C.link(plane)

    def graph(mat):
        mat.use_nodes = True
        nt = mat.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        N = nt.nodes.new
        tc = N('ShaderNodeTexCoord')
        sep = N('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['UV'], sep.inputs['Vector'])

        def math_(op, a=None, b=None, c=None):
            m = N('ShaderNodeMath')
            m.operation = op
            if a is not None:
                if isinstance(a, (int, float)):
                    m.inputs[0].default_value = a
                else:
                    nt.links.new(a, m.inputs[0])
            if b is not None:
                if isinstance(b, (int, float)):
                    m.inputs[1].default_value = b
                else:
                    nt.links.new(b, m.inputs[1])
            return m.outputs['Value']
        phi = math_('MULTIPLY', sep.outputs['X'], math.tau)
        psi = math_('MULTIPLY', sep.outputs['Y'], math.tau)

        def field(ru, rv, scale, detail, rough, seed):
            comb = N('ShaderNodeCombineXYZ')
            nt.links.new(math_('MULTIPLY', math_('COSINE', phi), ru), comb.inputs['X'])
            nt.links.new(math_('MULTIPLY', math_('SINE', phi), ru), comb.inputs['Y'])
            nt.links.new(math_('MULTIPLY', math_('COSINE', psi), rv), comb.inputs['Z'])
            nz = N('ShaderNodeTexNoise')
            nz.noise_dimensions = '4D'
            nz.inputs['Scale'].default_value = scale
            nz.inputs['Detail'].default_value = detail
            nz.inputs['Roughness'].default_value = rough
            nz.inputs['W'].default_value = seed
            nt.links.new(comb.outputs['Vector'], nz.inputs['Vector'])
            # W must follow the torus' 4th coordinate
            w = math_('ADD', math_('MULTIPLY', math_('SINE', psi), rv), seed)
            nt.links.new(w, nz.inputs['W'])
            return nz.outputs['Fac']
        streak = field(5.5, 0.6, 1.0, 6.0, 0.62, 3.0)    # long vertical streaks
        fine = field(14.0, 2.2, 1.0, 4.0, 0.55, 11.0)      # fine fibres
        mott = field(1.5, 0.9, 1.0, 4.0, 0.6, 21.0)      # low-frequency mottling / lichen patches
        height = math_('ADD', math_('MULTIPLY', streak, 0.7), math_('MULTIPLY', fine, 0.3))
        return nt, streak, fine, mott, height, N

    # --- albedo
    mat_c = bpy.data.materials.new('bark_bake_color')
    nt, streak, fine, mott, height, N = graph(mat_c)

    def ramp(fac, stops):
        r = N('ShaderNodeValToRGB')
        el = r.color_ramp.elements
        while len(el) > len(stops):
            el.remove(el[-1])
        while len(el) < len(stops):
            el.new(0.5)
        for e, (pos, col) in zip(el, stops):
            e.position = pos
            e.color = col
        nt.links.new(fac, r.inputs['Fac'])
        return r.outputs['Color']
    base = ramp(streak, [(0.30, (0.030, 0.024, 0.021, 1)), (0.50, (0.075, 0.060, 0.050, 1)), (0.72, (0.145, 0.118, 0.098, 1))])
    light = ramp(mott, [(0.50, (0.0, 0.0, 0.0, 1)), (0.72, (0.55, 0.55, 0.55, 1))])
    grey = N('ShaderNodeMix')
    grey.data_type = 'RGBA'
    grey.blend_type = 'MIX'
    grey.inputs['B'].default_value = (0.20, 0.19, 0.17, 1)
    nt.links.new(light, grey.inputs['Factor'])
    nt.links.new(base, grey.inputs['A'])
    # darken fine fibre contrast
    fib = N('ShaderNodeMix')
    fib.data_type = 'RGBA'
    fib.blend_type = 'MULTIPLY'
    fib.inputs['Factor'].default_value = 0.9
    nt.links.new(grey.outputs['Result'], fib.inputs['A'])
    fibc = ramp(fine, [(0.30, (0.45, 0.45, 0.45, 1)), (0.68, (1.25, 1.25, 1.25, 1))])
    nt.links.new(fibc, fib.inputs['B'])
    em = N('ShaderNodeEmission')
    nt.links.new(fib.outputs['Result'], em.inputs['Color'])
    out = N('ShaderNodeOutputMaterial')
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    img_c = bpy.data.images.new('asset_bark_albedo', size, size)
    img_c.colorspace_settings.name = 'sRGB'
    tn = N('ShaderNodeTexImage')
    tn.image = img_c
    nt.nodes.active = tn

    # --- normal
    mat_n = bpy.data.materials.new('bark_bake_normal')
    nt2, s2, f2, m2, h2, N2 = graph(mat_n)
    bump = N2('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 1.0
    bump.inputs['Distance'].default_value = 0.02
    nt2.links.new(h2, bump.inputs['Height'])
    bsdf = N2('ShaderNodeBsdfPrincipled')
    nt2.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    out2 = N2('ShaderNodeOutputMaterial')
    nt2.links.new(bsdf.outputs['BSDF'], out2.inputs['Surface'])
    img_n = bpy.data.images.new('asset_bark_normal', size, size)
    img_n.colorspace_settings.name = 'Non-Color'
    tn2 = N2('ShaderNodeTexImage')
    tn2.image = img_n
    nt2.nodes.active = tn2

    saved = (scene.cycles.samples, scene.cycles.use_denoising, scene.render.bake.margin)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 4
    bpy.context.view_layer.objects.active = plane
    plane.select_set(True)
    me.materials.append(mat_c)
    scene.cycles.bake_type = 'EMIT'
    bpy.ops.object.bake(type='EMIT')
    me.materials[0] = mat_n
    scene.render.bake.normal_space = 'TANGENT'
    bpy.ops.object.bake(type='NORMAL')
    for im, nm in ((img_c, 'bark-albedo.jpg'), (img_n, 'bark-normal.jpg')):
        im.filepath_raw = os.path.join(C.out_dir(), nm)
        im.file_format = 'JPEG'
        im.save()
        im.pack()
    bpy.data.objects.remove(plane)
    scene.cycles.samples, scene.cycles.use_denoising, scene.render.bake.margin = saved
    C.log('bark textures baked (albedo + normal, 1024^2)')
    return img_c, img_n


# ====================================================================== materials

def export_materials(img_bark, img_bark_n, img_leaf):
    bark = bpy.data.materials.new('asset:bark')
    b = C.principled(bark)
    nt = bark.node_tree
    tc = nt.nodes.new('ShaderNodeTexImage')
    tc.image = img_bark
    tc.extension = 'REPEAT'
    nt.links.new(tc.outputs['Color'], b.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = img_bark_n
    tn.extension = 'REPEAT'
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    C.set_in(b, 'Roughness', 0.82)
    bark.use_backface_culling = True
    bark['mat'] = 'asset:bark'

    leaf = bpy.data.materials.new('asset:leaf')
    lb = C.principled(leaf)
    nt = leaf.node_tree
    lt = nt.nodes.new('ShaderNodeTexImage')
    lt.image = img_leaf
    lt.extension = 'CLIP'
    lt.interpolation = 'Linear'
    nt.links.new(lt.outputs['Color'], lb.inputs['Base Color'])
    gt = nt.nodes.new('ShaderNodeMath')
    gt.operation = 'GREATER_THAN'
    gt.inputs[1].default_value = 0.5
    nt.links.new(lt.outputs['Alpha'], gt.inputs[0])
    nt.links.new(gt.outputs['Value'], lb.inputs['Alpha'])
    C.set_in(lb, 'Roughness', 0.55)
    leaf.use_backface_culling = False
    leaf['mat'] = 'asset:leaf'
    return bark, leaf


def preview_leaf_material(img_leaf):
    m = bpy.data.materials.new('pv_leaf')
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    N = nt.nodes.new
    lt = N('ShaderNodeTexImage')
    lt.image = img_leaf
    lt.extension = 'CLIP'
    pr = N('ShaderNodeBsdfPrincipled')
    pr.inputs['Roughness'].default_value = 0.5
    nt.links.new(lt.outputs['Color'], pr.inputs['Base Color'])
    tr = N('ShaderNodeBsdfTranslucent')
    nt.links.new(lt.outputs['Color'], tr.inputs['Color'])
    mix = N('ShaderNodeMixShader')
    mix.inputs['Fac'].default_value = 0.45
    nt.links.new(pr.outputs['BSDF'], mix.inputs[1])
    nt.links.new(tr.outputs['BSDF'], mix.inputs[2])
    gt = N('ShaderNodeMath')
    gt.operation = 'GREATER_THAN'
    gt.inputs[1].default_value = 0.5
    nt.links.new(lt.outputs['Alpha'], gt.inputs[0])
    tp = N('ShaderNodeBsdfTransparent')
    fin = N('ShaderNodeMixShader')
    nt.links.new(gt.outputs['Value'], fin.inputs['Fac'])
    nt.links.new(tp.outputs['BSDF'], fin.inputs[1])
    nt.links.new(mix.outputs['Shader'], fin.inputs[2])
    out = N('ShaderNodeOutputMaterial')
    nt.links.new(fin.outputs['Shader'], out.inputs['Surface'])
    return m


# ====================================================================== main

def main():
    t0 = time.time()
    out = C.out_dir()
    C.remove_outputs(out, ['tree.glb', 'tree-preview.png'])
    C.reset_scene()
    C.setup_cycles(samples=int(C.arg_value('--samples', 96)), w=1200, h=1600)
    leaf_target = int(C.arg_value('--leaves', 16000))

    C.log('growing skeleton')
    atts = make_attractors(int(C.arg_value('--atts', 9500)))
    sk = grow(atts)
    prune_stubs(sk)
    smooth(sk, passes=3)
    r = compute_radii(sk)
    base_r = max(r[i] for i in range(len(sk.pos)) if sk.parent[i] < 0)
    target = 0.078
    k = target / base_r
    r = [max(x * k, 0.0018) for x in r]
    C.log(f'stem base radius {base_r:.3f} -> {max(r[i] for i in range(len(sk.pos)) if sk.parent[i] < 0):.3f} (scale {k:.2f})')
    droop(sk, r, amp=float(C.arg_value('--droop', 0.062)))
    top = max(p.z for p in sk.pos)
    C.log(f'skeleton height {top:.2f} m, {len(sk.pos)} nodes')

    # ---- wood
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    for pts, rad, is_stem in extract_chains(sk, r):
        pts, rad = thin_chain(pts, rad)
        build_tube(bm, uv, pts, rad, is_stem)
    for pts, rad in root_spurs(sk, r):
        build_tube(bm, uv, pts, rad, False)
    wood_me = C.mesh_from_bmesh(bm, 'tree_wood')
    wood = bpy.data.objects.new('asset:tree:wood', wood_me)

    # ---- leaves
    wood_tris = C.tri_count([wood])
    leaf_target = min(leaf_target, int((TRI_LIMIT - 8000 - wood_tris) / 4))
    sites = leaf_sites(sk, r, leaf_target)
    C.log(f'{len(sites)} leaf sites (opposite pairs along twig tips)')
    img_leaf, atlas = make_leaf_atlas()
    img_leaf.filepath_raw = os.path.join(out, 'leaf-atlas.png')
    img_leaf.file_format = 'PNG'
    img_leaf.save()
    bml = leaf_mesh(sites, lambda: max(0.15, RNG.gauss(0.235, 0.035)))
    leaves_me = C.mesh_from_bmesh(bml, 'tree_leaves')
    leaves = bpy.data.objects.new('asset:tree:leaves', leaves_me)

    img_b, img_bn = bake_bark()
    mat_bark, mat_leaf = export_materials(img_b, img_bn, img_leaf)
    wood_me.materials.append(mat_bark)
    leaves_me.materials.append(mat_leaf)

    root = bpy.data.objects.new('asset:tree', None)
    root.empty_display_type = 'PLAIN_AXES'
    C.link(root)
    C.link(wood, root)
    C.link(leaves, root)
    wood['mat'] = 'asset:bark'
    leaves['mat'] = 'asset:leaf'

    bpy.context.view_layer.update()
    tw = C.tri_count([wood])
    tl = C.tri_count([leaves])
    C.log(f'wood {tw} tris, leaves {tl} tris')
    C.report_tris('asset:tree', [wood, leaves], TRI_LIMIT)
    bbz = [wood.matrix_world @ Vector(c) for c in wood.bound_box] + [leaves.matrix_world @ Vector(c) for c in leaves.bound_box]
    C.log('tree extent: height %.2f, x %.2f..%.2f, y %.2f..%.2f' % (
        max(v.z for v in bbz), min(v.x for v in bbz), max(v.x for v in bbz), min(v.y for v in bbz), max(v.y for v in bbz)))

    glb = os.path.join(out, 'tree.glb')
    C.export_glb(glb, [root, wood, leaves])
    if not os.path.isfile(glb):
        raise SystemExit('tree.glb missing')

    # ---- preview
    leaves_me.materials[0] = preview_leaf_material(img_leaf)
    s = bpy.context.scene
    C.set_world((0.55, 0.57, 0.60), 0.35)
    C.add_cyclorama((0.30, 0.27, 0.24), back=5.5, radius=3.0, front=40, rough=0.9)
    C.add_sun('sun', (52, 8, -35), 3.4, (1.0, 0.90, 0.76), angle_deg=3.0)
    C.add_area('fill', (-5, -6, 3), (0, 0, 2.8), 6.0, 700, (0.85, 0.9, 1.0))
    C.add_area('back', (3.5, 5.0, 6.0), (0, 0, 3.5), 5.0, 900, (1.0, 0.85, 0.65))
    C.add_camera((0.0, -13.5, 2.75), (0.0, 0.0, 2.75), lens=45)
    s.render.resolution_x, s.render.resolution_y = 1200, 1600
    if C.has_flag('--detail'):
        dc = [float(v) for v in C.arg_value('--detail', '0,-3,1.4,0,0,1.3,60').split(',')] if C.arg_value('--detail') else [0, -3, 1.4, 0, 0, 1.3, 60]
        C.add_camera(dc[0:3], dc[3:6], lens=dc[6], name='detail')
        s.render.resolution_x, s.render.resolution_y = 1200, 900
        C.render_still(os.path.join(out, 'tree-detail.png'))
        s.render.resolution_x, s.render.resolution_y = 1200, 1600
        s.camera = bpy.data.objects['cam']
    C.render_still(os.path.join(out, 'tree-preview.png'))
    C.log(f"preview settings: {s.cycles.samples} spp, denoise={s.cycles.use_denoising}")
    C.log(f'tree done in {time.time() - t0:.0f}s')


main()
