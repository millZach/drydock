"""Reads the walls of Hill Town off its solids and decides what goes on each: where a stretch of wall starts and ends, how high the street in
front of it lies, which openings people can use, and from that doors, windows, lamps and spouts. No Blender in here.

The town is mirrored, so everything is worked out for x > 0 and turned round for the west. The halves share their walls and nothing else: each
has its own style and its own dice. West: white, blue shutters, bougainvillea. East: ochre, green shutters, vines.
"""
import json
import math
import random
import subprocess

import maps

MAP = 'hilltown'
SOLIDS = json.loads(subprocess.run(['node', '--input-type=module', '-e', "import m from './shared/maps/hilltown.js'; console.log(JSON.stringify(m.solids))"], cwd=maps.ROOT, capture_output=True, text=True, check=True).stdout)
RISE = 3 / 18
WEST, EAST = -1, 1
LOOSE = {'crate', 'stall', 'planter', 'trunk', 'boat', 'bell', 'bound'}     # stands on a floor, or is not there at all

# the houses of one half: x0, x1, z0, z1, y0, y1
HOUSES = {
    'quay': (7, 13, 6, 11, 3, 6), 'store': (16, 25, 11, 15, 0, 6), 'boats': (14.85, 22.15, 16.85, 23.15, 0, 3), 'tall': (16.85, 25.15, 1.85, 8.15, 3, 9),
    'market': (3, 13, -4, 0, 6, 9), 'upper': (3, 13, -12, -8, 9, 12), 'garden': (19, 25, -8, -4, 9, 12), 'wing': (2.5, 8, -18, -13, 12, 16.5),
    'kiosk': (27, 28.6, 0.4, 2.2, 6, 8.4), 'shed': (26.6, 27.8, -18.6, -15.6, 12, 14.3),
}
# the faces of the terraces themselves: the same six numbers, and which way they look
BANKS = {
    'mole': (3.4, 16, 6, 14, 0, 3, 'z+'), 'corner': (28, 31, 4, 12, 0, 3, 'z+'), 'prom': (4, 7, -4, 6, 3, 6, 'z+'), 'bend': (13, 16, -4, 6, 3, 6, 'z+'), 'edge': (25, 28, -6, 4, 3, 6, 'z+'),
    'street': (16, 25, -12, -1, 6, 9, 'z+'), 'lane': (28, 31, -14, -6, 6, 9, 'z+'), 'yard': (13, 16, -25, -12, 9, 12, 'z+'), 'brink': (25, 28, -25, -14, 9, 12, 'z+'),
}
OCHRE = {'tall', 'garden', 'kiosk'}                                         # in the east these are washed in ochre all over
THIN = {'tall', 'boats'}                                                    # people walk through these: their walls are a hand thick
DADO = {'quay': 3, 'market': 6, 'upper': 9, 'store': 0}                     # and these up to the height of a hand, from this floor
ROOMS = [(17.15, 24.85, 2.15, 7.85, 3, 5.75), (17.15, 24.85, 2.15, 7.85, 6, 8.75), (15.15, 21.85, 17.15, 22.85, 0, 2.75)]
STYLE = {
    WEST: {'paint': 'paint_blue', 'doors': ('paint_blue', 'paint_blue', 'wood', 'paint_white'), 'low': {'open': 3, 'closed': 2, 'lit': 1.6, 'niche': 1, 'slit': 1}, 'high': {'open': 3, 'closed': 2, 'lit': 2, 'french': 1.6}},
    EAST: {'paint': 'paint_green', 'doors': ('paint_green', 'wood', 'paint_green', 'wood_dark'), 'low': {'open': 2, 'closed': 3, 'lit': 1.6, 'niche': 0.6, 'slit': 1.6}, 'high': {'open': 2, 'closed': 2, 'lit': 2, 'french': 2.4}},
}


def spans(s):
    """Corner points of a box or a ramp."""
    if s['kind'] == 'box':
        return (s['x'] - s['w'] / 2, s['y'], s['z'] - s['d'] / 2), (s['x'] + s['w'] / 2, s['y'] + s['h'], s['z'] + s['d'] / 2)
    if s['kind'] == 'mesh':
        return tuple(min(p[i] for p in s['tris']) for i in range(3)), tuple(max(p[i] for p in s['tris']) for i in range(3))
    return tuple(min(s[a + '0'], s[a + '1']) for a in 'xyz'), tuple(max(s[a + '0'], s[a + '1']) for a in 'xyz')


SPANS = [(s, *spans(s)) for s in SOLIDS]


def height(s, a, b, x, z):
    """Top of a solid over this point."""
    if s['kind'] != 'ramp':
        return b[1]
    ax, p = ('z', z) if s.get('along') else ('x', x); t = (p - s[ax + '0']) / (s[ax + '1'] - s[ax + '0'])
    return s['y0'] + (s['y1'] - s['y0']) * t


def solid(x, y, z):
    return any(s['mat'] not in LOOSE and s['kind'] != 'mesh' and not s.get('ry') and a[0] < x < b[0] and a[2] < z < b[2] and a[1] < y < height(s, a, b, x, z) for s, a, b in SPANS)


def floor(x, z, top):
    """The highest thing to stand on below `top`."""
    return max((h for s, a, b in SPANS if s['mat'] not in LOOSE and s['kind'] != 'mesh' and a[0] < x < b[0] and a[2] < z < b[2] for h in (height(s, a, b, x, z),) if h <= top), default=-1)


def steps(s):
    """The treads of a ramp: (x0, x1, z0, z1, top) from the lowest up."""
    n = round(abs(s['y1'] - s['y0']) / RISE); a = 'z' if s.get('along') else 'x'; lo, hi = s[a + '0'], s[a + '1']; out = []
    for i in range(n):
        p, q = sorted((lo + (hi - lo) * i / n, lo + (hi - lo) * (i + 1) / n)); y = s['y0'] + (s['y1'] - s['y0']) * (i + 1) / n
        out.append((s['x0'], s['x1'], p, q, y) if a == 'z' else (p, q, min(s['z0'], s['z1']), max(s['z0'], s['z1']), y))
    return out


def walls(box):
    x0, x1, z0, z1, _, _ = box
    return [(('z+', z1), x0, x1), (('z-', z0), x0, x1), (('x+', x1), z0, z1), (('x-', x0), z0, z1)]


def point(wall, u, out):
    way, at = wall; at += out if way[1] == '+' else -out
    return (u, at) if way[0] == 'z' else (at, u)


def runs(box, wall, u0, u1):
    """Stretches of a wall with one street in front of them: (from, to, lowest, highest)."""
    out, top, n = [], box[5], round((u1 - u0) / 0.1)
    for i in range(n):
        u = u0 + (u1 - u0) * (i + 0.5) / n; x, z = point(wall, u, 0.2)
        if solid(x, top - 0.4, z):
            continue
        g = floor(x, z, top - 0.35); a, b = u - 0.05, u + 0.05
        if out and abs(out[-1][1] - a) < 0.02 and abs(out[-1][4] - g) < 0.12:
            q = out[-1]; out[-1] = (q[0], b, min(q[2], g), max(q[3], g), g)
        else:
            out.append((a, b, g, g, g))
    return [(a, b, lo, hi) for a, b, lo, hi, _ in out if b - a > 0.5]


def holes(box, wall, u0, u1):
    """Openings people can shoot or walk through: (middle, underside, width, height)."""
    nu, ny = round((u1 - u0) / 0.1), round((box[5] - box[4]) / 0.1); got, out = set(), []
    for i in range(nu):
        for j in range(ny):
            x, z = point(wall, u0 + (i + 0.5) * 0.1, -0.15)
            if not solid(x, box[4] + (j + 0.5) * 0.1, z):
                got.add((i, j))
    while got:
        i, j = min(got); a = i
        while (a + 1, j) in got:
            a += 1
        b = j
        while all((q, b + 1) in got for q in range(i, a + 1)):
            b += 1
        got -= {(q, w) for q in range(i, a + 1) for w in range(j, b + 1)}
        if a - i > 3 and b - j > 3:
            out.append((u0 + (i + a + 1) * 0.05, box[4] + j * 0.1, (a + 1 - i) * 0.1, (b + 1 - j) * 0.1))
    return out


# what is decided by hand, in place of the dice: (side, house, way) -> [(kind, along the wall, underside, width, height, more)]
W = 'paint_blue'
BY_HAND = {
    **{(s, 'kiosk', w): v for s in (WEST, EAST) for w, v in {
        'z+': [('closed', 27.8, 6.95, 0.95, 1.0, {'box': 1}), ('spout', 27.2, 8.28, 0, 0, {})], 'x-': [('door', 1.3, 6, 0.85, 2.0, {'paint': 'wood'})], 'x+': [('vent', 1.7, 7.9, 0.24, 0.2, {}), ('niche', 1.2, 7.15, 0.4, 0.52, {})], 'z-': [('slit', 27.8, 7.4, 0.45, 0.58, {})]}.items()},
    **{(s, 'shed', w): v for s in (WEST, EAST) for w, v in {
        'x-': [('door', -17.1, 12, 1.0, 2.05, {'paint': 'wood'}), ('lantern', -16.35, 14.1, 0, 0, {}), ('pots', -18.1, 12, 0, 0, {})], 'x+': [('slit', -16.4, 13.2, 0.45, 0.58, {}), ('closed', -17.7, 12.95, 0.72, 0.9, {}), ('vent', -16.3, 12.4, 0.24, 0.2, {})],
        'z+': [('spout', 27.2, 14.16, 0, 0, {}), ('niche', 27.2, 13.1, 0.4, 0.52, {})], 'z-': [('pipe', 27.2, 12, 0, 2.1, {})]}.items()},
    (WEST, 'wing', 'z+'): [('arch', 5.35, 12, 1.3, 2.3, {'paint': W}), ('lantern', 4.35, 14.3, 0, 0, {}), ('open', 3.6, 13.0, 0.72, 1.1, {'box': 1}), ('closed', 7.05, 13.0, 0.8, 1.1, {}), ('slit', 4.3, 15.1, 0.45, 0.58, {}), ('slit', 6.5, 15.1, 0.45, 0.58, {}),
                           ('wire', 2.7, 16.15, 5.1, 0, {}), ('spout', 5.4, 16.36, 0, 0, {}), ('pots', 4.35, 12, 0, 0, {})],
    (EAST, 'wing', 'z+'): [('door', 5.2, 12, 1.0, 2.1, {'paint': 'paint_green', 'canopy': 1}), ('lantern', 6.15, 14.2, 0, 0, {}), ('lit', 3.6, 13.0, 0.72, 1.1, {}), ('open', 7.0, 13.0, 0.76, 1.1, {'box': 1}), ('closed', 4.1, 15.0, 0.6, 0.8, {}), ('closed', 6.6, 15.0, 0.6, 0.8, {}),
                           ('wire', 2.7, 16.15, 5.1, 0, {}), ('spout', 3.0, 16.36, 0, 0, {}), ('vent', 4.4, 12.4, 0.24, 0.2, {})],
    (WEST, 'garden', 'z+'): [('arch', 21.4, 9, 1.5, 2.3, {'paint': W}), ('lantern', 22.6, 11.2, 0, 0, {}), ('open', 23.9, 9.95, 0.8, 1.15, {'box': 1}), ('closed', 19.9, 9.95, 0.72, 1.1, {}), ('wire', 19.2, 11.6, 5.6, 0, {}), ('spout', 20.6, 11.86, 0, 0, {}), ('pots', 22.75, 9, 0, 0, {})],
    (WEST, 'market', 'z+'): [('door', 4.35, 6, 1.0, 2.1, {'paint': 'wood'}), ('closed', 6.6, 6.95, 0.8, 1.15, {}), ('open', 9.3, 6.95, 0.8, 1.15, {}), ('door', 11.05, 6, 1.05, 2.15, {'paint': W, 'canopy': 1}),
                             ('niche', 12.2, 7.3, 0.4, 0.5, {}), ('lantern', 10.15, 8.2, 0, 0, {}), ('spout', 8.35, 8.86, 0, 0, {}), ('spout', 3.5, 8.86, 0, 0, {})],
    (EAST, 'market', 'z+'): [('arch', 4.75, 6, 1.7, 2.3, {'paint': 'paint_green'}), ('lantern', 6.2, 8.2, 0, 0, {}), ('lit', 7.5, 6.95, 0.85, 1.15, {'box': 1}), ('door', 9.75, 6, 1.0, 2.1, {'paint': 'paint_green'}), ('lit', 11.7, 6.95, 0.85, 1.15, {}),
                             ('spout', 6.2, 8.86, 0, 0, {}), ('spout', 12.5, 8.86, 0, 0, {}), ('pots', 9.1, 6, 0, 0, {})],
}


def furnish(side, name, wall, u0, u1):
    """Everything on one wall of one house or bank."""
    bank = name in BANKS; box = (BANKS if bank else HOUSES)[name]; st = STYLE[side]; r = random.Random(f'{side}{name}{wall[0]}'); top = box[5]; thin = name in THIN; out, taken = [], []

    def put(kind, u, y, w=0.0, h=0.0, **more):
        out.append({'kind': kind, 'side': side, 'house': name, 'wall': wall, 'u': u, 'y': y, 'w': w, 'h': h, 'paint': st['paint'], **more})

    def free(u, w, y0, y1):
        return all(u + w / 2 < a or u - w / 2 > b or y1 < c or y0 > d for a, b, c, d in taken)

    for u, y, w, h in () if bank else holes(box, wall, u0, u1):
        tall = h > 1.9 and abs(y - floor(*point(wall, u, 0.3), y + 0.2)) < 0.1; put('way', u, y, w, h, tall=tall); taken.append((u - w - 0.1, u + w + 0.1, y - 0.2, y + h + 0.2))
        if tall:
            put('lantern', u + (w / 2 + 0.22) * r.choice((-1, 1)), y + h + 0.3)
    hand = BY_HAND.get((side, name, wall[0]))
    for kind, u, y, w, h, more in hand or ():
        put(kind, u, y, w, h, **more)
    if hand:
        return out
    for a, b, lo, hi in runs(box, wall, u0, u1):
        a, b = max(a, u0 + 0.3), min(b, u1 - 0.3); flat = hi - lo < 0.1; doors = 0
        if bank:                                                           # cellars, gun loops, drains
            n = max(1, round((b - a) / 2.8))
            for i in range(n) if flat and b - a > 1.2 else ():
                u = a + (b - a) * (i + 0.5) / n + r.uniform(-0.25, 0.25) * (n > 1); kind = r.choices(('arch', 'slit', 'niche', 'vent', ''), (4 if name in ('mole', 'street') else 2, 1, 1.4, 1 if b - a > 4 else 0, 0.6 if name == 'mole' else 0))[0]
                if kind:
                    put(kind, u, hi + {'arch': 0, 'slit': 1.3, 'niche': 1.2, 'vent': 0.5}[kind], *{'arch': (1.3, 2.2), 'slit': (0.45, 0.58), 'niche': (0.4, 0.52), 'vent': (0.24, 0.2)}[kind], paint=r.choice(st['doors']))
                if kind == 'arch' or r.random() < 0.25:
                    put('lantern', u + r.choice((-1, 1)) * 1.1, hi + 2.42)
                elif r.random() < 0.5:
                    put('spout', u + 0.7, top - 0.35)
            continue
        if not flat and top - hi < 1.9:                                    # beside a stair: a lamp to see the steps by, and a slit where there is room
            low = [u for u in (a + (b - a) * (q + 0.5) / 12 for q in range(12)) if floor(*point(wall, u, 0.2), top) < top - 2.4]; mid = [u for u in (a + (b - a) * (q + 0.5) / 12 for q in range(12)) if top - 2.6 > floor(*point(wall, u, 0.2), top) - 0.4]
            if mid and box[4] < 12:
                u = mid[len(mid) // 2]; put('lantern', u, floor(*point(wall, u, 0.2), top) + 2.42)
            if len(low) > 2:
                u = low[len(low) // 4]; put('slit', u, floor(*point(wall, u, 0.2), top) + 1.5, 0.45, 0.58)
            continue
        if top - hi < 1.9 or b - a < 0.7:
            continue
        for j in range(max(1, round((top - hi) / 3))):
            y0 = hi + 3 * j; n = max(1, round((b - a) / 2.5)); ground = j == 0
            for i in r.sample(range(n), n):
                u = a + (b - a) * (i + 0.5) / n + r.uniform(-0.2, 0.2) * (n > 1); wide = (b - a) / n
                if ground and flat and not thin and wide > 1.5 and doors * 5 < b - a - 1 and r.random() < 0.85 and free(u, 1.3, y0, y0 + 2.2):
                    w, h = r.uniform(0.92, 1.1), r.uniform(2.05, 2.2); arch = r.random() < 0.28; doors += 1
                    put('arch' if arch else 'door', u, y0, w + 0.25 * arch, h + 0.15 * arch, paint=r.choice(st['doors']), light=r.random() < 0.3, canopy=r.random() < (0.5 if side == EAST else 0.25)); taken.append((u - w / 2 - 0.2, u + w / 2 + 0.2, y0, y0 + h + 0.3))
                    s = r.choice((-1, 1)); put('lantern', u + s * (w / 2 + 0.36), y0 + 2.42)
                    if r.random() < 0.8:
                        put('pots', u - s * (w / 2 + 0.34), y0)
                    continue
                odds = dict(st['low' if ground else 'high'])
                if not flat or thin:                                       # nobody looks out of a house whose rooms are there to be seen
                    odds = {'niche': 1, 'closed': 1} if thin else {'slit': 2, 'closed': 1, 'lit': 1}
                kind = r.choices(list(odds), list(odds.values()))[0]; w, h = r.choice((0.72, 0.8, 0.88)), r.choice((1.0, 1.1, 1.2))
                if kind == 'slit':
                    w, h = 0.45, 0.58
                elif kind == 'niche':
                    w, h = 0.4, 0.52
                elif kind == 'french':
                    w, h = 0.95, 2.0
                y = y0 + {'slit': 1.5, 'niche': 1.25, 'french': 0.16}.get(kind, 2.1 - h) + (0.35 if not flat else 0); need = w * (2.15 if kind in ('open', 'lit') else 1.3)
                if y + h > top - 0.32:
                    continue
                if not free(u, need, y, y + h):
                    if kind == 'french' or not free(u, 0.6, y0 + 1.5, y0 + 2.1) or y0 + 2.1 > top - 0.3:
                        continue
                    kind, w, h, y, need = 'slit', 0.4, 0.5, y0 + 1.55, 0.6
                if need > wide - 0.1 and kind in ('open', 'lit'):
                    kind = 'closed'
                put(kind, u, y, w, h, box=kind in ('open', 'lit') and r.random() < 0.3); taken.append((u - need / 2, u + need / 2, y - 0.1, y + h + 0.1))
        for u in (a + 0.15, b - 0.15) if b - a > 4.5 else (r.choice((a + 0.15, b - 0.15)),):
            if r.random() < 0.8:
                put('spout', u, top - 0.14)
                if r.random() < 0.25 and flat and free(u, 0.2, hi, top):
                    put('pipe', u, hi, h=top - 0.2 - hi)
        if b - a > 3 and r.random() < 0.7:
            put('wire', a - 0.15, top - r.uniform(0.28, 0.4), w=b - a + 0.3)
        if b - a > 2 and r.random() < 0.6:
            u = r.uniform(a, b)
            if free(u, 0.3, hi + 0.3, hi + 0.6):
                put('vent', u, hi + 0.32, 0.24, 0.2)
    return out


def along(wall):
    """1 if things drawn on this wall from left to right go up in u, or -1."""
    return 1 if wall[0] in ('z+', 'x-') else -1


def over_heads(i):
    """A lamp somebody could walk into from the top of a crate or a planter is left out."""
    x, z = point(i['wall'], i['u'], 0.3); return i['kind'] != 'lantern' or not any(s['mat'] in ('crate', 'planter', 'stall') and s['kind'] == 'box' and a[0] - 0.4 < x < b[0] + 0.4 and a[2] - 0.4 < z < b[2] + 0.4 and i['y'] - 2.3 < b[1] < i['y'] for s, a, b in SPANS)


ITEMS = [i for side in (WEST, EAST) for name, box in [*HOUSES.items(), *BANKS.items()] for wall, u0, u1 in walls(box[:6]) if len(box) == 6 or wall[0] == box[6] for i in furnish(side, name, wall, u0, u1) if over_heads(i)]


def folded():
    """On which sides of an opening there is room to fold a door or a shutter back on the wall. Doors come first."""
    ways = sorted((i for i in ITEMS if i['kind'] == 'way'), key=lambda i: -i['tall'])
    for i in ways:
        near = [q for q in ways if q is not i and q['side'] == i['side'] and q['wall'] == i['wall'] and q['y'] < i['y'] + i['h'] and q['y'] + q['h'] > i['y']]
        taken = [span for q in near for span in ((q['u'] - q['w'] / 2, q['u'] + q['w'] / 2), *q.get('spans', ()))]; x0, x1, z0, z1 = HOUSES[i['house']][:4]; lo, hi = (x0, x1) if i['wall'][0][0] == 'z' else (z0, z1); i['leaves'], i['spans'] = [], []
        for s in (-1, 1) if i['house'] != 'boats' or i['tall'] else ():
            a, b = sorted((i['u'] + s * (i['w'] / 2 + 0.02), i['u'] + s * (i['w'] + 0.02)))
            if a > lo - 0.05 and b < hi + 0.05 and all(b < c or a > d for c, d in taken):
                i['leaves'].append(s * along(i['wall'])); i['spans'].append((a, b))


folded()


def at(i, u=0.0, y=0.0, out=0.0):
    """A point on the wall beside an item, in the town."""
    x, z = point(i['wall'], i['u'] + u, out)
    return x * i['side'], i['y'] + y, z


def seen(x, z, y):
    """Is the floor at height y open to the sky or a room here, or does something stand on it?"""
    return abs(floor(x, z, y + 0.3) - y) < 0.05 and not solid(x, y + 0.1, z)


def edges():
    """Where a terrace ends over a drop: (from, to, height, the way it falls), points as x, z."""
    out = []
    for s, a, b in SPANS:
        if s['mat'] != 'paving' or s['kind'] != 'box':
            continue
        for ax, sign in ((0, -1), (0, 1), (2, -1), (2, 1)):
            o = 2 - ax; at = (a, b)[sign > 0][ax]; way = (sign, 0) if ax == 0 else (0, sign); n = round((b[o] - a[o]) / 0.1); run = None
            P = lambda u, d: (at + sign * d, u) if ax == 0 else (u, at + sign * d)
            for i in range(n + 1):
                u = a[o] + (i + 0.5) * 0.1; open_ = i < n and floor(*P(u, 0.15), b[1] + 0.3) < b[1] - 0.6 and seen(*P(u, -0.15), b[1]) and not solid(P(u, 0.15)[0], b[1] + 0.2, P(u, 0.15)[1])
                if open_ and run is None:
                    run = u - 0.05
                elif not open_ and run is not None:
                    if u - 0.05 - run > 0.4:
                        out.append((P(run, 0), P(u - 0.05, 0), b[1], way))
                    run = None
    return out


def house_at(x, y, z):
    """The house a point of the town belongs to."""
    a = abs(x)
    return next((n for n, (x0, x1, z0, z1, y0, y1) in HOUSES.items() if x0 - 0.01 <= a <= x1 + 0.01 and z0 - 0.01 <= z <= z1 + 0.01 and (y0 if n != 'quay' else 0) - 0.01 <= y <= y1 + 0.01), None)


def drips():
    """Where rain runs down a wall: (x, y, z, across x or z, half width, length, strength)."""
    r = random.Random(4); out = []
    for i in ITEMS:
        ax = i['wall'][0][0]; ax = 'x' if ax == 'z' else 'z'
        if i['kind'] == 'spout':
            out.append((*at(i), ax, r.uniform(0.1, 0.2), r.uniform(1.2, 2.8), r.uniform(0.6, 1.0)))
        elif i['kind'] in ('open', 'closed', 'lit', 'slit', 'niche'):
            for s in (-1, 1):
                if r.random() < 0.75:
                    out.append((*at(i, s * i['w'] / 2, -0.05), ax, r.uniform(0.05, 0.12), r.uniform(0.4, 1.1), r.uniform(0.35, 0.8)))
        elif i['kind'] in ('vent', 'lantern'):
            out.append((*at(i, 0, -0.1), ax, 0.07, 0.5, 0.5))
    return out


if __name__ == '__main__':
    from collections import Counter
    print(len(ITEMS), Counter(i['kind'] for i in ITEMS))
    for name, box in [*HOUSES.items(), *BANKS.items()]:
        for wall, u0, u1 in walls(box[:6]):
            got = [f"{'W' if i['side'] < 0 else 'E'}{i['kind']}@{i['u']:.1f},{i['y']:.1f}" for i in ITEMS if i['house'] == name and i['wall'] == wall]
            print(name, wall, [tuple(round(v, 1) for v in q) for q in runs(box, wall, u0, u1)], got)
