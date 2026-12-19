"""The gantry crane across the dock. Players walk its maintenance bridge at y = 10; the lifting girder runs high above."""
import math

from kit import Kit, V

QUAY, BRIDGE = 4.5, 10.0
Y = 'paint_yellow'


def bridge():
    k = Kit('bridge'); r = k.rng
    n = 17
    # two edge girders with stiffeners, cross beams, chequer plate
    for s in (-1, 1):
        for a in range(n):
            z0, z1 = -17 + a * 2, -15 + a * 2
            k.grime = r.uniform(0.3, 0.7)
            k.beam((s * 1.38, 9.789, z0 + 0.002), (s * 1.38, 9.789, z1 - 0.002), Y, h=0.378, w=0.24, t=0.022, kind='I', bevel=0.004)
            for z in (z0 + 0.5, z0 + 1.5):
                k.box((s * 1.385, 9.625, z - 0.006), (s * 1.495, 9.975, z + 0.006), Y, 0.002); k.box((s * 1.375, 9.625, z - 0.006), (s * 1.265, 9.975, z + 0.006), Y, 0.002)
            if a:                                                           # bolted splice plates
                k.box((s * 1.39, 9.68, z0 - 0.16), (s * 1.41, 9.92, z0 + 0.16), Y, 0.004)
                for z in (-0.11, -0.04, 0.04, 0.11):
                    for y in (9.73, 9.87):
                        k.bolt((s * 1.41, y, z0 + z), (s, 0, 0), 0.013)
    for a in range(23):
        z = -16.6 + a * 1.51
        k.grime = 0.55
        k.beam((-1.26, 9.84, z), (1.26, 9.84, z), Y, h=0.2, w=0.1, t=0.012, kind='I', bevel=0.002)
    for a in range(n):
        for s in (-1, 1):
            k.grime = r.uniform(0.3, 0.8)
            z0 = -17 + a * 2
            k.box((s * 0.004, 9.982, z0 + 0.004), (s * 1.5, BRIDGE, z0 + 1.996), 'tread', 0.003)
            for x in (0.1, 0.75, 1.3):
                for z in (0.1, 1.9):
                    k.bolt((s * x, BRIDGE, z0 + z), (0, 1, 0), 0.009, h=0.003)
    for x, rad, m in ((0.55, 0.05, 'paint_grey'), (0.4, 0.03, 'paint_red'), (-0.5, 0.045, 'rubber')):
        k.cyl((x, 9.7, -17), (x, 9.7, 17), rad, m, seg=12)
    # kick plates either side of the gap in the middle
    for s in (-1, 1):
        for e in (-1, 1):
            for a in range(8):
                z0, z1 = e * (1 + a * 2), e * (3 + a * 2)
                k.grime = r.uniform(0.2, 0.6)
                k.box((s * 1.485, BRIDGE, z0 + e * 0.006), (s * 1.5, BRIDGE + 0.42, z1 - e * 0.006), Y, 0.004)
                k.box((s * 1.385, BRIDGE + 0.41, z0 + e * 0.004), (s * 1.5, BRIDGE + 0.45, z1 - e * 0.004), Y, 0.008)
                for z in (z0 + e * 0.35, z0 + e * 1.65):
                    k.convex([(s * 1.485, BRIDGE, z - 0.005), (s * 1.485, BRIDGE, z + 0.005), (s * 1.385, BRIDGE, z - 0.005), (s * 1.385, BRIDGE, z + 0.005), (s * 1.485, BRIDGE + 0.41, z - 0.005), (s * 1.485, BRIDGE + 0.41, z + 0.005), (s * 1.44, BRIDGE + 0.41, z - 0.005), (s * 1.44, BRIDGE + 0.41, z + 0.005)], Y, 0)
                if a % 2 == 0:
                    k.mark('hazard', (s * 1.5, BRIDGE + 0.2, (z0 + z1) / 2), 'x' if s > 0 else '-x', 2.0, 0.22, depth=0.03)
            k.mark('hazard', (s * 1.44, BRIDGE + 0.45, e * 5), 'y', 8, 0.1, turn=math.pi / 2, depth=0.03)
        k.mark('cap', (s * 1.4, 9.8, 0), 'x' if s > 0 else '-x', 2.2, 0.28, depth=0.14)
    # cabinet that gives a little cover, one each side
    for e in (-1, 1):
        with k.at(ry=0 if e > 0 else math.pi):
            k.grime = 0.35
            cabinet(k, 0.85, BRIDGE, 6, 0.9, 1.1, 1.4)
    return k.build()


def cabinet(k, x, y, z, w, h, d):
    """Electrical cabinet with two doors facing -x, louvres, a roof lip and cable glands."""
    m = 'paint_grey'
    k.box((x - w / 2 + 0.03, y, z - d / 2 + 0.03), (x + w / 2 - 0.03, y + 0.1, z + d / 2 - 0.03), 'steel_dark', 0.01)
    k.box((x - w / 2 + 0.02, y + 0.1, z - d / 2 + 0.01), (x + w / 2 - 0.01, y + h - 0.05, z + d / 2 - 0.01), m, 0.012)
    k.box((x - w / 2, y + h - 0.06, z - d / 2), (x + w / 2, y + h, z + d / 2), m, 0.014)
    for s in (-1, 1):
        z0, z1 = z + s * 0.012, z + s * (d / 2 - 0.05)
        k.box((x - w / 2, y + 0.14, min(z0, z1)), (x - w / 2 + 0.03, y + h - 0.09, max(z0, z1)), m, 0.008)
        for j in range(6):
            yy = y + 0.2 + j * 0.035
            k.box((x - w / 2 - 0.008, yy, z + s * 0.14), (x - w / 2 + 0.01, yy + 0.016, z + s * (d / 2 - 0.16)), m, 0.004)
        k.box((x - w / 2 - 0.02, y + 0.55, z + s * 0.05), (x - w / 2, y + 0.72, z + s * 0.085), 'steel_dark', 0.006)
        for yy in (0.24, 0.86):
            k.cyl((x - w / 2 - 0.004, y + yy, z + s * (d / 2 - 0.045)), (x - w / 2 - 0.004, y + yy + 0.07, z + s * (d / 2 - 0.045)), 0.011, 'steel', seg=8)
    k.mark('s_volt', (x - w / 2, y + 0.82, z + 0.36), '-x', 0.2, 0.23); k.mark('s_volt', (x + w / 2, y + 0.7, z), 'x', 0.26, 0.3)
    for j in range(4):
        zz = z - 0.3 + j * 0.2
        k.tube([(x + w / 2 - 0.02, y + 0.3, zz), (x + w / 2 + 0.05, y + 0.28, zz), (x + w / 2 + 0.06, y + 0.02, zz + 0.04)], 0.016, 'rubber', 8, bend=0.05)


def leg(k, x, z):
    """Box-section leg on a bogie, 0.7 square, quay to bridge."""
    r = k.rng
    k.grime = 0.5
    for s in (-1, 1):                                                      # bogie: side plates, two wheels on the rail
        k.convex([(x + a, y, z + s * b) for b in (0.27, 0.33) for a, y in ((-0.34, 4.62), (0.34, 4.62), (-0.34, 4.95), (0.34, 4.95), (-0.2, 5.25), (0.2, 5.25))], Y, 0.012)
    for a in (-0.17, 0.17):
        k.lathe((x + a, 4.66, z - 0.09), (0, 0, 1), [(0.12, 0), (0.185, 0), (0.185, 0.03), (0.155, 0.035), (0.155, 0.145), (0.185, 0.15), (0.185, 0.18), (0.12, 0.18)], 'steel', 28)
        k.cyl((x + a, 4.66, z - 0.35), (x + a, 4.66, z + 0.35), 0.045, 'steel_dark', seg=16, bevel=0.008)
    for s in (-1, 1):
        k.box((x + s * 0.35, 4.52, z - 0.06), (x + s * 0.3, 4.85, z + 0.06), 'rubber', 0.01)
    k.box((x - 0.35, 5.22, z - 0.35), (x + 0.35, 5.3, z + 0.35), Y, 0.01)
    k.box((x - 0.31, 5.3, z - 0.31), (x + 0.31, 9.5, z + 0.31), Y, 0.02)
    for y in (5.3, 7.4, 9.5):                                              # flanged joints
        k.box((x - 0.35, y - 0.025, z - 0.35), (x + 0.35, y + 0.025, z + 0.35), Y, 0.006)
        if y < 9:
            for j in range(4):
                o = -0.24 + j * 0.16
                for p, q in ((o, 0.33), (o, -0.33), (0.33, o), (-0.33, o)):
                    k.bolt((x + p, y + 0.025, z + q), (0, 1, 0), 0.013)
    k.box((x - 0.35, 9.52, z - 0.35), (x + 0.35, 9.6, z + 0.35), Y, 0.01)
    for sx, sz in ((1, 0), (-1, 0), (0, 1), (0, -1)):                      # stiffener ribs, flush with the flanges
        for o in (-0.15, 0.15):
            a = (x + sx * 0.31 + (o if sz else 0), 5.33, z + sz * 0.31 + (o if sx else 0)); b = (a[0] + sx * 0.035 + (0.012 if sz else 0), 9.46, a[2] + sz * 0.035 + (0.012 if sx else 0))
            k.box(a, b, Y, 0.003)
    k.box((x - 0.16, 5.9, z - 0.335), (x + 0.16, 6.35, z - 0.3), Y, 0.01)
    for a in (-0.13, 0.13):
        for y in (5.93, 6.32):
            k.bolt((x + a, y, z - 0.335), (0, 0, -1), 0.009)
    for a, n in ((0.31, 'x'), (-0.31, '-x')):
        k.mark('hazard', (x + a, 5.55, z), n, 0.62, 0.3)
    k.mark('hazard', (x, 5.55, z - 0.31), '-z', 0.62, 0.3); k.mark('hazard', (x, 5.55, z + 0.31), 'z', 0.62, 0.3)


def end(i):
    """One end of the crane at +z: legs, landing, stairs, and the machinery house out behind the wall."""
    k = Kit(f'crane{i}', i); r = k.rng
    with k.at(ry=math.pi * i):
        for x in (-1.1, 1.1):
            leg(k, x, 17.5)
        for a, b in (((-0.78, 7.5), (0.78, 9.4)), ((-0.78, 9.4), (0.78, 7.5))):
            for z in (17.42, 17.58):
                k.beam((a[0], a[1], z), (b[0], b[1], z), Y, h=0.09, w=0.07, t=0.01, kind='L', up=(0, 0, 1))
        k.box((-0.14, 8.31, 17.4), (0.14, 8.59, 17.6), Y, 0.006)
        k.mark('crane2', (0, 9.8, 17.0), '-z', 1.2, 0.2, depth=0.2)
        # landing
        for a in range(3):
            for b in range(2):
                k.grime = r.uniform(0.4, 0.8)
                x0, z0 = -1.5 + a * 1.5, 17 + b * 2.5
                k.box((x0 + 0.004, 9.982, z0 + 0.004), (x0 + 1.496, BRIDGE, z0 + 2.496), 'tread', 0.003)
        for z in (17.1, 19.5, 21.88):
            k.beam((-1.5, 9.789, z), (3, 9.789, z), Y, h=0.378, w=0.2, t=0.018, kind='I')
        for x in (-1.38, 0.75, 2.88):
            k.beam((x, 9.789, 17.2), (x, 9.789, 21.8), Y, h=0.378, w=0.2, t=0.018, kind='I')
        k.box((-1.5, BRIDGE, 21.9), (3, BRIDGE + 0.14, 21.96), Y, 0.005); k.box((-1.5, BRIDGE, 17.02), (-1.46, BRIDGE + 0.14, 21.9), Y, 0.005)
        k.mark('hazard', (0.75, BRIDGE, 17.2), 'y', 4.4, 0.25)
        stair(k)
        house(k, i)
    return k.build()


def stair(k):
    """Enclosed steel stair up from the quay: treads at the slope, clad sides because the space below is solid."""
    r = k.rng; x0, x1, n = 14.0, 3.0, 32
    rise, run = (BRIDGE - QUAY) / n, (x0 - x1) / n
    at = lambda x: QUAY + (x0 - x) / (x0 - x1) * (BRIDGE - QUAY)
    for j in range(n):
        y, xa = QUAY + (j + 1) * rise, x0 - j * run
        k.grime = r.uniform(0.4, 0.7)
        k.box((xa - run - 0.02, y - 0.035, 20.08), (xa, y, 21.92), 'tread', 0.004)
        k.box((xa - 0.035, y - 0.045, 20.08), (xa + 0.004, y + 0.003, 21.92), Y, 0.004)
        k.box((xa - run + 0.004, y - rise * 0.2, 20.1), (xa - run + 0.01, y + rise, 21.9), 'steel_dark', 0, skip='x-')
    for z in (20.0, 21.94):                                                # stringers
        k.prism([(-0.03, -0.3), (0.03, -0.3), (0.03, 0.09), (-0.03, 0.09)], (x0 + 0.12, QUAY + 0.1, z + 0.03), (x1, BRIDGE - 0.02, z + 0.03), Y, bevel=0.006)
    # cladding on the side the quay sees, in framed panels
    cuts = [14, 12.2, 10.4, 8.6, 6.8, 5.0, 3.0]
    for a, b in zip(cuts, cuts[1:]):
        k.grime = r.uniform(0.35, 0.7)
        ya, yb = at(a) - 0.3, at(b) - 0.3
        pts = [(b, QUAY + 0.06), (b, yb)] + ([(a, ya), (a, QUAY + 0.06)] if ya > QUAY + 0.1 else [(a - 0.45, QUAY + 0.06)])
        k.convex([(x, y, z) for x, y in pts for z in (20.03, 20.06)], 'paint_grey', 0.006)
        k.box((b - 0.035, QUAY, 20.0), (b + 0.035, yb, 20.06), Y, 0.006)
        x = b + 0.28
        while x < a - 0.2:
            top = at(x) - 0.42
            if top > QUAY + 0.35:
                k.box((x - 0.02, QUAY + 0.16, 20.015), (x + 0.02, top, 20.035), 'paint_grey', 0.006)
            x += 0.28
    k.box((3, QUAY, 20.0), (13.4, QUAY + 0.1, 20.06), Y, 0.006)
    k.box((3.0, QUAY, 20.03), (3.05, BRIDGE - 0.4, 21.95), 'paint_grey', 0.006)
    k.grime = 0.15; k.mark('s_hat', (4.0, 6.3, 20.03), '-z', 0.6, 0.43); k.mark('arrow', (12.6, QUAY, 19.5), 'y', 0.7, 0.7, turn=math.pi / 2)


def house(k, i):
    """Beyond the wall: the outer leg, machinery house, and the column that carries the lifting girder."""
    r = k.rng
    for x in (-2.1, 2.1):
        k.grime = 0.5
        k.box((x - 0.45, 4.4, 24.0), (x + 0.45, 14.9, 24.9), Y, 0.03)
        for y in (6.5, 9.4, 12.4):
            k.box((x - 0.5, y - 0.04, 23.95), (x + 0.5, y + 0.04, 24.95), Y, 0.01)
        k.box((x - 0.7, 4.2, 23.6), (x + 0.7, 4.9, 25.3), Y, 0.04)
    for y0, y1 in ((9.5, 12.3), (12.5, 14.8)):
        k.beam((-1.65, y0, 24.45), (1.65, y1, 24.45), Y, h=0.16, w=0.12, t=0.012, kind='L'); k.beam((-1.65, y1, 24.45), (1.65, y0, 24.45), Y, h=0.16, w=0.12, t=0.012, kind='L')
    # cabin
    k.box((-2.6, 9.4, 22.95), (2.6, 9.6, 27.4), Y, 0.02)
    k.grime = 0.45
    k.corrugated((2.5, 9.6, 23.05), (-1, 0, 0), (0, 1, 0), 5.0, 2.5, 'paint_white', pitch=0.2, depth=0.03, flat=0.07, slope=0.03)
    k.corrugated((-2.5, 9.6, 27.3), (1, 0, 0), (0, 1, 0), 5.0, 2.5, 'paint_white', pitch=0.2, depth=0.03, flat=0.07, slope=0.03)
    k.corrugated((-2.5, 9.6, 23.05), (0, 0, 1), (0, 1, 0), 4.25, 2.5, 'paint_white', pitch=0.2, depth=0.03, flat=0.07, slope=0.03)
    k.corrugated((2.5, 9.6, 27.3), (0, 0, -1), (0, 1, 0), 4.25, 2.5, 'paint_white', pitch=0.2, depth=0.03, flat=0.07, slope=0.03)
    k.box((-2.7, 12.1, 22.85), (2.7, 12.25, 27.5), Y, 0.03)
    for x0, x1 in ((-2.2, -0.9), (0.9, 2.2)):
        k.box((x0, 10.5, 22.98), (x1, 11.5, 23.03), 'steel_dark', 0.02); k.box((x0 + 0.07, 10.57, 22.96), (x1 - 0.07, 11.43, 23.0), 'glass', 0.01)
    k.box((-0.65, 10.2, 22.97), (0.65, 11.6, 23.04), Y, 0.02); k.mark('crane2', (0, 11.1, 22.97), '-z', 1.15, 0.2)
    for x in (-2.55, 2.55):
        k.cyl((x, 12.25, 23.0), (x, 13.2, 23.0), 0.03, 'steel', seg=8)
        k.box((x - 0.22, 13.15, 22.85), (x + 0.22, 13.45, 23.0), 'steel_dark', 0.02); k.box((x - 0.19, 13.18, 22.83), (x + 0.19, 13.42, 22.86), 'lamp', 0.005)


def girder():
    """The lifting girder: a box truss across the dock at y 15, its trolley, and the hook hoisted right up."""
    k = Kit('girder'); r = k.rng; y0, y1, x, n = 15.0, 16.6, 1.05, 22
    k.grime = 0.45
    for s in (-1, 1):
        for y in (y0 + 0.15, y1 - 0.12):
            for a in range(9):
                z = -27 + a * 6
                k.beam((s * x, y, z + 0.003), (s * x, y, z + 5.997), Y, h=0.3 if y < 16 else 0.24, w=0.24, t=0.02, kind='I')
        for a in range(n):
            z, zz = -26.4 + a * 2.4, -26.4 + (a + 1) * 2.4
            k.beam((s * x, y0 + 0.3, z), (s * x, y1 - 0.24, (z + zz) / 2), Y, h=0.11, w=0.11, t=0.012, kind='L'); k.beam((s * x, y1 - 0.24, (z + zz) / 2), (s * x, y0 + 0.3, zz), Y, h=0.11, w=0.11, t=0.012, kind='L')
            k.box((s * (x - 0.02), y0 + 0.28, z - 0.2), (s * (x + 0.02), y0 + 0.55, z + 0.2), Y, 0.004)
    for a in range(n + 1):
        z = -26.4 + a * 2.4
        k.beam((-x, y1 - 0.1, z), (x, y1 - 0.1, z), Y, h=0.12, w=0.1, t=0.01, kind='C')
        if a < n:
            k.beam((-x, y1 - 0.1, z), (x, y1 - 0.1, z + 2.4), Y, h=0.07, w=0.07, t=0.008, kind='L')
    for s in (-1, 1):
        k.box((s * 1.2, y0 + 0.5, -4), (s * 1.17, y1 - 0.35, 4), Y, 0.01); k.mark('cap', (s * 1.2, 15.87, 0), 'x' if s > 0 else '-x', 5.2, 0.62)
        for z in (-3.6, 3.6):
            k.box((s * 1.1, y0 + 0.5, z - 0.05), (s * 1.18, y1 - 0.35, z + 0.05), Y, 0.004)
    # trolley under the girder, over the gap but off to one side
    z = 8.5; k.grime = 0.4
    k.box((-1.25, 14.55, z - 1.1), (1.25, 14.75, z + 1.1), 'paint_red', 0.02)
    for sx in (-1, 1):
        for dz in (-0.8, 0.8):
            k.cyl((sx * 0.9, 14.93, z + dz), (sx * 1.02, 14.93, z + dz), 0.12, 'steel', seg=20, bevel=0.01); k.box((sx * 1.04, 14.7, z + dz - 0.12), (sx * 1.1, 15.05, z + dz + 0.12), 'paint_red', 0.01)
    k.cyl((-0.7, 14.3, z), (0.7, 14.3, z), 0.26, 'steel', seg=28, bevel=0.01)
    for j in range(14):
        k.lathe((-0.62 + j * 0.09, 14.3, z), (1, 0, 0), [(0.265, 0), (0.285, 0.02), (0.285, 0.06), (0.265, 0.08)], 'steel_dark', 24, caps=False)
    k.box((0.75, 14.05, z - 0.25), (1.2, 14.55, z + 0.25), 'paint_blue', 0.03)
    for dx in (-0.16, 0.16):
        for dz in (-0.1, 0.1):
            k.cyl((dx, 14.2, z + dz), (dx, 13.75, z + dz), 0.012, 'steel_dark', seg=6)
    k.convex([(a, b, z + c) for c in (-0.16, 0.16) for a, b in ((-0.2, 13.5), (0.2, 13.5), (-0.26, 13.65), (0.26, 13.65), (-0.2, 13.85), (0.2, 13.85))], Y, 0.03)
    hook = [(0, 13.5, z), (0, 13.32, z)] + [(math.sin(t) * 0.14 - 0.0, 13.14 + math.cos(t) * 0.14, z) for t in [0.3 + j * 0.42 for j in range(11)]]
    k.tube(hook, 0.042, 'steel_dark', 12)
    return k.build()


def build():
    bridge(); end(0); end(1); girder()
