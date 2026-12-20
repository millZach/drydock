"""The dock itself: floor, walls, quays, stairs. Faces sit where shared/maps/dock.js says they are (within a few cm)."""
import math

from kit import Kit

QUAY = 4.5


def turned(k, i):
    """The map is the same again turned 180 degrees; i picks which of the two."""
    return k.at(ry=math.pi * i)


def floor(i):
    k = Kit(f'floor{i}', i)
    r = k.rng
    # cast slabs with open joints, each with its own wear
    nx, nz = 8, 4
    for a in range(nx):
        for b in range(nz * 2):
            x0, x1 = -36 * i + a * 4.5, -36 * i + (a + 1) * 4.5
            z0, z1 = -17 + b * 4.25, -17 + (b + 1) * 4.25
            cut = [(z0, 5.98), (6.42, z1)] if z0 < 6.2 < z1 else [(z0, -6.42), (-5.98, z1)] if z0 < -6.2 < z1 else [(z0, z1)]
            for za, zb in cut:                                          # leave room for the drains
                k.grime = r.uniform(0.2, 0.75)
                k.box((x0 + 0.007, -0.25, za + 0.007), (x1 - 0.007, r.uniform(-0.004, 0), zb - 0.007), 'conc_floor', 0.009, skip='y-')
    k.grime = 1
    k.box((-36.4 * i, -0.4, -17.4), (36.4 - 36.4 * i, -0.26, 17.4), 'rubber', 0)
    # drain channels with gratings either side of the keel line
    for s in (-1, 1):
        for a in range(36):
            x = -36 * i + a
            k.grime = r.uniform(0.2, 0.7)
            for z in (5.985, 6.365):
                k.box((x + 0.004, -0.05, s * z), (x + 0.996, -0.002, s * (z + 0.05)), 'steel', 0.004)
            for j in range(20):
                k.box((x + 0.02 + j * 0.05, -0.045, s * 6.035), (x + 0.034 + j * 0.05, -0.006, s * 6.365), 'steel', 0, skip='y-')
            k.box((x + 0.01, -0.038, s * 6.19), (x + 0.99, -0.012, s * 6.21), 'steel', 0, skip='y-')
    # docking rails let into the floor
    for s in (-1, 1):
        for a in range(6):
            x = -36 * i + a * 6
            k.grime = 0.5
            k.box((x + 0.004, -0.03, s * 1.02), (x + 5.996, 0.003, s * 1.14), 'steel', 0.004, skip='y-')
    if i == 0:
        marks = [('oil0', 8.2, 13.2, 1.6, 1.6), ('oil1', 23.5, 12.6, 2.2, 1.4), ('oil2', 3.1, 7.8, 1.2, 1.2), ('overspray', 14.5, 5.2, 3.2, 1.6), ('overspray2', 21, -7.3, 2.6, 1.5), ('skid0', 12, 12.4, 5.5, 0.75), ('skid1', 27, -5.6, 5, 0.7), ('patch', 31, 5, 2, 1.6), ('oil1', 32, -8.5, 1.8, 1.8)]
    else:
        marks = [('oil1', -9.2, -13.4, 1.8, 1.6), ('oil2', -22.5, -12, 2, 1.6), ('oil0', -3.1, -8.2, 1.4, 1.2), ('overspray2', -14.5, -5.4, 3, 1.6), ('overspray', -19, 7.5, 2.8, 1.5), ('skid1', -12, -12, 5.5, 0.75), ('skid0', -27, 5.4, 5, 0.7), ('patch', -31, -5, 2, 1.6), ('oil0', -32, 9, 1.6, 1.8)]
    for m, x, z, w, h in marks:
        k.mark(m, (x, 0, z), 'y', w, h, turn=r.uniform(0, 6.28))
    # walkways either side of the ship, and keep-clear boxes under the crane
    for s in (-1, 1):
        for zz in (7.0, 7.9):
            for a in range(9):
                x = -36 * i + 2 + a * 4
                if abs(x) > 4.4:
                    k.mark('line', (x, 0, s * zz * 1.0), 'y', 4.0, 0.09)
        k.mark('square', (0, 0, s * 13.2 * (1 if i == 0 else 1)), 'y', 2.6, 2.6) if (s > 0) == (i == 0) else None
        k.mark('keepclear', (0, 0, s * 4.3), 'y', 2.2, 1.5, turn=0 if s > 0 else math.pi) if (s > 0) == (i == 0) else None
    return k.build()


def panel(k, x0, x1, y0, y1, z, t=0.3, mat='conc_wall'):
    """One pour of wall facing -z at z, with its shutter ties."""
    k.box((x0 + 0.008, y0 + 0.006, z), (x1 - 0.008, y1 - 0.006, z + t), mat, 0.012, skip='z+')
    for x in (x0 + (x1 - x0) * 0.2, x0 + (x1 - x0) * 0.8):
        for y in (y0 + (y1 - y0) * 0.25, y0 + (y1 - y0) * 0.75):
            k.lathe((x, y, z + 0.001), (0, 0, -1), [(0.034, 0), (0.03, 0.002), (0.0, 0.0021)], 'rubber', 12, caps=False)


def side(i):
    """A quay and its walls, built at +z."""
    k = Kit(f'wall{i}', i); r = k.rng
    with turned(k, i):
        xs = [-36 + 6 * a for a in range(13)]
        k.box((-36, -0.3, 17.25), (36, 4.3, 17.4), 'rubber', 0)            # dark behind every open joint
        for n, (a, b) in enumerate(zip(xs, xs[1:])):
            for y0, y1 in ((0, 1.45), (1.45, 2.9), (2.9, 4.2)):
                k.grime = r.uniform(0.3, 0.75)
                panel(k, a, b, y0, y1, 17)
            for c in range(2):                                           # coping stones, proud of the wall
                k.grime = r.uniform(0.2, 0.6)
                k.box((a + c * 3 + 0.006, 4.2, 16.965), (a + (c + 1) * 3 - 0.006, QUAY, 17.62), 'conc_cope', 0.022, skip='z+')
            x = a + 3
            if not (14.5 < abs(x) < 26.5):
                # rubber fenders hung from the coping
                for fx in (a + 0.35,):
                    k.grime = 0.6
                    k.prism([(-0.13, 0), (0.13, 0), (0.13, 0.05), (0.07, 0.115), (-0.07, 0.115), (-0.13, 0.05)], (fx, 1.1, 17), (fx, 4.0, 17), 'rubber', up=(0, 0, -1), bevel=0.01)
                    for y in (1.35, 2.55, 3.75):
                        k.bolt((fx, y, 16.886), (0, 0, -1), 0.022, 'steel')
                k.mark(f'bay{n + 1 if i == 0 else 12 - n}', (x, 2.75, 17), '-z', 1.5, 0.95)
            elif n % 2 == 0:
                k.mark('run1', (a + 1.2, 3.4, 17), '-z', 0.5, 1.6)
            for m in range(2):
                k.mark(f'run{r.randrange(3)}', (a + r.uniform(0.6, 5.4), r.uniform(3.0, 3.5), 17), '-z', r.uniform(0.3, 0.6), r.uniform(1.2, 1.9))
        # service pipes under the coping, off the stairs
        for a, b in ((-36, -27), (-14.6, 14.6), (27, 36)):
            for y, rad, mat in ((3.97, 0.055, 'paint_red'), (3.8, 0.04, 'paint_grey'), (3.69, 0.028, 'paint_blue')):
                k.grime = 0.6
                k.cyl((a + 0.02, y, 16.9), (b - 0.02, y, 16.9), rad, mat, seg=14)
                x = a + 2.2
                while x < b - 0.5:
                    k.lathe((x - 0.035, y, 16.9), (1, 0, 0), [(rad * 1.45, 0), (rad * 1.45, 0.07)], mat, 14); x += 6
            x = a + 0.8
            while x < b:
                k.box((x - 0.02, 3.6, 16.965), (x + 0.02, 4.1, 17), 'steel', 0.004)
                for y, rad in ((3.97, 0.055), (3.8, 0.04), (3.69, 0.028)):
                    k.box((x - 0.018, y - rad - 0.012, 16.84), (x + 0.018, y - rad, 16.97), 'steel', 0.003)
                x += 1.5
        # valves and a hose station by each bay gap
        for x in (-29, -11.4, 11.4, 29):
            k.grime = 0.5
            k.tube([(x, 3.97, 16.9), (x, 3.2, 16.9), (x, 2.2, 16.93)], 0.04, 'paint_red', 12, bend=0.08)
            k.lathe((x, 3.05, 16.9), (0, 1, 0), [(0.045, 0), (0.075, 0.02), (0.075, 0.12), (0.045, 0.14)], 'paint_red', 16)
            k.cyl((x, 3.12, 16.9), (x, 3.12, 16.77), 0.012, 'steel', seg=8)
            wheel = [(x + math.cos(t * math.pi / 8) * 0.09, 3.12 + math.sin(t * math.pi / 8) * 0.09, 16.775) for t in range(17)]
            k.tube(wheel, 0.011, 'paint_red', 8, caps=False)
            for t in range(3):
                q = t * math.pi / 1.5
                k.cyl((x, 3.12, 16.775), (x + math.cos(q) * 0.09, 3.12 + math.sin(q) * 0.09, 16.775), 0.008, 'paint_red', seg=6)
            k.box((x + 0.35, 1.25, 16.9), (x + 0.95, 2.05, 17), 'paint_red', 0.012)
            k.mark('s_fire', (x + 0.65, 1.65, 16.9), '-z', 0.5, 0.22)
        for x, m in ((-33, 's_hat'), (33, 's_load'), (-9, 's_edge'), (8.2, 's_hat')):
            k.grime = 0.1; k.box((x - 0.3, 1.5, 16.975), (x + 0.3, 1.94, 17), 'paint_white', 0.004); k.mark(m, (x, 1.72, 16.975), '-z', 0.58, 0.42)
    ob = [k.build()]

    k = Kit(f'quay{i}', i); r = k.rng
    with turned(k, i):
        # paving between the coping and the parapet, with the crane's rail let in
        for a in range(24):
            for z0, z1 in ((17.66, 19.8), (19.8, 22)):
                k.grime = r.uniform(0.2, 0.65)
                x = -36 + a * 3
                k.box((x + 0.006, 4.3, z0 + 0.006), (x + 2.994, QUAY + r.uniform(-0.004, 0), z1 - 0.006), 'asphalt' if z0 > 19 else 'conc_floor', 0.009, skip='y-')
        k.grime = 0.8
        k.box((-36.4, 4.2, 17.3), (36.4, 4.29, 22.45), 'rubber', 0)
        for a in range(6):
            k.grime = 0.35
            k.prism([(-0.035, -0.06), (0.035, -0.06), (0.035, 0), (-0.035, 0)], (-36 + a * 12 + 0.004, QUAY + 0.002, 17.64), (-24 + a * 12 - 0.004, QUAY + 0.002, 17.64), 'steel', bevel=0.006)
        for a in range(18):
            k.mark('hazard', (-36 + a * 4 + 2, QUAY, 17.28), 'y', 4.0, 0.34)
        # parapet
        k.box((-36, 4.2, 22.3), (36, 6.3, 22.45), 'rubber', 0)
        for a in range(24):
            k.grime = r.uniform(0.3, 0.7); x = -36 + a * 3
            panel(k, x, x + 3, QUAY, 6.22, 22, 0.5)
            k.box((x + 0.005, 6.22, 21.965), (x + 2.995, 6.4, 23.04), 'conc_cope', 0.02)
            if a % 2:
                k.mark(f'run{r.randrange(3)}', (x + r.uniform(0.5, 2.5), 5.6, 22), '-z', 0.5, 1.2)
        k.grime = 0.5
        for y, rad in ((5.95, 0.045), (5.8, 0.03)):
            for a, b in ((-36, -28.4), (-25.6, 2.8), (14.2, 25.6), (28.4, 36)):
                k.cyl((a + 0.02, y, 21.92), (b, y, 21.92), rad, 'paint_grey', seg=12)
        for a in range(48):
            x = -35.4 + a * 1.5
            if not (2.9 < x < 14.1 or 25.6 < abs(x) < 28.4):
                k.box((x - 0.018, 5.72, 21.86), (x + 0.018, 6.02, 22), 'steel', 0.003)
        for x, m in ((-30, 's_edge'), (18, 's_hat'), (33, 's_edge'), (-14, 's_load')):
            k.grime = 0.1; k.box((x - 0.3, 5.1, 21.975), (x + 0.3, 5.54, 22), 'paint_white', 0.004); k.mark(m, (x, 5.32, 21.975), '-z', 0.58, 0.42)
        for m, x, z, w, h in (('oil0', 30, 19, 1.5, 1.5), ('oil2', -22, 20, 1.6, 1.4), ('skid0', -2, 20.6, 5, 0.7), ('skid1', 23, 20.7, 5, 0.7), ('patch', -31, 18.8, 1.6, 1.6)):
            k.mark(m, (x, QUAY, z), 'y', w, h, turn=r.uniform(-0.3, 0.3))
        # flush service covers
        for x, z in ((-33, 19), (-12.5, 18.8), (7, 18.7), (31.5, 18.6)):
            k.grime = 0.4
            k.box((x - 0.45, 4.4, z - 0.35), (x + 0.45, QUAY + 0.006, z + 0.35), 'tread', 0.004)
    ob.append(k.build())
    return ob


def gate():
    """West end: the floating gate that keeps the sea out. Steel, ribbed."""
    k = Kit('gate'); k.grime = 0.6; r = k.rng
    mat = 'paint_green'
    for a in range(17):
        z0 = -17 + a * 2
        for y0, y1 in ((0, 2.1), (2.1, 4.2), (4.2, 6.2)):
            k.grime = r.uniform(0.4, 0.8)
            k.box((-36.3, y0 + 0.003, z0 + 0.003), (-36.07, y1 - 0.003, z0 + 1.997), mat, 0.004, skip='x-')
            k.weld((-36.07, y0, z0 + 0.05), (-36.07, y0, z0 + 1.95), 0.008, mat, (1, 0, 0))
        k.weld((-36.07, 0.1, z0), (-36.07, 6.1, z0), 0.008, mat, (1, 0, 0))
    for a in range(35):
        z = -17 + a
        k.grime = 0.6
        k.beam((-36.02, 0.0, z), (-36.02, 6.2, z), mat, h=0.11, w=0.14 if a % 3 == 0 else 0.09, t=0.014, up=(1, 0, 0), kind='T')
    for y in (0.35, 2.1, 4.2, 5.6):
        k.box((-36.1, y - 0.13, -17), (-35.94, y + 0.13, 17), mat, 0.01)
        k.box((-36.0, y - 0.03, -17), (-35.93, y + 0.03, 17), mat, 0.006)
    k.box((-36.6, 6.2, -17), (-35.9, 6.4, 17), mat, 0.015)
    for s in (-1, 1):                                                      # rubber seal where it meets the dock
        k.box((-36.1, 0, s * 16.86), (-35.92, 6.2, s * 17), 'rubber', 0.02)
    k.box((-36.1, 0, -17), (-35.92, 0.14, 17), 'rubber', 0.02)
    k.mark('hazard', (-35.93, 5.6, 0), 'x', 6, 0.24)
    for z in (-11, 11):
        k.mark('s_load', (-35.94, 2.1, z), 'x', 0.5, 0.24)
    for a in range(10):
        k.mark(f'run{a % 3}', (-36.07, r.uniform(3.2, 5.2), r.uniform(-16, 16)), 'x', 0.5, 1.6)
    ob = [k.build()]
    return ob + [corner(-1)]


def corner(s):
    """The short wall at quay level at either end."""
    k = Kit(f'corner{s}')
    for zs in (-1, 1):
        for a in range(2):
            with k.at(ry=math.pi / 2 * s):
                # facing the middle of the dock; local x runs along z
                x0 = (17 + a * 2.5) if zs > 0 else (-22 + a * 2.5)
                k.grime = 0.5
                panel(k, x0, x0 + 2.5, QUAY, 6.22, 36, 0.5)
                k.box((x0, 4.3, 36.4), (x0 + 2.5, 6.3, 36.5), 'rubber', 0)
                k.box((x0 + 0.005, 6.22, 35.965), (x0 + 2.495, 6.4, 37), 'conc_cope', 0.02)
    return k.build()


def head():
    """East end: the concrete head wall, with the culverts the dock fills through."""
    k = Kit('head'); r = k.rng
    with k.at(ry=math.pi / 2):                                             # local -z faces the dock, local x runs toward -z
        k.box((-17, -0.3, 36.25), (17, 6.3, 36.4), 'rubber', 0)
        culverts = (-11, 11)
        for a in range(11):
            x0, x1 = -17 + a * 34 / 11, -17 + (a + 1) * 34 / 11
            for y0, y1 in ((0, 1.55), (1.55, 3.1), (3.1, 4.65), (4.65, 6.2)):
                k.grime = r.uniform(0.35, 0.8)
                if y0 < 1.5 and any(x0 < c < x1 for c in culverts):
                    k.box((x0, 1.4, 36), (x1, 1.55, 36.3), 'conc_wall', 0.01); continue
                panel(k, x0, x1, y0, y1, 36)
            k.box((x0 + 0.005, 6.2, 35.965), (x1 - 0.005, 6.4, 37), 'conc_cope', 0.02)
            k.mark(f'run{r.randrange(3)}', (x0 + r.uniform(0.5, 2.6), 4.7, 36), '-z', 0.5, 2)
        for c in culverts:
            k.grime = 0.9
            a = min(range(11), key=lambda i: abs(-17 + (i + 0.5) * 34 / 11 - c)); x0, x1 = -17 + a * 34 / 11, -17 + (a + 1) * 34 / 11
            k.box((x0, 0, 36.18), (x1, 1.4, 36.2), 'rubber', 0)
            k.box((x0, 0, 35.98), (x0 + 0.16, 1.42, 36.2), 'steel', 0.01); k.box((x1 - 0.16, 0, 35.98), (x1, 1.42, 36.2), 'steel', 0.01); k.box((x0, 1.28, 35.98), (x1, 1.42, 36.2), 'steel', 0.01)
            x = x0 + 0.26
            while x < x1 - 0.2:
                k.cyl((x, 0, 36.05), (x, 1.3, 36.05), 0.024, 'rust', seg=10); x += 0.13
            for y in (0.4, 0.9):
                k.box((x0 + 0.1, y, 36.03), (x1 - 0.1, y + 0.05, 36.07), 'rust', 0.004)
        k.mark('dock4', (0, 4.1, 36), '-z', 8.4, 1.75)
        for x, m in ((-5.8, 's_hat'), (5.8, 's_load')):
            k.grime = 0.1; k.box((x - 0.3, 1.5, 35.975), (x + 0.3, 1.94, 36), 'paint_white', 0.004); k.mark(m, (x, 1.72, 35.975), '-z', 0.58, 0.42)
    return [k.build(), corner(1)]


def stairs(i):
    """Concrete stairs from the floor to the quay. 30 steps of 15 cm."""
    k = Kit(f'stairs{i}', i); r = k.rng
    with turned(k, i):
        for s in (1, -1):
            for n in range(30):
                x0, x1, y = s * (26 - n * 0.3), s * (26 - (n + 1) * 0.3), (n + 1) * 0.15
                k.grime = 0.45
                k.box((x0, max(0, y - 0.32), 14.83), (x1, y, 17.0), 'conc_floor' if n % 10 else 'conc_cope', 0.012, skip='y-')
                k.box((x0 - s * 0.004, y - 0.036, 14.86), (x0 + s * -0.055, y + 0.004, 16.97), 'paint_yellow', 0.004)
            # the stringer wall closes the side the lane sees
            k.grime = 0.55
            for a in range(3):
                xa, xb = s * (26 - a * 3), s * (23 - a * 3)
                ya, yb = a * 1.5, (a + 1) * 1.5
                o = [(xa, ya), (xb, yb), (xb, 0)] + ([(xa, 0)] if ya > 0 else [])
                k.convex([(x, y + 0.02, z) for x, y in o for z in (14.8, 14.9)], 'conc_wall', 0.008)
            lo, hi = sorted((s * 17, s * 15))
            k.box((lo, 0, 14.8), (hi, 4.28, 17), 'conc_wall', 0.014, skip='y-z+')
            k.box((lo - 0.01, 4.28, 14.78), (hi + 0.01, QUAY, 17.0), 'conc_cope', 0.02, skip='z+')
            k.mark('hazard', (s * 16, QUAY, 14.95), 'y', 1.9, 0.26)
            k.mark('run2', (s * 16.2, 3.3, 14.8), '-z', 0.6, 1.8)
            k.mark('arrow', (s * 20, 0.9, 14.8), '-z', 0.5, 0.5, turn=-s * 1.0)
            k.mark('s_edge', (s * 16, 1.75, 14.8), '-z', 0.6, 0.43)
    return k.build()


def build():
    for i in (0, 1):
        floor(i); side(i); stairs(i)
    gate(); head()


if __name__ == '__main__':
    build()
