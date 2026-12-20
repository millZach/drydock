"""The soldier's two ends: laced boots, and the helmet with its headset, straps, glasses and the scarf over the nose."""
import math

import numpy as np
from gear import bell, ellipse, fuse, lerp, loft
from kit import V
from mathutils import noise
from mathutils.bvhtree import BVHTree
from worn import deg, frame, lay, ramp


def boots(k, f, s):
    """Laced desert boots. f: the ankle. s: 1 right, -1 left."""
    k.grime = 0.62; cx = f.x + s * 0.002; bend = lambda z: cx + s * 0.012 * ramp(0.02, -0.12, z)                                  # feet turn out a little toward the toes
    # last: z, half width inside, half width outside, top height
    LAST = [(-0.156, 0.014, 0.016, 0.052), (-0.149, 0.028, 0.034, 0.060), (-0.134, 0.041, 0.046, 0.067), (-0.105, 0.049, 0.049, 0.074), (-0.070, 0.047, 0.047, 0.087), (-0.035, 0.042, 0.043, 0.106), (0.0, 0.039, 0.040, 0.125), (0.040, 0.037, 0.038, 0.128), (0.075, 0.034, 0.036, 0.118), (0.098, 0.022, 0.024, 0.100), (0.106, 0.008, 0.010, 0.085)]
    hull = []
    for a, b in zip(LAST, LAST[1:]):
        pts = []
        for z, i, o, t in (a, b):
            c, r = bend(z), 0.013; pts += [(c - s * (i - r), 0.036, z), (c + s * (o - r), 0.036, z), (c - s * (i - r) * 0.72, max(0.045, t - r), z), (c + s * (o - r) * 0.72, max(0.045, t - r), z), (c, max(0.046, t - r * 0.7), z)]
        hull.append(('hull', pts, 0.013))
    SHAFT = [(0.095, 0.026, 0.026, 0.036), (0.125, 0.029, 0.027, 0.038), (0.160, 0.034, 0.029, 0.037), (0.200, 0.039, 0.033, 0.040), (0.246, 0.043, 0.037, 0.044)]      # height, middle, half width, half depth
    hoop = [[(cx + x, y, z + e) for x, e in ellipse(rx, rz, 18, 2.2)] for y, z, rx, rz in SHAFT]; shaft = [('hull', p + q, 0.012) for p, q in zip(hoop, hoop[1:])]
    wrinkle = lambda p, n: 0.0013 * noise.noise(p * 60) + 0.0022 * bell(p.z + 0.072, 0.010) * math.sin(p.x * 40) * (p.y > 0.06) - 0.0022 * bell(p.z + 0.088, 0.006) * (p.y > 0.055) - 0.0020 * bell(p.y - 0.150 - (p.z - 0.04) * 0.25, 0.006) * (p.z > 0.02)
    made = fuse(k, hull + shaft, 'boot', 0.0036, 7, wrinkle); tree = BVHTree.FromPolygons(*made)
    y, z, rx, rz = SHAFT[-1]; k.tube([(cx + x, y + 0.004, z + e) for x, e in ellipse(rx + 0.0115, rz + 0.0115, 36, 2.2)] + [(cx + rx + 0.0115, y + 0.004, z)], 0.0052, 'boot', 10, caps=False)         # padded cuff, the trousers go inside
    def face(x, t, h):                                                   # the front, from the instep (t = 0) up to the cuff (1)
        o = V((0, 0.045, -0.050)).lerp(V((0, 0.075, 0.030)), t).lerp(V((0, 0.075, 0.030)).lerp(V((0, 0.240, 0.042)), t), t); d = V((0, 0.85 * (1 - t) ** 1.5, -0.53 - 0.47 * t)).normalized(); o.x = bend(o.z) + x
        hit = tree.ray_cast(o, d, 0.12)[0]; return (hit if hit else o + d * 0.045) + d * h
    edge = [(-0.178, 0.0), (-0.170, 0.034), (-0.146, 0.0515), (-0.105, 0.0560), (-0.065, 0.0530), (-0.020, 0.0480), (0.030, 0.0455), (0.075, 0.0435), (0.102, 0.031), (0.113, 0.0)]; inner = [(-0.170, -0.029), (-0.146, -0.0455), (-0.105, -0.0545), (-0.065, -0.0515), (-0.020, -0.0455), (0.030, -0.0435), (0.075, -0.0415), (0.102, -0.029)]
    ring = [V((bend(z) + s * x, z)) for z, x in edge + inner[::-1]]; mid = sum(ring, V((0, 0))) / len(ring); fine = []              # rounded outline of the sole
    for i in range(len(ring)):
        p0, p1, p2, p3 = (ring[(i + j) % len(ring)] for j in (-1, 0, 1, 2)); fine += [0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3) for t in (0, 0.25, 0.5, 0.75)]
    area = sum(a.x * b.y - b.x * a.y for a, b in zip(fine, fine[1:] + fine[:1])); fine = fine[::-1] if area > 0 else fine
    grow = lambda g, y: [V((mid.x + (p.x - mid.x) * g, y + 0.012 * ramp(-0.12, -0.17, p.y), mid.y + (p.y - mid.y) * g)) for p in fine]
    loft(k, [grow(0.02, 0.010), grow(0.90, 0.010), grow(0.97, 0.012), grow(1.0, 0.018), grow(1.0, 0.0335), grow(0.985, 0.0375), grow(0.80, 0.0395)], lambda j, i: 'rubber_gear')
    for i in range(13):                                                  # lugs
        z = -0.150 + i * 0.0195
        if not 0.028 < z < 0.045:
            w, c, lift = 0.043 * (1 - ramp(0.07, 0.11, z)) * (1 - 0.5 * ramp(-0.12, -0.16, z)), bend(z), 0.012 * ramp(-0.12, -0.17, z)
            for a, b in ((-1, -0.12), (0.12, 1)):
                k.box((c + a * w, lift, z - 0.0065), (c + b * w, 0.013 + lift, z + 0.0065), 'rubber_gear', 0.002)
    lay(k, face, (-0.0135, 0.0135), (0.03, 1.0), 0.0012, 'knit', (10, 40), 0.2)
    for x in (-1, 1):                                                    # the two flaps the laces pull together
        lay(k, face, (x * 0.0125, x * 0.0285), (0.05, 1.0), 0.0030, 'boot', (12, 44), 0.14, lambda u, v: -0.0007 * (bell(u - 0.14, 0.05) + bell(u - 0.86, 0.05)))
    rows = [0.10 + 0.80 * i / 8 for i in range(9)]
    for i, t in enumerate(rows):
        for x in (-1, 1):
            k.cyl(face(x * 0.0185, t, 0.0012), face(x * 0.0185, t, 0.0042), 0.0031, 'anodized', seg=10, bevel=0.0006)
            if i:
                k.tube([face(-x * 0.0185, rows[i - 1], 0.0046), face(-x * 0.0100, rows[i - 1] + 0.022, 0.0062), face(0, (t + rows[i - 1]) / 2, 0.0058 + 0.0012 * x), face(x * 0.0100, t - 0.022, 0.0062), face(x * 0.0185, t, 0.0046)], 0.00175, 'strap', 6, bend=0.006)
    k.tube([face(-0.0185, rows[0], 0.0046), face(-0.008, rows[0], 0.0055), face(0.008, rows[0], 0.0055), face(0.0185, rows[0], 0.0046)], 0.00175, 'strap', 6, bend=0.004)


AXIS = lambda y: V((0, y, 0.004 - 0.030 * ramp(1.52, 1.60, y)))             # middle of the neck and head, for measuring outward
WAY = lambda a: V((math.sin(a), 0, -math.cos(a)))


def scarf(k, skin):
    """Pulled tight over the nose and chin, gathered round the neck."""
    A, R, low = 96, 44, 1.462; rim = lambda a: 1.628 - 0.020 * ramp(0.15, 0.9, abs(a)) + 0.010 * ramp(1.3, 2.2, abs(a))
    ang = [-math.pi + 2 * math.pi * i / A for i in range(A)]; ys = [[low + (rim(a) - low) * j / R for a in ang] for j in range(R + 1)]; rad = np.array([[min(skin(a, y), 0.069 + 0.07 * ramp(1.515, 1.575, y)) for a, y in zip(ang, row)] for row in ys]); tight = rad.copy()
    for _ in range(26):                                                  # cloth bridges hollows: smooth, but never inside the skin
        s = (np.roll(tight, 1, 1) + np.roll(tight, -1, 1)) / 2; s[1:-1] = (s[1:-1] + (tight[2:] + tight[:-2]) / 2) / 2; tight = np.maximum(rad, s)
    rings = []
    for j, row in enumerate(ys):
        t = j / R; neck = ramp(0.75, 0.25, t); ring = []
        for i, (a, y) in enumerate(zip(ang, row)):
            fold = neck * (0.0052 * math.sin(y * 330 + 1.6 * math.sin(a * 2 + 0.6) + 2.2 * noise.noise(V((math.sin(a) * 1.4, y * 9, math.cos(a) * 1.4)))) + 0.005) + (1 - neck) * 0.0016 * noise.noise(V((a * 2.1, y * 46, 5)))
            ring.append(AXIS(y) + WAY(a) * (tight[j, i] + 0.0030 + fold + 0.012 * neck * ramp(0.12, 0.0, t)))
        rings.append(ring)
    inside = [p + (V((0, p.y, 0)) - p).normalized() * 0.0035 - V((0, 0.004, 0)) for p in rings[-1]]; rings.append(inside)
    out = (rings[9][1] - rings[9][0]).cross(rings[10][0] - rings[9][0]).dot(WAY(ang[0])); loft(k, rings if out > 0 else [r[::-1] for r in rings], lambda j, i: 'knit')


C, RX, RY, RZ = V((0, 1.676, 0.008)), 0.1190, 0.1330, 0.1400
CUT = [(0, 1.693), (30, 1.693), (55, 1.700), (74, 1.716), (100, 1.718), (116, 1.702), (130, 1.668), (146, 1.646), (180, 1.640)]          # height of the rim: high over the ears, low at the neck


def shell(u, v, o=0.0):
    """The helmet. u: angle from the brow toward the right ear. v: 0 at the rim, 1 at the crown."""
    a = (u + math.pi) % (2 * math.pi) - math.pi; e0 = math.asin(max(-0.9, min(0.9, (lerp(abs(math.degrees(a)), CUT)[0] - C.y) / RY))); e = e0 + (math.pi / 2 - e0) * v; ca, sa, ce = math.cos(a), math.sin(a), math.cos(e); p = 2 / 2.25
    flare = 0.004 * ramp(0.10, 0.0, v); return C + V((math.copysign(abs(sa) ** p, sa) * ce * (RX + o + flare), math.sin(e) * (RY + o), -math.copysign(abs(ca) ** p, ca) * ce * (RZ + o + flare)))


def helmet(k):
    n, m, tau = 96, 30, 2 * math.pi
    k.sheet([[shell(-tau * i / n, (j / m) ** 1.15) for i in range(n + 1)] for j in range(m + 1)], 'helmet'); k.sheet([[shell(tau * i / n, j / 5 * 0.5, -0.0095) for i in range(n + 1)] for j in range(6)], 'cloth_dark'); k.tube([shell(tau * i / n, 0.0, -0.0045) for i in range(n + 1)], 0.0056, 'rubber_gear', 8, caps=False)
    pad = lambda u0, u1, v0, v1, mat='strap', h=0.0020, o=0.0: lay(k, lambda u, v, t: shell(u, v, t + o), (deg(u0), deg(u1)), (v0, v1), h, mat, (20, 14), 0.08)
    for s in (-1, 1):                                                    # hook-and-loop fields, the team colour on them
        pad(s * 34, s * 62, 0.30, 0.66); pad(s * 112, s * 142, 0.34, 0.66); pad(s * 37, s * 59, 0.36, 0.60, 'signal', 0.0016, 0.0016)
    pad(-24, 24, 0.50, 0.78); pad(158, 202, 0.28, 0.62); pad(162, 198, 0.34, 0.56, 'signal', 0.0016, 0.0016)
    with frame(k, shell(0, 0.22), shell(0, 0.22, 1) - shell(0, 0.22)):   # mount on the brow
        k.convex([(x, y, z) for x, y in ((-0.024, 0.026), (0.024, 0.026), (0.029, 0.0), (0.019, -0.028), (-0.019, -0.028), (-0.029, 0.0)) for z in (0.002, -0.0065)], 'polymer', 0.0016); k.box((-0.0125, -0.016, -0.0105), (0.0125, 0.015, -0.005), 'steel_dark_gear', 0.0015); k.box((-0.0075, -0.011, -0.0112), (0.0075, 0.010, -0.0085), 'bore', 0.0004)
        for x, y in ((-0.018, 0.018), (0.018, 0.018), (0.0, -0.023)):
            k.cyl((x, y, -0.006), (x, y, -0.0085), 0.0035, 'steel_gear', seg=10, bevel=0.0006)
    for s in (-1, 1):                                                    # rails over the ears, and bolts
        rail = [shell(deg(s * a), 0.12, 0.0035) for a in range(52, 137, 6)]; k.tube(rail, 0.0052, 'polymer', 8); k.tube([p + V((-s * 0.0012, 0.012, 0)) for p in rail], 0.0040, 'polymer', 8)
        for a in range(58, 134, 11):
            p = shell(deg(s * a), 0.155, 0.004); k.box(tuple(p - V((0.004, 0.011, 0.0035))), tuple(p + V((0.004, 0.009, 0.0035))), 'polymer', 0.0012)
        for a, w in ((47, 0.30), (141, 0.26), (95, 0.42)):
            p = shell(deg(s * a), w); d = (shell(deg(s * a), w, 1) - p).normalized(); k.cyl(p - d * 0.001, p + d * 0.0026, 0.0052, 'steel_dark_gear', seg=14, bevel=0.0009)
    k.tube([shell(deg(-104), 0.10, 0.010), shell(deg(-124), 0.2, 0.008), shell(deg(-150), 0.22, 0.008), shell(deg(-168), 0.16, 0.012)], 0.0026, 'rubber_gear', 8, bend=0.02)
    with frame(k, shell(math.pi, 0.07, 0.001), shell(math.pi, 0.10, 1) - shell(math.pi, 0.10)):
        k.box((-0.036, -0.016, -0.020), (0.036, 0.026, 0.0), 'kit', 0.006); k.box((-0.010, -0.018, -0.0225), (0.010, 0.030, -0.019), 'strap', 0.001)


def headset(k, s):
    e = V((s * 0.0905, 1.640, 0.010)); cup = lambda g, x: [V((e.x + s * x, e.y + b * 0.039 * g, e.z + a * 0.031 * g)) for a, b in ellipse(1, 1, 40, 2.9)][::-1 if s > 0 else 1]
    loft(k, [cup(0.98, -0.010), cup(1.06, -0.002), cup(1.06, 0.006), cup(0.97, 0.010)], lambda j, i: 'rubber_gear'); loft(k, [cup(0.90, 0.008), cup(1.0, 0.012), cup(1.0, 0.020), cup(0.95, 0.0265), cup(0.82, 0.0305), cup(0.50, 0.0325), cup(0.10, 0.0328)], lambda j, i: 'headset', cap=True)
    k.box((e.x + s * 0.028, e.y - 0.014, e.z - 0.010), (e.x + s * 0.0345, e.y + 0.016, e.z + 0.010), 'polymer', 0.002); k.tube([(e.x + s * 0.026, e.y + 0.030, e.z + 0.006), (e.x + s * 0.030, e.y + 0.052, e.z + 0.010), shell(deg(s * 98), 0.14, 0.008)], 0.0036, 'steel_dark_gear', 8, bend=0.012)


def straps(k, skin, s):
    """From the rim in front of and behind the ear down to the chin, kept on the skin or the scarf."""
    for path in ([shell(deg(s * 62), 0.02, -0.003), (s * 0.0800, 1.655, -0.052), (s * 0.0740, 1.590, -0.052), (s * 0.048, 1.545, -0.083), (s * 0.016, 1.532, -0.101)], [shell(deg(s * 128), 0.02, -0.003), (s * 0.0840, 1.590, 0.018), (s * 0.0750, 1.584, -0.044)]):
        path = [V(p) for p in path]; pts = [a.lerp(b, i / 6) for a, b in zip(path, path[1:]) for i in range(6)] + [path[-1]]; fit = []
        for p in pts:
            o = AXIS(p.y); a = math.atan2(p.x, -(p.z - o.z)); least = skin(a, p.y) + 0.0085; fit.append(p if (p - o).length > least else o + WAY(a) * least)
        for i in range(2, len(fit) - 1):
            fit[i] = (fit[i - 1] + fit[i] * 2 + fit[i + 1]) / 4
        k.tube(fit, 0.0046, 'strap', 8)


def glasses(k):
    g = lambda a, y, o=0.0: V((math.sin(a) * (0.0800 + o), y, 0.001 - math.cos(a) * (0.1130 + o) + 0.010 * (1 - math.cos(a)) + 0.03 * max(0, 1.652 - y)))
    lo, hi = (lambda a: 1.6225 + 0.0135 * bell(a, 0.16) + 0.006 * ramp(0.5, 1.05, abs(a))), (lambda a: 1.6735 - 0.005 * ramp(0.6, 1.1, abs(a))); edge = [-1.08 + 2.16 * i / 40 for i in range(41)]; lens = lambda o: [[g(a, lo(a) + (hi(a) - lo(a)) * j / 10, o) for a in edge] for j in range(11)]
    k.sheet([r[::-1] for r in lens(0.0)], 'visor'); k.sheet(lens(-0.0022), 'visor'); k.tube([g(a, hi(a), 0.0004) for a in edge], 0.0030, 'polymer', 8); k.tube([g(a, lo(a)) for a in edge], 0.0011, 'polymer', 6)
    for s in (-1, 1):
        k.tube([g(s * 1.08, 1.668), V((s * 0.0845, 1.664, -0.030)), V((s * 0.0865, 1.660, 0.006))], 0.0026, 'polymer', 8); k.tube([g(s * 1.08, lo(1.08)), g(s * 1.08, hi(1.08))], 0.0024, 'polymer', 6)


def head(k, Z, skull, neck):
    """Everything on the head. The face and the eyes come from the body itself."""
    face = BVHTree.FromPolygons(Z['head.v'].tolist(), Z['head.q'].tolist())
    def skin(a, y):
        o, r = AXIS(y), WAY(a); hit = face.ray_cast(o + r * 0.22, -r, 0.22)[0]; return (hit - o).length if hit else 0.06
    k.grime = 0.35; k.bind = neck; scarf(k, skin); k.bind = skull; helmet(k); glasses(k)
    for s in (-1, 1):
        headset(k, s); straps(k, skin, s)
    c = V((0, 1.5385, -0.104)); fuse(k, [('hull', [c + V(p) for p in ((-0.018, 0.005, 0.006), (0.018, 0.005, 0.006), (0, 0.012, -0.004), (0, -0.008, 0.006))], 0.0055)], 'rubber_gear', 0.0030, 4)
    boom = [V((-0.118, 1.618, -0.010)), V((-0.104, 1.592, -0.050)), V((-0.066, 1.574, -0.104)), V((-0.030, 1.574, -0.128))]; k.tube(boom, 0.0027, 'rubber_gear', 8, bend=0.03); k.prism(ellipse(0.0062, 0.0062, 14), boom[-1] - V((0.006, 0, -0.002)), boom[-1] + V((0.014, 0, -0.003)), 'rubber_gear', bevel=0.002)
