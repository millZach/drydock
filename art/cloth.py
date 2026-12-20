"""Clothes that fold like clothes. A garment is a smooth suit a little bigger than the body, cut too long in the limbs.
Put on a body in the stance it is seen in, the spare cloth has to go somewhere: big folds are solved first on a coarse
net, then smaller ones on finer nets (art/drape.mjs does the solving). Results are cached in art/build."""
import hashlib
import json
import pathlib
import struct
import subprocess

import numpy as np
from scipy.spatial import cKDTree

import human

ART = pathlib.Path(__file__).parent; BUILD = ART / 'build'

def subdivide(v, quads, corner=(), smooth=True):
    """One round of Catmull-Clark on quads. The old points keep their numbers. corner: per-corner values, split evenly."""
    quads = np.asarray(quads); n = len(v); e = np.stack([quads, np.roll(quads, -1, 1)], -1).reshape(-1, 2)
    key, back, count = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True); back = back.reshape(-1, 4); edge = count == 1
    fp = v[quads].mean(1); mid = v[key].mean(1); ep = mid.copy()
    if smooth:
        s = np.zeros_like(ep); np.add.at(s, back.ravel(), np.repeat(fp, 4, 0)); ep[~edge] = (mid[~edge] * 2 + s[~edge]) / 4
        val = np.zeros(n); np.add.at(val, key.ravel(), 1); F = np.zeros((n, 3)); fc = np.zeros(n); np.add.at(F, quads.ravel(), np.repeat(fp, 4, 0)); np.add.at(fc, quads.ravel(), 1)
        M = np.zeros((n, 3)); np.add.at(M, key.ravel(), np.repeat(mid, 2, 0)); k = np.maximum(val, 1)[:, None]
        out = (F / np.maximum(fc, 1)[:, None] + 2 * M / k + (k - 3) * v) / k
        rim = np.unique(key[edge]); R = np.zeros((n, 3)); np.add.at(R, key[edge].ravel(), v[key[edge][:, ::-1]].reshape(-1, 3)); out[rim] = v[rim] * 0.75 + R[rim] / 8; out[fc == 0] = v[fc == 0]
    else:
        out = v
    a = n + back; c = n + len(key) + np.arange(len(quads)); b = np.roll(a, 1, 1)
    q = np.stack([quads, a, np.repeat(c[:, None], 4, 1), b], -1).reshape(-1, 4)
    cs = []
    for u in corner:
        m1 = (u + np.roll(u, -1, 1)) / 2; cen = np.repeat(u.mean(1)[:, None], 4, 1); cs.append(np.stack([u, m1, cen, np.roll(m1, 1, 1)], 2).reshape(-1, 4, u.shape[-1]))
    return np.concatenate([out, ep, fp]), q, cs


def spread(w, quads):
    """Carry per-point values through the same round."""
    quads = np.asarray(quads); e = np.unique(np.sort(np.stack([quads, np.roll(quads, -1, 1)], -1).reshape(-1, 2), 1), axis=0)
    return np.concatenate([w, w[e].mean(1), w[quads].mean(1)])


def normals(v, quads):
    n = np.cross(v[quads[:, 2]] - v[quads[:, 0]], v[quads[:, 3]] - v[quads[:, 1]]); out = np.zeros_like(v); np.add.at(out, quads.ravel(), np.repeat(n, 4, 0))
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def solid(v, quads, balls=(), cell=0.005, reach=0.06):
    """Distance to a body, negative inside, on a grid. balls: (centre, radius) to fill out joints that thin when they bend."""
    tag = hashlib.sha1(np.round(v, 5).tobytes() + repr((np.round([[*c, r] for c, r in balls], 5).tolist(), cell, reach)).encode()).hexdigest()[:14]; kept = BUILD / f'solid-{tag}.npz'
    if kept.exists():
        z = np.load(kept); return {'sdf': z['sdf'], 'dims': z['dims'].tolist(), 'origin': z['origin'].tolist(), 'cell': cell}
    pts, nrm = [], []; n = normals(v, quads); p = v[quads]; pn = n[quads]; k = 12                       # the surface as dense points with normals
    for a in (np.arange(k) + 0.5) / k:
        for b in (np.arange(k) + 0.5) / k:
            w = np.array([(1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b]); pts.append(np.einsum('k,nkj->nj', w, p)); nrm.append(np.einsum('k,nkj->nj', w, pn))
    pts, nrm = np.concatenate(pts), np.concatenate(nrm); lo, hi = pts.min(0) - reach, pts.max(0) + reach; dims = np.ceil((hi - lo) / cell).astype(int) + 1
    grid = np.stack(np.meshgrid(*[lo[i] + np.arange(dims[i]) * cell for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    d, i = cKDTree(pts).query(grid, k=1, workers=-1, distance_upper_bound=reach * 1.8); far = ~np.isfinite(d); i[far] = 0
    side = np.einsum('ij,ij->i', grid - pts[i], nrm[i]); out = np.where(far, reach * 1.8, np.copysign(d, side))
    for c, r in balls:
        out = np.minimum(out, np.linalg.norm(grid - c, axis=1) - r)
    np.savez(kept, sdf=out.astype(np.float32), dims=dims, origin=lo)
    return {'sdf': out.astype(np.float32), 'dims': dims.tolist(), 'origin': lo.tolist(), 'cell': cell}


def threads(cut, quads, opt):
    """What holds cloth together: along each thread, across each square, and two steps along a thread so it resists a crease."""
    e = np.stack([quads, np.roll(quads, -1, 1)], -1).reshape(-1, 2); key, back, count = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True); back = back.ravel()
    diag = np.concatenate([quads[:, [0, 2]], quads[:, [1, 3]]])
    quad, slot = np.divmod(np.argsort(back, kind='stable'), 4); at = np.concatenate([[0], np.cumsum(count)[:-1]])[count == 2]; pairs = []
    for s in (0, 1):                                                      # the points beyond each end of a shared edge, one in each square
        ends = []
        for j in (0, 1):
            Q, S = quad[at + j], slot[at + j]; u = key[count == 2][:, s]; first = quads[Q, S] == u; ends.append(np.where(first, quads[Q, (S + 3) % 4], quads[Q, (S + 2) % 4]))
        pairs.append(np.stack(ends, 1))
    bend = np.unique(np.sort(np.concatenate(pairs), 1), axis=0); c = np.concatenate([key, diag, bend]); sizes = [len(key), len(diag), len(bend)]
    part = lambda k: np.repeat([opt[k], opt[k] * opt['shear'], 0.0 if k == 'tight' else opt['bend']], sizes)
    return {'ci': c[:, 0].astype(np.int32), 'cj': c[:, 1].astype(np.int32), 'rest': np.linalg.norm(cut[c[:, 0]] - cut[c[:, 1]], axis=1), 'tight': part('tight'), 'slack': part('slack')}


def solve(x, aim, cut, pin, quads, body, opt):
    arrays = {'x': x, 'aim': aim, 'cut': cut, 'pin': pin, **threads(cut, quads, opt), 'sdf': body['sdf']}; table, blob = {}, b''
    for k, v in arrays.items():
        v = np.ascontiguousarray(v); v = v if v.dtype in (np.int32, np.float32) else v.astype(np.float64); blob += b'\0' * (-len(blob) % 8); table[k] = [{'f': 'f', 'i': 'i'}[v.dtype.kind] + str(v.dtype.itemsize), len(blob), int(v.size)]; blob += v.tobytes()
    head = json.dumps({'arrays': table, 'opt': {**opt, **{k: body[k] for k in ('dims', 'origin', 'cell')}}}).encode(); head += b' ' * (-len(head) % 8)
    tag = hashlib.sha1(head + blob + (ART / 'drape.mjs').read_bytes()).hexdigest()[:14]; out = BUILD / f'cloth-{tag}.bin'
    if not out.exists():
        job = BUILD / f'job-{tag}.bin'; job.write_bytes(struct.pack('<II', len(head), 0) + head + blob); subprocess.run(['node', str(ART / 'drape.mjs'), str(job), str(out)], check=True); job.unlink()
    return np.frombuffer(out.read_bytes(), np.float64).reshape(-1, 3).copy()
