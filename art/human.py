"""A real body for the soldier to wear: MakeHuman's base mesh (CC0, art/fetch.py), an athletic man, in the game's axes:
facing -z, right hand at +x, feet on y = 0, metres. Also its joints, and how every point follows the game's bones."""
import gzip
import json
import pathlib

import numpy as np

SRC = pathlib.Path(__file__).parent / 'src' / 'human'
TALL, SOLE, REACH = 1.725, 0.028, 1.085                                   # barefoot height, thickness of the boots' soles, arms a little long
SHAPE = {'caucasian-male-young': 1, 'universal-male-young-averagemuscle-averageweight': 0.4, 'universal-male-young-maxmuscle-averageweight': 0.6,
         'male-young-averagemuscle-averageweight-idealproportions': 0.35, 'male-young-maxmuscle-averageweight-idealproportions': 0.45,
         'head-age-incr': 0.35, 'head-rectangular': 0.4, 'head-fat-decr': 0.5, 'chin-width-incr': 0.4, 'chin-prominent-incr': 0.35, 'l-cheek-bones-incr': 0.5, 'r-cheek-bones-incr': 0.5, 'nose-hump-incr': 0.35, 'neck-scale-horiz-incr': 0.4}
BONES = ['hips', 'spine', 'chest', 'head'] + [n + s for s in 'RL' for n in ('arm', 'fore', 'hand', 'thigh', 'shin', 'foot')] + [n + s for s in 'RL' for n in ('elbow', 'knee')]
BENDS = {'elbow': ('arm', 'fore'), 'knee': ('thigh', 'shin')}                # helpers turned halfway between two bones, so a bent joint keeps its thickness
I = {n: i for i, n in enumerate(BONES)}
RIG = {'pelvis': {'hips': 1}, 'spine_01': {'spine': 1}, 'spine_02': {'spine': 0.45, 'chest': 0.55}, 'spine_03': {'chest': 1}, 'neck_01': {'chest': 0.45, 'head': 0.55}, 'head': {'head': 1}}
for a, b in (('l', 'L'), ('r', 'R')):
    RIG |= {f'clavicle_{a}': {'chest': 1}, f'upperarm_{a}': {f'arm{b}': 1}, f'lowerarm_{a}': {f'fore{b}': 1}, f'thigh_{a}': {f'thigh{b}': 1}, f'calf_{a}': {f'shin{b}': 1}, f'foot_{a}': {f'foot{b}': 1}, f'ball_{a}': {f'foot{b}': 1}, f'hand_{a}': {f'hand{b}': 1}}
    RIG |= {f'{f}_0{i}_{a}': {f'hand{b}': 1} for f in ('thumb', 'index', 'middle', 'ring', 'pinky') for i in (1, 2, 3)}


def load():
    """-> points (n, 3), {group: faces}, weights (n, bones), {joint: point}."""
    v, groups, name = [], {}, None
    for line in open(SRC / 'base.obj'):
        s = line.split()
        if not s:
            continue
        if s[0] == 'v':
            v.append([float(a) for a in s[1:4]])
        elif s[0] == 'g':
            name = s[1]
        elif s[0] == 'f':
            f = [int(a.split('/')[0]) - 1 for a in s[1:]]
            groups.setdefault(name, []).append(f if len(set(f)) == 4 else list(dict.fromkeys(f)))
    v = np.array(v)
    for target, share in SHAPE.items():
        for line in gzip.open(SRC / f'{target}.target.gz', 'rt'):
            if line.strip() and line[0] != '#':
                i, *d = line.split(); v[int(i)] += share * np.array([float(a) for a in d])
    w = np.zeros((len(v), len(BONES)))
    for rig, pairs in json.loads((SRC / 'weights.game_engine.json').read_text())['weights'].items():
        for bone, share in RIG.get(rig, {}).items():
            for i, a in pairs:
                w[i, I[bone]] += a * share
    body = np.unique(np.concatenate([np.array(f) for f in groups['body']]))
    low, high = v[body, 1].min(), v[body, 1].max(); s = TALL / (high - low)
    v = (v - (0, low, 0)) * s * (-1, 1, -1) + (0, SOLE, 0)
    at = {k[6:]: v[np.unique(np.concatenate([np.array(f) for f in fs]))].mean(0) for k, fs in groups.items() if k.startswith('joint-')}
    # helper geometry has weights of its own in the file; anything without follows its nearest neighbour
    bare = np.nonzero(w.sum(1) < 1e-6)[0]
    if len(bare):
        from scipy.spatial import cKDTree
        have = np.nonzero(w.sum(1) >= 1e-6)[0]; w[bare] = w[have[cKDTree(v[have]).query(v[bare])[1]]]
    w /= w.sum(1, keepdims=True)
    # the skull stands straight over x = z = 0, which is where the game puts the head
    mid = (v[body][v[body, 1] > at['l-eye'][1]][:, 2].min() + v[body][v[body, 1] > at['l-eye'][1]][:, 2].max()) / 2
    v[:, 2] -= mid; at = {k: p - (0, 0, mid) for k, p in at.items()}
    for side in 'rl':                                                     # longer arms
        a, b, c = at[f'{side}-shoulder'], at[f'{side}-elbow'], at[f'{side}-hand']; S = side.upper(); on = w[:, [I['arm' + S], I['fore' + S], I['hand' + S]]].sum(1, keepdims=True)
        d1, d2 = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b)
        grow = lambda p: (REACH - 1) * (np.clip((p - a) @ d1, 0, np.linalg.norm(b - a))[..., None] * d1 + np.clip((p - b) @ d2, 0, np.linalg.norm(c - b))[..., None] * d2)
        v = v + grow(v) * on; at[f'{side}-elbow'], at[f'{side}-hand'] = b + grow(b), c + grow(c)
    J = {'hips': at['pelvis'], 'spine': at['spine-3'], 'chest': at['spine-2'] * 0.35 + at['spine-1'] * 0.65, 'head': np.array([0, at['neck'][1] * 0.35 + at['head'][1] * 0.65, 0.012])}
    for s in 'rl':
        J |= {f'arm{s.upper()}': at[f'{s}-shoulder'], f'fore{s.upper()}': at[f'{s}-elbow'], f'hand{s.upper()}': at[f'{s}-hand'], f'thigh{s.upper()}': at[f'{s}-upper-leg'], f'shin{s.upper()}': at[f'{s}-knee'], f'foot{s.upper()}': at[f'{s}-ankle']}
    t = np.clip((v[:, 1] - 0.90) / 0.075, 0, 1); t = t * t * (3 - 2 * t)                          # a waistband stays with the pelvis when a leg comes up
    for s in 'RL':
        i = I['thigh' + s]; w[:, I['hips']] += w[:, i] * t; w[:, i] *= 1 - t
        for mid, (a, b) in BENDS.items():
            J[mid + s] = J[b + s]; half = np.minimum(w[:, I[a + s]], w[:, I[b + s]]); w[:, I[a + s]] -= half; w[:, I[b + s]] -= half; w[:, I[mid + s]] = 2 * half
    return v, groups, w, {b: J[b] for b in BONES}


def matrices(pose):
    """One 3x4 per bone, from tools/pose.mjs: takes a point relative to its joint at rest to where the stance puts it."""
    out = np.zeros((len(BONES), 3, 4))
    for b, i in I.items():
        x, y, z, w = pose[b]['q']
        out[i, :, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
        out[i, :, 3] = pose[b]['p']
    return out


def stand(v, w, J, pose, turn=None):
    """Move rest points into a stance. turn: also turn these directions."""
    m = matrices(pose); j = np.array([J[b] for b in BONES])
    local = v[:, None, :] - j[None]
    p = np.einsum('nb,bij,nbj->ni', w, m[:, :, :3], local) + w @ m[:, :, 3]
    return p if turn is None else (p, np.einsum('nb,bij,nj->ni', w, m[:, :, :3], turn))


def slerp(a, b, t):
    """A stance between two."""
    out = {}
    for n in a:
        p, q = np.array(a[n]['q']), np.array(b[n]['q']); d = p @ q
        if d < 0:
            q, d = -q, -d
        h = np.arccos(min(1, d)); r = p * (1 - t) + q * t if h < 1e-4 else (p * np.sin((1 - t) * h) + q * np.sin(t * h)) / np.sin(h)
        out[n] = {'p': (np.array(a[n]['p']) * (1 - t) + np.array(b[n]['p']) * t).tolist(), 'q': (r / np.linalg.norm(r)).tolist()}
    return out
