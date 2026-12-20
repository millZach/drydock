"""Turns the downloaded scans and sky into what the game loads: public/textures/*.avif and client/maps/dock.surfaces.json.

    python art/pack.py            needs Pillow with AVIF, numpy, opencv-python

Per set: <id>-c.avif is colour, <id>-n.avif is normal x, normal y, roughness (no chroma subsampling).
The same at half size, .1k.avif, is what a player sees for the first seconds, or always on medium and low.
The sky keeps only what is above the horizon, sun clipped, in a 2.4 gamma.
"""
import json
import math
import pathlib
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from PIL import Image

ART = pathlib.Path(__file__).resolve().parent
OUT = ART.parent / 'public' / 'textures'
TABLE = json.loads((ART.parent / 'client' / 'maps' / 'dock.json').read_text(encoding='utf-8'))


def linear(a):
    a = a / 255.0
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def one(name):
    src = ART / 'src' / name
    diff = Image.open(src / 'diff.jpg').convert('RGB')
    arm = np.asarray(Image.open(src / 'arm.jpg').convert('RGB'), np.float32)
    nor = np.asarray(Image.open(src / 'nor.jpg').convert('RGB'), np.uint8)
    # the scan's own small shadows go into its colour: the game has no room for a separate map
    col = np.asarray(diff, np.float32) * (0.35 + 0.65 * arm[:, :, :1] / 255) ** (1 / 2.2)
    for kind, px, how in (('c', col.round(), {'quality': 68}), ('n', np.dstack([nor[:, :, 0], nor[:, :, 1], arm[:, :, 1]]), {'quality': 72, 'subsampling': '4:4:4'})):
        im = Image.fromarray(px.astype(np.uint8))
        im.save(OUT / f'{name}-{kind}.avif', speed=5, **how); im.reduce(2).save(OUT / f'{name}-{kind}.1k.avif', speed=5, **how)
    mean = linear(col).reshape(-1, 3).mean(0)
    return name, {'mean': [round(float(v), 4) for v in mean], 'rough': round(float(arm[:, :, 1].mean() / 255), 3)}


def sky():
    L = TABLE['light']
    im = cv2.imread(str(ART / 'src' / 'sky.hdr'), cv2.IMREAD_UNCHANGED)[:, :, ::-1]
    h, w = im.shape[:2]
    y, x = np.unravel_index(im.sum(2).argmax(), (h, w))
    sx, _, sz = L['sun']
    # three.js looks an equirect up at atan2(z, x); this much is added so the photographed sun sits where the lamp is
    turn = (x + 0.5) / w - (math.atan2(sz, sx) / (2 * math.pi) + 0.5)
    top = np.clip(im[:h // 2 + 8], 0, L['skyMax'])
    g = (top / L['skyMax']) ** (1 / 2.4) * 255
    g = g + np.random.default_rng(0).uniform(-0.5, 0.5, g.shape[:2] + (1,))
    Image.fromarray(np.clip(g.round(), 0, 255).astype(np.uint8)).save(OUT / 'dock.sky.avif', quality=80, subsampling='4:4:4', speed=5)
    # small linear copy for the light bake
    small = cv2.resize(np.clip(im[:h // 2], 0, L['skyMax']).astype(np.float32), (128, 32), interpolation=cv2.INTER_AREA)
    el = (0.5 - (np.arange(32) + 0.5) / 64) * math.pi
    horizon = small[-3:].mean((0, 1))
    up = (small * (np.sin(el) * np.cos(el))[:, None, None]).sum((0, 1)) * (2 * math.pi / 128) * (math.pi / 64)
    print('sky: turn', round(turn, 4), 'horizon', horizon.round(3), 'light on flat ground', up.round(2), 'sun on flat ground', round(L['power'] * L['sun'][1], 2))
    return {'turn': round(turn, 5), 'rows': (h // 2 + 8) / h, 'horizon': [round(float(v), 4) for v in horizon], 'small': [round(float(v), 4) for v in small.ravel()]}


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(6) as ex:
        sets = dict(ex.map(one, TABLE['sets']))
    s = sky()
    (ART / 'build').mkdir(exist_ok=True)
    (ART / 'build' / 'sky.json').write_text(json.dumps(s))
    s.pop('small')
    (ART.parent / 'client' / 'maps' / 'dock.surfaces.json').write_text(json.dumps({'_about': 'Written by art/pack.py', 'sets': sets, 'sky': s}, indent=1) + '\n')
    print(f'{sum(f.stat().st_size for f in OUT.iterdir()) / 1e6:.1f} MB in {len(list(OUT.iterdir()))} files')
