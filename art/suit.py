"""The soldier's shirt and trousers: where each is cut, how loose it hangs, and what holds it."""
import numpy as np

import cloth
import human

ramp = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
FABRIC = {'tight': 1.0, 'slack': 0.8, 'shear': 0.25, 'bend': 0.12, 'gravity': 0.00005, 'damp': 0.9, 'friction': 0.25, 'gap': 0.004, 'self': 0.005, 'selfEvery': 2, 'noise': 0.0006, 'limit': 0.004, 'inner': 8, 'steps': 300}


def along(p, w, J, side, upper, lower, end):
    """How far down a limb each point is, 0 at its root to 1 at its end, and how much it belongs to the limb."""
    a, b, c = J[upper + side], J[lower + side], J[end + side]; l1, l2 = np.linalg.norm(b - a), np.linalg.norm(c - b); d1, d2 = (b - a) / l1, (c - b) / l2
    s1, s2 = np.clip((p - a) @ d1, 0, l1), np.clip((p - b) @ d2, 0, l2 * 1.1)
    return (s1 + s2) / (l1 + l2), w[:, [human.I[n + side] for n in (upper, lower, end, 'elbow' if upper == 'arm' else 'knee')]].sum(1), (s1, s2, d1, d2)


STRAPS = {'arm': 0.27, 'knee': (0.612, 0.468), 'thigh': (0.800, 0.735)}                  # where bands hold the cloth: share of the arm, heights on the leg


def cut(name, p, n, w, J, long, wide):
    """For each point of the suit: the smooth shape it starts in, the bigger shape its cloth is cut to, how firmly it is held."""
    y = p[:, 1]; grow = np.zeros_like(p); held = np.zeros(len(p))
    if name == 'jacket':
        arm = w[:, [human.I[b + s] for s in 'RL' for b in ('arm', 'fore', 'elbow')]].sum(1); under = ramp(1.115, 1.135, y) * ramp(1.46, 1.43, y) * ramp(0.35, 0.15, arm) * ramp(0.172, 0.155, abs(p[:, 0]) * ramp(1.24, 1.28, y))
        ease = 0.009 - 0.004 * ramp(1.46, 1.53, y) - 0.003 * under + 0.015 * np.exp(-((y - 1.066) / 0.030) ** 2) * ramp(0.35, 0.15, arm); pin = np.maximum.reduce([ramp(1.49, 1.52, y), ramp(1.005, 0.985, y), under])
        for s in 'RL':
            t, on, (s1, s2, d1, d2) = along(p, w, J, s, 'arm', 'fore', 'hand'); on = np.minimum(1, on * 1.2)
            band = cloth_bell(t - STRAPS['arm'], 0.022); ease = ease + on * (0.007 * ramp(0.05, 0.30, t) + 0.003 * ramp(0.45, 0.65, t) - 0.013 * ramp(0.86, 0.94, t) - 0.006 * band)
            pin = np.where(on > 0.6, np.maximum(pin, np.maximum(ramp(0.93, 0.955, t), 0.9 * ramp(0.5, 0.9, band))), pin); grow += on[:, None] * (0.11 * s1[:, None] * d1 + 0.16 * s2[:, None] * d2)
        grow[:, 1] -= 0.05 * (1.45 - np.clip(y, 0.96, 1.45)) * (1 - pin)
    else:
        ease = 0.009 + 0.012 * ramp(0.95, 0.78, y) + 0.003 * ramp(0.50, 0.36, y) - 0.014 * ramp(0.29, 0.225, y); pin = np.maximum(ramp(1.00, 1.02, y), ramp(0.235, 0.22, y))
        for h in STRAPS['knee']:
            held = np.maximum(held, cloth_bell(y - h, 0.015))
        for h in STRAPS['thigh']:
            held = np.maximum(held, cloth_bell(y - h, 0.015) * (p[:, 0] > 0))
        ease = ease - 0.011 * held; pin = np.maximum(pin, 0.9 * ramp(0.5, 0.9, held))
        for s in 'RL':
            t, on, (s1, s2, d1, d2) = along(p, w, J, s, 'thigh', 'shin', 'foot'); grow += on[:, None] * (0.07 * s1[:, None] * d1 + 0.13 * s2[:, None] * d2)
    return p + n * ease[:, None], p + n * (ease * 1.3 * wide)[:, None] + grow * long, pin


cloth_bell = lambda v, w: np.exp(-(v / w) ** 2)


def garment(name, tv, quads, w, J, pose, levels=3, long=1.0, wide=1.0, **how):
    """-> {'p': points in the stance, 'flat': the smooth suit in the stance, 'q': quads, 'w': weights, 'sizes': points per level, 'nets': quads per level}"""
    hand = {s: along(tv, w, J, s, 'arm', 'fore', 'hand') for s in 'RL'}; mid = tv[quads].mean(1); arm = np.maximum(hand['R'][1], hand['L'][1])[quads].mean(1)
    keep = (mid[:, 1] > 0.955) & (mid[:, 1] < 1.565) | (arm > 0.5) if name == 'jacket' else (mid[:, 1] < 1.075) & (mid[:, 1] > 0.155) & (arm < 0.5)
    b, bq, bw = tv, quads, cloth.spread(w, quads); b, bq, _ = cloth.subdivide(b, bq); stood = human.stand(b, bw, J, pose); joint = {k: np.array(v['p']) for k, v in pose.items()}
    body = cloth.solid(stood, bq, [(joint['fore' + s], 0.043) for s in 'RL'] + [(joint['shin' + s], 0.056) for s in 'RL'] + [(joint['arm' + s], 0.058) for s in 'RL'])
    q = quads[keep]; used = np.unique(q); m = -np.ones(len(tv), int); m[used] = np.arange(len(used)); q = m[q]; p, pw = tv[used], w[used]; x, nets, sizes = None, [q], [len(p)]
    for level in range(1, levels + 1):
        if x is not None:
            x, _, _ = cloth.subdivide(x, q)
        pw = cloth.spread(pw, q); p, q, _ = cloth.subdivide(p, q); nets.append(q); sizes.append(len(p))
        start, pattern, pin = cut(name, p, cloth.normals(p, q), pw, J, long, wide); aim = human.stand(start, pw, J, pose)
        opt = FABRIC | how; opt['steps'] = int(opt['steps'] * (1.6, 1, 0.5)[level - 1]); opt['self'] = opt['self'] if level > 1 else 0
        x = cloth.solve(aim if x is None else x, aim, pattern, pin, q, body, opt)
    return {'p': x, 'flat': aim, 'rest': p, 'q': q, 'w': pw, 'sizes': sizes, 'nets': nets, 'pin': pin}
