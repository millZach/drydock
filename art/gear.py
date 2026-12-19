"""Soft shapes for things people wear and hold: gloves, sleeves, bodies. Rounded pieces are fused into one skin."""
import math

import bmesh
import bpy
from mathutils import Vector, noise

V = Vector
KEEP = 1.0                                                                 # share of a fused skin's triangles to keep
BALL = [V((math.cos(i * 2.399963) * math.sqrt(1 - y * y), y, math.sin(i * 2.399963) * math.sqrt(1 - y * y))) for i in range(64) for y in [1 - (2 * i + 1) / 64]]


def fuse(k, blobs, mat, voxel=0.0026, smooth=8, push=None, keep=1.0, wear=0.0):
    """Melt pieces into one surface and add it to a kit. A piece is (a, b, ra, rb), a limb between two points, or
    ('hull', points, r), a rounded lump. push(p, n) moves the skin outward (folds). mat may be a function of position."""
    verts, faces = [], []
    for b in blobs:
        pts = [V(p) + q * b[2] for p in b[1] for q in BALL] if b[0] == 'hull' else [V(b[0]) + q * b[2] for q in BALL] + [V(b[1]) + q * b[3] for q in BALL]
        bm = bmesh.new()
        for p in pts:
            bm.verts.new(p)
        bmesh.ops.convex_hull(bm, input=bm.verts)
        for v in [v for v in bm.verts if not v.link_faces]:
            bm.verts.remove(v)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.verts.index_update()
        o = len(verts); verts += [v.co[:] for v in bm.verts]; faces += [[o + v.index for v in f.verts] for f in bm.faces]; bm.free()
    me = bpy.data.meshes.new('fuse'); me.from_pydata(verts, [], faces); me.update()
    ob = bpy.data.objects.new('fuse', me); bpy.context.scene.collection.objects.link(ob)
    r = ob.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.use_smooth_shade = True
    s = ob.modifiers.new('s', 'SMOOTH'); s.factor = 0.5; s.iterations = smooth
    keep *= KEEP
    if keep < 1:
        d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = keep
    em = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    pts = [v.co + v.normal * push(v.co, v.normal) for v in em.vertices] if push else [v.co.copy() for v in em.vertices]
    fs = [list(p.vertices) for p in em.polygons]
    bpy.data.objects.remove(ob, do_unlink=True)
    k.n += 1
    o = k.verts(pts)
    if callable(mat):
        groups = {}
        for f in fs:
            groups.setdefault(mat(sum((pts[i] for i in f), V()) / len(f)), []).append(f)
        for m, g in groups.items():
            k.faces(o, g, m, wear)
    else:
        k.faces(o, fs, mat, wear)


def folds(size, amp, seed=0.0, stretch=(1, 1, 1)):
    """Cloth folds: soft ridges that run across the direction stretch squeezes."""
    def f(p, n):
        q = V((p.x * stretch[0], p.y * stretch[1], p.z * stretch[2])) / size + V((seed, seed * 1.7, seed * 0.6))
        return amp * ((1 - abs(noise.noise(q) * 2)) ** 2 - 0.45 + 0.35 * noise.noise(q * 2.7))
    return f


def ellipse(rx, ry, n=32, p=2.0):
    """Closed outline; p above 2 squares it off."""
    out = []
    for i in range(n):
        c, s = math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)
        out.append((rx * math.copysign(abs(c) ** (2 / p), c), ry * math.copysign(abs(s) ** (2 / p), s)))
    return out


# ---- surfaces pulled along a path: the only way to get clean seams
def loft(k, rings, mat, cap=False):
    """Closed tube through rings of points running along its direction of travel. mat(j, i) names the finish of a patch."""
    n = len(rings[0]); groups = {}
    for j in range(len(rings) - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            groups.setdefault(mat(j, i), []).append([a, b, b + n, a + n])
    if cap:
        groups.setdefault(mat(len(rings) - 2, 0), []).append([(len(rings) - 1) * n + i for i in range(n)])
    k.n += 1; o = k.verts([p for r in rings for p in r])
    for m, g in groups.items():
        k.faces(o, g, m)


def lerp(v, table):
    """Smooth lookup in rows of (position, value, value, ...)."""
    if v <= table[0][0]:
        return table[0][1:]
    for p, q in zip(table, table[1:]):
        if v <= q[0]:
            t = (v - p[0]) / (q[0] - p[0]); t = t * t * (3 - 2 * t) * 0.5 + t * 0.5
            return tuple(a + (b - a) * t for a, b in zip(p[1:], q[1:]))
    return table[-1][1:]


def patch(k, at, u, v, high, mat, n=(16, 16), edge=0.22, detail=None, wear=0.0):
    """A moulded piece standing on a surface at(u, v, height): rounded corners, soft shoulders, sunk at its rim."""
    rows = []
    for j in range(n[0] + 1):
        row = []
        for i in range(n[1] + 1):
            a, b = 2 * j / n[0] - 1, 2 * i / n[1] - 1
            a, b = (math.copysign(1 - (1 - abs(c)) ** 1.5, c) if abs(c) > 0.5 else c * (1 - 0.5 ** 1.5) / 0.5 for c in (a, b))   # rings crowd at the rim
            rim = max(0.0, 1 - (abs(a) ** 5 + abs(b) ** 5) ** 0.2) / edge
            h = high * math.sqrt(1 - (1 - min(1, rim)) ** 2) - 0.0005 if rim > 0 else -0.0012
            if detail:
                h += detail((a + 1) / 2, (b + 1) / 2) * min(1, rim)
            row.append(at(u[0] + (u[1] - u[0]) * (a + 1) / 2, v[0] + (v[1] - v[0]) * (b + 1) / 2, h))
        rows.append(row)
    k.sheet(rows, mat, wear)


def bell(v, w):
    return math.exp(-(v / w) ** 2)


# ---- gloved right hand. Wrist at the origin, fingers along -z, thumb up, palm facing -x. Mirror in x for the left.
BASE = [(0.0005, 0.0325, -0.084), (0.002, 0.0110, -0.089), (0.001, -0.0108, -0.085), (-0.002, -0.0310, -0.075)]
LONG = [(0.045, 0.028, 0.0245), (0.050, 0.031, 0.0255), (0.046, 0.029, 0.0245), (0.036, 0.022, 0.0220)]
THICK = [(0.0116, 0.0108, 0.0098, 0.0086), (0.0118, 0.0110, 0.0100, 0.0088), (0.0114, 0.0106, 0.0096, 0.0084), (0.0104, 0.0094, 0.0086, 0.0076)]
SEAM = 1.62                                                                # where back meets palm, measured round a finger


def digit(k, pts, nail, radii, coarse=False, root=None, pads=True, dome=False):
    """One gloved finger along its joints. nail: which way its back faces at the root. root: from its first joint into
    the hand, so the knuckle bends like the others."""
    pts = [V(p) for p in pts]; first = 1 if root else 0
    if root:
        pts.insert(0, pts[0] + V(root)); radii = (radii[0] * 0.9,) + tuple(radii)
    dirs = [(b - a).normalized() for a, b in zip(pts, pts[1:])]
    path, marks = [], [0.0]                                               # joints rounded off, then walked in even steps
    for j, d in enumerate(dirs):
        a, b = pts[j], pts[j + 1]; L = (b - a).length
        f0 = 0 if j == 0 else min(0.0085, L * 0.42); f1 = 0 if j == len(dirs) - 1 else min(0.0085, (b - a).length * 0.42, (pts[j + 2] - b).length * 0.42)
        path += [a + d * (f0 + (L - f0 - f1) * t / 12) for t in range(13)]
        if f1:
            p0, p2 = b - d * f1, b + dirs[j + 1] * f1
            path += [p0.lerp(b, t / 10).lerp(b.lerp(p2, t / 10), t / 10) for t in range(1, 10)]
    run = [0.0]
    for a, b in zip(path, path[1:]):
        run.append(run[-1] + (b - a).length)
    for j in range(1, len(dirs)):
        marks.append(run[min(range(len(path)), key=lambda i: (path[i] - pts[j]).length)])
    total = run[-1]; marks.append(total)
    tang = [(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized() for i in range(len(path))]
    nrm, n = [], V(nail)
    for t in tang:
        n = (n - t * n.dot(t)).normalized(); nrm.append(n)
    bend = [0] + [dirs[j - 1].angle(dirs[j]) for j in range(1, len(dirs))]
    size = list(zip(marks, radii))

    def place(s):
        i = max(0, min(len(run) - 2, next((i for i in range(len(run) - 1) if run[i + 1] >= s), len(run) - 2)))
        f = (s - run[i]) / max(1e-9, run[i + 1] - run[i])
        return path[i].lerp(path[i + 1], min(1, f)) + tang[-1] * max(0, s - total), tang[i].lerp(tang[i + 1], min(1, max(0, f))).normalized(), nrm[i].lerp(nrm[i + 1], min(1, max(0, f))).normalized()

    def skin(s, a, h=0.0):
        c, t, n = place(s); r = lerp(s, size)[0]; tip = s - (total - radii[-1] * 0.35)
        if tip > 0:
            r *= math.sqrt(max(0.0, 1 - (tip / (radii[-1] * 1.02)) ** 2))
        if dome and s < r:                                                 # rounded where it grows out of the palm
            r *= math.sqrt(max(0.0025, 1 - ((r - s) / r) ** 2))
        palm = max(0.0, -math.cos(a)) ** 0.7; back = max(0.0, math.cos(a))
        for j in range(1, len(dirs)):
            d = s - marks[j]; b = min(1.0, 0.35 + bend[j])
            r += bell(d, 0.0065) * (0.0007 * back - 0.0008 * b * palm) - b * palm * 0.0009 * bell(d, 0.007) * math.cos(2 * math.pi * d / 0.0038)
            r += 0.00028 * back * bell(d, 0.005) * math.cos(2 * math.pi * d / 0.0030) * max(0, 1 - bend[j])
        side = t.cross(n); flat = 1 - 0.12 * max(0, min(1, (s - marks[-2]) / (total - marks[-2])))      # fingertips are flatter than round
        return c + n * math.cos(a) * (r * flat + h) + side * math.sin(a) * (r + h)

    if coarse:
        turn = [2 * math.pi * i / 8 for i in range(8)]; steps = [total * i / 11 for i in range(12)]
    else:
        e = 0.085
        turn = [-SEAM + e + (2 * SEAM - 2 * e) * i / 13 for i in range(14)] + [SEAM] + [SEAM + e + (2 * math.pi - 2 * SEAM - 2 * e) * i / 9 for i in range(10)] + [2 * math.pi - SEAM]
        count = int(total / 0.00125); steps = [total * i / count for i in range(count)]
    tip = total - 0.019
    steps = sorted([s for s in steps if s < total - radii[-1] * 0.34] + ([] if coarse else [tip - 0.0006, tip, tip + 0.0006])) + [total - radii[-1] * 0.35 + radii[-1] * 1.02 * math.sin(math.pi / 2 * i / (3 if coarse else 8) * 0.985) for i in range(0, 4 if coarse else 9)]
    rings = []
    for s in steps:
        ring = []
        for i, a in enumerate(turn):
            h = 0.0
            if not coarse:
                h = -0.00075 if i in (14, 25) and s < tip else 0.0003 if i in (13, 15, 24, 0) and s < tip else 0.0
                h *= min(1, s / 0.03) if dome else 1
                h += -0.0007 * (abs(s - tip) < 1e-6) + 0.0003 * (0 < abs(s - tip) < 0.0008)
            ring.append(skin(s, a, h))
        rings.append(ring)
    back = (lambda i: math.cos(turn[i] + 0.4) > 0) if coarse else (lambda i: i < 14 or i == 25)
    loft(k, rings, lambda j, i: 'glove' if back(i) and (0.026 if dome else 0) <= steps[j] < tip - 1e-6 else 'leather', cap=True)
    marks = marks[first:]
    if pads and not coarse:
        rib = lambda m: lambda u, v: -0.0011 * bell(((u * m) % 1) - 0.5, 0.16) * (0.02 < u < 0.98)
        patch(k, skin, (marks[0] + 0.0085, marks[1] - 0.0065), (-0.86, 0.86), 0.0023, 'rubber_gear', (34, 14), 0.2, rib(3))
        patch(k, skin, (marks[1] + 0.0065, marks[2] - 0.0045), (-0.80, 0.80), 0.0018, 'rubber_gear', (24, 12), 0.24, rib(2))
    return skin, marks


# half thickness, half breadth, centre (toward the back, toward the thumb) and squareness of the palm, by distance from the wrist
PALM = [(-0.060, 0.0235, 0.0295, 0, 0, 2.1), (-0.030, 0.0212, 0.0282, 0, 0, 2.1), (-0.008, 0.0198, 0.0285, 0, 0, 2.2), (0.012, 0.0190, 0.0335, -0.0005, 0, 2.3), (0.036, 0.0178, 0.0400, -0.0020, 0.0005, 2.5),
        (0.062, 0.0158, 0.0425, -0.0012, 0.0008, 2.7), (0.078, 0.0142, 0.0425, -0.0006, 0.0008, 2.7), (0.088, 0.0112, 0.0412, -0.0012, 0.0008, 2.5), (0.095, 0.0060, 0.0385, -0.0025, 0.0008, 2.3), (0.0975, 0.0012, 0.0360, -0.003, 0.0008, 2.2)]


def palm(d, a, h=0.0):
    """Point of the hand's body: d from the wrist toward the fingers, a round it from the back (0), past the little finger, to the palm."""
    t, b, x, y, p = lerp(d, PALM); c, s = math.cos(a), -math.sin(a)
    px, py = math.copysign(abs(c) ** (2 / p), c) * t, math.copysign(abs(s) ** (2 / p), s) * b
    near = max(0, min(1, (d - 0.02) / 0.05))
    if c > 0:
        px += near * c * 0.0011 * math.cos(2 * math.pi * (py - 0.0110) / 0.0216)                         # bones of the hand
    else:
        px += 0.0042 * c * -1 * bell(py + 0.002, 0.018) * bell(d - 0.05, 0.026)                         # hollow of the palm
    arc = (py - 0.010) / 0.042; back = (0.0125 if arc < 0 else 0.006) * arc * arc * max(0, min(1, d / 0.08))
    n = V((c / t, s / b, 0)).normalized()
    return V((x + px + n.x * h, y + py + n.y * h, -(d - back)))


def hand(k, curls, thumb, spread=(0.05, 0.0, -0.04, -0.09), coarse=False, nail=(0.75, 0.65, 0.0)):
    """curls: three joint angles per finger. thumb: the directions of its three bones. nail: which way the thumb's back
    faces. coarse: for hands seen from metres away."""
    k.grime = 0.28
    e = 0.05; side = 1.5
    if coarse:
        turn = [2 * math.pi * i / 12 for i in range(12)]; steps = [-0.03, 0.0, 0.03, 0.06, 0.08, 0.09, 0.0965]
    else:
        turn = [-side + e + (2 * side - 2 * e) * i / 29 for i in range(30)] + [side] + [side + e + (2 * math.pi - 2 * side - 2 * e) * i / 17 for i in range(18)] + [2 * math.pi - side]
        steps = [-0.060 + i * 0.00105 for i in range(52)] + [-0.004 + i * 0.0025 for i in range(36)] + [0.0865, 0.0885, 0.0905, 0.0925, 0.0945, 0.0960, 0.0970, 0.0975]
    rings = []
    for d in steps:
        ring = []
        for i, a in enumerate(turn):
            h = 0.0
            if not coarse:
                if d > -0.0065:
                    h = -0.0009 if i in (30, 49) else 0.0003 if i in (29, 31, 48, 0) else 0.0
                elif d > -0.0085:
                    h = -0.0012
                elif d > -0.047:
                    h = 0.0007 * math.sin(2 * math.pi * d / 0.0042) + 0.0003 * math.sin(a * 46)                 # gathered elastic
                else:
                    h = 0.0012 - 0.0012 * (d < -0.0585) - 0.0016 * (abs(d + 0.0475) < 0.0006)
            ring.append(palm(d, a, h))
        rings.append(ring)
    back = (lambda i: math.cos(turn[i] + 0.26) > 0) if coarse else (lambda i: i < 30 or i == 49)
    loft(k, rings, lambda j, i: 'webbing' if -0.047 < steps[j] < -0.0075 and not coarse else 'glove' if back(i) or steps[j] < -0.04 else 'leather', cap=True)
    for i in range(4):
        p, a, pts = V(BASE[i]), 0.0, [V(BASE[i])]
        for j in range(3):
            a += curls[i][j]
            p = p + V((-math.sin(a), math.sin(spread[i]) * math.cos(a), -math.cos(a) * math.cos(spread[i]))) * (LONG[i][j] - (0.006 if j == 2 else 0)); pts.append(p)
        digit(k, pts, (1, 0, 0), THICK[i], coarse, (-0.002, 0, 0.016))
    d0, d1, d2 = (V(d).normalized() for d in thumb); root = V((-0.0040, 0.0105, -0.012)); knuckle = root + d0 * 0.053
    skin, marks = digit(k, [root, knuckle, knuckle + d1 * 0.035, knuckle + d1 * 0.035 + d2 * 0.021], nail, (0.0180, 0.0148, 0.0124, 0.0100), coarse, pads=False, dome=True)
    fuse(k, [('hull', [(-0.002, 0.030, -0.070), (-0.003, 0.022, -0.030), root.lerp(knuckle, 0.35), root.lerp(knuckle, 0.92)], 0.0062)], 'leather', 0.006 if coarse else 0.0022, 3 if coarse else 12)        # web
    caps = lambda u, v: sum(0.0034 * bell((v - c) * 2.5, 0.20) for c in (0.145, 0.385, 0.625, 0.855)) * math.sin(math.pi * min(1, max(0, u * 1.1))) ** 0.8
    patch(k, palm, (0.054, 0.0905), (-1.22, 1.22), 0.0022, 'rubber_gear', (7, 12) if coarse else (30, 56), 0.2, caps, 0.15)
    if coarse:
        k.prism(ellipse(0.0222, 0.0302, 14), (0, 0, 0.010), (0, 0, 0.034), 'webbing', bevel=0.0016)
        return
    patch(k, skin, (marks[1] + 0.007, marks[2] - 0.005), (-0.8, 0.8), 0.0019, 'rubber_gear', (26, 12), 0.24, lambda u, v: -0.0010 * bell(((u * 2) % 1) - 0.5, 0.16))
    patch(k, palm, (0.020, 0.050), (-0.95, 0.95), 0.0012, 'rubber_gear', (22, 44), 0.16, lambda u, v: -0.0012 * bell(((v * 5) % 1) - 0.5, 0.13))
    # strap round the wrist, with a pull tab
    patch(k, palm, (-0.0365, -0.0115), (-2.9, 1.25), 0.0021, 'webbing', (14, 70), 0.10, lambda u, v: -0.0007 * (bell(u - 0.12, 0.03) + bell(u - 0.88, 0.03)))
    patch(k, lambda d, a, h: palm(d, a, h + 0.0016), (-0.0345, -0.0135), (0.25, 1.10), 0.0021, 'rubber_gear', (24, 18), 0.2, lambda u, v: -0.0009 * bell(((v * 4) % 1) - 0.5, 0.15) * (v > 0.3))


def sleeve(k, length=0.36, seed=1.0):
    """Jacket sleeve over the glove's cuff, back toward the elbow: wrist at the origin, running along +z. Folds are laid
    one by one, as cloth does it: bunched above the cuff, long and slanting toward the elbow."""
    import random
    rng = random.Random(seed); laid = []
    for i in range(22):
        near = i < 7; z = rng.uniform(0.072, 0.135) if near else rng.uniform(0.13, 0.06 + length)
        laid.append((z, rng.uniform(0, 2 * math.pi), rng.uniform(0.9, 1.9), rng.uniform(-0.020, 0.020) if near else rng.uniform(-0.045, 0.045), rng.uniform(0.006, 0.010) * (1 if near else 1.45), rng.uniform(0.0028, 0.0052) * (1 if near else 1.25)))
    hem = 0.060

    def at(z, a, h=0.0):
        t = (z - 0.040) / length; rx, ry = 0.0320 + 0.0215 * t ** 0.8, 0.0395 + 0.0185 * t ** 0.8
        c, s = math.cos(a), math.sin(a); e = 0.0
        if z > hem:
            for z0, a0, span, slope, w, amp in laid:
                d = (a - a0 + math.pi) % (2 * math.pi) - math.pi
                if abs(d) < span:
                    u = (z - z0 - slope * d) / w
                    e += amp * math.cos(d / span * math.pi / 2) ** 1.5 * (bell(u, 1) - 0.55 * bell(u - 1.75, 0.8))
            e = e * min(1, (z - hem) / 0.012) + 0.0009 * noise.noise(V((c * 2.2, s * 2.2, z * 30 + seed)))
            g = (a - 2.4 + math.pi) % (2 * math.pi) - math.pi; e += 0.0009 * bell(g - 0.035, 0.03) - 0.0011 * bell(g, 0.012)   # seam
        else:
            e = 0.0016 - 0.0018 * bell(z - hem, 0.0010) - 0.0009 * bell(z - 0.0425, 0.0012)
        return V((c * (rx + e + h), s * (ry + e + h), z))

    n = 88; steps = [0.040 + i * 0.00105 for i in range(22)] + [0.0635 + i * 0.0024 for i in range(int((length - 0.0235) / 0.0024))]
    rows = [[at(z, 2 * math.pi * (i % n) / n) for i in range(n + 1)] for z in steps]
    k.sheet([[V((p.x * 0.90, p.y * 0.90, 0.058)) for p in rows[0]], [V((p.x * 0.93, p.y * 0.93, 0.0405)) for p in rows[0]], [V((p.x * 0.975, p.y * 0.975, 0.0392)) for p in rows[0]]] + rows, 'cloth')
    patch(k, lambda z, a, h: at(z, a, h), (0.0425, 0.0585), (-0.7, 0.95), 0.0024, 'cloth', (14, 34), 0.14, lambda u, v: -0.0007 * (bell(u - 0.13, 0.03) + bell(u - 0.87, 0.03)))
