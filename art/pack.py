"""Turns the downloaded scans and sky into what the game loads: public/textures/*.avif and client/maps/<map>.surfaces.json.

    python art/pack.py [map]      the dock if no map is named. Needs Pillow with AVIF, numpy, opencv-python

Per set: <id>-c.avif is colour, <id>-n.avif is normal x, normal y, roughness (no chroma subsampling).
The same at half size, .1k.avif, is what a player sees for the first seconds, or always on medium and low.
Maps can share a scan: one that is packed already is only measured. Delete its files to pack it again.
The sky, <map>.sky.avif, keeps only what is above the horizon, sun clipped, in a 2.4 gamma. light.dusk: [degrees up, colour, how much of the photograph's
own colour goes], from the horizon to the top: evening light over a photograph of the day. light.gold: [degrees from the sun, colour, how much it covers],
the glow round it; bright parts are held back there, or the screen would show them white.
"""
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from PIL import Image

import maps

MAP = sys.argv[1] if len(sys.argv) > 1 and __name__ == '__main__' else 'dock'
SRC, OUT, TABLE = maps.ROOT / 'art' / 'src', maps.TEXTURES, maps.table(MAP)


def linear(a):
    a = a / 255.0
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def one(name):
    src = SRC / name
    diff = Image.open(src / 'diff.jpg').convert('RGB')
    arm = np.asarray(Image.open(src / 'arm.jpg').convert('RGB'), np.float32)
    nor = np.asarray(Image.open(src / 'nor.jpg').convert('RGB'), np.uint8)
    # the scan's own small shadows go into its colour: the game has no room for a separate map
    col = np.asarray(diff, np.float32) * (0.35 + 0.65 * arm[:, :, :1] / 255) ** (1 / 2.2)
    n = 2 ** round(math.log2(len(col)))                                    # some scans are a few rows too tall
    for kind, px, how in (('c', col.round(), {'quality': 68}), ('n', np.dstack([nor[:, :, 0], nor[:, :, 1], arm[:, :, 1]]), {'quality': 72, 'subsampling': '4:4:4'})):
        if (OUT / f'{name}-{kind}.1k.avif').exists():
            continue
        im = Image.fromarray(px.astype(np.uint8))
        if im.size != (n, n):
            im = im.resize((n, n), Image.LANCZOS)
        im.save(OUT / f'{name}-{kind}.avif', speed=5, **how); im.reduce(2).save(OUT / f'{name}-{kind}.1k.avif', speed=5, **how)
    mean = linear(col).reshape(-1, 3).mean(0)
    return name, {'mean': [round(float(v), 4) for v in mean], 'rough': round(float(arm[:, :, 1].mean() / 255), 3)}


def lifted(im, at, want):
    """The sky stretched upward until the photographed sun, at one angle above the horizon, stands at another."""
    h, w = im.shape[:2]
    up = np.radians(np.interp(90 - 180 * (np.arange(h // 2 + 1) + 0.5) / h, (0, want, 90), (0, at, 90)))
    y = np.append((0.5 - up / math.pi) * h - 0.5, np.arange(h // 2 + 1, h)).astype(np.float32)
    return cv2.remap(im, np.tile(np.arange(w, dtype=np.float32), (h, 1)), np.tile(y[:, None], (1, w)), cv2.INTER_LINEAR)


def evening(im, L, x):
    """light.dusk and light.gold over a sky whose sun stands in column x."""
    h, w = im.shape[:2]; up = 90 - 180 * (np.arange(h) + 0.5) / h; grey = (im * np.array((0.3, 0.5, 0.2), im.dtype)).sum(2, keepdims=True); deg, tint, gone = zip(*L['dusk'])
    over = lambda v: np.interp(up, deg, v)[:, None, None].astype(im.dtype)
    im = (im + (grey - im) * over(gone)) * np.concatenate([over(c) for c in zip(*tint)], 2)
    if 'gold' in L:
        sx, sy, sz = L['sun']; e, t = np.radians(up)[:, None], np.arange(w)[None] * 2 * math.pi / w - x * 2 * math.pi / w; s = math.atan2(sy, math.hypot(sx, sz))
        off = np.degrees(np.arccos(np.clip(np.sin(e) * math.sin(s) + np.cos(e) * math.cos(s) * np.cos(t), -1, 1))); deg, tint, k = zip(*L['gold']); at = lambda v: np.interp(off, deg, v)[:, :, None].astype(im.dtype)
        im = im + (grey / (1 + grey * 0.35) * np.concatenate([at(c) for c in zip(*tint)], 2) - im) * at(k)
    return im


def sky():
    L = TABLE['light']
    im = cv2.imread(str(maps.sky(MAP)), cv2.IMREAD_UNCHANGED)[:, :, ::-1]
    im = im * np.array(L.get('tone', (1, 1, 1)), im.dtype)                 # a photographed sky can lean toward green
    h, w = im.shape[:2]
    y, x = np.unravel_index(im.sum(2).argmax(), (h, w))
    sx, sy, sz = L['sun']
    at, want = 90 - 180 * (y + 0.5) / h, math.degrees(math.atan2(sy, math.hypot(sx, sz)))
    if abs(at - want) > 2:
        im = lifted(im, at, want)
    if 'dusk' in L:
        im = evening(im, L, x)
    # three.js looks an equirect up at atan2(z, x); this much is added so the photographed sun sits where the lamp is
    turn = (x + 0.5) / w - (math.atan2(sz, sx) / (2 * math.pi) + 0.5)
    top = np.clip(im[:h // 2 + 8], 0, L['skyMax'])
    g = (top / L['skyMax']) ** (1 / 2.4) * 255
    g = g + np.random.default_rng(0).uniform(-0.5, 0.5, g.shape[:2] + (1,))
    Image.fromarray(np.clip(g.round(), 0, 255).astype(np.uint8)).save(OUT / f'{MAP}.sky.avif', quality=80, subsampling='4:4:4', speed=5)
    # small linear copy for the light bake
    small = cv2.resize(np.clip(im[:h // 2], 0, L['skyMax']).astype(np.float32), (128, 32), interpolation=cv2.INTER_AREA)
    el = (0.5 - (np.arange(32) + 0.5) / 64) * math.pi
    horizon = (np.roll(small, 64 - x * 128 // w, 1)[-3:, 43:85] if 'gold' in L else small[-3:]).mean((0, 1))          # the haze takes the colour of the sunny side
    up = (small * (np.sin(el) * np.cos(el))[:, None, None]).sum((0, 1)) * (2 * math.pi / 128) * (math.pi / 64)
    print('sky: turn', round(turn, 4), 'horizon', horizon.round(3), 'light on flat ground', up.round(2), 'sun on flat ground', round(L['power'] * L['sun'][1], 2))
    return {'turn': round(turn, 5), 'rows': (h // 2 + 8) / h, 'horizon': [round(float(v), 4) for v in horizon], 'small': [round(float(v), 4) for v in small.ravel()]}


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(6) as ex:
        sets = dict(ex.map(one, TABLE['sets']))
    s = sky()
    maps.BUILD.mkdir(exist_ok=True)
    (maps.BUILD / f'{MAP}.sky.json').write_text(json.dumps(s))
    s.pop('small')
    (maps.CLIENT / 'maps').mkdir(exist_ok=True)
    (maps.CLIENT / 'maps' / f'{MAP}.surfaces.json').write_text(json.dumps({'_about': 'Written by art/pack.py', 'sets': sets, 'sky': s}, indent=1) + '\n')
    mine = [OUT / f'{n}-{k}{e}' for n in sets for k in 'cn' for e in ('.1k.avif', '.avif')] + [OUT / f'{MAP}.sky.avif']
    print(f'{MAP}: {sum(f.stat().st_size for f in mine) / 1e6:.1f} MB in {len(mine)} files, {sum(f.stat().st_size for f in mine if ".1k" in f.name or "sky" in f.name) / 1e6:.1f} MB of it before playing')
