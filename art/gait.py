"""How people really run: turns motion capture into client/gait.json, the steps client/soldier.js takes.

    python art/gait.py            measure the recordings and write the file
    python art/gait.py --list     only measure them

The recordings are from the Carnegie Mellon motion capture database, in art/src/mocap (not in git):
https://github.com/una-dinosauria/cmu-mocap, data/009/09_01.bvh and so on.
"""
import json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(HERE, 'src', 'mocap'); M = 0.056444   # metres in one of their units


def rot(axis, a):
    c, s = np.cos(a), np.sin(a); o, l = np.zeros_like(a), np.ones_like(a)
    m = {'X': [l, o, o, o, c, -s, o, s, c], 'Y': [c, o, s, o, l, o, -s, o, c], 'Z': [c, -s, o, s, c, o, o, o, l]}[axis]
    return np.stack(m, -1).reshape(a.shape + (3, 3))


def load(name):
    """Positions and turns of every joint in every frame, in metres, y up."""
    joints, stack, words = [], [], open(os.path.join(SRC, name + '.bvh')).read().split(); i = 0; chan = 0
    while words[i] != 'MOTION':
        w = words[i]
        if w in ('ROOT', 'JOINT'): joints.append(dict(name=words[i + 1], up=stack[-1] if stack else None)); cur = len(joints) - 1; i += 2
        elif w == 'End': cur = None; i += 2
        elif w == '{': stack.append(cur); i += 1
        elif w == '}': stack.pop(); i += 1
        elif w == 'OFFSET':
            if stack[-1] is not None: joints[stack[-1]]['off'] = np.array([float(v) for v in words[i + 1:i + 4]]) * M
            i += 4
        elif w == 'CHANNELS': n = int(words[i + 1]); joints[stack[-1]].update(ch=words[i + 2:i + 2 + n], at=chan); chan += n; i += 2 + n
        else: i += 1
    n = int(words[i + 2]); dt = float(words[i + 5]); data = np.array(words[i + 6:i + 6 + n * chan], float).reshape(n, chan)[1:]   # the first frame is a T-pose
    P, R = {}, {}
    for j in joints:
        r = np.broadcast_to(np.eye(3), (len(data), 3, 3)); p = np.zeros((len(data), 3))
        for k, c in enumerate(j['ch']):
            v = data[:, j['at'] + k]
            if c.endswith('position'): p[:, 'XYZ'.index(c[0])] = v * M
            else: r = r @ rot(c[0], np.radians(v))
        if j['up'] is None: P[j['name']], R[j['name']] = p, r
        else: u = joints[j['up']]['name']; P[j['name']] = P[u] + np.einsum('nij,j->ni', R[u], j['off']); R[j['name']] = R[u] @ r
    return P, R, dt


def smooth(x, n):
    k = np.hanning(n + 2)[1:-1]; k /= k.sum(); pad = n // 2
    return np.apply_along_axis(lambda v: np.convolve(np.pad(v, pad, mode='edge'), k, 'valid'), 0, x)


def steps(name):
    """Every steady, straight step in a recording, as two mirrored halves of one stride: 32 moments from this foot furthest ahead to the other one.

    Returns [(speed, stride seconds, {channel: 64 values})]. Lengths are in legs (hip to ankle), angles in radians. Forward is the way the
    body travels; the channels are of the left side, and half a stride later of the right."""
    P, R, dt = load(name); leg = np.linalg.norm(P['LeftUpLeg'][0] - P['LeftLeg'][0]) + np.linalg.norm(P['LeftLeg'][0] - P['LeftFoot'][0]); floor = min(np.percentile(P[f'{s}Foot'][:, 1], 4) for s in ('Left', 'Right'))
    h = P['Hips'] * [1, 0, 1]; v = np.gradient(smooth(h, 61), dt, axis=0); sp = np.linalg.norm(v, axis=1); fwd = v / np.maximum(sp, 1e-6)[:, None]; left = np.cross([0, 1, 0], fwd); mid = (P['LeftUpLeg'] + P['RightUpLeg']) / 2
    ahead = {s: smooth(np.einsum('ni,ni->n', P[f'{s}Foot'] - mid, fwd)[:, None], 7)[:, 0] for s in ('Left', 'Right')}; gap = ahead['Left'] - ahead['Right']
    from scipy.signal import find_peaks
    top = {'Left': find_peaks(gap, distance=int(0.36 / dt), prominence=0.2)[0], 'Right': find_peaks(-gap, distance=int(0.36 / dt), prominence=0.2)[0]}
    all_ = sorted([(i, 'Left') for i in top['Left']] + [(i, 'Right') for i in top['Right']]); out = []
    def heading(r, axis):      # where a bone points, against the way of travel: yaw to the left, pitch forward, roll to the right
        f, u = np.einsum('nij,j->ni', r, [0, 0, 1.0]), np.einsum('nij,j->ni', r, [0, 1.0, 0]); d = lambda a, b: np.einsum('ni,ni->n', a, b)
        return {'yaw': np.arctan2(d(f, left), d(f, fwd)), 'pitch': np.arctan2(d(u, fwd), u[:, 1]), 'roll': np.arctan2(-d(u, left), u[:, 1])}[axis]
    for (a, s), (b, t) in zip(all_, all_[1:]):
        w = slice(a, b + 1)
        if s == t or not 0.12 < (b - a) * dt < 0.75 or sp[w].std() / sp[w].mean() > 0.09 or fwd[a] @ fwd[b] < np.cos(np.radians(9)): continue
        sg = 1 if s == 'Left' else -1; at = lambda c: np.interp(np.linspace(a, b, 33)[:32], np.arange(len(c)), c); sides = [s, t]; d = lambda p, q: np.einsum('ni,ni->n', p, q) / leg; c = {}
        for k, side in enumerate(sides):
            out_ = sg * (1 if k == 0 else -1); foot, toe, hip = P[f'{side}Foot'], P[f'{side}ToeBase'], mid; e = toe - foot
            for n, q in (('x', out_ * d(foot - hip, left)), ('y', (foot[:, 1] - floor) / leg), ('z', d(foot - hip, fwd)), ('toe', (np.arctan2(e[:, 1], np.einsum('ni,ni->n', e, fwd)) + 4.3) % (2 * np.pi) - 4.3), ('knee', np.pi - np.arccos(np.clip(np.einsum('ni,ni->n', P[f'{side}UpLeg'] - P[f'{side}Leg'], P[f'{side}Foot'] - P[f'{side}Leg']) / (np.linalg.norm(P[f'{side}UpLeg'] - P[f'{side}Leg'], axis=1) * np.linalg.norm(P[f'{side}Foot'] - P[f'{side}Leg'], axis=1)), -1, 1)))): c.setdefault(n, []).append(at(q))
        c = {n: np.concatenate(q) for n, q in c.items()}                      # this foot's half, then the other's, which is this one's next half
        both = {'up': (at(mid[:, 1] - floor) / leg, 1), 'side': (sg * at(np.einsum('ni,ni->n', mid - smooth(mid, 61), left)) / leg, -1)}
        for part, bone in (('hip', 'Hips'), ('chest', 'Spine1'), ('head', 'Head')):
            for ax, sign in (('yaw', -1), ('pitch', 1), ('roll', -1)): both[part + ax] = ((sg if sign < 0 else 1) * at(np.unwrap(heading(R[bone], ax))), sign)
        for n, (q, sign) in both.items(): c[n] = np.concatenate([q, sign * q])
        out.append((sp[w].mean(), 2 * (b - a) * dt, c))
    return out


# which takes stand for which way of moving, slowest first
SETS = {'walk': ['07_01'], 'brisk': ['07_12'], 'jog': ['02_03', '16_36'], 'run': ['35_17', '35_18', '35_19', '35_20', '35_22', '35_26'], 'fast': ['16_45', '16_46']}
N = 48


def tidy(q, odd=None, top=7):
    """The same curve without the jolts: its first few harmonics, 48 moments a stride. odd: -1 what the other foot's half mirrors, 1 what it repeats."""
    f = np.fft.rfft(q); f[top + 1:] = 0
    if odd == -1: f[0::2] = 0
    if odd == 1: f[1::2] = 0
    out = np.fft.irfft(f * N / len(q), N) if len(f) <= N // 2 + 1 else np.fft.irfft(f[:N // 2 + 1] * N / len(q), N)
    return out


KEEP = {'hipyaw': 'hy', 'hippitch': 'hp', 'hiproll': 'hr', 'chestyaw': 'cy', 'chestpitch': 'cp', 'chestroll': 'cr'}


def measure(name):
    """The average stride of a set, and the part of it in which the foot stands on the ground."""
    all_ = [x for t in SETS[name] for x in steps(t)]; v = np.mean([x[0] for x in all_]); time = np.mean([x[1] for x in all_]); legs = v * time / 0.85
    c = {k: np.mean([x[2][k] for x in all_], axis=0) for k in all_[0][2]}
    sign = {'up': 1, 'side': -1, **{p + a: (1 if a == 'pitch' else -1) for p in ('hip', 'chest', 'head') for a in ('yaw', 'pitch', 'roll')}}
    c = {k: tidy(q, sign.get(k)) for k, q in c.items()}
    slope = np.gradient(np.concatenate([c['z']] * 3))[N:2 * N] * N; low = c['y'] < c['y'].min() + 0.10; mid = int(np.argmin(np.where(low, np.abs(c['z'] + 0.02), 9))); a = b = mid
    while slope[(a - 1) % N] < -0.6 * legs and low[(a - 1) % N]: a -= 1
    while slope[(b + 1) % N] < -0.6 * legs and c['y'][(b + 1) % N] < c['y'].min() + 0.2: b += 1
    pace = -np.mean([slope[i % N] for i in range(mid - 2, mid + 3)]); flat = np.mean([c['toe'][i % N] for i in range(mid - 1, mid + 2)]); c['toe'] = c['toe'] - flat; c['y'] = np.maximum(0, c['y'] - c['y'][[i % N for i in range(a + 1, mid + 2)]].min())
    print(f"{name}: {len(all_)} steps, {v:.2f} m/s, {2 / time:.2f} steps a second, stride {legs:.2f} legs, foot goes back {pace:.2f}; down from {a / N:.2f} for {(b - a) / N:.2f}")
    return dict(c=c, pace=pace, mid=mid / N, down=(a / N, b / N))


# the ways the game moves: speed in m/s, whose steps, the stride in legs, how far the feet reach and lift against the recording, how much higher
# the knee is driven up. Nobody in the recordings goes faster than 4.1 m/s, so the last two are those steps made longer
WAYS = {
    'run': [(0.7, 'walk', 1.15, 0.64, 0.75), (1.4, 'walk', 1.78, 1, 1), (2.0, 'brisk', 2.05, 1, 1), (2.8, 'jog', 2.55, 1.05, 1), (3.5, 'run', 2.98, 1.05, 1), (5.0, 'fast', 3.6, 1.08, 1, 0.04), (7.4, 'fast', 4.15, 1.14, 1.12, 0.10)],
    'creep': [(0.7, 'walk', 1.15, 0.64, 0.75), (1.4, 'walk', 1.78, 1, 1), (2.75, 'brisk', 2.3, 1.0, 1)],       # scoped or crouched: always a foot on the ground
}


def stride(m, v, legs, reach, lift, drive=0):
    """A recorded stride at another speed. The foot on the ground goes back exactly as fast as the ground does, so it is down for less of the stride the faster it goes."""
    u = np.arange(N) / N; a, b = m['down']; rate = legs / (m['pace'] * reach); half = (b - a) / 2 / rate; mid = m['mid']; centre = mid + ((a + b) / 2 - mid) / rate
    fine = np.arange(960) / 960; off = np.abs((fine - centre + 0.5) % 1 - 0.5); on = np.clip((half + 0.04 - off) / 0.08, 0, 1); on = on * on * (3 - 2 * on); rest = (1 - rate * on.mean()) / (1 - on.mean()); speed = rate * on + rest * (1 - on)
    turn = np.concatenate([[0], np.cumsum(speed) / 960]); turn += mid - np.interp(mid, np.arange(961) / 960, turn); when = np.interp(u, np.arange(961) / 960, turn) % 1
    take = lambda q, t=when: np.interp(t, np.arange(N + 1) / N, np.append(q, q[0])); c = m['c']; z = take(c['z']) * reach; off = (u - centre + 0.5) % 1 - 0.5; hold = np.clip((half + 0.03 - np.abs(off)) / 0.06, 0, 1); hold = hold * hold * (3 - 2 * hold); w = hold > 0.9
    toe = take(c['toe']); stands = z + np.where(toe < 0, 0.095 * np.sin(toe) + 0.13 * np.cos(toe), 0.13 + 0.085 * np.sin(toe)) / 0.868      # the ball of the foot, which the heel lifts off around
    line = -legs * off; line += (stands - line)[w].mean(); z = z + (line - stands) * hold
    knee = np.exp(-(((u - 0.80 + 0.5) % 1 - 0.5) / 0.085) ** 2) * drive; z = z + knee + drive * 0.5
    out = dict(v=v, s=legs, down=[round(float(centre - half), 4), round(float(2 * half), 4)], x=take(c['x']), y=take(c['y']) * lift + knee * 0.8, z=z, toe=toe, up=c['up'], side=c['side'], **{k: c[n] for n, k in KEEP.items()})
    return {k: [round(float(x), 4) for x in q] if isinstance(q, np.ndarray) else q for k, q in out.items()}


def build():
    m = {n: measure(n) for n in SETS}; out = {way: [stride(m[n], v, *how) for v, n, *how in rows] for way, rows in WAYS.items()}
    for way, rows in out.items():
        for g in rows: print(f"{way} {g['v']} m/s: {2 * g['v'] / g['s'] / 0.868:.1f} steps a second, down for {g['down'][1]:.2f} of a stride, foot from {min(g['z']):.2f} to {max(g['z']):.2f}, up to {max(g['y']):.2f}, hips {min(g['up']):.2f} to {max(g['up']):.2f}, longest leg {max(np.hypot(np.array(g['z']), np.array(g['up']) - np.array(g['y']))):.2f}")
    return out


def draw(ways, path):
    """Stick figures, from the side and from behind, to look at before believing any of it."""
    from PIL import Image, ImageDraw
    sets = [(w, g) for w, rows in ways.items() for g in rows]; W, H, K = 130, 210, 85; im = Image.new('RGB', (W * 12, H * len(sets)), 'white'); d = ImageDraw.Draw(im)
    for r, (way, g) in enumerate(sets):
        for k in range(12):
            i = k * 4; ox, gy = W * k + 65, H * (r + 1) - 18; hx, hy = ox, gy - g['up'][i] * K; d.line([W * k, gy, W * (k + 1), gy], fill='#ccc'); cp = g['cp'][i]
            d.line([hx, hy, hx + np.sin(cp) * 55, hy - np.cos(cp) * 55], fill='black', width=4)
            for off, col in ((0, '#c8602b'), (N // 2, '#22384a')):
                j = (i + off) % N; fx, fy = ox + g['z'][j] * K, gy - g['y'][j] * K; D = min(np.hypot(fx - hx, fy - hy), K * 0.999) / K; mx, my = (hx + fx) / 2, (hy + fy) / 2; n = np.array([hy - fy, fx - hx]) / max(1e-6, np.hypot(fx - hx, fy - hy)); n = n if n[0] > 0 else -n; kn = np.sqrt(max(0, 0.25 - D * D / 4)) * K
                d.line([hx, hy, mx + n[0] * kn, my + n[1] * kn, fx, fy], fill=col, width=4); t = g['toe'][j]; d.line([fx, fy, fx + np.cos(t) * 16, fy - np.sin(t) * 16], fill=col, width=5)
        d.text((4, H * r + 4), f"{way} {g['v']} m/s", fill='black')
    im.save(path)


if __name__ == '__main__':
    if '--list' in sys.argv:
        for f in sorted(os.listdir(SRC)):
            if f.endswith('.bvh'):
                for v, t, c in steps(f[:-4]): print(f[:-4], f"{v:.1f} m/s, {2 / t:.1f} steps a second, stride {v * t:.2f} m; knee {np.degrees(c['knee'].min()):.0f} to {np.degrees(c['knee'].max()):.0f}, chest leans {np.degrees(c['chestpitch'].mean()):.0f} turns {np.degrees(np.ptp(c['chestyaw']) / 2):.0f}, hips {c['up'].mean():.2f} +- {np.ptp(c['up']) / 2:.3f}")
    else:
        sets = build(); json.dump(sets, open(os.path.join(HERE, '..', 'client', 'gait.json'), 'w'), separators=(',', ':')); draw(sets, os.path.join(HERE, '..', 'tools', 'out', 'gait-sticks.png'))
