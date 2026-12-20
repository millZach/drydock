"""What every rifle here is made of. A Plan reads positions off a concept picture; pierced() cuts plates with real
holes; pillow() makes sculpted stocks and grips. Muzzle along -z, bolt handle on the right, scope axis at y = 0.085."""
import math

import bmesh
import numpy as np
from mathutils import Vector, geometry, kdtree

from gear import ellipse
from kit import V

S = 0.00092                                                                # metres per pixel of a concept picture
SCOPE = 0.085


def soft(poly, r=0.0, n=4):
    """Round the corners of an outline. A point may carry its own radius as a third number."""
    out, m = [], len(poly)
    for i, p in enumerate(poly):
        a, b, c = (Vector(q[:2]) for q in (poly[i - 1], p, poly[(i + 1) % m])); q = p[2] if len(p) > 2 else r
        u, w = a - b, c - b; ang = u.angle(w, math.pi)
        if q <= 0 or ang > 3.05:
            out.append((b.x, b.y)); continue
        t = min(q / math.tan(ang / 2), u.length * 0.48, w.length * 0.48); p0, p2 = b + u.normalized() * t, b + w.normalized() * t
        out += [tuple(p0.lerp(b, k / n).lerp(b.lerp(p2, k / n), k / n)) for k in range(n + 1)]
    return out


def area(p):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) / 2


def inset(loop, e):
    """Move a loop to its left by e, corners mitred."""
    out, n = [], len(loop)
    for i in range(n):
        a, b, c = (Vector(loop[j % n]) for j in (i - 1, i, i + 1))
        d0, d1 = (b - a).normalized(), (c - b).normalized(); n0, n1 = Vector((-d0.y, d0.x)), Vector((-d1.y, d1.x)); m = n0 + n1
        m = m / max(0.5, m.length_squared / 2) if m.length > 1e-6 else n0
        out.append(tuple(b + m * e))
    return out


def facets(poly, e=0.0009):
    """Cut the corners of a cross-section, so its flats stay flat and the light catches the edges between them."""
    out, m = [], len(poly)
    for i in range(m):
        a, b, c = (Vector(poly[j % m]) for j in (i - 1, i, i + 1)); u, w = a - b, c - b
        if u.angle(w) > math.radians(162):
            out.append(tuple(b)); continue
        out += [tuple(b + u.normalized() * min(e, u.length * 0.3)), tuple(b + w.normalized() * min(e, w.length * 0.3))]
    return out


def pierced(k, frame, outline, holes, lo, hi, mat, rim=0.0012, lip=0.0010, thin=0.0):
    """A plate with holes through it, every edge chamfered. frame(u, v, n) places a point; n runs from lo to hi."""
    loops = [outline if area(outline) > 0 else outline[::-1]] + [h if area(h) < 0 else h[::-1] for h in holes]
    es = [rim] + [lip] * len(holes); bm, wear = bmesh.new(), []
    put = lambda loop, n: [bm.verts.new(frame(u, v, n)) for u, v in loop]
    def ring(a, b, w):
        for i in range(len(a)):
            j = (i + 1) % len(a); bm.faces.new((a[i], a[j], b[j], b[i])); wear.append(1.0 if (a[i].co - a[j].co).length < thin else w)
    tops, bottoms = [], []
    for loop, e in zip(loops, es):
        if e > 0:
            q = inset(loop, e); a, b, c, d = put(q, lo), put(loop, lo + e), put(loop, hi - e), put(q, hi); ring(a, b, 1.0); ring(b, c, 0.0); ring(c, d, 1.0)
        else:
            q = loop; a, d = put(loop, lo), put(loop, hi); ring(a, d, 0.0)
        bottoms.append((q, a)); tops.append((q, d))
    for caps, flip in ((bottoms, True), (tops, False)):
        vs = [v for _, r in caps for v in r]
        for t in geometry.tessellate_polygon([[Vector((x, y, 0)) for x, y in q] for q, _ in caps]):
            f = [vs[i] for i in t]
            try:
                bm.faces.new(f[::-1] if flip else f); wear.append(0.0)
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.verts.index_update()
    k.piece([v.co[:] for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], mat, wear); bm.free()


def shape(loops, step):
    """Even-odd test and distance to the nearest edge, for many points at once."""
    a = np.array([p for l in loops for p in l]); b = np.array([p for l in loops for p in l[1:] + l[:1]]); d = b - a; L = np.maximum((d * d).sum(1), 1e-18)
    def far(p):
        out = np.empty(len(p))
        for i in range(0, len(p), 2000):
            q = p[i:i + 2000, None] - a; t = np.clip((q * d).sum(2) / L, 0, 1); out[i:i + 2000] = np.sqrt(((q - t[..., None] * d) ** 2).sum(2)).min(1)
        return out
    def inside(p):
        out = np.empty(len(p), bool)
        for i in range(0, len(p), 2000):
            q = p[i:i + 2000]; y = q[:, 1:2]; cross = (a[:, 1] > y) != (b[:, 1] > y)
            x = a[:, 0] + (y - a[:, 1]) * d[:, 0] / np.where(np.abs(d[:, 1]) < 1e-12, 1e-12, d[:, 1]); out[i:i + 2000] = (cross & (q[:, :1] < x)).sum(1) % 2 == 1
        return out
    return far, inside


def pillow(k, plan, outline, holes, half, edge, mat, relief=None, p=2.4, step=0.0034, x=0.0):
    """A sculpted body seen from the side: an outline in pixels with holes, thick in the middle and rounded over toward
    every edge. half: half thickness, a number or f(px, py). relief(px, py): added to the surface. mat may be f(px, py)."""
    half = half if callable(half) else (lambda a, b, h=half: h); to = lambda q: (plan.Z(q[0]), plan.Y(q[1])); back = lambda z, y: (plan.px(z), plan.py(y))
    loops = []
    for l in [outline] + list(holes):
        pts, out = [to(q) for q in l], []
        for a, b in zip(pts, pts[1:] + pts[:1]):
            n = max(1, round(math.dist(a, b) / (step * 0.75))); out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
        loops.append(out)
    loops = [loops[0] if area(loops[0]) > 0 else loops[0][::-1]] + [l if area(l) < 0 else l[::-1] for l in loops[1:]]
    far, inside = shape(loops, step); pts = [p for l in loops for p in l]; edges, o = [], 0
    for l in loops:
        edges += [(o + i, o + (i + 1) % len(l)) for i in range(len(l))]; o += len(l)
    tree = []
    for t in (0.02, 0.07, 0.16, 0.30, 0.48, 0.72, 1.0):                    # rings follow the edge, where it curves most
        q = np.array([r for l in loops for r in inset(l, t * edge)]); ok = inside(q) & (np.abs(far(q) - t * edge) < 0.06 * t * edge + 2e-5); tree += [tuple(r) for r in q[ok]]
    kd = kdtree.KDTree(len(tree) + len(pts)); near = []
    for i, r in enumerate(pts + tree):
        kd.insert((*r, 0), i)
    kd.balance()
    kept = []                                                              # drop rings' points that crowd each other
    for i, r in enumerate(tree):
        if not any(j < i + len(pts) and j >= len(pts) and d < step * 0.22 and near[j - len(pts)] for _, j, d in kd.find_range((*r, 0), step * 0.22)):
            kept.append(r); near.append(True)
        else:
            near.append(False)
    a = np.array(pts); lo, hi = a.min(0), a.max(0)
    g = np.array([(lo[0] + (i + 0.5 * (j % 2)) * step, lo[1] + j * step * 0.866) for j in range(int((hi[1] - lo[1]) / step / 0.866) + 2) for i in range(int((hi[0] - lo[0]) / step) + 2)])
    g = g[inside(g)]; g = g[far(g) > step * 0.3]; g = [tuple(r) for r in g if kd.find((*r, 0))[2] > step * 0.55]
    vs, _, fs, *_ = geometry.delaunay_2d_cdt([Vector(r) for r in pts + kept + g], edges, [], 0, 1e-6)
    v = np.array([tuple(r) for r in vs]); f = np.array([t for t in fs]); f = f[inside(v[f].mean(1))]
    t = np.clip(far(v) / edge, 0, 1); t[~(far(v) > 1e-7)] = 0
    px = [back(*r) for r in v]; h = np.array([half(*r) for r in px]) * (1 - (1 - t) ** p) ** (1 / p)
    if relief:
        h = np.maximum(h + np.array([relief(*r) for r in px]) * np.minimum(1, t * 2.5), 0.0)
    e0, e1 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]; flip = e0[:, 1] * e1[:, 0] - e0[:, 0] * e1[:, 1] < 0; f[flip] = f[flip][:, ::-1]
    used = np.unique(f); n = len(v); rim = t <= 0
    verts = [(x + h[i], v[i][1], v[i][0]) for i in range(n)] + [(x - h[i], v[i][1], v[i][0]) for i in range(n)]
    left = lambda i: int(i) if rim[i] else int(i) + n
    faces = [[int(i) for i in t] for t in f] + [[left(i) for i in t[::-1]] for t in f]
    k.n += 1; k.soft.add(k.n); o = k.verts(verts); groups = {}
    for t in faces:
        c = [sum(px[i % n][j] for i in t) / 3 for j in (0, 1)]; groups.setdefault(mat(*c) if callable(mat) else mat, []).append(t)
    for m, g in groups.items():
        k.faces(o, g, m)


def ramp(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a))); return t * t * (3 - 2 * t)


def within(poly):
    """Signed distance in pixels to an outline's edge, positive inside."""
    far, inside = shape([[tuple(p[:2]) for p in poly]], 1)
    def f(x, y):
        q = np.array([[x, y]], float); d = float(far(q)[0]); return d if inside(q)[0] else -d
    return f


def knurl(k, c, axis, r, w, mat, n=28, depth=0.0011, hollow=False):
    """A grippy drum: a drum with ribs standing along its axis. hollow: a band round something you look through."""
    c, axis = V(c), V(axis).normalized()
    k.lathe(c - axis * w / 2, axis, [(r - 0.0012, 0), (r, 0.0012), (r, w - 0.0012), (r - 0.0012, w)], mat, 40, caps=not hollow)
    u = axis.orthogonal().normalized(); v = axis.cross(u)
    for i in range(n):
        t = 2 * math.pi * i / n; d = u * math.cos(t) + v * math.sin(t); s = axis.cross(d)
        e = math.pi * r / n * 0.55
        p = [c + d * (r - 0.0004) + s * e * a + axis * (w / 2 - 0.0015) * b for a in (-1, 1) for b in (-1, 1)] + [c + d * (r + depth) + s * e * 0.55 * a + axis * (w / 2 - 0.0022) * b for a in (-1, 1) for b in (-1, 1)]
        k.convex(p, mat, 0)


def cap(k, p, n, r=0.0042, mat='steel_dark_gear'):
    """Socket-head screw, sunk flush."""
    p, n = V(p), V(n).normalized()
    k.lathe(p - n * 0.001, n, [(r, 0), (r, 0.0022), (r - 0.0006, 0.0028), (r * 0.56, 0.0028), (r * 0.5, 0.0008), (0.0001, 0.0008)], mat, 20, caps=False)


def thread(k, a, b, r, mat='steel_dark_gear', pitch=0.0016):
    a, b = V(a), V(b); d = (b - a).normalized(); L = (b - a).length; n = int(L / pitch)
    k.lathe(a, d, [(r - 0.0005 * (i % 2), i * L / (2 * n)) for i in range(2 * n + 1)], mat, 16)


class Plan:
    """Pixels of one concept picture to the rifle's own space."""
    def __init__(self, eye, scope, axis):
        self.eye, self.sy = eye, scope; self.B = self.Y(axis)

    def Z(self, px): return 0.118 - (px - self.eye) * S
    def Y(self, py): return SCOPE - (py - self.sy) * S
    def px(self, z): return self.eye - (z - 0.118) / S
    def py(self, y): return self.sy - (y - SCOPE) / S

    def side(self, k, outline, w, mat, bevel=0.0015, x=0.0, holes=(), r=0.0, lip=0.001):
        """A plate cut to an outline read off the picture, w thick, centred on x. r: corner radius in pixels."""
        m = lambda l: [(self.Z(a), self.Y(b)) for a, b in soft(l, r)]
        pierced(k, lambda u, v, n: (n, v, u), m(outline), [m(h) for h in holes], x - w / 2, x + w / 2, mat, bevel, lip)

    def along(self, k, prof, a, b, mat, bevel=0.0012):
        """Extrude a cross-section (x, y from the barrel axis) between two pixels along the rifle."""
        e = min(bevel, 0.0009); round_ = len(prof) > 24
        pierced(k, lambda u, v, n: (u, v + self.B, n), list(prof) if round_ else facets(list(prof), e), [], self.Z(b), self.Z(a), mat, bevel, thin=0 if round_ else e * 1.6)

    def rail(self, k, a, b, top, base, mat='anodized', pitch=0.0110):
        """Slotted rail on the top of the receiver: teeth between top and the step under them, base down to the metal."""
        y = self.Y(top) - 0.0024; k.box((-0.0085, self.Y(base) - 0.002, self.Z(a)), (0.0085, y - 0.0024, self.Z(b)), mat, 0.0006)
        n = int((b - a) * S / pitch)
        for i in range(n):
            z = self.Z(a) - 0.001 - i * ((b - a) * S - 0.0055) / max(1, n - 1)
            k.prism([(-0.0106, 0.0), (-0.0080, -0.0026), (0.0080, -0.0026), (0.0106, 0.0), (0.0086, 0.0024), (-0.0086, 0.0024)], (0, y, z), (0, y, z - 0.0056), mat, bevel=0.0004)

    def scope(self, k, eye, zoom, tube, saddle, rings, bell, radii=(0.0166, 0.0226, 0.0290), foot=None):
        """Eyepiece, zoom ring, tube, turrets, rings and bell, each between two pixels. foot: rail height for separate mounts."""
        m, ax, Z = 'scope_black', (0, 0, -1), self.Z; at = lambda px: (0, SCOPE, Z(px)); rt, re, ro = radii
        L = (eye[1] - eye[0]) * S
        k.lathe(at(eye[1]), (0, 0, 1), [(rt + 0.0005, 0), (re - 0.0010, 0.005), (re, 0.013), (re, L - 0.009), (re + 0.0010, L - 0.0085), (re + 0.0010, L - 0.0012), (re - 0.0002, L), (re - 0.0036, L), (re - 0.0044, L - 0.004), (re - 0.0050, L - 0.024)], m, 64, caps=False)
        knurl(k, (0, SCOPE, Z(eye[0]) - 0.0049), ax, re + 0.0009, 0.0062, m, 30, 0.0005, hollow=True)
        k.lathe((0, SCOPE, Z(eye[0]) - 0.024), (0, 0, 1), [(re - 0.0048, 0.0), (re - 0.0048, 0.0005), (0.0145, 0.0020), (0.009, 0.0032), (0.0001, 0.0038)], 'lens', 48, caps=False)
        knurl(k, at((zoom[0] + zoom[1]) / 2), ax, re - 0.0012, (zoom[1] - zoom[0]) * S, m, 32); k.box((-0.003, SCOPE + re - 0.0015, Z(zoom[0]) - 0.002), (0.003, SCOPE + re + 0.0055, Z(zoom[1]) + 0.002), m, 0.0014)
        k.cyl(at(tube[0]), at(tube[1]), rt, m, seg=48)
        c = (saddle[0] + saddle[1]) / 2; h = rt + 0.0058
        k.prism(ellipse(h, h, 40, 3.2), at(saddle[0]), at(saddle[1]), m, bevel=0.003)
        k.lathe((0, SCOPE + h - 0.004, Z(c)), (0, 1, 0), [(0.0158, 0), (0.0158, 0.006), (0.0146, 0.0075), (0.0146, 0.012)], m, 40)
        knurl(k, (0, SCOPE + h + 0.0135, Z(c)), (0, 1, 0), 0.0172, 0.0115, m, 34); k.cyl((0, SCOPE + h + 0.019, Z(c)), (0, SCOPE + h + 0.0212, Z(c)), 0.0146, m, seg=36, bevel=0.0008); cap(k, (0, SCOPE + h + 0.0212, Z(c)), (0, 1, 0), 0.0045)
        k.lathe((-h + 0.002, SCOPE, Z(c)), (-1, 0, 0), [(0.0168, 0), (0.0168, 0.005), (0.0155, 0.0065)], m, 40)      # focus on the left
        knurl(k, (-h - 0.0098, SCOPE, Z(c)), (-1, 0, 0), 0.0162, 0.0125, m, 30); k.cyl((-h - 0.0155, SCOPE, Z(c)), (-h - 0.0177, SCOPE, Z(c)), 0.0140, m, seg=36, bevel=0.0007)
        k.lathe((h - 0.002, SCOPE, Z(c)), (1, 0, 0), [(0.0160, 0), (0.0160, 0.0052), (0.0146, 0.0070), (0.0001, 0.0074)], m, 40, caps=False)                                          # a flat cap on the right
        k.mark('turret', (0, SCOPE + h + 0.0055, Z(c) + 0.0150), 'z', 0.024, 0.0055, depth=0.012)
        k.mark('zoom', (0, SCOPE + re - 0.0002, Z(eye[1]) + 0.014), 'y', 0.028, 0.007, turn=0, depth=0.004)
        a, b, e = bell; D = lambda px: (px - a) * S
        k.lathe(at(a), ax, [(rt, 0), (rt + 0.001, 0.004), (ro - 0.0006, D(b)), (ro, D(b) + 0.005), (ro, D(e) - 0.008), (ro + 0.0009, D(e) - 0.0072), (ro + 0.0009, D(e) - 0.0012), (ro - 0.0002, D(e)), (ro - 0.0034, D(e)), (ro - 0.0044, D(e) - 0.006), (ro - 0.0050, D(e) - 0.026)], m, 64, caps=False)
        k.lathe((0, SCOPE, Z(e) + 0.026), ax, [(ro - 0.0046, 0), (ro - 0.0046, 0.0004), (0.0185, 0.0026), (0.010, 0.0040), (0.0001, 0.0046)], 'lens', 56, caps=False)
        for a in rings:
            k.lathe(at(a - 12), ax, [(rt + 0.0002, 0), (rt + 0.0042, 0.0008), (rt + 0.0042, 0.0212), (rt + 0.0002, 0.0220)], m, 48, caps=False)
            for s in (-1, 1):
                k.box((s * (rt + 0.0012), SCOPE - 0.0075, Z(a - 12)), (s * (rt + 0.0088), SCOPE + 0.0075, Z(a + 12)), m, 0.0014); k.box((s * (rt + 0.0010), SCOPE - 0.0004, Z(a - 12) + 0.0003), (s * (rt + 0.0091), SCOPE + 0.0004, Z(a + 12) - 0.0003), 'bore', 0)
                for q in (-6, 6):
                    cap(k, (s * (rt + 0.0052), SCOPE + 0.0076, Z(a + q)), (0, 1, 0), 0.0028); cap(k, (s * (rt + 0.0088), SCOPE + 0.0040, Z(a + q)), (s, 0, 0), 0.0022)
            if foot:
                y = self.Y(foot)
                k.convex([(x * s, yy, Z(a) + e) for s in (-1, 1) for e in (-0.0112, 0.0112) for x, yy in ((rt + 0.004, SCOPE - 0.006), (0.0125, SCOPE - rt - 0.003), (0.0125, y + 0.002), (0.0145, y), (0.0145, y - 0.0075), (0.0105, y - 0.0085))], m, 0.0014)
                for s in (-1, 1):
                    k.bolt((s * 0.0145, y - 0.0035, Z(a)), (s, 0, 0), 0.0052, 'steel_dark_gear')

    def bolt(self, k, face, rear, handle, knob, flutes=True):
        """Origin on the bolt axis; turns about z, then slides back. face, rear, handle: pixels along it. knob: 'drum' or 'drop'."""
        m, r, Z = 'chrome' if flutes else 'steel_gear', 0.0098, self.Z; a0, a1 = handle + 14, face - 6
        rows, n = [], 42
        for j in range(n + 1):
            z = Z(a0) + (Z(a1) - Z(a0)) * j / n; tw = j / n * 2.4; e = min(1, j / 2, (n - j) / 2) * flutes; row = []
            for i in range(49):
                f = (i % 8) / 8; q = r - e * 0.0016 * max(0, math.sin(math.pi * (f - 0.25) / 0.5)) * (0.25 < f < 0.75); t = 2 * math.pi * (i % 48) / 48 + tw; row.append((q * math.cos(t), q * math.sin(t), z))
            rows.append(row)
        k.sheet(rows, m)
        k.lathe((0, 0, Z(a1)), (0, 0, -1), [(r, 0), (r, 0.004), (0.0086, 0.005), (0.0086, 0.010), (0.0060, 0.010), (0.0055, 0.004)], 'steel_gear', 32)
        c = handle; L = (c - rear) * S
        k.lathe((0, 0, Z(c + 18)), (0, 0, 1), [(0.0102, 0), (0.0102, 0.012), (0.0122, 0.0135), (0.0122, 0.0335), (0.0112, 0.0350), (0.0106, 0.0365), (0.0106, 0.0165 + L - 0.005), (0.0092, 0.0165 + L - 0.0012), (0.0060, 0.0165 + L), (0.0055, 0.0165 + L - 0.002), (0.0001, 0.0165 + L - 0.002)], 'steel_dark_gear', 40, caps=False)
        z = Z(handle)                                                      # handle: root, swept arm, knob
        k.convex([(x, y, z + e) for x, y in ((0.004, -0.0085), (0.004, 0.0085), (0.0255, -0.0035), (0.0255, 0.0062)) for e in (-0.0082, 0.0082)], 'steel_gear', 0.002)
        a, b = V((0.0248, 0.0005, z)), V((0.0500, -0.0355, z + 0.0070)); d = V((0.36, -0.84, 0.32)).normalized()
        k.tube([a - V((0.006, -0.001, 0)), a + V((0.0065, -0.0035, 0)), a.lerp(b, 0.62), b, b + d * 0.004], 0.0050, 'steel_gear', 18, bend=0.013)
        if knob == 'drum':
            knurl(k, b + d * 0.013, d, 0.0100, 0.0185, 'steel_dark_gear', 22, 0.0007)
            k.lathe(b - d * 0.003, d, [(0.0052, 0), (0.0092, 0.006)], 'steel_gear', 28, caps=False); k.lathe(b + d * 0.0222, d, [(0.0098, 0), (0.0084, 0.0030), (0.0045, 0.0048), (0.0001, 0.0052)], 'steel_dark_gear', 28, caps=False)
        else:
            k.lathe(b - d * 0.008, d, [(0.0050, 0), (0.0058, 0.005), (0.0086, 0.013), (0.0105, 0.021), (0.0108, 0.026), (0.0106, 0.0265), (0.0106, 0.0275), (0.0108, 0.028), (0.0104, 0.033), (0.0085, 0.0365), (0.0045, 0.0385), (0.0001, 0.039)], 'steel_dark_gear', 36, caps=False)
        return [round(q, 5) for q in b + d * 0.013 + V((0, self.B, 0))]

    def mag(self, k, front, rear, top, low, ribs):
        """Origin at the top of the magazine, in the middle of the well. low: depth at the trigger side and at the front."""
        ox, oy = self.Z((front + rear) / 2), self.Y(top); hi = top - 22
        with k.at(y=-oy, z=-ox):
            self.side(k, [(rear, hi), (front, hi), (front + 1, low[1] - 6), (rear - 1, low[0] - 6)], 0.0255, 'mag_steel', 0.0022)
            for s in (-1, 1):
                for a, w in ribs:
                    self.side(k, [(a - w, top + 10), (a + w, top + 10), (a + w, low[1] - 18), (a - w, low[1] - 17)], 0.0018, 'mag_steel', 0.0007, s * 0.0130, r=3)
            self.side(k, [(rear - 4, low[0] - 8), (front + 3, low[1] - 8), (front + 4, low[1]), (rear - 3, low[0])], 0.0295, 'mag_steel', 0.0015)
            self.side(k, [(rear + 5, hi - 8), (front - 3, hi - 8), (front - 2, hi + 1), (rear + 4, hi + 1)], 0.012, 'polymer', 0.001)
        return [0, round(oy, 5), round(ox, 5)]


def cartridge(Kit, name):
    """One .338 round along -z, base at the origin. Also the case that flies out."""
    k = Kit(name); k.chip = 0.0022; k.grime = 0.15
    case = [(0.0060, 0), (0.0073, 0.0007), (0.0073, 0.0020), (0.0062, 0.0026), (0.0062, 0.0042), (0.0074, 0.0052), (0.0070, 0.0540), (0.0049, 0.0585), (0.0049, 0.0680)]
    k.lathe((0, 0, 0), (0, 0, -1), case, 'brass', 28)
    if name == 'round':
        k.lathe((0, 0, -0.068), (0, 0, -1), [(0.0043, 0), (0.0043, 0.006), (0.0036, 0.016), (0.0022, 0.024), (0.0008, 0.0285), (0.0001, 0.029)], 'copper', 24, caps=False)
    k.build()
