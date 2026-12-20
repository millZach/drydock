"""Parts kit for everything modeled in the dock. Runs inside Blender 5.2.

Coordinates are the game's: x along the dock, y up, z across, metres. build() turns them into
Blender's z-up. Every part carries two things the material needs:
  wear   1 on bevelled edges, where paint goes first (written by the primitives themselves)
  grime  0..1, how old and dirty this part is (Kit.grime, default 0.35)
and a UV map in metres, offset per part so no two plates show the same scratch.

    k = Kit('container')
    with k.at(x=9, z=9.5):
        k.box((-3, 0, -1.2), (3, 2.6, 1.2), 'paint_red', bevel=0.02)
    k.build()
"""
import contextlib
import json
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

V = Vector
AXES = {'x': V((1, 0, 0)), 'y': V((0, 1, 0)), 'z': V((0, 0, 1))}


def frame(d, up=V((0, 1, 0))):
    """Right, up, forward for a direction."""
    f = V(d).normalized()
    u = V(up)
    if abs(f.dot(u)) > 0.99:
        u = V((1, 0, 0)) if abs(f.x) < 0.9 else V((0, 0, 1))
    r = u.cross(f).normalized()
    return r, f.cross(r).normalized(), f


class Kit:
    def __init__(self, name, seed=0, light='map'):
        """light: 'map' for big surfaces (lit by the shared light map), 'vertex' for small or dense parts."""
        self.name, self.light = name, light
        self.rng = random.Random(f'{name}{seed}')
        self.v, self.f, self.m, self.w, self.g, self.part, self.sm = [], [], [], [], [], [], []
        self.mats = []
        self.grime = 0.35
        self.marks = []
        self.chip = 1e9                                                    # lathe steps longer than this are shapes, not edges
        self.grain, self.runs = None, []                                   # grain: the way the scan's lines run in thin slats, as (x, y, z)
        self.soft = set()                                                  # sculpted parts: evenly averaged normals
        self.bind, self.binds = None, {}                                   # skinned models: part -> (point -> bone, bone, share)
        self.xf = [Matrix.Identity(4)]
        self.n = 0

    # ---- placement
    @contextlib.contextmanager
    def at(self, x=0, y=0, z=0, ry=0, rx=0, rz=0, s=1):
        m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z')
        if s != 1:
            m = m @ Matrix.Scale(s, 4)
        self.xf.append(self.xf[-1] @ m)
        try:
            yield self
        finally:
            self.xf.pop()

    @contextlib.contextmanager
    def mirror(self, axis='x'):
        i = 'xyz'.index(axis)
        m = Matrix.Identity(4)
        m[i][i] = -1
        self.xf.append(self.xf[-1] @ m)
        try:
            yield self
        finally:
            self.xf.pop()

    # ---- raw faces
    def verts(self, pts):
        m, o = self.xf[-1], len(self.v)
        self.v.extend(tuple(m @ V(p)) for p in pts)
        return o

    def faces(self, o, faces, mat, wear=0.0, smooth=True):
        self.binds[self.n] = self.bind
        if mat not in self.mats:
            self.mats.append(mat)
        mi, flip = self.mats.index(mat), self.xf[-1].determinant() < 0
        run = -1 if self.grain is None else max(range(3), key=lambda i: abs((self.xf[-1].to_3x3() @ V(self.grain))[i]))
        ws = wear if isinstance(wear, (list, tuple)) else [wear] * len(faces)
        for f, w in zip(faces, ws):
            f = [o + i for i in f]
            self.f.append(f[::-1] if flip else f)
            self.m.append(mi); self.w.append(w); self.g.append(self.grime); self.part.append(self.n); self.sm.append(smooth); self.runs.append(run)

    def piece(self, pts, faces, mat, wear=0.0, smooth=True):
        self.n += 1
        self.faces(self.verts(pts), faces, mat, wear, smooth)

    def convex(self, pts, mat, bevel=0.0, seg=1):
        """Bevelled convex hull of some points: the workhorse for anything chunky and angular."""
        bm = bmesh.new()
        for p in pts:
            bm.verts.new(p)
        bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts, edges=bm.edges)
        self._bm(bm, mat, bevel, seg)

    def _bm(self, bm, mat, bevel, seg=1, angle=0.5):
        wear = {}
        if bevel > 0:
            es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > angle]
            r = bmesh.ops.bevel(bm, geom=es, offset=bevel, segments=seg, profile=0.6, affect='EDGES', clamp_overlap=True)
            wear = {f: 1.0 for f in r['faces']}
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.verts.index_update()
        self.piece([v.co[:] for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], mat, [wear.get(f, 0.0) for f in bm.faces])
        bm.free()

    # ---- solids
    def box(self, a, b, mat, bevel=0.01, skip=''):
        """Box between two corners. skip drops hidden sides: any of 'x-', 'x+', 'y-', 'y+', 'z-', 'z+'."""
        lo = [min(p, q) for p, q in zip(a, b)]
        hi = [max(p, q) for p, q in zip(a, b)]
        e = min([bevel] + [(q - p) * 0.45 for p, q in zip(lo, hi)])
        if e <= 0.0005:
            p = [(x, y, z) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
            fs = {'x-': (0, 1, 3, 2), 'x+': (4, 6, 7, 5), 'y-': (0, 4, 5, 1), 'y+': (2, 3, 7, 6), 'z-': (0, 2, 6, 4), 'z+': (1, 5, 7, 3)}
            return self.piece(p, [f for k, f in fs.items() if k not in skip], mat, 0.0, False)
        pts, idx = [], {}
        for cx in (0, 1):
            for cy in (0, 1):
                for cz in (0, 1):
                    c = [(lo, hi)[s][i] for i, s in enumerate((cx, cy, cz))]
                    inw = [(1, -1)[s] * e for s in (cx, cy, cz)]
                    for ax in range(3):      # the corner of the face whose normal is ax
                        q = [c[i] + (0 if i == ax else inw[i]) for i in range(3)]
                        idx[(cx, cy, cz, ax)] = len(pts)
                        pts.append(q)
        faces, wear = [], []

        def add(f, w):
            c = sum((V(pts[i]) for i in f), V()) / len(f) - (V(lo) + V(hi)) / 2
            n = (V(pts[f[1]]) - V(pts[f[0]])).cross(V(pts[f[2]]) - V(pts[f[0]]))
            faces.append(f if n.dot(c) > 0 else f[::-1]); wear.append(w)

        for ax in range(3):
            u, w = (ax + 1) % 3, (ax + 2) % 3
            for s in (0, 1):
                if f"{'xyz'[ax]}{'-+'[s]}" in skip:
                    continue
                c = lambda a, b: idx[tuple({ax: s, u: a, w: b}[i] for i in range(3)) + (ax,)]
                add([c(0, 0), c(1, 0), c(1, 1), c(0, 1)], 0.0)
        for ax in range(3):                  # edge strips run along ax, between the faces u and w
            u, w = (ax + 1) % 3, (ax + 2) % 3
            for a in (0, 1):
                for b in (0, 1):
                    k = lambda t, face: idx[tuple({ax: t, u: a, w: b}[i] for i in range(3)) + (face,)]
                    add([k(0, u), k(1, u), k(1, w), k(0, w)], 1.0)
        for cx in (0, 1):
            for cy in (0, 1):
                for cz in (0, 1):
                    add([idx[(cx, cy, cz, i)] for i in range(3)], 1.0)
        self.piece(pts, faces, mat, wear)

    def cyl(self, a, b, r, mat, r2=None, seg=20, caps=True, bevel=0.0):
        """Cylinder or cone between two points."""
        a, b, r2 = V(a), V(b), r if r2 is None else r2
        L = (b - a).length
        prof = [(r, 0.0), (r2, L)]
        if bevel > 0 and caps:
            e = min(bevel, L * 0.4, min(r, r2) * 0.5 or bevel)
            prof = [(r - e, 0.0), (r, e), (r2, L - e), (r2 - e, L)]
        self.lathe(a, b - a, prof, mat, seg, caps)

    def lathe(self, o, axis, prof, mat, seg=24, caps=True):
        """Spin a profile of (radius, distance along axis) about an axis starting at o."""
        o = V(o)
        r, u, f = frame(axis)
        pts, faces, wear = [], [], []
        for rad, d in prof:
            for i in range(seg):
                t = 2 * math.pi * i / seg
                pts.append(o + f * d + (r * math.cos(t) + u * math.sin(t)) * rad)
        short = max(abs(q[1] - p[1]) + abs(q[0] - p[0]) for p, q in zip(prof, prof[1:])) * 0.2
        short = min(short, self.chip)
        for j, (p, q) in enumerate(zip(prof, prof[1:])):
            bev = len(prof) > 2 and abs(q[0] - p[0]) > 1e-5 and math.hypot(q[0] - p[0], q[1] - p[1]) < short
            for i in range(seg):
                n = (i + 1) % seg
                faces.append([j * seg + i, j * seg + n, (j + 1) * seg + n, (j + 1) * seg + i]); wear.append(1.0 if bev else 0.0)
        if caps:
            if prof[0][0] > 1e-4:
                faces.append(list(range(seg))[::-1]); wear.append(0.0)
            if prof[-1][0] > 1e-4:
                faces.append([(len(prof) - 1) * seg + i for i in range(seg)]); wear.append(0.0)
        self.piece(pts, faces, mat, wear)

    def tube(self, path, r, mat, seg=10, bend=0.0, caps=True):
        """Pipe, hose or rail along points. bend rounds the corners by that radius."""
        p = [V(q) for q in path]
        if bend > 0 and len(p) > 2:
            out = [p[0]]
            for a, b, c in zip(p, p[1:], p[2:]):
                e = min(bend, (a - b).length * 0.45, (c - b).length * 0.45)
                s, t = b + (a - b).normalized() * e, b + (c - b).normalized() * e
                out += [s.lerp(b, i / 5).lerp(b.lerp(t, i / 5), i / 5) for i in range(6)]
            p = out + [p[-1]]
        pts, faces = [], []
        r0 = None
        for i, q in enumerate(p):
            d = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
            if r0 is None:
                r0 = frame(d)[0]
            r0 = (r0 - d * r0.dot(d)).normalized()
            u = d.cross(r0)
            for j in range(seg):
                t = 2 * math.pi * j / seg
                pts.append(q + (r0 * math.cos(t) + u * math.sin(t)) * r)
        for i in range(len(p) - 1):
            for j in range(seg):
                n = (j + 1) % seg
                faces.append([i * seg + j, i * seg + n, (i + 1) * seg + n, (i + 1) * seg + j])
        if caps:
            faces += [list(range(seg))[::-1], [(len(p) - 1) * seg + j for j in range(seg)]]
        self.piece(pts, faces, mat)

    def prism(self, prof, a, b, mat, up=(0, 1, 0), bevel=0.0, roll=0.0):
        """Extrude a closed 2D outline (right, up) from a to b, with bevelled long edges and ends."""
        a, b = V(a), V(b)
        r, u, f = frame(b - a, up)
        if roll:
            q = Matrix.Rotation(roll, 3, f)
            r, u = q @ r, q @ u
        bm = bmesh.new()
        lo = [bm.verts.new(a + r * x + u * y) for x, y in prof]
        hi = [bm.verts.new(b + r * x + u * y) for x, y in prof]
        n = len(prof)
        bm.faces.new(lo[::-1]); bm.faces.new(hi)
        for i in range(n):
            bm.faces.new([lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]])
        self._bm(bm, mat, bevel)

    def beam(self, a, b, mat, h=0.2, w=0.1, t=0.012, up=(0, 1, 0), kind='I', bevel=0.003):
        """Rolled steel section: I, C, L (angle), T, or R (square tube)."""
        x, y = w / 2, h / 2
        prof = {
            'I': [(-x, -y), (x, -y), (x, -y + t), (t / 2, -y + t), (t / 2, y - t), (x, y - t), (x, y), (-x, y), (-x, y - t), (-t / 2, y - t), (-t / 2, -y + t), (-x, -y + t)],
            'C': [(-x, -y), (x, -y), (x, -y + t), (-x + t, -y + t), (-x + t, y - t), (x, y - t), (x, y), (-x, y)],
            'L': [(-x, -y), (x, -y), (x, -y + t), (-x + t, -y + t), (-x + t, y), (-x, y)],
            'T': [(-x, y - t), (-t / 2, y - t), (-t / 2, -y), (t / 2, -y), (t / 2, y - t), (x, y - t), (x, y), (-x, y)],
            'R': [(-x, -y), (x, -y), (x, y), (-x, y)],
        }[kind]
        self.prism(prof, a, b, mat, up, bevel if kind != 'R' else max(bevel, t * 0.8))

    # ---- small things that sell the scale
    def bolt(self, p, n, r=0.014, mat='steel', h=None):
        """Hex head on a washer."""
        p, n = V(p), V(n).normalized()
        h = h or r * 0.9
        self.lathe(p, n, [(r * 1.75, 0), (r * 1.75, r * 0.22)], mat, 14)
        a = self.rng.random()
        rr, u, _ = frame(n)
        q = Matrix.Rotation(a, 3, n)
        self.prism([(r * math.cos(t * math.pi / 3), r * math.sin(t * math.pi / 3)) for t in range(6)], p + n * r * 0.2, p + n * (r * 0.2 + h), mat, up=q @ u, bevel=r * 0.12)

    def bolts(self, a, b, count, n, r=0.014, mat='steel'):
        a, b = V(a), V(b)
        for i in range(count):
            self.bolt(a.lerp(b, i / max(1, count - 1)), n, r, mat)

    def weld(self, a, b, r=0.006, mat='steel_dark', n=None, pitch=0.026):
        """A bead with ripples, half sunk into the seam it closes."""
        a, b = V(a), V(b)
        L = (b - a).length
        c = max(2, min(400, int(L / pitch)))
        rt, u, f = frame(b - a, n or (0, 1, 0))
        pts, faces = [], []
        for i in range(c + 1):
            rr = r * (0.8 + 0.35 * self.rng.random()) * (0.85 + 0.3 * (i % 2))
            for j in range(4):                       # only the half that stands proud of the plate
                t = math.pi * (j / 3 * 1.1 - 0.05)
                pts.append(a + f * (L * i / c) + (rt * math.cos(t) + u * math.sin(t)) * rr)
        for i in range(c):
            for j in range(3):
                faces.append([i * 4 + j, i * 4 + j + 1, (i + 1) * 4 + j + 1, (i + 1) * 4 + j])
        self.piece(pts, faces, mat)

    def corrugated(self, o, u, v, w, h, mat, pitch=0.278, depth=0.036, flat=0.07, slope=0.068, dent=0.0):
        """Pressed sheet: o is a corner, u the direction across the ribs, v along them. Ribs go out along u x v."""
        o, u, v = V(o), V(u).normalized(), V(v).normalized()
        n = u.cross(v)
        xs, s = [], 0.0
        while s < w:
            for d, z in ((0, 0), (flat, 0), (flat + slope, 1), (flat * 2 + slope, 1)):
                if s + d < w:
                    xs.append((s + d, z * depth))
            s += flat * 2 + slope * 2
        xs.append((w, 0.0))
        rows = 2 if dent <= 0 else 9
        cx, cy = self.rng.uniform(0.2, 0.8) * w, self.rng.uniform(0.25, 0.75) * h
        pts = []
        for j in range(rows):
            y = h * j / (rows - 1)
            for x, z in xs:
                d = dent * math.exp(-(((x - cx) / 0.6) ** 2 + ((y - cy) / 0.45) ** 2)) if dent else 0
                pts.append(o + u * x + v * y + n * (z - d))
        c = len(xs)
        faces = [[j * c + i, j * c + i + 1, (j + 1) * c + i + 1, (j + 1) * c + i] for j in range(rows - 1) for i in range(c - 1)]
        self.piece(pts, faces, mat)

    def sheet(self, grid, mat, wear=0.0, double=False):
        """A surface through rows of points (a hull side, a tarp). grid[j][i]; faces look along i x j."""
        c = len(grid[0])
        pts = [p for row in grid for p in row]
        faces = [[j * c + i, j * c + i + 1, (j + 1) * c + i + 1, (j + 1) * c + i] for j in range(len(grid) - 1) for i in range(c - 1)]
        if double:
            faces += [f[::-1] for f in faces]
        self.piece(pts, faces, mat, wear)

    def mark(self, cell, at, normal, w, h, turn=0.0, depth=0.12):
        """Paint something from art/marks.py onto whatever this kit has within depth of a point. normal is the way the
        surface faces: 'x', '-x', 'y', '-y', 'z', '-z' or a vector. On floors the top of the picture points along -z."""
        n = AXES[normal[-1]] * (-1 if normal[0] == '-' else 1) if isinstance(normal, str) else V(normal)
        m = self.xf[-1]
        up = V((0, 0, -1)) if abs(n.y) > 0.9 else V((0, 1, 0))
        up = Matrix.Rotation(turn, 3, n) @ up
        n, up = (m.to_3x3() @ n).normalized(), (m.to_3x3() @ up).normalized()
        self.marks.append([cell, *(m @ V(at)), *n, *up, w, h, depth])

    # ---- hand over to Blender
    def build(self, collection=None):
        me = bpy.data.meshes.new(self.name)
        v = np.array(self.v, dtype=np.float64).reshape(-1, 3)
        me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], self.f)
        for m in self.mats:
            me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
        me.polygons.foreach_set('material_index', self.m)
        me.polygons.foreach_set('use_smooth', self.sm)

        loops = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', loops)
        totals = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', totals)
        nrm = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('normal', nrm)
        nrm = nrm.reshape(-1, 3)[:, [0, 2, 1]] * (1, 1, -1)                 # back to game axes
        face = np.repeat(np.arange(len(totals)), totals)
        # box projection in metres; bevel faces follow whichever big face they lean toward
        p, n = v[loops], np.abs(nrm[face])
        ax = n.argmax(1); run = np.array(self.runs)[face]; ax = np.where(run < 0, ax, run)
        uv = np.where((ax == 0)[:, None], p[:, [2, 1]], np.where((ax == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]]))
        part = np.array(self.part)[face]
        b = (part % 256)[:, None]
        uv = uv + np.modf(b * np.array([[0.618034, 0.754878]]))[0] * 7      # client/surface.js does the same
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel())
        col = np.zeros((len(loops), 4), np.float32)
        col[:, 0] = np.array(self.w)[face]; col[:, 1] = np.array(self.g)[face]
        col[:, 2] = np.random.default_rng(1).random(self.n + 1)[part]; col[:, 3] = 1
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        a.data.foreach_set('color', col.ravel())
        first = np.concatenate([[0], np.cumsum(totals)[:-1]])
        for key, val in (('axis', ax[first]), ('part', np.array(self.part)), ('soft', np.isin(self.part, list(self.soft)))) :
            me.attributes.new(key, 'INT', 'FACE').data.foreach_set('value', val.astype(np.int32))
        me.validate(); me.update()
        me.set_sharp_from_angle(angle=math.radians(52))
        ob = bpy.data.objects.new(self.name, me)
        ob['light'] = self.light
        ob['marks'] = json.dumps(self.marks)
        (collection or bpy.context.scene.collection).objects.link(ob)
        mod = ob.modifiers.new('weighted', 'WEIGHTED_NORMAL'); mod.keep_sharp = True; mod.weight = 80
        return ob
