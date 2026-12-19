"""Builds assets in Blender and writes the files the game loads.

    blender -b --factory-startup -P art/export.py -- dock container ...

Each name is a module in art/ with build(); the result is public/models/<name>.bin:
  u32 'DOCK', u32 header length, JSON header, then per mesh a block of 16-byte vertices and its u16 indices.
  vertex: u16 x3 position inside the mesh's bounds, u8 material, u8 uv axis | i16 x2 octahedral normal |
          u8 part, u8 wear, u8 grime, u8 openness (gear only: how much of the sky a point sees)
The shader rebuilds UVs from the position and the axis, so there are no UVs or tangents to send.
Extra data a module wants to pass along (decals, parts that move) comes back from build() as a dict.
"""
import importlib
import json
import math
import pathlib
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ART = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
MODELS = ART.parent / 'public' / 'models'
TABLE = json.loads((ART.parent / 'client' / 'materials.json').read_text(encoding='utf-8'))
NAMES = list(TABLE['materials']) + list(TABLE['gear'])                      # gear: things held or worn, with their own shader
LIMIT = 65000


def octahedral(n):
    n = np.where(np.abs(n).sum(1, keepdims=True) > 1e-6, n, (0, 1, 0))      # corners of slivers have no normal
    n = n / np.abs(n).sum(1, keepdims=True)
    xy = n[:, :2].copy()
    flip = n[:, 2] < 0
    s = np.where(xy >= 0, 1.0, -1.0)
    xy[flip] = ((1 - np.abs(xy[:, ::-1])) * s)[flip]
    return np.round(xy * 32767).astype(np.int16)


def mesh_arrays(ob, deps):
    """Per corner: game-space position, normal, axis, part, wear, grime, material; and triangles of corners."""
    me = ob.evaluated_get(deps).to_mesh()
    me.calc_loop_triangles()
    n = len(me.loops)
    def get(coll, name, size, dtype=np.float32):
        a = np.empty(len(coll) * size, dtype); coll.foreach_get(name, a); return a.reshape(-1, size) if size > 1 else a
    vi = get(me.loops, 'vertex_index', 1, np.int32)
    co = get(me.vertices, 'co', 3)[vi][:, [0, 2, 1]] * (1, 1, -1)
    no = get(me.corner_normals, 'vector', 3)[:, [0, 2, 1]] * (1, 1, -1)
    col = get(me.color_attributes['Col'].data, 'color', 4)
    axis = get(me.attributes['axis'].data, 'value', 1, np.int32)
    part = get(me.attributes['part'].data, 'value', 1, np.int32)
    pm = get(me.polygons, 'material_index', 1, np.int32)
    tot = get(me.polygons, 'loop_total', 1, np.int32)
    slot = np.array([NAMES.index(m.name) for m in me.materials])
    mat = np.repeat(slot[pm], tot)
    tri = get(me.loop_triangles, 'loops', 3, np.int32)
    area = np.linalg.norm(np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]), axis=1)
    tri = tri[area > 1e-9]
    ob.evaluated_get(deps).to_mesh_clear()
    return co, no, np.repeat(axis, tot), np.repeat(part, tot), col[:, 0], col[:, 1], mat, np.zeros(len(co)), tri


def refine(me, longest):
    """Split long edges, so shading kept in vertices has somewhere to live."""
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    for _ in range(6):
        es = [e for e in bm.edges if e.calc_length() > longest]
        if not es:
            break
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(me); bm.free()


def openness(co, no, tri, reach, rays=40):
    """How open each corner is, for crevice shading: rays over the hemisphere, near hits count most."""
    tree = BVHTree.FromPolygons(co.tolist(), tri.tolist())
    key, first, back = np.unique(np.round(np.column_stack([co / 2e-5, no / 0.08])).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    ball = [(math.sqrt(1 - z * z) * math.cos(i * 2.399963), math.sqrt(1 - z * z) * math.sin(i * 2.399963), z) for i in range(rays) for z in [math.sqrt(1 - (i + 0.5) / rays)]]
    out = np.empty(len(first))
    for j, i in enumerate(first):
        n = Vector(no[i]).normalized(); u = n.orthogonal().normalized(); v = n.cross(u); p = Vector(co[i]) + n * reach * 0.008; shut = 0.0
        for a, b, c in ball:
            d = tree.ray_cast(p, u * a + v * b + n * c, reach)[3]
            if d is not None:
                shut += 1 - (d / reach) ** 2
        out[j] = 1 - shut / rays
    return out[back.ravel()]


def clip(poly, i, sign, limit):
    """Keep the part of a polygon (rows of numbers) where sign * row[i] <= limit."""
    out = []
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        da, db = limit - sign * a[i], limit - sign * b[i]
        if da >= 0:
            out.append(a)
        if (da >= 0) != (db >= 0):
            out.append(a + (b - a) * (da / (da - db)))
    return np.array(out)


def paint(marks, arrays):
    """Cut the surface under each mark out along the mark's edges, and give the pieces a place in the atlas."""
    co, no, axis, part, wear, grime, mat, _, tri = arrays
    cells = json.loads((ART / 'build' / 'marks.json').read_text())
    p = co[tri]; lo, hi = p.min(1), p.max(1)
    fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    rows, keys = [], []
    for m in marks:
        u0, v0, u1, v1, _ = cells[m[0]]
        at, n, up = (np.array(m[j:j + 3]) for j in (1, 4, 7)); w, h, depth = m[10:]
        right = np.cross(up, n); r = np.hypot(w, h) / 2 + depth
        near = ((lo < at + r) & (hi > at - r)).all(1) & (fn @ n > 0.3)
        for t in np.nonzero(near)[0]:
            c = tri[t]; d = co[c] - at
            poly = np.column_stack([d @ right / w, d @ up / h, d @ n, co[c], no[c], wear[c], grime[c]])
            for i, lim in ((0, 0.5), (1, 0.5), (2, depth)):
                for s in (1, -1):
                    if len(poly) > 2:
                        poly = clip(poly, i, s, lim)
            for k in range(1, len(poly) - 1):
                rows += [poly[0], poly[k], poly[k + 1]]
                keys += [(u0, v0, u1, v1, axis[c[0]], part[c[0]], mat[c[0]])] * 3
    if not rows:
        return None
    q, k = np.array(rows), np.array(keys)
    uv = np.column_stack([k[:, 0] + (q[:, 0] + 0.5) * (k[:, 2] - k[:, 0]), k[:, 3] - (q[:, 1] + 0.5) * (k[:, 3] - k[:, 1])])
    nn = q[:, 6:9] / np.linalg.norm(q[:, 6:9], axis=1, keepdims=True)
    return (q[:, 3:6], nn, k[:, 4], k[:, 5], q[:, 9], q[:, 10], k[:, 6], np.ones(len(q)), np.arange(len(q)).reshape(-1, 3)), uv


def skin(co, part, binds):
    """Two bones per corner, asked of each part's own rule."""
    key, first, back = np.unique(np.column_stack([np.round(co / 1e-5).astype(np.int64), part]), axis=0, return_index=True, return_inverse=True)
    r = np.array([binds[int(part[i])](Vector(co[i])) for i in first])[back.ravel()]
    w = np.round(r[:, 2] * 255)
    return np.column_stack([r[:, 0], r[:, 1], 0 * w, 0 * w, 255 - w, w, 0 * w, 0 * w])


def pack(co, no, axis, part, wear, grime, mat, sky, tri, uv=None, bones=None):
    lo, hi = co.min(0), co.max(0)
    size = np.maximum(hi - lo, 1e-4)
    kinds = [('p', '<u2', 3), ('m', 'u1'), ('a', 'u1'), ('n', '<i2', 2), ('c', 'u1', 4)] + ([('t', '<u2', 2)] if uv is not None else []) + ([('b', 'u1', 8)] if bones is not None else [])
    v = np.zeros(len(co), dtype=kinds)
    if bones is not None:
        v['b'] = bones
    if uv is not None:
        v['t'] = np.round(np.clip(uv, 0, 1) * 65535)
    v['p'] = np.round((co - lo) / size * 65535)
    v['m'], v['a'], v['n'] = mat, axis, octahedral(no)
    v['c'][:, 0], v['c'][:, 1], v['c'][:, 2] = part % 256, np.round(wear * 255), np.round(grime * 255)
    v['c'][:, 3] = np.round(sky * 255)
    uniq, inv = np.unique(v.view(f'V{v.dtype.itemsize}'), return_inverse=True)
    return lo, size, uniq, inv[tri]


def split(tri, centers, count):
    """Cut a big mesh into pieces along its longest side until each fits 16-bit indices."""
    if count(tri) <= LIMIT:
        return [tri]
    c = centers(tri)
    ax = np.ptp(c, 0).argmax()
    left = c[:, ax] <= np.median(c[:, ax])
    return split(tri[left], centers, count) + split(tri[~left], centers, count)


def export(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    extra = importlib.import_module(name).build() or {}
    binds = extra.pop('bind', {}); fine = 0.5 if extra.pop('coarse', 0) else 0.22
    if extra.get('gear'):
        for ob in [o for o in bpy.data.objects if o.type == 'MESH']:
            refine(ob.data, extra['gear'] * fine)
    deps = bpy.context.evaluated_depsgraph_get()
    blobs, meshes, off, total = [], [], 0, 0
    for ob in [o for o in bpy.data.objects if o.type == 'MESH']:
        a = mesh_arrays(ob, deps)
        if extra.get('gear'):                                              # its crevice shading lives in the vertices
            a = (*a[:-2], openness(a[0], a[1], a[-1], extra['gear']), a[-1])
        jobs = [(ob.name, a, None)]
        marks = json.loads(ob.get('marks', '[]'))
        if marks and (p := paint(marks, a)):
            jobs.append((ob.name + ' marks', *p))
        for label, a, uv in jobs:
            for piece in split(a[-1], lambda t: a[0][t].mean(1), lambda t: len(np.unique(t))):
                used, idx = np.unique(piece, return_inverse=True)
                lo, size, v, t = pack(*[x[used] for x in a[:-1]], idx.reshape(-1, 3), None if uv is None else uv[used], skin(a[0][used], a[3][used], binds[label]) if label in binds else None)
                vb, ib = v.tobytes(), t.astype('<u2').tobytes()
                ib += b'\0' * (-len(ib) % 4)
                meshes.append({'name': label, 'v': len(v), 'i': int(t.size), 'at': off, 'min': [round(float(x), 5) for x in lo], 'size': [round(float(x), 5) for x in size], **({'uv': 1} if uv is not None else {}), **({'skin': 1} if label in binds else {})})
                blobs += [vb, ib]; off += len(vb) + len(ib); total += len(t)
    head = json.dumps({'materials': NAMES, 'meshes': meshes, **extra}, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    MODELS.mkdir(parents=True, exist_ok=True)
    path = MODELS / f'{name}.bin'
    path.write_bytes(struct.pack('<4sI', b'DOCK', len(head)) + head + b''.join(blobs))
    print(f'{name}: {total} triangles, {len(meshes)} meshes, {path.stat().st_size / 1e6:.1f} MB')


for n in sys.argv[sys.argv.index('--') + 1:]:
    export(n)
