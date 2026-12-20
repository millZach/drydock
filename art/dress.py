"""Takes the soldier's clothes and kit from the stance they are made in to the resting skeleton the game loads, so that
the game's own skinning puts every fold back exactly where it was solved. Runs in Blender (no scipy there)."""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def quantize(w):
    """The four strongest bones per point, as the bytes the game reads: n x 8, bones then shares that add up to 255."""
    top = np.argsort(-w, 1)[:, :4]; s = np.take_along_axis(w, top, 1); s = s / s.sum(1, keepdims=True) * 255; b = np.floor(s); rest = (255 - b.sum(1)).astype(int)
    order = np.argsort(-(s - b), 1); rank = np.argsort(order, 1); b += rank < rest[:, None]
    return np.concatenate([np.where(b > 0, top, 0), b], 1).astype(np.uint8)


class Dress:
    def __init__(self, joints, matrices, suits):
        """suits: name -> {rest, p, n (draped points and normals), q, w}"""
        self.j, self.m, self.suits = joints, matrices, suits; self.off = matrices[:, :, 3] - np.einsum('bij,bj->bi', matrices[:, :, :3], joints)
        for s in suits.values():
            t = np.concatenate([s['q'][:, [0, 1, 2]], s['q'][:, [0, 2, 3]]]); s['tri'] = t; s['tree'] = BVHTree.FromPolygons(s['rest'].tolist(), t.tolist()); s['n0'] = normals(s['rest'], s['q'])

    def blend(self, b8):
        """One matrix and offset per point, exactly as the game will blend them."""
        s = b8[:, 4:].astype(float) / 255
        return np.einsum('nk,nkij->nij', s, self.m[b8[:, :4], :, :3]), np.einsum('nk,nki->ni', s, self.off[b8[:, :4]])

    def rest(self, p, n, b8):
        """Where a point of the stance lies on the resting skeleton."""
        a, o = self.blend(b8); inv = np.linalg.inv(a); r = np.einsum('nij,nj->ni', inv, n)
        return np.einsum('nij,nj->ni', inv, p - o), r / np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-12)

    def stand(self, p, n, b8):
        a, o = self.blend(b8); r = np.einsum('nij,nj->ni', a, n)
        return np.einsum('nij,nj->ni', a, p) + o, r / np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-12)

    bones = staticmethod(quantize)

    def seat(self, name, p):
        """Where places on the smooth suit went: -> nearest point of it, that point on the folded one, the turn, bones."""
        s = self.suits[name]; hit = [s['tree'].find_nearest(Vector(c)) for c in p]; loc = np.array([h[0] for h in hit]); t = s['tri'][[h[2] for h in hit]]
        a, b, c = (s['rest'][t[:, i]] for i in range(3)); ab, ac, ap = b - a, c - a, loc - a; d00, d01, d11, d20, d21 = ((x * y).sum(1) for x, y in ((ab, ab), (ab, ac), (ac, ac), (ap, ab), (ap, ac)))
        k = np.maximum(d00 * d11 - d01 * d01, 1e-18); v = np.clip((d11 * d20 - d01 * d21) / k, 0, 1); u = np.clip((d00 * d21 - d01 * d20) / k, 0, 1); share = np.stack([np.clip(1 - u - v, 0, 1), v, u], 1); share /= share.sum(1, keepdims=True)
        at = lambda x: np.einsum('nk,nki->ni', share, x[t]); b8 = quantize(at(s['w'])); m, _ = self.blend(b8)
        u0, _, vt = np.linalg.svd(m); turn = u0 @ vt; flat = np.linalg.det(turn) < 0; turn[flat] = (u0[flat] * (1, 1, -1)) @ vt[flat]
        n0, n1 = at(s['n0']), at(s['soft_n']); n0 /= np.linalg.norm(n0, axis=1, keepdims=True); n1 /= np.linalg.norm(n1, axis=1, keepdims=True); f = np.einsum('nij,nj->ni', turn, n0)
        x = np.cross(f, n1); co = np.clip((f * n1).sum(1), -0.9, 1)[:, None]                               # the smallest turn that brings the old normal onto the new one
        tilt = lambda q: q * co + np.cross(x, q) + x * (x * q).sum(1, keepdims=True) / (1 + co)
        return loc, at(s['soft']), np.stack([tilt(turn[:, :, i]) for i in range(3)], 2), b8

    def lay(self, name, p, n, at=None):
        """Things modeled on the smooth suit, laid on the folded one: -> points and normals in the stance, bones.
        With at, all of it goes stiffly where that one place went, and stays with the one bone that is strongest there."""
        loc, to, turn, b8 = self.seat(name, p if at is None else np.array([at], float))
        if at is not None:
            b8 = np.array([[b8[0, np.argmax(b8[0, 4:])], 0, 0, 0, 255, 0, 0, 0]], np.uint8)
        b8 = np.broadcast_to(b8, (len(p), 8)); turn = np.broadcast_to(turn, (len(p), 3, 3))
        return to + np.einsum('nij,nj->ni', turn, p - loc), np.einsum('nij,nj->ni', turn, n), b8

    def wear(self, a, binds, bones):
        """a: the exporter's arrays, modeled at rest. -> the same at rest, bones, and the stance to work out shade in."""
        co, no, part = a[0].copy(), a[1].copy(), a[3]; b8 = np.zeros((len(co), 8), np.uint8); sp, sn = co.copy(), no.copy()
        key, first, back = np.unique(np.column_stack([np.round(co / 1e-5).astype(np.int64), np.round(no / 1e-3).astype(np.int64), part]), axis=0, return_index=True, return_inverse=True); back = back.ravel()
        p, n, parts = co[first], no[first], part[first]; B, P, N = np.zeros((len(p), 8), np.uint8), p.copy(), n.copy(); kinds = {}
        for i in np.unique(parts):
            b = binds[int(i)]; kinds.setdefault(None if callable(b) else b, []).append(i)
        free = np.nonzero(np.isin(parts, kinds.pop(None, [])))[0]
        if len(free):
            w = np.zeros((len(free), bones))
            for r, i in enumerate(free):
                x, y, s = binds[int(parts[i])](Vector(p[i])); w[r, x] += 1 - s; w[r, y] += s
            B[free] = quantize(w); P[free], N[free] = self.stand(p[free], n[free], B[free])
        for b, ids in kinds.items():
            i = np.nonzero(np.isin(parts, ids))[0]; P[i], N[i], B[i] = self.lay(b, p[i], n[i]) if isinstance(b, str) else self.lay(b[0], p[i], n[i], *b[1:]); p[i], n[i] = self.rest(P[i], N[i], B[i])
        return (p[back], n[back], *a[2:]), B[back], P[back], N[back]


def normals(v, quads):
    n = np.cross(v[quads[:, 2]] - v[quads[:, 0]], v[quads[:, 3]] - v[quads[:, 1]]); out = np.zeros_like(v); np.add.at(out, quads.ravel(), np.repeat(n, 4, 0))
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def soften(v, quads, rounds):
    """The same cloth with its small folds ironed out: what a strap or a patch rests on."""
    e = np.unique(np.sort(np.stack([quads, np.roll(quads, -1, 1)], -1).reshape(-1, 2), 1), axis=0); count = np.bincount(e.ravel(), minlength=len(v))[:, None]
    for _ in range(rounds):
        s = np.zeros_like(v); np.add.at(s, e[:, 0], v[e[:, 1]]); np.add.at(s, e[:, 1], v[e[:, 0]]); v = v + 0.6 * (s / np.maximum(count, 1) - v)
    return v
