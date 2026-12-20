"""Hill Town, built on the solids of shared/maps/hilltown.js. So far one corner of it is dressed (CORNER): the market street, the alley
stair up from it and the tall house. The rest stands in plain plaster, so that the corner has a town around it.

    sh tools/model.sh town:hill_walls town:hill_street town:hill_things town:hill_green town:hill_rest
"""
import json
import math
import random
import subprocess

import numpy as np

import garden
import house
import maps
import street
from cloth_line import awning, line, sheet, shirt
from garden import Green, bush, pot, shoot, vine
from kit import Kit, V
from lime import Lime

MAP = 'hilltown'
CORNER = (5, 20, -6, 9)                                                     # x from, to, z from, to
SOLIDS = json.loads(subprocess.run(['node', '--input-type=module', '-e', "import m from './shared/maps/hilltown.js'; console.log(JSON.stringify(m.solids))"], cwd=maps.ROOT, capture_output=True, text=True, check=True).stdout)
LIME = {'plaster': ('lime', 0.12), 'parapet': ('lime', 0.2), 'church': ('lime', 0.1), 'stone': ('lime_rubble', 0.2), 'roof': ('lime', 0.42), 'timber': ('wood_dark', 0.3), 'paving': ('lime_edge', 0.35), 'steps': ('lime_edge', 0.3), 'quay': ('stone', 0.6)}
BED = 0.008                                                                # mortar lies this far below the top of the stones
RISE, RUN = 3 / 18, 5 / 18

# openings in the corner that are not in the collision: (wall, along it, underside, width, height). A wall is the way it faces and where it is
FRONT, ALLEY, TALL, BACK = ('z+', 0), ('x+', 13), ('x-', 16.85), ('z+', -1)
DOORS = [(FRONT, 9.7, 6, 1.05, 2.15, 'paint_blue')]
WINDOWS = [(FRONT, 11.55, 6.95, 0.8, 1.15, 'paint_blue', 'open'), (FRONT, 7.4, 6.95, 0.8, 1.15, 'paint_blue', 'closed'), (ALLEY, -2.35, 8.0, 0.5, 0.62, 'paint_blue', 'closed')]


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


def mass(name, x0, x1, z0, z1, y0=-1.0, y1=25.0, dressed=False, **how):
    """The plastered town between these planes, as one soft thing."""
    edge = 0.45; L = Lime(name, (x0 - edge, y0, z0 - edge), (x1 + edge, y1, z1 + edge), seed=3)
    for s in SOLIDS:
        if s['mat'] not in LIME or s['kind'] == 'mesh':
            continue
        a, b = spans(s); mat, grime = LIME[s['mat']]; floor = s['mat'] in ('paving', 'steps')
        if b[0] < x0 - 1 or a[0] > x1 + 1 or b[2] < z0 - 1 or a[2] > z1 + 1:
            continue
        if not dressed and floor:
            mat = 'flag'
        if s['kind'] == 'ramp':
            for p, q, r, t, y in steps(s):
                L.box((p, s['y0'] - 0.2, r), (q, y, t), mat, grime=grime, sink=BED if dressed else 0)
        elif s['ry']:
            c, n = math.cos(s['ry']), math.sin(s['ry']); m = (s['w'] + s['d']) / 2
            L.shape((s['x'] - m, a[1], s['z'] - m), (s['x'] + m, b[1], s['z'] + m), lambda x, y, z, s=s: (np.abs((x - s['x']) * c - (z - s['z']) * n) < s['w'] / 2) & (np.abs((x - s['x']) * n + (z - s['z']) * c) < s['d'] / 2), mat, grime=grime)
        else:
            L.box(a, b, mat, grime=grime, sink=BED if dressed and floor else 0)
            if s['mat'] == 'roof':                                         # a low lip keeps the rain off the walls
                e = 0.22; L.box((a[0], b[1], a[2]), (b[0], b[1] + 0.075, b[2]), 'lime', grime=0.25); L.cut((a[0] + e, b[1], a[2] + e), (b[0] - e, b[1] + 0.1, b[2] - e))
    if dressed:
        dress(L)
    else:                                                                  # leave a hole where the corner goes
        cx0, cx1, cz0, cz1 = CORNER
    def keep(p, n):
        ok = (p[:, 0] > x0 - 0.02) & (p[:, 0] < x1 + 0.02) & (p[:, 2] > z0 - 0.02) & (p[:, 2] < z1 + 0.02) & (p[:, 1] > y0 + 0.05)
        return ok if dressed else ok & ~((p[:, 0] > cx0) & (p[:, 0] < cx1) & (p[:, 2] > cz0) & (p[:, 2] < cz1))
    ob = L.build(keep=keep, **how); print(name, len(ob.data.polygons), 'faces')
    return ob


def recess(L, wall, u, y, w, h, deep=house.DEEP):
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
    recess(L, FRONT, 6.2, 7.15, 0.42, 0.5, 0.2)                            # a niche for a lamp
    L.box((12.98, 5.95, -0.02), (13.06, 6.5, 0.06), 'lime', grime=0.4)     # the corner people brush past, thickened


def build_hill_walls():
    x0, x1, z0, z1 = CORNER; xm, zm = (x0 + x1) / 2, (z0 + z1) / 2
    for i, (a, b) in enumerate(((x0, xm), (xm, x1))):
        for j, (c, d) in enumerate(((z0, zm), (zm, z1))):
            mass(f'corner{i}{j}', a, b, c, d, y0=2.6, y1=13, dressed=True, adaptivity=0.08, finest=0.3)


def build_hill_rest():
    for i, x in enumerate(np.arange(-37, 37, 12.4)):
        for j, z in enumerate(np.arange(-26, 25, 12.75)):
            mass(f'rest{i}{j}', x, x + 12.4, z, z + 12.75, adaptivity=0.4, finest=2.2)


def floors():
    """Every paved rectangle that lies in the corner, with its height, less what stands on it."""
    cx0, cx1, cz0, cz1 = CORNER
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
            a, b = spans(s)
            if a[0] >= CORNER[0] and b[0] <= CORNER[1] and a[2] >= CORNER[2] and b[2] <= CORNER[3]:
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
    k.build()
    k = Kit('iron', 2)
    for wall, u, y in ((FRONT, 8.65, 8.35), (ALLEY, -0.75, 8.75), (TALL, 4.35, 8.3)):
        with facing(k, wall, u, y):
            house.lantern(k)
    stair = next(s for s in SOLIDS if s['mat'] == 'steps' and s.get('along') and s['x0'] == 13 and s['y0'] == 6)
    for z in (-3.9, -2.6, -1.25):                                          # a handrail along the sunny wall
        y = 6 + (1 - z) / 5 * 3 + 0.95; k.tube([(16, y - 0.07, z), (15.93, y - 0.07, z), (15.93, y, z)], 0.008, 'iron', 6, bend=0.02)
    k.tube([(15.93, 6 + (1 - z) / 5 * 3 + 0.95, z) for z in (-1.0, -4.1)], 0.019, 'iron', 10)
    for u, y in ((6.6, 8.86), (12.55, 8.86)):
        with facing(k, FRONT, u, y):
            house.spout(k)
    with facing(k, ALLEY, -3.3, 8.86):
        house.spout(k)
    house.wire(k, [(5.0, 8.62, 0.012), (9.9, 8.6, 0.012), (12.2, 8.62, 0.012), (12.2, 8.2, 0.012)]); house.wire(k, [(13.012, 8.45, -0.2), (13.012, 8.5, -3.9)])
    k.build()
    k = Kit('market', 3); stall(k, 7.5, 6, 3); crate(k, 12.2, 6, 4.6, 1.2, 1.15, 1.2); planter(k, 17.8, 9, -2.6, 1.5, 0.8); k.build()
    k = Kit('pots', 4)
    for x, y, z, r, h, kind in POTS:
        with k.at(x, y, z, ry=k.rng.uniform(0, 6)):
            pot(k, r, h, kind)
    k.build()


POTS = [(10.55, 6, 0.24, 0.17, 0.33, 'rim'), (10.95, 6, 0.22, 0.13, 0.26, 'rim'), (8.85, 6, 0.26, 0.2, 0.46, 'belly'), (13.18, 7.17, -0.83, 0.12, 0.22, 'rim'), (13.18, 7.83, -1.93, 0.13, 0.24, 'rim'), (16.65, 6, 4.35, 0.2, 0.5, 'belly'), (16.6, 6, 6.6, 0.18, 0.34, 'rim')]


def opened(k, w, h, tall):
    """The frame of an opening people shoot and walk through, its shutters folded back on the wall."""
    f = 0.06; k.grime = 0.4; deep = 0.3
    for s in (-1, 1):
        a, b = sorted((s * w / 2, s * (w / 2 - f))); k.box((a, 0, -deep + 0.05), (b, h, -deep + 0.14), 'paint_blue', 0.006)
        with k.at(s * (w / 2 + 0.012), 0.02, 0.012, ry=s * (math.pi - 0.04)):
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


def planter(k, x, y, z, w, h):
    """A whitewashed trough of masonry, with earth in it."""
    k.grime = 0.45; t = 0.14
    with k.at(x, y, z):
        for s in (-1, 1):
            k.box((-w / 2, 0, s * w / 2), (w / 2, h, s * (w / 2 - t)), 'lime_old', 0.035); k.box((s * w / 2, 0, -w / 2 + t - 0.03), (s * (w / 2 - t), h - 0.002, w / 2 - t + 0.03), 'lime_old', 0.035)
        k.grime = 1.0; k.box((-w / 2 + t, 0, -w / 2 + t), (w / 2 - t, h - 0.09, w / 2 - t), 'wood_dark', 0)


def fruit(k, x0, x1, z0, z1, y, r, mat, count):
    """Round things heaped in a tray."""
    g = k.rng; nx, nz = max(1, int((x1 - x0) / (r * 1.95))), max(1, int((z1 - z0) / (r * 1.95)))
    for layer in range(3):
        for i in range(nx - layer):
            for j in range(nz - layer):
                if g.random() < 0.12 * layer + 0.02:
                    continue
                c = V((x0 + (i + 0.5 + layer * 0.5) * (x1 - x0) / nx + g.gauss(0, 0.004), y + r + layer * r * 1.35, z0 + (j + 0.5 + layer * 0.5) * (z1 - z0) / nz + g.gauss(0, 0.004))); q = r * g.uniform(0.88, 1.06); k.grime = g.uniform(0, 0.3)
                k.lathe(c - V((0, q, 0)), V((g.gauss(0, 0.2), 1, g.gauss(0, 0.2))), [(0, 0), (q * 0.7, q * 0.3), (q, q), (q * 0.7, q * 1.7), (0, q * 1.98)], mat, 9, caps=False)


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
                if r.random() < 0.08:
                    continue
                with k.at(cx, y0, zc, ry=r.uniform(-0.05, 0.05), rx=0.1):
                    for s in (-1, 1):
                        k.box((-0.24, 0, s * 0.26), (0.24, 0.1, s * 0.248), 'wood', 0.003); k.box((s * 0.24, 0, -0.25), (s * 0.228, 0.1, 0.25), 'wood', 0.003)
                    k.box((-0.23, 0, -0.25), (0.23, 0.01, 0.25), 'wood', 0); what = r.choice(('lemon', 'orange', 'leaf', 'orange', 'lemon', 'clay'))
                    fruit(k, -0.215, 0.215, -0.235, 0.235, 0.012, 0.034 if what != 'orange' else 0.04, {'lemon': 'citrus', 'orange': 'citrus', 'leaf': 'leaf', 'clay': 'bract'}[what], 40)


def build_hill_green():
    k = Kit('cloth', 5); at = line(k, (13.02, 8.82, -0.05), (16.84, 8.72, 2.35), sag=0.14); o = (-0.53, 0, 0.85)
    sheet(k, at, 0.1, 0.36, 0.72, 'linen', o, pegs=2, folds=2); sheet(k, at, 0.4, 0.5, 0.5, 'linen_blue', o, pegs=1, folds=1, shape=shirt); sheet(k, at, 0.55, 0.64, 0.46, 'linen', o, pegs=1, folds=1); sheet(k, at, 0.68, 0.9, 0.62, 'linen_blue', o, pegs=2, folds=2)
    with facing(k, FRONT, 7.6, 8.5):
        awning(k, 2.6, out=1.45, fall=0.42)
    k.build()['thin'] = 1
    k = Kit('stems', 6); g = Green('flowers', 2)
    vine(k, [(12.72, 5.95, 0.12), (12.78, 6.5, 0.1), (12.66, 7.2, 0.08), (12.74, 8.0, 0.09), (12.6, 8.7, 0.12), (12.3, 9.15, 0.0)], 0.034, 0.012)
    vine(k, [(12.76, 6.3, 0.1), (12.88, 7.0, 0.1), (12.95, 7.9, 0.08), (13.12, 8.6, -0.1), (13.12, 9.0, -0.9)], 0.02, 0.007)
    vine(k, [(12.7, 7.8, 0.09), (12.2, 8.5, 0.12), (11.5, 8.85, 0.12), (10.8, 8.95, 0.14)], 0.016, 0.006)
    wall = lambda p: ((p[:, 0] < 13.0) & (p[:, 2] < 0.015) & (p[:, 1] < 9.03)) | ((p[:, 0] < 13.02) & (p[:, 2] < 0.02) & (p[:, 1] < 9.0))
    bush(g, [(12.75, 8.75, 0.12, 0.5, 0.42, 0.3), (12.25, 8.98, 0.1, 0.55, 0.34, 0.32), (11.6, 9.03, 0.1, 0.5, 0.24, 0.27), (11.0, 9.05, 0.1, 0.4, 0.18, 0.22), (13.08, 8.75, -0.35, 0.24, 0.42, 0.5), (13.1, 8.95, -1.0, 0.22, 0.26, 0.48),
             (12.85, 8.2, 0.12, 0.3, 0.42, 0.22), (12.62, 7.6, 0.1, 0.2, 0.36, 0.15), (12.3, 8.45, 0.1, 0.3, 0.26, 0.2)], 9000, behind=wall)
    for x, y, z, dx, dz, n in ((12.1, 8.75, 0.3, -0.1, 0.12, 0.7), (11.4, 8.9, 0.28, 0.05, 0.1, 0.55), (12.75, 8.4, 0.36, 0.1, 0.14, 0.9), (13.28, 8.6, -0.5, 0.12, 0.05, 0.75), (13.26, 8.85, -1.3, 0.08, -0.1, 0.5), (10.7, 9.0, 0.22, -0.2, 0.08, 0.35), (12.45, 8.5, 0.33, -0.05, 0.16, 0.6)):
        path = [(x + dx * t, y + 0.1 * math.sin(t * 2) - n * t * t, z + dz * math.sin(t * 1.8)) for t in np.linspace(0, 1, 9)]
        vine(k, path, 0.004, 0.002); shoot(g, path)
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
