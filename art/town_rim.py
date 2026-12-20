"""The edge of Hill Town and what lies beyond it, which nobody reaches: the fronts of the houses that close the town in (hill_rim), and
the hillside, the neighbours, the coast and the harbour's water line (hill_far).

    sh tools/model.sh town_rim:hill_rim town_rim:hill_far
"""


def border(s):
    """Is this solid one of the houses round the edge? town.py leaves those to hill_rim. It stands above the imports because town.py asks for it."""
    if s['mat'] != 'plaster' or s['kind'] != 'box' or s['ry']:
        return False
    x, z, w, d = abs(s['x']), s['z'], s['w'], s['d']; x0, z0, z1 = x - w / 2, z - d / 2, z + d / 2
    return x0 > 30.9 or z1 < -24.9 or (x0 > 15.9 and z0 < -24.9 and z1 < -19.9) or (x0 > 23.9 and z0 > 19.9)


import math
import random

import bmesh
import bpy
import numpy as np

import front
import house
import quay
import town
from garden import Green, bush, unit, vine
from kit import Kit, V
from lime import Lime, finish, noise

MAP = 'hilltown'


# ---------------------------------------------------------------- the fronts
# Nothing on these walls stands out more than REACH: a bullet would go through it. Above their tops the edge of the map is unseen but solid.
REACH = 0.22


def coarse(v, n):
    """Numbers in steps of 1/n. Nobody sees the difference, and the download is half the size. Places in powers of two: the file counts so too."""
    return np.round(v * n) / n


def street(z):
    """Height of the ground at the foot of the long side walls: terraces and, between two of them, a flight of stairs."""
    return float(np.interp(-z, (-12.01, -12, -9, -4, 5.99, 6, 9, 14), (0, 3, 3, 6, 6, 9, 9, 12)))


def fronts(s):
    """The houses of one side (s: 1 east, -1 west) as (wall, from, to along it, ground, top, may it grow higher)."""
    side = ('x-' if s > 0 else 'x+', 31 * s); out = [(side, a, b, street, top, True) for a, b, top in (
        (16.3, 20, 13), (12, 16.3, 13), (4, 12, 16), (-1.2, 4, 19), (-6, -1.2, 19), (-14, -6, 20), (-19.6, -14, 22), (-25, -19.6, 22))]
    def across(way, z, a, b, y, top, up): out.append(((way, z), *sorted((a * s, b * s)), lambda u: y, top, up))
    across('z-', 20, 24, 31, 0, 13, False); across('z+', -20, 16, 25, 12, 22, False); across('z+', -25, 6.6, 16, 12, 22, True); across('z+', -25, 25, 31, 12, 22, True)
    for x, y, a, b, top in ((24, 0, 20, 25, 13), (16, 12, -25, -20, 22), (25, 12, -25, -20, 22)):
        out.append((('x-' if (x != 25) == (s > 0) else 'x+', x * s), a, b, lambda u, y=y: y, top, False))
    return out


def free(wall, u, y, w, h):
    """Nothing of the town stands against the wall here."""
    way, at = wall; i = 0 if way[0] == 'x' else 2; n = 1 if way[1] == '+' else -1
    for s in town.SOLIDS:
        if s['kind'] == 'mesh' or s['mat'] == 'bound' or border(s):
            continue
        a, b = front.spans(s); lo, hi = sorted((at + n * 0.02, at + n * 0.3)); m = 0.12
        if a[i] < hi and b[i] > lo and a[2 - i] < u + w / 2 + m and b[2 - i] > u - w / 2 - m and a[1] < y + h + m and b[1] > y - 0.02:
            return False
    return True


def plan():
    """Every house front with its colour and openings, the same for the walls and for what is set into them."""
    r = random.Random(11); out = []
    for s in (1, -1):
        paint = 'paint_green' if s > 0 else 'paint_blue'
        for wall, a, b, ground, top, up in fronts(s):
            w = b - a; n = max(1, round(w / 2.75)); g = max(ground(a + 0.3), ground(b - 0.3)); mats = ('ochre', 'lime', 'ochre', 'lime_old') if s > 0 else ('lime', 'lime_rubble', 'lime', 'lime_old')
            f = dict(wall=wall, a=a, b=b, ground=ground, top=top, up=up, mat=mats[len(out) % 4], back=r.choice((0.0, 0.04, 0.08)), paint=paint, holes=[], doors=[], grime=r.uniform(0.04, 0.22), side=s)
            door = r.randrange(n) if n > 1 else -1; wide, high, lift = r.choice((0.8, 0.88, 0.96)), r.choice((1.2, 1.32, 1.42)), r.uniform(-0.2, 0.2)
            for i in range(n):
                u = a + (i + 0.5) * w / n + r.uniform(-0.28, 0.28); y = ground(u)
                if i == door and abs(ground(u - 0.6) - ground(u + 0.6)) < 0.01 and free(wall, u, y + 0.1, 1.3, 2.4):
                    f['doors'].append((u, y + 0.13, 0.95, 2.05)); y += 0.6
                row = y + 1.5; low = True                                  # small and barred by the street, shutters above, now and then a blind wall
                while row + 1.5 < top:
                    tiny = low or r.random() < 0.1; ww, hh = (0.5, 0.62) if tiny else (wide, high); yy = row + (r.uniform(0, 0.4) if tiny else lift + r.uniform(-0.1, 0.1) - 0.35); v = u + r.uniform(-0.12, 0.12)
                    if r.random() < (0.6 if low else 0.84) and free(wall, v, yy, ww * (1 if tiny else 2.05), hh) and not any(abs(v - d[0]) < 1.3 and yy < d[1] + d[3] + 0.3 for d in f['doors']):
                        what = r.random(); f['holes'].append((v, yy, ww, hh, 'bars' if tiny else 'closed' if what < 0.45 else 'open', not tiny and what > 0.5 and r.random() < 0.42))
                    row += 3.0; low = False
            over = [h for h in f['holes'] if h[2] > 0.6 and h[1] > ground(h[0]) + 2.9 and free(wall, h[0], h[1] - 0.85, 1.6, 2.1)]
            if over and w > 3.5 and r.random() < 0.8:                      # one of them is a door, with a rail before it
                h = r.choice(over); f['holes'].remove(h); f['stand'] = (h[0], h[1] - 0.7, 0.9, 2.05, 'open', r.random() < 0.4); f['holes'].append(f['stand'])
            out.append(f)
    return out


def out_of(wall, u, y, z):
    """A point on a wall: along it, up, and out of it."""
    way, at = wall; at += z if way[1] == '+' else -z
    return (u, y, at) if way[0] == 'z' else (at, y, u)


def slab(L, f, u0, u1, y0, y1, z0, z1, mat, **how):
    a, b = out_of(f['wall'], u0, y0, z0), out_of(f['wall'], u1, y1, z1); L.box(a, b, mat, **how)


def coat(me, near):
    """Give every face the paint of the house it belongs to. The plaster is made of few large faces, so cut them first where the paint changes:
    between two houses, and half a metre above the street, where the foot of the wall is patched every spring."""
    bm = bmesh.new(); bm.from_mesh(me); turn = lambda v: (v[0], -v[2], v[1])
    for f in near:
        side = f['wall'][0][0] == 'x'; a, b, g = f['a'], f['b'], f['ground']; us = [a, *(z for z in (-14, -9, -6, 4, 9, 12) if side and abs(f['wall'][1]) > 30 and a < z < b), b]      # where street() bends
        planes = [(out_of(f['wall'], u, 0, 0), (0, 0, 1) if side else (1, 0, 0)) for u in (a, b)]
        for u, v in zip(us, us[1:]):
            u += 0.02; v -= 0.02; t = (g(v) - g(u)) / (v - u); planes.append((out_of(f['wall'], u, g(u) + 0.5, 0), (0, 1, -t) if side else (-t, 1, 0)))
        for at, way in planes:
            bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=turn(at), plane_no=turn(way), dist=1e-4)
    openings(bm, near)
    bm.to_mesh(me); bm.free(); count = len(me.polygons); q, n = np.empty(count * 3), np.empty(count * 3); me.polygons.foreach_get('center', q); me.polygons.foreach_get('normal', n); q, n = (v.reshape(-1, 3)[:, [0, 2, 1]] * (1, 1, -1) for v in (q, n))
    slots = np.empty(count, np.int32); me.polygons.foreach_get('material_index', slots); mats = np.array([m.name for m in me.materials], object)[slots]
    for f in near:
        (way, at), i = f['wall'], 0 if f['wall'][0][0] == 'x' else 2; u = q[:, 2 - i]; on = (n[:, i] * (1 if way[1] == '+' else -1) > 0.5) & (np.abs(q[:, i] - at) < 0.4) & (u > f['a']) & (u < f['b'])
        mats[on] = f['mat']; mats[on & (q[:, 1] < np.array([f['ground'](v) for v in u]) + 0.5)] = 'lime_rubble'
    mats[n[:, 1] > 0.8] = 'lime_old'; names = sorted(set(mats)); me.materials.clear()
    for m in names:
        me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    me.polygons.foreach_set('material_index', np.array([names.index(m) for m in mats], np.int32)); me.update()


def openings(bm, near):
    """Cut windows and doors out of the plaster as clean rectangles: cells this coarse would leave some across their corners. Frames cover the cut."""
    bm.normal_update(); turn = lambda v: (v[0], -v[2], v[1]); up = (0, 0, 1)
    for f in near:
        wall = f['wall']; side = wall[0][0] == 'x'; along = lambda v: -v[1] if side else v[0]; out = V(turn(out_of(wall, 0, 0, 1))) - V(turn(out_of(wall, 0, 0, 0))); at = V(turn(out_of(wall, 0, 0, 0))).dot(out)
        mine = {q for q in bm.faces if q.normal.dot(out) > 0.5 and abs(q.calc_center_median().dot(out) - at) < 0.4}
        for u, y, w, h, *_ in (*f['holes'], *f['doors']):
            u0, u1, y0, y1 = u - w / 2 - 0.05, u + w / 2 + 0.05, y - 0.05, y + h + 0.05; hit = set()
            for q in mine:
                us, ys = [along(v.co) for v in q.verts], [v.co[2] for v in q.verts]
                if max(us) > u0 and min(us) < u1 and max(ys) > y0 and min(ys) < y1:
                    hit.add(q)
            mine -= hit
            for where, way in (*((turn(out_of(wall, e, 0, 0)), (0, 1, 0) if side else (1, 0, 0)) for e in (u0, u1)), ((0, 0, y0), up), ((0, 0, y1), up)):
                cut = bmesh.ops.bisect_plane(bm, geom=[*{v for q in hit for v in q.verts}, *{e for q in hit for e in q.edges}, *hit], plane_co=where, plane_no=way, dist=1e-4)
                hit = {q for q in cut['geom'] if isinstance(q, bmesh.types.BMFace)}
            gone = {q for q in hit for c in (q.calc_center_median(),) if u0 < along(c) < u1 and y0 < c[2] < y1}
            mine |= hit - gone; bmesh.ops.delete(bm, geom=list(gone), context='FACES')


def walls(name, lo, hi, every, voxel=0.1):
    """The plaster of all fronts inside this box."""
    lo, hi = np.array(lo, float), np.array(hi, float); L = Lime(name, lo - 0.3, hi + 0.3, seed=5, soft=(0.03, 0.07), swell=0.016, voxel=voxel); r = random.Random(name); near = []
    for f in every:
        p, q = np.sort([out_of(f['wall'], f['a'], 0, -1), out_of(f['wall'], f['b'], 99, 0.3)], axis=0)
        if (p < hi + 0.3).all() and (q > lo - 0.3).all():
            near.append(f)
    for s in town.SOLIDS:                                                  # the blocks themselves, so that corners close: a little smaller where
        if border(s):                                                      # a front stands before them, and past the edge where nobody looks
            a, b = (np.array(v) for v in front.spans(s)); thin = b - a < 1.01; m = np.where(thin[[2, 1, 0]], -0.08, 0.08); m[1] = 0; a += m; b -= m
            for i in (0, 2):
                if b[i] > (30.9, 0, 24.8)[i]: b[i] += 0.4
                if a[i] < (-30.9, 0, -24.8)[i]: a[i] -= 0.4
            L.box(a, b, 'lime_old', grime=0.4)
    for f in near:
        a, b, g = f['a'], f['b'], f['ground']; low = min(g(a + 0.01), g(b - 0.01)) - 0.6; top = f['top']; d = -f['back']
        f['grime'] = min(f['grime'], 0.08) if f['mat'] == 'lime_old' else f['grime']; slab(L, f, a, b, low, top, -0.6, d, f['mat'], grime=f['grime'])
        if f['up'] and b - a > 4 and r.random() < 0.75:                      # a buttress, wide at the foot
            for e in ((a + 0.5, b - 0.5) if b - a > 7 else (r.choice((a + 0.45, b - 0.45)),)):
                y0 = g(e); h = r.uniform(3.2, 4.6)
                if all(not (abs(e - u) < w / 2 + 0.5 and y < y0 + h) for u, y, w, *_ in (*f['holes'], *f['doors'])) and free(f['wall'], e, y0 + 0.1, 0.8, h):
                    for j in range(16):
                        t = j / 16; slab(L, f, e - 0.4 + 0.08 * t, e + 0.4 - 0.08 * t, low if j == 0 else y0 + h * t, y0 + h * (t + 1 / 16), -0.2, d + 0.13 * (1 - t) ** 0.8, 'lime_old', grime=0.35)
    ob = L.build(within=(lo, hi), finest=4, adaptivity=0.7); coat(ob.data, near)
    me = ob.data; co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = coarse(co.reshape(-1, 3), 128); me.vertices.foreach_set('co', co.ravel()); vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
    col = me.color_attributes['Col'].data; c = np.empty(len(vi) * 4, np.float32); col.foreach_get('color', c); c = c.reshape(-1, 4); p = co[vi]           # Blender's axes: z up, y = -z
    for f in near:                                                         # the faces are large: one dirty corner, at a hole or under a ledge, would smear over metres of wall
        i = 0 if f['wall'][0][0] == 'x' else 1; u, off = (-p[:, 1], p[:, 0]) if i == 0 else (p[:, 0], -p[:, 1]); on = (np.abs(off - f['wall'][1]) < 0.5) & (u > f['a'] - 0.01) & (u < f['b'] + 0.01)
        c[on, 0] *= (p[on, 2] > f['top'] - 0.3) | (np.minimum(u[on] - f['a'], f['b'] - u[on]) < 0.1); c[on, 1] = f['grime'] + 0.1 * noise(p[on], 2.6, 5)
    foot = np.where(np.abs(p[:, 0]) > 30.5, np.interp(p[:, 1], (-12.01, -12, -9, -4, 5.99, 6, 9, 14), (0, 3, 3, 6, 6, 9, 9, 12)), lo[1] + 0.5); up = np.maximum(p[:, 2] - foot, 0)
    c[:, 1] = np.clip(c[:, 1] + 0.55 * np.exp(-up / 0.25) + 0.2 * np.exp(-up / 1.1), 0, 1); c[:, :2] = coarse(c[:, :2], 20); col.foreach_set('color', c.ravel())
    own = me.attributes['own'].data; q = np.empty(len(vi) * 3, np.float32); own.foreach_get('vector', q); q = coarse(q, 24); own.foreach_set('vector', q)
    first = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_start', first); me.attributes['axis'].data.foreach_set('value', np.abs(np.add.reduceat(q.reshape(-1, 3), first)).argmax(1).astype(np.int32))      # as in skin()


def leaf(k, w, h, mat, t=0.034, pitch=0.115):
    """A louvred shutter, hinged at x = 0, its back at z = 0: only what shows from the street."""
    s = 0.06; n = round((h - 0.14) / pitch); p = (h - 0.14) / n
    for x in (0, w - s):
        k.box((x, 0, 0), (x + s, h, t), mat, 0, skip='z-')
    for y in (0, h - 0.07):
        k.box((s, y, 0), (w - s, y + 0.07, t - 0.003), mat, 0, skip='z- x- x+')
    pts = [(x, 0.07 + p * i + e, z) for i in range(n) for e, z in ((0, 0.028), (p * 0.82, 0.004)) for x in (s, w - s)] + [(x, h - 0.07, 0.028) for x in (s, w - s)]
    k.piece(pts, [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(2 * n)], mat, 0.3, smooth=False)


def surround(k, w, h, t=0.13, foot=False):
    """A whitewashed frame drawn round an opening, which also gives the plaster a clean edge."""
    for a, b in (((-w / 2 - t, -0.02, -0.2), (-w / 2, h + t, 0.03)), ((w / 2, -0.02, -0.2), (w / 2 + t, h + t, 0.03)), ((-w / 2, h, -0.2), (w / 2, h + t, 0.03)), *([] if foot else [((-w / 2 - t, -0.12, -0.2), (w / 2 + t, -0.02, 0.026))])):
        k.box(a, b, 'lime_edge', 0.012 if foot else 0, skip='z- y-' if foot else 'z-')


def window(k, w, h, paint, kind, lit, pitch, deep=0.17):
    """What fills an opening in a front. kind: bars, closed or open. lit: somebody is at home."""
    r = k.rng; z = -deep; k.grime = r.uniform(0.1, 0.35); surround(k, w, h); k.grime = r.uniform(0.25, 0.55)
    k.box((-w / 2 - 0.09, -0.05, z), (w / 2 + 0.09, 0.004, 0.06), 'stone', 0, skip='z-')
    k.piece([(-w / 2 - 0.04, -0.03, z), (w / 2 + 0.04, -0.03, z), (w / 2 + 0.04, h + 0.04, z), (-w / 2 - 0.04, h + 0.04, z)], [(0, 1, 2, 3)], 'wood_dark' if kind == 'closed' else 'pane' if lit else 'glass', 0, False)
    if kind == 'bars':
        for i in range(3):
            x = (i - 1) * w / 3.4; k.box((x - 0.009, 0, -0.06), (x + 0.009, h, -0.042), 'iron', 0, skip='y- y+')
        k.box((-w / 2, h * 0.5 - 0.008, -0.064), (w / 2, h * 0.5 + 0.008, -0.04), 'iron', 0, skip='x- x+'); return
    lw = w / 2 - 0.004
    for s in (-1, 1):
        if kind == 'closed':
            with k.at(s * lw, 0.01, -0.055, ry=-s * r.uniform(0, 0.03)), (k.mirror('x') if s > 0 else k.at()):
                leaf(k, lw, h - 0.015, paint, pitch=pitch)
            continue
        with k.at(s * (w / 2 + 0.015), 0.01, 0.036, ry=s * (math.pi - r.uniform(0.01, 0.05))), (k.mirror('x') if s > 0 else k.at()), k.mirror('z'):
            leaf(k, lw, h - 0.015, paint, pitch=pitch)
        a, b = sorted((s * w / 2, s * (w / 2 - 0.055))); k.box((a, 0, z), (b, h, z + 0.05), paint, 0, skip='z- y- y+')
        a, b = sorted((s * 0.001, s * 0.03)); k.box((a, 0, z), (b, h, z + 0.035), paint, 0, skip='z- y- y+')
    for y0, y1 in ((0, 0.06), (h * 0.36 - 0.012, h * 0.36 + 0.012), (h * 0.68 - 0.012, h * 0.68 + 0.012), (h - 0.05, h)):
        k.box((-w / 2, y0, z), (w / 2, y1, z + 0.04), paint, 0, skip='z- x- x+')


def door(k, w, h, paint):
    """Shut, and a step up from the street."""
    z = -0.15; k.grime = 0.3; surround(k, w, h, 0.14, foot=True); k.grime = 0.45; k.box((-w / 2 - 0.1, -0.5, z), (w / 2 + 0.1, 0.0, REACH - 0.02), 'stone', 0.02, skip='y- z-')
    for s in (-1, 1):
        a, b = sorted((s * (w / 2 + 0.02), s * (w / 2 - 0.07))); k.box((a, 0, z - 0.05), (b, h, z + 0.06), paint, 0.006, skip='y- z-')
    k.box((-w / 2, h - 0.07, z - 0.05), (w / 2, h + 0.02, z + 0.058), paint, 0.006, skip='z-')
    flat = lambda a, b, y0, y1, at, mat: k.piece([(a, y0, at), (b, y0, at), (b, y1, at), (a, y1, at)], [(0, 1, 2, 3)], mat, 0, False); e = w / 2 - 0.07; cuts = [-e, *(-e + 2 * e * (i + k.rng.uniform(-0.16, 0.16)) / 6 for i in range(1, 6)), e]
    k.grime = 1; flat(-e, e, 0, h - 0.07, z + 0.01, 'wood_dark')           # boards before something dark
    for a, b in zip(cuts, cuts[1:]):
        k.grime = k.rng.uniform(0.25, 0.65); flat(a + 0.004, b - 0.004, 0.012, h - 0.07, z + k.rng.uniform(0.016, 0.02), paint)
    k.grime = 0.45
    for y in (0.2, h - 0.5):
        k.box((-w / 2 + 0.09, y, z + 0.016), (w / 2 - 0.09, y + 0.1, z + 0.04), paint, 0.005, skip='z-')
    x = w / 2 - 0.15; k.box((x - 0.025, h * 0.46, z + 0.018), (x + 0.025, h * 0.46 + 0.16, z + 0.028), 'iron', 0.003, skip='z-'); k.tube([(x, h * 0.46 + 0.12, z + 0.03), (x, h * 0.46 + 0.12, z + 0.07), (x, h * 0.46 + 0.02, z + 0.07)], 0.007, 'iron', 6, bend=0.02)


def balcony(k, w):
    """No deeper than REACH: a slab to stand a pot on and an iron rail."""
    d = REACH - 0.01; k.grime = 0.5; k.box((-w / 2, -0.1, -0.05), (w / 2, 0, d), 'stone', 0.015, skip='z-'); n = round(w / 0.13); e = 0.007; z = d - 0.03
    for i in range(n + 1):
        x = -w / 2 + 0.03 + (w - 0.06) * i / n; k.box((x - e, 0, z - e), (x + e, 0.93, z + e), 'iron', 0, skip='y- y+')
    for y, t in ((0.93, 0.018), (0.08, 0.01)):
        k.box((-w / 2 + 0.015, y, z - 0.016), (w / 2 - 0.015, y + t, z + 0.016), 'iron', 0)
        for s in (-1, 1):
            a, b = sorted((s * (w / 2 - 0.046), s * (w / 2 - 0.014))); k.box((a, y, 0), (b, y + t, z), 'iron', 0, skip='z- z+')
    for s in (-1, 1):
        with k.at(s * (w / 2 - 0.22), -0.1, 0):
            k.prism([(0, 0), (d - 0.03, 0), (d - 0.03, -0.04), (0, -0.2)], (0.05, 0, 0), (-0.05, 0, 0), 'stone')


def cable(k, f, u0, u1, y, r=0.008):
    """From a meter box on the wall along it and up to the roof, pinned and slack in between."""
    out = 0.014 - f['back']; a, b, c = (V(out_of(f['wall'], u, yy, out)) for u, yy in ((u0, y), (u1, y + 0.1), (u1, f['top'] - 0.4))); n = max(2, round((b - a).length / 0.8)); sag = lambda i: V((0, 0.02 * (i % 2), 0))
    k.tube([a.lerp(b, i / n) - sag(i) for i in range(n + 1)] + [b.lerp(c, i / 5) for i in range(1, 6)], r, 'iron', 4, caps=False)
    with town.facing(k, f['wall'], u0, y, -f['back']):
        k.grime = 0.5; k.box((-0.11, -0.3, 0), (0.11, 0.05, 0.1), 'paint_white', 0.008, skip='z-'); k.box((-0.012, -0.9, 0), (0.012, -0.3, 0.024), 'iron', 0, skip='z-')


def pipe(k, wall, u, y0, y1, r=0.042):
    """A rain pipe down the seam between two houses."""
    k.grime = k.rng.uniform(0.2, 0.6); n = max(1, round((y1 - y0) / 2)); h = (y1 - y0) / n; prof = [(r, 0)]
    for i in range(n):
        prof += [(r, h * (i + 1) - 0.12), (r * 1.22, h * (i + 1) - 0.11), (r * 1.22, h * (i + 1)), (r, h * (i + 1) + 0.01)]
    k.lathe(out_of(wall, u, y0, r + 0.015), (0, 1, 0), prof[:-1], 'lime_old', 6, caps=False)


def lamp(k, reach=0.17):
    """The lantern of house.py with a tenth of its faces."""
    k.grime = 0.4; k.box((-0.03, -0.12, 0), (0.03, 0.12, 0.012), 'iron', 0.003, skip='z-'); k.tube([(0, 0.08, 0.01), (0, 0.1, reach * 0.7), (0, 0.04, reach)], 0.008, 'iron', 5, bend=0.05)
    for at, prof, mat, seg in ((0.04, [(0.0, 0), (0.03, 0.02), (0.1, 0.08), (0.1, 0.095), (0.07, 0.095)], 'iron', 6), (-0.055, [(0.05, 0), (0.055, 0.03), (0.034, 0.2)], 'lamp', 8), (-0.25, [(0.034, 0), (0.062, 0.0), (0.05, 0.03), (0, 0.05)], 'iron', 6)):
        k.lathe((0, at, reach), (0, -1, 0), prof, mat, seg, caps=False)
    for i in range(6):
        c, q = math.cos(i * math.pi / 3), math.sin(i * math.pi / 3); k.tube([(c * 0.085, -0.05, reach + q * 0.085), (c * 0.06, -0.25, reach + q * 0.06)], 0.005, 'iron', 3, caps=False)


def build_hill_rim():
    every = plan()
    for s in (1, -1):
        span = lambda a, b: sorted((a * s, b * s)); n = 'east' if s > 0 else 'west'
        for i, (z0, z1, y0, y1) in enumerate(((12, 25, -0.5, 14), (4, 12, 2.5, 17), (-6, 4, 5.5, 20), (-14, -6, 8.5, 21), (-25.9, -14, 11.5, 23))):
            x0, x1 = span(30.7, 31.9); walls(f'{n}{i}', (x0, y0, z0), (x1, y1, z1), every)
        for j, (a, b, z0, z1, y0, y1) in enumerate(((23.7, 30.7, 19.7, 25, -0.5, 13.3), (15.7, 25.3, -25.9, -19.7, 11.5, 23), (6.6, 15.7, -25.9, -24.7, 11.5, 23), (25.3, 30.7, -25.9, -24.7, 11.5, 23))):
            x0, x1 = span(a, b); walls(f'{n} block{j}', (x0, y0, z0), (x1, y1, z1), every)
        k = Kit(f'fittings {n}', 3); r = k.rng
        for f in (f for f in every if f['side'] == s):
            out = -f['back']
            for hole in f['holes']:
                u, y, w, h, kind, lit = hole
                with town.facing(k, f['wall'], u, y, out):
                    window(k, w, h, f['paint'], kind, lit, 0.125 if y < f['ground'](u) + 5 else 0.24)
                    if hole is f.get('stand'):
                        balcony(k, w + 0.55)
            for u, y, w, h in f['doors']:
                with town.facing(k, f['wall'], u, y, out):
                    door(k, w, h, f['paint'])
                if r.random() < 0.6:
                    with town.facing(k, f['wall'], u + r.choice((-0.95, 0.95)), y + 1.95, out):
                        lamp(k)
            a, b, g, top = f['a'], f['b'], f['ground'], f['top']; k.grime = r.uniform(0.2, 0.4)
            for y, h, d in ((top - 0.34, 0.14, 0.07), (top - 3.3, 0.09, 0.045))[:r.choice((1, 2))]:      # bands under the roof and the top floor
                if all(not (y - 0.15 < q[1] + q[3] and y + h + 0.15 > q[1]) for q in f['holes']):
                    k.box(out_of(f['wall'], a, y, out - 0.1), out_of(f['wall'], b, y + h, out + d), 'lime_edge', 0.015)
            for u in ((a + 0.35, b - 0.35) if b - a > 5 else (b - 0.35,)):
                with town.facing(k, f['wall'], u, top - 0.5, out):
                    house.spout(k, REACH)
            y = g((a + b) / 2) + 2.6 + r.uniform(0, 0.3); clear = lambda u: free(f['wall'], u, y - 1, 0.3, 1.1) and all(abs(u - h[0]) > h[2] / 2 + 0.55 for h in (*f['holes'], *f['doors']) if h[1] < y + 0.2 and h[1] + h[3] > y - 1)
            if all(not (y - 0.15 < h[1] + h[3] and y + 0.25 > h[1]) for h in (*f['holes'], *f['doors'])):
                u0, u1 = (a + 0.6, b - 0.2) if r.random() < 0.5 else (b - 0.6, a + 0.2)
                if clear(u0):
                    cable(k, f, u0, u1, y)
        for f, e in zip(every, every[1:]):                                 # where one house meets the next
            if f['side'] == e['side'] == s and f['wall'] == e['wall'] and (u := next((u for u in (f['a'], f['b']) if u in (e['a'], e['b'])), None)) is not None:
                y = max(f['ground'](u - 0.05), f['ground'](u + 0.05))
                if free(f['wall'], u, y + 0.1, 0.2, 3):
                    pipe(k, f['wall'], u, y + 0.12, min(f['top'], e['top']) - 0.5)
        g = Green(f'climbers {n}', 41 + s); grown = 0
        for f in r.sample(every, len(every)):                              # bougainvillea on the white side, vines on the ochre one
            if f['side'] != s or not f['up'] or grown == 4:
                continue
            for u in (f['a'] + 0.75, f['b'] - 0.75):
                y = f['ground'](u); high = r.uniform(3.2, 5.5); near = [h for h in (*f['holes'], *f['doors']) if abs(h[0] - u) < h[2] / 2 + 0.5 and h[1] < y + high]
                if near or not free(f['wall'], u, y + 0.1, 0.6, high):
                    continue
                at = lambda du, dy, dz: V(out_of(f['wall'], u + du, y + dy, dz - f['back'])); k.grime = 0.5; vine(k, [at(0.1 * math.sin(i * 1.7), high * i / 5, 0.05) for i in range(6)], 0.034, 0.012); vine(k, [at(0.09 + 0.12 * math.sin(i * 1.3 + 1), high * 0.8 * i / 4, 0.045) for i in range(5)], 0.02, 0.008)
                flat = lambda a, b, c: (c, b, a) if f['wall'][0][0] == 'x' else (a, b, c); blobs = [(*at(r.uniform(-0.4, 0.4), high * q, 0.07), *flat(r.uniform(0.35, 0.75), r.uniform(0.35, 0.6), 0.14)) for q in (0.42, 0.58, 0.7, 0.82, 0.92, 1.0, 1.02)]
                bush(g, blobs, 1080, (0.064, 0.114), 0.6 if s < 0 else 0, behind=lambda p: (p[:, 0 if f['wall'][0][0] == 'x' else 2] - out_of(f['wall'], 0, 0, 0.01)[0 if f['wall'][0][0] == 'x' else 2]) * (1 if f['wall'][0][1] == '+' else -1) < 0); grown += 1; break
        k.build(); g.rows = [(coarse(v, 128), coarse(no, 8), *rest) for v, no, *rest in g.rows]; ob = g.build(); del ob['thin']; ob.data.attributes['part'].data.foreach_set('value', np.ones(len(ob.data.polygons), np.int32))      # seen from one side only; all leaves of one kind, which packs better


# ---------------------------------------------------------------- the hillside
# The land is drawn along its own contours: column by column along x, each a row of points from the shore up to the crest. So the walls of
# the terraced fields follow the hill by themselves, and the height of any place is a lookup.
STEP = 2.1                                                                 # from one field to the next
LEVELS = np.concatenate([np.arange(-1.6, 62, STEP), np.arange(64, 170, 4.5)])
FIELDS = int((LEVELS < 62).sum())


def wave(x, size, seed, other=0.0):
    p = np.zeros((len(x), 3)); p[:, 0] = x; p[:, 1] = other; p[:, 2] = seed * 5.3; return noise(p, size, seed)


def soft(t, a, b):
    t = np.clip((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


TRAIL = [(34, 20), (64, 31), (24, 42), (52, 53), (-8, 63), (-44, 74)]      # the path to the chapel: (x, height), from the town's back gate
CHAPEL = TRAIL[-1]


def trail(x, level):
    """How far above or below the path this is, in metres."""
    out = np.full(len(x), 99.0)
    for (a, p), (b, q) in zip(TRAIL, TRAIL[1:]):
        t = (x - a) / (b - a); on = (t > -0.05) & (t < 1.05); out = np.where(on, np.minimum(out, np.abs(level - (p + (q - p) * t))), out)
    return np.minimum(out, np.hypot((x - CHAPEL[0]) / 2.2, level - CHAPEL[1]))


def slope_line(x):
    """For every x: where the plain hillside has each of LEVELS (z), and how high the crest is."""
    a = np.abs(x); near = 1 - soft(a, 34, 75)
    shore = np.where(x > 0, np.interp(a, (0, 34, 62, 105, 170, 290, 380, 470, 620, 900), (25, 25, 12, 2, 34, 78, 190, 225, -120, -500)), np.interp(a, (0, 34, 58, 100, 165, 235, 330, 420, 560, 900), (25, 25, 34, 10, -14, 60, 165, 120, -200, -500)))
    shore = shore + (1 - near) * (wave(x, 46, 1) * 9 + wave(x, 15, 2) * 3)
    crest = np.where(x > 0, np.interp(a, (0, 70, 180, 300, 420, 560, 900), (118, 98, 142, 104, 52, 30, 5)), np.interp(a, (0, 90, 190, 300, 400, 520, 900), (118, 136, 96, 120, 60, 22, 5))) * (1 + 0.10 * wave(x, 60, 3) + 0.05 * wave(x, 21, 0))
    L = LEVELS[None]; grade = np.interp(L, (0, 2, 4, 20, 34, 60, 100, 170), (2.2, 1.5, 0.40, 0.40, 0.56, 0.60, 0.78, 0.9)) * (1 + 0.28 * (1 - near) * wave(x, 95, 1, 7))[:, None]
    d = np.cumsum(np.diff(LEVELS, prepend=LEVELS[0])[None] / grade, 1); far = np.clip(L / 55, 0, 1)
    z = shore[:, None] - d + far * (15 * wave(x, 72, 2, 3) + 6 * wave(x, 30, 3, 9))[:, None] + np.clip(L / 12, 0, 1) * ((1 - near) * 2.2 * wave(x, 13, 0, 5))[:, None]
    return z, crest


def profile(x):
    """Columns of the land at these x: z, height, how much each point is field (1) or wild (0). Two points to a field: foot and top of its wall."""
    x = np.asarray(x, float); z, crest = slope_line(x); n, m = z.shape; X, L = np.repeat(x[:, None], m, 1), np.repeat(LEVELS[None], n, 0)
    p = np.stack([X.ravel(), L.ravel() * 2.4, 0 * X.ravel()], 1); home = np.exp(-(X / 120) ** 2) * 0.55
    f = soft(noise(p, 52, 1).reshape(n, m) + 0.16 + home, 0, 0.3) * soft(L, 3, 5) * (1 - soft(L, 46, 62)) * (1 - soft(np.abs(X), 260, 420))
    f *= soft(trail(X.ravel(), L.ravel()).reshape(n, m), 1.2, 3.0)
    Z, Y, F = [], [], []
    for j in range(m):
        if j < FIELDS:
            k = min(j + 1, m - 1); t = 0.45; high = 0.86 + 0.08 * wave(x, 19, 1, j * 3.1)
            Z += [z[:, j], f[:, j] * (z[:, j] - 0.3) + (1 - f[:, j]) * (z[:, j] + (z[:, k] - z[:, j]) * t)]; Y += [LEVELS[j] + 0 * x, LEVELS[j] + STEP * (f[:, j] * high + (1 - f[:, j]) * t)]; F += [f[:, j]] * 2
        else:
            Z.append(z[:, j]); Y.append(LEVELS[j] + 0 * x); F.append(f[:, j])
    Z, Y, F = np.stack(Z, 1), np.stack(Y, 1), np.stack(F, 1); top = crest[:, None] * 0.8; Y = np.where(Y > top, top + crest[:, None] * 0.2 * (1 - np.exp(-(Y - top) / (crest[:, None] * 0.2))), Y)
    q = np.stack([np.repeat(x[:, None], Z.shape[1], 1).ravel(), Y.ravel(), Z.ravel()], 1); big = 1 + np.clip((np.abs(q[:, 0]) - 80) / 160, 0, 2); wild = (1 - F.ravel()) * soft(Y.ravel(), 0, 6) * soft(trail(q[:, 0], q[:, 1]), 0.5, 3)
    Y = Y + (wild * (noise(q, 13, 2) * 1.1 * big + noise(q, 5, 3) * 0.55)).reshape(Y.shape) + (noise(q, 7, 0) * 0.12).reshape(Y.shape)
    Z = np.minimum.accumulate(Z - np.arange(Z.shape[1]) * 1e-3, 1)
    inner = np.abs(x) < 31.995; Z[inner] = np.minimum(Z[inner], -26.3 - np.arange(Z.shape[1]) * 1e-4)
    return Z, Y, F


def land(x, z):
    """Height of the ground at these places."""
    x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)); Z, Y, _ = profile(x); return np.array([np.interp(-b, -q, y) for b, q, y in zip(z, Z, Y)])


def spot(x, level):
    """Where the land at x reaches this height: (z, y)."""
    Z, Y, _ = profile([x]); z = float(np.interp(level, np.maximum.accumulate(Y[0]), Z[0])); return z, float(land(x, z)[0])


def skin(name, p, tri, no, mats, grime, axis=None):
    """A mesh from rows of numbers: points, corners of triangles, a normal and dirt for every point, a material for every triangle."""
    me = bpy.data.meshes.new(name); me.from_pydata(p.tolist(), [], tri.tolist()); names = sorted(set(mats))
    for m in names:
        me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    me.polygons.foreach_set('material_index', np.array([names.index(m) for m in mats], np.int32)); c = tri.ravel(); col = np.zeros((len(c), 4)); col[:, 1] = coarse(np.clip(grime[c], 0, 1), 12); col[:, 3] = 1
    no = coarse(no[c], 24); axis = np.abs(no.reshape(-1, 3, 3).sum(1)).argmax(1) if axis is None else np.full(len(tri), axis)                       # not the triangle's own: surface.js cannot lay out a surface along its normal
    finish(me, p[c], no, axis, np.ones(len(tri), int), col, np.full(len(tri), 3)); bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, me))


def normals(p, tri):
    n = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]); out = np.zeros_like(p)
    for i in range(3):
        np.add.at(out, tri[:, i], n)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def columns():
    out = [32.0]
    while out[-1] < 900:
        out.append(out[-1] + 2.1 * (1 + (out[-1] - 32) / 85))
    out = np.array(out); return np.concatenate([-out[::-1], np.linspace(-31.99, 31.99, 25), out])


def hillside():
    """The slope behind the town with all its walls; the coast to both sides in longer steps."""
    xs = columns(); Z, Y, F = profile(xs); crest = slope_line(xs)[1]; m = Z.shape[1]; every = list(range(m)); r = np.random.default_rng(4); shift, wide = r.uniform(0, 40, m), r.uniform(16, 34, m)
    for name, cols, rows in (('hillside', np.abs(xs) < 150, every), ('coast east', xs > 138, every[0:2 * FIELDS:4] + every[2 * FIELDS:]), ('coast west', xs < -138, every[0:2 * FIELDS:4] + every[2 * FIELDS:])):
        x, high, n = xs[cols], crest[cols], int(cols.sum()); pts, tris, mats, dirt = [], [], [], []
        for i, (j, k) in enumerate(zip(rows, rows[1:])):                   # every strip on its own, so the edge of a wall stays an edge
            rise = k == j + 1 and j < 2 * FIELDS and j % 2 == 0; a, b = (np.stack([x, Y[cols, q], Z[cols, q]], 1) for q in (j, k)); q = 2 * np.arange(n - 1)
            t = np.stack([np.stack([q, q + 2, q + 3], 1), np.stack([q, q + 3, q + 1], 1)], 1).reshape(-1, 3); f = np.repeat((F[cols, j][:-1] + F[cols, j][1:]) / 2, 2); mid = np.repeat((a[:-1] + a[1:] + b[:-1] + b[1:]) / 4, 2, 0)      # one finish to a patch
            plot = np.floor((mid[:, 0] + shift[j]) / wide[j]).astype(int); crop = np.array(['scrub', 'earth', 'scrub', 'earth', 'scrub', 'scrub'])[(plot * 7 + j * 3 + (plot * plot) % 5) % 6]
            pts.append(coarse(np.stack([a, b], 1).reshape(-1, 3), 16)); tris.append(t + i * 2 * n); mats.append(np.where(mid[:, 1] < 1.6, 'stone', np.where(f > 0.5, np.where((np.abs(mid[:, 0]) < 80) & (mid[:, 1] < 45) & (plot % 3 == 0), 'lime_rubble', 'stone') if rise else crop, 'scrub'))); dirt.append(np.full(2 * n, 0.1 if rise else 0.24))
        p, tri, mat = np.concatenate(pts), np.concatenate(tris), np.concatenate(mats); c = p[tri]; top = np.repeat(np.tile(high, len(rows) - 1), 2)
        ok = (c[:, :, 1].max(1) > -1.3) & ~(p[:, 1] > top * 0.975)[tri].all(1) & (np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1) > 1e-3) & ~((np.abs(c[:, :, 0]) < 31.995).all(1) & (np.ptp(c[:, :, 2], axis=1) < 0.02) & (c[:, :, 1].max(1) < 20))
        tri, mat = tri[ok], mat[ok]; skin(name, p, tri, normals(p, tri), mat.tolist(), np.concatenate(dirt) + noise(p, 26, 2) * 0.22 + noise(p, 8, 3) * 0.2 + noise(p, 3.1, 1) * 0.1)


# ---------------------------------------------------------------- what grows
class Crowns:
    """Every crown and bush as one mesh: lumps with rough outlines, and leaves on those that stand near enough, one triangle each. A leaf is
    lit the way the crown faces there, and drawn from outside only."""

    def __init__(self, seed):
        self.r, self.rows, self.n = np.random.default_rng(seed), [], 0

    def put(self, p, n, tri, mat, grime):
        self.rows.append((p, n, np.asarray(tri) + self.n, np.broadcast_to(mat, len(tri)), np.broadcast_to(grime, len(p)))); self.n += len(p)

    def body(self, x, y, z, prof, seg, rough, mats=('leaf', 'leaf', 'leaf_dry'), oval=1.0, deep='scrub', rag=0.5):
        """A crown as one ragged skin: rings of (radius, height) from below to above, every corner pushed in or out. What lies deep is darker."""
        r = self.r; prof = np.array(prof, float); n = len(prof); a = (np.arange(seg) + 0.5 * (np.arange(n)[:, None] % 2) + r.uniform(-0.2, 0.2, (n, seg))) * 2 * math.pi / seg + r.uniform(0, 6)
        push = r.uniform(-1, 1, (n, seg)); w = prof[:, :1] * (1 + rough * push); rise = np.gradient(prof[:, 1])[:, None] * r.uniform(-0.3, 0.3, (n, seg)); d = np.stack([np.cos(a) * w, prof[:, 1:] + rise, np.sin(a) * w * oval], 2).reshape(-1, 3)
        low, high = prof[0, 1], prof[-1, 1]; d = np.concatenate([[(0, low - 0.1 * prof[0, 0], 0)], d, [(0, high + 0.4 * prof[-1, 0], 0)]]); push = np.concatenate([[-1], push.ravel(), [0.5]]); e = lambda j, i: 1 + j * seg + i % seg; last = len(d) - 1
        tri = [(0, e(0, i), e(0, i + 1)) for i in range(seg)] + [(last, e(n - 1, i + 1), e(n - 1, i)) for i in range(seg)]
        for j in range(n - 1):
            for i in range(seg):
                tri += ((e(j, i), e(j + 1, i), e(j, i + 1)), (e(j, i + 1), e(j + 1, i), e(j + 1, i + 1))) if j % 2 == 0 else ((e(j, i), e(j + 1, i), e(j + 1, i + 1)), (e(j, i), e(j + 1, i + 1), e(j, i + 1)))
        tri = np.array(tri); main = mats[r.integers(0, len(mats))]; mid = (d * (1, 0, 1)).copy(); mid[:, 1] = (d[:, 1] - (low + high) / 2) / max(0.3, (high - low) / 2 / max(prof[:, 0].max(), 0.01)); no = unit(unit(mid) + r.normal(size=d.shape) * rag)
        self.put(coarse(d + (x, y, z), 16 if prof[:, 0].max() > 0.6 else 32), coarse(no, 8), tri, np.where(push[tri].mean(1) < -0.28, deep, main), np.where(d[:, 1] < (low + high) / 2, 0.6, 0.3))

    def lump(self, x, y, z, rx, ry, rz, seg, rings, rough=0.2, **how):
        t = np.linspace(-0.82, 0.86, rings); self.body(x, y, z, np.stack([np.sqrt(1 - t * t) * rx, t * ry], 1), seg, rough, oval=rz / rx, **how)

    def leaves(self, blobs, count, size, wide=0.5, hang=0.1, mats=('leaf_dry', 'leaf', 'leaf_dry')):
        """Over a heap of blobs (x, y, z, rx, ry, rz)."""
        r = self.r; b = np.array(blobs, float); area = b[:, 3] * b[:, 4] + b[:, 4] * b[:, 5] + b[:, 3] * b[:, 5]; at = r.choice(len(b), int(count * 1.7), p=area / area.sum()); d = unit(r.normal(size=(len(at), 3)) + (0, 0.15, 0)); rad = b[at, 3:]
        p = b[at, :3] + d * rad * ((1 + 0.2 * noise(b[at, :3] + d * rad, 0.4, 5)) * (1 - r.random(len(at)) ** 2.4 * 0.35))[:, None]; q = (((p[:, None] - b[None, :, :3]) / b[None, :, 3:]) ** 2).sum(2); q[np.arange(len(p)), at] = 9; ok = q.min(1) > 0.7
        p, out = p[ok][:count], unit(d / rad)[ok][:count]; n = len(p); tilt = r.normal(size=(n, 3)); face = unit(out + tilt * 0.45); along = unit(np.cross(face, r.normal(size=(n, 3))) + out * 0.3 + (0, -hang, 0)); side = np.cross(face, along); L = r.uniform(*size, (n, 1))
        v = np.stack([p - side * L * wide / 2, p + side * L * wide / 2, p + along * L], 1); turn = (np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]) * out).sum(1) < 0; v[turn] = v[turn][:, ::-1]; no = coarse(unit(out + face * 0.4), 6); which = r.integers(0, len(mats), n)
        cell = np.floor((v[:, 0] - v[:, 0].min(0)) / (size[1] * 1.6)).astype(int); order = np.lexsort((cell[:, 0] * (1 - 2 * (cell[:, 2] % 2)), cell[:, 2], cell[:, 1])); v, no, which = coarse(v[order], 2 ** math.ceil(math.log2(4.5 / size[1]))), no[order], which[order]      # neighbours next to each other pack better
        for i, m in enumerate(mats):
            g = which == i; c = int(g.sum())
            if c:
                self.put(v[g].reshape(-1, 3), np.repeat(no[g], 3, 0), np.arange(3 * c).reshape(-1, 3), m, 0.25)

    def build(self, name, axis=1):
        p, n, tri, mat, g = (np.concatenate([r[i] for r in self.rows]) for i in range(5)); n[:, 1] += 0.125 * (np.abs(n[:, 1]) < 0.06); skin(name, p, tri, n, mat.tolist(), g, axis)      # 1: laid out from above, so no normal may lie quite flat


def olive(k, g, x, y, z, s, near):
    """A grey-green crown in two or three heads on a short, split trunk."""
    r = k.rng; heads = [(x + r.uniform(-0.6, 0.6) * s, y + (1.9 + r.uniform(-0.3, 0.35)) * s, z + r.uniform(-0.6, 0.6) * s, r.uniform(0.85, 1.25) * s, r.uniform(0.65, 0.95) * s, r.uniform(0.85, 1.25) * s) for _ in range((2, 2, 4)[near])]
    if near:
        for hx, hy, hz, *_ in heads[:3]:
            k.grime = 0.6; k.tube([(x, y - 0.4, z), (x + r.uniform(-0.1, 0.1), y + 0.6 * s, z + r.uniform(-0.1, 0.1)), (hx, hy - 0.3 * s, hz)], 0.1 * s, 'wood_dark', 5 if near == 2 else 3, caps=False)
    for h in heads:
        g.lump(*h[:3], *(v * (1, 0.84, 0.72)[near] for v in h[3:]), *((6, 3), (8, 4), (10, 6))[near], (0.2, 0.22, 0.16)[near], mats=('leaf_dry', 'leaf_dry', 'leaf'), rag=(0.5, 0.3, 0.1)[near])
    if near:
        g.leaves(heads, (0, 110, 880)[near], ((0, 0), (0.3, 0.62), (0.17, 0.38))[near], 0.5, mats=('leaf_dry', 'leaf_dry', 'leaf'))


def cypress(g, x, y, z, h, near):
    w = h * g.r.uniform(0.07, 0.1); t = np.linspace(0.03, 0.97, (5, 7, 12)[near]); rad = np.interp(t, (0, 0.06, 0.2, 0.36, 0.6, 0.8, 0.93, 1), (0.35, 0.7, 0.96, 1, 0.78, 0.48, 0.2, 0.05)) * w
    g.body(x, y, z, np.stack([rad * (1, 0.9, 0.8)[near], t * h], 1), (5, 6, 9)[near], 0.12, ('leaf',), deep='leaf', rag=(0.5, 0.3, 0.1)[near])
    if near:
        g.leaves([(x, y + h * a, z, w * q, h * 0.14, w * q) for q, a in ((0.7, 0.07), (0.92, 0.18), (1.0, 0.32), (0.92, 0.46), (0.74, 0.6), (0.52, 0.74), (0.3, 0.86))], (0, 80, 540)[near], ((0, 0), (0.4, 0.85), (0.2, 0.45))[near], 0.34, hang=-2.4, mats=('leaf', 'leaf', 'scrub'))


def shrub(g, x, y, z, s, near):
    r = g.r
    for _ in range((1, 2, 3)[near]):
        b = (x + r.uniform(-0.5, 0.5) * s, y + 0.2 * s, z + r.uniform(-0.5, 0.5) * s, *(s * r.uniform(a, b) for a, b in ((0.5, 0.95), (0.35, 0.65), (0.5, 0.95)))); g.lump(*b[:3], *(v * (1, 0.85, 0.75)[near] for v in b[3:]), *((5, 2), (6, 3), (8, 4))[near], 0.25, mats=('leaf', 'leaf_dry', 'scrub'), rag=(0.5, 0.3, 0.1)[near])
        if near:
            g.leaves([b], (0, 16, 80)[near], ((0, 0), (0.25, 0.5), (0.14, 0.32))[near], 0.45, mats=('leaf', 'leaf_dry', 'leaf_dry'))


def boulder(g, x, y, z, s):
    """Round and worn."""
    r = g.r; t = np.array((-0.75, -0.05, 0.62)); g.body(x, y, z, np.stack([np.sqrt(1 - t * t) * s, t * s * r.uniform(0.55, 0.85)], 1), 7, 0.15, ('stone', 'stone', 'flag'), oval=r.uniform(0.65, 1.1), deep='stone', rag=0.08)


def growth(free_at):
    """Olives along the terraces, cypresses in groups, scrub where nobody digs. free_at(x, z, m): no house stands within m."""
    k, g, stones = Kit('trunks', 21), Crowns(22), Crowns(24); r = random.Random(23); olives = []
    for group in range(64):                                                # an orchard: a few rows on neighbouring fields
        x0 = r.choice((-1, 1)) * (r.uniform(0, 60) if group < 22 else 34 + r.expovariate(1 / 60)); l0 = r.randrange(9 if abs(x0) < 34 else 2, FIELDS - 3); wide = r.uniform(9, 26)
        for j in range(l0, min(l0 + r.randint(2, 5), FIELDS - 1)):
            x = x0 - wide / 2 + r.uniform(-3, 3)
            while x < x0 + wide / 2:
                olives.append((x, j)); x += r.uniform(4.2, 8.5)
    xs = np.array([o[0] for o in olives]); places = []
    for (x, j), z, f in zip(olives, slope_line(xs)[0], profile(xs)[2]):
        at = z[j] + (z[j + 1] - z[j]) * r.uniform(0.35, 0.7)
        if f[2 * j] > 0.6 and free_at(x, at, 2.2) and all((x - a) ** 2 + (at - b) ** 2 > 9 for a, b in places):
            places.append((x, at))
    for (x, at), y in zip(places, land(*np.array(places).T)):
        d = math.hypot(x, at + 12); s = r.uniform(0.8, 1.35) if r.random() < 0.85 else r.uniform(0.5, 0.7)
        if y > 1 and d < 230:
            olive(k, g, x, float(y) - 0.05, at, s * 1.25, 2 if d < 46 else 1 if d < 95 else 0)
    stands = ((CHAPEL[0] - 8, CHAPEL[1] + 1, 5, 4), (CHAPEL[0] + 9, CHAPEL[1] - 1, 4, 3), (-19, 25, 4, 4), (12, 33, 5, 5), (43, 27, 5, 4), (-47, 22, 5, 5), (-72, 38, 7, 8), (74, 44, 7, 8), (-28, 52, 4, 5), (98, 26, 8, 9), (-120, 30, 9, 10), (150, 40, 9, 12), (-190, 34, 9, 14), (60, 9, 4, 5), (-62, 11, 4, 5), (8, 78, 6, 9), (-95, 70, 5, 9), (120, 84, 6, 12))
    for x0, level, count, spread in stands:
        for _ in range(count):
            x = x0 + r.gauss(0, spread); z, y = spot(x, level + r.gauss(0, 1.5)); d = math.hypot(x, z + 12)
            if free_at(x, z, 1.0):
                cypress(g, x, y, z, r.uniform(6, 11) * (0.7 if r.random() < 0.2 else 1), 2 if d < 46 else 1 if d < 100 else 0)
    spots = []                                                             # scrub and rocks keep to the wild ground, and to each other
    for _ in range(150):
        x0 = r.choice((-1, 1)) * (r.uniform(0, 70) if r.random() < 0.4 else 34 + r.expovariate(1 / 70)); level = r.uniform(4, 96)
        spots += [(x0 + r.gauss(0, 4.5), level + r.gauss(0, 2.2), r.random()) for _ in range(r.randint(3, 9))]
    for (x, level, what), Z, Y, F in zip(spots, *profile([s[0] for s in spots])):
        i = int(np.argmin(np.abs(Y - level))); y, z = float(Y[i]), float(Z[i]); d = math.hypot(x, z + 12); s = 1 + max(0, d - 60) / 110
        if (F[i] > 0.5 and what < 0.75) or y < 1.5 or not free_at(x, z, 1.2) or trail(np.array([x]), np.array([y]))[0] < 1.4:
            continue
        boulder(stones, x, y, z, r.uniform(0.4, 1.2) * s) if what < 0.3 and F[i] < 0.5 else shrub(g, x, y, z, r.uniform(0.7, 1.7) * s, 2 if d < 42 else 1 if d < 90 else 0)
    xs = np.concatenate([np.arange(-74, -33, 1.7), np.arange(-30, 31, 2.2), np.arange(34, 75, 1.7)]); xs += g.r.uniform(-0.8, 0.8, len(xs)); Z, Y, F = profile(xs)
    for i, j in zip(*np.nonzero((F[:, 1:2 * FIELDS:2] > 0.5) & (g.r.random((len(xs), FIELDS)) < 0.42))):      # tufts hang over the walls of the fields in sight of the town
        x, y, z = float(xs[i]), float(Y[i, 2 * j + 1]), float(Z[i, 2 * j + 1]); d = math.hypot(x, z + 12)
        if y > 2 and d < 62 and free_at(x, z, 0.4):
            g.leaves([(x, y + 0.05, z + 0.05, r.uniform(0.3, 0.8), r.uniform(0.15, 0.3), 0.25)], 10, (0.25, 0.55), 0.2, hang=r.uniform(-1.2, 0.6), mats=('leaf_dry', 'scrub') if r.random() < 0.6 else ('earth', 'leaf_dry'))
    k.build(); g.build('crowns'); stones.build('boulders', None)


# ---------------------------------------------------------------- who lives there
def home(k, x, y, z, w, d, h, ry, wall, paint, near, roof='flat', down=4.0, hidden=0.0):
    """A house one only sees from afar, its front to the sea. hidden: nobody sees it up to this height. near: 2 over the wall, 1 in sight of the scope, 0 a white speck."""
    r = k.rng; k.grime = r.uniform(0.05, 0.4)
    with k.at(x, y, z, ry=ry):
        k.box((-w / 2, -down, -d / 2), (w / 2, h, d / 2), wall, 0.07 if near == 2 else 0, skip='y-')
        if roof == 'tile':
            with (k.at() if w > d else k.at(ry=math.pi / 2)):
                a, b = (w / 2, d / 2) if w > d else (d / 2, w / 2); e, u = 0.28, b * 0.42; n = round(2 * a / (0.34 if near == 2 else 1.1)); k.prism([(-b, 0), (b, 0), (0, u)], (-a, h, 0), (a, h, 0), wall, up=(0, 1, 0))
                for s in (-1, 1):
                    line = [(-a - 0.15 + (2 * a + 0.3) * i / (2 * n) * 1.0, 0.07 * (i % 2) if near == 2 else 0.04) for i in range(2 * n + 1)][::s]; k.grime = r.uniform(0.1, 0.5)
                    k.sheet([[(x1, h - u / b * e + y1, s * (b + e)) for x1, y1 in line], [(x1, h + u + 0.05 + y1, 0) for x1, y1 in line]], 'tile')
        elif near:
            t, e = 0.24, 0.3; k.grime = 0.5; k.box((-w / 2 + t, h - 0.2, -d / 2 + t), (w / 2 - t, h + 0.03, d / 2 - t), 'lime_old', 0, skip='y- x- x+ z- z+')
            for a, b in (((-w / 2, h, d / 2 - t), (w / 2, h + e, d / 2)), ((-w / 2, h, -d / 2), (w / 2, h + e, -d / 2 + t)), ((-w / 2, h, -d / 2 + t), (-w / 2 + t, h + e, d / 2 - t)), ((w / 2 - t, h, -d / 2 + t), (w / 2, h + e, d / 2 - t))):
                k.box(a, b, wall, 0.05 if near == 2 else 0, skip='y-')
        if roof == 'flat' and r.random() < 0.55:
            a, b = r.uniform(-0.3, 0.3) * w, r.uniform(-0.3, 0.2) * d; k.box((a - 0.35, h, b - 0.3), (a + 0.35, h + 1.1, b + 0.3), 'lime_old', 0, skip='y-'); k.box((a - 0.42, h + 1.1, b - 0.37), (a + 0.42, h + 1.2, b + 0.37), 'stone', 0)
        for turn, wide, off in ((0, w, d / 2), (math.pi / 2, d, w / 2), (-math.pi / 2, d, w / 2)):
            n = max(1, round(wide / 2.6))
            with k.at(ry=turn), k.at(z=off):
                for j in range(max(0 if hidden else 1, int((h - hidden) / 2.9))):
                    for i in range(n):
                        u, v = (i + 0.5) * wide / n - wide / 2 + r.uniform(-0.2, 0.2), hidden + 0.95 + j * 2.9 - (0.95 if j == 0 and not hidden and r.random() < 0.3 else 0); a = turn + ry
                        if r.random() < (0.8 if turn == 0 else 0.5) and (down < 1 or max(land([x + (u + e) * math.cos(a) + (off + 0.3) * math.sin(a) for e in (-0.9, 0.9)], [z - (u + e) * math.sin(a) + (off + 0.3) * math.cos(a) for e in (-0.9, 0.9)])) < y + max(v - 0.1, 0.3)):
                            opening(k, u, v, paint, near)


def opening(k, x, y, paint, near):
    """A window or, at the foot of the wall, a door."""
    r = k.rng; w, h = r.uniform(0.7, 0.95), r.uniform(1.1, 1.4) + (0.8 if y < 0.5 else 0); lit, shut = r.random() < 0.16, r.random() < 0.45 or y < 0.5
    def flat(a, b, c, d, z, mat):
        k.piece([(a, c, z), (b, c, z), (b, d, z), (a, d, z)], [(0, 1, 2, 3)], mat, 0, False)
    if near == 2:
        flat(x - w / 2 - 0.11, x + w / 2 + 0.11, y, y + h + 0.11, 0.01, 'lime_edge')
    flat(x - w / 2, x + w / 2, y, y + h, 0.02, paint if shut else 'pane' if lit else 'glass')
    if near and not shut:
        for s in (-1, 1):
            a, b = sorted((x + s * w / 2, x + s * w)); k.box((a, y, 0), (b, y + h, 0.05), paint, 0, skip='z-')
        flat(x - 0.03, x + 0.03, y, y + h, 0.03, paint)
    if near == 2:
        k.box((x - w / 2 - 0.07, y - 0.08, 0), (x + w / 2 + 0.07, y, 0.09), 'stone', 0, skip='z-')


def neighbours(k, every):
    """The houses the fronts belong to, reaching back from the wall, some with a room more on the roof; then the next ones up and down the hill."""
    r = k.rng; taken = []
    for f in every:
        if not f['up']:
            continue
        (way, at), s, a, b, top, deep = f['wall'], f['side'], f['a'], f['b'], f['top'], r.uniform(5, 8); wall = 'lime' if f['mat'] == 'lime_rubble' else f['mat']; y = f['ground']((a + b) / 2)
        x, z, w, d = (s * (31.95 + deep / 2), (a + b) / 2, deep, b - a) if way[0] == 'x' else ((a + b) / 2, -25.95 - deep / 2, b - a, deep)
        more = r.choice((3.6, 6.3, 6.6)) if way[0] == 'z' else r.choice((0.1, 0.35, 0.6)); home(k, x, y, z, w, d, top - y + more, 0, wall, f['paint'], 2, hidden=top - y + 0.4); top += more; taken.append((x, z, max(w, d) * 0.62))
        if r.random() < 0.6:                                               # one room more, set back
            q = 0.62; home(k, x + s * w * 0.12 * (way[0] == 'x'), top, z + d * r.uniform(-0.12, 0.12) - d * 0.12 * (way[0] == 'z'), w * q, d * q, 2.9, 0, r.choice(('lime', 'lime_old', wall)), f['paint'], 2, r.choice(('flat', 'flat', 'tile')), down=0.1)
    for s in (1, -1):
        home(k, s * 20.5, 12, -28.4, 8.6, 4.8, r.choice((13.6, 16.4)), 0, 'lime_old' if s > 0 else 'lime', 'paint_green' if s > 0 else 'paint_blue', 2, r.choice(('flat', 'tile')), hidden=10.4); taken.append((s * 20.5, -28.4, 5))
        for _ in range(400):
            x, z = s * r.uniform(36, 78), r.uniform(-62, 19); w, d = r.uniform(6, 10), r.uniform(5, 7.5)
            if r.random() < (abs(x) - 36) / 70 or any(math.hypot(x - a, z - b) < c + max(w, d) * 0.62 for a, b, c in taken):
                continue
            y = float(land(x, z + d / 2)[0])
            if y > 1.2:
                taken.append((x, z, max(w, d) * 0.6)); home(k, x, y, z, w, d, r.choice((3.2, 5.9, 5.9, 6.4)), r.uniform(-0.12, 0.12), r.choice(('lime', 'lime_old', 'ochre' if s > 0 else 'lime', 'lime')), r.choice(('paint_green', 'paint_blue')), 2 if abs(x) < 50 else 1, 'tile' if r.random() < 0.14 else 'flat')
    for x, z, w, d, h, roof in ((-22, -35, 8, 6, 5.9, 'flat'), (-12, -39, 7, 6, 3.2, 'flat'), (17, -37, 9, 6, 5.9, 'tile'), (27, -42, 7, 6, 3.2, 'flat'), (-29, -47, 7, 6, 3.2, 'tile')):
        taken.append((x, z, 6)); home(k, x, float(land(x, z + d / 2)[0]), z, w, d, h, r.uniform(-0.1, 0.1), r.choice(('lime', 'lime_old')), r.choice(('paint_green', 'paint_blue')), 2, roof)
    return taken


def villages(k):
    """More of the same town along the coast, thinning out, and farmhouses in the fields."""
    r = k.rng; taken = []
    for x0, l0, sx, sl, count in ((-128, 12, 22, 9, 46), (142, 12, 26, 10, 46), (-262, 14, 30, 9, 26), (330, 16, 34, 9, 22), (-90, 44, 45, 12, 7), (95, 52, 40, 14, 8)):
        for _ in range(count):
            x = r.gauss(x0, sx); z, _ = spot(x, max(3, r.gauss(l0, sl))); w, d = r.uniform(6, 11), r.uniform(5, 8)
            if abs(x) < 80 or any(abs(x - a) < 8.5 and abs(z - b) < 6.5 for a, b, _ in taken):
                continue
            taken.append((x, z, 7)); home(k, x, float(land(x, z + d / 2)[0]), z, w, d, r.choice((3.2, 5.9, 5.9, 8.7)), r.uniform(-0.2, 0.2), r.choice(('lime', 'lime', 'lime_old', 'ochre')), r.choice(('paint_blue', 'paint_green')), 1 if abs(x) < 190 else 0, 'tile' if r.random() < 0.16 else 'flat')
    return taken


def chapel(k):
    """A vaulted room with a bell gable, its door to the sea."""
    x = CHAPEL[0]; z, y = spot(*CHAPEL); w, d, h = 5.2, 8.5, 3.6; e = d / 2; top = h + w * 0.42; k.grime = 0.15
    with k.at(x, y, z - 3, ry=-0.25):
        k.box((-w / 2 - 2.5, -6, -e - 1), (w / 2 + 2.5, 0, e + 4.5), 'lime_rubble', 0, skip='y-'); k.box((-w / 2, 0, -e), (w / 2, h, e), 'lime', 0.06, skip='y-')
        k.prism([(math.cos(math.pi * i / 12) * w / 2, h + math.sin(math.pi * i / 12) * w * 0.42) for i in range(13)], (0, 0, -e), (0, 0, e), 'lime')
        for s in (-1, 1):
            a, b = sorted((s * 0.95, s * 0.5)); k.box((a, h, e - 0.5), (b, top + 1.5, e + 0.05), 'lime', 0.03)
        k.box((-0.95, h, e - 0.5), (0.95, top + 0.3, e + 0.05), 'lime', 0.03); k.box((-1.05, top + 1.5, e - 0.55), (1.05, top + 1.75, e + 0.1), 'lime', 0.04); k.prism([(-0.95, 0), (0.95, 0), (0, 0.8)], (0, top + 1.75, e - 0.5), (0, top + 1.75, e + 0.05), 'lime')
        k.lathe((0, top + 0.72, e - 0.22), (0, 1, 0), [(0.33, 0), (0.24, 0.2), (0.16, 0.5), (0, 0.56)], 'iron', 10, caps=False)
        for a, c, q, mat in ((0.6, 0, 2.3, 'paint_blue'), (0.25, 3.0, 3.6, 'pane')):
            k.piece([(-a, c, e + 0.02), (a, c, e + 0.02), (a, q, e + 0.02), (-a, q, e + 0.02)], [(0, 1, 2, 3)], mat, 0, False)
        k.box((-w / 2 - 2.5, 0, e + 4.1), (w / 2 + 2.5, 0.8, e + 4.5), 'lime_rubble', 0.05, skip='y-'); k.box((-w / 2 - 2.5, 0, -e - 1), (-w / 2 - 2.1, 0.8, e + 4.1), 'lime_rubble', 0.05, skip='y-')
    return x, z - 3, 9


def way_up(k):
    """The path, with a low wall on its valley side."""
    pts = [(a + (b - a) * i / n, p + (q - p) * i / n) for (a, p), (b, q) in zip(TRAIL, TRAIL[1:]) for n in [round(abs(b - a) / 1.6)] for i in range(n)] + [TRAIL[-1]]
    x, level = np.array(pts).T; z = np.array([np.interp(v, LEVELS, q) for v, q in zip(level, slope_line(x)[0])]); t = np.stack([np.gradient(x), np.gradient(z)], 1); t /= np.linalg.norm(t, axis=1, keepdims=True); side = np.stack([-t[:, 1], t[:, 0]], 1); side *= np.sign(side[:, 1:])
    y = land(x, z)
    def strip(a, b, mat, grime):                                           # between two lines, each (toward the sea, up); seen from both sides
        p, q = (np.stack([x + side[:, 0] * out, y + up, z + side[:, 1] * out], 1).tolist() for out, up in (a, b)); k.grime = grime; k.sheet([p, q], mat); k.sheet([q, p], mat)
    strip((1.1, 0.22), (-1.1, 0.3), 'earth', 0.6)
    for a, b in (((1.5, -1.6), (1.5, 0.75)), ((1.5, 0.75), (1.1, 0.78)), ((1.1, 0.78), (1.1, 0.0))):
        strip(a, b, 'stone', 0.35)


# ---------------------------------------------------------------- the water's edge
SEA = -0.8


def floor(k, l, w, h, y, planks=(), stern=-1):
    """The bottom of an open boat from side to side, y above its keel: the sea is one flat sheet, which would show inside the hull. planks: their edges."""
    e = (y / (h * 0.55)) ** 0.2; a = max(stern, -e); ts = [a + (e - a) * i / 14 for i in range(15)]; half = [max(0, float(np.interp(y, *zip(*((b, o) for o, b in quay.section(t, l, w, h))))) - 0.013) for t in ts]
    for i, (z0, z1) in enumerate([(-9, 9), *zip(planks, planks[1:])]):
        up, gap = (0.012, 0.004) if i else (0, 0); rows = [(t * l / 2, sorted((max(-o, min(o, z0 + gap)), max(-o, min(o, z1 - gap))))) for t, o in zip(ts, half)]
        k.grime = k.rng.uniform(0.35, 0.8); k.piece([(x, y + up, z) for x, zs in rows for z in zs], [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(14) if rows[j][1][0] < rows[j][1][1] or rows[j + 1][1][0] < rows[j + 1][1][1]], 'wood' if i or not planks else 'wood_dark', 0, False)


def dinghy(k, x, z, ry, hull, band, l=4.6, w=1.7, h=0.8, rig=''):
    """A moored boat for the middle distance: the shape of quay.boat with a tenth of its faces. rig: nothing, a mast, a cabin, or a stern sawn off."""
    n = 9; a = -0.45 if rig == 'stern' else -0.99; ts = [a + (0.99 - a) * i / n for i in range(n + 1)]; rows = [[quay.section(t, l, w, h)[j] for j in (0, 2, 4, 5, 6)] for t in ts]; r = k.rng
    with k.at(x, SEA - 0.22, z, ry=ry, rx=r.uniform(-0.05, 0.05)):
        for s in (-1, 1):
            for j, mat in enumerate((hull, hull, hull, band)):
                k.grime = r.uniform(0.2, 0.5); k.sheet([[(t * l / 2, q[a][1], s * q[a][0]) for t, q in zip(ts[::s], rows[::s])] for a in (j, j + 1)], mat)
                k.sheet([[(t * l / 2, q[a][1] + 0.01, s * max(0, q[a][0] - 0.03)) for t, q in zip(ts[::-s], rows[::-s])] for a in (j, j + 1)], 'paint_green' if rig != 'stern' else 'wood')
        if rig == 'stern':
            e = [(ts[0] * l / 2, b, s * a) for s, half in ((-1, rows[0]), (1, rows[0][::-1])) for a, b in half]; k.piece(e, [range(len(e))], hull, 0, False); k.piece([(p[0] + 0.03, *p[1:]) for p in e], [range(len(e))[::-1]], 'wood', 0, False)
        floor(k, l, w, h, 0.28, stern=ts[0])
        for t in (0.05, 0.5) if rig in ('cabin', 'stern') else (-0.5, 0.05, 0.5):
            b = quay.section(t, l, w, h)[4]; k.box((t * l / 2 - 0.13, b[1], -b[0]), (t * l / 2 + 0.13, b[1] + 0.04, b[0]), 'wood', 0)
        if rig == 'mast':                                                  # the sail is down and tied along the boom
            m = l * 1.02; k.tube([(l * 0.08, 0.1, 0), (l * 0.08, m, 0)], 0.045, 'wood', 6); k.tube([(l * 0.07, h + 0.75, 0), (-l * 0.36, h + 0.85, 0)], 0.035, 'wood', 5); k.grime = 0.2; k.tube([(l * 0.05, h + 0.86, 0), (-l * 0.15, h + 0.95, 0.02), (-l * 0.34, h + 0.95, 0)], 0.1, 'linen', 7)
            for e in ((l * 0.49, h * 1.1, 0), (-l * 0.49, h * 1.1, 0), (l * 0.06, h * 0.9, w / 2), (l * 0.06, h * 0.9, -w / 2)):
                k.tube([(l * 0.08, m - 0.1, 0), e], 0.01, 'iron', 3, caps=False)
        if rig == 'cabin':
            a, b, c, y = -l * 0.3, -l * 0.02, w * 0.3, h * 0.6; k.box((a, y, -c), (b, y + 1.5, c), 'paint_white', 0.02, skip='y-'); k.box((a - 0.12, y + 1.5, -c - 0.1), (b + 0.2, y + 1.58, c + 0.1), band, 0.02); k.tube([(a + 0.2, y + 1.5, 0), (a + 0.2, y + 3.1, 0)], 0.03, 'wood', 5)
            for s in (-1, 1):
                k.piece([(a + 0.25, y + 0.85, s * (c + 0.015)), (b - 0.2, y + 0.85, s * (c + 0.015)), (b - 0.2, y + 1.3, s * (c + 0.015)), (a + 0.25, y + 1.3, s * (c + 0.015))][::s], [(0, 1, 2, 3)], 'glass', 0, False)
            k.piece([(b + 0.015, y + 0.85, c - 0.12), (b + 0.015, y + 0.85, 0.12 - c), (b + 0.015, y + 1.3, 0.12 - c), (b + 0.015, y + 1.3, c - 0.12)], [(0, 1, 2, 3)], 'glass', 0, False)


def breakwater(t):
    """Along its middle, from the east shore (0) round the harbour to its light (1)."""
    return 74 - 78 * t - 6 * math.sin(t * 3), 30 + 46 * math.sin(min(1, t * 1.25) * math.pi / 2) + 4 * t


def shoreline(k):
    r = k.rng
    for i in range(16):                                                    # the quay's face, which only the sea sees
        k.grime = r.uniform(0.4, 0.8); k.box((-32 + i * 4, -1.7, 24.6), (-28 + i * 4 - 0.02, -0.02, 25.04 + r.uniform(0, 0.03)), 'stone', 0.03, skip='y- z-')
    g = Crowns(35)
    for i in range(160):                                                   # boulders along both feet of the breakwater and round its head, the smaller ones higher up
        t = r.random(); (x, z), (a, b) = breakwater(t), breakwater(t + 0.01); e = math.hypot(a - x, b - z); s = min(1.5, 0.45 * math.exp(r.gauss(0.2, 0.42))); out = (1.35 + s * 0.5 + r.random() ** 1.5 * 1.7) * r.choice((-1, 1))
        if i < 26:
            (x, z), q = breakwater(1), r.uniform(0, 6.283); a, b, e, out = x - math.sin(q), z + math.cos(q), 1, 2.6 + s * 0.4 + r.uniform(0, 1.0)
        boulder(g, x + (b - z) / e * out, SEA + 0.55 - (abs(out) - 1.35) * 0.42 - s * 0.25 + r.uniform(-0.15, 0.15), z - (a - x) / e * out, s)
    g.build('shore stones', None)
    pts = [breakwater(i / 18) for i in range(19)]; k.grime = 0.5
    for (a, b), (c, d) in zip(pts, pts[1:]):
        k.prism([(-1.3, -1.2), (1.3, -1.2), (1.3, 1.25), (-1.3, 1.25)], (a, SEA + 1.2, b), (c, SEA + 1.2, d), 'flag')
    (x, z), up = pts[-1], (0, 1, 0)
    k.grime = 0.2; k.lathe((x, SEA + 0.5, z), up, [(2.6, 0), (2.5, 2.2), (0.95, 2.2), (0.75, 6.0), (1.05, 6.1), (1.05, 6.3), (0.5, 6.3)], 'lime', 14, caps=False); k.lathe((x, SEA + 6.8, z), up, [(0.42, 0), (0.42, 0.8)], 'lamp', 10, caps=False); k.lathe((x, SEA + 7.6, z), up, [(0.6, 0), (0.1, 0.4), (0, 0.5)], 'paint_green', 10, caps=False)
    for x, z, ry, hull, band in ((8, 27.6, 0.12, 'paint_white', 'paint_blue'), (-12.5, 27.9, -0.2, 'paint_green', 'paint_white')):       # at the quay, where one stands right over them
        with k.at(x, SEA - 0.16, z, ry=ry):
            quay.boat(k, l=5.0, hull=hull, band=band); floor(k, 4.84, 2.0, 0.95, 0.2, [(i - 4.5) * 0.16 for i in range(10)])      # its sides lean in by 3% at that height
        for e in (-1, 1):
            quay.rope(k, (x + e * 1.4, -0.05, 25.02), (x + e * 2.51 * math.cos(ry), SEA + 0.93, z - e * 2.51 * math.sin(ry)), 0.25)      # to the stem posts
    W, B, G = 'paint_white', 'paint_blue', 'paint_green'
    for x, z, ry, l, rig, hull, band in ((17, 33, 0.5, 4.4, '', B, W), (27, 38, -0.35, 7.4, 'cabin', W, B), (12, 42, 1.15, 6.2, 'mast', W, G), (34, 45, 0.15, 4.0, 'stern', 'ochre', W), (-4, 37.5, 2.4, 4.2, 'stern', W, G), (-21, 35, -0.6, 5.0, '', G, W), (-33, 42, 0.8, 7.0, 'cabin', B, W), (4, 54, -0.9, 6.8, 'mast', B, W), (43, 37, 1.9, 4.6, '', W, 'ochre'), (23, 57, 0.3, 5.2, '', 'ochre', B), (-47, 53, -0.25, 7.2, 'mast', W, B), (-13, 60, 2.8, 7.8, 'cabin', W, G)):
        dinghy(k, x, z, ry, hull, band, l, l * {'cabin': 0.34, 'stern': 0.4}.get(rig, 0.33), 0.62 + l * 0.07, rig)
    for i in range(16):                                                    # buoys at the moorings, and a line of them across the bay
        x, z = (r.uniform(-30, 42), r.uniform(31, 58)) if i < 9 else (-20 - (i - 9) * 7, 66 + (i - 9) * 1.5)
        k.grime = 0.2; k.lathe((x, SEA - 0.12, z), up, [(0.1, 0), (0.27, 0.12), (0.3, 0.26), (0.22, 0.42), (0, 0.5)], 'canvas' if i < 9 else 'citrus', 8, caps=False)


def islands():
    for i, (x, z, r, h) in enumerate(((-420, 980, 210, 46), (190, 1180, 260, 74))):
        u, v = np.meshgrid(np.linspace(-1, 1, 52), np.linspace(-1, 1, 16), indexing='ij'); d = np.clip(1 - (u * u + v * v), 0, 1); q = np.stack([u.ravel() * r, 0 * u.ravel() + i * 50, v.ravel() * r], 1)
        rough = sum((1 - 2 * np.abs(noise(q, r * s, n))) * a for s, a, n in ((0.5, 0.5, 1), (0.21, 0.28, 2), (0.09, 0.1, 3))).reshape(u.shape); y = h * (d ** 0.6 * (0.55 + 0.6 * rough) + 0.12 * np.minimum(d * 8, 1)) - 3
        p = np.stack([(x + u * r).ravel(), y.ravel(), (z + v * r * 0.6).ravel()], 1); a, b = np.meshgrid(np.arange(51), np.arange(15), indexing='ij'); a = (a * 16 + b).ravel(); tri = np.concatenate([np.stack([a, a + 1, a + 17], 1), np.stack([a, a + 17, a + 16], 1)]); tri = tri[p[tri][:, :, 1].max(1) > -1]
        skin(f'island{i}', p, tri, normals(p, tri), ['earth'] * len(tri), 0.12 + noise(p, 40, 2) * 0.12)


def build_hill_far():
    hillside(); islands(); taken = []
    for name, seed, make in (('neighbours', 31, lambda k: [*neighbours(k, plan()), chapel(k)]), ('villages', 32, villages), ('path', 33, way_up), ('water line', 34, shoreline)):
        k = Kit(name, seed); taken += make(k) or []; k.build()
    growth(lambda x, z, m: not (abs(x) < 33 + m and z > -27 - m) and all((x - a) ** 2 + (z - b) ** 2 > (c + m) ** 2 for a, b, c in taken))
