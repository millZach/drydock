"""Lime plaster over masonry. Plain solids go in; one soft, uneven mass comes out, the way a hundred coats of whitewash leave a house:
corners rounded by hand, walls that swell a little, a curve where a wall meets the ground. Runs inside Blender.

Solids are written into a grid of cells half a voxel wide, the grid is blurred, and the surface is taken where it is half full. Flat faces stay
exactly where the solids put them; only edges and corners move. Every point also learns how dirty it is from what is around it.
Coordinates are the game's: y up, metres.
"""
import math

import bmesh
import bpy
import numpy as np
import openvdb

from export import refine

PAD = 0.4


def lattice(seed, n=32):
    return np.random.default_rng(seed).uniform(-1, 1, (n, n, n)).astype(np.float32)


LAT = [lattice(s) for s in range(4)]


def noise(p, size, seed=0):
    """Smooth noise, -1 to 1, with bumps about `size` metres apart."""
    g = LAT[seed % 4]; n = len(g)
    q = p / size + seed * 7.31; i = np.floor(q).astype(int); t = q - i; t = t * t * (3 - 2 * t); out = 0.0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
                out = out + g[(i[:, 0] + a) % n, (i[:, 1] + b) % n, (i[:, 2] + c) % n] * w
    return out * 1.5


def blur(a, s):
    """s: in voxels."""
    r = max(1, math.ceil(s * 2.6)); k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2); k /= k.sum()
    for ax in range(3):
        b = np.moveaxis(np.pad(a, [(r, r) if i == ax else (0, 0) for i in range(3)], mode='edge'), ax, 0); n = a.shape[ax]
        a = np.moveaxis(sum(b[j:j + n] * np.float32(w) for j, w in enumerate(k)), 0, ax)
    return a


class Lime:
    def __init__(self, name, lo, hi, seed=0, soft=(0.03, 0.06), swell=0.012, voxel=0.05):
        """lo, hi: the corner points everything lies between. soft: how round edges are, at least and at most. swell: how far walls wander."""
        self.name, self.seed, self.soft, self.swell, self.voxel = name, seed, soft, swell, voxel
        self.lo = np.floor((np.array(lo) - PAD) / voxel / 8) * voxel * 8          # neighbours share the same coarse grid
        self.n = np.ceil((np.array(hi) + PAD - self.lo) / voxel).astype(int)
        self.id = np.zeros(self.n * 2, np.uint8)
        self.kinds = [('', 0.0, 0.0, 0)]

    def kind(self, mat, grime=0.2, sink=0.0, tag=0):
        """sink: how far below the solid the surface lies (a bed of mortar under paving stones). tag: which house; each gets its own piece of the scan."""
        key = (mat, grime, sink, tag)
        if key not in self.kinds:
            self.kinds.append(key)
        return self.kinds.index(key)

    def _cells(self, a, b):
        i, j = (np.round((np.array(p) - self.lo) / self.voxel * 2).astype(int) for p in (np.minimum(a, b), np.maximum(a, b)))
        return tuple(slice(*np.clip((p, q), 0, n)) for p, q, n in zip(i, j, self.id.shape))

    def box(self, a, b, mat, **how):
        self.id[self._cells(a, b)] = self.kind(mat, **how)

    def shape(self, a, b, test, mat=None, **how):
        """Any shape inside the box a-b: test(x, y, z) says which points are in it. Without mat it is cut away."""
        at = self._cells(a, b); x, y, z = np.ix_(*[self.lo[i] + (np.arange(s.start, s.stop) + 0.5) * self.voxel / 2 for i, s in enumerate(at)])
        self.id[at] = np.where(test(x, y, z), self.kind(mat, **how) if mat else 0, self.id[at])

    def cut(self, a, b):
        self.id[self._cells(a, b)] = 0

    def at(self, field, p):
        """Field between voxel centres, trilinear."""
        q = np.clip((p - self.lo) / self.voxel - 0.5, 0, self.n - 1.001); i = q.astype(int); t = q - i; out = 0.0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
                    out = out + field[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * w
        return out

    def slope(self, field, p):
        e = self.voxel * 0.8
        d = np.stack([self.at(field, p + v) - self.at(field, p - v) for v in np.eye(3) * e], 1)
        return -d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)

    def which(self, p):
        i = np.clip(((p - self.lo) / self.voxel * 2).astype(int), 0, np.array(self.id.shape) - 1)
        return self.id[i[:, 0], i[:, 1], i[:, 2]]

    def drop(self, p, reach, step, down=True):
        """How far one can go straight down (or up) from p before meeting something."""
        out = np.full(len(p), reach)
        for d in np.arange(0, reach, step)[::-1]:
            out[self.which(p + (0, -d if down else d, 0)) > 0] = d
        return out

    def build(self, within=None, finest=0.34, adaptivity=0.12, keep=1.0, pick=None, level=(), drips=()):
        """within: the box to cut the surface off at, exactly, so that neighbours fit together. keep: the share of triangles
        that stays after the needless ones are merged. pick(p, n, mats): change the material of faces.
        level: (lo, hi, axis, at), where to cut faces in two, so that two colours can meet in a line. drips: front.drips()."""
        VOXEL = self.voxel; solid = (self.id > 0).reshape(self.n[0], 2, self.n[1], 2, self.n[2], 2).mean((1, 3, 5), dtype=np.float32)
        tight, wide, far = (blur(solid, s / VOXEL) for s in (*self.soft, 0.16))
        mid = [self.lo[i] + (np.arange(0, self.n[i], 8) + 0.5) * VOXEL for i in range(3)]             # softness changes slowly: work it out coarsely
        grid = np.stack(np.meshgrid(*mid, indexing='ij'), -1).reshape(-1, 3)
        mix = np.clip(noise(grid, 1.7, self.seed + 1) * 0.8 + 0.5, 0, 1).reshape([len(m) for m in mid])
        for ax in range(3):
            mix = np.repeat(mix, 8, ax).take(range(self.n[ax]), ax)
        f = tight + (wide - tight) * blur(mix.astype(np.float32), 0.15 / VOXEL)
        vdb = openvdb.FloatGrid(1.0); vdb.copyFromArray(1 - f)
        vdb.transform = openvdb.createLinearTransform(voxelSize=VOXEL)
        pts, tris, quads = vdb.convertToPolygons(isovalue=0.5, adaptivity=adaptivity)
        pts = pts + self.lo + VOXEL / 2
        me = bpy.data.meshes.new(self.name)
        faces = [list(map(int, q)) for q in quads] + [list(map(int, t)) for t in tris]
        c, n = self._faces(pts, faces)
        side = (n * self.slope(f, c)).sum(1)                                # the mesher winds one way for everything: find out which
        flip = np.median(side) < 0
        ok = np.ones(len(faces), bool)
        if within is not None:                                             # what could reach into the box; then the cut itself
            lo, hi = np.array(within); big = np.array([np.ptp(pts[q], 0).max() for q in faces])[:, None]; ok = ((c > lo - big) & (c < hi + big)).all(1)
        me.from_pydata(pts.tolist(), [], [q[::-1] if flip else q for q, k in zip(faces, ok) if k])
        if keep < 1:
            ob = bpy.data.objects.new('', me); bpy.context.scene.collection.objects.link(ob); ob.modifiers.new('', 'DECIMATE').ratio = keep
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob)
        if within is not None:
            bm = bmesh.new(); bm.from_mesh(me)
            for i in range(3):
                for s, at in ((-1, lo), (1, hi)):
                    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=[at[j] if j == i else 0 for j in range(3)], plane_no=[s * (j == i) for j in range(3)], clear_outer=True)
            for a, b, ax, at in level:
                fs = [q for q in bm.faces if all(a[i] < v < b[i] for i, v in enumerate(q.calc_center_median()) if i != ax)]
                bmesh.ops.bisect_plane(bm, geom=[*{v for q in fs for v in q.verts}, *{e for q in fs for e in q.edges}, *fs], plane_co=np.eye(3)[ax] * at, plane_no=np.eye(3)[ax])
            bm.to_mesh(me); bm.free()
        if within is not None:
            drips = [d for d in drips if ((np.array(d[:3]) > lo - 1) & (np.array(d[:3]) < hi + 1)).all()]
        def longest(mid, flat):                                            # floors are covered with stones; where water runs, dirt needs room to lie
            out = np.where(flat, finest * 3, finest)
            for x, y, z, ax, wide, long, _ in drips:
                on = (np.abs(mid[:, 0] - x) < (wide * 1.5 if ax == 'x' else 0.25)) & (np.abs(mid[:, 2] - z) < (0.25 if ax == 'x' else wide * 1.5)) & (np.abs(mid[:, 1] - y + long / 2) < long / 2 + 0.1); out[on] = np.minimum(out[on], max(0.12, wide))
            return out
        refine(me, longest)
        co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        for _ in range(3):                                                 # back onto the surface after splitting
            g = np.stack([self.at(f, co + v) - self.at(f, co - v) for v in np.eye(3) * VOXEL * 0.6], 1) / (VOXEL * 1.2); s = np.maximum((g * g).sum(1), 1.0)
            co = co - g * np.clip((self.at(f, co) - 0.5) / s, -0.4 * VOXEL, 0.4 * VOXEL)[:, None]
        n = self.slope(f, co)
        ids = np.maximum(self.which(co - n * VOXEL * 0.6), self.which(co - n * VOXEL * 1.2))
        sink = np.array([k[2] for k in self.kinds])[ids]; own = np.array([k[1] for k in self.kinds])[ids]
        def wander(p):
            return (noise(p, 2.6, self.seed) * 0.55 + noise(p, 0.9, self.seed + 2) * 0.35 + noise(p, 0.38, self.seed + 3) * 0.14) * self.swell
        e = 0.05; w = wander(co) * (sink == 0)
        grad = np.stack([wander(co + v) - wander(co - v) for v in np.eye(3) * e], 1) / (2 * e) * (sink == 0)[:, None]
        grad -= n * (grad * n).sum(1, keepdims=True)
        nn = n - grad; nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        # dirt: splashed up from the ground, settled on top, run down from ledges, kept in corners; edges get knocked
        out = co + n * 0.09; wall = 1 - np.clip(np.abs(n[:, 1]) * 1.4, 0, 1)
        low, above = self.drop(out, 1.6, 0.05), self.drop(out, 1.2, 0.05, down=False)
        shut = np.clip(self.at(far, co + n * 0.14) * 3.2, 0, 1); open_ = np.clip((0.5 - self.at(far, co)) * 5, 0, 1)
        grime = own + wall * (0.75 * np.exp(-low / 0.22) + 0.22 * np.exp(-low / 0.8)) + wall * 0.35 * np.exp(-((above - 0.35) / 0.4) ** 2) * (above < 1.15) + 0.35 * np.clip(n[:, 1], 0, 1) * (sink == 0) + 0.3 * shut
        for x, y, z, ax, wide, long, much in drips:                        # what the rain leaves below spouts and sills
            side, off, d = (co[:, 0] - x, co[:, 2] - z, y - co[:, 1]) if ax == 'x' else (co[:, 2] - z, co[:, 0] - x, y - co[:, 1])
            on = (np.abs(off) < 0.2) & (d > -0.03) & (d < long * 1.6) & (np.abs(side) < wide * 3)
            if on.any():
                grime[on] += wall[on] * much * np.exp(-((side[on] + 0.03 * np.sin(d[on] * 5)) / (wide * (1 + 0.5 * d[on] / long))) ** 2) * np.exp(-(d[on] / long) ** 2)
        grime = np.clip(grime + noise(co, 1.3, self.seed + 1) * 0.12, 0, 1)
        co = co + n * (w - sink)[:, None]
        me.vertices.foreach_set('co', co.ravel())
        return self._finish(me, co, nn, ids, np.clip(open_, 0, 1), grime, pick)

    @staticmethod
    def _faces(p, faces):
        c = np.array([p[q].mean(0) for q in faces]); n = np.array([np.cross(p[q[1]] - p[q[0]], p[q[2]] - p[q[0]]) for q in faces])
        return c, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    def _finish(self, me, co, nn, ids, wear, grime, pick):
        count = len(me.polygons); loops = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', loops)
        totals = np.empty(count, np.int32); me.polygons.foreach_get('loop_total', totals); first = np.concatenate([[0], np.cumsum(totals)[:-1]])
        fn = np.add.reduceat(nn[loops], first) / totals[:, None]; mid = np.add.reduceat(co[loops], first) / totals[:, None]
        face = self.which(mid - fn * self.voxel * 0.6)                      # what lies under its middle; at a sharp edge, under most of its corners
        face = np.where(face > 0, face, [np.bincount(ids[loops[a:a + t]]).argmax() for a, t in zip(first, totals)])
        mats = np.array([k[0] for k in self.kinds], object)[face]
        mats[mats == ''] = self.kinds[1][0]
        if pick:
            mats = pick(mid, fn, mats)
        tag = np.array([k[3] for k in self.kinds])[face]; names = sorted(set(mats))
        for m in names:
            me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
        me.polygons.foreach_set('material_index', np.array([names.index(m) for m in mats], np.int32))
        col = np.zeros((len(loops), 4), np.float32); col[:, 0] = wear[loops]; col[:, 1] = grime[loops]; col[:, 3] = 1
        finish(me, co[loops], nn[loops], np.abs(fn).argmax(1), (tag * 37 + self.seed) % 200, col, totals)
        ob = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(ob)
        return ob


def finish(me, co, no, axis, part, col, totals):
    """The attributes art/export.py reads, for a mesh that brings its own normals. co and no: one row per corner, game axes."""
    face = np.repeat(np.arange(len(totals)), totals); ax = np.asarray(axis)[face]
    uv = np.where((ax == 0)[:, None], co[:, [2, 1]], np.where((ax == 1)[:, None], co[:, [0, 2]], co[:, [0, 1]]))
    uv = uv + np.modf((np.asarray(part)[face] % 256)[:, None] * np.array([[0.618034, 0.754878]]))[0] * 7
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel())
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', col.astype(np.float32).ravel())
    for key, val in (('axis', axis), ('part', part), ('soft', np.zeros(len(totals)))):
        me.attributes.new(key, 'INT', 'FACE').data.foreach_set('value', np.asarray(val).astype(np.int32))
    me.attributes.new('own', 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', np.asarray(no, np.float32).ravel())
    v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    me.vertices.foreach_set('co', np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).ravel()); me.update()
    me.normals_split_custom_set(np.stack([no[:, 0], -no[:, 2], no[:, 1]], 1).tolist())
