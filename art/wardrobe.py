"""Dresses the soldier: the body in its stance, shirt and trousers solved on it, all left in art/build/suit.npz for
art/soldier.py to fit the kit on.     python art/wardrobe.py      (numpy, scipy and node; a few minutes, then cached)"""
import concurrent.futures as cf
import json
import pathlib
import subprocess

import numpy as np

import cloth
import human
import suit

ART = pathlib.Path(__file__).resolve().parent; BUILD = ART / 'build'; MODELS = ART.parent / 'public' / 'models'
HOW = {'jacket': {'bend': 0.25, 'long': 1.15, 'inner': 12}, 'trousers': {'bend': 0.25, 'long': 0.85, 'wide': 0.9, 'inner': 12}}


def places(rifle):
    raw = (MODELS / f'rifle_{rifle}.bin').read_bytes(); head = json.loads(raw[8:8 + int.from_bytes(raw[4:8], 'little')])
    return head['at']


def solve(a):
    name, args, how = a
    return name, suit.garment(name, *args, **how)


def main():
    BUILD.mkdir(exist_ok=True); v, groups, w, J = human.load()
    for s in 'RL':                                                         # the gloves are models of their own, turned by the rifle: cloth stays with the forearm
        w[:, human.I['fore' + s]] += w[:, human.I['hand' + s]]; w[:, human.I['hand' + s]] = 0
    (BUILD / 'bones.json').write_text(json.dumps({'bones': [{'name': b, 'at': J[b].tolist()} for b in human.BONES], 'at': {r: places(r) for r in 'ab'}}))
    subprocess.run(['node', 'tools/pose.mjs', 'art/build/bones.json', 'art/build/pose.json'], cwd=ART.parent, check=True); pose = json.loads((BUILD / 'pose.json').read_text())['bind']
    t = np.array(groups['helper-tights']); used = np.unique(t); m = -np.ones(len(v), int); m[used] = np.arange(len(used)); args = (v[used], m[t], w[used], J, pose)
    out = {'joints': np.array([J[b] for b in human.BONES]), 'matrices': human.matrices(pose)}
    with cf.ProcessPoolExecutor(2) as pool:
        for name, g in pool.map(solve, [(n, args, h) for n, h in HOW.items()]):
            n2 = g['sizes'][2]                                             # the game gets the middle net, lit as the finest one is, and the one before for far away
            out |= {f'{name}.rest': g['rest'][:n2], f'{name}.p': g['p'][:n2], f'{name}.n': cloth.normals(g['p'], g['q'])[:n2], f'{name}.w': g['w'][:n2], f'{name}.q': g['nets'][2], f'{name}.far': g['nets'][1]}; print(name, n2, 'points,', len(g['nets'][2]), 'squares')
    body = np.array([f for f in groups['body'] if len(f) == 4]); mid = v[body].mean(1); body = body[mid[:, 1] > 1.44]; eyes = np.array(groups['helper-l-eye'] + groups['helper-r-eye'])
    for name, q in (('head', body), ('eyes', eyes)):
        u = np.unique(q); m = -np.ones(len(v), int); m[u] = np.arange(len(u)); out |= {f'{name}.v': v[u], f'{name}.q': m[q], f'{name}.w': w[u]}
    np.savez(BUILD / 'suit.npz', **out)


if __name__ == '__main__':
    main()
