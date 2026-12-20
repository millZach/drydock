"""Builds assets in Blender and writes the files the game loads.

    blender -b --factory-startup -P art/export.py -- dock container ...

Each name is a module in art/ with build(); the result is public/models/<name>.bin. A module for another map than the dock
says which: MAP = 'hilltown'. One that makes several models has build_<name>() for each, and is called <module>:<name>.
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
import maps  # noqa: E402

TABLE = maps.table()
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
    no = get(me.attributes['own'].data, 'vector', 3).astype(float) if 'own' in me.attributes else get(me.corner_normals, 'vector', 3)[:, [0, 2, 1]] * (1, 1, -1)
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
    soft = np.repeat(get(me.attributes['soft'].data, 'value', 1, np.int32), tot)[tri[:, 0]] > 0
    if soft.any():                                                         # uneven triangles must not show as dents
        t = tri[soft]; p = co[t]; fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); fn /= np.linalg.norm(fn, axis=1, keepdims=True)
        key, back = np.unique(np.round(co[t.ravel()] / 1e-6).astype(np.int64), axis=0, return_inverse=True); out = np.zeros((len(key), 3)); back = back.reshape(-1, 3)
        for i in range(3):
            a, b = p[:, (i + 1) % 3] - p[:, i], p[:, (i + 2) % 3] - p[:, i]; w = np.arccos(np.clip((a * b).sum(1) / np.maximum(np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1), 1e-15), -1, 1)); np.add.at(out, back[:, i], fn * w[:, None])
        no = no.copy(); no[t.ravel()] = out[back.ravel()] / np.maximum(np.linalg.norm(out[back.ravel()], axis=1, keepdims=True), 1e-12)
    ob.evaluated_get(deps).to_mesh_clear()
    return co, no, np.repeat(axis, tot), np.repeat(part, tot), col[:, 0], col[:, 1], mat, np.zeros(len(co)), tri


def refine(me, longest):
    """Split long edges, so shading kept in vertices has somewhere to live. longest: metres, or a function of the edges' middles and of which lie on flat ground."""
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    for _ in range(6):
        es = list(bm.edges); far = longest
        if callable(longest):
            bm.normal_update(); far = longest(np.array([(e.verts[0].co + e.verts[1].co) / 2 for e in es]), np.array([all(f.normal.y > 0.97 for f in e.link_faces) for e in es]))
        es = [e for e, far in zip(es, np.broadcast_to(far, len(es))) if e.calc_length() > far]
        if not es:
            break
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(me); bm.free()


def openness(co, no, tri, reach, at=slice(None), rays=40):
    """How open each corner is, for crevice shading: rays over the hemisphere, near hits count most."""
    tree = BVHTree.FromPolygons(co.tolist(), tri.tolist()); co, no = co[at], no[at]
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


def person(dress, raw, binds, bodies, count, reach):
    """Kit and clothes as one skinned mesh at rest: arrays, bones. Shaded in the stance, where cloth lies as it is worn.
    bodies: object name -> arrays at rest. raw: things already in the stance (see soldier.raw)."""
    got = [dress.wear(a, binds[label], count) for label, a in bodies.items()]; rows = [(*a, b8, p, n) for a, b8, p, n in got]
    for i, r in enumerate(raw):
        b8 = dress.bones(r['w']); p, n = dress.rest(r['p'], r['n'], b8); q = r['q']; one = np.ones(len(p), int); tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        rows.append((p, n, np.abs(n).argmax(1), one * (250 - i), r['wear'], r['grime'], one * NAMES.index(r['mat']), 0.0 * one, tri, b8, r['p'], r['n']))
    start = np.cumsum([0] + [len(r[0]) for r in rows[:-1]]); tri = np.concatenate([r[8] + o for r, o in zip(rows, start)]); *a, _, b8, p, n = [np.concatenate([r[i] for r in rows]) for i in range(12)]
    limb = sum((b8[:, 4:] * np.isin(b8[:, :4], arm)).sum(1).astype(int) // 150 * (i + 1) for i, arm in enumerate(dress.arms)); face = limb[tri].max(1)
    for i in range(3):                                                     # arms move: they must not leave their shadow on the chest, nor it on them
        at = np.nonzero(limb == i)[0]; a[7][at] = openness(p, n, tri[face == i], reach, at)
    return (*a, tri), b8


def pack(co, no, axis, part, wear, grime, mat, sky, tri, uv=None, bones=None, step=None, turn=1):
    """step: round to this many metres, the same for all pieces of a thing, so that no light shows between them. turn: how coarse normals are."""
    lo, hi = co.min(0), co.max(0)
    size = np.maximum(hi - lo, 1e-4)
    if step:
        lo, size = np.floor(lo / step) * step, np.full(3, 65535 * step); assert (hi - lo <= size).all()
    kinds = [('p', '<u2', 3), ('m', 'u1'), ('a', 'u1'), ('n', '<i2', 2), ('c', 'u1', 4)] + ([('t', '<u2', 2)] if uv is not None else []) + ([('b', 'u1', 8)] if bones is not None else [])
    v = np.zeros(len(co), dtype=kinds)
    if bones is not None:
        v['b'] = bones
    if uv is not None:
        v['t'] = np.round(np.clip(uv, 0, 1) * 65535)
    v['p'] = np.round((co - lo) / size * 65535)
    v['m'], v['a'], v['n'] = mat, axis, np.clip(np.round(octahedral(no) / turn) * turn, -32767, 32767)
    v['c'][:, 0], v['c'][:, 1], v['c'][:, 2] = part % 256, np.round(wear * 255), np.round(grime * 255)
    v['c'][:, 3] = np.round(sky * 255)
    uniq, inv = np.unique(v.view(f'V{v.dtype.itemsize}'), return_inverse=True)
    return lo, size, uniq, inv[tri]


def joined(jobs, name):
    """Things of one kind as one mesh, as far as its numbers reach, to be cut where they stand: every mesh costs time to draw, however small."""
    out = []
    for _, a, uv, b8, leaf, step in jobs:
        assert uv is None and b8 is None; lo, hi = a[0].min(0), a[0].max(0)
        for g in out:
            if g[:2] == [leaf, step] and (np.maximum(hi, g[3]) - np.minimum(lo, g[2])).max() < 65534 * step:
                g[2:4] = np.minimum(lo, g[2]), np.maximum(hi, g[3]); g[4].append(a); break
        else:
            out.append([leaf, step, lo, hi, [a]])
    for leaf, step, _, _, all_ in out:
        start = np.cumsum([0] + [len(a[0]) for a in all_[:-1]]); yield name + ' leaves' * leaf, (*[np.concatenate(q) for q in list(zip(*all_))[:-1]], np.concatenate([a[-1] + o for a, o in zip(all_, start)])), None, None, leaf, step


def split(tri, co, wide=math.inf):
    """Cut a big mesh into pieces along its longest side until each fits 16-bit indices and, unless it is small, none is wider than `wide`:
    what lies behind you is skipped piece by piece."""
    c = co[tri].mean(1)
    if len(np.unique(tri)) <= LIMIT and (len(tri) < 12000 or np.ptp(c, 0).max() < wide):
        return [tri]
    ax = np.ptp(c, 0).argmax()
    left = c[:, ax] <= np.median(c[:, ax])
    return split(tri[left], co, wide) + split(tri[~left], co, wide)


def export(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    module, _, part = name.partition(':')
    mod = importlib.import_module(module); build = getattr(mod, f'build_{part}' if part else 'build'); name = part or module
    ours = hasattr(mod, 'MAP')
    if ours:
        NAMES[:] = maps.table(mod.MAP)['materials']
        assert len(NAMES) <= 28, 'gear starts at 28'
    extra = build() or {}
    binds, worn, dress = extra.pop('bind', {}), extra.pop('worn', {}), extra.pop('dress', None); fine = 0.5 if extra.pop('coarse', 0) else 0.22
    if extra.get('gear'):
        for ob in [o for o in bpy.data.objects if o.type == 'MESH']:
            refine(ob.data, extra['gear'] * fine)
    deps = bpy.context.evaluated_depsgraph_get()
    blobs, meshes, off, total, bodies, jobs = [], [], 0, 0, {}, []
    for ob in [o for o in bpy.data.objects if o.type == 'MESH'] + list(worn):
        if ob in worn:                                                     # last: everything worn, as one
            a, b8 = person(dress, worn[ob][1], binds, {n: bodies[n] for n in worn[ob][0]}, len(extra['bones']), extra['gear'])
        elif ob.name in binds:
            bodies[ob.name] = mesh_arrays(ob, deps); continue
        else:
            a, b8 = mesh_arrays(ob, deps), None
        if extra.get('gear') and b8 is None:                                              # its crevice shading lives in the vertices
            a = (*a[:-2], openness(a[0], a[1], a[-1], extra['gear']), a[-1])
        leaf = bool(b8 is None and ob.get('thin')); step = max(2.0 ** (-9 if leaf else -10), 2.0 ** math.ceil(math.log2((np.ptp(a[0], 0).max() + 0.01) / 65534))) if ours else None           # numbers with fewer digits download faster
        jobs.append((ob if b8 is not None else ob.name, a, None, b8, leaf, step))
        marks = [] if b8 is not None else json.loads(ob.get('marks', '[]'))
        if marks and (p := paint(marks, a)):
            jobs.append((ob.name + ' marks', *p, None, leaf, step))
    for label, a, uv, b8, leaf, step in joined(jobs, name) if ours else jobs:
        for piece in split(a[-1], a[0], 22 if ours else math.inf):
            used, idx = np.unique(piece, return_inverse=True)
            lo, size, v, t = pack(*[x[used] for x in a[:-1]], idx.reshape(-1, 3), None if uv is None else uv[used], None if b8 is None else b8[used], step, (512 if leaf else 64) if ours else 1)
            vb, ib = v.tobytes(), t.astype('<u2').tobytes()
            ib += b'\0' * (-len(ib) % 4)
            meshes.append({'name': label, 'v': len(v), 'i': int(t.size), 'at': off, 'min': [float(x) if ours else round(float(x), 5) for x in lo], 'size': [float(x) if ours else round(float(x), 5) for x in size], **({'reach': [round(float(x), 2) for x in a[0][used].max(0)]} if ours else {}), **({'thin': 1} if leaf else {}), **({'uv': 1} if uv is not None else {}), **({} if b8 is None else {'skin': 1})})
            blobs += [vb, ib]; off += len(vb) + len(ib); total += len(t)
    head = json.dumps({'materials': NAMES, 'meshes': meshes, **extra}, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    path = maps.MODELS / f'{name}.bin'
    path.write_bytes(struct.pack('<4sI', b'DOCK', len(head)) + head + b''.join(blobs))
    print(f'{name}: {total} triangles, {len(meshes)} meshes, {path.stat().st_size / 1e6:.1f} MB')


if __name__ == '__main__':
    for n in sys.argv[sys.argv.index('--') + 1:]:
        export(n)
