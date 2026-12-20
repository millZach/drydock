"""Hill Town, built on the solids of shared/maps/hilltown.js. art/front.py decides what goes on every wall; this puts it there, lays the
floors, and adds by hand what makes each terrace its own: boats and nets at the harbour, the market, the garden, the church and its belfry.

    for m in harbour market garden church street west east middle green; do sh tools/model.sh town:hill_$m; done

The first four are the plaster, one model per strip of hillside. Both halves are drawn for x > 0; the west is turned round (half()).
"""
import math
import random

import bpy
import numpy as np
from mathutils import Matrix

import front
import house
import quay
import street
from cloth_line import awning, line, sheet, shirt
from front import BANKS, DADO, EAST, HOUSES, ITEMS, OCHRE, ROOMS, SOLIDS, SPANS, THIN, WEST, spans, steps  # noqa: F401  (town_rim.py asks for spans here)
from garden import Green, bed, bush, hung, pot, shoot, tree, trough, vine
from kit import Kit, V
from lime import Lime, noise
from town_rim import border

MAP = 'hilltown'
XS, ZS = (-31, -14.5, 0, 14.5, 31), (-25, -12.5, 1.4, 11.6, 25)            # where the plaster is cut into pieces
LOW, HIGH = (8.7, 5.7, 2.7, -0.3), ((14.8, 24.3), (14.8, 13.8), (11.4, 11.4), (8.3, 6.3))
LIME = {'plaster': ('lime', 0.12), 'parapet': ('lime', 0.2), 'church': ('lime', 0.1), 'stone': ('lime_rubble', 0.2), 'roof': ('lime', 0.42), 'timber': ('wood', 0.3), 'paving': ('paving', 0.35), 'steps': ('lime_edge', 0.3), 'quay': ('quay', 0.6)}
BED = 0.013                                                                # mortar lies this far below the top of the stones
PORTAL, ROSE, WINDOWS, EYE = (2.5, 4.0), (19.4, 1.15), (4.3, 14.6, 0.7, 2.7), (17.4, 0.5)       # the church: width and height; height and radius; x, y, width, height. The belfry's


def facing(k, wall, u, y, out=0.0):
    """Put things on a wall: u along it, y up, z away from it."""
    way, at = wall; at += out if way[1] == '+' else -out
    return k.at(u, y, at, ry=0 if way == 'z+' else math.pi) if way[0] == 'z' else k.at(at, y, u, ry=math.pi / 2 if way == 'x+' else -math.pi / 2)


def half(name, side, seed=11):
    """A kit for one half of the town, drawn as if it were the eastern one."""
    k = Kit(name, seed + side)
    if side < 0:
        k.xf = [Matrix.Diagonal((-1, 1, 1, 1))]
    return k


def level(i):
    return round((BANKS if i['house'] in BANKS else HOUSES)[i['house']][4] / 3)


# ---- plaster
HOLE = {'door': 0.32, 'arch': 0.32, 'open': 0.32, 'closed': 0.32, 'lit': 0.32, 'slit': 0.32, 'french': 0.22, 'niche': 0.2}


def recess(L, i):
    """The hole something is set into."""
    way, at = i['wall']; s = i['side']; u, y, w, h = i['u'], i['y'], i['w'], i['h']; deep = min(HOLE[i['kind']], 0.2 if i['house'] in THIN else 9); lo, hi = (at - deep, at + 0.1) if way[1] == '+' else (at - 0.1, at + deep)
    a, b = ((u - w / 2, y, lo), (u + w / 2, y + h, hi)) if way[0] == 'z' else ((lo, y, u - w / 2), (hi, y + h, u + w / 2))
    if i['kind'] in ('arch', 'niche'):                                     # with a round head
        r = w / 2; ax = 0 if way[0] == 'z' else 2; c = u * s if ax == 0 else u
        L.shape((a[0] * s, a[1], a[2]), (b[0] * s, b[1], b[2]), lambda x, up, z: (up < y + h - r) | (((x, 0, z)[ax] - c) ** 2 + (up - (y + h - r)) ** 2 < r * r))
    else:
        L.cut((a[0] * s, a[1], a[2]), (b[0] * s, b[1], b[2]))


def inside(p, b, e=0.06):
    """Which points lie in a house or a room of front.py: x0, x1, z0, z1, y0, y1."""
    return ((p > np.array((b[0], b[4], b[2])) - e) & (p < np.array((b[1], b[5], b[3])) + e)).all(1)


def mass(row, j):
    """One piece of the plastered town, as one soft thing."""
    inner = j in (1, 2); lo, hi = np.array((XS[j], LOW[row], ZS[row]), float), np.array((XS[j + 1], HIGH[row][inner], ZS[row + 1]), float); side = WEST if j < 2 else EAST
    L = Lime(f'plaster{row}{j}', lo - (0.45, 0, 0.45), hi + (0.45, 0, 0.45), seed=3, soft=(0.03, 0.06)); names = list(HOUSES)
    for s, a, b in SPANS:
        if s['mat'] not in LIME or s.get('ry') or border(s) or b[0] < lo[0] - 1 or a[0] > hi[0] + 1 or b[2] < lo[2] - 1 or a[2] > hi[2] + 1 or b[1] < lo[1]:
            continue
        mat, grime = LIME[s['mat']]; m = [(p + q) / 2 for p, q in zip(a, b)]; name = front.house_at(*m); tag = (1 + names.index(name) if name else 20 + round(m[1] / 3) if s['mat'] == 'stone' else 30 + round(abs(m[0]) + m[2]) % 20) + 50 * (m[0] > 0)
        if s['kind'] == 'ramp':                                            # only what lies under the steps; they are laid in build_hill_street
            c = 'xyz'.index(s.get('along', 'x')); c0, c1 = s['xyz'[c] + '0'], s['xyz'[c] + '1']; y0, up = s['y0'], s['y1'] - s['y0']
            L.shape((a[0], a[1] - 0.5, a[2]), b, lambda x, y, z: y < y0 + up * ((x, 0, z)[c] - c0) / (c1 - c0) - 0.2 + 0 * x + 0 * z, mat, grime=grime)
        elif s['kind'] == 'mesh':
            if s['mat'] == 'parapet':                                      # as high over every step
                L.shape((a[0], a[1] - 0.3, a[2]), b, lambda x, y, z, a=a, b=b: y < a[1] + 0.9 + (b[1] - 0.9 - a[1]) * (b[2] - z) / (b[2] - a[2]) + 0 * x, mat, grime=grime)
        else:
            L.box(a, b, mat, grime=grime, tag=tag, sink={'paving': BED if b[1] != 9 else 0, 'quay': BED, 'timber': 0.04}.get(s['mat'], 0))
            if s['mat'] == 'roof':                                         # a low lip keeps the rain off the walls
                e = 0.22; L.box((a[0], b[1], a[2]), (b[0], b[1] + 0.05, b[2]), 'lime', grime=0.25, tag=tag); L.cut((a[0] + e, b[1], a[2] + e), (b[0] - e, b[1] + 0.1, b[2] - e))
    for i in ITEMS:
        if i['side'] == side and i['kind'] in HOLE:
            recess(L, i)
    if row == 0 and inner:
        arch = lambda r, top, m=0: (lambda x, y, z: (np.abs(x - m) < r) & ((y < top - r) | ((x - m) ** 2 + (y - top + r) ** 2 < r * r)) & (z < 99)); disc = lambda c, r: (lambda x, y, z: (x * x + (y - c) ** 2 < r * r) & (z < 99))
        w, h = PORTAL; L.shape((-w / 2, 12, -24.4), (w / 2, 12 + h, -23.9), arch(w / 2, 12 + h)); L.shape((-2, 17, -24.3), (2, 21, -23.9), disc(*ROSE)); x, y, w, h = WINDOWS
        for s in (-x, x):
            L.shape((s - w, y, -24.3), (s + w, y + h, -23.9), arch(w / 2, y + h, s))
        for z in (-18, -13):
            L.shape((-1, 16, z - 0.34), (1, 19, z + 0.34), disc(*EYE))
    ochre = [(*HOUSES[n][:5], HOUSES[n][5] - 0.1) for n in OCHRE] + [(*HOUSES[n][:4], y, y + 1.05) for n, y in DADO.items()]         # up to a line, where the faces are cut

    def pick(p, n, mats):                                                  # floors are stone on top only, and roofs are older than walls
        flat, upright = n[:, 1] > 0.8, n[:, 1] < 0.6; q = p * (side, 1, 1)
        for name, top, under in (('paving', 'lime_edge', 'lime_rubble'), ('quay', 'flag', 'stone')):
            at = mats == name; mats[at] = np.where(upright, under, np.where((np.abs(p[:, 1] - 9) < 0.1) & flat, 'earth', top))[at]; mats[at & ~upright & (p[:, 1] - 3 * np.round(p[:, 1] / 3) > 0.012)] = 'lime'            # where a wall curves out of it
        mats[(mats == 'lime') & flat] = 'lime_old'; mats[(mats == 'wood') & (n[:, 1] < 0.93)] = 'lime'; mats[(mats == 'lime_rubble') & (p[:, 1] > 22)] = 'stone'
        if side > 0:
            room = np.any([inside(q, (*b[:5], b[5] + 0.31)) for b in ROOMS], 0)
            for b in ochre:
                mats[(mats == 'lime') & inside(q, (*b[:5], b[5] - 0.06)) & ~room & (n[:, 1] > -0.6) & (p[:, 1] % 3 > 0.08)] = 'ochre'
        return mats
    dado = [((x0 - 0.3, y0 - 0.1, z0 - 0.3), (x1 + 0.3, top, z1 + 0.3), *cut) for x0, x1, z0, z1, y0, top in ochre for cut in ((1, top), (1, 0.08), (1, 3.08), (1, 6.08), (1, 9.08), (0, x0 - 0.06), (0, x1 + 0.06), (2, z0 - 0.06), (2, z1 + 0.06))] if side > 0 else []          # and it stands on a white foot
    ob = L.build(within=(lo - 0.006, hi + 0.006), pick=pick, finest=0.5, adaptivity=0.2, keep=0.42, level=dado, drips=front.drips()); print(ob.name, len(ob.data.polygons), 'faces')


def strip(row):
    for j in range(4):
        mass(row, j)


def build_hill_church():
    strip(0)


def build_hill_garden():
    strip(1)


def build_hill_market():
    strip(2)


def build_hill_harbour():
    strip(3)


# ---- what one walks on
BEDS = [(19.4, 24.6, -1.95, -1.42), (5.7, 8.4, -7.95, -7.42), (25.2, 25.75, -11.7, -10.1), (16.08, 16.6, -9.4, -5.2), (28.1, 30.7, -6.95, -6.42)]             # x0, x1, z0, z1 in the garden


def build_hill_street():
    ends = [e for e in front.edges() if not (e[2] == 6 and e[0][1] == e[1][1] == 2)]

    def fitted(y):
        """Cuts a stone off where the slabs along the edge begin."""
        mine = [(np.array(a), np.array(b), np.array(w, float)) for a, b, h, w in ends if h == y]

        def fit(poly):
            c = sum(poly) / len(poly)
            for a, b, w in mine:
                o = abs(w[::-1]); p, q = sorted((a @ o, b @ o))
                if 0 <= (a - c) @ w < 1.2 and p - 0.1 < c @ o < q + 0.1 and len(poly) > 2:
                    poly = street.half(poly, a - w * 0.36, w)
            return poly
        return fit
    kits = {}; room = lambda x, z: ROOMS[0][0] - 0.1 < abs(x) < ROOMS[0][1] + 0.1 and ROOMS[0][2] - 0.1 < z < ROOMS[0][3] + 0.1
    for s, a, b in SPANS:
        if s['mat'] != 'paving':
            continue
        y = b[1]; side = 0 if a[0] < 0 < b[0] else 1 if a[0] >= 0 else -1; k = kits.setdefault((y, side), Kit(f'floor{y:.0f}{side}', 1)); at = (a[0], b[0], a[2], b[2]); see = lambda x, z, y=y: front.seen(x, z, y)
        if y == 3:
            street.paving(k, *at, y, size=0.82, joint=0.013, keep=lambda x, z: see(x, z) and not room(x, z), fit=fitted(y))
        elif y == 6:
            street.paving(k, *at, y, size=0.66, paint=0.036, keep=see, fit=fitted(y))
        elif y == 9:                                                       # earth, and the stones people have put down to keep their feet dry
            path = lambda x, z: see(x, z) and noise(np.array([[x, 0, z]]), 2.4, 3)[0] > -0.12 and not any(p - 0.2 < abs(x) < q + 0.2 and r - 0.2 < z < t + 0.2 for p, q, r, t in BEDS)
            street.paving(k, *at, y + 0.012, size=0.7, joint=0.035, keep=path, fit=fitted(y), mats=('stone', 'flag', 'stone'))
        else:
            street.courses(k, *at, y, row=1.0, long=(1.0, 1.0), keep=lambda x, z: see(x, z) and math.hypot(x, z + 21.2) > 2.35, fit=fitted(y), mats=('flag', 'flag', 'flag', 'stone'))
    for side in (WEST, EAST):
        k = kits[0, side] = Kit(f'harbour floor{side}', 1); x0, x1 = (0, 31) if side > 0 else (-31, 0); see = lambda x, z: front.seen(x, z, 0)
        street.courses(k, x0, x1, 11.6, 23.8, 0, row=0.72, long=(0.9, 1.7), keep=see, mats=('flag', 'stone', 'flag')); street.courses(k, x0, x1, 23.8, 24.97, 0, row=1.17, long=(1.3, 2.1), keep=see, mats=('stone',))
        for x in (4.6, 10.4, 23.2):
            with k.at(x * side, 0, 24.55):
                quay.bollard(k)
    street.rosette(kits[12, 0], 0, -21.2, 12, 2.3)
    for a, b, y, way in ends:
        street.coping(kits[y, 0 if abs(a[0]) < 7.1 and (y, 0) in kits else 1 if a[0] > 0 else -1], a, b, y, way)
    for side in (WEST, EAST):                                              # the stones along the beds, and tiles in the house one walks through
        k = kits[9, side]
        for x0, x1, z0, z1 in BEDS:
            for a, b in (((x0, z0), (x1, z0)), ((x0, z1), (x1, z1)), ((x0, z0), (x0, z1)), ((x1, z0), (x1, z1))):
                n = max(1, round(math.dist(a, b) / 0.34)); e = 0.055
                for i in range(n):
                    p, q = ([u + (v - u) * t for u, v in zip(a, b)] for t in ((i + 0.04) / n, (i + 0.96) / n)); k.grime = k.rng.uniform(0.2, 0.8)
                    k.box(((p[0] - e) * side, 8.95, p[1] - e), ((q[0] + e) * side, 9.1 + k.rng.uniform(-0.015, 0.015), q[1] + e), 'stone', 0.02, skip='y-')
        k = kits[3, side]; x0, x1, z0, z1 = ROOMS[0][:4]; street.courses(k, *sorted((x0 * side, x1 * side)), z0, z1, 3, row=0.32, long=(0.32, 0.32), joint=0.005, mats=('clay', 'clay', 'tile'), keep=lambda x, z: front.seen(x, z, 3), cut=0.008)
    for s, a, b in SPANS:                                                  # whitewash shows along the nosing and the walls
        if s['kind'] != 'ramp' or s['mat'] != 'steps':
            continue
        side = 0 if a[0] < 0 < b[0] else 1 if a[0] >= 0 else -1; indoors = room((a[0] + b[0]) / 2, (a[2] + b[2]) / 2); k = kits.setdefault(('steps', round(a[1]), side), Kit(f'steps{a[1]:.0f}{side}', 1)); big = {'size': (1.1, 1.8)} if side == 0 else {}
        for x0, x1, z0, z1, y in steps(s):
            if indoors:
                k.grime = k.rng.uniform(0.3, 0.7); k.box((x0 - 0.01, y - 0.045, z0 + 0.01), (x1 + 0.01, y, z1 - 0.01), 'wood', 0.008); k.box((x0 + 0.02, y - 0.3, z0 + 0.005), (x1 - 0.02, y - 0.04, z1 - 0.005), 'lime', 0); continue
            k.grime = k.rng.uniform(0.1, 0.35); k.box((x0 - 0.01, y - 0.4, z0 - 0.01), (x1 + 0.01, y - BED, z1 + 0.01), 'lime_edge', 0.012, skip='y-')
            if s.get('along'):
                street.tread(k, x0 + 0.07, x1 - 0.07, z0 + 0.012, z1 - 0.045, y, **big)
            else:
                street.tread(k, x0 + 0.012, x1 - 0.012, z0 + 0.07, z1 - 0.07, y, along='z')
    for k in kits.values():
        if k.f:
            k.build()


# ---- what hangs on the walls
def clear(side, wall, u, y0, y1):
    """Nothing to open or look out of here, from y0 to y1?"""
    return not any(i['side'] == side and i['wall'] == wall and i['kind'] in (*HOLE, 'way') and abs(i['u'] - u) < i['w'] * (1 if i['kind'] in ('open', 'lit', 'way') else 0.5) + (0.32 if i['kind'] == 'arch' else 0.14) and i['y'] < y1 and i['y'] + i['h'] > y0 for i in ITEMS)


def stands(side, wall, u, w, n, y0, y1):
    """Where n brackets go under something w wide at u: evenly, or beside what is in the way. Measured from its middle, from left to right."""
    out = []
    for i in range(n):
        x = -w / 2 + w * i / (n - 1); at = [x + s * d for d in np.arange(0, 0.75, 0.05) for s in (1, -1) if abs(x + s * d) <= w / 2 + 1e-6 and clear(side, wall, u + x + s * d, y0, y1)]
        if at and all(abs(at[0] - q) > 0.5 for q in out):
            out.append(at[0])
    return [front.along(wall) * x for x in out]


def canopy(k, w, y=0.12, out=1.0, mat='wood_dark', eave=0.3, at=None):
    """A little tiled roof on brackets. at: where those stand, from its middle."""
    t = math.atan(0.42); run = out / math.cos(t); street.tiles(k, (-w / 2, y, -0.06), (1, 0, 0), (0, -0.42, 1), w, run, show=0.33)
    with k.at(0, y - 0.01, -0.06, rx=t):
        k.grime = 0.5; k.box((-w / 2 - 0.02, -0.03, 0), (w / 2 + 0.02, -0.005, run - 0.02), mat, 0.006); k.box((-w / 2 - 0.02, -0.09, run - 0.12), (w / 2 + 0.02, -0.03, run - 0.05), mat, 0.008)
    e = out * 0.75; foot = y - 0.5 * out - eave
    for x in at or (-w / 2 + 0.1, w / 2 - 0.1):
        k.box((x - 0.035, foot - 0.08, 0), (x + 0.035, y - 0.06, 0.05), mat, 0.006); k.box((x - 0.03, y - 0.12 - 0.42 * e, 0.03), (x + 0.03, y - 0.06 - 0.42 * e, e), mat, 0.006); k.tube([(x, foot, 0.04), (x, y - 0.1 - 0.42 * e, e * 0.85)], 0.026, mat, 6)


def windowbox(k, w):
    k.grime = 0.4; k.box((-w / 2, -0.28, 0.006), (w / 2, -0.09, 0.15), 'wood', 0.008); k.box((-w / 2 + 0.02, -0.12, 0.02), (w / 2 - 0.02, -0.085, 0.135), 'earth', 0)
    for s in (-1, 1):
        k.box((s * w * 0.32 - 0.012, -0.36, 0), (s * w * 0.32 + 0.012, -0.28, 0.14), 'iron', 0.002)


def fit(k, i):
    """One thing on a wall."""
    kind, w, h, paint = i['kind'], i['w'], i['h'], i['paint']; thin = i['house'] in THIN; deep = 0.1 if thin else house.DEEP
    if kind in ('door', 'open', 'lit', 'closed') and i['side'] > 0 and i['house'] in OCHRE and not thin:
        house.trim(k, w, h, sill=0 if kind == 'door' else 0.06)
    if kind == 'door':
        house.door(k, w, h, paint, light=i.get('light', False))
        if i.get('canopy'):
            with k.at(0, h + 0.36, 0):
                canopy(k, w + 0.55, out=0.8)
    elif kind == 'arch':
        house.archdoor(k, w, h, paint)
    elif kind in ('open', 'lit', 'closed'):
        house.window(k, w, h, paint, 'closed' if kind == 'closed' else 'open', deep=deep, lit=kind == 'lit')
        if i.get('box'):
            windowbox(k, w)
    elif kind == 'slit':
        house.window(k, w, h, paint, None); house.trim(k, w, h, t=0.09, sill=0.06)
        for q in (-1, 1):
            k.tube([(q * w / 6, 0, -0.06), (q * w / 6, h, -0.06)], 0.009, 'iron', 6, caps=False)
    elif kind == 'french':
        house.french(k, w, h, paint)
    elif kind == 'way':
        house.opened(k, w, h, paint, i['tall'], i['leaves'])
    elif kind == 'wire':
        s = front.along(i['wall']); house.wire(k, [(0, 0, 0.012), (s * w / 2, -0.05, 0.012), (s * w, 0.0, 0.012)])
    elif kind == 'pipe':
        house.pipe(k, h)
    elif kind in ('lantern', 'spout', 'vent'):
        getattr(house, kind)(k)


def planted(side):
    """Every pot with something in it. On the ground only narrow troughs along a wall, so that nobody stands in one; round pots hang over people's heads or stand in niches."""
    r = random.Random(side); out = []; paint = ('paint_white', 'clay', 'paint_blue', 'clay') if side < 0 else ('clay', 'clay', 'clay', 'ochre')
    for i in ITEMS:
        if i['side'] != side:
            continue
        if i['kind'] == 'pots':
            w = r.uniform(0.5, 0.85); at = [i['u'] + s * d for d in (0, 0.1, 0.2, 0.3, 0.4) for s in (1, -1)]; at = [u for u in at if all(clear(side, i['wall'], u + q * w / 2, i['y'], i['y'] + 0.5) and front.solid(*(lambda p: (p[0], i['y'] + 1, p[1]))(front.point(i['wall'], u + q * w / 2, -0.1))) for q in (-1, 0, 1))]
            if at:
                out.append({'kind': 'trough', 'wall': i['wall'], 'u': at[0], 'y': i['y'], 'w': w, 'h': r.uniform(0.22, 0.32), 'r': 0.1, 'mat': r.choice(paint)})
            for j in range(r.choice((2, 3, 4))):
                u, y = i['u'] + r.uniform(-0.75, 0.75), i['y'] + r.choice((1.98, 2.2, 2.42))
                if clear(side, i['wall'], u, y - 0.1, y + 0.3) and front.solid(*(lambda p: (p[0], y, p[1]))(front.point(i['wall'], u, -0.1))) and all(o['kind'] != 'hung' or o['wall'] != i['wall'] or math.hypot(o['u'] - u, o['y'] - y) > 0.34 for o in out) and not any(q['side'] == side and q['wall'] == i['wall'] and q['kind'] in ('lantern', 'wire', 'spout') and abs(q['u'] - u) < 0.3 and abs(q['y'] - y) < 0.5 for q in ITEMS):
                    out.append({'kind': 'hung', 'wall': i['wall'], 'u': u, 'y': y, 'r': 0.085, 'h': 0.15, 'mat': r.choice(paint)})
        elif i['kind'] == 'niche' and r.random() < 0.7:
            out.append({'kind': 'rim', 'wall': i['wall'], 'u': i['u'], 'y': i['y'], 'r': 0.075, 'h': 0.14, 'mat': r.choice(paint)})
    for o in out:
        o['x'], o['z'] = front.point(o['wall'], o['u'], {'trough': 0.075, 'hung': 0.105, 'rim': -0.1}[o['kind']])
    return out


def crate(k, x, y, z, w, h, d, mat='wood', ry=0.0):
    """A slatted crate, battens outside."""
    r = k.rng
    with k.at(x, y, z, ry=ry):
        n = 8
        for s in (-1, 1):
            for j in range(n):
                a, b = j * h / n + 0.008, (j + 1) * h / n - 0.008; k.grime = r.uniform(0.1, 0.8)
                k.box((-w / 2 + 0.02, a, s * (d / 2 - 0.022)), (w / 2 - 0.02, b, s * (d / 2 - 0.04)), mat, 0.004); k.box((s * (w / 2 - 0.022), a, -d / 2 + 0.04), (s * (w / 2 - 0.04), b, d / 2 - 0.04), mat, 0.004)
            for q in (-1, 0, 1):
                k.grime = r.uniform(0.2, 0.6); u = q * (w / 2 - 0.045); k.box((u - 0.045, 0, s * d / 2), (u + 0.045, h, s * (d / 2 - 0.022)), mat, 0.005); v = q * (d / 2 - 0.07); k.box((s * w / 2, 0, v - 0.045), (s * (w / 2 - 0.022), h, v + 0.045), mat, 0.005)
                for yy in (0.07, h - 0.07):
                    k.lathe((u, yy, s * d / 2), (0, 0, s), [(0.007, 0), (0, 0.003)], 'iron', 6, caps=False)
        for j in range(8):
            a = -d / 2 + j * d / 8; k.grime = r.uniform(0.2, 0.9); k.box((-w / 2, h - 0.02, a + 0.004), (w / 2, h, a + d / 8 - 0.004), mat, 0.004)
        k.box((-w / 2 + 0.05, 0.02, -d / 2 + 0.05), (w / 2 - 0.05, h - 0.04, d / 2 - 0.05), 'wood_dark', 0)


def planter(k, x, y, z, w, h, d):
    """A whitewashed trough of masonry, with earth in it."""
    k.grime = 0.45; t = 0.14
    with k.at(x, y, z):
        for s in (-1, 1):
            k.box((-w / 2, 0, s * d / 2), (w / 2, h, s * (d / 2 - t)), 'lime_old', 0.035); k.box((s * w / 2, 0, -d / 2 + t - 0.03), (s * (w / 2 - t), h - 0.002, d / 2 - t + 0.03), 'lime_old', 0.035)
        k.grime = 0.8; k.box((-w / 2 + t, 0, -d / 2 + t), (w / 2 - t, h - 0.09, d / 2 - t), 'earth', 0)


def fruit(k, x0, x1, z0, z1, y, r, mat, long=1.0):
    """Round things heaped two deep in a tray."""
    g = k.rng; nx, nz = max(1, int((x1 - x0) / (r * 2))), max(1, int((z1 - z0) / (r * 2)))
    prof = [(r * math.sin(a), r * long * (1 - math.cos(a))) for a in (0, 0.5, 1.1, 1.75, 2.45, math.pi)]
    for layer in range(2):                                                 # of the lower ones only the outermost can be seen
        for i in range(nx - layer):
            for j in range(nz - layer):
                if g.random() < 0.18 * layer + 0.02 or (layer == 0 and 0 < i < nx - 1 and 0 < j < nz - 1 and g.random() < 0.5):
                    continue
                c = V((x0 + (i + 0.5 + layer * 0.5) * (x1 - x0) / nx + g.gauss(0, 0.003), y + r + layer * r * 1.4, z0 + (j + 0.5 + layer * 0.5) * (z1 - z0) / nz + g.gauss(0, 0.003)))
                d = V((g.gauss(0, 1), g.gauss(0, 0.5), g.gauss(0, 1))).normalized(); k.grime = g.uniform(0, 0.3); s = g.uniform(0.86, 1.04)
                k.lathe(c - d * r * long * s, d, [(a * s, b * s) for a, b in prof], mat, 8, caps=False)


def counter(k, w, h, d, paint):
    """A table closed with boards all round."""
    r = k.rng
    for s in (-1, 1):
        for q in (-1, 0, 1):
            k.grime = 0.4; u = q * (w / 2 - 0.05); k.box((u - 0.04, 0, s * (d / 2 - 0.02)), (u + 0.04, h - 0.03, s * (d / 2 - 0.1)), 'wood', 0.006)
        k.grime = 0.45; house.planks(k, -w / 2 + 0.02, w / 2 - 0.02, 0.06, h - 0.03, *sorted((s * (d / 2 - 0.02), s * (d / 2))), paint, round(w / 0.15))
        with k.at(0, 0, 0, ry=math.pi / 2 * s):
            house.planks(k, -d / 2 + 0.02, d / 2 - 0.02, 0.06, h - 0.03, w / 2 - 0.02, w / 2, paint, round(d / 0.15))
    for j in range(7):
        k.grime = r.uniform(0.2, 0.7); a = -d / 2 - 0.03 + j * (d + 0.06) / 7; k.box((-w / 2 - 0.03, h - 0.035, a + 0.003), (w / 2 + 0.03, h, a + (d + 0.06) / 7 - 0.003), 'wood', 0.005)


GOODS = {WEST: (('lemon', 'lemon', 'green', 'pots', 'lemon', 'empty'), ('pots', 'green', 'lemon', 'empty', 'lemon', 'pots')), EAST: (('red', 'lemon', 'red', 'green', 'red', 'lemon'), ('green', 'pots', 'red', 'lemon', 'pots', 'empty'))}            # front row, back row
KINDS = {'lemon': (0.036, 'citrus', 1.2), 'green': (0.036, 'leaf', 1.05), 'red': (0.04, 'tile', 0.92)}


def stall(k, side, x, y, z, w=3.2, h=1.1, d=1.2):
    """A market table, trays of fruit on it. The solid ends at h: the trays stand a hand higher, or one would see a head over them that no bullet reaches."""
    r = k.rng
    with k.at(x, y, z):
        counter(k, w, h - 0.065, d, 'paint_green' if side < 0 else 'paint_blue')
        for i in range(6):                                                 # trays, tipped toward the street
            for j, (zc, up) in enumerate(((0.3, 0.0), (-0.3, 0.02))):
                cx = -w / 2 + 0.27 + i * (w - 0.54) / 5; y0 = h - 0.065 + up; k.grime = r.uniform(0.1, 0.5)
                with k.at(cx, y0, zc, ry=r.uniform(-0.05, 0.05), rx=0.1):
                    for s in (-1, 1):
                        k.box((-0.24, 0, s * 0.26), (0.24, 0.1, s * 0.248), 'wood', 0.003); k.box((s * 0.24, 0, -0.25), (s * 0.228, 0.1, 0.25), 'wood', 0.003)
                    k.box((-0.23, 0, -0.25), (0.23, 0.01, 0.25), 'wood', 0); what = GOODS[side][j][i]
                    if what in KINDS:
                        fruit(k, -0.215, 0.215, -0.235, 0.235, 0.012, *KINDS[what])
                    elif what == 'pots':
                        for u, v in ((-0.12, -0.13), (0.11, -0.12), (-0.11, 0.12), (0.12, 0.12)):
                            with k.at(u, 0.012, v):
                                pot(k, 0.085, 0.15, 'rim' if r.random() < 0.6 else 'belly')


def pile(k, side, s):
    """Crates stacked to the corners of the solid they stand for."""
    x, y, z, w, h, d = (s[q] for q in 'xyzwhd'); a = h / 2; f = 0.5 * side
    for dx, dy, dz, ww, dd in ((-0.5, 0, 0, 1, 2), (0.5, 0, -0.5, 1, 1), (0.5, 0, 0.5, 1, 1), (0, a, f, 2, 1), (-0.5, a, -f, 1, 1), (0.5, a, -f, 1, 1)):
        crate(k, x + dx * w / 2, y + dy, z + dz * d / 2, ww * w / 2 - 0.02, a - 0.004, dd * d / 2 - 0.02, mat=k.rng.choice(('wood', 'paint_white', 'paint_white', 'paint_blue' if side < 0 else 'paint_green')))


def rooms(k, side):
    """The house one walks through and the boathouse: boards, beams, lamps, and what hangs on the walls. The floor stays free."""
    r = k.rng; paint = 'paint_blue' if side < 0 else 'paint_green'
    for s, a, b in SPANS:
        if s['mat'] == 'timber' and not s.get('ry') and a[0] > 0:
            n = round((b[2] - a[2]) / 0.2)
            for i in range(n):
                k.grime = r.uniform(0.1, 0.6); k.box((a[0] + 0.01, b[1] - 0.04, a[2] + (b[2] - a[2]) * i / n + 0.002), (b[0] - 0.01, b[1], a[2] + (b[2] - a[2]) * (i + 1) / n - 0.002), 'wood', 0.003)
    for x0, x1, z0, z1, y, every in ((17.15, 24.85, 3.85, 7.85, 5.75, 0.85), (17.15, 24.85, 2.15, 7.85, 8.75, 0.85), (15.15, 21.85, 17.15, 22.85, 2.75, 0.8)):
        n = round((x1 - x0) / every)
        for i in range(n):
            x = x0 + (x1 - x0) * (i + 0.5) / n; k.grime = r.uniform(0.3, 0.7); k.box((x - 0.06, y - 0.13, z0 - 0.02), (x + 0.06, y + 0.01, z1 + 0.02), 'wood', 0.012)
    for x, y, z in ((18.9, 5.62, 5.6), (21.0, 5.62, 6.4), (23.2, 5.62, 5.4), (18.6, 8.62, 5.6), (21.2, 8.62, 5.0), (23.6, 8.62, 5.6), (16.6, 2.62, 18.7), (18.6, 2.62, 21.7), (20.6, 2.62, 19.2)):
        with k.at(x, y, z):
            house.lamp(k, 0.17, paint if y > 3 else 'iron')

    def shelf(x, y, z, ry, w):
        with k.at(x, y, z, ry=ry):
            k.grime = 0.4; k.box((-w / 2, 0, 0), (w / 2, 0.03, 0.2), paint, 0.005)
            for s in (-1, 1):
                k.prism([(0, 0), (0.17, 0), (0.17, -0.02), (0.02, -0.18), (0, -0.18)], (s * (w / 2 - 0.12) - 0.012, 0, 0), (s * (w / 2 - 0.12) + 0.012, 0, 0), paint)
            for i in range(int(w / 0.22)):
                if r.random() < 0.8:
                    with k.at(-w / 2 + 0.12 + i * 0.22, 0.03, 0.1):
                        pot(k, r.uniform(0.05, 0.08), r.uniform(0.11, 0.2), r.choice(('rim', 'belly')), r.choice(('clay', 'paint_white', paint)))
    shelf(17.15, 4.95, 5.4, math.pi / 2, 1.6); shelf(17.15, 7.95, 3.6, math.pi / 2, 1.4); shelf(24.85, 7.95, 6.4, -math.pi / 2, 1.5); shelf(21.85, 1.95, 18.4, -math.pi / 2, 1.5)          # over people's heads
    for y in (1.5, 1.75):                                                  # oars on pegs
        k.tube([(21.78, y, 19.6), (21.78, y + 0.05, 22.2)], 0.02, 'wood', 7); k.box((21.765, y, 21.6), (21.795, y + 0.13, 22.2), 'paint_white', 0.008)
        for z in (20.0, 21.7):
            k.cyl((21.86, y - 0.015, z), (21.72, y, z), 0.012, 'wood', seg=6)
    k.grime = 0.3
    for x, z, w, d, y in ((21.2, 6.0, 2.2, 1.5, 3.0), (20.6, 5.6, 2.6, 1.6, 6.0)):                                        # rugs
        for i in range(8):
            k.box((x - w / 2, y - 0.005, z - d / 2 + d * i / 8), (x + w / 2, y + 0.012, z - d / 2 + d * (i + 1) / 8), ('linen_blue' if side < 0 else 'canvas') if i % 2 else 'linen', 0)


def floor_of(y):
    return min(4, int(y / 3 + 0.2))


# per side: floats on the walls and on the ground, boxes; per half of the list: level, from, to, sag
FLOATS = {WEST: ((('z+', 14), 8.5, 2.55), (('z+', 14), 10.5, 2.5), (('z+', 15), 22.0, 2.6), (('x-', 22), 21.4, 2.4)), EAST: ((('z+', 14), 10.6, 2.5), (('z+', 15), 19.2, 2.6), (('x-', 22), 21.4, 2.4))}            # wall, along it, height
BUOYS = {WEST: ((10.55, 14.2, 'citrus'), (14.6, 19.9, 'citrus'), (22.4, 19.4, 'paint_white')), EAST: ((10.55, 14.2, 'paint_white'), (14.6, 19.8, 'citrus'), (14.6, 20.2, 'citrus'))}
HEAPS = {WEST: ((10.4, 14.75, 0.55, 'wood'), (21.2, 22.2, 0.45, 'leaf_dry')), EAST: ((6.9, 14.8, 0.6, 'leaf_dry'), (21.2, 22.2, 0.45, 'wood'), (22.9, 15.7, 0.4, 'wood'))}            # x, z, radius, what of
TUBS = {WEST: ((13.2, 22.7, 0.1, 1), (23.6, 23.0, 1.5, 1)), EAST: ((12.5, 22.72, 0.1, 1), (13.3, 22.74, -0.1, 1), (23.7, 22.5, 1.5, 1))}
CABLES = ((1, (19.75, 8.6, 8.15), (19.6, 5.75, 11.0), 0.12), (3, (13.0, 11.75, -9.0), (19.0, 11.7, -6.2), 0.15), (0, (16.0, 5.6, 14.3), (12.6, 5.75, 11.0), 0.12), (2, (25.15, 8.6, 2.6), (27.0, 8.25, 1.6), 0.05))
LIGHTS = ((2, (9.9, 8.9, 0.0), (16.85, 8.9, 5.4), 11, 0.16), (1, (13.0, 5.8, 9.6), (16.0, 5.8, 12.2), 6, 0.16), (1, (22.25, 8.65, 8.15), (22.2, 5.85, 11.0), 6, 0.12), (3, (13.0, 11.85, -8.4), (19.0, 11.8, -4.6), 9, 0.25), (0, (14.85, 2.85, 17.2), (16.0, 4.6, 15.0), 5, 0.12))
PERGOLAS = [(1, ('z+', 11), 7.4, 12.6, 5.62, 1.9), (4, ('x+', 8), -17.6, -13.6, 15.3, 1.8)]               # in the east: level, wall, from, to, height, reach


def pergola(k, side, wall, u0, u1, y, out):
    """Laths on brackets, over a door, for a vine to lie on. Thin and far apart: they stop no bullet, so they may not hide anyone."""
    with facing(k, wall, (u0 + u1) / 2, y):
        w = u1 - u0; n = round(w / 0.65)
        for z in (0.06, out - 0.12):
            k.grime = 0.5; k.box((-w / 2, -0.03, z - 0.03), (w / 2, 0.03, z + 0.03), 'wood', 0.008)
        for i in range(n + 1):
            x = -w / 2 + w * i / n; k.grime = k.rng.uniform(0.3, 0.7); k.box((x - 0.02, 0.03, 0.0), (x + 0.02, 0.075, out), 'wood', 0.006)
        for x in stands(side, wall, (u0 + u1) / 2, w - 0.16, 4, y - 1.1, y):
            k.box((x - 0.035, -1.1, 0), (x + 0.035, -0.03, 0.05), 'wood', 0.008); k.box((x - 0.025, -0.08, 0.0), (x + 0.025, -0.03, out - 0.08), 'wood', 0.008); k.tube([(x, -0.98, 0.04), (x, -0.07, out * 0.66)], 0.022, 'wood', 7)


def tops(kits, side):
    """What keeps the rain out of a wall that stands by itself: slabs in the west, ridge tiles in the east. And a ledge round the little houses."""
    for s, a, b in SPANS:
        if s['mat'] != 'plaster' or s['kind'] != 'box' or a[0] < 0 or border(s) or front.solid((a[0] + b[0]) / 2, b[1] + 0.1, (a[2] + b[2]) / 2) or b[1] > 22 or (front.house_at(*((p + q) / 2 for p, q in zip(a, b))) and b[1] % 3 > 0.01):
            continue
        wide, deep = b[0] - a[0], b[2] - a[2]; k = kits[min(4, floor_of(a[1]))]
        if min(wide, deep) < 0.32:
            way = 'x' if wide > deep else 'z'; m = ((a[0] + b[0]) / 2, (a[2] + b[2]) / 2); P = (lambda u: (u, b[1], m[1])) if way == 'x' else (lambda u: (m[0], b[1], u)); u0, u1 = (a[0], b[0]) if way == 'x' else (a[2], b[2])
            (street.slabs if side < 0 else street.ridge)(k, P(u0 - 0.05), P(u1 + 0.05))
        elif max(wide, deep) < 3.2 and s['h'] > 1.6:
            for (x0, z0), (x1, z1) in (((a[0], a[2]), (b[0], a[2])), ((b[0], a[2]), (b[0], b[2])), ((a[0], b[2]), (b[0], b[2])), ((a[0], a[2]), (a[0], b[2]))):
                o = 0.09; x = (a[0] + b[0]) / 2; z = (a[2] + b[2]) / 2; q = lambda x_, z_: (x_ - o * (1 if x_ > x else -1), b[1], z_ - o * (1 if z_ > z else -1)); street.slabs(k, q(x0, z0), q(x1, z1), wide=0.3, over=0.15)


def fittings(side):
    kits = [half(f'walls{n}', side) for n in range(5)]; props = [half(f'things{n}', side) for n in range(5)]; west = side < 0
    for i in ITEMS:
        if i['side'] == side:
            k = kits[level(i)]
            with facing(k, i['wall'], i['u'], i['y'], 0.024 if i['house'] in ('mole', 'corner') else 0):
                fit(k, i)
    for n, bank, z in ((0, 'mole', 14), (0, 'corner', 12)):                # the wall over the harbour is built of blocks
        x0, x1, *_ = BANKS[bank]; open_ = [(i['u'] - i['w'] / 2 - 0.02, i['u'] + i['w'] / 2 + 0.02, i['y'] + i['h']) for i in ITEMS if i['side'] == side and i['house'] == bank and i['kind'] in HOLE]
        quay.blocks(kits[n], x0, x1, 0.0, 2.88, z, skip=open_)
    for o in planted(side):
        k = props[floor_of(o['y'])]
        with facing(k, o['wall'], o['u'], o['y'], -0.1 if o['kind'] == 'rim' else 0):
            trough(k, o['w'], o['h'], mat=o['mat']) if o['kind'] == 'trough' else hung(k, o['r'], o['h'], o['mat']) if o['kind'] == 'hung' else pot(k, o['r'], o['h'], 'rim', o['mat'])
    hull, band, seats = ('paint_white', 'paint_blue', 'paint_blue') if west else ('paint_green', 'paint_white', 'wood')
    for s, a, b in SPANS:
        if a[0] < 0 or border(s):
            continue
        k = props[floor_of(a[1])]
        if s['mat'] == 'crate' and s['h'] > 2:
            pile(k, side, s)
        elif s['mat'] == 'crate' and s['h'] < 0.8:                         # the day's gear against the harbour wall: lobster pots here, boxes of fish there
            for i in (-0.5, 0.5):
                for j in range(2 if west else 4):
                    with k.at(s['x'] + i * 0.7, j * (0.345 if west else 0.168), s['z'], ry=k.rng.uniform(-0.04, 0.04)):
                        quay.creel(k) if west else quay.tub(k, 0.68, mat=k.rng.choice(('paint_white', 'paint_blue', 'wood')), fish=j == 3)
        elif s['mat'] == 'crate' and s['w'] > 2:                           # the bench in the boathouse
            with k.at(s['x'], s['y'], s['z']):
                counter(k, s['w'], s['h'], s['d'], 'paint_white')       # light, so that a soldier stands out from it
                with k.at(-0.8, s['h'], 0.2):
                    quay.coil(k, 0.17, 0.1)
                with k.at(0.75, s['h'], -0.25, ry=-0.2):
                    quay.tub(k, 0.6, 0.4, 0.15, 'wood', fish=not west)
        elif s['mat'] == 'crate':
            crate(k, s['x'], s['y'], s['z'], s['w'], s['h'], s['d'], ry=s['ry'], mat=k.rng.choice(('wood', 'wood', hull)))
        elif s['mat'] == 'planter':
            planter(k, s['x'], s['y'], s['z'], s['w'], s['h'], s['d'])
        elif s['mat'] == 'stall':
            stall(k, side, s['x'], s['y'], s['z'])
        elif s['mat'] == 'boat':
            with k.at((a[0] + b[0]) / 2, 0.2, (a[2] + b[2]) / 2, ry=0.5):
                quay.boat(k, hull=hull, band=band, inside=seats)
        elif s['mat'] == 'timber' and s.get('ry'):
            with k.at(s['x'], s['y'], s['z'], ry=s['ry']):
                k.grime = 0.6; k.box((-s['w'] / 2, 0, -s['d'] / 2), (s['w'] / 2, s['h'], s['d'] / 2), 'wood_dark', 0.02)
        elif s['mat'] == 'plaster' and s['kind'] == 'box' and s['h'] == 1.5:
            with k.at(s['x'], s['y'], s['z']):
                house.chimney(k, kind=(round(s['x']) + (0 if west else 1)) % 3)
            with k.at(s['x'] + 0.25, s['y'] + 1.5, s['z'] - 0.25, ry=k.rng.uniform(0, 3)):            # up here nobody walks into it
                house.aerial(k, k.rng.uniform(1.1, 1.6))
    rooms(props[1], side); k = props[0]
    for wall, u, y in FLOATS[side]:
        with facing(k, wall, u, y, 0.15 if wall[1] == 22 else 0):
            quay.floats(k)
    for x, z, mat in BUOYS[side]:
        with k.at(x, 0, z, ry=k.rng.uniform(0, 6)):
            quay.buoy(k, k.rng.uniform(0.12, 0.17), mat)
    for x, z in ((5.1, 24.3), (10.9, 24.2), (19.8, 24.5), (6.4, 14.4)):
        with k.at(x, 0, z):
            quay.coil(k)
    for x, z, rad, mat in HEAPS[side]:
        with k.at(x, 0, z, ry=k.rng.uniform(0, 6)):
            quay.heap(k, rad, rad * 0.45, mat)
    for x, z, ry, n in TUBS[side]:
        for j in range(n):
            with k.at(x, j * 0.165, z, ry=ry + k.rng.uniform(-0.1, 0.1)):
                quay.tub(k, mat=k.rng.choice(('paint_white', 'paint_blue', 'wood')), fish=j == n - 1 and not west)
    for n, a, b, sag in CABLES:
        house.cable(kits[n], a, b, sag)
    for n, a, b, count, sag in LIGHTS:
        house.bulbs(kits[n], a, b, count, sag)
    for x, y, z in ((10.2, 12, -9.2), (6.4, 9, -2.6), (9.6, 6, 8.2), (22.0, 9, 5.4), (19.0, 3.0, 20.4), (5.6, 16.5, -17.2)):                # vents on the roofs
        k = props[floor_of(y)]; k.grime = 0.6; k.lathe((x, y, z), (0, 1, 0), [(0.075, 0), (0.05, 0.03), (0.045, 0.05), (0.045, 0.3), (0.042, 0.34), (0.075, 0.35), (0.07, 0.375), (0.03, 0.4), (0, 0.405)], 'iron' if x > 15 else 'clay', 12, caps=False)
    tops(kits, side)
    with facing(kits[3], ('z+', -4), 22.0, 11.62):                         # the tiled porch of the garden house. It has a solid
        canopy(kits[3], 5.2, out=1.5, mat='wood', at=stands(side, ('z+', -4), 22.0, 4.9, 4, 10.4, 11.7))
    for n, *where in () if west else PERGOLAS:
        pergola(kits[n], side, *where)
    for k in kits + props:
        if k.f:
            k.build()


def build_hill_west():
    fittings(WEST)


def build_hill_east():
    fittings(EAST)


# ---- the middle: what one sees from everywhere
def eye(k, r, petals):
    """A round window in stone, leaded glass in it and a light behind. The wall's face is at z = 0."""
    ring = (0.0, 0.2, 0.46, 0.7, 0.88, 1.03) if petals > 8 else (0.0, 0.34, 0.72, 1.03); P = lambda q, t: (math.cos(t) * q * r, math.sin(t) * q * r, -0.25)
    for j, (q0, q1) in enumerate(zip(ring, ring[1:])):
        n = petals * (1 if j < 2 else 2)
        for i in range(n):
            a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n; k.piece([P(q0, a), P(q1, a), P(q1, (a + b) / 2), P(q1, b), P(q0, b)] if j else [P(0, 0), P(q1, a), P(q1, (a + b) / 2), P(q1, b)], [(0, 1, 2, 3, 4)] if j else [(0, 1, 2, 3)], 'bract' if j == len(ring) - 3 and i % 2 else 'pane')
            if j:
                k.tube([P(q0, a), P(q1, a)], 0.007, 'iron', 4, caps=False)
        k.tube([P(q1, 2 * math.pi * i / 32) for i in range(33)], 0.008, 'iron', 4, caps=False)
    k.grime = 0.4
    k.lathe((0, 0, -0.06), (0, 0, 1), [(r + 0.2, 0.06), (r + 0.17, 0.1), (r + 0.03, 0.1), (r - 0.02, 0.06), (r - 0.02, -0.16)], 'stone', 32, caps=False)
    k.lathe((0, 0, -0.18), (0, 0, 1), [(r * 0.32, 0), (r * 0.32, 0.08), (r * 0.2, 0.08), (r * 0.2, 0)], 'stone', 20, caps=False)
    for i in range(petals):
        t = 2 * math.pi * i / petals; c, s = math.cos(t), math.sin(t); k.tube([(c * r * 0.3, s * r * 0.3, -0.14), (c * r * 0.99, s * r * 0.99, -0.14)], 0.035 if petals > 8 else 0.022, 'stone', 6, caps=False)


def quarries(k, w, h, size=0.23):
    """Small panes set in lead on the slant, in a window with a round head. What reaches past its edge lies in the wall."""
    z = -0.24; n, m = round(w / size) + 1, round(h / size / 1.5) + 2; r = w / 2; u, v = size / 2, size * 0.75
    for j in range(-1, 2 * m):
        for i in range(-n, n + 1):
            x, y = (i + 0.5 * (j % 2)) * size, j * v
            if abs(x) > r + 0.02 or y < -0.05 or math.hypot(x, max(0, y - h + r)) > r + 0.06:
                continue
            k.piece([(x, y - v, z), (x + u, y, z), (x, y + v, z), (x - u, y, z)], [(0, 1, 2, 3)], 'pane' if (i * 3 + j) % 7 else 'bract')
            for s in (-1, 1):
                k.tube([(x + s * u, y, z + 0.002), (x, y + v, z + 0.002)], 0.0065, 'iron', 4, caps=False)


def church():
    k = Kit('church', 3); w, h = PORTAL
    with k.at(0, 12, -24):
        house.archdoor(k, w, h, 'paint_blue', grime=0.75); k.grime = 0.4
        k.box((-7.04, 11.9, -0.1), (7.04, 12.06, 0.05), 'stone', 0.02)     # under the gable
        for y, out in ((5.9, 0.07), (10.4, 0.12)):                         # two cornices
            k.box((-7.0, y, -0.1), (7.0, y + 0.12, out), 'lime_edge', 0.02); k.box((-7.0, y + 0.12, -0.1), (7.0, y + 0.24, out + 0.06), 'stone', 0.025)
        for s in (-1, 1):                                                  # cut stone up both corners
            for i in range(24):
                y = i * 0.43 + (0.24 if i * 0.43 > 5.6 else 0); e = 0.62 if i % 2 else 0.4; a, b = sorted((s * 7.0, s * (7.0 - e))); k.grime = k.rng.uniform(0.15, 0.6)
                if y + 0.43 < 10.4:
                    k.box((a, y + 0.004, -0.12), (b, y + 0.426, 0.02 + k.rng.uniform(-0.004, 0.008)), 'stone', 0.014)
        x, y, w, h = WINDOWS
        for s in (-x, x):
            with k.at(s, y - 12, 0):
                house.bow(k, w, h, 0.12, -0.05, 0.03, 'stone', gaps=7); quarries(k, w, h); k.grime = 0.5
                for j in range(1, 5):                                      # bars that carry the lead
                    k.box((-w / 2 - 0.02, j * h / 5 - 0.012, -0.235), (w / 2 + 0.02, j * h / 5 + 0.012, -0.205), 'iron', 0.002)
    with k.at(0, ROSE[0], -24):
        eye(k, ROSE[1], 12)
    gable = [(-6.6, 0), (6.6, 0), (5.2, 0.5), (4.0, 1.3), (2.6, 1.7), (1.3, 2.6), (0.0, 2.95), (-1.3, 2.6), (-2.6, 1.7), (-4.0, 1.3), (-5.2, 0.5)]
    k.prism(gable, (0, 24, -24.9), (0, 24, -24.05), 'lime_edge', bevel=0.04)
    for (a, b), (c, d) in zip(gable[1:], gable[2:] + gable[:1]):
        k.prism([(-0.5, 0), (0.5, 0), (0.5, 0.09), (-0.5, 0.09)], (a, 24 + b, -24.47), (c, 24 + d, -24.47), 'stone', bevel=0.02)
    k.lathe((0, 26.95, -24.47), (0, 1, 0), [(0.2, 0), (0.12, 0.1), (0.1, 0.25), (0.24, 0.42), (0.26, 0.55), (0.18, 0.72), (0, 0.8)], 'stone', 16, caps=False)
    z = -30.5                                                              # the dome behind it
    k.grime = 0.3; k.lathe((0, 15, z), (0, 1, 0), [(4.3, 0), (4.3, 10.6)], 'lime', 40, caps=False); k.lathe((0, 25.6, z), (0, 1, 0), [(4.3, 0), (4.6, 0.12), (4.6, 0.3), (4.2, 0.36)], 'stone', 40, caps=False)
    k.lathe((0, 25.9, z), (0, 1, 0), [(4.22 * math.cos(a), 4.3 * math.sin(a)) for a in [i * math.pi / 2 / 14 for i in range(14)]] + [(0, 4.3)], 'paint_blue', 40, caps=False)
    for i in range(16):
        t = 2 * math.pi * i / 16; k.grime = 0.4; k.tube([(math.cos(t) * 4.25 * math.cos(a), 25.9 + 4.33 * math.sin(a), z + math.sin(t) * 4.25 * math.cos(a)) for a in [j * 1.45 / 9 for j in range(10)]], 0.05, 'paint_blue', 5, caps=False)
        if i % 2:
            with k.at(math.cos(t) * 4.3, 23.2, z + math.sin(t) * 4.3, ry=math.pi / 2 - t):
                k.box((-0.35, 0, -0.1), (0.35, 1.5, 0.01), 'pane', 0); house.bow(k, 0.7, 1.6, 0.12, -0.05, 0.05, 'stone')
    k.lathe((0, 30.1, z), (0, 1, 0), [(0.5, 0), (0.5, 0.9), (0.62, 0.95), (0.6, 1.05), (0.4, 1.35), (0.1, 1.6), (0.08, 2.0), (0, 2.05)], 'lime_edge', 16, caps=False)
    k.build()


def belfry():
    k = Kit('belfry', 4)
    for z, way in ((-13, 1), (-18, -1)):
        with k.at(0, 0, z, ry=0 if way > 0 else math.pi):
            for s in (-1, 1):                                              # cut stone round the gate
                for i in range(9):
                    k.grime = k.rng.uniform(0.2, 0.6); e = 0.34 if i % 2 else 0.24; a, b = sorted((s * 1.5, s * (1.5 + e))); k.box((a, 12 + i * 0.322, -0.12), (b, 12 + (i + 1) * 0.322 - 0.008, 0.02), 'stone', 0.014)
                if way > 0:
                    with k.at(s * 2.05, 14.5, 0):
                        house.lantern(k)
            for i in range(11):                                            # a flat arch over it
                a, b = (-1.8 + 3.6 * (i + q) / 11 for q in (0.02, 0.98)); k.grime = k.rng.uniform(0.2, 0.6); k.convex([(x + (x * 0.1 if y > 15 else 0), y, q) for x in (a, b) for y in (14.9, 15.34 + 0.08 * (i == 5)) for q in (-0.12, 0.02 + 0.015 * (i == 5))], 'stone', 0.012)
            for y, out in ((15.9, 0.05), (19.18, 0.1)):
                k.grime = 0.4; k.box((-2.5 - out, y, -0.2), (2.5 + out, y + 0.14, out), 'stone', 0.02)
            with k.at(0, EYE[0], 0):
                eye(k, EYE[1], 6)
    for s in (-1, 1):
        for y, out in ((16.6, 0.05), (19.18, 0.1)):
            a, b = sorted((s * 2.3, s * (2.5 + out))); k.grime = 0.4; k.box((a, y, -17.8), (b, y + 0.14, -13.2), 'stone', 0.02)            # between those of the front and the back
    for z in (-14.2, -16.8):                                               # lamps in the passage
        with k.at(0, 14.9, z):
            house.lamp(k, 0.2)
    for s, a, b in SPANS:
        if s['mat'] == 'plaster' and b[1] == 22.7:                         # the pillars round the bells: foot and head
            for y, h, e in ((19.5, 0.16, 0.03), (22.42, 0.28, 0.06)):
                k.grime = 0.4; k.box((a[0] - e, y, a[2] - e), (b[0] + e, y + h, b[2] + e), 'stone', 0.02)
        elif s['mat'] == 'bell':
            r = s['w'] / 2; k.grime = 0.4; k.lathe((s['x'], s['y'], s['z']), (0, 1, 0), [(r * 0.8, 0.03), (r, 0), (r * 0.98, 0.05), (r * 0.72, 0.24), (r * 0.6, 0.5), (r * 0.5, 0.68), (r * 0.2, 0.76), (0, 0.77)], 'iron', 28, caps=False)
            k.tube([(s['x'], s['y'] + 0.7, s['z']), (s['x'], s['y'] + 1.0, s['z'])], 0.05, 'iron', 10); k.box((-2.3, 22.45, -15.6), (2.3, 22.69, -15.4), 'wood_dark', 0.015)
    r = 2.75
    k.piece([(-r, 23.1, -15.5 + r), (r, 23.1, -15.5 + r), (r, 23.1, -15.5 - r), (-r, 23.1, -15.5 - r), (0, 27.46, -15.5)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], 'clay', smooth=False)
    for i in range(4):
        with k.at(0, 23.1, -15.5, ry=i * math.pi / 2):
            street.tiles(k, (-r, 4.4, 0), (1, 0, 0), (0, -4.4, r), 2 * r, math.hypot(4.4, r), hip=True, show=0.4)
    k.grime = 0.5; k.lathe((0, 27.35, -15.5), (0, 1, 0), [(0.17, 0), (0.14, 0.15), (0.05, 0.22), (0.05, 0.5), (0.13, 0.6), (0.15, 0.72), (0.08, 0.84), (0.015, 0.9), (0.012, 1.7), (0, 1.72)], 'iron', 12, caps=False)
    k.build()


def fountain():
    k = Kit('fountain', 5); s = next(s for s in SOLIDS if s['mat'] == 'stone' and s.get('ry')); a, h = s['w'] / 2, s['h']
    with k.at(s['x'], 0, s['z'], ry=s['ry']):
        for i in range(4):
            with k.at(0, 0, 0, ry=i * math.pi / 2):
                for j in range(3):
                    for e in range(2):
                        m = 0.16 * (-1) ** j; p, q = (-a + 0.02, m - 0.003) if e == 0 else (m + 0.003, a - 0.246); k.grime = k.rng.uniform(0.3, 0.8); k.box((p, j * 0.24, a - 0.24), (q, (j + 1) * 0.24 - 0.006, a - 0.02), 'stone', 0.018)
                k.grime = 0.4; k.box((-a, 0.72, a - 0.32), (a - 0.326, h, a), 'stone', 0.035)
        k.grime = 0.2; k.box((-a + 0.2, 0.1, -a + 0.2), (a - 0.2, 0.74, a - 0.2), 'glass', 0)
        k.grime = 0.6; k.lathe((0, 0.6, 0), (0, 1, 0), [(0.2, 0), (0.17, 0.12), (0.09, 0.2), (0.08, 0.34), (0.16, 0.4), (0.2, 0.46), (0.16, 0.46), (0.05, 0.43), (0, 0.43)], 'stone', 16, caps=False)
        for i in range(4):
            t = i * math.pi / 2 + 0.4; k.tube([(0, 0.9, 0), (math.cos(t) * 0.14, 0.93, math.sin(t) * 0.14), (math.cos(t) * 0.22, 0.88, math.sin(t) * 0.22)], 0.014, 'iron', 7, bend=0.04)
    k.build()


def build_hill_middle():
    church(); belfry(); fountain()


# ---- cloth and leaves: what the sun shines through
def climber(k, g, x, z, y0, y1, count, seed, mats=('bract', 'bract_pale', 'leaf', 'leaf_dry'), flower=0.52, along=3, back=2):
    """Something that has grown up the corner of a house (walls facing +z at z, +x at x) and lies over the edge of its roof."""
    r = random.Random(seed); j = lambda e: r.uniform(-e, e); H = y1 - y0
    vine(k, [(x - 0.28, y0 - 0.05, z + 0.12), (x - 0.22 + j(0.06), y0 + H * 0.2, z + 0.1), (x - 0.34 + j(0.1), y0 + H * 0.45, z + 0.08), (x - 0.26 + j(0.1), y0 + H * 0.7, z + 0.09), (x - 0.4, y1 - 0.25, z + 0.12), (x - 0.75, y1 + 0.12, z)], 0.034, 0.012)
    vine(k, [(x - 0.24, y0 + 0.3, z + 0.1), (x - 0.12, y0 + H * 0.4, z + 0.1), (x - 0.05, y1 - 1.0, z + 0.08), (x + 0.12, y1 - 0.35, z - 0.1), (x + 0.12, y1, z - 0.9)], 0.02, 0.007)
    blobs = [(x - 0.25, y1 - 0.22, z + 0.12, 0.46, 0.42, 0.3), (x - 0.15, y1 - 0.8, z + 0.12, 0.3, 0.42, 0.22), (x - 0.3, y1 - 1.4, z + 0.1, 0.2, 0.36, 0.15), (x - 0.6, y1 - 0.55, z + 0.1, 0.28, 0.26, 0.2)]
    blobs += [(x - 0.25 - 0.55 * (i + 1) + j(0.08), y1 + 0.02 + 0.04 * i, z + 0.1 - 0.02 * i, 0.56 - 0.07 * i, 0.36 - 0.075 * i, 0.32 - 0.04 * i) for i in range(along)] + [(x + 0.09 - 0.02 * i, y1 - 0.2 + 0.12 * i, z - 0.35 - 0.6 * i, 0.25 - 0.02 * i, 0.42 - 0.1 * i, 0.5 - 0.04 * i) for i in range(back)]
    bush(g, blobs, round(count * 0.7), size=(0.036, 0.066), flower=flower, mats=mats, shape='round', behind=lambda p: (p[:, 0] < x + 0.015) & (p[:, 2] < z + 0.015) & (p[:, 1] < y1 + 0.06))
    for i in range(6):
        px, pz = (x - r.uniform(0.2, 1.9), z + r.uniform(0.2, 0.26)) if i < 4 else (x + r.uniform(0.16, 0.2), z - r.uniform(0.3, 1.2)); py, n = y1 - r.uniform(-0.05, 0.35), r.uniform(0.35, 0.95); d = (j(0.12), r.uniform(0.02, 0.05)) if i < 4 else (r.uniform(0.02, 0.05), j(0.12))
        path = [(px + d[0] * t, py + 0.1 * math.sin(t * 2) - n * t * t, pz + d[1] * math.sin(t * 1.8)) for t in np.linspace(0, 1, 8)]; vine(k, path, 0.004, 0.002); shoot(g, path, flower=0.4 if 'bract' in mats else 0.0, mats=(mats[0], 'leaf'))


def fallen(g, x, z, y, n, mat='bract_pale', spread=0.7):
    """What a climber has dropped."""
    q = np.array([p for p in g.r.normal(size=(n, 2)) * spread + (x, z) if front.seen(*p, y)]).reshape(-1, 2); n = len(q)
    g.leaves(np.column_stack([q[:, 0], np.full(n, y + 0.012), q[:, 1]]), g.r.normal(size=(n, 3)) * (1, 0.15, 1), np.array([0, 1, 0]) + g.r.normal(size=(n, 3)) * 0.22, g.r.uniform(0.03, 0.055, n), 0.9, mat, grime=0.5, shape='round')


def hang(k, g, a, b, drop, size=0.045, flower=0.4, **how):
    """A shoot from a, swinging toward b on its way down."""
    path = [(a[0] + (b[0] - a[0]) * math.sin(t * 2) + 0.03 * math.sin(t * 6 + a[0]), a[1] - drop * t, a[2] + (b[2] - a[2]) * math.sin(t * 2) + 0.03 * math.sin(t * 5 + a[2])) for t in np.linspace(0, 1, 8)]
    vine(k, path, 0.004, 0.002); shoot(g, path, size=size, flower=flower, **how)


def growing(side):
    west = side < 0; gs = [Green(f'leaves{n}', 10 + n + side, flip=west) for n in range(5)]; k = half('stems', side); r = random.Random(9 + side); vines = {'mats': ('leaf', 'leaf', 'leaf', 'leaf_dry'), 'flower': 0.3}
    if west:
        climber(k, gs[2], 13, 0, 6, 9, 7500, 1); fallen(gs[2], 13.2, 0.6, 6, 380)
        climber(k, gs[1], 13, 11, 3, 6, 5200, 2, along=2); fallen(gs[1], 13.3, 11.5, 3, 200)
        climber(k, gs[3], 13, -8, 9, 12, 4800, 3, back=1); fallen(gs[3], 13.0, -7.4, 9, 200)
        climber(k, gs[0], 22.15, 23.15, 0, 3, 3200, 4, along=1)
        bush(gs[0], [(x, 2.98 - 0.25 * abs(math.sin(i * 2.1)), 14.1, 0.4, 0.3 + 0.2 * abs(math.sin(i * 1.7)), 0.22) for i, x in enumerate(np.linspace(8.2, 12.2, 8))], 2900, size=(0.036, 0.066), shape='round', behind=lambda p: (p[:, 2] < 14.03) & (p[:, 1] < 3.02))
        for i in range(12):                                                # it hangs down over the harbour wall
            x = 8.0 + i * 0.38; hang(k, gs[0], (x, 2.8, 14.1), (x + 0.1, 0, 14.06), 0.4 + 0.5 * abs(math.sin(i * 1.3)))
    else:
        climber(k, gs[2], 13, 0, 6, 9, 4600, 5, along=2, **vines); climber(k, gs[0], 22.15, 23.15, 0, 3, 2800, 6, along=1, **vines); climber(k, gs[3], 13, -8, 9, 12, 4200, 7, **vines)
        for n, (way, at), u0, u1, y, out in PERGOLAS:                      # vines over the beams, trailing between them
            P = lambda a, b, d: (a, b, at + d) if way[0] == 'z' else (at + d, b, a); u = np.linspace(u0 + 0.2, u1 - 0.2, round((u1 - u0) / 0.42))
            bush(gs[n], [(*P(a + r.uniform(-0.1, 0.1), y + 0.17, d), 0.36, 0.13, 0.36) for a in u for d in np.linspace(0.25, out, 4) if r.random() < 0.8], 4200, size=(0.06, 0.11), flower=0.5, mats=('leaf', 'leaf', 'leaf', 'leaf_dry'), droop=0.2, wide=0.9, shape='vine')
            vine(k, [P(u0 + 0.1, y - 2.5, 0.08), P(u0 + 0.2, y - 1.7, 0.07), P(u0 + 0.05, y - 0.8, 0.08), P(u0 + 0.2, y + 0.1, 0.2), P(u0 + 1.6, y + 0.16, out * 0.5), P(u1 - 0.8, y + 0.16, out * 0.6)], 0.05, 0.012)
            for _ in range(11):
                a, d = r.uniform(u0, u1), r.choice((out, out, out * 0.5)); hang(k, gs[n], P(a, y + 0.1, d), P(a + 0.06, 0, d + 0.05), r.uniform(0.25, 0.6), size=0.06, flower=0)
    wall = [(25.02, 12.56 + 0.05 * (i % 2), -11.6 + 0.3 * i, 0.3, 0.24 + 0.08 * (i % 3), 0.26) for i in range(7)] + [(25.22, 12.2 - 0.34 * i, -11.1 + 0.12 * i, 0.14, 0.3, 0.34 - 0.05 * i) for i in range(4)]; kinds = {} if west else vines
    bush(gs[3], wall, 1600, size=(0.038, 0.07), shape='round', behind=lambda p: (p[:, 0] < 25.165) & (p[:, 0] > 24.84) & (p[:, 1] < 12.6), **kinds); vine(k, [(25.42, 8.95, -11.0), (25.22, 9.6, -10.9), (25.2, 10.6, -11.1), (25.2, 11.6, -10.9), (25.2, 12.5, -11.2)], 0.03, 0.01)          # over the garden wall
    for i in range(7):
        z = -11.6 + 0.27 * i; hang(k, gs[3], (25.24, 12.4, z), (25.22, 0, z + 0.1), r.uniform(0.4, 1.1), flower=0.4 if west else 0, mats=('bract', 'leaf') if west else ('leaf', 'leaf'))
    bloom = (('bract_pale', 'bract', 'leaf', 'leaf_dry'), ('linen', 'linen', 'leaf', 'leaf_dry')) if west else (('tile', 'canvas', 'leaf', 'leaf_dry'), ('citrus', 'citrus', 'leaf', 'leaf_dry')); green = ('leaf', 'leaf_dry', 'leaf', 'leaf_dry')
    for o in planted(side):
        x, y, z, rad = (o[q] for q in 'xyzr'); top = y + o['h'] * 0.95; s = rad * r.uniform(1.25, 1.7); tall = r.choice((0.75, 0.75, 1.5)); count = 75
        if o['kind'] == 'trough':
            n = round(o['w'] / 0.14); blobs = [(*(lambda p: (p[0], top + s * 0.4, p[1]))(front.point(o['wall'], o['u'] + o['w'] * ((j + 0.5) / n - 0.5), 0.085)), s * 0.8, s * r.uniform(0.7, 1.5), s * 0.75) for j in range(n)]; count = 42 * n
        else:
            blobs = [(x, top + s * 0.6 * tall, z, s, s * 0.8 * tall, s), (x + s * 0.4, top + s * 0.3, z + s * 0.3, s * 0.7, s * 0.6, s * 0.7), (x - s * 0.3, top + s * 0.2, z - s * 0.1, s * 0.7, s * 0.5, s * 0.6)]
        bush(gs[floor_of(y)], blobs, count, shape='round', size=(0.04, 0.084), flower=0.3, mats=r.choice((*bloom, green)), droop=r.choice((0.1, -0.4)), wide=r.choice((0.8, 0.45)))
    for i in ITEMS:
        if i['side'] == side and i.get('box') and i['kind'] in ('open', 'lit', 'closed'):
            n = max(3, round(i['w'] / 0.2)); at = [front.point(i['wall'], i['u'] + i['w'] * ((j + 0.5) / n - 0.5), 0.085) for j in range(n)]
            bush(gs[level(i)], [(x, i['y'] + 0.04, z, 0.13, r.uniform(0.11, 0.17), 0.13) for x, z in at], 170, shape='round', size=(0.036, 0.074), flower=0.45, mats=r.choice(bloom), droop=0.5)
    for s, a, b in SPANS:
        if s['mat'] != 'planter' or a[0] < 0:
            continue
        x, y, z, e, d = s['x'], b[1] - 0.09, s['z'], s['w'] / 2 - 0.2, s['d'] / 2 - 0.2; g = gs[floor_of(a[1])]
        if any(t['mat'] == 'trunk' and abs(t['x'] - x) < 0.1 and abs(t['z'] - z) < 0.1 for t in SOLIDS):
            tree(k, g, x, y, z, kind='olive' if west else 'lemon', leaves=4600 if west else 2600)
            bed(g, x - e - 0.1, x + e + 0.1, z - d - 0.1, z + d + 0.1, y, 260, 0.13, 0.2)
        else:
            bush(g, [(x - e + 2 * e * (i + 0.5) / 5, y + 0.12 + 0.06 * (i % 2), z + 0.08 * (-1) ** i, e / 4, 0.2 + 0.05 * (i % 3), d * 0.95) for i in range(5)], 850, shape='round', size=(0.04, 0.084), flower=0.3, mats=bloom[0])
    for x0, x1, z0, z1 in BEDS:
        bed(gs[3], x0, x1, z0, z1, 9, int(800 * (x1 - x0) * (z1 - z0)), 0.17, 0.4 if west else 0.25)
    k.build()
    for g in gs:
        if g.rows:
            g.build()


# wall, along it, height, width, reach, fall
AWNINGS = {WEST: ((('z+', 0), 6.6, 8.5, 2.6, 1.45, 0.42), (('z+', 11), 11.2, 5.6, 2.0, 1.2, 0.4), (('z+', 2.2), 27.8, 8.2, 1.5, 0.95, 0.3)), EAST: ((('z+', 0), 4.75, 8.72, 2.4, 1.5, 0.42), (('z+', 0), 10.7, 8.55, 3.6, 1.6, 0.46), (('z+', 2.2), 27.8, 8.2, 1.5, 0.95, 0.3), (('z-', 11), 19.0, 5.7, 3.2, 1.3, 0.4))}


def cloth(side):
    west = side < 0; k = half('cloth', side); a = 'linen_blue' if west else 'canvas'; o = (0.1, 0, 1)
    at = line(k, (13.02, 11.92, -9.9), (19.0, 11.92, -7.4), sag=0.1) if west else line(k, (13.02, 5.72, 8.2), (16.85, 6.9, 7.8), sag=0.14)
    sheet(k, at, 0.08, 0.34, 0.7, 'linen', o, pegs=2, folds=2); sheet(k, at, 0.39, 0.52, 0.48, a, o, pegs=1, folds=1, shape=shirt); sheet(k, at, 0.57, 0.68, 0.42, 'linen', o, pegs=1, folds=1); sheet(k, at, 0.72, 0.92, 0.6, a, o, pegs=2, folds=2)
    at = line(k, (25.15, 5.85, 8.0), (28.6, 5.9, 11.9), sag=0.12) if west else line(k, (21.6, 8.75, 1.85), (21.2, 8.75, -1.0), sag=0.12); o = (0.6, 0, -0.5) if west else (1, 0, 0.1)
    sheet(k, at, 0.1, 0.32, 0.62, a, o, pegs=2, folds=2); sheet(k, at, 0.4, 0.62, 0.7, 'linen', o, pegs=2, folds=2); sheet(k, at, 0.7, 0.84, 0.46, a, o, pegs=1, folds=1, shape=shirt)
    for wall, u, y, wide, out, fall in AWNINGS[side]:
        with facing(k, wall, u, y):
            awning(k, wide, out=out, fall=fall, mat=a)
    k.build()['thin'] = 1


def build_hill_green():
    for side in (WEST, EAST):
        growing(side); cloth(side)
