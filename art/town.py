"""Hill Town, built on the solids of shared/maps/hilltown.js. So far one corner of it is dressed (CORNER): the market street, the alley
stair up from it and the tall house. The rest stands in bare plaster, so that the corner has a town around it and its light.

    sh tools/model.sh town:hill_walls town:hill_street town:hill_things town:hill_green town:hill_rest town:hill_far
"""
import json
import math
import random
import subprocess

import bpy
import numpy as np

import house
import maps
import quay
import street
from cloth_line import awning, line, sheet, shirt
from garden import Green, bush, pot, shoot, vine
from kit import Kit, V
from lime import Lime, finish, noise

MAP = 'hilltown'
CORNER = ((5, 2.6, -7), (20, 14, 9))
SOLIDS = json.loads(subprocess.run(['node', '--input-type=module', '-e', "import m from './shared/maps/hilltown.js'; console.log(JSON.stringify(m.solids))"], cwd=maps.ROOT, capture_output=True, text=True, check=True).stdout)
LIME = {'plaster': ('lime', 0.12), 'parapet': ('lime', 0.2), 'church': ('lime', 0.1), 'stone': ('lime_rubble', 0.2), 'roof': ('lime', 0.42), 'timber': ('wood', 0.3), 'paving': ('paving', 0.35), 'steps': ('lime_edge', 0.3), 'quay': ('stone', 0.6)}
BED = 0.008                                                                # mortar lies this far below the top of the stones
RISE, RUN = 3 / 18, 5 / 18

# openings in the corner that are not in the collision: (wall, along it, underside, width, height). A wall is the way it faces and where it is
FRONT, ROOM, SIDE, ALLEY, TALL = ('z+', 0), ('z+', 2), ('x-', 8), ('x+', 13), ('x-', 16.85)
DOORS = [(ROOM, 11.05, 6, 1.05, 2.15, 'paint_blue')]
WINDOWS = [(FRONT, 6.45, 6.95, 0.8, 1.15, 'paint_blue', 'closed'), (ROOM, 9.3, 6.95, 0.8, 1.15, 'paint_blue', 'open'), (SIDE, 1.0, 7.5, 0.5, 0.62, 'paint_blue', 'closed'), (ALLEY, -0.5, 8.05, 0.5, 0.62, 'paint_blue', 'closed')]


def facing(k, wall, u, y, out=0.0):
    """Put things on a wall: u along it, y up, z away from it."""
    way, at = wall; at += out if way[1] == '+' else -out
    return k.at(u, y, at, ry=0 if way == 'z+' else math.pi) if way[0] == 'z' else k.at(at, y, u, ry=math.pi / 2 if way == 'x+' else -math.pi / 2)


def spans(s):
    """Corner points of a box or a ramp."""
    if s['kind'] == 'box':
        return (s['x'] - s['w'] / 2, s['y'], s['z'] - s['d'] / 2), (s['x'] + s['w'] / 2, s['y'] + s['h'], s['z'] + s['d'] / 2)
    return tuple(min(s[a + '0'], s[a + '1']) for a in 'xyz'), tuple(max(s[a + '0'], s[a + '1']) for a in 'xyz')


def steps(s):
    """The treads of a ramp: (x0, x1, z0, z1, top) from the lowest up."""
    n = round(abs(s['y1'] - s['y0']) / RISE); a = 'z' if s.get('along') else 'x'; lo, hi = s[a + '0'], s[a + '1']; out = []
    for i in range(n):
        p, q = sorted((lo + (hi - lo) * i / n, lo + (hi - lo) * (i + 1) / n)); y = s['y0'] + (s['y1'] - s['y0']) * (i + 1) / n
        out.append((s['x0'], s['x1'], p, q, y) if a == 'z' else (p, q, min(s['z0'], s['z1']), max(s['z0'], s['z1']), y))
    return out


def mass(name, lo, hi, dressed=False, voxel=0.05, **how):
    """The plastered town inside this box, as one soft thing."""
    edge = 0.45; lo, hi = np.array(lo, float), np.array(hi, float); L = Lime(name, lo - (edge, 0, edge), hi + (edge, 0, edge), seed=3, soft=(0.03, 0.06), voxel=voxel)
    for s in SOLIDS:
        if s['mat'] not in LIME or s['kind'] == 'mesh':
            continue
        a, b = spans(s); mat, grime = LIME[s['mat']]; floor = s['mat'] in ('paving', 'steps')
        if b[0] < lo[0] - 1 or a[0] > hi[0] + 1 or b[2] < lo[2] - 1 or a[2] > hi[2] + 1:
            continue
        if not dressed and floor:
            mat = 'flag'
        if s['kind'] == 'ramp':
            for p, q, r, t, y in steps(s):
                L.box((p, min(s['y0'], s['y1']) - 0.2, r), (q, y, t), mat, grime=grime, sink=BED if dressed else 0)
        elif s['ry']:
            c, n = math.cos(s['ry']), math.sin(s['ry']); m = (s['w'] + s['d']) / 2
            L.shape((s['x'] - m, a[1], s['z'] - m), (s['x'] + m, b[1], s['z'] + m), lambda x, y, z, s=s: (np.abs((x - s['x']) * c - (z - s['z']) * n) < s['w'] / 2) & (np.abs((x - s['x']) * n + (z - s['z']) * c) < s['d'] / 2), mat, grime=grime)
        else:
            L.box(a, b, mat, grime=grime, sink=BED if dressed and floor else 0.04 if dressed and s['mat'] == 'timber' else 0)
            if s['mat'] == 'roof':                                         # a low lip keeps the rain off the walls
                e = 0.22; L.box((a[0], b[1], a[2]), (b[0], b[1] + 0.05, b[2]), 'lime', grime=0.25); L.cut((a[0] + e, b[1], a[2] + e), (b[0] - e, b[1] + 0.1, b[2] - e))
    if dressed:
        dress(L)
    def pick(p, n, mats):                                                  # floors are stone on top only, and roofs are older than walls
        side = n[:, 1] < 0.6; mats[(mats == 'flag') & side] = 'lime_rubble'; mats[mats == 'paving'] = np.where(side, 'lime_rubble', 'lime_edge')[mats == 'paving']
        mats[(mats == 'lime') & (n[:, 1] > 0.8)] = 'lime_old'; mats[(mats == 'wood') & (np.abs(n[:, 1]) < 0.93)] = 'lime'
        return mats
    ob = L.build(within=(lo - 0.015, hi + 0.015), pick=pick, **how); print(name, len(ob.data.polygons), 'faces')


def recess(L, wall, u, y, w, h, deep=house.DEEP + 0.12):
    way, at = wall; lo, hi = (at - deep, at + 0.2) if way[1] == '+' else (at - 0.2, at + deep)
    L.cut(*(((u - w / 2, y, lo), (u + w / 2, y + h, hi)) if way[0] == 'z' else ((lo, y, u - w / 2), (hi, y + h, u + w / 2))))


def band(L, wall, u, y, w, h, t=0.11, out=0.025):
    """Plaster drawn a little proud round an opening."""
    way, at = wall; lo, hi = (at - 0.05, at + out) if way[1] == '+' else (at - out, at + 0.05); e = t
    L.box(*(((u - w / 2 - e, y, lo), (u + w / 2 + e, y + h + e, hi)) if way[0] == 'z' else ((lo, y, u - w / 2 - e), (hi, y + h + e, u + w / 2 + e))), 'lime', grime=0.12)


def dress(L):
    for wall, u, y, w, h, _ in DOORS:
        band(L, wall, u, y, w, h); recess(L, wall, u, y, w, h)
    for wall, u, y, w, h, *_ in WINDOWS:
        recess(L, wall, u, y, w, h)
    recess(L, ROOM, 12.2, 7.3, 0.4, 0.5, 0.2)                              # a niche
    L.box((12.9, 5.95, 1.9), (13.05, 6.6, 2.05), 'lime', grime=0.4)        # the corner people brush past, thickened


def build_hill_walls():
    mass('corner', *CORNER, dressed=True, adaptivity=0.08, finest=0.3)


def build_hill_rest():
    (x0, _, z0), (x1, _, z1) = CORNER; xs, zs = (-37.1, -24, -10, x0, x1, 37.1), (-26.1, z0, z1, 25)
    for i in range(5):
        for j in range(3):
            if (xs[i], zs[j]) != (x0, z0):
                mass(f'rest{i}{j}', (xs[i], -0.95, zs[j]), (xs[i + 1], 25, zs[j + 1]), voxel=0.1, adaptivity=0.15, finest=2.2)
    k = Kit('things', 7)
    for s in SOLIDS:
        a, b = spans(s) if s['kind'] != 'mesh' else (None, None)
        if s['mat'] in THINGS and not inside(a, b):
            THINGS[s['mat']](k, s)
    boats = [s['tris'] for s in SOLIDS if s['mat'] == 'boat']
    for (x, z), ry in zip([[(min(p[i] for p in t) + max(p[i] for p in t)) / 2 for i in (0, 2)] for t in boats], (0.5, 1.3, -0.5, -1.3)):
        with k.at(x, 0.2, z, ry=ry):
            quay.boat(k, hull=k.rng.choice(('paint_white', 'paint_green', 'paint_blue')), band=k.rng.choice(('paint_blue', 'paint_white')))
    r, y = 2.75, 20.1
    for i in range(4):                                                     # the roof of the belfry
        with k.at(0, y, -15.5, ry=i * math.pi / 2):
            street.tiles(k, (-r, 4.4, 0), (1, 0, 0), (0, -4.4, r), 2 * r, math.hypot(4.4, r), hip=True)
    k.build()


def inside(a, b):
    lo, hi = CORNER
    return all(lo[i] < (a[i] + b[i]) / 2 < hi[i] for i in (0, 2))


def floors():
    """Every paved rectangle that lies in the corner, with its height, less what stands on it."""
    (cx0, _, cz0), (cx1, _, cz1) = CORNER
    for s in SOLIDS:
        if s['mat'] == 'paving' and s['kind'] == 'box':
            a, b = spans(s); x0, x1, z0, z1 = max(a[0], cx0), min(b[0], cx1), max(a[2], cz0), min(b[2], cz1)
            if x1 - x0 > 0.3 and z1 - z0 > 0.3:
                yield x0, x1, z0, z1, b[1]


def covered(x, z, y, m=0.04):
    """Is there something standing on the floor here?"""
    for s in SOLIDS:
        if s['kind'] != 'mesh' and s['mat'] not in ('bound', 'paving'):
            a, b = spans(s)
            if a[0] - m < x < b[0] + m and a[2] - m < z < b[2] + m and a[1] < y + 0.02 and b[1] > y + 0.05 and not (s['kind'] == 'ramp' and s['y0'] >= y):
                return True
    return False


def build_hill_street():
    for i, (x0, x1, z0, z1, y) in enumerate(floors()):
        k = Kit(f'paving{i}', i)
        street.paving(k, x0, x1, z0, z1, y, size=0.46, paint=0.032 if y > 3 else 0, keep=lambda x, z: not covered(x, z, y))
        if k.f:
            k.build()
    for i, s in enumerate(SOLIDS):
        if s['kind'] == 'ramp' and s['mat'] == 'steps':
            if inside(*spans(s)):
                k = Kit(f'steps{i}', i)
                for x0, x1, z0, z1, y in steps(s):                         # whitewash shows along the nosing and the walls
                    street.tread(k, x0 + 0.09, x1 - 0.09, z0 + 0.012, z1 - 0.05, y, along='z' if not s.get('along') else 'x')
                k.build()


def build_hill_things():
    k = Kit('fittings', 1)
    for wall, u, y, w, h, paint in DOORS:
        with facing(k, wall, u, y):
            house.door(k, w, h, paint)
    for wall, u, y, w, h, paint, leaf in WINDOWS:
        with facing(k, wall, u, y):
            house.window(k, w, h, paint, leaf)
    for u, w, h, y in ((5.5, 1.2, 2.2, 6), (3.0, 1.2, 1.1, 7)):            # the tall house is open: frames only, shutters back
        with facing(k, TALL, u, y):
            opened(k, w, h, y == 6)
    for s in SOLIDS:                                                       # the floor upstairs, in boards
        if s['mat'] == 'timber' and inside(*spans(s)):
            (x0, y0, z0), (x1, y1, z1) = spans(s); n = round((z1 - z0) / 0.2)
            for i in range(n):
                k.grime = k.rng.uniform(0.1, 0.6); k.box((x0 + 0.02, y1 - 0.04, z0 + (z1 - z0) * i / n + 0.002), (x1, y1, z0 + (z1 - z0) * (i + 1) / n - 0.002), 'wood', 0.003)
    with k.at(0, 0, 5):
        for x in np.arange(17.6, 20, 0.7):                                 # and the beams over it
            k.grime = 0.5; k.box((x - 0.06, 8.6, -2.85), (x + 0.06, 8.76, 2.85), 'wood_dark', 0.012)
    k.build()
    k = Kit('iron', 2)
    for wall, u, y in ((ROOM, 10.15, 8.2), (ALLEY, 0.4, 8.6), (TALL, 4.25, 8.2)):
        with facing(k, wall, u, y):
            house.lantern(k)
    stair = next(s for s in SOLIDS if s['mat'] == 'steps' and s.get('along') and s['x0'] == 13 and s['y0'] == 6)
    for z in (-3.9, -2.6, -1.25):                                          # a handrail along the sunny wall
        y = 6 + (1 - z) / 5 * 3 + 0.95; k.tube([(16, y - 0.07, z), (15.93, y - 0.07, z), (15.93, y, z)], 0.008, 'iron', 6, bend=0.02)
    k.tube([(15.93, 6 + (1 - z) / 5 * 3 + 0.95, z) for z in (-1.0, -4.1)], 0.019, 'iron', 10)
    for wall, u in ((FRONT, 5.3), (ROOM, 8.35), (ALLEY, -3.3), (TALL, 7.6)):
        with facing(k, wall, u, 8.86):
            house.spout(k)
    house.wire(k, [(8.1, 8.6, 2.012), (10.15, 8.5, 2.012)]); house.wire(k, [(13.012, 8.8, 1.4), (13.012, 8.82, -3.1)])
    k.build()
    k = Kit('canopy', 9)                                                   # a little roof over the door
    with facing(k, ROOM, 11.05, 8.5):
        street.tiles(k, (-0.8, 0.12, -0.06), (1, 0, 0), (0, -0.42, 1), 1.6, 0.31, show=0.31)
        with k.at(0, 0.11, -0.06, rx=math.atan(0.42)):
            k.box((-0.82, -0.03, 0), (0.82, -0.005, 0.3), 'wood_dark', 0.006)
        for x in (-0.7, 0.7):
            k.prism([(0, 0), (0.17, 0), (0.17, -0.03), (0.03, -0.2), (0, -0.2)], (x - 0.03, 0.02, 0), (x + 0.03, 0.02, 0), 'wood_dark')
    k.build()
    k = Kit('market', 3)
    for s in SOLIDS:
        if s['mat'] in THINGS and inside(*spans(s)):
            THINGS[s['mat']](k, s)
    k.build()
    k = Kit('pots', 4)
    for x, y, z, r, h, kind in POTS:
        with k.at(x, y, z, ry=k.rng.uniform(0, 6)):
            pot(k, r, h, kind)
    k.build()


POTS = [(10.28, 6, 2.22, 0.17, 0.33, 'rim'), (9.95, 6, 2.18, 0.12, 0.24, 'rim'), (11.86, 6, 2.24, 0.2, 0.46, 'belly'), (12.2, 7.3, 1.92, 0.08, 0.15, 'rim'), (13.18, 7.17, -0.83, 0.12, 0.22, 'rim'), (13.18, 7.83, -1.93, 0.13, 0.24, 'rim'), (16.65, 6, 4.35, 0.2, 0.5, 'belly'), (16.6, 6, 6.6, 0.18, 0.34, 'rim')]


def opened(k, w, h, tall):
    """The frame of an opening people shoot and walk through, its shutters folded back on the wall."""
    f = 0.035; k.grime = 0.4; deep = 0.3
    for s in (-1, 1):
        a, b = sorted((s * w / 2, s * (w / 2 - f))); k.box((a, 0, -deep + 0.05), (b, h, -deep + 0.14), 'paint_blue', 0.006)
        with k.at(s * (w / 2 + 0.012), 0.02, 0.035, ry=s * (math.pi - 0.04)):
            with (k.mirror('x') if s > 0 else k.at()):
                house.shutter(k, w / 2 - 0.01, h - 0.03, 'paint_blue')
    k.box((-w / 2, h - f, -deep + 0.05), (w / 2, h, -deep + 0.14), 'paint_blue', 0.006)
    if tall:
        k.box((-w / 2, -0.06, -deep), (w / 2, 0.015, 0.02), 'stone', 0.012)
    else:
        k.box((-w / 2 - 0.05, -0.05, -deep - 0.02), (w / 2 + 0.05, 0.012, 0.045), 'stone', 0.012)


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
                    for e in (-0.02, 0.02):
                        k.lathe((u + e, yy, s * d / 2), (0, 0, s), [(0.006, 0), (0, 0.003)], 'iron', 6, caps=False)
        for j in range(8):
            a = -d / 2 + j * d / 8; k.grime = r.uniform(0.2, 0.9); k.box((-w / 2, h - 0.02, a + 0.004), (w / 2, h, a + d / 8 - 0.004), mat, 0.004)
        k.box((-w / 2 + 0.05, 0.02, -d / 2 + 0.05), (w / 2 - 0.05, h - 0.04, d / 2 - 0.05), 'wood_dark', 0)


def planter(k, x, y, z, w, h, d):
    """A whitewashed trough of masonry, with earth in it."""
    k.grime = 0.45; t = 0.14
    with k.at(x, y, z):
        for s in (-1, 1):
            k.box((-w / 2, 0, s * d / 2), (w / 2, h, s * (d / 2 - t)), 'lime_old', 0.035); k.box((s * w / 2, 0, -d / 2 + t - 0.03), (s * (w / 2 - t), h - 0.002, d / 2 - t + 0.03), 'lime_old', 0.035)
        k.grime = 1.0; k.box((-w / 2 + t, 0, -d / 2 + t), (w / 2 - t, h - 0.09, d / 2 - t), 'flag_dark', 0)


def fruit(k, x0, x1, z0, z1, y, r, mat, long=1.0):
    """Round things heaped two deep in a tray."""
    g = k.rng; nx, nz = max(1, int((x1 - x0) / (r * 2))), max(1, int((z1 - z0) / (r * 2)))
    prof = [(r * math.sin(a), r * long * (1 - math.cos(a))) for a in (0, 0.42, 0.95, 1.57, 2.2, 2.72, math.pi)]
    for layer in range(2):
        for i in range(nx - layer):
            for j in range(nz - layer):
                if g.random() < 0.3 * layer + 0.02:
                    continue
                c = V((x0 + (i + 0.5 + layer * 0.5) * (x1 - x0) / nx + g.gauss(0, 0.003), y + r + layer * r * 1.4, z0 + (j + 0.5 + layer * 0.5) * (z1 - z0) / nz + g.gauss(0, 0.003)))
                d = V((g.gauss(0, 1), g.gauss(0, 0.5), g.gauss(0, 1))).normalized(); k.grime = g.uniform(0, 0.3); s = g.uniform(0.86, 1.04)
                k.lathe(c - d * r * long * s, d, [(a * s, b * s) for a, b in prof], mat, 10, caps=False)


GOODS = (('lemon', 'lemon', 'lime', 'pots', 'lemon', 'empty'), ('pots', 'lime', 'lemon', 'empty', 'lemon', 'pots'))            # front row, back row


def stall(k, x, y, z, w=3.2, h=1.1, d=1.2):
    """A market table closed with boards, trays of fruit on it."""
    r = k.rng
    with k.at(x, y, z):
        for s in (-1, 1):
            for q in (-1, 0, 1):
                k.grime = 0.4; u = q * (w / 2 - 0.05); k.box((u - 0.04, 0, s * (d / 2 - 0.02)), (u + 0.04, h - 0.2, s * (d / 2 - 0.1)), 'wood', 0.006)
            k.grime = 0.45; house.planks(k, -w / 2 + 0.02, w / 2 - 0.02, 0.06, h - 0.2, *sorted((s * (d / 2 - 0.02), s * (d / 2))), 'paint_green', 22)
            with k.at(0, 0, 0, ry=math.pi / 2 * s):
                house.planks(k, -d / 2 + 0.02, d / 2 - 0.02, 0.06, h - 0.2, w / 2 - 0.02, w / 2, 'paint_green', 8)
        for j in range(7):
            k.grime = r.uniform(0.2, 0.7); a = -d / 2 - 0.03 + j * (d + 0.06) / 7; k.box((-w / 2 - 0.03, h - 0.2, a + 0.003), (w / 2 + 0.03, h - 0.165, a + (d + 0.06) / 7 - 0.003), 'wood', 0.005)
        for i in range(6):                                                 # trays, tipped toward the street
            for j, (zc, up) in enumerate(((0.3, 0.0), (-0.3, 0.05))):
                cx = -w / 2 + 0.27 + i * (w - 0.54) / 5; y0 = h - 0.165 + up; k.grime = r.uniform(0.1, 0.5)
                with k.at(cx, y0, zc, ry=r.uniform(-0.05, 0.05), rx=0.1):
                    for s in (-1, 1):
                        k.box((-0.24, 0, s * 0.26), (0.24, 0.1, s * 0.248), 'wood', 0.003); k.box((s * 0.24, 0, -0.25), (s * 0.228, 0.1, 0.25), 'wood', 0.003)
                    k.box((-0.23, 0, -0.25), (0.23, 0.01, 0.25), 'wood', 0); what = GOODS[j][i]
                    if what == 'lemon':
                        fruit(k, -0.215, 0.215, -0.235, 0.235, 0.012, 0.029, 'citrus', 1.2)
                    elif what == 'lime':
                        fruit(k, -0.215, 0.215, -0.235, 0.235, 0.012, 0.026, 'leaf', 1.1)
                    elif what == 'pots':
                        for u, v in ((-0.12, -0.13), (0.11, -0.12), (-0.11, 0.12), (0.12, 0.12)):
                            with k.at(u, 0.012, v):
                                pot(k, 0.085, 0.15, 'rim' if r.random() < 0.6 else 'belly')


def bell(k, s):
    r = s['w'] / 2; k.grime = 0.4
    k.lathe((s['x'], s['y'], s['z']), (0, 1, 0), [(r * 0.8, 0.03), (r, 0), (r * 0.98, 0.05), (r * 0.72, 0.24), (r * 0.6, 0.5), (r * 0.5, 0.68), (r * 0.2, 0.76), (0, 0.77)], 'bronze', 28, caps=False)
    k.tube([(s['x'], s['y'] + 0.7, s['z']), (s['x'], s['y'] + 1.0, s['z'])], 0.05, 'iron', 10)


THINGS = {
    'crate': lambda k, s: crate(k, s['x'], s['y'], s['z'], s['w'], s['h'], s['d'], ry=s['ry']), 'planter': lambda k, s: planter(k, s['x'], s['y'], s['z'], s['w'], s['h'], s['d']),
    'stall': lambda k, s: stall(k, s['x'], s['y'], s['z']), 'bell': bell,
}


def land(x, z):
    """Height of the hillside the town stands on, and of the coast to both sides of it."""
    p = np.stack([x, 0 * x, z], 1); a = np.abs(x); out = np.clip((a - 45) / 400, 0, 1) ** 1.3 * np.where(x > 0, 330, 210)
    shore = 24 + out + np.clip((a - 37) / 40, 0, 1) * (noise(p, 60, 1) * 14 + noise(p, 17, 2) * 5) - 170 * np.clip((a - 520) / 200, 0, 1) ** 2
    d = shore - z; h = np.where(d > 0, 13 * np.clip(d / 50, 0, 1) ** 0.8 + 55 * np.clip((d - 45) / 190, 0, 1) ** 1.2, d * 0.4)
    far = np.clip((np.maximum(a - 37, -26 - z)) / 25, 0, 1)
    return h - 0.7 + far * (noise(p, 45, 3) * 5 + noise(p, 13, 0) * 1.6 + noise(p, 5, 1) * 0.7) * np.clip(d / 14, 0, 1)


def build_hill_far():
    """What lies round the town and is never reached: the hillside, two islands, the quay's face and boats at their moorings."""
    s = np.linspace(-1, 1, 121); xs = np.sinh(s * 4.2) / math.sinh(4.2) * 900; t = np.linspace(0, 1, 90); zs = 420 - t * 900
    xs = np.unique(np.concatenate([xs[np.abs(xs) > 37], [-37, 37], np.linspace(-37, 37, 9)])); zs = np.unique(np.concatenate([np.linspace(-420, -60, 24), np.linspace(-60, 60, 41), np.linspace(60, 420, 25), [-26, 25]]))
    X, Z = np.meshgrid(xs, zs, indexing='ij'); ground('hillside', X, Z, land(X.ravel(), Z.ravel()).reshape(X.shape), lambda x, z: (np.abs(x) < 37) & (z < 25) & (z > -26))
    for i, (x, z, r, h) in enumerate(((-420, 900, 210, 46), (150, 1150, 260, 70))):
        u, v = np.meshgrid(np.linspace(-1, 1, 76), np.linspace(-1, 1, 36), indexing='ij'); d = np.clip(1 - (u * u + v * v), 0, 1); q = np.stack([u.ravel() * r, 0 * u.ravel() + i * 50, v.ravel() * r], 1)
        rough = sum((1 - 2 * np.abs(noise(q, r * s, n))) * a for s, a, n in ((0.5, 0.5, 1), (0.21, 0.28, 2), (0.09, 0.1, 3), (0.045, 0.03, 0))).reshape(u.shape)
        ground(f'island{i}', x + u * r, z + v * r * 0.6, h * (d ** 0.6 * (0.55 + 0.6 * rough) + 0.12 * np.minimum(d * 8, 1)) - 3, lambda x, z: x > 1e9)
    k = Kit('scrub', 10); g = k.rng
    for i in range(1300):                                                  # bushes, and cypresses that stand over the walls
        x, z, tall = g.choice((-1, 1)) * (39 + g.expovariate(1 / 55)), g.uniform(-160, 90), i % 13 == 0; y = float(land(np.array([x]), np.array([z]))[0])
        if y < 0.8 or (tall and y < 5):
            continue
        s = g.uniform(0.5, 1.7) * (1 + max(0, abs(x) - 60) / 70); prof = [(0.1, 0), (0.9, 0.1), (1.0, 0.45), (0.62, 0.85), (0, 1)]; h = s * g.uniform(0.7, 1.1)
        if tall:
            s, h, prof = g.uniform(0.6, 0.95), g.uniform(5, 8.5), [(0.2, 0), (0.75, 0.07), (1.0, 0.25), (0.86, 0.5), (0.5, 0.8), (0, 1)]
        k.grime = g.uniform(0.2, 0.9); k.lathe((x, y - 0.3, z), (g.gauss(0, 0.04), 1, g.gauss(0, 0.04)), [(a * s * g.uniform(0.85, 1.15), b * h) for a, b in prof], 'scrub' if tall or g.random() < 0.8 else 'leaf_dry', 8, caps=False)
    k.build()
    k = Kit('mooring', 8); quay.blocks(k, -37, 37, -1.6, 0.0, 25.03)
    for x, z, ry, hull, band in ((6.5, 27.3, 0.12, 'paint_white', 'paint_blue'), (14.5, 28.2, -0.5, 'paint_blue', 'paint_white'), (-9, 27.6, 0.2, 'paint_green', 'paint_white'), (-21, 29, 1.2, 'paint_white', 'paint_green'), (24, 27.4, -0.1, 'paint_white', 'paint_blue')):
        with k.at(x, -1.02, z, ry=ry, rx=k.rng.uniform(-0.03, 0.03)):
            quay.boat(k, hull=hull, band=band)
        c, n = math.cos(ry), math.sin(ry)
        for e in (-1, 1):
            at = (x + e * 1.2, -0.28, 25.05)
            with k.at(*at):
                quay.ring(k)
            quay.rope(k, (at[0], -0.36, 25.09), (x + e * c * 2.6, 0.02, z - e * n * 2.6), 0.3)
    k.build()


def ground(name, X, Z, Y, hole):
    """Rough land over a grid of points, rock with scrub on it."""
    n, m = X.shape; i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij'); a = (i * m + j).ravel(); q = np.stack([a, a + 1, a + m + 1, a + m], 1); p = np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1); mid = p[q].mean(1)
    q = q[~hole(mid[:, 0], mid[:, 2]) & (p[q][:, :, 1].max(1) > -1.2)]; f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    no = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); no /= np.linalg.norm(no, axis=1, keepdims=True) + 1e-9; vn = np.zeros_like(p)
    for c in range(3):
        np.add.at(vn, f[:, c], no)
    vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9
    me = bpy.data.meshes.new(name); me.from_pydata(p.tolist(), [], f.tolist())
    me.materials.append(bpy.data.materials.get('scrub') or bpy.data.materials.new('scrub')); col = np.zeros((len(f) * 3, 4)); col[:, 1] = np.clip(0.4 + noise(p[f.ravel()], 12, 3) * 0.4, 0, 1); col[:, 3] = 1
    finish(me, p[f.ravel()], vn[f.ravel()], np.full(len(f), 1), np.zeros(len(f)), col, np.full(len(f), 3)); bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, me))


def build_hill_green():
    k = Kit('cloth', 5); at = line(k, (13.02, 8.82, 0.75), (16.84, 8.72, 2.35), sag=0.16); o = (-0.39, 0, 0.92)
    sheet(k, at, 0.1, 0.34, 0.74, 'linen', o, pegs=2, folds=2); sheet(k, at, 0.39, 0.5, 0.5, 'linen_blue', o, pegs=1, folds=1, shape=shirt); sheet(k, at, 0.55, 0.65, 0.46, 'linen', o, pegs=1, folds=1); sheet(k, at, 0.69, 0.9, 0.62, 'linen_blue', o, pegs=2, folds=2)
    with facing(k, FRONT, 6.5, 8.5):
        awning(k, 2.5, out=1.45, fall=0.42)
    k.build()['thin'] = 1
    k = Kit('stems', 6); g = Green('flowers', 2)                           # it grows at the corner of the alley and lies over the roof's edge
    vine(k, [(12.72, 5.95, 2.12), (12.78, 6.5, 2.1), (12.66, 7.2, 2.08), (12.74, 8.0, 2.09), (12.6, 8.7, 2.12), (12.3, 9.15, 2.0)], 0.034, 0.012)
    vine(k, [(12.76, 6.3, 2.1), (12.88, 7.0, 2.1), (12.95, 7.9, 2.08), (13.12, 8.6, 1.9), (13.12, 9.0, 1.1)], 0.02, 0.007)
    vine(k, [(12.7, 7.8, 2.09), (12.3, 8.5, 2.12), (11.8, 8.85, 2.12), (11.2, 8.98, 2.14)], 0.016, 0.006)
    wall = lambda p: (p[:, 0] < 13.015) & (p[:, 2] < 2.015) & (p[:, 1] < 9.06)
    bush(g, [(12.75, 8.75, 2.12, 0.46, 0.42, 0.3), (12.25, 8.98, 2.1, 0.55, 0.34, 0.32), (11.65, 9.05, 2.08, 0.46, 0.22, 0.26), (11.15, 9.08, 2.06, 0.36, 0.15, 0.2), (13.08, 8.75, 1.65, 0.24, 0.42, 0.5), (13.1, 8.95, 1.05, 0.2, 0.24, 0.44),
             (12.85, 8.2, 2.12, 0.3, 0.42, 0.22), (12.7, 7.6, 2.1, 0.2, 0.36, 0.15), (12.4, 8.45, 2.1, 0.28, 0.26, 0.2)], 15000, behind=wall)
    for x, y, z, dx, dz, n in ((12.1, 8.75, 2.3, -0.1, 0.12, 0.7), (11.5, 8.95, 2.28, 0.05, 0.1, 0.45), (12.75, 8.4, 2.36, 0.1, 0.14, 0.9), (13.28, 8.6, 1.5, 0.12, 0.05, 0.75), (13.26, 8.85, 0.8, 0.08, -0.1, 0.5), (10.95, 9.05, 2.2, -0.2, 0.08, 0.3), (12.45, 8.5, 2.33, -0.05, 0.16, 0.6)):
        path = [(x + dx * t, y + 0.1 * math.sin(t * 2) - n * t * t, z + dz * math.sin(t * 1.8)) for t in np.linspace(0, 1, 9)]
        vine(k, path, 0.004, 0.002); shoot(g, path)
    q = g.r.normal(size=(420, 2)) * (0.75, 0.5) + (12.9, 2.55); q = q[~((q[:, 0] < 13.06) & (q[:, 1] < 2.06)) & ((q[:, 1] > 1.02) | (q[:, 0] < 13))]; n = len(q)     # what it has dropped
    g.leaves(np.column_stack([q[:, 0], np.full(n, 6.008), q[:, 1]]), g.r.normal(size=(n, 3)) * (1, 0.15, 1), np.array([0, 1, 0]) + g.r.normal(size=(n, 3)) * 0.22, g.r.uniform(0.03, 0.055, n), 0.9, 'bract_pale', grime=0.5)
    r = random.Random(9)
    for x, y, z, rad, h, kind in POTS:
        top = y + h * 0.95; s = rad * 1.25; what = r.random()
        mats = ('bract_pale', 'bract', 'leaf', 'leaf_dry') if what < 0.6 else ('leaf', 'leaf_dry', 'leaf', 'leaf_dry')
        bush(g, [(x, top + s * 0.75, z, s, s * 0.8, s), (x + s * 0.4, top + s * 0.5, z + s * 0.3, s * 0.7, s * 0.6, s * 0.7), (x - s * 0.3, top + s * 0.4, z - s * 0.1, s * 0.7, s * 0.5, s * 0.6)], int(520 * (rad / 0.15) ** 1.3), size=(0.026, 0.052), flower=0.3, mats=mats, droop=0.1, wide=0.8)
    x, y, z = 17.8, 9.72, -2.6
    bush(g, [(x, y + 0.28, z, 0.6, 0.36, 0.6), (x - 0.35, y + 0.15, z + 0.3, 0.4, 0.28, 0.35), (x + 0.3, y + 0.5, z - 0.1, 0.38, 0.32, 0.38)], 3200, size=(0.035, 0.065), flower=0.18, mats=('bract', 'bract_pale', 'leaf', 'leaf_dry'))
    k.build(); g.build()


def build():
    """The whole corner at once, for art/look.py."""
    build_hill_walls(); build_hill_street(); build_hill_things(); build_hill_green()
