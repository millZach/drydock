"""Sewn things: webbing, pouches and patches that lie on a surface. A surface is a function at(u, v, height) -> point."""
import contextlib
import math

import gear
from gear import bell, ellipse, loft
from kit import V
from mathutils import Matrix, noise

deg = math.radians


def ramp(a, b, v):
    t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t)


def lay(k, at, u, v, high, mat, n=(16, 16), edge=0.22, detail=None, wear=0.0):
    """gear.patch, whichever way round at() runs."""
    a, b, e = (u[0] + u[1]) / 2, (v[0] + v[1]) / 2, 1e-3; o = V(at(a, b, 0)); turn = (V(at(a + (u[1] - u[0]) * e, b, 0)) - o).cross(V(at(a, b + (v[1] - v[0]) * e, 0)) - o).dot(V(at(a, b, 1e-3)) - o)
    if turn > 0:
        v = (v[1], v[0]); d = detail; detail = (lambda p, q: d(p, 1 - q)) if d else None
    gear.patch(k, at, u, v, high, mat, n, edge, detail, wear)


def molle(k, at, u, rows, tall=0.0125, gap=0.038, mat='strap', count=None):
    """Rows of webbing, sewn down every 38 mm so it stands open in between."""
    count = count or max(1, round(abs(u[1] - u[0]) / gap))
    for v in rows:
        lay(k, at, u, (v - tall, v + tall), 0.0026, mat, (count * 7, 8), 0.16, lambda p, q: -0.0018 * max(bell((p * count) % 1, 0.10), bell((p * count) % 1 - 1, 0.10)) + 0.0003 * math.cos(q * 25))


def bag(k, w, h, d, mat='kit', seed=0.0, soft=1.0, p=5.0, open_=False):
    """A sewn pouch: w wide, h tall, standing d out from a surface (toward -z), its bottom at y = 0."""
    n, m = 44, 22; rings = []
    for j in range(m + 1):
        t = j / m; end = min(1, t / 0.10, 1 if open_ else (1 - t) / 0.08); e = math.sqrt(max(0.0, 1 - (1 - end) ** 2)); s = 0.82 + 0.18 * e; ring = []
        for x, z in ellipse(1, 1, n, p):
            full = 1 + 0.07 * soft * math.sin(math.pi * t) * (z > 0.5); q = V((x * w / 2 * s, h * t, -d / 2 - d / 2 * full * z * (0.65 + 0.35 * e)))
            f = 0.0022 * soft * noise.noise(q * 38 + V((seed, seed * 2, seed))) + 0.0011 * soft * noise.noise(q * 95 + V((seed, 0, 0))); ring.append(q + V((x, 0, -z)) * f)
        rings.append(ring)
    if (rings[m // 2][1] - rings[m // 2][0]).cross(rings[m // 2 + 1][0] - rings[m // 2][0]).dot(rings[m // 2][0] - V((0, h / 2, -d / 2))) < 0:      # faces outward
        rings = [r[::-1] for r in rings]
    loft(k, rings, lambda j, i: mat, cap=not open_)
    z, a, b = -d * 1.03, w / 2 * 0.90, h * 0.94
    k.tube([(-a, b, z * 0.96), (-a, h * 0.07, z * 0.97), (a, h * 0.07, z * 0.97), (a, b, z * 0.96)], 0.0017, 'strap', 6, bend=0.012)


def flap(k, w, h, d, down=0.62, mat='kit'):
    """The lid of a bag(): from its back edge over the top and down the front, with a pull strap."""
    path = [V((0, h * y, -d * z)) for y, z in ((0.965, 0.05), (1.012, 0.25), (1.030, 0.55), (1.010, 0.88), (0.945, 1.10), (0.85, 1.155), (down + 0.1, 1.165), (down, 1.15))]
    def at(u, v, o):
        s = min(0.99999, max(0, v)) * (len(path) - 1); i = int(s); t = s - i; a, b, c, e = path[max(0, i - 1)], path[i], path[i + 1], path[min(len(path) - 1, i + 2)]
        p = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3); g = ((c - a) * (1 - t) + (e - b) * t).normalized(); n = V((0, -g.z, g.y)); n = n if n.dot(p - V((0, h * 0.6, -d * 0.4))) > 0 else -n
        return p + n * (o - 0.0035 * abs(u) ** 6) + V((u * w * 0.515, 0, 0))
    lay(k, at, (-1, 1), (0, 1), 0.0034, mat, (22, 34), 0.07, lambda p, q: -0.0006 * (bell(p - 0.06, 0.018) + bell(p - 0.94, 0.018) + bell(q - 0.955, 0.014))); r = min(0.2, 0.011 / w * 2)
    lay(k, lambda u, v, o: at(u, v, o + 0.0030), (-r, r), (0.55, 0.985), 0.0022, 'strap', (8, 20), 0.2); k.box((-0.0095, h * down - 0.013, -d * 1.15 - 0.003), (0.0095, h * down + 0.004, -d * 1.15), 'strap', 0.001)


@contextlib.contextmanager
def frame(k, o, out, up=(0, 1, 0)):
    """Work with the wearer's surface as the z = 0 plane: -z is away from the body."""
    z = -V(out).normalized(); y = V(up); y = (y - z * y.dot(z)).normalized(); x = y.cross(z); m = Matrix((x, y, z)).transposed().to_4x4(); m.translation = V(o); k.xf.append(k.xf[-1] @ m)
    try:
        yield
    finally:
        k.xf.pop()


def stitches(k, at, path, mat='strap', r=0.0009):
    """A sewn line: short raised threads along points of a surface."""
    for (a, b), (c, d) in zip(path, path[1:]):
        n = max(1, round((V(at(a, b, 0)) - V(at(c, d, 0))).length / 0.0065)); pts = [V(at(a + (c - a) * i / n, b + (d - b) * i / n, r * 0.4)) for i in range(n + 1)]
        for p, q in zip(pts, pts[1:]):
            k.tube([p.lerp(q, 0.12), p.lerp(q, 0.80)], r, mat, 4, caps=False)
