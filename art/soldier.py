"""The player as others see them: a real body (art/human.py) in clothes solved on it (art/wardrobe.py, run that first),
with the kit of this file fitted on top. One skinned mesh. Everything is modeled round the resting body: arms a little
out, feet at y = 0, facing -z. Bones are flat (none has a parent) and unrotated at rest; client/soldier.js places them.
How a part follows the body is its bind: a rule of two bones, the name of the garment it lies on, or (garment, point)
for something stiff fixed at one place. The head fills the sphere that counts as a head shot (shared/hit.js)."""
import contextlib
import math
import pathlib

import bpy
import gear
import numpy as np
import rifle_a
import rifle_b
from dress import Dress, normals, soften
from gear import bell, ellipse, hand, lerp, loft
from hands import CRADLE, GRIP
from headgear import boots, head
from human import BONES, I
from kit import Kit, V
from mathutils import Matrix, noise
from worn import bag, deg, flap, frame, lay, molle, ramp, stitches

SUIT = pathlib.Path(__file__).parent / 'build' / 'suit.npz'


def to(a, b=None, f=None):
    """Follow bone a, or slide from a to b as f(p) goes 0 to 1."""
    return (lambda p: (I[a], I[b or a], f(p) if f else 0.0))


# the trunk as stiff kit sees it: half width, front, back and squareness by height
TRUNK = [(0.90, 0.184, -0.076, 0.128, 2.4), (0.96, 0.172, -0.085, 0.148, 2.5), (1.02, 0.162, -0.090, 0.146, 2.5), (1.08, 0.153, -0.090, 0.129, 2.5), (1.14, 0.149, -0.088, 0.124, 2.6), (1.20, 0.155, -0.090, 0.131, 2.8),
         (1.26, 0.173, -0.095, 0.139, 3.1), (1.32, 0.186, -0.097, 0.143, 3.2), (1.38, 0.180, -0.092, 0.147, 3.1), (1.44, 0.165, -0.078, 0.141, 2.9)]


def trunk(a, y, h=0.0):
    """Angle from the front toward the right hand, height, distance off the shirt."""
    w, f, b, p = lerp(y, TRUNK); w += 0.011 + h; f -= 0.011 + h; b += 0.011 + h; zc, d = (f + b) / 2, (b - f) / 2; s, c = math.sin(a), math.cos(a)
    return V((w * math.copysign(abs(s) ** (2 / p), s), y, zc - d * math.copysign(abs(c) ** (2 / p), c)))


def outward(a, y):
    return trunk(a, y, 1) - trunk(a, y)


def turn(x, y, back=False):
    """The angle at which the trunk is x wide."""
    w, f, b, p = lerp(y, TRUNK); a = math.asin(max(-1, min(1, math.copysign(min(1, abs(x) / (w + 0.011)) ** (p / 2), x)))); return math.pi - a if back else a


def flat(side, taper):
    """A stiff plate on the chest (side -1) or back (1): follows the body at its rim, flatter than it on top."""
    def at(x, y, h):
        x *= taper(y); p, q = trunk(turn(x, y, side > 0), y), trunk(turn(x * 0.62, y, side > 0), y); return p + V((0, 0, side * h * (1 + max(0, side * (q.z - p.z)) / 0.032)))
    return at


def crease(s):
    return lambda u, v: 0.0016 * noise.noise(V((u * 5 + s, v * 7, s))) + 0.0009 * noise.noise(V((u * 14, v * 17 + s, s)))


def off(f, o):
    """The surface f, o further out."""
    return lambda u, v, h: f(u, v, h + o)


def halves(k, at, v, high, mat, n, edge, detail=None):
    """A band all the way round, in two pieces that overlap a little."""
    for i in range(2):
        lay(k, at, (deg(-181 + 180 * i), deg(1 + 180 * i)), v, high, mat, n, edge, detail)


def carrier(k, trees):
    """Plates, cummerbund, shoulder straps, and everything that hangs on them."""
    k.grime = 0.42; k.bind = 'jacket'; front, rear = flat(-1, lambda y: 1 - 0.34 * ramp(1.335, 1.43, y)), flat(1, lambda y: 1 - 0.30 * ramp(1.35, 1.44, y))
    lay(k, front, (-0.138, 0.138), (1.118, 1.425), 0.030, 'kit', (54, 60), 0.11, crease(1)); lay(k, rear, (-0.140, 0.140), (1.118, 1.440), 0.030, 'kit', (54, 60), 0.11, crease(4))
    for f, top in ((front, 1.425), (rear, 1.440)):                       # bound edge
        k.tube([f(x, y, 0.0285) for x, y in [(-0.129, 1.35), (-0.129, 1.126), (0.129, 1.126), (0.129, 1.35), (0.129, top - 0.009), (-0.129, top - 0.009), (-0.129, 1.35)]], 0.0022, 'strap', 6, bend=0.02, caps=False)
    for s in (-1, 1):                                                    # wings of the cummerbund
        lay(k, off(trunk, 0.002), [deg(c) * s for c in (40, 140)], (1.128, 1.262), 0.0085, 'kit', (48, 18), 0.10, crease(7 + s)); molle(k, off(trunk, 0.0095), [deg(c) * s for c in (56, 128)], (1.152, 1.195, 1.238), count=6)
    molle(k, off(front, 0.0295), (-0.118, 0.118), (1.142, 1.180, 1.218)); molle(k, off(rear, 0.0295), (-0.118, 0.118), (1.142, 1.180))
    # admin pouch with a zip, a hook-and-loop field on it and the team colour on that
    k.bind = ('jacket', (0, 1.33, -0.10)); top = off(front, 0.0285); lay(k, top, (-0.098, 0.098), (1.262, 1.378), 0.017, 'kit', (40, 26), 0.14, crease(11))
    k.tube([top(x, 1.352, 0.0172) for x in np.linspace(-0.088, 0.088, 12)], 0.0021, 'strap', 6); k.box(tuple(top(0.074, 1.344, 0.0165)), tuple(top(0.080, 1.356, 0.0215)), 'steel_gear', 0.001); k.tube([top(0.077, 1.347, 0.020), top(0.079, 1.322, 0.021)], 0.0016, 'signal', 6)
    lay(k, off(top, 0.0165), (-0.060, 0.060), (1.276, 1.330), 0.0016, 'strap', (20, 12), 0.10); lay(k, off(top, 0.0179), (-0.054, 0.054), (1.282, 1.324), 0.0018, 'signal', (20, 12), 0.10)

    # ---- straps over the shoulders, padded, and what runs along them
    k.bind = 'jacket'
    def over(t, x, h):
        o, r = V((x, 1.385, 0.045)), V((0, math.cos(t), -math.sin(t))); hit = trees['jacket'].ray_cast(o, r, 0.3)[0]; return (hit if hit else o + r * 0.1) + r * (h + 0.004)
    for s in (-1, 1):
        lay(k, over, (deg(78), deg(-74)), (s * 0.070, s * 0.124), 0.0115, 'kit', (64, 14), 0.16, crease(17 + s))
        lay(k, lambda t, x, h: over(t, x, h + 0.0105), (deg(84), deg(-78)), (s * 0.084, s * 0.110), 0.0026, 'strap', (64, 6), 0.2)
        for t in (52, -34):
            lay(k, lambda a, x, h: over(a, x, h + 0.012), (deg(t), deg(t - 11)), (s * 0.074, s * 0.120), 0.0032, 'strap', (12, 12), 0.2)
        with frame(k, over(deg(71), s * 0.097, 0.012), V((0, 0.35, -1))):
            k.box((-0.016, -0.014, -0.007), (0.016, 0.014, 0.0), 'polymer', 0.0025); k.box((-0.010, -0.003, -0.0085), (0.010, 0.003, -0.005), 'strap', 0.001)
    k.tube([over(deg(t), -0.098, 0.018) for t in range(-60, 71, 10)] + [V((-0.094, 1.375, -0.146)), V((-0.088, 1.33, -0.156))], 0.0046, 'rubber_gear', 10, bend=0.02)

    # ---- rifle magazines, each in its own pouch
    for i, x in enumerate((-0.083, 0.0, 0.083)):
        k.bind = ('jacket', tuple(front(x, 1.18, 0)))
        with frame(k, front(x, 1.128, 0.031), outward(turn(x * 0.62, 1.18), 1.18)):
            bag(k, 0.077, 0.112, 0.033, seed=i * 3.1, open_=True); k.box((-0.033, 0.030, -0.028), (0.033, 0.142, -0.006), 'mag_steel', 0.004); k.box((-0.034, 0.134, -0.029), (0.034, 0.147, -0.005), 'polymer', 0.003)
            k.box((-0.0375, 0.094, -0.0365), (0.0375, 0.110, -0.034), 'strap', 0.001); k.tube([(0.0, 0.052, -0.0365), (0.0, 0.100, -0.0385), (0.0, 0.146, -0.0325), (0.0, 0.150, -0.016), (0.0, 0.140, 0.001)], 0.0022, 'rubber_gear', 6, bend=0.012)
            k.box((-0.009, 0.118, -0.0405), (0.009, 0.152, -0.0375), 'strap', 0.001); k.box((-0.030, 0.012, -0.0360), (0.030, 0.034, -0.0340), 'strap', 0.001)

    # ---- radio on the left; a pouch and a tourniquet on the right
    k.bind = ('jacket', tuple(trunk(deg(-78), 1.2)))
    with frame(k, trunk(deg(-72), 1.135, 0.011), outward(deg(-72), 1.2)):
        bag(k, 0.066, 0.115, 0.040, seed=21, open_=True); k.box((-0.029, 0.02, -0.036), (0.029, 0.168, -0.004), 'polymer', 0.005); k.box((-0.024, 0.120, -0.0385), (0.024, 0.156, -0.034), 'rubber_gear', 0.002)
        for x, h in ((-0.018, 0.018), (0.0, 0.014)):
            k.cyl((x, 0.166, -0.020), (x, 0.168 + h, -0.020), 0.0062, 'anodized', seg=16, bevel=0.0012)
        k.tube([(0.018, 0.165, -0.020), (0.018, 0.20, -0.020), (0.021, 0.30, -0.012), (0.034, 0.40, 0.010)], 0.0031, 'rubber_gear', 8, bend=0.05); k.cyl((0.018, 0.166, -0.02), (0.018, 0.196, -0.02), 0.0058, 'rubber_gear', seg=14, bevel=0.001); k.box((-0.0345, 0.076, -0.0425), (0.0345, 0.098, -0.040), 'strap', 0.001)
    k.bind = ('jacket', tuple(trunk(deg(82), 1.2)))
    with frame(k, trunk(deg(80), 1.132, 0.011), outward(deg(80), 1.2)):
        bag(k, 0.110, 0.120, 0.046, seed=33); flap(k, 0.110, 0.120, 0.046)
    k.bind = ('jacket', tuple(trunk(deg(52), 1.3)))
    with frame(k, front(0.104, 1.246, 0.034), V((0.35, 0, -1))):
        k.tube([(-0.004, 0.0, -0.010), (-0.004, 0.092, -0.010)], 0.0115, 'strap', 12); k.tube([(0.011, 0.004, -0.018), (0.011, 0.086, -0.018)], 0.0052, 'polymer', 10); k.box((-0.017, 0.030, -0.0245), (0.013, 0.050, 0.002), 'signal', 0.002)

    # ---- a flat pack on the back: zip, front pocket, compression straps, team colour, grab handle
    k.bind = ('jacket', (0, 1.28, 0.15))
    with frame(k, V((0, 1.165, rear(0, 1.2, 0.030).z)), (0, 0.02, 1)):
        bag(k, 0.232, 0.248, 0.058, seed=41, soft=2.2, p=4.2); k.tube([(-0.1175, 0.03, -0.030), (-0.1175, 0.236, -0.030), (0.1175, 0.236, -0.030), (0.1175, 0.03, -0.030)], 0.0026, 'strap', 6, bend=0.03)
        with k.at(0, 0.018, -0.059):
            bag(k, 0.176, 0.112, 0.026, seed=47, soft=1.8, p=4.5)
        for x in (-0.074, 0.074):
            k.box((x - 0.0095, 0.135, -0.0680), (x + 0.0095, 0.240, -0.0650), 'strap', 0.0008); k.box((x - 0.014, 0.152, -0.0715), (x + 0.014, 0.176, -0.0665), 'polymer', 0.002)
        k.box((-0.052, 0.168, -0.0668), (0.052, 0.214, -0.0640), 'strap', 0.001); k.box((-0.047, 0.172, -0.0685), (0.047, 0.210, -0.0660), 'signal', 0.001)
    k.bind = 'jacket'; k.tube([rear(-0.045, 1.428, 0.030), rear(-0.038, 1.452, 0.048), rear(0.038, 1.452, 0.048), rear(0.045, 1.428, 0.030)], 0.0062, 'strap', 10, bend=0.02)


def belt(k, around):
    """Padded belt over the hem of the shirt, with pouches, and a pistol in a thigh holster."""
    shirt, seat = (around(n, (0, 0.90, 0.030), (0, 1.10, 0.030)) for n in ('jacket', 'trousers')); mid = V((0, 0, 0.030))
    def hip(a, y, h):
        return max((f(a, y - 0.90, h + 0.004) for f in (shirt, seat)), key=lambda p: (p - mid).xz.length)
    k.bind = 'trousers'; halves(k, hip, (0.966, 1.026), 0.0115, 'kit', (90, 14), 0.10, crease(51)); halves(k, off(hip, 0.0105), (0.976, 1.016), 0.0042, 'strap', (90, 10), 0.12)
    k.bind = ('trousers', (0, 0.99, -0.09))
    with frame(k, hip(0, 0.996, 0.013), (0, 0, -1)):
        k.box((-0.034, -0.021, -0.011), (0.034, 0.021, 0.0), 'anodized', 0.003); k.box((-0.020, -0.016, -0.0135), (0.020, 0.016, -0.009), 'steel_dark_gear', 0.002); k.box((0.034, -0.017, -0.006), (0.060, 0.017, 0), 'strap', 0.001)
    for a, w, h, d, s in ((-46, 0.052, 0.098, 0.030, 61), (-68, 0.052, 0.098, 0.030, 64), (-112, 0.118, 0.150, 0.052, 67), (138, 0.130, 0.120, 0.056, 71)):
        k.bind = ('trousers', tuple(hip(deg(a), 0.97, 0)))
        with frame(k, hip(deg(a), 1.022, 0.013) - V((0, h, 0)), outward(deg(a), 0.98)):
            bag(k, w, h, d, seed=s, soft=1.6 if w > 0.1 else 0.8); flap(k, w, h, d)
    leg = around('trousers', (0.118, 0.90, 0.030), (0.128, 0.62, 0.030)); k.bind = 'trousers'
    for y in (0.100, 0.165):
        halves(k, leg, (y - 0.0175, y + 0.0175), 0.0034, 'strap', (60, 8), 0.14)
    k.bind = ('trousers', (0.21, 0.80, 0.02))
    with frame(k, leg(deg(88), 0.10, 0.003), V((1, 0.05, 0.02))):        # x toward the wearer's back, y up, -z outward
        k.convex([(x, y, z) for x, y in ((-0.045, 0.072), (0.048, 0.072), (0.048, -0.02), (0.036, -0.100), (-0.029, -0.100), (-0.045, -0.04)) for z in (-0.002, 0.026)], 'kit', 0.006, 2)
        k.convex([(x, y, z) for x, y in ((-0.048, 0.075), (0.052, 0.075), (0.052, -0.02), (0.040, -0.105), (-0.032, -0.105), (-0.048, -0.04)) for z in (0.0, -0.006)], 'polymer', 0.003)
        k.convex([(x, y, z) for x, y in ((-0.020, 0.060), (0.030, 0.060), (0.027, -0.110), (-0.014, -0.110)) for z in (-0.005, -0.036)], 'polymer', 0.006, 2); k.box((-0.016, 0.052, -0.033), (0.026, 0.088, -0.009), 'anodized', 0.003)
        k.convex([(a, b, z) for a, b in ((0.026, 0.070), (0.060, 0.150), (-0.006, 0.088), (0.026, 0.162)) for z in (-0.010, -0.032)], 'stipple', 0.005, 2); k.box((0.026, 0.060, -0.030), (0.066, 0.067, -0.012), 'polymer', 0.002)
        for x, y in ((-0.036, 0.055), (0.042, 0.055), (0.036, -0.085), (-0.026, -0.085)):
            k.cyl((x, y, -0.005), (x, y, -0.0085), 0.0042, 'steel_dark_gear', seg=12, bevel=0.0008)
        k.box((-0.016, 0.070, -0.003), (0.022, 0.215, 0.001), 'strap', 0.001)


def limbs(k, J, around):
    """Knee pads, pockets and team bands."""
    for s, side in ((-1, 'L'), (1, 'R')):
        q = J['shin' + side]; knee = around('trousers', (q.x - s * 0.006, 0.66, 0.030), (q.x + s * 0.010, 0.42, 0.040)); k.grime = 0.6; k.bind = 'trousers'
        ribs = lambda u, v: 0.0040 * bell(v - 0.46, 0.10) * bell(u - 0.5, 0.26) - 0.0016 * (bell(v - 0.22, 0.022) + bell(v - 0.72, 0.022)) - 0.0013 * (bell(u - 0.17, 0.02) + bell(u - 0.83, 0.02))
        lay(k, knee, (deg(-64), deg(64)), (0.040, 0.205), 0.010, 'kit', (34, 40), 0.18, crease(81 + s)); lay(k, off(knee, 0.0085), (deg(-52), deg(52)), (0.054, 0.184), 0.0125, 'polymer', (40, 46), 0.30, ribs)
        k.bind = 'trousers'; k.grime = 0.45
        for h in (0.048, 0.192):
            halves(k, knee, (h - 0.013, h + 0.013), 0.0030, 'strap', (56, 8), 0.16)
        if s < 0:                                                        # cargo pocket: a bellows with a flap
            t = around('trousers', (-0.118, 0.90, 0.030), (-0.128, 0.62, 0.030)); lay(k, t, (deg(-128), deg(-62)), (0.085, 0.245), 0.0085, 'cloth', (30, 40), 0.10, lambda u, v: 0.002 * noise.noise(V((u * 4, v * 6, 3)))); lay(k, off(t, 0.0075), (deg(-130), deg(-60)), (0.080, 0.130), 0.0040, 'cloth', (30, 16), 0.12)
            stitches(k, off(t, 0.0108), [(deg(-127), 0.126), (deg(-63), 0.126)], 'cloth')
        a, b = J['arm' + side], J['fore' + side]; arm = around('jacket', a, b); m = 0.27 * ((b - a).length + (J['hand' + side] - b).length); k.bind = 'jacket'
        halves(k, arm, (m - 0.024, m + 0.024), 0.0036, 'signal', (44, 12), 0.14, lambda u, v: -0.0008 * (bell(v - 0.12, 0.03) + bell(v - 0.88, 0.03)))
        lay(k, arm, (deg(s * 54), deg(s * 126)), (m - 0.115, m - 0.034), 0.0050, 'cloth', (26, 26), 0.12); lay(k, off(arm, 0.0045), (deg(s * 62), deg(s * 118)), (m - 0.100, m - 0.050), 0.0016, 'strap', (18, 18), 0.10)


def raw(D, Z, far=False):
    """Clothes, face and eyes, already in the stance: material, points, normals, squares, bones, wear and dirt."""
    out = []
    for name in ('jacket', 'trousers'):
        s = D.suits[name]; p, n, q, y = s['p'], s['n'], s['q'], s['rest'][:, 1]
        crest = np.einsum('ij,ij->i', p - soften(p, q, 5), n); wear = np.clip(0.10 + crest / 0.0035 * 0.55, 0, 0.85)                  # folds fade where they stand out
        dirt = 0.42 + (0.45 * np.clip((0.62 - y) / 0.4, 0, 1) if name == 'trousers' else 0 * y); q = Z[f'{name}.far'] if far else q; c = q.max() + 1; m, x = y[q].mean(1), abs(s['rest'][q, 0]).mean(1); q = q[(m > 0.985) | (x > 0.26) if name == 'jacket' else (m < 1.004) & (m > 0.238)]; out.append({'mat': 'cloth', 'p': p[:c], 'n': n[:c], 'q': q, 'w': s['w'][:c], 'wear': wear[:c], 'grime': np.clip(dirt, 0, 1)[:c]})
    for name, mat in (('head', 'skin'), ('eyes', 'eye'))[:1 if far else 2]:
        v, q, w = Z[f'{name}.v'], Z[f'{name}.q'], Z[f'{name}.w']; n = normals(v, q)
        if name == 'head':                                                 # only what the scarf and the helmet leave open
            c = v[q].mean(1); q = q[(c[:, 1] > 1.585) & (c[:, 1] < 1.735) & (np.hypot(c[:, 0], c[:, 2]) > 0.045)]; u = np.unique(q); m = -np.ones(len(v), int); m[u] = np.arange(len(u)); v, n, w, q = v[u], n[u], w[u], m[q]
        iris = np.zeros(len(v))
        if name == 'eyes':
            for s in (-1, 1):
                i = v[:, 0] * s > 0; d = v[i] - (v[i].min(0) + v[i].max(0)) / 2; iris[i] = -d[:, 2] / np.linalg.norm(d, axis=1) > 0.86
        b8 = D.bones(w); p, n = D.stand(v, n, b8); out.append({'mat': mat, 'p': p, 'n': n, 'q': q, 'w': w, 'wear': iris, 'grime': np.full(len(v), 0.3)})
    return out


def crests(p, soft, n, quads):
    """How far the folds round each point stand above the smoothed cloth: straps lie on those, not in them."""
    up = np.clip(np.einsum('ij,ij->i', p - soft, n), 0, 0.012); e = np.concatenate([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]])
    for _ in range(3):
        top = up.copy(); np.maximum.at(top, e[:, 0], up[e[:, 1]]); np.maximum.at(top, e[:, 1], up[e[:, 0]]); up = top
    return soften(up[:, None], quads, 3)[:, 0]


def lighter(ob, ratio, name=None):
    """Fewer triangles, in place or as a copy under another name."""
    if name:
        c = ob.copy(); c.data = ob.data.copy(); c.name = name; bpy.context.scene.collection.objects.link(c); ob = c
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = ob; d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = ratio
    bpy.ops.object.modifier_move_to_index(modifier='d', index=0); bpy.ops.object.modifier_apply(modifier='d')
    if name:
        ob.data.set_sharp_from_angle(angle=math.radians(50))


def build():
    Z = np.load(SUIT); suits = {}
    for name in ('jacket', 'trousers'):
        s = {a: Z[f'{name}.{a}'] for a in ('rest', 'p', 'n', 'w', 'q')}; s['soft'] = soften(s['p'], s['q'], 10); s['soft_n'] = n = normals(s['soft'], s['q']); s['soft'] += n * crests(s['p'], s['soft'], n, s['q'])[:, None]; suits[name] = s
    D = Dress(Z['joints'], Z['matrices'], suits); D.arms = [[I[n + s] for n in ('arm', 'elbow', 'fore', 'hand')] for s in 'RL']; J = {b: V(D.j[i]) for b, i in I.items()}; trees = {n: s['tree'] for n, s in suits.items()}; gear.KEEP = 0.5

    def around(name, a, b, front=(0, 0, -1)):
        """(angle from the front toward +x, metres from a toward b, height) on the smooth suit round a limb."""
        a, b = V(a), V(b); d = (b - a).normalized(); f = V(front); f = (f - d * f.dot(d)).normalized(); s = d.cross(f); s = s if s.x >= 0 else -s
        def at(t, m, h):
            r = f * math.cos(t) + s * math.sin(t); o = a + d * m; hit = trees[name].ray_cast(o, r, 0.4)[0]; return (hit if hit else o + r * 0.06) + r * h
        return at

    k = Kit('soldier kit'); carrier(k, trees); belt(k, around); limbs(k, J, around)
    for s, side in ((-1, 'L'), (1, 'R')):
        k.bind = to('foot' + side, 'shin' + side, lambda p: ramp(0.12, 0.20, p.y)); boots(k, J['foot' + side], s)
    head(k, Z, to('head'), to('chest', 'head', lambda p: ramp(1.50, 1.60, p.y))); k.build()
    g = Kit('soldier gloves')
    for side, s in (('R', 1), ('L', -1)):
        g.bind = to('hand' + side)
        with g.at(*D.j[I['hand' + side]]):
            if s > 0:
                hand(g, *GRIP)
            else:
                with g.mirror('x'):
                    hand(g, *CRADLE)
    g.build(); kit, gloves = (bpy.data.objects[n] for n in ('soldier kit', 'soldier gloves')); lighter(gloves, 0.17); lighter(gloves, 0.15, 'far gloves'); lighter(kit, 0.16, 'far kit')

    # ---- the same rifles, light enough to draw eight of them
    at = {}
    for name, gun in (('a', rifle_a), ('b', rifle_b)):
        before = set(bpy.data.objects)
        at[name] = gun.parts(); parts = [o for o in bpy.data.objects if o not in before]
        for o in parts:
            x, y, z = at[name].get(o.name.split('.')[0], (0, 0, 0)); o.data.transform(Matrix.Translation((x, -z, y))); o['marks'] = '[]'
            for mod in list(o.modifiers):
                o.modifiers.remove(mod)
        bpy.ops.object.select_all(action='DESELECT')
        for o in parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active; ob.name = f'rifle {name}'; ob.data.calc_loop_triangles()
        d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = 11000 / len(ob.data.loop_triangles)
        bpy.ops.object.modifier_apply(modifier='d')
        ob.data.set_sharp_from_angle(angle=math.radians(40)); w = ob.modifiers.new('weighted', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    return {'gear': 0.16, 'coarse': 1, 'bind': {'soldier kit': k.binds, 'soldier gloves': g.binds, 'far kit': k.binds, 'far gloves': g.binds}, 'dress': D,
            'worn': {'soldier': (['soldier kit', 'soldier gloves'], raw(D, Z)), 'soldier far': (['far kit', 'far gloves'], raw(D, Z, True))}, 'bones': [{'name': b, 'at': [round(float(c), 5) for c in D.j[I[b]]]} for b in BONES], 'at': at}
