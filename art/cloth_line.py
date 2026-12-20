"""Washing and awnings: cloth that hangs still."""
import math

from kit import V


def line(k, a, b, sag=0.12, r=0.004):
    """A rope between two hooks. Returns where it is at t, 0 to 1."""
    a, b = V(a), V(b); at = lambda t: a.lerp(b, t) - V((0, sag * 4 * t * (1 - t), 0))
    k.tube([at(i / 16) for i in range(17)], r, 'linen', 5)
    for p in (a, b):
        k.lathe(p - V((0, 0.012, 0)), (0, 1, 0), [(0.004, 0), (0.011, 0.006), (0.011, 0.018), (0.004, 0.024)], 'iron', 8, caps=False)
    return at


def sheet(k, at, t0, t1, drop, mat='linen', out=(0, 0, 1), pegs=3, folds=3, blow=0.1, cols=24, rows=14, shape=None):
    """Something pegged along a line from t0 to t1, hanging `drop` metres. shape(u, v): pulls the sides in, for a shirt or a towel."""
    r = k.rng; o = V(out).normalized(); grid, ph, ph2 = [], r.uniform(0, 6), r.uniform(0, 6)
    for j in range(rows + 1):
        v = j / rows; row = []
        for i in range(cols + 1):
            u = i / cols; w = u if shape is None else 0.5 + (u - 0.5) * shape(v)
            p = at(t0 + (t1 - t0) * w); peg = abs(math.sin(u * pegs * math.pi))                                # between pegs the edge droops
            f = (math.sin(u * folds * 2 * math.pi + ph + v * 0.8) * 0.6 + math.sin(u * folds * 4.6 * math.pi + ph2 - v * 1.7) * 0.28) * (0.016 + 0.06 * v ** 0.8)
            f += 0.0016 * math.sin(u * 47 + v * 9 + ph) * math.sin(v * 11 - u * 5 + ph2)              # dried stiff and creased
            row.append(p + V((0, -drop * v - peg * 0.022 * (1 - v) ** 2 + 0.006 * math.sin(u * 9 + ph) * v, 0)) + o * (f + blow * v * v))
        grid.append(row)
    k.sheet(grid, mat)
    for i in range(pegs + 1):
        p = at(t0 + (t1 - t0) * (0.02 + 0.96 * i / pegs)); k.box(p - V((0.006, 0.045, 0.007)), p + V((0.006, 0.016, 0.007)), 'wood', 0.002)


def shirt(v):
    t = min(1, max(0, (v - 0.2) / 0.14)); return 1.35 + (0.86 + 0.1 * v - 1.35) * t * t * (3 - 2 * t)


def awning(k, w, out=1.5, fall=0.5, mat='canvas', valance=0.2):
    """Canvas on an iron frame, its upper edge on the wall at y = 0, z = 0, centred on x = 0."""
    n, m = 4 * max(4, round(w / 0.26)), 7; grid = []
    ribs = max(2, round(w / 0.9))
    for j in range(m + 1):
        v = j / m; grid.append([V((-w / 2 + w * i / n, -fall * v - 0.035 * abs(math.sin(i / n * ribs * math.pi)) * math.sin(v * math.pi) ** 0.7, out * v)) for i in range(n + 1)])
    edge = [[V((-w / 2 + w * i / n, -fall - valance * v * (0.72 + 0.28 * abs(math.cos(i / n * ribs * 2 * math.pi))), out + 0.012 * math.sin(i * 1.3) * v)) for i in range(n + 1)] for v in (0, 0.5, 1)]
    for rows in (grid, edge):                                              # sewn from strips
        for i in range(0, n, 4):
            k.sheet([row[i:i + 5] for row in rows], 'linen' if i % 8 else mat)
    for i in range(ribs + 1):
        x = -w / 2 + w * i / ribs; k.tube([(x, -0.015, 0.0), (x, -fall - 0.012, out)], 0.008, 'iron', 6)
    for y, z in ((-0.012, 0.012), (-fall - 0.014, out)):
        k.tube([(-w / 2, y, z), (w / 2, y, z)], 0.011, 'iron', 8)
    for s in (-1, 1):                                                      # a cheek on either side, and an arm under the cloth from the wall to its front edge
        x = s * w / 2; side = [[V((x + s * 0.004 * math.sin(i * 1.9) * v, -fall * i / 8 - valance * v * (0.8 + 0.2 * abs(math.cos(i / 8 * math.pi * 1.5))), out * i / 8)) for i in range(9)] for v in (0, 0.5, 1)]; k.sheet(side, mat if s < 0 else 'linen' if ((n - 1) // 4) % 2 else mat)
        x -= s * 0.07; k.tube([(x, -fall - 0.03, 0.0), (x, -fall - 0.03, out * 0.5), (x, -fall - 0.014, out)], 0.011, 'iron', 6); k.box((x - 0.03, -fall - 0.1, 0), (x + 0.03, -fall + 0.04, 0.014), 'iron', 0.003)
