"""The recordings of Hill Town, from where they were published to public/audio. All CC0; CREDITS.md names who made them.
    python -I tools/sounds.py      needs ffmpeg, numpy and scipy; downloads once, into art/src/sounds
Cut, filtered, layered and brought to a level, nothing made up: a step here is as loud as a step on the dock.
Which surface plays which: client/maps/hilltown.sounds.json. What it adds up to in the game: node tools/hear.mjs."""
import hashlib
import pathlib
import site
import subprocess
import sys
import urllib.request

sys.path.append(site.getusersitepackages())                                # -I leaves it out
import numpy as np                                                          # noqa: E402
from scipy.ndimage import minimum_filter1d                                  # noqa: E402
from scipy.signal import butter, oaconvolve, resample_poly, sosfilt, sosfiltfilt   # noqa: E402

ROOT = pathlib.Path(__file__).parent.parent
SRC, OUT, SR = ROOT / 'art/src/sounds', ROOT / 'public/audio', 44100
FSD = 'https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/'     # the FSD50K dataset, one clip at a time
KENNEY = 'https://raw.githubusercontent.com/Boyquotes/kenney-impact-sounds-for-godot/999dd1684873f8b020a3aa5b26e713da21688924/addons/kenney%20impact%20sounds/'
FILES = {       # name -> where, first figures of its sha256 (the commit in the address holds the others still)
    'paving': (FSD + 'dev/273117.wav', 'ddd40021b171'), 'boards': (FSD + 'dev/273399.wav', '0981a2ec19dc'), 'soil': (FSD + 'dev/278931.wav', '33550dd704fa'),
    'pots': (FSD + 'eval/353793.wav', 'd1786cb5782a'), 'crumbs': (FSD + 'eval/164747.wav', 'a15ec9d4d900'),
    'lapping': (FSD + 'eval/364694.wav', '0e73d382ec5f'), 'harbour': (FSD + 'dev/254130.wav', '117cec95815d'), 'reeds': (FSD + 'dev/411846.wav', 'e575efb73d9d'),
    'swifts': (FSD + 'eval/395629.wav', '10e31731c000'), 'gull': (FSD + 'eval/73497.wav', 'f7626be0559f'), 'bell': (FSD + 'dev/57070.wav', '2261722c3a2d'),
    **{f'{k}{i}': (f'{KENNEY}impact_{n}_00{i}.ogg', '') for k, n in (('mining', 'mining'), ('soft', 'soft_medium')) for i in range(3)},
}


def load(name):
    url, want = FILES[name]; path = SRC / name / url.rsplit('/', 1)[1]; path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'sound-fetch/1.0'}), timeout=60) as r:
            path.write_bytes(r.read())
    got = hashlib.sha256(path.read_bytes()).hexdigest()
    if not got.startswith(want):
        raise SystemExit(f'{name}: not the file this was made from ({got[:12]})')
    return decode(path)


def decode(path):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(float)


db = lambda v: 20 * np.log10(max(v, 1e-9))
band = lambda x, lo=None, hi=None: sosfiltfilt(butter(2, (lo, hi) if lo and hi else lo or hi, 'band' if lo and hi else 'high' if lo else 'low', fs=SR, output='sos'), x)
ear = lambda x: sosfilt([[1.53512486, -2.69169619, 1.19839281, 1, -1.69065929, 0.73248077], [1, -2, 1, 1, -1.99004745, 0.99007225]], resample_poly(x, 160, 147))   # ITU-R BS.1770, at 48 kHz


def loud(x):
    """As loud as its loudest twentieth of a second sounds, in dB."""
    y = np.pad(ear(x), 2400) ** 2; s = np.cumsum(np.insert(y, 0, 0)); return 10 * np.log10(((s[2400:] - s[:-2400]) / 2400).max() + 1e-12)


def cut(x, at, long, out=0.06, into=0.002):
    y = x[int(at * SR):int((at + long) * SR)].copy(); a, b = int(into * SR), int(out * SR)
    y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2; return y


def hit(x, near, long, out=0.06):
    """One blow: starts 3 ms before the loudest moment's first rise, looked for around `near` seconds."""
    a = int(near * SR); w = np.abs(x[a:a + int(0.3 * SR)]); return cut(x, (a + np.argmax(w > 0.25 * w.max())) / SR - 0.003, long, out)


pitch = lambda x, k: np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)


def lay(*parts):
    """Recordings on top of each other: (sound, dB, seconds later)."""
    y = np.zeros(max(len(x) + int(t * SR) for x, _, t in parts))
    for x, g, t in parts:
        i = int(t * SR); y[i:i + len(x)] += x * 10 ** (g / 20)
    return y


def loop(x, a, b, fade):
    """x from a to b, in a circle: what follows b fades out under the beginning, so the end runs on into the start."""
    a, b, n = int(a * SR), int(b * SR), int(fade * SR); y = x[a:b].copy(); k = np.linspace(0, np.pi / 2, n); y[:n] = y[:n] * np.sin(k) + x[b:b + n] * np.cos(k); return y


def even(x, k):
    """Quieter swells and louder lulls, by the share k."""
    w = int(0.4 * SR); e = np.sqrt(np.maximum(oaconvolve(x ** 2, np.hanning(w) / np.hanning(w).sum(), 'same'), 0)) + 1e-6; return x * (e / np.median(e)) ** -k


def hold(x, top):
    """Peaks over `top` turned down for a few thousandths of a second, the way a limiter does it."""
    w = int(0.003 * SR); k = np.minimum(1, top / np.maximum(np.abs(x), 1e-9)); k = minimum_filter1d(np.pad(k, w, mode='edge'), 2 * w + 1); return x * np.convolve(k, np.hanning(w + 2)[1:-1] / np.hanning(w + 2).sum(), 'same')[w:-w]


def save(name, x, level=None, q=2, rate=SR):
    """level: as loud as this. Without one it is part of the bed, whose loudness the map's file sets, and packed tighter."""
    if level is None:
        x, q, rate = x * 0.5 / np.abs(x).max(), 0, 32000
    else:
        for _ in range(3):
            x = hold(x * 10 ** ((level - loud(x)) / 20), 0.72)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-ar', str(rate), '-q:a', str(q), str(OUT / f'{name}.ogg')], input=x.astype(np.float32).tobytes(), check=True)
    y = decode(OUT / f'{name}.ogg'); size = (OUT / f'{name}.ogg').stat().st_size; print(f'{name:18s}{len(y) / SR:6.2f} s {size / 1000:6.1f} kB   loud {loud(y):6.1f}   peak {db(np.abs(y).max()):5.1f}'); return size


# ---- the dock's own, which set the levels
dock = lambda n: np.mean([loud(decode(p)) for p in sorted(OUT.glob(n))])
STEP, SOFT, HARD, HIT = dock('footstep_concrete_*'), dock('land_soft_*'), dock('land_hard_*'), dock('impact_concrete_*')
print(f'the dock: step {STEP:.1f}, landing {SOFT:.1f}, hard {HARD:.1f}, bullet {HIT:.1f}'); all_ = 0

paving, boards, soil = (band(load(n), 70) for n in ('paving', 'boards', 'soil'))
for name, x, at in (('stone', paving, (2.25, 6.92, 9.45, 12.0)), ('wood', boards, (1.84, 3.29, 4.73, 8.44)), ('soil', soil, (3.97, 13.49, 23.38))):
    for i, t in enumerate(at):
        all_ += save(f'step_{name}_{i + 1}', hit(x, t, 0.26, 0.12), STEP)
for name, x, (a, b) in (('stone', paving, (9.45, 17.03)), ('wood', boards, (1.84, 8.44))):      # both boots, one just after the other
    both = lambda k: lay((pitch(hit(x, a, 0.3, 0.15), k), 0, 0), (pitch(hit(x, b, 0.3, 0.15), k * 0.96), -2, 0.028))
    all_ += save(f'land_{name}', both(0.9), SOFT); all_ += save(f'fall_{name}', both(0.72), HARD)

crumbs = band(load('crumbs'), 500)
for i, t in enumerate((10.7, 12.94, 25.08)):
    stone, thud = band(load(f'mining{i}'), 140), band(load(f'soft{i}'), 90)
    all_ += save(f'hit_stone_{i + 1}', cut(stone, 0, 0.5, 0.25), HIT)
    all_ += save(f'hit_plaster_{i + 1}', lay((thud, 0, 0), (cut(stone, 0, 0.12, 0.08), -9, 0), (cut(crumbs, t, 0.42, 0.3, 0.02), -4, 0.03)), HIT)
pots = load('pots'); all_ += save('hit_tile', lay((pitch(pots, 0.74), 0, 0), (cut(band(load('mining1'), 200), 0, 0.2, 0.15), -6, 0)), HIT)

bell = band(load('bell'), 150, 6000); all_ += save('bell', cut(bell, 1.06, 8.5, 5.5))
swifts = band(load('swifts'), 2000)
for i, (t, long) in enumerate(((2.45, 4.4), (11.2, 4.0))):
    all_ += save(f'swifts_{i + 1}', cut(swifts, t, long, 1.2, 0.5))
all_ += save('gull', cut(band(load('gull'), 700), 0.05, 3.55, 0.6, 0.1))
sea = lay((even(band(load('lapping'), 120)[:int(21.4 * SR)], 0.5), 0, 0), (band(load('harbour'), 120)[int(2 * SR):int(23.4 * SR)], 6, 0))
all_ += save('sea', loop(sea, 0.2, 17.2, 3))
all_ += save('wind', loop(band(load('reeds'), 250), 0.6, 8.3, 1.4))
print(f'{all_ / 1000:.0f} kB in all')
