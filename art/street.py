"""The ground of Hill Town: stones laid in whitewashed mortar, steps, clay tiles on roofs."""
import math

import bmesh
import numpy as np

from kit import V


def half(poly, p, n):
    """The part of a flat polygon (points as x, z) on the near side of the line through p with normal n."""
    out = []; d = [(q - p) @ n for q in poly]
    for i, q in enumerate(poly):
        j = (i + 1) % len(poly)
        if d[i] <= 0:
            out.append(q)
        if (d[i] <= 0) != (d[j] <= 0):
            out.append(q + (poly[j] - q) * (d[i] / (d[i] - d[j])))
    return out


def cells(rng, x0, x1, z0, z1, size, stretch=1.0):
    """Stones of an irregular floor: the area divided among evenly scattered points. Yields polygons."""
    w, d = x1 - x0, z1 - z0; n = max(1, round(w * d / (size * size) * 1.1))
    p = np.array([(rng.random() * w, rng.random() * d) for _ in range(n)]) * (1, stretch); d2 = d * stretch
    for _ in range(6):                                                     # push points apart
        g = np.array([(rng.random() * w, rng.random() * d2) for _ in range(n * 40)]); near = ((g[:, None] - p[None]) ** 2).sum(2).argmin(1)
        p = np.array([g[near == i].mean(0) * 0.8 + p[i] * 0.2 if (near == i).any() else p[i] for i in range(n)])
    for i in range(n):
        poly = [np.array(q, float) for q in ((0, 0), (w, 0), (w, d2), (0, d2))]
        for j in np.argsort(((p - p[i]) ** 2).sum(1))[1:24]:
            poly = half(poly, (p[i] + p[j]) / 2, (p[j] - p[i]) / np.linalg.norm(p[j] - p[i]))
            if len(poly) < 3:
                break
        if len(poly) > 2:
            yield [q / (1, stretch) + (x0, z0) for q in poly]


def rounded(rng, poly, joint, step=0.07, cut=0.05):
    """A stone's outline: shrunk by the joint, corners knocked off, edges chipped a little."""
    c = sum(poly) / len(poly); n = len(poly); sgn = 1 if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) > 0 else -1; inner = [q.copy() for q in poly]
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]; e = b - a; L = np.linalg.norm(e)
        if L < 1e-5:
            continue
        inner = half(inner, a + np.array((-e[1], e[0])) / L * sgn * joint, np.array((e[1], -e[0])) / L * sgn)
        if len(inner) < 3:
            return None
    out = []; n = len(inner)
    for i in range(n):
        a, b, d = inner[i - 1], inner[i], inner[(i + 1) % n]; la, ld = np.linalg.norm(a - b), np.linalg.norm(d - b); e = min(cut * rng.uniform(0.5, 1.5), la * 0.4, ld * 0.4)
        if min(la, ld) < 1e-4:
            continue
        p, q = b + (a - b) / la * e, b + (d - b) / ld * e; out += [p, (p + q + b * 1.2) / 3.2, q] if cut > 0.04 else [p, q]
    pts = []
    for a, b in zip(out, out[1:] + out[:1]):
        m = max(1, round(np.linalg.norm(b - a) / step))
        pts += [a + (b - a) * j / m + (np.array([rng.gauss(0, 0.0035), rng.gauss(0, 0.0035)]) if j else 0) for j in range(m)]
    area = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))) / 2
    return (c, pts) if area > 0.006 and len(pts) > 3 else None


def stone(k, outline, y, mat='flag', paint=0.0, lift=0.004, edge=0.011, thick=0.02):
    """One slab. paint: how far whitewash from the joint has been brushed over its edge; it wears off."""
    r = k.rng; c, pts = outline; n = len(pts); size = sum(math.dist(q, c) for q in pts) / n; lean = min(0.004, 0.0012 / size); tx, tz = r.gauss(0, lean), r.gauss(0, lean); h = r.uniform(-lift, lift * 0.4)          # no corner may dip under the mortar
    def ring(inward, dy):
        return [(a, y + h + (a - c[0]) * tx + (b - c[1]) * tz + dy, b) for q, e in zip(pts, inward) for s in (1 - e / size,) for a, b in ((c[0] + (q[0] - c[0]) * s, c[1] + (q[1] - c[1]) * s),)]
    v = ring([0] * n, -thick) + ring([edge] * n, 0); strip = lambda j: [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for i in range(n)]
    if paint:                                                              # the brushed band, wider here and narrower there
        a, b = r.uniform(0, 6), r.uniform(0, 6)
        v += ring([min(0.8 * size, max(edge * 1.2, paint * (0.95 + 0.4 * math.sin(i / n * 12.6 + a) + 0.3 * math.sin(i / n * 25 + b) + r.uniform(-0.1, 0.1)))) for i in range(n)], 0.0004)
        k.n += 1; o = k.verts(v); g = k.grime
        k.grime = min(1, g + 0.25); k.faces(o, strip(0) + strip(1), 'lime_edge', [0.6] * n + [0.35] * n); k.grime = g
        k.faces(o, [tuple(2 * n + i for i in range(n))[::-1]], mat, 0.0)
    else:
        k.piece(v, strip(0) + [tuple(n + i for i in range(n))[::-1]], mat, [0.25] * n + [0.0])


def lay(k, poly, y, mats, joint, keep, paint, fit=None, **how):
    """One stone of a floor, unless all of it would lie under something. keep(x, z): can this point be seen? fit(outline): cut it to its place."""
    poly = fit(poly) if fit else poly; got = rounded(k.rng, poly, joint, **{'step': 0.5, **how}) if len(poly) > 2 else None
    if got and (keep is None or keep(*got[0]) or any(keep(*q) for q in got[1][::3])):
        k.grime = k.rng.uniform(0.1, 0.6); stone(k, got, y, mat=k.rng.choice(mats), paint=paint)


def paving(k, x0, x1, z0, z1, y, size=0.42, joint=0.011, paint=0.0, mats=('flag', 'flag', 'stone'), stretch=1.0, keep=None, fit=None):
    """An irregular stone floor whose top is at y."""
    for poly in cells(k.rng, x0, x1, z0, z1, size, stretch):
        lay(k, poly, y, mats, joint, keep, paint, fit)


def courses(k, x0, x1, z0, z1, y, row=0.6, long=(0.7, 1.3), joint=0.009, mats=('flag', 'flag', 'stone'), keep=None, across='x', **how):
    """Squared slabs in rows. across: the way the rows run."""
    a0, a1, b0, b1 = (x0, x1, z0, z1) if across == 'x' else (z0, z1, x0, x1); n = max(1, round((b1 - b0) / row)); r = k.rng
    for j in range(n):
        p, q = b0 + (b1 - b0) * j / n, b0 + (b1 - b0) * (j + 1) / n; a = a0 - r.uniform(0, long[0]) * (long[0] != long[1])
        while a < a1 - 1e-6:
            L = r.uniform(*long); s, t = max(a, a0), min(a + L, a1); a += L
            if a1 - t < long[0] * 0.4:
                t = a = a1
            if t - s > 0.06:
                lay(k, [np.array(c if across == 'x' else c[::-1], float) for c in ((s, p), (t, p), (t, q), (s, q))], y, mats, joint, keep, 0, **{'cut': 0.03, **how})


def rosette(k, x, z, y, radius):
    """A compass of dark and pale stones let into a floor."""
    k.grime = 0.3; at = lambda r, a: np.array((x + r * math.cos(a), z + r * math.sin(a)))
    for r0, r1, n, mats in ((0.0, 0.5, 8, ('stone', 'flag')), (0.5, 1.15, 16, ('flag', 'clay')), (1.15, 1.5, 24, ('stone', 'stone')), (1.5, radius, 32, ('flag', 'stone'))):
        for i in range(n):
            a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n; poly = [at(r1, a), at(r1, b), at(r0, b), at(r0, a)] if r0 else [at(r1, a), at(r1, b), at(0, a)]
            got = rounded(k.rng, poly, 0.008, step=0.3, cut=0.012)
            if got:
                k.grime = k.rng.uniform(0.1, 0.5); stone(k, got, y, mat=mats[i % 2], lift=0.002)


def coping(k, a, b, y, way, wide=0.36, thick=0.13, mats=('flag', 'stone')):
    """The row of slabs along an edge one can fall off, from a to b. way: (x, z), the way the drop lies."""
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); n = max(1, round(L / k.rng.uniform(0.8, 1.1))); d = (b - a) / L; w = np.array(way, float)
    for i in range(n):
        p, q = a + d * (L * i / n + 0.006), a + d * (L * (i + 1) / n - 0.006); lo, hi = np.minimum(p, q), np.maximum(p, q); c = np.stack([lo, hi, lo - w * wide, hi - w * wide, lo + w * 0.035, hi + w * 0.035]); k.grime = k.rng.uniform(0.2, 0.7)
        k.box((c[:, 0].min(), y - thick, c[:, 1].min()), (c[:, 0].max(), y + k.rng.uniform(-0.002, 0.003), c[:, 1].max()), k.rng.choice(mats), 0.016, skip='y-')


def slabs(k, a, b, wide=0.4, thick=0.055, over=0.0):
    """Flat stones along the top of a wall from a to b. over: how far the row goes on past both ends."""
    a, b = V(a), V(b); d = (b - a).normalized(); a, b = a - d * over, b + d * over; o = V((d.z, 0, -d.x)) * wide / 2; n = max(1, round((b - a).length / 0.75)); cuts = [0] + sorted((i + k.rng.uniform(-0.12, 0.12)) / n for i in range(1, n)) + [1]
    for s, t in zip(cuts, cuts[1:]):
        p, q = a.lerp(b, s) + d * 0.004, a.lerp(b, t) - d * 0.004; lift = k.rng.uniform(-0.002, 0.005); k.grime = k.rng.uniform(0.2, 0.7); c = [p - o, p + o, q - o, q + o]
        k.box((min(v.x for v in c), a.y - 0.025, min(v.z for v in c)), (max(v.x for v in c), a.y - 0.025 + thick + lift, max(v.z for v in c)), k.rng.choice(('stone', 'stone', 'flag')), 0.014)


def ridge(k, a, b, r=0.15):
    """Barrel tiles along the top of a wall, lying in white mortar."""
    a, b = V(a), V(b); L = (b - a).length; d = (b - a) / L; o = V((d.z, 0, -d.x)); n = max(1, round(L / 0.36)); seg = 7; k.grime = 0.4; p, q = a - o * 0.17 - V((0, 0.04, 0)), b + o * 0.17
    k.box([min(p[i], q[i]) for i in range(3)], [max(p[i], q[i]) + (0.035 if i == 1 else 0) for i in range(3)], 'lime_edge', 0.012)
    for i in range(n):
        s = a + d * (L * i / n - 0.02) + o * k.rng.gauss(0, 0.004); t = a + d * (L * (i + 1) / n + 0.02); k.grime = min(1, max(0, k.rng.gauss(0.45, 0.22))); pts = []
        for at, rad, up in ((s, r, 0.02), (t, r * 0.88, 0.005)):
            for th in (0, 0.015):
                pts += [at + o * (math.cos(g) * (rad - th)) + V((0, math.sin(g) * (rad - th) * 0.72 + up, 0)) for g in [math.pi * j / seg for j in range(seg + 1)]]
        m = seg + 1; f = [(j, j + 1, 2 * m + j + 1, 2 * m + j)[::-1] for j in range(seg)] + [(j, m + j, m + j + 1, j + 1)[::-1] for j in range(seg)] + [(2 * m + j, 2 * m + j + 1, 3 * m + j + 1, 3 * m + j)[::-1] for j in range(seg)]
        k.piece(pts, f, 'clay' if k.rng.random() < 0.3 else 'tile')


def tread(k, x0, x1, z0, z1, y, mats=('flag', 'flag', 'stone'), paint=0.03, along='x', size=(0.7, 1.1)):
    """The stones of one step, side by side."""
    L = (x1 - x0) if along == 'x' else (z1 - z0); n = max(1, round(L / k.rng.uniform(*size))); at = [0.0]
    for i in range(1, n):
        at.append(L * (i + k.rng.uniform(-0.2, 0.2)) / n)
    at.append(L)
    for a, b in zip(at, at[1:]):
        s = k.rng.uniform(-0.03, 0.03)
        p = [(x0 + a, z0), (x0 + b + s, z0), (x0 + b, z1), (x0 + a, z1)] if along == 'x' else [(x0, z0 + a), (x1, z0 + a), (x1, z0 + b), (x0, z0 + b)]
        got = rounded(k.rng, [np.array(q, float) for q in p], 0.012, step=0.3, cut=0.035)
        if got:
            k.grime = k.rng.uniform(0.15, 0.6); stone(k, got, y, mat=k.rng.choice(mats), paint=paint, lift=0.003)


def tiles(k, o, across, down, w, run, pitch=0.21, show=0.36, hip=False):
    """A roof of barrel tiles. o: upper corner; across and down: which way; w and run: how far each way. hip: one side of a tent,
    from a point at the top to w at the bottom. Troughs first, covers over them."""
    r = k.rng; o, u, d = V(o), V(across).normalized(), V(down).normalized(); n = u.cross(d).normalized(); n = n if n.y > 0 else -n
    cols, rows = max(1, round(w / pitch)), max(1, math.ceil(run / show)); p = w / cols; seg = 5
    for c in range(cols + 1):
        for j in range(rows):
            for cover in ((True,) if c == cols else (False, True)):
                a0, L = j * show, min(show + 0.07, run - j * show + 0.05)
                if L < 0.06 or (hip and abs((c + (0 if cover else 0.5)) * p - w / 2) > (a0 + L) / run * w / 2 + 0.02):
                    continue
                x = (c + (0 if cover else 0.5)) * p + r.gauss(0, 0.005); lift = (0.052 if cover else 0.0) + r.uniform(0, 0.006); tw = r.gauss(0, 0.012)
                ru, rl = (0.074, 0.088) if cover else (0.088, 0.074); rows_, pts = 3, []
                k.grime = min(1, max(0, r.gauss(0.45, 0.22)))
                for q in range(rows_):
                    t = q / (rows_ - 1); rad = ru + (rl - ru) * t; at = o + u * (x + tw * L * t) + d * (a0 + L * t) + n * (lift + (0.018 if cover else 0.014) * t)
                    for th in (0.0, 0.013):
                        for i in range(seg + 1):
                            g = math.pi * i / seg; s = math.sin(g) * 0.82 * (rad - th)
                            pts.append(at + u * (math.cos(g) * (rad - th)) + n * (s if cover else 0.074 - s))
                m = seg + 1; f = []
                for q in range(rows_ - 1):
                    for i in range(seg):
                        a, b = q * 2 * m + i, (q + 1) * 2 * m + i; f.append((a, a + 1, b + 1, b) if cover else (a, b, b + 1, a + 1))
                e = (rows_ - 1) * 2 * m
                for i in range(seg):                                       # the lip one sees from below
                    f.append((e + i, e + i + 1, e + m + i + 1, e + m + i) if cover else (e + i, e + m + i, e + m + i + 1, e + i + 1))
                if j == rows - 1:
                    f += [((q + 1) * 2 * m + m + i, (q + 1) * 2 * m + m + i + 1, q * 2 * m + m + i + 1, q * 2 * m + m + i)[:: 1 if cover else -1] for q in range(rows_ - 1) for i in range(seg)]
                k.piece(pts, f, 'clay' if r.random() < 0.3 else 'tile', [0.0] * (len(f)))


def fix(k):
    """Outward faces for pieces whose winding was not worth thinking about: closed shapes only."""
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in k.v]
    for q in k.f:
        bm.faces.new([vs[i] for i in q])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.verts.index_update(); k.f = [[v.index for v in f.verts] for f in bm.faces]; bm.free()
