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
            pts = [p for pair in outer for p in pair]; f = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1)[::-s] for i in range(n)]
            k.piece(pts, f, mat, 0.12)
            inner = [(x, y + 0.012, z - s * 0.026) for x, y, z in pts]; k.grime = 0.5
            k.piece(inner, [q[::-1] for q in f], inside, 0.1)
        rail = [V((X(t, 1), q[-1][1] + 0.006, s * max(0.0, q[-1][0] - 0.012))) for t, q in zip(ts, rows)]
        k.grime = 0.4; k.tube(rail, 0.026, 'wood', 7)
        for i in range(3, n - 2, 2):                                       # ribs
            q, t = rows[i], ts[i]; k.tube([(X(t, 0.5), a + 0.02, s * max(0, b - 0.035)) for b, a in q[1:]], 0.013, inside, 5, caps=False)
    k.grime = 0.6; k.prism([(-0.022, -0.06), (0.022, -0.06), (0.022, 0.03), (-0.022, 0.03)], (-l * 0.44, 0.0, 0), (l * 0.44, 0.0, 0), 'wood_dark', bevel=0.006)
    for e in (-1, 1):                                                      # stem posts
        k.tube([(e * l * 0.42, 0.0, 0), (e * l * 0.475, h * 0.45, 0), (e * l * 0.5, h * 1.12, 0), (e * l * 0.503, h * 1.28, 0)], 0.032, 'wood', 8, bend=0.1)
    for t in (-0.52, 0.02, 0.5):                                           # seats
        b = section(t, l, w, h)[4]; k.grime = r.uniform(0.2, 0.6); k.box((t * l / 2 - 0.13, b[1] + 0.06, -b[0] + 0.04), (t * l / 2 + 0.13, b[1] + 0.092, b[0] - 0.04), 'wood', 0.008)
    for i in range(7):                                                     # floor boards
        z = (i - 3) * 0.105; k.grime = r.uniform(0.4, 0.9); k.box((-l * 0.27, 0.115, z - 0.048), (l * 0.27, 0.133, z + 0.048), 'wood', 0.004)
    for s in (-1, 1):                                                      # oars along the seats
        k.tube([(-l * 0.34, h * 0.64, s * 0.3), (l * 0.3, h * 0.72, s * 0.42)], 0.019, 'wood', 8)
        with k.at(l * 0.3, h * 0.72, s * 0.42, rz=0.04):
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
    """The quay's face: big squared stones facing +z, weed below the water line."""
    r = k.rng; n = max(1, round((y1 - y0) / course)); h = (y1 - y0) / n
    for j in range(n):
        x = x0 - (r.uniform(0, 0.8) if j % 2 else 0)
        while x < x1:
            L = r.uniform(0.7, 1.4); a, b = max(x, x0), min(x + L, x1)
            if b - a > 0.08:
                k.grime = min(1, r.uniform(0.25, 0.6) + 0.5 * (j == 0)); k.box((a + 0.006, y0 + j * h + 0.005, z - 0.3), (b - 0.006, y0 + (j + 1) * h - 0.005, z + r.uniform(-0.012, 0.012)), mat if j else 'flag_dark', 0.022, skip='z-')
            x += L
