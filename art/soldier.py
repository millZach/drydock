"""The player as others see them: 1.82 m, high-cut helmet, goggles, plate carrier, knee pads, orange bands so you can
pick them out of the dock. One skinned mesh. Bones are flat (none has a parent) and unrotated at rest; client/soldier.js
places them. Facing -z, feet at y = 0. The head fills the sphere that counts as a head shot (shared/hit.js)."""
import math

import bpy
import gear
import rifle
from gear import ellipse, fuse, folds, hand
from kit import Kit, V
from mathutils import Matrix

ARM = V((0.55, -0.835, 0)).normalized()
J = {
    'hips': V((0, 0.96, 0)), 'spine': V((0, 1.08, 0.01)), 'chest': V((0, 1.24, 0.01)), 'head': V((0, 1.56, 0)),
    'armR': V((0.185, 1.43, 0.02)), 'thighR': V((0.10, 0.92, 0)), 'shinR': V((0.11, 0.50, -0.01)), 'footR': V((0.115, 0.09, 0.02)),
}
J['foreR'] = J['armR'] + ARM * 0.29; J['handR'] = J['foreR'] + ARM * 0.26
for n in ('arm', 'fore', 'hand', 'thigh', 'shin', 'foot'):
    J[n + 'L'] = V((-J[n + 'R'].x, J[n + 'R'].y, J[n + 'R'].z))
BONES = list(J); I = {n: i for i, n in enumerate(BONES)}


def ramp(a, b, v):
    t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t)


def to(a, b=None, f=None):
    """Follow bone a, or slide from a to b as f(p) goes 0 to 1."""
    return (lambda p: (I[a], I[b or a], f(p) if f else 0.0))


def trunk(p):
    if p.y < 1.14:
        return I['hips'], I['spine'], ramp(0.98, 1.12, p.y)
    if p.y < 1.42:
        return I['spine'], I['chest'], ramp(1.15, 1.30, p.y)
    return I['chest'], I['head'], ramp(1.50, 1.58, p.y)


def limb(side, up, low, root, reach=0.055):
    u, l, r = I[up + side], I[low + side], I[root]; a, b = J[up + side], J[low + side]; d = (b - a).normalized()
    def f(p):
        t = (p - b).dot(d)
        return (u, l, ramp(-reach, reach, t)) if t > -reach * 1.5 else (u, r, 1 - ramp(-0.03, 0.10, (p - a).dot(d)))
    return f


def trousers(p):
    return limb('R' if p.x > 0 else 'L', 'thigh', 'shin', 'hips', 0.06)(p)


def build():
    gear.KEEP = 0.22
    k = Kit('soldier'); k.grime = 0.35
    # ---- jacket and trousers
    k.bind = trunk
    fuse(k, [((-0.095, 1.395, 0.012), (0.095, 1.395, 0.012), 0.118, 0.118), ((-0.065, 1.20, 0.005), (0.065, 1.20, 0.005), 0.118, 0.118), ((-0.07, 1.02, 0.0), (0.07, 1.02, 0.0), 0.122, 0.122),
             ((-0.12, 1.462, 0.022), (0.12, 1.462, 0.022), 0.060, 0.060), ((0, 1.46, 0.02), (0, 1.565, 0.008), 0.064, 0.060)], 'cloth', 0.011, 5, folds(0.07, 0.008, 1.0, (1, 1.8, 1)))
    k.bind = trousers
    legs = [((-0.07, 0.955, 0.004), (0.07, 0.955, 0.004), 0.118, 0.118)]
    for s in (-1, 1):
        j = lambda n: J[n + ('R' if s > 0 else 'L')]
        legs += [(j('thigh') + V((-s * 0.012, 0.0, 0.006)), j('shin') + V((0, 0.02, 0.004)), 0.096, 0.070), (j('shin') + V((0, 0.02, 0.004)), j('foot') + V((0, 0.13, 0.002)), 0.070, 0.060), (j('shin') + V((0, -0.06, 0.022)), j('shin') + V((0, -0.17, 0.02)), 0.058, 0.054)]
        legs.append((j('foot') + V((0, 0.135, 0.002)), j('foot') + V((0, 0.17, 0.002)), 0.066, 0.064))                # bloused over the boot
    fuse(k, legs, 'cloth', 0.0105, 4, folds(0.062, 0.0085, 4.0, (1, 1.7, 1)))
    for s, side in ((-1, 'L'), (1, 'R')):
        j = lambda n: J[n + side]
        k.bind = limb(side, 'arm', 'fore', 'chest')
        fuse(k, [(j('arm') + V((-s * 0.02, 0.012, 0)), j('fore'), 0.071, 0.054), (j('fore'), j('hand') - V((s * ARM.x, ARM.y, 0)) * 0.045, 0.054, 0.042)], 'cloth', 0.0085, 4, folds(0.05, 0.0075, 7.0 + s, (1.4, 1.4, 1)))
        d = V((s * ARM.x, ARM.y, 0)); a = j('arm') + d * 0.135
        k.bind = to('arm' + side)
        k.prism(ellipse(0.0685, 0.0685, 28), a, a + d * 0.055, 'signal', bevel=0.003)
        k.prism(ellipse(0.0705, 0.0705, 28), a + d * 0.052, a + d * 0.058, 'webbing', bevel=0.001)
        # elbow pad
        k.bind = to('arm' + side, 'fore' + side, lambda p: 0.55)
        fuse(k, [('hull', [j('fore') + V((s * 0.012, 0.0, 0.040)) + d * 0.045, j('fore') + V((s * 0.012, 0.0, 0.040)) - d * 0.045, j('fore') + V((s * 0.04, 0.02, 0.022)), j('fore') + V((-s * 0.02, -0.03, 0.026))], 0.018)], 'polymer', 0.006, 3)
        # glove, at rest unrotated: fingers forward
        k.bind = to('hand' + side)
        with k.at(*j('hand')):
            if s > 0:
                hand(k, [(0.35, 0.55, 0.35), (0.95, 1.25, 0.75), (1.0, 1.25, 0.75), (1.05, 1.2, 0.7)], [(-0.75, 0.25, -0.75), (-0.80, -0.05, -0.60), (-0.62, -0.15, -0.80)], coarse=True)
            else:
                with k.mirror('x'):
                    hand(k, [(0.75, 0.75, 0.45), (0.80, 0.78, 0.45), (0.85, 0.78, 0.45), (0.90, 0.75, 0.45)], [(-0.62, 0.62, -0.50), (-0.80, 0.40, -0.45), (-0.90, 0.1, -0.42)], (0.12, 0.03, -0.05, -0.14), coarse=True)
        k.grime = 0.35
        # boots
        f = j('foot'); x = f.x
        k.bind = to('foot' + side, 'shin' + side, lambda p: ramp(0.11, 0.19, p.y)); k.grime = 0.6
        fuse(k, [((x, 0.062, 0.062), (x, 0.052, -0.135), 0.043, 0.040), ((x - s * 0.008, 0.055, -0.07), (x + s * 0.016, 0.05, -0.09), 0.042, 0.038), ((x, 0.085, 0.045), (x, 0.115, -0.02), 0.047, 0.044), ((x, 0.10, 0.030), (x, 0.25, 0.018), 0.052, 0.056)], 'leather', 0.0065, 4)
        out = [(0.0, -0.107), (0.026, -0.101), (0.037, -0.080), (0.036, -0.040), (0.031, 0.0), (0.038, 0.050), (0.045, 0.088), (0.042, 0.125), (0.028, 0.158), (0.008, 0.172), (-0.014, 0.170), (-0.030, 0.150), (-0.038, 0.115), (-0.038, 0.070), (-0.031, 0.020), (-0.030, -0.030), (-0.035, -0.080), (-0.024, -0.101)]
        shape = lambda g: [(x + s * a * g, b * (0.5 + g / 2)) for a, b in out][::s]
        heel = [(x + a, b) for a, b in ((-0.035, -0.101), (0.035, -0.101), (0.037, -0.035), (-0.032, -0.035))]
        k.prism(shape(1.0), (0, 0.008, 0), (0, 0.022, 0), 'rubber_gear', (0, 0, -1), 0.003); k.prism(shape(1.05), (0, 0.020, 0), (0, 0.027, 0), 'rubber_gear', (0, 0, -1), 0.002)
        k.prism(heel, (0, 0, 0), (0, 0.012, 0), 'rubber_gear', (0, 0, -1), 0.004)
        for i in range(7):                                                 # tread
            k.box((x - 0.030, 0, -0.030 - i * 0.018), (x + 0.032, 0.010, -0.018 - i * 0.018), 'rubber_gear', 0.002)
        for i in range(6):
            k.tube([(x - 0.022, 0.118 + i * 0.02, -0.040 + i * 0.004), (x + 0.022, 0.118 + i * 0.02, -0.040 + i * 0.004)], 0.0035, 'webbing', 6)
        k.grime = 0.4
        # knee pads
        q = j('shin'); k.bind = to('thigh' + side, 'shin' + side, lambda p: 0.5)
        fuse(k, [('hull', [q + V((a, b, -0.060 - 0.012 * (abs(b) < 0.03))) for a in (-0.034, 0.034) for b in (-0.065, 0.0, 0.06)], 0.016), (q + V((0, -0.025, -0.072)), q + V((0, 0.03, -0.072)), 0.022, 0.022)], 'polymer', 0.006, 3)
        for b, r in ((-0.05, 0.0725), (0.045, 0.0785)):
            k.prism(ellipse(r, r, 24), q + V((0, b - 0.011, 0.004)), q + V((0, b + 0.011, 0.004)), 'webbing', bevel=0.002)

    # ---- belt
    k.bind = to('hips'); up = (0, 0, -1)
    k.prism(ellipse(0.196, 0.133, 40, 2.3), (0, 0.985, 0), (0, 1.032, 0), 'webbing', up, 0.003)
    k.box((-0.028, 0.984, -0.142), (0.028, 1.034, -0.130), 'polymer', 0.004)
    for x, z, w, h, d in ((-0.20, 0.0, 0.05, 0.115, 0.10), (-0.155, 0.095, 0.085, 0.12, 0.055), (0.145, 0.105, 0.10, 0.13, 0.06)):
        k.box((x - w / 2, 1.025 - h, z - d / 2), (x + w / 2, 1.03, z + d / 2), 'cordura', 0.012); k.box((x - w / 2 - 0.003, 0.99, z - d / 2 - 0.003), (x + w / 2 + 0.003, 1.036, z + d / 2 + 0.003), 'cordura', 0.010)
    k.bind = to('thighR')                                                  # holster
    k.box((0.185, 0.70, -0.055), (0.222, 0.885, 0.035), 'polymer', 0.010); k.box((0.190, 0.86, -0.02), (0.218, 0.935, 0.045), 'polymer', 0.008); k.box((0.178, 0.80, -0.05), (0.19, 0.98, -0.02), 'webbing', 0.003)
    for y in (0.735, 0.83):
        k.prism(ellipse(0.097, 0.097, 28), (0.103, y, 0.004), (0.103, y + 0.026, 0.004), 'webbing', up, 0.002)

    # ---- plate carrier: plates, cummerbund, straps, pouches, pack
    k.bind = to('chest', 'spine', lambda p: 0.35 * ramp(1.2, 1.08, p.y))
    slab = lambda z, y0, y1, w, r: ('hull', [(x * w, y, z) for x in (-1, 1) for y in (y0, y1 - 0.06)] + [(x * w * 0.66, y1, z) for x in (-1, 1)], r)
    fuse(k, [slab(-0.112, 1.13, 1.405, 0.118, 0.023)], 'cordura', 0.007, 3); fuse(k, [slab(0.128, 1.13, 1.43, 0.118, 0.022)], 'cordura', 0.007, 3)
    k.prism(ellipse(0.188, 0.137, 44, 2.4), (0, 1.12, 0.005), (0, 1.235, 0.005), 'cordura', up, 0.006)
    for y in (1.135, 1.165, 1.195, 1.225):                                 # rows of webbing to hang things from
        k.box((-0.122, y - 0.0105, -0.1385), (0.122, y + 0.0105, -0.1335), 'webbing', 0.0012)
    for s in (-1, 1):
        fuse(k, [('hull', [(s * 0.082, 1.40, -0.112), (s * 0.118, 1.39, -0.108), (s * 0.085, 1.505, -0.045), (s * 0.122, 1.495, -0.045)], 0.011), ('hull', [(s * 0.085, 1.505, -0.045), (s * 0.122, 1.495, -0.045), (s * 0.085, 1.515, 0.055), (s * 0.122, 1.505, 0.055)], 0.011), ('hull', [(s * 0.085, 1.515, 0.055), (s * 0.122, 1.505, 0.055), (s * 0.08, 1.41, 0.135), (s * 0.118, 1.40, 0.135)], 0.011)], 'cordura', 0.0065, 3)
        k.box((s * 0.084, 1.385, -0.142), (s * 0.118, 1.408, -0.130), 'polymer', 0.003)
    for x in (-0.082, 0.0, 0.082):                                         # rifle magazines
        k.box((x - 0.036, 1.115, -0.178), (x + 0.036, 1.235, -0.137), 'cordura', 0.008); k.box((x - 0.030, 1.225, -0.172), (x + 0.030, 1.262, -0.143), 'mag_steel', 0.003)
        k.box((x - 0.0375, 1.205, -0.181), (x + 0.0375, 1.222, -0.135), 'webbing', 0.003); k.box((x - 0.010, 1.150, -0.1815), (x + 0.010, 1.215, -0.1775), 'webbing', 0.0015)
    k.box((-0.052, 1.315, -0.1395), (0.052, 1.360, -0.134), 'webbing', 0.002); k.box((-0.048, 1.319, -0.142), (0.048, 1.356, -0.1385), 'signal', 0.0015)
    k.box((-0.125, 1.275, -0.168), (-0.072, 1.385, -0.132), 'cordura', 0.007); k.box((-0.120, 1.375, -0.162), (-0.077, 1.425, -0.136), 'polymer', 0.005)        # radio
    k.tube([(-0.112, 1.42, -0.15), (-0.118, 1.50, -0.135), (-0.150, 1.60, -0.06), (-0.165, 1.66, 0.02)], 0.0035, 'rubber_gear', 8, bend=0.05)
    k.tube([(-0.09, 1.42, -0.15), (-0.06, 1.46, -0.115), (-0.075, 1.53, -0.06), (-0.098, 1.60, -0.005)], 0.0028, 'rubber_gear', 8, bend=0.03)
    fuse(k, [('hull', [(x, y, z) for x in (-0.085, 0.085) for y, z in ((1.16, 0.175), (1.40, 0.17), (1.17, 0.215), (1.37, 0.205))], 0.026)], 'cordura', 0.009, 4, folds(0.06, 0.004, 9.0))
    k.box((-0.080, 1.17, 0.232), (0.080, 1.285, 0.262), 'cordura', 0.012); k.box((-0.083, 1.262, 0.225), (0.083, 1.295, 0.266), 'cordura', 0.010); k.box((-0.045, 1.335, 0.226), (0.045, 1.375, 0.234), 'signal', 0.002)
    for x in (-0.055, 0.055):
        k.box((x - 0.010, 1.135, 0.225), (x + 0.010, 1.42, 0.2375), 'webbing', 0.002)
    k.prism(ellipse(0.042, 0.042, 24), (-0.125, 1.118, 0.185), (0.125, 1.118, 0.185), 'cloth_dark', bevel=0.006)                                     # rolled jacket
    for x in (-0.07, 0.07):
        k.prism(ellipse(0.0445, 0.0445, 24), (x - 0.009, 1.118, 0.185), (x + 0.009, 1.118, 0.185), 'webbing', bevel=0.001)

    # ---- head
    k.bind = to('head'); c = V((0, 1.672, 0.010))
    fuse(k, [((0, 1.675, 0.005), (0, 1.665, -0.012), 0.098, 0.093), ((0, 1.60, -0.040), (0, 1.625, -0.045), 0.060, 0.068), ((0, 1.645, -0.088), (0, 1.628, -0.108), 0.012, 0.016), ((0, 1.57, 0.005), (0, 1.63, 0.015), 0.066, 0.082)], 'cloth_dark', 0.006, 4, folds(0.04, 0.0022, 2.0, (1, 2, 1)))
    def shell(u, v, o=0.0):
        """Helmet skin: u around from the brow, v from the rim up to the crown."""
        a = 2 * math.pi * u; f, b = math.cos(a), abs(math.sin(a))
        low = 0.22 - 0.06 * b - 0.34 * max(0, -f) ** 1.5 + 0.10 * b ** 6 * (f > -0.4)                 # cut high over the ears, low at the neck
        e = low + (math.pi / 2 - low) * v
        return c + V((math.sin(a) * math.cos(e) * (0.126 + o), math.sin(e) * (0.146 + o), -math.cos(a) * math.cos(e) * (0.146 + o)))
    n, m = 56, 14
    k.sheet([[shell(-i / n, j / m) for i in range(n + 1)] for j in range(m + 1)], 'helmet'); k.sheet([[shell(i / n, j / 4 * 0.4, -0.008) for i in range(n + 1)] for j in range(5)], 'cloth_dark')
    k.tube([shell(i / n, 0.0, -0.003) for i in range(n + 1)], 0.0058, 'rubber_gear', 8, caps=False)
    k.sheet([[shell(-i / n, v, 0.0022) for i in range(n + 1)] for v in (0.36, 0.40, 0.46, 0.50)], 'signal')
    k.box((-0.022, 1.742, -0.1515), (0.022, 1.785, -0.128), 'polymer', 0.004); k.box((-0.012, 1.750, -0.158), (0.012, 1.777, -0.146), 'anodized', 0.002)
    for s in (-1, 1):
        k.prism([(-0.010, -0.005), (0.010, -0.005), (0.010, 0.005), (-0.010, 0.005)], (s * 0.1285, 1.712, 0.060), (s * 0.124, 1.722, -0.055), 'polymer', bevel=0.002)
        fuse(k, [((s * 0.104, 1.645, 0.010), (s * 0.116, 1.645, 0.010), 0.034, 0.030), ((s * 0.104, 1.665, 0.012), (s * 0.114, 1.665, 0.012), 0.032, 0.028)], 'polymer', 0.005, 3)
        k.box((s * 0.122, 1.665, -0.004), (s * 0.132, 1.722, 0.022), 'polymer', 0.003)
        k.tube([(s * 0.108, 1.700, -0.035), (s * 0.094, 1.620, -0.050), (s * 0.045, 1.560, -0.075), (0, 1.548, -0.082)], 0.0048, 'webbing', 8, bend=0.03); k.tube([(s * 0.106, 1.680, 0.060), (s * 0.094, 1.620, -0.050)], 0.0045, 'webbing', 8)
    k.tube([(-0.104, 1.632, -0.015), (-0.100, 1.600, -0.060), (-0.060, 1.592, -0.112), (-0.024, 1.594, -0.122)], 0.0034, 'rubber_gear', 8, bend=0.03); k.box((-0.032, 1.585, -0.130), (-0.012, 1.602, -0.116), 'rubber_gear', 0.004)
    k.box((-0.048, 1.640, 0.142), (0.048, 1.700, 0.168), 'cordura', 0.010)                             # counterweight
    g = lambda a, y, r: V((math.sin(a) * r * 1.02, y, -0.004 - math.cos(a) * r * 1.06))                 # goggles
    k.sheet([[g(1.02 - 2.04 * i / 24, 1.634 + 0.056 * j / 6, 0.106 + 0.006 * math.sin(math.pi * j / 6)) for i in range(25)] for j in range(7)], 'visor')
    ring = [g(-1.06 + 2.12 * i / 20, 1.694 - 0.004 * math.cos(i / 20 * math.pi * 2), 0.108) for i in range(21)] + [g(1.10, 1.664, 0.106)] + [g(1.06 - 2.12 * i / 20, 1.630 + (0.012 if 8 < i < 12 else 0), 0.108) for i in range(21)] + [g(-1.10, 1.664, 0.106)]
    k.tube(ring + ring[:1], 0.0078, 'rubber_gear', 8, caps=False)
    k.build()

    # ---- the same rifle, light enough to draw eight of them
    before = set(bpy.data.objects)
    rifle.chassis(); rifle.barrel(); rifle.bolt(); rifle.mag()
    at = rifle.places(); parts = [o for o in bpy.data.objects if o not in before]
    for o in parts:
        x, y, z = at.get(o.name, (0, 0, 0)); o.data.transform(Matrix.Translation((x, -z, y))); o['marks'] = '[]'
        for mod in list(o.modifiers):
            o.modifiers.remove(mod)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = 'rifle'
    d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = 0.14
    bpy.ops.object.modifier_apply(modifier='d')
    ob.data.set_sharp_from_angle(angle=math.radians(40)); w = ob.modifiers.new('weighted', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    return {'gear': 0.16, 'coarse': 1, 'bind': {'soldier': k.binds}, 'bones': [{'name': b, 'at': [round(c, 5) for c in J[b]]} for b in BONES], 'at': at}
