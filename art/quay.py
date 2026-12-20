"""What floats, and where the town meets the sea."""
import math

from kit import V


def section(t, l, w, h):
    """Half of a boat's outline at t (-1 stern to 1 bow), keel to rail, as (out, up)."""
    a = abs(t); full = (1 - a ** 2.6) ** 0.75; rail = h * (0.86 + 0.30 * a ** 2.4); rise = h * 0.55 * a ** 5; b = w / 2 * full
    return [(b * s, rise + (rail - rise) * u) for s, u in ((0.0, 0.0), (0.30, 0.02), (0.60, 0.10), (0.80, 0.26), (0.92, 0.50), (0.98, 0.76), (1.0, 1.0))]


def boat(k, l=5.6, w=2.0, h=0.95, hull='paint_white', band='paint_blue', inside='paint_green'):
    """An open wooden fishing boat, pointed at both ends, its keel along x at y = 0."""
    r = k.rng; n = 28; ts = [-1 + 2 * i / n for i in range(n + 1)]; ts[0], ts[-1] = -0.996, 0.996
    rows = [section(t, l, w, h) for t in ts]; m = len(rows[0]); X = lambda t, u: t * l / 2 * (0.93 + 0.07 * u)
    for s in (-1, 1):
        for j in range(m - 1):                                             # strakes, each lapping the one below
            k.grime = r.uniform(0.2, 0.6); mat = band if j == m - 2 else hull if j > 1 else 'paint_blue'; lap = 0.008
            outer = [[(X(t, j / (m - 1)), q[j][1], s * (q[j][0] + lap)), (X(t, (j + 1) / (m - 1)), q[j + 1][1], s * q[j + 1][0])] for t, q in zip(ts, rows)]
            pts = [p for pair in outer for p in pair]; f = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1)[::s] for i in range(n)]
            k.piece(pts, f, mat, 0.12)
            inner = [(x, y + 0.012, s * max(0.0, abs(z) - 0.026)) for x, y, z in pts]; k.grime = 0.5
            k.piece(inner, [q[::-1] for q in f], inside, 0.1)
        rail = [V((X(t, 1), q[-1][1] + 0.006, s * max(0.0, q[-1][0] - 0.012))) for t, q in zip(ts, rows)]
        k.grime = 0.4; k.tube(rail, 0.026, 'wood', 7)
        for i in range(3, n - 2, 2):                                       # ribs
            q, t = rows[i], ts[i]; k.tube([(X(t, 0.5), a + 0.02, s * max(0, b - 0.035)) for b, a in q[1:]], 0.013, inside, 5, caps=False)
    k.grime = 0.6; k.prism([(-0.022, -0.06), (0.022, -0.06), (0.022, 0.03), (-0.022, 0.03)], (-l * 0.29, 0.0, 0), (l * 0.29, 0.0, 0), 'wood_dark', bevel=0.006)
    for e in (-1, 1):                                                      # stem posts: the keel goes on up the ends
        k.tube([*[(e * l * 0.465 * t, h * 0.55 * t ** 5 - 0.02, 0) for t in (0.58, 0.7, 0.8, 0.9, 0.97)], (e * l * 0.472, h * 0.7, 0), (e * l * 0.5, h * 1.12, 0), (e * l * 0.503, h * 1.28, 0)], 0.032, 'wood', 8)
    for t in (-0.52, 0.02, 0.5):                                           # seats
        b = section(t, l, w, h)[4]; k.grime = r.uniform(0.2, 0.6); k.box((t * l / 2 - 0.13, b[1] + 0.06, -b[0] + 0.04), (t * l / 2 + 0.13, b[1] + 0.092, b[0] - 0.04), 'wood', 0.008)
    for i in range(7):                                                     # floor boards
        z = (i - 3) * 0.105; k.grime = r.uniform(0.4, 0.9); k.box((-l * 0.27, 0.115, z - 0.048), (l * 0.27, 0.133, z + 0.048), 'wood', 0.004)
    for s in (-1, 1):                                                      # oars along the seats
        k.tube([(-l * 0.36, h * 0.64, s * 0.2), (l * 0.2, h * 0.72, s * 0.3)], 0.019, 'wood', 8)
        with k.at(l * 0.2, h * 0.72, s * 0.3, rz=0.04):
            k.box((-0.02, -0.011, -0.065), (0.62, 0.011, 0.065), 'paint_white', 0.009)
    k.lathe((-l * 0.25, 0.16, 0), (0, 1, 0), [(0.16, 0), (0.18, 0.03), (0.16, 0.06), (0.17, 0.09), (0.15, 0.12), (0.06, 0.12), (0.05, 0.02)], 'linen', 16, caps=False)     # a coil of rope


def rope(k, a, b, sag=0.5, r=0.011):
    a, b = V(a), V(b); k.tube([a.lerp(b, i / 14) - V((0, sag * 4 * (i / 14) * (1 - i / 14), 0)) for i in range(15)], r, 'linen', 7)


def bollard(k):
    k.grime = 0.6; k.lathe((0, 0, 0), (0, 1, 0), [(0.2, 0), (0.2, 0.03), (0.13, 0.05), (0.105, 0.12), (0.10, 0.3), (0.12, 0.36), (0.165, 0.4), (0.165, 0.45), (0.12, 0.49), (0, 0.5)], 'iron', 22, caps=False)


def ring(k, r=0.085):
    """A mooring ring on a wall: y up, the wall at z = 0."""
    k.box((-0.05, -0.05, 0), (0.05, 0.05, 0.014), 'iron', 0.004); k.lathe((0, 0, 0.014), (0, 0, 1), [(0.02, 0), (0.018, 0.03), (0, 0.04)], 'iron', 10, caps=False)
    k.tube([(math.sin(t * math.pi / 9) * r, -r + math.cos(t * math.pi / 9) * r, 0.035) for t in range(19)], 0.011, 'iron', 8, caps=False)


def blocks(k, x0, x1, y0, y1, z, course=0.45, mat='stone', skip=()):
    """The quay's face and the wall behind it: big squared stones facing +z. skip: (from, to, top) of openings."""
    r = k.rng; n = max(1, round((y1 - y0) / course)); h = (y1 - y0) / n
    for j in range(n):
        x = x0 - (r.uniform(0, 0.8) if j % 2 else 0)
        while x < x1:
            L = r.uniform(0.7, 1.4); a, b = max(x, x0), min(x + L, x1)
            if b - a > 0.08:
                k.grime = min(1, r.uniform(0.25, 0.6) + 0.5 * (j == 0)); bits = [(a, b)]
                for p, q, top in skip:                                     # doors and windows in the wall
                    if y0 + j * h < top - 0.05:
                        bits = [c for s, t in bits for c in ((s, min(t, p)), (max(s, q), t)) if c[1] - c[0] > 0.06]
                for s, t in bits:
                    k.box((s + 0.006, y0 + j * h + 0.005, z - 0.12), (t - 0.006, y0 + (j + 1) * h - 0.005, z + r.uniform(-0.004, 0.014)), mat if j or r.random() < 0.6 else 'flag', 0.022, skip='z-')
            x += L


def heap(k, r=0.55, h=0.26, mat='wood', strands=34):
    """A fishing net thrown down in a heap: a dark lump with line upon line over it, its edge rope and a few corks."""
    g = k.rng; ph = [g.uniform(0, 6) for _ in range(4)]; reach = lambda a: r * (1 + 0.16 * math.sin(a * 2 + ph[0]) + 0.1 * math.sin(a * 3 + ph[1]))
    up = lambda q, a: h * (1 - q ** 2.2) * (1 + 0.22 * math.sin(a * 2 + ph[2]) * q + 0.14 * math.sin(q * 9 + a * 3 + ph[3]) * (q < 0.95)); P = lambda q, a, e=0.0: V((math.cos(a) * q * reach(a), max(0.004, up(q, a)) + e, math.sin(a) * q * reach(a)))
    n, m = 18, 5; pts = [P(0, 0, -0.012)] + [P((j + 1) / m * 0.97, 2 * math.pi * i / n, -0.012) for j in range(m) for i in range(n)]; at = lambda i, j: 1 + j * n + i % n; k.grime = 0.8
    k.piece(pts, [(0, at(i + 1, 0), at(i, 0)) for i in range(n)] + [(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)) for j in range(m - 1) for i in range(n)], mat)
    for i in range(strands):                                               # every line wanders over the heap and back
        a, da, q0, dq, w = g.uniform(0, 6.3), g.uniform(1.2, 3.4) * g.choice((-1, 1)), g.uniform(0.15, 0.8), g.uniform(0.15, 0.5), g.uniform(1.5, 4); k.grime = g.uniform(0.1, 0.7)
        k.tube([P(min(1.0, abs(q0 + dq * math.sin(t * w + i))), a + da * t, 0.004 + 0.008 * g.random()) for t in [j / 13 for j in range(14)]], 0.0055, mat if i % 4 else 'leaf_dry', 3, caps=False)
    k.grime = 0.4; k.tube([P(0.93 + 0.07 * math.sin(t * 1.7), t * 0.55 + ph[0], 0.012) for t in range(9)], 0.011, 'linen', 5)
    for i in range(5):
        p = P(0.95, i * 1.1 + ph[0], 0.03); d = V((-math.sin(i * 1.1 + ph[0]), 0.1, math.cos(i * 1.1 + ph[0]))); k.lathe(p - d * 0.035, d, [(0, 0), (0.03, 0.008), (0.036, 0.035), (0.03, 0.062), (0, 0.07)], 'citrus', 8, caps=False)


def creel(k, l=0.62, w=0.4, h=0.34):
    """A lobster pot: hoops on slats, netted."""
    r = k.rng; k.grime = 0.5
    for i in range(5):
        z = -w / 2 + (i + 0.5) * w / 5; k.box((-l / 2, 0, z - 0.028), (l / 2, 0.02, z + 0.028), 'wood', 0.003)
    arc = [(math.cos(a) * w / 2, math.sin(a) ** 0.8 * h) for a in [math.pi * i / 10 for i in range(11)]]
    for x in (-l / 2 + 0.02, 0, l / 2 - 0.02):
        k.tube([(x, 0.01 + y, z) for z, y in arc], 0.011, 'wood', 6)
    for z, y in arc[1:-1]:
        k.tube([(-l / 2, y + 0.012, z), (l / 2, y + 0.012, z)], 0.0035, 'linen_blue', 4, caps=False)
    for i in range(9):
        x = -l / 2 + l * (i + 0.5) / 9; k.tube([(x, 0.012 + y, z) for z, y in arc], 0.0035, 'linen_blue', 4, caps=False)
    for e in (-1, 1):
        for i in range(4):
            z = -w / 2 + w * (i + 0.5) / 4; k.tube([(e * l / 2, 0.01, z), (e * l / 2, h * math.sin(math.acos(max(-1, min(1, 2 * z / w)))) ** 0.8, z)], 0.0035, 'linen_blue', 4, caps=False)


def floats(k, n=5, mats=('citrus', 'paint_white')):
    """Floats and a coil of line on a peg in a wall, over people's heads. The wall's face is at z = 0, the peg at y = 0."""
    g = k.rng; k.grime = 0.4; k.cyl((0, 0, -0.03), (0, 0.02, 0.13), 0.014, 'wood', seg=7)
    for i in range(n):
        x, y, r = g.uniform(-0.2, 0.2), -0.2 - 0.12 * i + g.uniform(-0.03, 0.03), g.uniform(0.07, 0.1); k.grime = g.uniform(0.2, 0.7); k.tube([(0, 0.0, 0.1), (x * 0.5, y * 0.5, 0.1), (x, y + r, 0.1)], 0.005, 'linen', 4, caps=False)
        k.lathe((x, y + r * 1.15, 0.1), (g.uniform(-0.2, 0.2), -1, 0), [(r * math.sin(a), r * 1.15 * (1 - math.cos(a))) for a in [math.pi * j / 8 for j in range(9)]], mats[i % len(mats)], 12, caps=False)
    for i in range(4):
        a = 0.13 + 0.012 * i; k.grime = g.uniform(0.2, 0.7); k.tube([(math.sin(t * math.pi / 8) * a, -a * 1.5 + math.cos(t * math.pi / 8) * a * 1.5, 0.06 + 0.012 * i) for t in range(17)], 0.009, 'linen', 5, caps=False)


def buoy(k, r=0.15, mat='citrus'):
    """A float on its side with its rope."""
    k.grime = 0.5; k.lathe((0, r, 0), (1, 0.12, 0), [(r * math.sin(a), -r * 1.15 * math.cos(a)) for a in [math.pi * i / 9 for i in range(10)]], mat, 14, caps=False)
    k.tube([(r * 1.1, r, 0), (r * 1.5, r * 0.7, 0.05), (r * 1.9, 0.02, 0.1), (r * 2.3, 0.02, -0.12), (r * 1.2, 0.02, -0.25)], 0.012, 'linen', 6, bend=0.08)


def coil(k, r=0.24, h=0.14):
    """Rope laid down in a coil."""
    n = max(2, round(h / 0.035)); k.grime = 0.5; k.tube([((r + 0.012 * math.sin(i)) * math.cos(i * 0.52), 0.018 + i / 12 * h / n, (r + 0.012 * math.sin(i * 1.7)) * math.sin(i * 0.52)) for i in range(12 * n)], 0.018, 'linen', 6)


def tub(k, l=0.7, w=0.42, h=0.16, mat='paint_white', fish=False):
    """A shallow fish box."""
    r = k.rng; k.grime = r.uniform(0.3, 0.8)
    for s in (-1, 1):
        k.box((-l / 2, 0, s * w / 2), (l / 2, h, s * (w / 2 - 0.014)), mat, 0.003); k.box((s * l / 2, 0, -w / 2 + 0.012), (s * (l / 2 - 0.02), h * 1.15, w / 2 - 0.012), mat, 0.003)
    k.box((-l / 2 + 0.01, 0, -w / 2 + 0.01), (l / 2 - 0.01, 0.015, w / 2 - 0.01), 'wood', 0)
    for i in range(26 if fish else 0):
        x, z, a = r.uniform(-l / 2 + 0.13, l / 2 - 0.13), r.uniform(-w / 2 + 0.06, w / 2 - 0.06), r.uniform(-0.5, 0.5); L = r.uniform(0.17, 0.24)
        with k.at(x, 0.05 + i * 0.0032, z, ry=a, s=1):
            k.grime = r.uniform(0.1, 0.5); k.lathe((-L / 2, 0, 0), (1, 0, 0), [(0.004, 0), (0.016, L * 0.12), (0.024, L * 0.4), (0.013, L * 0.8), (0.005, L * 0.88), (0.022, L), (0, L)], 'linen_blue' if i % 3 else 'linen', 6, caps=False)
