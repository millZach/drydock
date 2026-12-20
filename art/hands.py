"""Gloved hands and sleeves for the first-person view, the same for every rifle. Each hand is in the pose it spends its
time in; client/rifle.js moves them. Wrist at the origin, see gear.hand."""
from gear import hand, sleeve
from kit import Kit

GRIP = ([(0.35, 0.55, 0.35), (0.95, 1.25, 0.75), (1.0, 1.25, 0.75), (1.05, 1.2, 0.7)], [(-0.75, 0.25, -0.75), (-0.80, -0.05, -0.60), (-0.62, -0.15, -0.80)])      # right: round the grip, finger by the trigger
BOLT = ([(0.75, 1.0, 0.55), (0.85, 1.05, 0.6), (1.0, 1.15, 0.7), (1.1, 1.2, 0.7)], [(-0.70, 0.0, -0.75), (-0.60, -0.25, -0.75), (-0.45, -0.2, -0.85)])             # right: hooked over the knob
CRADLE = ([(0.12, 1.00, 0.67), (0.62, 1.34, 0.70), (0.97, 1.20, 0.54), (1.19, 0.93, 0.35)], [(-0.38, 0.70, -0.61), (-0.24, 0.57, -0.78), (-0.24, 0.58, -0.78)], (0.10, 0.02, -0.05, -0.12), (0.55, 0.83, 0.0))      # left: palm up, thumb along the fore-end's side


def build():
    for name, pose in (('hand grip', GRIP), ('hand bolt', BOLT)):
        k = Kit(name); hand(k, *pose); k.build()
    k = Kit('hand cradle')
    with k.mirror('x'):
        hand(k, *CRADLE); k.build()
    for name, s in (('arm right', 1.0), ('arm left', 5.0)):
        k = Kit(name); k.grime = 0.4; sleeve(k, seed=s); k.build()
    return {'gear': 0.05}
