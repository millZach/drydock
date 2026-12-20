"""Plants and pots for Hill Town. Leaves are real little surfaces, folded along the middle, thousands to a plant; light comes through
them (`thin` in client/maps/hilltown.json). Nothing here stops a bullet except the pots."""
import math

import bpy
import numpy as np

from lime import finish, noise


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


# half the outline of a leaf: how far along it, how far out
SHAPES = {'plain': ((0.42, 1.0),), 'round': ((0.2, 0.8), (0.62, 0.86)), 'vine': ((0.0, 0.72), (0.38, 1.04), (0.7, 0.5))}


class Green:
    """Collects leaves and makes one mesh of them."""

    def __init__(self, name, seed=0, flip=False):
        """flip: it is drawn for x > 0 and stands in the west."""
        self.name, self.r, self.rows, self.flip = name, np.random.default_rng(seed), [], flip

    def leaves(self, p, along, face, size, wide, mat, body=None, grime=0.2, shape='plain'):
        """One leaf per row: its stem at p, its tip toward `along`, its upper side toward `face`. body: which way the bush as a whole faces there."""
        n = len(p)
        if not n:
            return
        a = unit(along); f = unit(face - a * (face * a).sum(1, keepdims=True)); s = np.cross(a, f); L = np.broadcast_to(size, n)[:, None]; W = L * wide * 0.5; fold, curl = self.r.uniform(0.2, 0.75, (n, 1)), self.r.uniform(0.0, 0.34, (n, 1)); half = SHAPES[shape]; m = len(half)
        rim = lambda e: [p + a * L * t + f * (W * o * fold - L * curl * t * t) + s * W * o * e for t, o in half]; v = np.stack([p, *rim(1), p + a * L * (1 - curl * 0.3) - f * L * curl, *rim(-1)[::-1]], 1)               # stem, right side, tip, left side
        tri = np.array([(0, i, i + 1) for i in range(1, 2 * m + 1)]); flat = np.cross(v[:, tri[:, 1]] - v[:, :1], v[:, tri[:, 2]] - v[:, :1]); no = np.zeros_like(v)
        for j, q in enumerate(tri):
            no[:, q] += flat[:, j, None]
        no = unit(no); no *= np.sign((no * f[:, None]).sum(2, keepdims=True) + 1e-9)
        if body is not None:
            no = unit(no * 0.5 + unit(body)[:, None] * 0.75)
        self.rows.append((v, no, tri, (flat.sum(1) * f).sum(1) < 0, mat, np.broadcast_to(grime, n)))

    def build(self):
        names = sorted({r[4] for r in self.rows}); way = np.array((-1.0 if self.flip else 1.0, 1, 1)); co, nn, mat, grime, part = [], [], [], [], []
        for v, no, tri, swap, m, dirt in self.rows:                        # one row per corner of a face
            n = len(v); idx = np.where((swap != self.flip)[:, None, None], tri[:, ::-1], tri).reshape(n, -1); row = np.arange(n)[:, None]; t = len(tri)
            co.append((v[row, idx] * way).reshape(-1, 3)); nn.append((no[row, idx] * way).reshape(-1, 3)); mat.append(np.full(n * t, names.index(m))); grime.append(np.repeat(dirt, t * 3)); part.append(np.repeat(self.r.integers(0, 250, n), t))
        co, nn, mat, grime, part = (np.concatenate(q) for q in (co, nn, mat, grime, part)); n = len(mat)
        me = bpy.data.meshes.new(self.name); me.from_pydata(co.tolist(), [], np.arange(n * 3).reshape(-1, 3).tolist())
        for m in names:
            me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
        me.polygons.foreach_set('material_index', mat.astype(np.int32)); col = np.zeros((len(co), 4)); col[:, 1] = grime; col[:, 3] = 1
        finish(me, co, nn, np.abs(nn.reshape(-1, 3, 3).sum(1)).argmax(1), part, col, np.full(n, 3))
        ob = bpy.data.objects.new(self.name, me); ob['thin'] = 1; bpy.context.scene.collection.objects.link(ob)
        return ob


def bush(g, blobs, count, size=(0.026, 0.05), flower=0.52, mats=('bract', 'bract_pale', 'leaf', 'leaf_dry'), behind=None, droop=0.35, wide=0.72, shape='plain'):
    """Leaves over a heap of blobs (x, y, z, rx, ry, rz). flower: how much of the outside is in bloom. behind(p): where leaves may not be."""
    r = g.r; b = np.array(blobs, float); area = (b[:, 3] * b[:, 4] + b[:, 4] * b[:, 5] + b[:, 3] * b[:, 5]); pick = r.choice(len(b), int(count * 1.9), p=area / area.sum())
    d = unit(r.normal(size=(len(pick), 3))); d[:, 1] += 0.15; d = unit(d); c, rad = b[pick, :3], b[pick, 3:]
    lump = 1 + 0.22 * noise(c + d * rad * 0.9, 0.3, 5) + 0.10 * noise(c + d * rad, 0.11, 6)
    depth = 1 - r.random(len(pick)) ** 2.2 * 0.5; p = c + d * rad * (lump * depth)[:, None]; out = unit(d / rad)
    q = ((p[:, None] - b[None, :, :3]) / b[None, :, 3:]); inside = (q ** 2).sum(2); inside[np.arange(len(p)), pick] = 9
    ok = inside.min(1) > 0.62
    if behind is not None:
        ok &= ~behind(p)
    p, out, depth = p[ok][:count], out[ok][:count], depth[ok][:count]; n = len(p)
    bloom = noise(p, 0.42, 7) * 0.55 + r.normal(0, 0.22, n) + (depth - 0.86) * 2.2; cut = np.quantile(bloom, 1 - flower); red = bloom > cut
    tilt = r.normal(size=(n, 3)); face = unit(out + tilt * 0.55); along = unit(tilt - out * (tilt * out).sum(1, keepdims=True) + (0, -droop, 0) + out * 0.25)
    L = r.uniform(*size, n); pale = r.random(n) < 0.3; dry = r.random(n) < 0.14
    for m, at, w in ((mats[0], red & ~pale, wide), (mats[1], red & pale, wide), (mats[2], ~red & ~dry, 0.62), (mats[3], ~red & dry, 0.62)):
        g.leaves(p[at], along[at], face[at], L[at] * (1 if w == wide else 1.25), w, m, out[at], grime=0.1 + 0.7 * (1 - depth[at]), shape=shape)


def shoot(g, path, every=0.026, size=0.045, flower=0.4, mats=('bract', 'leaf')):
    """Leaves along a hanging or climbing twig (points)."""
    q = np.array(path, float); seg = np.linalg.norm(np.diff(q, axis=0), axis=1); s = np.concatenate([[0], np.cumsum(seg)]); n = max(2, int(s[-1] / every)); t = np.linspace(0, s[-1], n)
    p = np.stack([np.interp(t, s, q[:, i]) for i in range(3)], 1); d = unit(np.gradient(p, axis=0)); r = g.r
    side = unit(np.cross(d, r.normal(size=(n, 3)))); red = r.random(n) < np.linspace(flower * 0.4, flower * 1.6, n); L = size * r.uniform(0.7, 1.2, n) * np.linspace(1.1, 0.7, n)
    for m, at in ((mats[0], red), (mats[1], ~red)):
        g.leaves(p[at], side[at] + d[at] * 0.6, np.cross(side[at], d[at]) + (0, 0.5, 0), L[at], 0.8, m, shape='round')


def vine(k, points, r0=0.028, r1=0.006, mat='wood'):
    """A woody stem through points, thinner toward the end, never quite straight."""
    from kit import V, frame
    p = [V(q) for q in points]; out = []
    for i in range(len(p) - 1):                                            # Catmull-Rom
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        n = 6 if r0 > 0.015 else 2
        for j in range(n):
            t = j / n; out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) + V([k.rng.gauss(0, 0.004) for _ in range(3)]))
    out.append(p[-1]); seg, pts, faces, u = 7 if r0 > 0.015 else 4, [], [], None
    for i, q in enumerate(out):
        d = (out[min(i + 1, len(out) - 1)] - out[max(i - 1, 0)]).normalized(); u = frame(d)[0] if u is None else (u - d * u.dot(d)).normalized(); w = d.cross(u); rad = r0 + (r1 - r0) * (i / (len(out) - 1)) ** 0.7
        pts += [q + (u * math.cos(a) + w * math.sin(a)) * rad * k.rng.uniform(0.85, 1.15) for a in [2 * math.pi * j / seg for j in range(seg)]]
    for i in range(len(out) - 1):
        faces += [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for j in range(seg)]
    k.piece(pts, faces, mat)


def pot(k, r=0.2, h=0.36, kind='rim', mat='clay'):
    """A clay pot, earth and all, standing on y = 0. Returns the height of the earth."""
    k.grime = k.rng.uniform(0.2, 0.7)
    prof = {
        'rim': [(0, 0), (r * 0.64, 0), (r * 0.67, 0.012), (r * 0.9, h * 0.74), (r * 0.92, h * 0.76), (r * 1.0, h * 0.77), (r * 1.02, h * 0.8), (r * 1.02, h * 0.97), (r * 0.99, h), (r * 0.9, h), (r * 0.87, h * 0.96), (r * 0.84, h * 0.86), (0, h * 0.86)],
        'belly': [(0, 0), (r * 0.5, 0), (r * 0.54, 0.015), (r * 0.82, h * 0.22), (r * 1.0, h * 0.5), (r * 0.96, h * 0.7), (r * 0.72, h * 0.88), (r * 0.7, h * 0.92), (r * 0.82, h * 0.97), (r * 0.8, h), (r * 0.66, h), (r * 0.6, h * 0.93), (0, h * 0.9)],
    }[kind]
    k.lathe((0, 0, 0), (0, 1, 0), prof[:-2] + [prof[-2]], mat, 16, caps=False)
    k.grime = 0.9; k.lathe((0, prof[-1][1], 0), (0, 1, 0), [(prof[-2][0] * 1.01, 0), (0.0, 0.012)], 'earth', 12, caps=False)
    return prof[-1][1]


def trough(k, w, h=0.26, d=0.145, mat='clay'):
    """A long narrow pot that stands along a wall (z = 0), shallow enough that nobody walks into it."""
    k.grime = k.rng.uniform(0.2, 0.7); k.box((-w / 2, 0, 0.004), (w / 2, h, d), mat, 0.012); k.box((-w / 2 - 0.012, h - 0.045, 0.002), (w / 2 + 0.012, h + 0.004, d + 0.008), mat, 0.01); k.grime = 0.9; k.box((-w / 2 + 0.02, h - 0.02, 0.02), (w / 2 - 0.02, h + 0.008, d - 0.015), 'earth', 0)


def hung(k, r=0.085, h=0.15, mat='clay'):
    """A pot in an iron ring on a wall: the wall's face at z = 0, the foot of the pot at y = 0."""
    with k.at(0, 0, r + 0.02):
        pot(k, r, h, 'rim', mat)
    k.grime = 0.5; y = h * 0.72; k.tube([(math.sin(t * math.pi / 6) * r * 0.98, y, r + 0.02 + math.cos(t * math.pi / 6) * r * 0.98) for t in range(13)], 0.005, 'iron', 4, caps=False); k.box((-0.012, y - 0.03, 0), (0.012, y + 0.05, 0.02), 'iron', 0)


def tree(k, g, x, y, z, high=2.3, spread=1.15, leaves=7000, kind='olive', stem=1.59):
    """A small old tree that stands at (x, y, z) and branches above `stem`, over people's heads. Its trunk is in the collision."""
    r = k.rng; t = stem; k.grime = 0.6; vine(k, [(x, y - 0.1, z), (x + 0.004, y + t * 0.35, z - 0.004), (x - 0.004, y + t * 0.7, z + 0.004), (x, y + t, z)], 0.135, 0.115, 'wood'); k.lathe((x, y + t - 0.04, z), (0, 1, 0), [(0.116, 0), (0.118, 0.04), (0.105, 0.08), (0.07, 0.115), (0, 0.13)], 'wood', 12, caps=False); blobs = []            # the limbs are slim: they stop no bullet, so they may not hide a head
    for i in range(5):
        a = i * 2 * math.pi / 5 + r.uniform(-0.3, 0.3); e = spread * r.uniform(0.5, 0.72); p = (x + math.cos(a) * e, y + high + r.uniform(0.15, 0.6), z + math.sin(a) * e)
        vine(k, [(x + math.cos(a) * 0.05, y + t - 0.12, z + math.sin(a) * 0.05), (x + math.cos(a) * e * 0.4, y + t + (p[1] - y - t) * 0.55, z + math.sin(a) * e * 0.4), p], 0.036, 0.011, 'wood'); q = spread * r.uniform(0.42, 0.56); blobs.append((*p, q, q * 0.72, q))
    blobs.append((x, y + high + 0.75, z, spread * 0.6, spread * 0.45, spread * 0.6))
    if kind == 'olive':
        bush(g, blobs, leaves, size=(0.055, 0.105), flower=0.62, mats=('leaf_dry', 'leaf_dry', 'leaf', 'leaf_dry'), droop=0.1, wide=0.3)
    else:
        bush(g, blobs, leaves, size=(0.08, 0.14), flower=0.45, mats=('leaf', 'leaf', 'leaf', 'leaf_dry'), droop=0.3, wide=0.5, shape='round')
        for i in range(46):
            b = blobs[r.randrange(len(blobs))]; d = V3(r.gauss(0, 1), r.uniform(-1.4, 0.5), r.gauss(0, 1)); q = [b[j] + d[j] * b[3 + j] * 0.97 for j in range(3)]; k.grime = r.uniform(0, 0.3)
            k.lathe(q, (r.gauss(0, 0.2), -1, r.gauss(0, 0.2)), [(0.008, 0), (0.03, 0.012), (0.04, 0.042), (0.03, 0.072), (0, 0.088)], 'citrus', 8, caps=False)


def V3(*p):
    n = math.sqrt(sum(a * a for a in p)) or 1; return [a / n for a in p]


def bed(g, x0, x1, z0, z1, y, count, size=0.2, flower=0.35, mats=('bract_pale', 'bract_pale', 'leaf_dry', 'leaf')):
    """Low herbs in tufts over a strip of earth."""
    r = g.r; n = max(1, int((x1 - x0) * (z1 - z0) / (size * size * 1.6))); p = np.stack([r.uniform(x0 + size, x1 - size, n), np.full(n, y + size * 0.7), r.uniform(z0 + size, z1 - size, n)], 1); s = r.uniform(0.7, 1.25, n) * size
    bush(g, [(*q, e, e * 0.95, e) for q, e in zip(p, s)], count, size=(0.04, 0.085), flower=flower, mats=mats, droop=-0.5, wide=0.4)
