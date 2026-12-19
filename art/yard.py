"""Everything outside the walls: apron, sheds, cranes, stacked boxes, a moored ship, and hills. Seen, never reached."""
import math

from kit import Kit, V

G = 4.46                                                                   # ground level outside, just under the quay


def apron():
    k = Kit('apron'); k.grime = 0.6; r = k.rng
    def field(x0, x1, z0, z1, step=20):
        x = x0
        while x < x1 - 0.1:
            z = z0
            while z < z1 - 0.1:
                k.grime = r.uniform(0.3, 0.8)
                k.box((x + 0.01, G - 0.3, z + 0.01), (min(x + step, x1) - 0.01, G + r.uniform(-0.02, 0), min(z + step, z1) - 0.01), 'asphalt', 0, skip='y-'); z += step
            x += step
    field(-58, 180, 23, 160); field(-58, 180, -160, -23); field(37, 180, -23, 23)
    k.box((-58.6, -3, 23), (-58, G + 0.35, 160), 'conc_cope', 0.05); k.box((-58.6, -3, -160), (-58, G + 0.35, -23), 'conc_cope', 0.05)
    for s in (-1, 1):                                                      # channel walls out to the sea
        k.box((-58, -3, s * 23), (-36, G, s * 22.6), 'conc_wall', 0.03)
        for a in range(6):
            x = -40 + a * 30
            k.lathe((x, G, s * 25.5), (0, 1, 0), [(0.32, 0), (0.3, 0.08), (0.17, 0.14), (0.16, 0.42), (0.28, 0.5), (0.28, 0.6), (0, 0.66)], 'steel_dark', 20, caps=False)
    for z in (31, 33.2, -31, -33.2):
        k.box((-56, G, z - 0.04), (178, G + 0.02, z + 0.04), 'steel', 0)
    return k.build()


def shed(k, x0, x1, z0, z1, h, rise, mat, door='paint_grey', face='z-'):
    """Portal-frame shed: corrugated walls, pitched roof along x, big doors on the face toward the dock."""
    w, d = x1 - x0, z1 - z0; cz = (z0 + z1) / 2
    kw = dict(pitch=0.9, depth=0.09, flat=0.3, slope=0.15)
    k.corrugated((x0, G, z1), (1, 0, 0), (0, 1, 0), w, h, mat, **kw); k.corrugated((x1, G, z0), (-1, 0, 0), (0, 1, 0), w, h, mat, **kw)
    k.corrugated((x0, G, z0), (0, 0, 1), (0, 1, 0), d, h, mat, **kw); k.corrugated((x1, G, z1), (0, 0, -1), (0, 1, 0), d, h, mat, **kw)
    for x in (x0, x1):
        k.convex([(x - 0.1, G + h, z0), (x + 0.1, G + h, z0), (x - 0.1, G + h, z1), (x + 0.1, G + h, z1), (x - 0.1, G + h + rise, cz), (x + 0.1, G + h + rise, cz)], mat, 0)
    sl = math.hypot(d / 2, rise)
    k.corrugated((x1 + 0.4, G + h - 0.1, z0 - 0.5), (-1, 0, 0), (0, rise / sl, d / 2 / sl), w + 0.8, sl + 0.5, 'paint_grey', **kw)
    k.corrugated((x0 - 0.4, G + h - 0.1, z1 + 0.5), (1, 0, 0), (0, rise / sl, -d / 2 / sl), w + 0.8, sl + 0.5, 'paint_grey', **kw)
    n = max(1, int(w // 16))
    for a in range(n):
        c = x0 + (a + 0.5) * w / n; zf, s = (z0, -1) if face == 'z-' else (z1, 1); dh = min(h * 0.75, 9)
        k.box((c - 4.2, G, zf + s * 0.05), (c + 4.2, G + dh + 0.3, zf + s * 0.22), 'steel_dark', 0.02)
        for q in range(4):
            k.box((c - 4 + q * 2, G + 0.05, zf + s * 0.15), (c - 4 + (q + 1) * 2 - 0.05, G + dh, zf + s * 0.3), door, 0.03)
        k.box((c - 5, G + h * 0.84, zf + s * 0.1), (c + 5, G + h * 0.93, zf + s * 0.14), 'glass', 0)


def sheds():
    k = Kit('sheds'); r = k.rng
    k.grime = 0.45
    shed(k, -30, 34, 52, 78, 11, 4, 'paint_blue'); shed(k, 44, 96, 50, 82, 14, 5, 'paint_grey', 'paint_red')
    shed(k, -44, 20, -84, -54, 12, 4.5, 'paint_grey', 'paint_green', 'z+'); shed(k, 30, 74, -78, -50, 9, 3, 'paint_red', 'paint_white', 'z+')
    k2 = Kit('hall')                                                       # the building hall closes the east end
    k2.grime = 0.35
    x0 = 92
    k2.corrugated((x0, G, -42), (0, 0, 1), (0, 1, 0), 84, 34, 'paint_white', pitch=1.2, depth=0.12, flat=0.4, slope=0.2)
    k2.corrugated((x0, G, 42), (1, 0, 0), (0, 1, 0), 70, 34, 'paint_white', pitch=1.2, depth=0.12, flat=0.4, slope=0.2); k2.corrugated((x0 + 70, G, -42), (-1, 0, 0), (0, 1, 0), 70, 34, 'paint_white', pitch=1.2, depth=0.12, flat=0.4, slope=0.2)
    k2.box((x0 - 0.4, G + 34, -42.4), (x0 + 70, G + 35, 42.4), 'paint_blue', 0.05)
    for s in (-1, 1):
        for q in range(5):
            z = s * (1 + q * 3.4)
            k2.box((x0 - 0.5, G, min(z, z + s * 3.3)), (x0 - 0.1, G + 27, max(z, z + s * 3.3)), 'paint_blue', 0.06)
            for y in range(1, 9):
                k2.box((x0 - 0.62, G + y * 3, min(z, z + s * 3.3)), (x0 - 0.5, G + y * 3 + 0.18, max(z, z + s * 3.3)), 'paint_blue', 0)
    k2.box((x0 - 0.6, G + 27, -19), (x0 - 0.1, G + 28.2, 19), 'paint_white', 0.05)
    k2.mark('dock4', (x0 - 0.6, G + 31, 0), '-x', 14, 2.9, depth=0.8)
    return [k.build(), k2.build()]


def stacks():
    """The container yard, as plain ribbed boxes."""
    k = Kit('stacks'); r = k.rng; L, H, W = 6.06, 2.59, 2.44
    paints = ['paint_red', 'paint_blue', 'paint_teal', 'paint_orange', 'paint_grey', 'paint_green', 'paint_white']
    kw = dict(pitch=0.42, depth=0.04, flat=0.12, slope=0.09)
    for x0, z0, nx, nz, top in ((-52, 27.5, 4, 2, 3), (44, 27, 6, 2, 4), (46, -33, 6, 2, 4), (-54, -34, 4, 2, 3), (104, 46, 5, 4, 5), (-50, 92, 9, 2, 5)):
        for a in range(nx):
            for b in range(nz):
                for c in range(r.randint(1, top)):
                    x, y, z, m = x0 + a * (L + 0.25) + L / 2, G + c * H, z0 + b * (W + 0.12) + W / 2, r.choice(paints)
                    k.grime = r.uniform(0.2, 0.7); hx, hz = L / 2, W / 2
                    k.corrugated((x - hx, y + 0.12, z + hz - 0.04), (1, 0, 0), (0, 1, 0), L, H - 0.2, m, **kw); k.corrugated((x + hx, y + 0.12, z - hz + 0.04), (-1, 0, 0), (0, 1, 0), L, H - 0.2, m, **kw)
                    k.corrugated((x - hx + 0.04, y + 0.12, z - hz), (0, 0, 1), (0, 1, 0), W, H - 0.2, m, **kw); k.corrugated((x + hx - 0.04, y + 0.12, z + hz), (0, 0, -1), (0, 1, 0), W, H - 0.2, m, **kw)
                    k.box((x - hx, y + H - 0.1, z - hz), (x + hx, y + H, z + hz), m, 0)
                    k.box((x - hx, y, z - hz), (x + hx, y + 0.14, z + hz), m, 0)
                    for sx in (-1, 1):
                        for sz in (-1, 1):
                            k.box((x + sx * hx, y, z + sz * hz), (x + sx * (hx - 0.14), y + H, z + sz * (hz - 0.14)), m, 0)
    return k.build()


def lattice(k, a, b, w0, w1, n, mat, r0=0.09, r1=0.05):
    """Four-chord truss from a to b, tapering from w0 to w1."""
    a, b = V(a), V(b); f = (b - a).normalized(); s = f.cross(V((0, 1, 0)) if abs(f.y) < 0.9 else V((1, 0, 0))).normalized(); u = s.cross(f)
    at = lambda t, q: a.lerp(b, t) + (s * (1 if q in (0, 3) else -1) + u * (1 if q < 2 else -1)) * (w0 + (w1 - w0) * t) / 2
    for q in range(4):
        k.cyl(at(0, q), at(1, q), r0, mat, seg=8)
        for j in range(n):
            p, e = (q, (q + 1) % 4) if j % 2 else ((q + 1) % 4, q)
            k.cyl(at(j / n, p), at((j + 1) / n, e), r1, mat, seg=5, caps=False)


def jib_crane(k, x, z, turn, mat, lift=0.75, reach=36):
    with k.at(x, G, z, ry=turn):
        for sx in (-1, 1):
            for sz in (-1, 1):
                k.box((sx * 4.6, 0, sz * 4.6), (sx * 3.8, 1.3, sz * 3.4), 'steel_dark', 0.1); k.beam((sx * 4.2, 1.2, sz * 4.0), (sx * 1.9, 13, sz * 1.9), mat, h=0.9, w=0.8, t=0.08, kind='R')
            k.beam((sx * 4.0, 2.4, -4), (sx * 4.0, 2.4, 4), mat, h=0.7, w=0.6, t=0.06, kind='R')
        k.box((-2.6, 12.6, -2.6), (2.6, 13.6, 2.6), mat, 0.1); k.cyl((0, 13.6, 0), (0, 15, 0), 1.9, 'steel_dark', seg=28)
        k.box((-5.6, 15, -2.1), (2.6, 19, 2.1), mat, 0.15); k.box((-7.2, 15.2, -1.9), (-5.6, 18.2, 1.9), 'conc_cope', 0.1)
        k.box((2.0, 15.4, 1.5), (4.4, 18, 3.6), 'paint_white', 0.1); k.box((3.4, 16.1, 1.6), (4.46, 17.7, 3.5), 'glass', 0.05)
        lattice(k, (-1.6, 19, 0), (-2.6, 30, 0), 2.6, 1.0, 7, mat)
        tip = (2 + reach * math.cos(lift), 17 + reach * math.sin(lift), 0)
        lattice(k, (2.4, 17.4, 0), tip, 1.9, 0.9, 20, mat)
        for s in (-1, 1):
            k.cyl((-2.6, 30, s * 0.4), (tip[0], tip[1], s * 0.3), 0.05, 'steel_dark', seg=5, caps=False)
            k.cyl((tip[0], tip[1], s * 0.2), (tip[0], tip[1] - 16, s * 0.15), 0.03, 'steel_dark', seg=4, caps=False)
        k.box((tip[0] - 0.4, tip[1] - 17.4, -0.4), (tip[0] + 0.4, tip[1] - 16, 0.4), 'paint_yellow', 0.1)


def cranes():
    k = Kit('cranes'); k.grime = 0.4
    jib_crane(k, -20, 38, 2.5, 'paint_blue', 0.85, 34); jib_crane(k, 34, 37.5, 0.5, 'paint_orange', 0.6, 38); jib_crane(k, -32, -39, -2.3, 'paint_orange', 0.95, 34); jib_crane(k, 70, -37, 1.2, 'paint_blue', 0.7, 38)
    k2 = Kit('goliath'); k2.grime = 0.35                                    # the big portal crane over the far berth
    for x in (122, 176):
        for z in (-66, -118):
            k2.beam((x, G, z), (x + (6 if x < 150 else -6), 62, -92 + (z + 92) * 0.25), 'paint_red', h=3, w=3, t=0.2, kind='R')
    k2.box((112, 60, -98), (186, 67, -94), 'paint_red', 0.3); k2.box((112, 60, -90), (186, 67, -86), 'paint_red', 0.3); k2.box((140, 67, -99), (150, 71, -85), 'paint_white', 0.3)
    return [k.build(), k2.build()]


def masts():
    """Floodlight masts and the lamp standards along the parapet."""
    k = Kit('masts'); k.grime = 0.3
    for x, z in ((-34, 26.5), (34, 26.5), (-34, -26.5), (34, -26.5)):
        k.cyl((x, G, z), (x, 24, z), 0.28, 'paint_grey', r2=0.13, seg=16); k.box((x - 0.5, G, z - 0.5), (x + 0.5, G + 0.3, z + 0.5), 'conc_cope', 0.04)
        s = -1 if z > 0 else 1
        k.box((x - 1.7, 23.6, z - 0.1), (x + 1.7, 23.8, z + 0.1), 'steel', 0.02); k.box((x - 1.7, 22.8, z - 0.1), (x + 1.7, 23.0, z + 0.1), 'steel', 0.02)
        for y in (22.9, 23.7):
            for j in range(4):
                c = V((x - 1.3 + j * 0.87, y - 0.1, z + s * 0.3)); d = V((0, -0.55, s)).normalized()
                k.prism([(-0.28, -0.2), (0.28, -0.2), (0.28, 0.2), (-0.28, 0.2)], c - d * 0.12, c + d * 0.1, 'steel_dark', bevel=0.03); k.prism([(-0.25, -0.17), (0.25, -0.17), (0.25, 0.17), (-0.25, 0.17)], c + d * 0.1, c + d * 0.11, 'lamp')
    for a in range(5):
        for s in (-1, 1):
            x = -24 + a * 12 + (3 if s > 0 else -3)
            if abs(x) > 4:
                k.tube([(x, 6.4, s * 22.6), (x, 10.6, s * 22.6), (x, 11.1, s * 22.2), (x, 11.2, s * 21.2)], 0.05, 'paint_grey', 10, bend=0.5); k.box((x - 0.14, 11.12, s * 21.5), (x + 0.14, 11.24, s * 20.8), 'steel_dark', 0.03); k.box((x - 0.1, 11.1, s * 21.4), (x + 0.1, 11.125, s * 20.9), 'lamp', 0)
    return k.build()


def moored():
    """A cargo ship alongside, beyond the gate."""
    k = Kit('moored'); k.grime = 0.45
    with k.at(-92, 0, 62, ry=math.pi / 2):
        L, B, D, y0 = 118, 17, 9, 1.2
        def w(x):
            t = (x + L / 2) / L
            return B / 2 * min(1, (1 - max(0, (t - 0.82) / 0.18) ** 2.2) if t > 0.82 else 0.82 + 0.18 * min(1, t / 0.1))
        xs = [-L / 2 + L * j / 60 for j in range(61)]
        for s in (-1, 1):
            for lo, hi, m in ((y0 - 2, y0 + 1.6, 'hull_red'), (y0 + 1.6, y0 + D, 'hull_navy')):
                g = [[(x + (max(0, x - 40) * 0.0), y, s * w(x) * (0.93 + 0.07 * (y - y0 + 2) / (D + 2))) for y in (lo, (lo + hi) / 2, hi)] for x in xs]
                k.sheet(g if s < 0 else [q[::-1] for q in g], m)
        k.sheet([[(x, y0 + D, -w(x)), (x, y0 + D, w(x))] for x in xs], 'deck')
        k.sheet([[(-L / 2, y, z) for z in (-w(-L / 2), w(-L / 2))] for y in (y0 - 2, y0 + D)], 'hull_navy', double=True)
        for j in range(5):
            x = -22 + j * 15
            k.box((x, y0 + D, -6), (x + 12, y0 + D + 2, 6), 'paint_red', 0.15); k.box((x - 0.2, y0 + D + 2, -6.2), (x + 12.2, y0 + D + 2.6, 6.2), 'paint_grey', 0.1)
        for lv in range(5):
            y = y0 + D + lv * 2.8; e = lv * 0.9
            k.box((-55 + e, y, -7.6 + e * 0.5), (-38 - e * 0.6, y + 2.7, 7.6 - e * 0.5), 'paint_white', 0.1)
            for j in range(7):
                k.box((-38 - e * 0.6, y + 1.1, -6.2 + j * 1.9), (-37.96 - e * 0.6, y + 1.9, -5.2 + j * 1.9), 'glass', 0)
                if j < 6:
                    for s in (-1, 1):
                        k.box((-53 + j * 2.2 + e, y + 1.1, s * (7.6 - e * 0.5)), (-52 + j * 2.2 + e, y + 1.9, s * (7.64 - e * 0.5)), 'glass', 0)
        k.cyl((-50, y0 + D + 14, 0), (-51, y0 + D + 20, 0), 1.7, 'paint_orange', seg=24); k.cyl((-44, y0 + D + 14, 0), (-44, y0 + D + 24, 0), 0.16, 'paint_white', seg=8)
        for x in (-10, 20):
            k.cyl((x, y0 + D, 0), (x, y0 + D + 15, 0), 0.6, 'paint_yellow', seg=16); lattice(k, (x, y0 + D + 13, 0), (x + 18, y0 + D + 20, 3), 1.0, 0.5, 10, 'paint_yellow', 0.07, 0.04)
    return k.build()


def horizon():
    """Hills and the town across the water. The air does most of the work."""
    k = Kit('hills'); r = k.rng; k.grime = 0.2
    for dist, high, y0, seed in ((1150, 130, -6, 1.3), (820, 60, -4, 4.1)):
        n = 120; ring = []
        for j in range(n + 1):
            a = 2 * math.pi * j / n
            h = high * max(0.12, 0.5 + 0.28 * math.sin(a * 3 + seed) + 0.2 * math.sin(a * 7.3 + seed * 2) + 0.1 * math.sin(a * 17 + seed * 5)) * (0.45 + 0.55 * abs(math.sin(a * 0.5 + seed)))
            ring.append((a, h if j < n else ring[0][1]))
        rows = [[(math.cos(a) * (dist + e), y0 + h * t, math.sin(a) * (dist + e)) for a, h in ring] for t, e in ((0, 0), (0.55, 60), (0.85, 130), (1, 210))]
        k.sheet(rows[::-1], 'paint_green')
    for j in range(150):
        a = r.uniform(1.9, 4.2); d = r.uniform(560, 760); x, z = math.cos(a) * d, math.sin(a) * d
        w, dd, h = r.uniform(8, 26), r.uniform(8, 20), r.choice([7, 9, 12, 16, 22, 34]) * r.uniform(0.8, 1.2)
        with k.at(x, 1, z, ry=a + r.uniform(-0.3, 0.3)):
            k.box((-w / 2, 0, -dd / 2), (w / 2, h, dd / 2), r.choice(['paint_white', 'conc_cope', 'primer_grey', 'primer', 'conc_cope']), 0, skip='y-')
    for j in range(3):
        x, z = -420 + j * 34, -560 + j * 12
        k.cyl((x, 1, z), (x, 62 + j * 9, z), 3.2, 'conc_cope', r2=2.1, seg=16); k.cyl((x, 50 + j * 9, z), (x, 55 + j * 9, z), 2.5, 'paint_red', r2=2.4, seg=16)
    return k.build()


def build():
    apron(); sheds(); stacks(); cranes(); masts(); moored(); horizon()
    return {'sea': {'y': 0.4, 'from': [-58, 0]}}
