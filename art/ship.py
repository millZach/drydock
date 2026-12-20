"""The icebreaker HALDIS, in two halves on keel blocks with her middle open. The outline is hullSection() from shared/maps/dock.js."""
import math

from kit import Kit, V

DECK = 8.5


def half(x, y):
    """Half breadth of the hull at x and height y. Same curve as shared/maps/dock.js."""
    c = lambda v: max(0.0, min(1.0, v))
    t, b = c((x - 15) / 10.6), c((x - 15) / 9.2)
    deck, kl = 0.35 + 4.65 * (1 - t ** 3) ** 0.8, 4.2 * (1 - b * b) ** 0.9
    ky, turn, e = keel(x), 0.15 + 0.85 * t ** 0.8, 2 - 0.7 * t
    h = (y - ky) / ((DECK - ky) * turn)
    return kl if h <= 0 else deck if h >= 1 else kl + (deck - kl) * (1 - (1 - h) ** e)


def keel(x):
    return 2.6 + 3.4 * max(0.0, min(1.0, (x - 21) / 4.6)) ** 1.7


SEAMS_Y = [3.75, 4.62, 4.78, 5.7, 6.9, 7.9, DECK]          # strakes; the waterline paint falls on two of them
PAINT = ['hull_red', 'hull_red', 'paint_white', 'hull_navy', 'hull_navy', 'hull_navy', 'hull_navy']
SEAMS_X = [3.5, 6.1, 8.9, 11.7, 14.5, 17.1, 19.4, 21.4, 23.2, 24.6, 25.6]


def girth(x, lo, hi, n):
    """Points round one side between two strake lines, from below up."""
    ky = keel(x)
    a, b = max(lo, ky), max(hi, ky)
    return [(half(x, a + (b - a) * j / n), a + (b - a) * j / n) for j in range(n + 1)]


def section(i):
    """One half of the ship. i = 0 is the bow (east), 1 the stern."""
    k = Kit(f'ship{i}', i); r = k.rng
    with k.at(ry=math.pi * i):
        for s in (-1, 1):
            for a, (xa, xb) in enumerate(zip(SEAMS_X, SEAMS_X[1:])):
                nx = max(3, round((xb - xa) / 0.2))
                xs = [xa + (xb - xa) * j / nx for j in range(nx + 1)]
                lows = [2.6] + SEAMS_Y[:-1]
                for b, (lo, hi) in enumerate(zip(lows, SEAMS_Y)):
                    ny = 7 if b == 0 else 1 if b == 2 else 4
                    k.grime = r.uniform(0.2, 0.7) if b != 2 else 0.5
                    grid = []
                    for j, x in enumerate(xs):
                        row = []
                        for q, (z, y) in enumerate(girth(x, lo, hi, ny)):
                            # plating sags a few millimetres between the frames it is welded to
                            sag = 0.006 * math.sin(math.pi * ((x - 3.5) / 0.7 % 1)) ** 2 * math.sin(math.pi * q / ny) if b != 2 else 0
                            row.append((x, y, s * (z - sag)))
                        grid.append(row)
                    k.sheet(grid if s < 0 else [g[::-1] for g in grid], PAINT[b])
                    if b not in (1, 2) and hi < DECK:
                        pts = [(x, max(hi, keel(x)), s * half(x, max(hi, keel(x)))) for x in xs]
                        for p, q in zip(pts[::2], pts[2::2] + [pts[-1]]):
                            if (V(p) - V(q)).length > 0.01:
                                k.weld(p, q, 0.007, PAINT[b], (0, 0, s))
                # butt weld at the plate's end
                if a:
                    col = []
                    for lo, hi in zip([2.6] + SEAMS_Y[:-1], SEAMS_Y):
                        col += [((xa, y, s * z), hi) for z, y in girth(xa, lo, hi, 3)]
                    for (p, h), (q, _) in zip(col, col[1:]):
                        if (V(p) - V(q)).length > 0.01:
                            k.weld(p, q, 0.007, PAINT[SEAMS_Y.index(h)], (0, 0, s))
            # flat of bottom
            k.grime = 0.55
            for xa, xb in zip(SEAMS_X[:-1], SEAMS_X[1:]):
                xs = [xa + (xb - xa) * j / 8 for j in range(9)]
                g = [[(x, keel(x), 0), (x, keel(x), s * half(x, keel(x)) * 0.5), (x, keel(x), s * half(x, keel(x)))] for x in xs]
                k.sheet(g if s < 0 else [q[::-1] for q in g], 'hull_red')
            # rubbing strake, zincs, draft marks, name
            k.grime = 0.6
            pts = [(x, 8.22, s * (half(x, 8.22) + 0.03)) for x in [3.5 + 22 * j / 30 for j in range(31)]]
            k.tube(pts, 0.065, 'hull_navy', 10)
            for x in (6.5, 10, 13.5, 17):
                for y in (3.3, 4.1):
                    z = half(x, y)
                    k.box((x - 0.2, y - 0.05, s * (z - 0.01)), (x + 0.2, y + 0.05, s * (z + 0.04)), 'primer_grey', 0.012)
            side = '-z' if s < 0 else 'z'
            k.mark('draft', (4.9, 3.75, s * 5), side, 0.2, 2.1, depth=0.3)
            k.mark('draft', (19.2, 4.6, s * half(19.2, 4.6)), (0, 0.1, s), 0.2, 2.1, depth=0.9)
            if i == 0:
                k.mark('ship', (20.0, 7.35, s * half(20, 7.35)), (0.22, -0.12, s), 4.4, 0.72, depth=1.0)
                k.mark('plimsoll', (6.8, 4.95, s * 5), side, 0.62, 0.4)
            else:
                k.mark('port', (20.6, 6.6, s * half(20.6, 6.6)), (0.25, -0.15, s), 2.1, 0.36, depth=1.0)
                k.mark('ship', (20.0, 7.35, s * half(20, 7.35)), (0.22, -0.12, s), 3.2, 0.52, depth=1.0)
            for x, y, m in ((8.6, 6.6, 'run0'), (12.4, 7.3, 'run1'), (15.9, 7.0, 'run2'), (10.4, 5.5, 'run2'), (18.4, 5.6, 'run0')):
                k.mark(m, (x + r.uniform(-0.8, 0.8), y, s * half(x, y)), side, r.uniform(0.5, 0.9), r.uniform(1.4, 2.2), depth=0.4)
            for x, y, m in ((11.2, 6.3, 'overspray2'), (7.2, 3.4, 'overspray')):
                k.mark(m, (x, y, s * half(x, y)), side, 1.9, 1.3, depth=0.4)
            # overboard discharges and sea chests
            for x, y, rad in ((7.6, 6.2, 0.09), (9.4, 5.2, 0.06), (14.2, 6.1, 0.11), (16.2, 5.3, 0.07)):
                z = half(x, y)
                k.lathe((x, y, s * (z - 0.02)), (0, 0, s), [(rad * 1.5, 0), (rad * 1.5, 0.035), (rad * 1.06, 0.045), (rad, 0.01), (0.0, -0.02)], 'hull_navy', 18, caps=False)
                k.mark('run1', (x, y - 0.75, s * half(x, y - 0.75)), side, 0.4, 1.5, depth=0.2)
            x, y = 12.6, 3.65
            k.box((x - 0.35, y - 0.25, s * (half(x, y) - 0.04)), (x + 0.35, y + 0.25, s * (half(x, y) + 0.02)), 'hull_red', 0.01)
            for j in range(6):
                k.box((x - 0.3 + j * 0.11, y - 0.2, s * (half(x, y))), (x - 0.25 + j * 0.11, y + 0.2, s * (half(x, y) + 0.03)), 'steel_dark', 0.004)
            # anchor in its pocket at the bow
            if i == 0:
                x, y = 22.6, 7.15; z = half(x, y); n = V((0.42, -0.12, s)).normalized()
                k.lathe(V((x, y, s * z)) - n * 0.05, n, [(0.34, 0), (0.34, 0.07), (0.25, 0.1), (0.22, 0.02), (0.0, -0.1)], 'hull_navy', 24, caps=False)
                c = V((x, y, s * z)) + n * 0.1
                k.cyl(c + V((0, 0.2, 0)), c - V((0, 0.42, 0)), 0.055, 'steel_dark', seg=14)
                for q in (-1, 1):
                    k.convex([c + V((0.02 * q, -0.5, 0.06 * s)), c + V((0.02 * q, -0.36, -0.04 * s)), c + V((0.4 * q, 0.02, 0.02 * s)), c + V((0.2 * q, -0.46, 0.07 * s)), c + V((0.26 * q, -0.32, -0.04 * s)), c + V((0.36 * q, -0.1, 0.08 * s))], 'steel_dark', 0.012)
                k.box(c + V((-0.24, -0.52, -0.07)), c + V((0.24, -0.38, 0.08)), 'steel_dark', 0.02)
                k.mark('run2', (x, y - 1.1, s * half(x, y - 1.1)), (0.42, -0.2, s), 0.7, 1.7, depth=0.6)
        k.sheet([[(25.6, y, half(25.6, y)), (25.6, y, -half(25.6, y))] for y in (6.0, 6.5, 7.2, 8, DECK)], 'hull_navy')       # stem
        k.tube([(25.6, y, 0) for y in (6.0, 6.8, 7.6, 8.4)], 0.07, 'hull_navy', 12)
        deck(k, i)
        cutaway(k, i)
        underbody(k, i)
    return k.build()


def deck(k, i):
    r = k.rng
    for xa, xb in zip(SEAMS_X, SEAMS_X[1:]):
        rows = [-1, -0.62, -0.21, 0.21, 0.62, 1]
        for a, b in zip(rows, rows[1:]):
            k.grime = r.uniform(0.3, 0.85)
            xs = [xa + (xb - xa) * j / 5 for j in range(6)]
            k.sheet([[(x, DECK, half(x, DECK) * a), (x, DECK, half(x, DECK) * b)] for x in xs], 'deck')
        k.weld((xa, DECK, -half(xa, DECK) + 0.05), (xa, DECK, half(xa, DECK) - 0.05), 0.006, 'deck', (0, 1, 0)) if xa > 3.6 else None
    for a in (-0.62, -0.21, 0.21, 0.62):
        xs = [3.55 + 21.3 * j / 14 for j in range(15)]
        for x0, x1 in zip(xs, xs[1:]):
            k.weld((x0, DECK, half(x0, DECK) * a), (x1, DECK, half(x1, DECK) * a), 0.006, 'deck', (0, 1, 0))
    k.grime = 0.6
    for s in (-1, 1):
        xs = [3.5 + 22.1 * j / 34 for j in range(35)]
        k.sheet([[(x, DECK + 0.035, s * (half(x, DECK) - 0.09)), (x, DECK + 0.035, s * (half(x, DECK) + 0.012)), (x, DECK - 0.16, s * (half(x, DECK) + 0.012))][::s] for x in xs], 'hull_navy', 0.35)
        k.sheet([[(x, DECK, s * (half(x, DECK) - 0.09)), (x, DECK + 0.035, s * (half(x, DECK) - 0.09))][::s] for x in xs], 'hull_navy', 0.6)
    # flush manholes, lashing points, seats where machinery will go
    for x, z in ((5.4, 2.6), (9.2, -2.9), (17.4, 2.4), (19.6, -1.6)):
        k.lathe((x, DECK, z), (0, 1, 0), [(0.34, 0), (0.34, 0.014), (0.0, 0.0142)], 'deck', 28, caps=False)
        for t in range(12):
            q = t * math.pi / 6
            k.bolt((x + math.cos(q) * 0.29, DECK + 0.014, z + math.sin(q) * 0.29), (0, 1, 0), 0.011)
    for x in (4.6, 7, 9.4, 16.6, 19, 21.4):
        for z in (-3.6, 3.6):
            if abs(z) < half(x, DECK) - 0.4:
                k.lathe((x, DECK, z), (0, 1, 0), [(0.09, 0), (0.09, 0.012), (0.05, 0.016), (0.045, 0.002), (0.0, 0.002)], 'steel', 16, caps=False)
    for x0, z0 in ((6.6, -1.4), (6.6, 1.0)):
        k.box((x0, DECK, z0), (x0 + 1.7, DECK + 0.02, z0 + 0.16), 'primer', 0.004); k.box((x0, DECK, z0 + 0.42), (x0 + 1.7, DECK + 0.02, z0 + 0.58), 'primer', 0.004)
    k.mark('cross', (10.2, DECK, 2.2), 'y', 0.4, 0.4); k.mark('chalk4', (10.7, DECK, 2.2), 'y', 0.4, 0.14); k.mark('chalk7', (8.3, DECK, -0.6), 'y', 0.7, 0.14, turn=0.3)
    k.mark('overspray', (16.5, DECK, -1.4), 'y', 2.4, 1.6); k.mark('oil0', (7.6, DECK, 0), 'y', 1.5, 1.2)
    # leads and hoses left lying
    for pts, rad, mat in (([(3.8, 1.5), (5.2, 1.9), (6.1, 0.6), (7.8, 0.4), (9.4, 1.5), (11.4, 1.6)], 0.016, 'rubber'), ([(3.7, -2.2), (5, -2.5), (7.4, -3.4), (10, -2.3), (11.5, -1.5)], 0.022, 'paint_red')):
        fine = []
        for p0, p1, p2, p3 in zip([pts[0]] + pts, pts, pts[1:], pts[2:] + [pts[-1]]):
            for j in range(8):
                t = j / 8
                fine.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(p0, p1, p2, p3)))
        k.tube([(x, DECK + rad, z) for x, z in fine], rad, mat, 8)


def cutaway(k, i):
    """The open end amidships: a bulkhead behind the frames, three decks, and raw plate edges."""
    r = k.rng; face, back = 3.5, 3.6
    k.grime = 0.5
    levels = [2.6, 3.9, 6.1, DECK]
    for lo, hi in zip(levels, levels[1:]):
        for a in range(4):
            z0, z1 = -5 + a * 2.5, -2.5 + a * 2.5
            k.grime = r.uniform(0.3, 0.7)
            n = 6
            pts = lambda z: max(-half(3.5, 2.6 + 0.001), min(half(3.5, 2.6 + 0.001), z)) if lo < 2.7 else z
            k.sheet([[(back, lo + (hi - lo) * j / n, max(-half(3.5, lo + (hi - lo) * j / n), min(half(3.5, lo + (hi - lo) * j / n), z))) for z in (z0, z1)] for j in range(n + 1)], ('primer', 'primer_grey', 'primer')[levels.index(lo)])
            if a:
                k.weld((back, lo, z0), (back, hi, z0), 0.006, 'primer', (-1, 0, 0))
    for y in (3.9, 6.1, DECK - 0.012):
        k.box((face, y - 0.012, -4.98), (back + 0.02, y + 0.004, 4.98), 'primer_grey', 0.002)
        k.weld((back, y - 0.014, -4.9), (back, y - 0.014, 4.9), 0.007, 'steel_dark', (-1, 0, 0))
    # stiffeners, with brackets where they land on a deck
    z = -4.5
    while z < 4.6:
        k.grime = r.uniform(0.3, 0.7)
        for lo, hi in ((3.9, 6.1), (6.1, DECK - 0.02)):
            k.beam((3.555, lo + 0.005, z), (3.555, hi - 0.02, z), 'primer', h=0.1, w=0.07, t=0.011, up=(-1, 0, 0), kind='L', bevel=0.002)
            for y, d in ((lo + 0.005, 1), (hi - 0.02, -1)):
                k.convex([(3.51, y, z - 0.03 + q) for q in (0, 0.01)] + [(3.6, y, z - 0.03 + q) for q in (0, 0.01)] + [(3.6, y + d * 0.22, z - 0.03 + q) for q in (0, 0.01)], 'primer', 0)
        z += 0.6
    for zz in (-3.6, -1.8, 0, 1.8, 3.6):                                   # floors in the double bottom
        k.box((face, 2.62, zz - 0.007), (back, 3.89, zz + 0.007), 'primer', 0.001)
        for y in (3.25,):
            k.lathe((back - 0.003, y, zz + 0.9 if zz < 3 else zz - 0.9), (-1, 0, 0), [(0.3, 0), (0.0, 0.001)], 'rubber', 24, caps=False)
    # edge of the shell plating, ground bright where it was cut
    for s in (-1, 1):
        ys = [2.6 + (DECK - 2.6) * (j / 24) ** 1.6 for j in range(25)]
        k.sheet([[(face - 0.004, y, s * (half(3.5, y) + 0.002)), (face - 0.004, y, s * (half(3.5, y) - 0.022))][::s] for y in ys], 'steel', 0.2)
        k.sheet([[(face - 0.004, y, s * (half(3.5, y) - 0.022)), (back, y, s * (half(3.5, y) - 0.022))][::s] for y in ys], 'primer', 0.0)
    k.sheet([[(face - 0.004, 2.6, z), (face - 0.004, 2.625, z)] for z in (-4.2, 4.2)], 'steel', 0.2)
    # a watertight door that leads nowhere yet, cable bundles, pipe stubs
    k.grime = 0.4
    k.box((3.56, 6.16, -1.1), (3.6, 8.0, -0.3), 'paint_white', 0.02); k.box((3.535, 6.24, -1.02), (3.565, 7.92, -0.38), 'paint_white', 0.03)
    for y in (6.45, 7.08, 7.7):
        k.box((3.52, y - 0.02, -0.46), (3.54, y + 0.02, -0.26), 'steel', 0.006)
    for zz, y, rad in ((2.1, 5.6, 0.07), (2.4, 5.62, 0.05), (2.62, 5.6, 0.035), (-2.7, 7.9, 0.09), (-3.1, 7.9, 0.05), (3.3, 7.6, 0.11), (-1.5, 4.6, 0.08)):
        k.lathe((back, y, zz), (-1, 0, 0), [(rad * 1.5, 0), (rad * 1.5, 0.012), (rad, 0.014), (rad, 0.09), (rad * 0.86, 0.09), (rad * 0.84, 0.02), (0, 0.018)], 'primer_grey', 16, caps=False)
    k.mark(f'chalk{0 if i == 0 else 1}', (back, 5.05, 1.2), '-x', 1.1, 0.24, depth=0.06); k.mark('chalk2', (back, 7.3, 0.9), '-x', 0.6, 0.16, depth=0.06); k.mark('chalk5', (back, 4.6, -3.3), '-x', 0.8, 0.13, depth=0.06); k.mark('chalk4', (back, 8.2, 2.1), '-x', 0.34, 0.14, depth=0.06)


def underbody(k, i):
    """What hangs below either end: rudder and propeller at the stern, ice knife and a shored plate at the bow."""
    k.grime = 0.45
    if i == 1:
        foil = lambda x: 0.15 * math.sqrt(max(0.0, 1 - ((x - 22.75) / 0.55) ** 2)) if x < 22.75 else 0.15 * (1 - ((x - 22.75) / 1.25) ** 1.6) + 0.012
        xs = [22.2, 22.23, 22.3, 22.45, 22.75, 23.1, 23.5, 23.75, 23.95]
        ring = [(x, -foil(x)) for x in xs] + [(x, foil(x)) for x in xs[::-1]]
        k.prism([(-z, x) for x, z in ring], (0, 1.0, 0), (0, 4.4, 0), 'hull_red', up=(1, 0, 0), bevel=0.004)
        for y in (1.6, 2.4, 3.2):
            k.weld((22.4, y, -0.13), (23.8, y, -0.05), 0.006, 'hull_red', (0, 0, -1)); k.weld((22.4, y, 0.13), (23.8, y, 0.05), 0.006, 'hull_red', (0, 0, 1))
        k.cyl((22.75, 4.2, 0), (22.75, 5.2, 0), 0.17, 'steel', seg=20)
        # shaft, boss and four blades
        c = V((21.75, 1.95, 0))
        k.lathe((19.9, 2.2, 0), V((21.55, 1.95, 0)) - V((19.9, 2.2, 0)), [(0.02, 0), (0.24, 0.3), (0.25, 1.1), (0.2, 1.67)], 'hull_red', 24)
        k.box((20.0, 1.95, -0.05), (21.5, 2.75, 0.05), 'hull_red', 0.02)
        k.lathe(c - V((0.2, 0, 0)), (1, 0, 0), [(0.2, 0), (0.22, 0.05), (0.2, 0.32), (0.1, 0.48), (0.0, 0.52)], 'bronze', 28)
        for b in range(4):
            q = b * math.pi / 2 + 0.4
            grid = []
            for j in range(13):
                t = j / 12; rad = 0.17 + 0.78 * t
                chord = 0.62 * math.sin(math.pi * min(1, 0.22 + 0.72 * t)) ** 0.7 * (1 if t < 0.9 else 1 - ((t - 0.9) / 0.1) ** 2 * 0.75)
                pitch = math.atan2(0.62, rad * 2.4)
                row = []
                for m in range(9):
                    u = (m / 8 - 0.5) * chord; th = 0.02 * (1 - t * 0.75) * (1 - (2 * m / 8 - 1) ** 2)
                    a = q + (u * math.cos(pitch) - 0.16 * t * t) / rad
                    row.append((c.x + u * math.sin(pitch) + 0.07 * t * 0, c.y + math.cos(a) * rad, math.sin(a) * rad, th))
                grid.append(row)
            front = [[(x - th, y, z) for x, y, z, th in row] for row in grid]; rear = [[(x + th + 0.003, y, z) for x, y, z, th in row] for row in grid]
            k.sheet(front, 'bronze'); k.sheet([g[::-1] for g in rear], 'bronze')
            k.sheet([[a, b] for a, b in zip(front[-1], rear[-1])], 'bronze', 0.4)
    else:
        k.convex([(x, y, z) for x, y, z in [(22.25, 1.0, -0.14), (22.25, 1.0, 0.14), (23.2, 1.0, -0.15), (23.2, 1.0, 0.15), (23.95, 1.9, -0.02), (23.95, 1.9, 0.02), (23.95, 4.4, -0.02), (23.95, 4.4, 0.02), (22.25, 4.0, -0.15), (22.25, 4.0, 0.15)]], 'hull_red', 0.02)
        for y in (1.8, 2.6):
            for s in (-1, 1):
                k.weld((22.35, y, s * 0.15), (23.4, y, s * 0.12), 0.006, 'hull_red', (0, 0, s))
        # a plate shored up under the forefoot, waiting to be welded in
        k.box((21.62, 1.0, -0.95), (21.66, 2.9, 0.95), 'primer', 0.006)
        for z in (-0.8, -0.27, 0.27, 0.8):
            k.beam((21.76, 1.0, z), (21.76, 2.88, z), 'primer', h=0.2, w=0.1, t=0.012, up=(1, 0, 0), kind='T')
        for y in (1.2, 2.0, 2.75):
            k.box((21.66, y - 0.06, -0.94), (21.88, y + 0.06, 0.94), 'primer', 0.006)
        k.mark('chalk3', (21.62, 2.3, 0.2), '-x', 0.6, 0.16)


def blocks(i):
    """Keel blocks down the middle and bilge blocks either side: concrete, oak, and a soft cap."""
    k = Kit(f'blocks{i}', i); r = k.rng
    with k.at(ry=math.pi * i):
        for x in (5.5, 10.5, 15.5, 20.5):
            k.grime = r.uniform(0.4, 0.8)
            k.box((x - 0.7, 0, -0.7), (x + 0.7, 1.05, 0.7), 'conc_cope', 0.03)
            for s in (-1, 1):
                k.box((x - 0.705, 0.1, s * 0.5), (x + 0.705, 0.2, s * 0.56), 'steel', 0.005); k.box((x - 0.705, 0.8, s * 0.5), (x + 0.705, 0.9, s * 0.56), 'steel', 0.005)
            y = 1.05
            for j in range(4):
                h = 0.32 if j < 3 else 0.25
                for q in range(4):
                    k.grime = r.uniform(0.2, 0.9); d = r.uniform(-0.02, 0.02)
                    a, b = -0.68 + q * 0.34, -0.68 + (q + 1) * 0.34 - 0.012
                    if j % 2:
                        k.box((x + a, y, -0.69 + d), (x + b, y + h - 0.004, 0.69 + d), 'timber', 0.014)
                    else:
                        k.box((x - 0.69 + d, y, a), (x + 0.69 + d, y + h - 0.004, b), 'timber', 0.014)
                y += h
            for q in range(4):                                             # cap, crushed a little by the ship
                k.box((x - 0.7, y, -0.68 + q * 0.34), (x + 0.7, max(2.6, keel(x)) + 0.004, -0.35 + q * 0.34), 'planks', 0.016)
            for s in (-1, 1):
                k.tube([(x + s * 0.3, 1.05, -0.7), (x + s * 0.3, 1.0, -0.712), (x + s * 0.3, 0.6, -0.712)], 0.012, 'steel', 6)
        for x in (8, 13, 18):
            for s in (-1, 1):
                z = 3.6 * s; k.grime = r.uniform(0.3, 0.7)
                top = max(2.6, keel(x) + (0.0 if half(x, 2.61) > 3.6 else 0.12))
                k.box((x - 0.4, 0, z - 0.4), (x + 0.4, 0.05, z + 0.4), 'paint_yellow', 0.008)
                for a in (-1, 1):
                    for b in (-1, 1):
                        k.beam((x + a * 0.33, 0.05, z + b * 0.33), (x + a * 0.3, 2.1, z + b * 0.3), 'paint_yellow', h=0.12, w=0.12, t=0.012, kind='L')
                for y in (0.6, 1.4):
                    for b in (-1, 1):
                        k.box((x - 0.36, y - 0.04, z + b * 0.35), (x + 0.36, y + 0.04, z + b * 0.365), 'paint_yellow', 0.004); k.box((x + b * 0.35, y - 0.04, z - 0.36), (x + b * 0.365, y + 0.04, z + 0.36), 'paint_yellow', 0.004)
                for b in (-1, 1):                                          # plated all round: it stops a bullet, so it must look as if it does
                    k.box((x - 0.31, 0.05, z + b * 0.3), (x + 0.31, 2.1, z + b * 0.315), 'paint_yellow', 0.004); k.box((x + b * 0.3, 0.05, z - 0.31), (x + b * 0.315, 2.1, z + 0.31), 'paint_yellow', 0.004)
                k.box((x - 0.4, 2.1, z - 0.4), (x + 0.4, 2.2, z + 0.4), 'paint_yellow', 0.01)
                for q in range(3):
                    k.box((x - 0.4, 2.2, z - 0.4 + q * 0.27), (x + 0.4, top + 0.004, z - 0.14 + q * 0.27), 'timber', 0.014)
                k.mark('hazard', (x, 2.15, z - 0.4), '-z', 0.8, 0.09); k.mark('hazard', (x, 2.15, z + 0.4), 'z', 0.8, 0.09)
    return k.build()


def build():
    for i in (0, 1):
        section(i); blocks(i)
