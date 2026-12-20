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


def window(k, w, h, mat='paint_blue', leaf='open', sill=True, deep=DEEP):
    """Fills an opening w wide, y from 0 to h, centred on x = 0. leaf: shutters open, closed, ajar or None."""
    r = k.rng; k.grime = r.uniform(0.25, 0.5); z = -deep
    if sill:
        k.box((-w / 2 - 0.07, -0.055, z - 0.02), (w / 2 + 0.07, 0.0, 0.045), 'stone', 0.012)
    k.box((-w / 2 - 0.04, -0.04, z - 0.1), (w / 2 + 0.04, h + 0.04, z - 0.03), 'glass', 0)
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
        k.box((-w / 2, top - 0.03, z - 0.08), (w / 2, top + 0.035, z + 0.026), mat, 0.006); k.box((-w / 2, top, z - 0.062), (w / 2, h, z - 0.04), 'glass', 0)
        for x in (-w / 6, w / 6):
            k.box((x - 0.012, top + 0.03, z - 0.05), (x + 0.012, h - f, z - 0.015), mat, 0.003)
    k.grime = 0.45
    planks(k, -w / 2 + f, w / 2 - f, 0.02, top - (0.03 if light else f), z - 0.06, z - 0.012, mat, 6, gap=0.005)
    for y in (0.16, top * 0.5, top - 0.34):                                # battens, with their nails
        k.box((-w / 2 + f + 0.02, y, z - 0.014), (w / 2 - f - 0.02, y + 0.11, z + 0.014), mat, 0.006)
        for i in range(6):
            x = -w / 2 + f + (w - 2 * f) * (i + 0.5) / 6
            for q in (0.03, 0.08):
                k.lathe((x, y + q, z + 0.013), (0, 0, 1), [(0.009, 0), (0.007, 0.004), (0, 0.006)], 'iron', 7, caps=False)
    hx = w / 2 - f - 0.07
    k.box((hx - 0.03, top * 0.44, z + 0.008), (hx + 0.03, top * 0.44 + 0.2, z + 0.02), 'iron', 0.003)
    ring = [(hx + math.sin(t * math.pi / 6) * 0.045, top * 0.44 + 0.1 - 0.045 + math.cos(t * math.pi / 6) * 0.045, z + 0.034) for t in range(13)]
    k.tube(ring, 0.006, 'iron', 7, caps=False)
    if step:
        k.grime = 0.5; k.box((-w / 2 - 0.06, -0.06, z - 0.06), (w / 2 + 0.06, 0.022, 0.03), 'stone', 0.014)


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
    k.tube([(0, 0.12, 0.01), (0, 0.16, reach * 0.4), (0, 0.15, reach * 0.8), (0, 0.11, reach)], 0.009, 'iron', 8, bend=0.1)
    curl = [(0, -0.1 + 0.14 * t / 10, 0.012 + reach * 0.55 * math.sin(t / 10 * math.pi / 2)) for t in range(11)]
    curl += [(0, 0.04 + 0.05 * math.sin(q) * (1 - q / 9), reach * 0.55 + 0.012 - 0.05 * (1 - math.cos(q) * (1 - q / 9))) for q in [j * 0.6 for j in range(1, 9)]]
    k.tube(curl, 0.0065, 'iron', 7)
    with k.at(0, 0.1, reach):
        k.tube([(math.sin(t * math.pi / 5) * 0.016, -0.014 + math.cos(t * math.pi / 5) * 0.016, 0) for t in range(11)], 0.004, 'iron', 6, caps=False)
        six = [(math.cos(t * math.pi / 3), math.sin(t * math.pi / 3)) for t in range(6)]
        k.lathe((0, -0.035, 0), (0, -1, 0), [(0.0, 0), (0.016, 0.004), (0.02, 0.016), (0.04, 0.024), (0.105, 0.085), (0.112, 0.092), (0.112, 0.1), (0.088, 0.1)], 'iron', 6, caps=False)
        for c, s in six:                                                   # corner bars lean in toward the foot
            k.tube([(c * 0.09, -0.132, s * 0.09), (c * 0.062, -0.35, s * 0.062)], 0.0055, 'iron', 5)
        for (a, b), (c, d) in zip(six, six[1:] + six[:1]):
            k.tube([(a * 0.077, -0.235, b * 0.077), (c * 0.077, -0.235, d * 0.077)], 0.003, 'iron', 4)
        k.lathe((0, -0.345, 0), (0, -1, 0), [(0.05, 0), (0.072, 0.0), (0.072, 0.012), (0.05, 0.022), (0.02, 0.03), (0.016, 0.044), (0, 0.054)], 'iron', 6, caps=False)
        k.lathe((0, -0.14, 0), (0, -1, 0), [(0.03, 0), (0.055, 0.004), (0.06, 0.03), (0.05, 0.16), (0.038, 0.196), (0.03, 0.2)], 'lamp', 14)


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
            for j in range(4):
                t = (i + j / 4) / n; q = a.lerp(b, t); q.y -= (0.012 * math.sin(j / 4 * math.pi) if flat else 0); pts.append(q)
            k.box(a.lerp(b, i / n) - V((0.008, 0.012, 0.012)), a.lerp(b, i / n) + V((0.008, 0.012, 0.008)), mat, 0.002)
    k.tube(pts + [p[-1]], r, mat, 6)


def beams(k, x0, x1, out=0.16, every=0.55, r=0.055):
    """Ends of the round roof beams that show through the wall."""
    n = max(1, round((x1 - x0) / every))
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n; a = k.rng.uniform(0.85, 1.12) * r; k.grime = k.rng.uniform(0.3, 0.8)
        k.cyl((x, 0, -0.08), (x + k.rng.uniform(-0.01, 0.01), k.rng.uniform(-0.01, 0.01), out * k.rng.uniform(0.8, 1.15)), a, 'wood', a * 0.95, 11, bevel=0.008)
