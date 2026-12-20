"""What is fixed to the houses of Hill Town: windows, shutters, doors, railings, lanterns, spouts, wires.
Everything is drawn at the origin with the wall's face at z = 0 and the street at +z; place it with Kit.at()."""
import math

from kit import V

DEEP = 0.2                                                                # how far windows and doors sit back in the wall


def planks(k, x0, x1, y0, y1, z0, z1, mat, count, gap=0.003, bevel=0.005):
    """Upright boards side by side, no two the same age."""
    r, was = k.rng, k.grime
    cuts = [x0] + sorted(x0 + (x1 - x0) * (i + r.uniform(-0.16, 0.16)) / count for i in range(1, count)) + [x1]
    for a, b in zip(cuts, cuts[1:]):
        k.grime = min(1, max(0, was + r.uniform(-0.2, 0.25)))
        k.box((a + gap / 2, y0 + r.uniform(0, 0.004), z0), (b - gap / 2, y1, z1 + r.uniform(-0.003, 0.002)), mat, bevel)
    k.grime = was


def shutter(k, w, h, mat, t=0.034):
    """One louvred leaf, hinged at x = 0 and reaching to x = w, its back at z = 0."""
    s = 0.055
    for x in (0, w - s):
        k.box((x, 0, 0), (x + s, h, t), mat, 0.004)
    rails = [0, h * 0.5 - 0.035, h - 0.07]
    for y in rails:
        k.box((s, y, 0.002), (w - s, y + 0.07, t - 0.002), mat, 0.004)
    for lo, hi in ((0.07, rails[1]), (rails[1] + 0.07, rails[2])):
        n = round((hi - lo) / 0.042); p = (hi - lo) / n; k.grain = (1, 0, 0)
        for i in range(n):
            y = lo + (i + 0.5) * p; tilt = 0.98 + k.rng.uniform(-0.03, 0.03) + (0.35 if k.rng.random() < 0.03 else 0)
            dy, dz = math.sin(tilt) * 0.029, math.cos(tilt) * 0.029
            e = 0.0035
            k.piece([(x, y + a * dy + b * e * math.cos(tilt), t / 2 - a * dz + b * e * math.sin(tilt)) for x in (s - 0.004, w - s + 0.004) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                    [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat, 0.35, smooth=False)
        k.grain = None
    for y in (0.16, h - 0.2):                                              # strap hinges
        k.box((-0.012, y, t), (w * 0.42, y + 0.028, t + 0.004), 'iron', 0.0015)
        k.cyl((0, y - 0.015, t), (0, y + 0.043, t), 0.008, 'iron', seg=8)
        for x in (0.03, w * 0.2, w * 0.38):
            k.lathe((x, y + 0.014, t + 0.004), (0, 0, 1), [(0.006, 0), (0.005, 0.002), (0, 0.003)], 'iron', 6, caps=False)


def window(k, w, h, mat='paint_blue', leaf='open', sill=True, deep=DEEP, lit=False):
    """Fills an opening w wide, y from 0 to h, centred on x = 0. leaf: shutters open, closed, ajar or None. lit: somebody is at home."""
    r = k.rng; k.grime = r.uniform(0.25, 0.5); z = -deep
    if sill:
        k.box((-w / 2 - 0.07, -0.055, z - 0.02), (w / 2 + 0.07, 0.0, 0.045), 'stone', 0.012)
    k.box((-w / 2 - 0.04, -0.04, z - 0.1), (w / 2 + 0.04, h + 0.04, z - 0.07 if lit else z - 0.03), 'pane' if lit else 'glass', 0)
    if lit or (sill and leaf == 'open' and r.random() < 0.6):                # curtains, the lamp behind them, or half drawn in the daylight
        for s in (-1, 1):
            a, b = sorted((s * w / 2, s * r.uniform(0.0, 0.07) if lit else s * w * r.uniform(0.22, 0.36))); n = max(3, round((b - a) / 0.06)); ph = r.uniform(0, 6); q = 0.012 if lit else 0.004
            k.sheet([[(a + (b - a) * i / (4 * n), y, z - 0.05 + (0.045 - q if not lit else 0) + q * math.sin(i * math.pi / 2 + ph + 0.4 * math.sin(i * 0.7))) for i in range(4 * n + 1)] for y in (0, h)], 'pane' if lit else 'linen')
    f = 0.055
    for a, b in (((-w / 2 - 0.04, 0, z - 0.03), (-w / 2 + f, h + 0.04, z + 0.03)), ((w / 2 - f, 0, z - 0.03), (w / 2 + 0.04, h + 0.04, z + 0.03)), ((-w / 2, h - f, z - 0.03), (w / 2, h + 0.04, z + 0.028)), ((-w / 2, 0, z - 0.03), (w / 2, f, z + 0.034))):
        k.box(a, b, mat, 0.005)
    for s in (-1, 1):                                                      # two casements, two bars each
        x0, x1 = sorted((s * 0.002, s * (w / 2 - f)))
        for a, b in ((x0, x0 + 0.042), (x1 - 0.042, x1)):
            k.box((a, f, z - 0.025), (b, h - f, z + 0.016), mat, 0.004)
        for y in (f, h - f - 0.05):
            k.box((x0 + 0.04, y, z - 0.025), (x1 - 0.04, y + 0.05, z + 0.014), mat, 0.004)
        for i in (1, 2):
            y = f + (h - 2 * f) * i / 3
            k.box((x0 + 0.04, y - 0.011, z - 0.027), (x1 - 0.04, y + 0.011, z + 0.008), mat, 0.003)
    k.lathe((0.02, h * 0.46, z + 0.016), (0, 0, 1), [(0.016, 0), (0.016, 0.004), (0.006, 0.006), (0.007, 0.03), (0.013, 0.036), (0.0, 0.044)], 'iron', 10, caps=False)
    if leaf:
        lw = w / 2 - 0.004
        for s in (-1, 1):
            turn = {'open': math.pi - r.uniform(0.02, 0.07), 'ajar': r.uniform(1.0, 2.1), 'closed': r.uniform(0.0, 0.03)}[leaf]
            if leaf == 'closed':                                           # flush with the face of the wall
                with k.at(s * (w / 2 - 0.004), 0.01, -0.06, ry=-s * turn):
                    with (k.mirror('x') if s > 0 else k.at()):
                        shutter(k, lw, h - 0.02, mat)
            else:
                with k.at(s * (w / 2 + 0.01), 0.01, 0.035, ry=s * turn):
                    with (k.mirror('x') if s > 0 else k.at()):
                        with k.at(0, 0, 0):
                            shutter(k, lw, h - 0.02, mat)
        if leaf == 'open':
            for s in (-1, 1):                                              # the iron dog that holds it back
                k.tube([(s * (w - 0.09), -0.03, 0), (s * (w - 0.09), -0.03, 0.07), (s * (w - 0.09), 0.03, 0.078)], 0.005, 'iron', 6, bend=0.01)


def door(k, w, h, mat='paint_blue', deep=DEEP, light=False, step=True):
    """A plank door in its frame. light: a small window over it."""
    r = k.rng; z = -deep; f = 0.075; k.grime = r.uniform(0.3, 0.5); top = h - (0.36 if light else 0)
    k.box((-w / 2 - 0.05, 0, z - 0.14), (w / 2 + 0.05, h + 0.05, z - 0.07), 'wood_dark', 0)
    for s in (-1, 1):
        a, b = sorted((s * (w / 2 + 0.05), s * (w / 2 - f))); k.box((a, 0, z - 0.08), (b, h + 0.05, z + 0.03), mat, 0.007)
    k.box((-w / 2, h - f, z - 0.08), (w / 2, h + 0.05, z + 0.028), mat, 0.007)
    if light:
        k.box((-w / 2, top - 0.03, z - 0.08), (w / 2, top + 0.035, z + 0.026), mat, 0.006); k.box((-w / 2, top, z - 0.062), (w / 2, h, z - 0.04), 'pane', 0)
        for x in (-w / 6, w / 6):
            k.box((x - 0.012, top + 0.03, z - 0.05), (x + 0.012, h - f, z - 0.015), mat, 0.003)
    k.grime = 0.45
    planks(k, -w / 2 + f, w / 2 - f, 0.02, top - (0.03 if light else f), z - 0.06, z - 0.012, mat, 6, gap=0.005)
    for y in (0.16, top * 0.5, top - 0.34):                                # battens, with their nails
        k.box((-w / 2 + f + 0.02, y, z - 0.014), (w / 2 - f - 0.02, y + 0.11, z + 0.014), mat, 0.006)
        for i in range(6):
            x = -w / 2 + f + (w - 2 * f) * (i + 0.5) / 6; k.lathe((x, y + 0.055 + 0.02 * (-1) ** i, z + 0.013), (0, 0, 1), [(0.01, 0), (0, 0.006)], 'iron', 6, caps=False)
    hx = w / 2 - f - 0.07
    k.box((hx - 0.03, top * 0.44, z + 0.008), (hx + 0.03, top * 0.44 + 0.2, z + 0.02), 'iron', 0.003)
    ring = [(hx + math.sin(t * math.pi / 6) * 0.045, top * 0.44 + 0.1 - 0.045 + math.cos(t * math.pi / 6) * 0.045, z + 0.034) for t in range(13)]
    k.tube(ring, 0.006, 'iron', 5, caps=False)
    if step:
        k.grime = 0.5; k.box((-w / 2 - 0.06, -0.06, z - 0.06), (w / 2 + 0.06, 0.022, 0.03), 'stone', 0.014)


def bow(k, w, h, t, z0, z1, mat, gaps=0, foot=0.0):
    """A frame round an opening with a round head: w wide inside, h high in the middle, t thick, from z0 out to z1. gaps: built of that many stones."""
    r = w / 2; arc = [(-r, foot), *[(-r * math.cos(math.pi * i / 14), h - r + r * math.sin(math.pi * i / 14)) for i in range(15)], (r, foot)]
    out = [(-r - t, foot), *[(-(r + t) * math.cos(math.pi * i / 14), h - r + (r + t) * math.sin(math.pi * i / 14)) for i in range(15)], (r + t, foot)]
    if not gaps:
        n = len(arc); pts = [(x, y, z) for z in (z0, z1) for row in (arc, out) for x, y in row]; f = []
        for i in range(n - 1):
            a, b, c, d = i, n + i, 2 * n + i, 3 * n + i; f += [(c, c + 1, d + 1, d)[::-1], (a, a + 1, c + 1, c)[::-1], (b, d, d + 1, b + 1)[::-1]]
        return k.piece(pts, f, mat, 0.15)
    at = lambda row, u: (lambda i, q: tuple(a + (b - a) * q for a, b in zip(row[i], row[i + 1])))(*(lambda v: (min(int(v), len(row) - 2), v - min(int(v), len(row) - 2)))(u * (len(row) - 1)))
    side = max(2, round((h - r - foot) / 0.32)); was = k.grime
    for s in (-1, 1):
        for i in range(side):
            a, b = foot + (h - r - foot) * i / side, foot + (h - r - foot) * (i + 1) / side; e = t * (1.35 if i % 2 else 1.0); x = sorted((s * r, s * (r + e))); k.grime = k.rng.uniform(0.2, 0.6)
            k.box((x[0], a + 0.004, z0), (x[1], b - 0.004, z1 + k.rng.uniform(-0.004, 0.006)), mat, 0.012)
    for i in range(gaps):
        a, b = math.pi * (i + 0.04) / gaps, math.pi * (i + 0.96) / gaps; e = t * (1.3 if i == gaps // 2 else 1.0); k.grime = k.rng.uniform(0.2, 0.6); q = z1 + k.rng.uniform(-0.004, 0.006) + 0.012 * (i == gaps // 2)
        k.convex([(-math.cos(g) * d, h - r + math.sin(g) * d, z) for g in (a, b) for d in (r, r + e) for z in (z0, q)], mat, 0.01)
    k.grime = was


def trim(k, w, h, mat='lime_edge', t=0.1, out=0.016, sill=0.0):
    """A painted or plastered band round an opening, a little proud of the wall."""
    was, k.grime = k.grime, 0.25
    for s in (-1, 1):
        a, b = sorted((s * (w / 2 - 0.004), s * (w / 2 + t))); k.box((a, -sill, -0.05), (b, h + t, out), mat, 0.01)
    k.box((-w / 2, h - 0.004, -0.05), (w / 2, h + t, out), mat, 0.01); k.grime = was


def archdoor(k, w, h, mat='paint_blue', deep=DEEP, stone='stone', grime=0.45):
    """Two plank leaves under a round head, shut, in a frame of cut stone."""
    z = -deep; k.grime = 0.45; bow(k, w, h, 0.17, -0.06, 0.02, stone, gaps=9); k.grime = grime
    k.box((-w / 2 - 0.05, 0, z - 0.12), (w / 2 + 0.05, h + 0.05, z - 0.06), 'wood_dark', 0)
    for s in (-1, 1):
        a, b = sorted((s * 0.006, s * (w / 2 + 0.03))); planks(k, a, b, 0.02, h + 0.02, z - 0.06, z - 0.01, mat, 4, gap=0.005)
        for y in (0.2, (h - w / 2) * 0.62, h - w / 2 + 0.05):
            k.box((a + 0.03, y, z - 0.012), (b - 0.05, y + 0.1, z + 0.016), mat, 0.006)
            for i in range(4):
                k.lathe((a + (b - a) * (i + 0.5) / 4, y + 0.05, z + 0.015), (0, 0, 1), [(0.013, 0), (0.01, 0.006), (0, 0.009)], 'iron', 7, caps=False)
        k.box((s * 0.07 - 0.02, 0.92, z + 0.0), (s * 0.07 + 0.02, 1.1, z + 0.012), 'iron', 0.003)
        k.tube([(s * 0.07 + math.sin(t * math.pi / 6) * 0.05, 0.97 + math.cos(t * math.pi / 6) * 0.05, z + 0.028) for t in range(13)], 0.007, 'iron', 7, caps=False)
    k.box((-0.028, 0.02, z - 0.02), (0.028, h - 0.02, z + 0.008), mat, 0.006)
    k.box((-0.16, 1.18, z + 0.004), (0.16, 1.225, z + 0.02), 'iron', 0.004); k.box((-0.035, 1.1, z + 0.016), (0.035, 1.18, z + 0.045), 'iron', 0.006)       # bolted and locked
    k.grime = 0.5; k.box((-w / 2 - 0.06, -0.06, z - 0.06), (w / 2 + 0.06, 0.022, 0.03), 'stone', 0.014)


def french(k, w, h, mat):
    """A tall pair of shut shutters behind a little iron rail."""
    for s in (-1, 1):
        with k.at(s * (w / 2 - 0.004), 0.01, -0.06):
            with (k.mirror('x') if s > 0 else k.at()):
                shutter(k, w / 2 - 0.004, h - 0.02, mat)
    k.box((-w / 2 - 0.05, 0, -0.14), (w / 2 + 0.05, h + 0.04, -0.07), 'wood_dark', 0); k.grime = 0.4; k.box((-w / 2 - 0.14, -0.09, -0.05), (w / 2 + 0.14, 0.0, 0.17), 'stone', 0.014)
    for s in (-1, 1):
        k.tube([(s * (w / 2 + 0.1), 0.9, 0), (s * (w / 2 + 0.1), 0.9, 0.13)], 0.011, 'iron', 6); k.tube([(s * (w / 2 + 0.1), 0.09, 0), (s * (w / 2 + 0.1), 0.09, 0.13)], 0.009, 'iron', 6)
    railing(k, (-w / 2 - 0.1, 0, 0.13), (w / 2 + 0.1, 0, 0.13), h=0.92, gap=0.13)


def leaf(k, w, h, mat):
    """One leaf of a plank door, hinged at x = 0, its back at z = 0."""
    planks(k, 0, w, 0, h, 0, 0.04, mat, max(3, round(w / 0.17)), gap=0.005)
    for y in (0.18, h * 0.5, h - 0.3):
        k.box((0.03, y, 0.038), (w - 0.03, y + 0.11, 0.06), mat, 0.006); k.box((-0.012, y + 0.04, 0.06), (w * 0.6, y + 0.07, 0.065), 'iron', 0.0015)
    k.box((w - 0.1, h * 0.46, 0.04), (w - 0.06, h * 0.46 + 0.17, 0.052), 'iron', 0.003); k.lathe((w - 0.08, h * 0.46 + 0.12, 0.052), (0, 0, 1), [(0.02, 0), (0.008, 0.006), (0.009, 0.014), (0.02, 0.02), (0.016, 0.03), (0, 0.032)], 'iron', 10, caps=False)


def opened(k, w, h, mat, tall, leaves=(-1, 1), deep=0.3):
    """The frame of an opening people shoot and walk through, its doors or shutters folded back on the wall, on the sides where there is room for them.
    The hole itself stays free."""
    k.grime = 0.4; trim(k, w, h)
    for s in leaves:
        with k.at(s * (w / 2 + 0.02), 0.02, 0.03, ry=s * (math.pi - 0.03)):
            with (k.mirror('x') if s > 0 else k.at()):
                (leaf if tall else shutter)(k, w / 2 - 0.01, h - 0.03, mat)
    if tall:
        k.box((-w / 2, -0.06, -deep), (w / 2, 0.012, 0.02), 'stone', 0.01)
    else:
        k.box((-w / 2 - 0.06, -0.06, -deep - 0.03), (w / 2 + 0.06, 0.012, 0.05), 'stone', 0.012)


def vent(k, w=0.24, h=0.2):
    k.box((-w / 2, 0, -0.04), (w / 2, h, 0.012), 'clay', 0.006)
    for i in range(3):
        for j in range(2):
            x, y = (i - 1) * 0.07, 0.065 + j * 0.07; k.lathe((x, y, 0.0125), (0, 0, 1), [(0.022, 0), (0, 0.0002)], 'glass', 7, caps=False)


def pipe(k, h, r=0.034):
    """A rain pipe down a wall, from y = h to the ground."""
    k.grime = 0.6; k.tube([(0, h, 0.0), (0, h - 0.02, 0.07), (0, 0.22, 0.07), (0, 0.1, 0.15)], r, 'clay', 10, bend=0.07); n = max(2, round(h / 1.3))
    for i in range(n):
        y = 0.35 + (h - 0.6) * i / (n - 1); k.lathe((0, y, 0.07), (0, 1, 0), [(r + 0.001, 0), (r + 0.007, 0.003), (r + 0.007, 0.025), (r + 0.001, 0.028)], 'iron', 10, caps=False); k.box((-0.012, y, 0), (0.012, y + 0.028, 0.05), 'iron', 0.002)


def globe(k, drop=0.16, r=0.15):
    """A ball of milky glass on a short rod, from the ceiling at y = 0: enough light to see who stands in the corner."""
    k.grime = 0.3; k.tube([(0, 0, 0), (0, -drop, 0)], 0.008, 'iron', 6); k.lathe((0, 0, 0), (0, -1, 0), [(0, 0), (0.06, 0), (0.055, 0.02), (0.012, 0.035)], 'iron', 12, caps=False); k.lathe((0, -drop + 0.03, 0), (0, -1, 0), [(0.012, 0), (0.07, 0.012), (0.075, 0.045), (0.06, 0.05)], 'iron', 12, caps=False)
    k.lathe((0, -drop - 0.01, 0), (0, -1, 0), [(r * math.sin(a), r * (1 - math.cos(a))) for a in [0.4 + (math.pi - 0.4) * i / 9 for i in range(10)]], 'lamp', 18, caps=False)


def bulbs(k, a, b, n=9, sag=0.35):
    """A string of small lamps between two hooks."""
    a, b = V(a), V(b); at = lambda t: a.lerp(b, t) - V((0, sag * 4 * t * (1 - t), 0)); k.grime = 0.4
    k.tube([at(i / 20) for i in range(21)], 0.0032, 'iron', 4)
    for i in range(n):
        p = at((i + 0.5) / n); k.lathe(p, (0, -1, 0), [(0.012, 0), (0.016, 0.01), (0.016, 0.045), (0.01, 0.05)], 'iron', 7, caps=False); k.lathe(p - V((0, 0.045, 0)), (0, -1, 0), [(0.01, 0), (0.028, 0.022), (0.034, 0.045), (0.024, 0.07), (0, 0.08)], 'lamp', 8, caps=False)


def cable(k, a, b, sag=0.3, r=0.004):
    a, b = V(a), V(b); k.tube([a.lerp(b, i / 12) - V((0, sag * 4 * (i / 12) * (1 - i / 12), 0)) for i in range(13)], r, 'iron', 4)
    for p in (a, b):
        k.lathe(p, (0, 1, 0), [(0.0, -0.03), (0.02, -0.02), (0.025, 0.0), (0.02, 0.02), (0, 0.03)], 'paint_white', 8, caps=False)


def aerial(k, h=1.7):
    """Thin iron on a roof."""
    k.grime = 0.6; k.tube([(0, 0, 0), (0, h, 0)], 0.014, 'iron', 6); k.tube([(-0.45, h - 0.12, 0), (0.5, h - 0.12, 0)], 0.008, 'iron', 5)
    for i in range(7):
        x = -0.42 + i * 0.15; e = 0.34 - i * 0.03; k.tube([(x, h - 0.12, -e), (x, h - 0.12, e)], 0.004, 'iron', 4)


def chimney(k, w=0.8, h=1.5, kind=0):
    """The head of a plastered chimney that stands on y = 0. kind: slots under a small tiled hat, clay pots, little triangles, or a lid on stubs."""
    k.grime = 0.6; e = w / 2; sides = [(0, 0), (math.pi / 2, 0), (math.pi, 0), (-math.pi / 2, 0)]

    def dark(outline):                                                     # a hole seen from outside: soot, a finger deep
        k.prism(outline, (0, 0, e - 0.02), (0, 0, e + 0.003), 'iron', up=(0, 1, 0))
    for ry, _ in sides:
        with k.at(0, 0, 0, ry=ry):
            if kind == 0:
                for q in (-0.18, -0.06, 0.06, 0.18):
                    dark([(q - 0.024, h - 0.36), (q + 0.024, h - 0.36), (q + 0.024, h - 0.17), (q - 0.024, h - 0.17)])
            elif kind == 2:
                for row, n in ((0, 3), (1, 2)):
                    for i in range(n):
                        q = (i - (n - 1) / 2) * 0.17; dark([(q - 0.05, h - 0.42 + row * 0.13), (q + 0.05, h - 0.42 + row * 0.13), (q, h - 0.33 + row * 0.13)])
            elif kind == 3:
                dark([(-e + 0.06, h - 0.24), (e - 0.06, h - 0.24), (e - 0.06, h - 0.13), (-e + 0.06, h - 0.13)])
                for q in (-e + 0.04, -0.12, 0.12, e - 0.04):
                    k.box((q - 0.045, h - 0.25, e - 0.02), (q + 0.045, h - 0.12, e + 0.012), 'lime_old', 0.008)
    k.box((-e - 0.05, h - 0.07, -e - 0.05), (e + 0.05, h, e + 0.05), 'lime_old' if kind != 3 else 'stone', 0.022)
    if kind == 0:
        for s in (-1, 1):
            k.prism([(-e - 0.02, 0), (e + 0.02, 0), (e + 0.02, 0.03), (-e - 0.02, 0.03)], (0, h + 0.17, 0.0), (0, h, s * (e + 0.04)), 'clay', up=(0, 1, 0), bevel=0.006)
    elif kind == 1:
        for q in (-0.18, 0.18):
            k.grime = k.rng.uniform(0.3, 0.7); k.lathe((q, h - 0.01, 0.02 * q), (0, 1, 0), [(0.13, 0), (0.12, 0.05), (0.095, 0.09), (0.085, 0.3), (0.105, 0.33), (0.1, 0.36), (0.075, 0.36), (0.07, 0.1)], 'clay', 14, caps=False); k.lathe((q, h + 0.2, 0.02 * q), (0, 1, 0), [(0.08, 0), (0, 0.001)], 'iron', 10, caps=False)


def railing(k, a, b, h=0.95, gap=0.115):
    """Wrought iron between two points that may lie at different heights: flat rail, square bars, a knot in every fourth."""
    a, b = V(a), V(b); run = V((b.x - a.x, 0, b.z - a.z)); d = run.normalized(); n = max(1, round(run.length / gap)); up = V((0, 1, 0))
    k.grime = 0.45
    for y, w, t in ((h, 0.042, 0.011), (0.09, 0.028, 0.008)):
        k.prism([(-w / 2, -t), (w / 2, -t), (w / 2, t * 0.4), (w / 4, t), (-w / 4, t), (-w / 2, t * 0.4)], a + up * y, b + up * y, 'iron', bevel=0.0015)
    for i in range(n + 1):
        p = a.lerp(b, i / n); post = i in (0, n) or i % 12 == 0; e = 0.011 if post else 0.006
        lo = p + up * (-0.04 if post else 0.09)
        k.prism([(-e, -e), (e, -e), (e, e), (-e, e)], lo, p + up * (h - 0.004), 'iron', up=d, bevel=0.0015)
        if not post and i % 4 == 2:
            k.lathe(p + up * (h * 0.52), up, [(0.006, 0), (0.015, 0.012), (0.018, 0.024), (0.015, 0.036), (0.006, 0.048)], 'iron', 8, caps=False)
    for p in (a, b):
        k.lathe(p + up * h, up, [(0.012, 0), (0.02, 0.012), (0.022, 0.026), (0.014, 0.042), (0, 0.048)], 'iron', 10, caps=False)


def lantern(k, reach=0.24):
    """Six-sided iron lantern hung from a scrolled arm. The flame is behind milky glass."""
    k.grime = 0.4
    k.box((-0.035, -0.16, 0), (0.035, 0.2, 0.012), 'iron', 0.004)
    for y in (-0.12, 0.16):
        k.lathe((0, y, 0.012), (0, 0, 1), [(0.011, 0), (0.008, 0.005), (0, 0.007)], 'iron', 8, caps=False)
    k.tube([(0, 0.12, 0.01), (0, 0.155, reach * 0.3), (0, 0.155, reach * 0.7), (0, 0.11, reach)], 0.009, 'iron', 6)
    curl = [(0, -0.1 + 0.14 * t / 10, 0.012 + reach * 0.55 * math.sin(t / 10 * math.pi / 2)) for t in range(0, 11, 2)]
    curl += [(0, 0.04 + 0.05 * math.sin(q) * (1 - q / 9), reach * 0.55 + 0.012 - 0.05 * (1 - math.cos(q) * (1 - q / 9))) for q in [j * 0.8 for j in range(1, 7)]]
    k.tube(curl, 0.0065, 'iron', 5)
    with k.at(0, 0.1, reach):
        k.tube([(math.sin(t * math.pi / 3) * 0.016, -0.014 + math.cos(t * math.pi / 3) * 0.016, 0) for t in range(7)], 0.004, 'iron', 4, caps=False)
        six = [(math.cos(t * math.pi / 3), math.sin(t * math.pi / 3)) for t in range(6)]
        k.lathe((0, -0.035, 0), (0, -1, 0), [(0.0, 0), (0.016, 0.004), (0.02, 0.016), (0.04, 0.024), (0.105, 0.085), (0.112, 0.092), (0.112, 0.1), (0.088, 0.1)], 'iron', 6, caps=False)
        for c, s in six:                                                   # corner bars lean in toward the foot
            k.tube([(c * 0.09, -0.132, s * 0.09), (c * 0.062, -0.35, s * 0.062)], 0.0055, 'iron', 5)
        for (a, b), (c, d) in zip(six, six[1:] + six[:1]):
            k.tube([(a * 0.077, -0.235, b * 0.077), (c * 0.077, -0.235, d * 0.077)], 0.003, 'iron', 4)
        k.lathe((0, -0.345, 0), (0, -1, 0), [(0.05, 0), (0.072, 0.0), (0.072, 0.012), (0.05, 0.022), (0.02, 0.03), (0.016, 0.044), (0, 0.054)], 'iron', 6, caps=False)
        k.lathe((0, -0.14, 0), (0, -1, 0), [(0.03, 0), (0.055, 0.004), (0.06, 0.03), (0.05, 0.16), (0.038, 0.196), (0.03, 0.2)], 'lamp', 10)


def spout(k, out=0.3):
    """Half a clay pipe that throws the roof's rain clear of the wall."""
    n = 10; k.grime = 0.6
    ring = [(math.cos(math.pi + math.pi * i / n), math.sin(math.pi + math.pi * i / n)) for i in range(n + 1)]
    for z0, z1 in ((-0.05, out),):
        k.piece([(x * r, y * r - (z - z0) * 0.12, z) for z in (z0, z1) for r in (0.07, 0.054) for x, y in ring],
                [f for i in range(n) for f in ((i, i + 1, 2 * (n + 1) + i + 1, 2 * (n + 1) + i), (n + 1 + i + 1, n + 1 + i, 3 * (n + 1) + i, 3 * (n + 1) + i + 1), (2 * (n + 1) + i, 2 * (n + 1) + i + 1, 3 * (n + 1) + i + 1, 3 * (n + 1) + i))]
                + [(0, 2 * (n + 1), 3 * (n + 1), n + 1), (n, 2 * n + 1, 4 * n + 3, 3 * n + 2)], 'clay')


def wire(k, path, clips=0.6, r=0.006, mat='iron'):
    """Old cable along a wall, pinned every so often and sagging between."""
    p = [V(q) for q in path]; pts = []
    for a, b in zip(p, p[1:]):
        n = max(1, round((b - a).length / clips)); flat = abs((b - a).normalized().y) < 0.6
        for i in range(n):
            for j in range(2):
                t = (i + j / 2) / n; q = a.lerp(b, t); q.y -= (0.014 * j if flat else 0); pts.append(q)
            k.box(a.lerp(b, i / n) - V((0.008, 0.012, 0.012)), a.lerp(b, i / n) + V((0.008, 0.012, 0.008)), mat, 0)
    k.box(p[-1] - V((0.008, 0.012, 0.012)), p[-1] + V((0.008, 0.012, 0.008)), mat, 0); k.tube([pts[0] - V((0, 0, 0.03)), *pts, p[-1], p[-1] - V((0, 0, 0.03))], r, mat, 4)


def beams(k, x0, x1, out=0.16, every=0.55, r=0.055):
    """Ends of the round roof beams that show through the wall."""
    n = max(1, round((x1 - x0) / every))
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n; a = k.rng.uniform(0.85, 1.12) * r; k.grime = k.rng.uniform(0.3, 0.8)
        k.cyl((x, 0, -0.08), (x + k.rng.uniform(-0.01, 0.01), k.rng.uniform(-0.01, 0.01), out * k.rng.uniform(0.8, 1.15)), a, 'wood', a * 0.95, 11, bevel=0.008)
