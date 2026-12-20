"""Cover in the lanes and on the quays. Every piece fills its box in shared/maps/dock.js, because that box is what stops a bullet."""
import math

from container import H as CH, container
from kit import Kit, V

QUAY = 4.5


def livery(k, side, code, at_door=True, size=1.0, color=None):
    """Company name on both long sides, code on the doors and the sides."""
    aspect = {'nordhav': 5.6, 'tasman': 4.4, 'ostra': 3.4, 'kestrel': 4.7, 'meridian': 4.6}[side]
    h = 0.92 * size; w = min(4.9, h * aspect)
    for s, n in ((1.2, 'z'), (-1.2, '-z')):
        k.mark(side, (0, 1.42, s), n, w, w / aspect, depth=0.09)
        k.mark(f'code{code}', (2.0 if s > 0 else -2.0, 2.28, s), n, 1.25, 0.16, depth=0.09)
    k.mark(f'code{code}', (2.99, 2.2, -0.62), 'x', 0.92, 0.12, depth=0.04); k.mark(f'weights{code % 2}', (2.99, 1.72, -0.66), 'x', 0.62, 0.5, depth=0.04)
    k.mark('csc', (2.99, 0.62, 0.52), 'x', 0.22, 0.15, depth=0.04)


def containers():
    """(x, z, storey, quarter turns, paint, company, age)"""
    lot = [
        (9, 9.5, 0, 0, 'paint_red', 'nordhav', 0.35), (-9, -9.5, 0, 2, 'paint_blue', 'meridian', 0.4),
        (-6, 12.2, 0, 1, 'paint_teal', 'tasman', 0.45), (6, -12.2, 0, 3, 'paint_orange', 'kestrel', 0.35),
        (-15, 8, 0, 2, 'paint_grey', 'ostra', 0.5), (-15, 8, 1, 0, 'paint_orange', 'kestrel', 0.3),
        (15, -8, 0, 0, 'paint_green', 'ostra', 0.5), (15, -8, 1, 2, 'paint_red', 'nordhav', 0.4),
        (28, 10, 0, 1, 'paint_blue', 'tasman', 0.4), (28, 10, 1, 3, 'paint_white', 'meridian', 0.35),
        (-28, -10, 0, 3, 'paint_teal', 'tasman', 0.55), (-28, -10, 1, 1, 'paint_grey', 'ostra', 0.35),
        (-28, 9, 0, 1, 'paint_red', 'nordhav', 0.5), (28, -9, 0, 3, 'paint_green', 'kestrel', 0.45),
    ]
    for n, (x, z, up, turn, paint, who, age) in enumerate(lot):
        k = Kit(f'box{n}', n)
        k.grime = age
        with k.at(x, up * CH, z, ry=turn * math.pi / 2 + (k.rng.uniform(-0.006, 0.006) if up else 0)):
            container(k, paint, dent=k.rng.uniform(0.01, 0.05))
            livery(k, who, n % 6)
        k.build()


def timber_crate(k, w, h, d, mat='timber'):
    """Export crate: boards inside a battened frame."""
    r = k.rng; t = 0.03
    for s in (-1, 1):
        n = max(3, round(h / 0.17)); step = h / n
        for j in range(n):
            k.grime = r.uniform(0.15, 0.75)
            k.box((-w / 2 + t, j * step + 0.003, s * (d / 2 - t)), (w / 2 - t, (j + 1) * step - 0.003, s * (d / 2 - 2 * t)), mat, 0.004)
            k.box((s * (w / 2 - t), j * step + 0.003, -d / 2 + t), (s * (w / 2 - 2 * t), (j + 1) * step - 0.003, d / 2 - t), mat, 0.004)
        for y in (0.0, h - 0.11):
            k.box((-w / 2, y, s * d / 2), (w / 2, y + 0.11, s * (d / 2 - t)), 'planks', 0.006)
            k.box((s * w / 2, y, -d / 2 + t), (s * (w / 2 - t), y + 0.11, d / 2 - t), 'planks', 0.006)
        for a in (-1, 1):
            k.box((a * w / 2, 0.11, s * d / 2), (a * (w / 2 - 0.11), h - 0.11, s * (d / 2 - t)), 'planks', 0.006)
            k.box((s * w / 2, 0.11, a * (d / 2 - t)), (s * (w / 2 - t), h - 0.11, a * (d / 2 - 0.13)), 'planks', 0.006)
            for y in (0.055, h - 0.055):
                for q in (0.05, 0.16):
                    k.lathe((a * (w / 2 - q), y, s * d / 2), (0, 0, s), [(0.006, 0), (0.005, 0.0015), (0, 0.002)], 'steel', 8, caps=False)
        if w > 1.6:
            k.box((-0.055, 0.11, s * d / 2), (0.055, h - 0.11, s * (d / 2 - t)), 'planks', 0.006)
        L = (w / 2 if w > 1.6 else w) - 0.11 - 0.055 * (w > 1.6)
        for q in ((0.055 + L / 2, -0.055 - L / 2) if w > 1.6 else (0,)):
            hh = h - 0.22; a = math.atan2(hh, L)
            k.prism([(-0.05, 0.0), (0.05, 0.0), (0.05, 0.026), (-0.05, 0.026)], (q - L / 2 + 0.02, 0.13, s * (d / 2 - t)), (q + L / 2 - 0.02, h - 0.13, s * (d / 2 - t)), 'planks', up=(0, 0, s), bevel=0.004)
    n = max(3, round(d / 0.17)); step = d / n
    for j in range(n):
        k.grime = r.uniform(0.3, 0.9)
        k.box((-w / 2, h - 0.022, -d / 2 + j * step + 0.003), (w / 2, h, -d / 2 + (j + 1) * step - 0.003), mat, 0.004)
    k.grime = 0.3
    k.mark('chalk0', (w * 0.2, h * 0.5, d / 2), 'z', min(0.9, w * 0.4), 0.17, depth=0.06); k.mark('arrow', (-w * 0.3, h * 0.55, d / 2), 'z', 0.22, 0.22, depth=0.06)
    k.mark('chalk5', (-w * 0.2, h * 0.5, -d / 2), '-z', min(0.9, w * 0.4), 0.14, depth=0.06)


def job_box(k, w, h, d, mat='paint_blue'):
    """Steel site chest on skids, two lids, lifting eyes."""
    for s in (-1, 1):
        k.box((-w / 2 + 0.05, 0, s * (d / 2 - 0.12)), (w / 2 - 0.05, 0.12, s * (d / 2 - 0.3)), 'steel_dark', 0.01)
    k.box((-w / 2 + 0.02, 0.12, -d / 2 + 0.02), (w / 2 - 0.02, h - 0.12, d / 2 - 0.02), mat, 0.014)
    for s in (-1, 1):
        z0, z1 = sorted((s * 0.008, s * d / 2))
        k.box((-w / 2, h - 0.14, z0), (w / 2, h, z1), mat, 0.018)
        for x in (-w * 0.25, w * 0.25):
            k.box((x - 0.05, h - 0.2, s * (d / 2 + 0.0)), (x + 0.05, h - 0.1, s * (d / 2 - 0.025)), 'steel', 0.006)
        for zz in (0.25, 0.75):
            z = s * d / 2 * zz
            k.box((-w / 2 - 0.0, h - 0.34, z - 0.06), (-w / 2 + 0.03, h - 0.1, z + 0.06), 'steel', 0.008); k.cyl((-w / 2 + 0.004, h - 0.28, z), (-w / 2 - 0.02, h - 0.28, z), 0.02, 'steel', seg=12)
            k.box((w / 2 - 0.03, h - 0.3, z - 0.05), (w / 2, h - 0.12, z + 0.05), 'steel', 0.006)
        for y in (0.35, 0.6, 0.85):
            k.box((-w / 2 + 0.005, y - 0.015, -d / 2 + 0.1), (-w / 2 + 0.03, y + 0.015, d / 2 - 0.1), mat, 0.008); k.box((w / 2 - 0.005, y - 0.015, -d / 2 + 0.1), (w / 2 - 0.03, y + 0.015, d / 2 - 0.1), mat, 0.008)
        for x in (-w / 2 + 0.06, w / 2 - 0.06):
            ring = [(x, h * 0.62 + math.cos(t * math.pi / 6) * 0.05, s * (d / 2 + 0.01)) for t in range(13)]
            k.tube([(p[0] + math.sin(t * math.pi / 6) * 0.05, p[1], p[2]) for t, p in enumerate(ring)], 0.009, 'steel', 8, caps=False)
    k.mark('square', (0, h, 0), 'y', 0.5, 0.5); k.mark('overspray2', (-w / 2, h * 0.5, 0.2), '-x', 0.9, 0.6, depth=0.06); k.mark('chalk6', (w / 2, 0.5, 0.4), 'x', 0.6, 0.16, depth=0.06)


def lumber(k, w, h, d):
    """Bundled oak for the keel blocks, stacked on bearers and strapped."""
    r = k.rng
    for x in (-w * 0.36, 0, w * 0.36):
        k.box((x - 0.06, 0, -d / 2 + 0.03), (x + 0.06, 0.09, d / 2 - 0.03), 'timber', 0.01)
    rows, cols = 5, 7; hh, dd = (h - 0.09) / rows, d / cols
    for j in range(rows):
        for q in range(cols):
            k.grime = r.uniform(0.1, 0.8); e = r.uniform(0, 0.07)
            k.box((-w / 2 + e, 0.09 + j * hh + 0.003, -d / 2 + q * dd + 0.003), (w / 2 - r.uniform(0, 0.07), 0.09 + (j + 1) * hh - 0.003, -d / 2 + (q + 1) * dd - 0.003), 'timber' if r.random() < 0.7 else 'planks', 0.01)
    for x in (-w * 0.3, w * 0.3):
        k.tube([(x, 0.09, d / 2 + 0.004), (x, h + 0.004, d / 2 + 0.004), (x, h + 0.004, -d / 2 - 0.004), (x, 0.09, -d / 2 - 0.004)], 0.007, 'steel', 6)
    k.mark('chalk2', (w / 2 - 0.02, h * 0.6, 0.1), 'x', 0.5, 0.13, depth=0.1)


def pallets(k, w, h, d):
    """Two stacks of pallets pushed together."""
    r = k.rng; n = 8; hh = h / n
    for s in (-1, 1):
        cx = s * w / 4
        for j in range(n):
            k.grime = r.uniform(0.2, 0.85)
            with k.at(cx + r.uniform(-0.012, 0.012), j * hh, r.uniform(-0.015, 0.015), ry=r.uniform(-0.015, 0.015)):
                a, b = w / 4 - 0.015, d / 2 - 0.02
                for z in (-b, -0.05, b - 0.1):
                    for x in (-a, -0.06, a - 0.12):
                        k.box((x, 0.02, z), (x + 0.12, hh - 0.045, z + 0.1), 'timber', 0.005)
                    k.box((-a, 0, z), (a, 0.02, z + 0.1), 'planks', 0.003); k.box((-a, hh - 0.045, z), (a, hh - 0.022, z + 0.1), 'planks', 0.003)
                for q in range(7):
                    x = -a + q * (2 * a - 0.1) / 6
                    k.box((x, hh - 0.022, -b), (x + 0.1, hh - 0.002, b), 'planks', 0.003)


def genset(k, w, h, d, mat=None):
    """Silenced generator on a skid. Long axis x."""
    mat = mat or 'paint_yellow'
    for s in (-1, 1):
        k.box((-w / 2, 0, s * (d / 2 - 0.02)), (w / 2, 0.16, s * (d / 2 - 0.14)), 'steel_dark', 0.012)
        for x in (-w * 0.28, w * 0.28):
            k.box((x - 0.12, 0.04, s * (d / 2 - 0.018)), (x + 0.12, 0.12, s * (d / 2 - 0.05)), 'rubber', 0.006)
    k.convex([(x, y, z) for x, y, z in [(a * w / 2, yy, b * (d / 2 - e)) for a in (-1, 1) for b in (-1, 1) for yy, e in ((0.16, 0), (h - 0.14, 0), (h, 0.13))]], mat, 0.02)
    for s in (-1, 1):
        for a in (-1, 0, 1):                                              # doors, with louvres in the outer two
            c, ww = a * w / 3, w / 3 - 0.05
            k.box((c - ww / 2, 0.22, s * (d / 2 - 0.004)), (c + ww / 2, h - 0.2, s * (d / 2 + 0.008)), mat, 0.006)
            k.box((c + ww / 2 - 0.09, h * 0.48, s * d / 2), (c + ww / 2 - 0.05, h * 0.62, s * (d / 2 + 0.028)), 'steel_dark', 0.006)
            if a:
                n = int((h - 0.6) / 0.05)
                for j in range(n):
                    y = 0.3 + j * 0.05
                    k.convex([(c + q * (ww / 2 - 0.12), y + yy, s * (d / 2 + e)) for q in (-1, 1) for yy, e in ((0, 0.004), (0.03, 0.004), (0, 0.024), (0.006, 0.024))], mat, 0)
        k.mark('s_volt', (0, h * 0.7, s * d / 2), 'z' if s > 0 else '-z', 0.2, 0.23, depth=0.05)
    k.box((w / 2 - 0.002, h * 0.4, -d * 0.3), (w / 2 + 0.012, h * 0.78, d * 0.3), 'steel_dark', 0.006)
    for j, z in enumerate((-0.2, -0.08, 0.06, 0.2)):
        k.lathe((w / 2 + 0.01, h * 0.68, z), (1, 0, 0), [(0.026, 0), (0.026, 0.012), (0, 0.013)], 'lamp' if j < 2 else 'paint_red', 14, caps=False)
    k.cyl((-w * 0.3, h - 0.02, 0), (-w * 0.3, h + 0.0, 0), 0.07, 'rust', seg=18); k.box((w * 0.1, h - 0.005, -0.12), (w * 0.34, h + 0.002, 0.12), 'steel_dark', 0.004)
    k.mark('run0', (-w * 0.3, h * 0.6, d / 2), 'z', 0.3, 0.7, depth=0.05)


def compressor(k, w, h, d):
    """Big air compressor: what feeds every hose in the yard."""
    genset(k, w, h * 0.72, d, 'paint_orange')
    y = h * 0.72; k.grime = 0.45
    k.lathe((-w / 2 + 0.2, y + 0.28, 0), (1, 0, 0), [(0.02, 0), (0.16, 0.02), (0.245, 0.09), (0.27, 0.2), (0.27, w - 0.6), (0.245, w - 0.49), (0.16, w - 0.42), (0.02, w - 0.4)], 'paint_grey', 32)
    for x in (-w * 0.3, w * 0.3):
        k.box((x - 0.04, y - 0.01, -0.28), (x + 0.04, y + 0.16, 0.28), 'steel_dark', 0.008); k.lathe((x - 0.025, y + 0.28, 0), (1, 0, 0), [(0.276, 0), (0.276, 0.05)], 'steel_dark', 32, caps=False)
    k.tube([(-0.2, y - 0.02, 0.55), (-0.2, y + 0.28, 0.55), (-0.2, y + 0.28, 0.26)], 0.035, 'steel', 12, bend=0.08)
    k.cyl((0.5, y + 0.5, 0), (0.5, y + 0.585, 0), 0.03, 'bronze', seg=12)
    for s in (-1, 1):                                                      # cage so the box it fills is honest
        for x in (-w / 2 + 0.03, w / 2 - 0.03):
            k.box((x - 0.03, y - 0.1, s * (d / 2 - 0.06)), (x + 0.03, h, s * d / 2), 'paint_orange', 0.008)
        k.box((-w / 2, h - 0.06, s * (d / 2 - 0.06)), (w / 2, h, s * d / 2), 'paint_orange', 0.008)
        k.box((-w / 2 + 0.06, y + 0.02, s * (d / 2 - 0.03)), (w / 2 - 0.06, h - 0.07, s * (d / 2 - 0.02)), 'paint_grey', 0.004)
    for x in (-w / 2 + 0.03, w / 2 - 0.03):
        k.box((x - 0.03, h - 0.06, -d / 2), (x + 0.03, h, d / 2), 'paint_orange', 0.008)
        k.box((x - 0.008, y - 0.02, -d / 2 + 0.06), (x + 0.008, h - 0.06, d / 2 - 0.06), 'paint_grey', 0.004)
    k.box((-w / 2 + 0.06, h - 0.03, -d / 2 + 0.06), (w / 2 - 0.06, h - 0.015, d / 2 - 0.06), 'grate', 0)


def hatch(k, w, h, d):
    """Cargo hatch on deck: coaming with stays, and a lid dogged down."""
    m = 'deck'; k.grime = 0.45
    for s in (-1, 1):
        k.box((-w / 2 + 0.06, 0, s * (d / 2 - 0.06)), (w / 2 - 0.06, h - 0.16, s * (d / 2 - 0.085)), m, 0.004); k.box((s * (w / 2 - 0.06), 0, -d / 2 + 0.06), (s * (w / 2 - 0.085), h - 0.16, d / 2 - 0.06), m, 0.004)
        for j in range(5):
            o = -w / 2 + 0.25 + j * (w - 0.5) / 4
            for p in ([(o + q, yy, s * (d / 2 - e)) for q in (-0.006, 0.006) for yy, e in ((0.0, 0.0), (0.0, 0.07), (h - 0.2, 0.07), (h - 0.2, 0.045))], [(s * (w / 2 - e), yy, o + q) for q in (-0.006, 0.006) for yy, e in ((0.0, 0.0), (0.0, 0.07), (h - 0.2, 0.07), (h - 0.2, 0.045))]):
                k.convex(p, m, 0)
            k.box((o - 0.05, h - 0.24, s * (d / 2 - 0.0)), (o + 0.05, h - 0.1, s * (d / 2 - 0.05)), 'steel', 0.008); k.box((s * (w / 2), h - 0.24, o - 0.05), (s * (w / 2 - 0.05), h - 0.1, o + 0.05), 'steel', 0.008)
    k.box((-w / 2 + 0.02, h - 0.16, -d / 2 + 0.02), (w / 2 - 0.02, h - 0.02, d / 2 - 0.02), m, 0.025)
    for a in range(4):
        x = -w / 2 + 0.3 + a * (w - 0.6) / 3
        k.box((x - 0.03, h - 0.021, -d / 2 + 0.1), (x + 0.03, h, d / 2 - 0.1), m, 0.006)
    k.mark('oil2', (0.2, h - 0.01, 0.3), 'y', 1.3, 1.1, depth=0.06); k.mark('run1', (0.3, h * 0.5, d / 2 - 0.06), 'z', 0.4, 0.7, depth=0.04)


def office(k):
    """Portable site office, 2.4 x 3.4 x 3.4."""
    w, h, d = 2.4, 3.4, 3.4; m = 'paint_white'; k.grime = 0.35
    k.box((-w / 2 + 0.03, 0, -d / 2 + 0.03), (w / 2 - 0.03, 0.2, d / 2 - 0.03), 'steel_dark', 0.02)
    for s in (-1, 1):
        for a in (-1, 1):
            k.box((s * w / 2, 0.14, a * d / 2), (s * (w / 2 - 0.12), h - 0.12, a * (d / 2 - 0.12)), 'paint_blue', 0.012)
        k.box((-w / 2 + 0.12, 0.14, s * d / 2), (w / 2 - 0.12, 0.32, s * (d / 2 - 0.06)), 'paint_blue', 0.01); k.box((s * w / 2, 0.14, -d / 2 + 0.12), (s * (w / 2 - 0.06), 0.32, d / 2 - 0.12), 'paint_blue', 0.01)
    k.corrugated((-w / 2 + 0.12, 0.32, d / 2 - 0.03), (1, 0, 0), (0, 1, 0), w - 0.24, h - 0.46, m, pitch=0.12, depth=0.018, flat=0.04, slope=0.02)
    k.corrugated((w / 2 - 0.12, 0.32, -d / 2 + 0.03), (-1, 0, 0), (0, 1, 0), w - 0.24, h - 0.46, m, pitch=0.12, depth=0.018, flat=0.04, slope=0.02)
    k.corrugated((-w / 2 + 0.03, 0.32, -d / 2 + 0.12), (0, 0, 1), (0, 1, 0), d - 0.24, h - 0.46, m, pitch=0.12, depth=0.018, flat=0.04, slope=0.02)
    k.corrugated((w / 2 - 0.03, 0.32, d / 2 - 0.12), (0, 0, -1), (0, 1, 0), d - 0.24, h - 0.46, m, pitch=0.12, depth=0.018, flat=0.04, slope=0.02)
    k.box((-w / 2, h - 0.16, -d / 2), (w / 2, h, d / 2), 'paint_blue', 0.02)
    # door and window on the dock side (-z), windows on the ends
    z = -d / 2
    k.box((-1.0, 0.2, z), (-0.1, 2.42, z + 0.05), 'paint_blue', 0.012); k.box((-0.94, 0.26, z - 0.002), (-0.16, 2.36, z + 0.03), 'paint_grey', 0.012); k.box((-0.78, 1.5, z - 0.012), (-0.32, 2.15, z + 0.02), 'steel_dark', 0.012); k.box((-0.74, 1.54, z - 0.014), (-0.36, 2.11, z), 'glass', 0.004)
    k.tube([(-0.24, 1.22, z), (-0.24, 1.22, z - 0.05), (-0.36, 1.22, z - 0.05)], 0.011, 'steel', 8, bend=0.02)
    def window(x0, x1):
        k.box((x0, 1.3, z), (x1, 2.3, z + 0.05), 'steel_dark', 0.014); k.box((x0 + 0.05, 1.35, z - 0.006), ((x0 + x1) / 2 - 0.015, 2.25, z + 0.02), 'glass', 0.004); k.box(((x0 + x1) / 2 + 0.015, 1.35, z - 0.006), (x1 - 0.05, 2.25, z + 0.02), 'glass', 0.004)
    window(0.08, 1.02)
    for s in (-1, 1):
        with k.at(ry=s * math.pi / 2):
            z = -w / 2
            window(-0.8, 0.8) if s > 0 else k.box((-0.5, 1.9, z - 0.0), (0.5, 2.5, z + 0.05), 'paint_grey', 0.03)
            if s < 0:
                for j in range(9):
                    k.box((-0.44, 1.96 + j * 0.055, z - 0.012), (0.1, 1.98 + j * 0.055, z + 0.01), 'steel_dark', 0.004)
                k.lathe((0.3, 2.2, z), (0, 0, -1), [(0.15, 0), (0.15, 0.012), (0.13, 0.016), (0.12, 0.004), (0, 0.004)], 'steel_dark', 24, caps=False)
    k.grime = 0.1; k.box((0.1, 2.46, -d / 2 - 0.004), (1.0, 2.91, -d / 2 + 0.03), 'paint_white', 0.004); k.mark('s_office', (0.55, 2.685, -d / 2 - 0.004), '-z', 0.88, 0.43, depth=0.03)


def switchgear(k):
    """Concrete and steel substation, same box as the office."""
    w, h, d = 2.4, 3.4, 3.4; k.grime = 0.5
    k.box((-w / 2, 0, -d / 2), (w / 2, 0.3, d / 2), 'conc_cope', 0.025)
    k.box((-w / 2 + 0.03, 0.3, -d / 2 + 0.03), (w / 2 - 0.03, h - 0.22, d / 2 - 0.03), 'conc_wall', 0.02)
    k.box((-w / 2, h - 0.22, -d / 2), (w / 2, h, d / 2), 'conc_cope', 0.03)
    z = -d / 2
    for s in (-1, 1):
        x0, x1 = sorted((s * 0.012, s * 0.86))
        k.box((x0, 0.32, z + 0.005), (x1, 2.6, z + 0.06), 'paint_green', 0.012)
        for j in range(12):
            y = 0.5 + j * 0.055
            k.box((x0 + 0.1, y, z - 0.006), (x1 - 0.1, y + 0.026, z + 0.02), 'paint_green', 0.006); k.box((x0 + 0.1, y + 1.35, z - 0.006), (x1 - 0.1, y + 1.376, z + 0.02), 'paint_green', 0.006)
        for y in (0.55, 1.45, 2.35):
            k.cyl((s * 0.875, y, z + 0.0), (s * 0.875, y + 0.12, z + 0.0), 0.016, 'steel', seg=10)
    k.box((0.03, 1.3, z - 0.02), (0.07, 1.55, z + 0.01), 'steel_dark', 0.006)
    k.box((-0.94, 0.3, z + 0.01), (-0.87, 2.68, z + 0.05), 'steel_dark', 0.008); k.box((0.87, 0.3, z + 0.01), (0.94, 2.68, z + 0.05), 'steel_dark', 0.008); k.box((-0.94, 2.61, z + 0.01), (0.94, 2.69, z + 0.05), 'steel_dark', 0.008)
    k.mark('s_volt', (-0.43, 1.35, z), '-z', 0.3, 0.35, depth=0.05); k.mark('s_volt', (0.43, 1.35, z), '-z', 0.3, 0.35, depth=0.05)
    for s in (-1, 1):
        with k.at(ry=s * math.pi / 2):
            z = -w / 2
            for x in (-0.8, 0.8):
                k.box((x - 0.4, 2.2, z + 0.0), (x + 0.4, 2.85, z + 0.04), 'steel_dark', 0.01)
                for j in range(8):
                    k.box((x - 0.36, 2.25 + j * 0.073, z - 0.01), (x + 0.36, 2.285 + j * 0.073, z + 0.02), 'paint_green', 0.006)
            for j in range(3):
                k.cyl((-0.3 + j * 0.12, 0.3, z - 0.02), (-0.3 + j * 0.12, 3.18, z - 0.02), 0.03, 'paint_grey', seg=12)
            for y in (0.9, 1.9, 2.9):
                k.box((-0.36, y, z - 0.055), (0.0, y + 0.04, z + 0.03), 'steel', 0.004)
            k.mark('run2', (0.5, 1.5, z), '-z', 0.5, 1.3, depth=0.06)


def plate_rack(k):
    """Steel plate stood on edge, waiting for the ship. 0.5 thick, 3.4 high, 7 long (along z)."""
    r = k.rng
    k.box((-0.25, 0, -3.5), (0.25, 0.16, 3.5), 'steel_dark', 0.015)
    x = -0.215
    for n, (a, b, top, m) in enumerate([(-3.4, 1.9, 3.05, 'primer'), (-3.45, 3.45, 3.36, 'rust'), (-3.3, 3.4, 3.2, 'primer_grey'), (-1.6, 3.45, 2.9, 'rust')]):
        k.grime = r.uniform(0.3, 0.7)
        k.box((x, 0.16, a), (x + 0.022, top, b), m, 0.003); x += 0.135
    for z in (-3.1, -1.05, 1.05, 3.1):
        k.grime = 0.5
        for s in (-1, 1):
            k.beam((s * 0.2, 0.16, z), (s * 0.2, 3.4, z), 'paint_yellow', h=0.1, w=0.12, t=0.012, up=(1, 0, 0), kind='I')
            k.convex([(s * 0.25, 0.16, z - 0.01), (s * 0.25, 0.16, z + 0.01), (s * 0.15, 0.16, z - 0.01), (s * 0.15, 0.16, z + 0.01), (s * 0.2, 0.7, z - 0.01), (s * 0.2, 0.7, z + 0.01)], 'paint_yellow', 0)
        for y in (1.15, 2.25, 3.34):
            k.cyl((-0.22, y, z + 0.08), (0.22, y, z + 0.08), 0.022, 'steel', seg=10)
    k.mark('chalk6', (-0.215, 1.7, -1.9), '-x', 0.8, 0.22, depth=0.05); k.mark('chalk5', (0.215, 1.6, 2.2), 'x', 1.0, 0.16, depth=0.05); k.mark('chalk2', (0.2, 2.1, 0.2), 'x', 0.7, 0.2, depth=0.08)


def litter(i):
    """Small things on the floor: nothing here is big enough to hide behind or trip on."""
    k = Kit(f'litter{i}', i); r = k.rng
    def curve(pts, y, rad, mat):
        fine = []
        for p0, p1, p2, p3 in zip([pts[0]] + pts, pts, pts[1:], pts[2:] + [pts[-1]]):
            for j in range(10):
                t = j / 10
                fine.append([0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(p0, p1, p2, p3)])
        k.tube([(x, y + rad, z) for x, z in fine], rad, mat, 8)
    def coil(x, z, y, rad, turns, mat):
        pts = []
        for j in range(turns * 22):
            a = j / 22 * 2 * math.pi; q = 0.3 + 0.012 * math.sin(a * 2.7) + (j / 22 % 3) * rad * 1.6
            pts.append((x + math.cos(a) * q, y + rad + (j / 22 // 3) * rad * 1.7 + 0.004 * math.sin(a * 5), z + math.sin(a) * q))
        k.tube(pts, rad, mat, 7)
    with k.at(ry=math.pi * i):
        k.grime = 0.5
        curve([(11.4, 16.9), (11.2, 14.8), (9, 13.4), (5.6, 13.9), (4.1, 11.6), (4.7, 7.6), (6.4, 5.4)], 0, 0.02, 'paint_red')
        curve([(-11.4, 16.9), (-11.7, 15), (-10.2, 12.7), (-10.6, 9.6), (-9.5, 6.3), (-7.4, 4.9)], 0, 0.02, 'paint_yellow')
        curve([(28.9, 16.8), (27.5, 15.4), (25.2, 13.6), (23.8, 10.1), (24.4, 6.8)], 0, 0.016, 'rubber')
        curve([(-22.2, 16.8), (-23.6, 14.5), (-22.9, 11.1), (-24.2, 8.0), (-22.6, 5.1)], 0, 0.014, 'rubber')
        coil(12.6, 16.2, 0, 0.018, 8, 'paint_red'); coil(-30.6, 16.1, 0, 0.018, 7, 'paint_yellow'); coil(-13.2, 21.3, QUAY, 0.016, 7, 'rubber')
        for x, z, w, d, a, m in ((13.2, 6.9, 1.8, 0.9, 0.3, 'primer'), (14.0, 7.15, 1.2, 0.8, -0.2, 'rust'), (-2.6, 15.7, 2.2, 1.1, 0.05, 'primer_grey'), (24.6, 4.9, 1.5, 1.0, 0.7, 'rust'), (-19.4, 6.7, 1.6, 0.7, -0.4, 'primer')):
            k.grime = r.uniform(0.3, 0.8)
            with k.at(x, 0.001, z, ry=a):
                k.box((-w / 2, 0, -d / 2), (w / 2, 0.012, d / 2), m, 0.002)
        for j in range(7):                                                 # loose dunnage
            x, z = r.choice([(4.6, 15.8), (-18.4, 14.2), (22.4, 15.9 - 1.6)]); k.grime = r.uniform(0.2, 0.8)
            with k.at(x + r.uniform(-0.8, 0.8), 0.0, z + r.uniform(-0.25, 0.25), ry=r.uniform(-0.5, 0.5)):
                k.box((-0.7, 0, -0.05), (0.7, 0.05, 0.05), 'timber', 0.006)
        for x, z, y in ((7.4, 16.6, 0), (7.9, 16.55, 0), (-9.1, 16.6, 0), (30.8, 21.5, QUAY), (-34.6, 16.5, 0), (34.9, 13.6, 0)):
            k.grime = r.uniform(0.2, 0.6)                                  # cones, hard against a wall
            with k.at(x, y, z, ry=r.uniform(0, 3)):
                k.box((-0.15, 0, -0.15), (0.15, 0.025, 0.15), 'rubber', 0.01); k.lathe((0, 0.02, 0), (0, 1, 0), [(0.115, 0), (0.085, 0.14)], 'paint_orange', 20, caps=False); k.lathe((0, 0.02, 0), (0, 1, 0), [(0.0851, 0.14), (0.058, 0.26)], 'paint_white', 20, caps=False); k.lathe((0, 0.02, 0), (0, 1, 0), [(0.0581, 0.26), (0.024, 0.42), (0.016, 0.43)], 'paint_orange', 20)
        for j, (x, z, m) in enumerate(((-12.4, 16.62, 'paint_blue'), (-12.72, 16.58, 'paint_white'), (-12.55, 16.3, 'paint_white'), (31.6, 16.6, 'paint_green'), (31.95, 16.62, 'paint_white'))):
            k.grime = 0.4
            k.lathe((x, 0, z), (0, 1, 0), [(0.14, 0), (0.145, 0.01), (0.14, 0.02), (0.14, 0.33), (0.146, 0.34), (0.14, 0.36), (0.12, 0.352), (0, 0.35)], m, 24, caps=False)
            k.mark('run1', (x, 0.22, z - 0.14), '-z', 0.12, 0.26, depth=0.06)
    return k.build()


def build():
    containers()
    things = [                                                             # name, x, floor, z, builder, args; repeated turned round
        ('crate_a', 2, 0, 14.2, timber_crate, (2.4, 1.15, 1.6)), ('chest', 19, 0, 11.6, job_box, (1.6, 1.15, 2.4)), ('oak', -21.5, 0, 12.2, lumber, (2.4, 1.15, 1.6)),
        ('crate_b', 0.4, 0, 7.4, timber_crate, (1.2, 1.15, 1.2)), ('hatch', 13, 8.5, 0, hatch, (2.4, 1.1, 2.4)),
        ('genset', 20.5, QUAY, 18.4, genset, (2, 1.15, 1.4)), ('air', -9, QUAY, 20.6, compressor, (3, 2.1, 1.8)), ('pallets', -18.5, QUAY, 18.2, pallets, (2, 1.15, 1.4)),
        ('office', 27, QUAY, 20.3, office, ()), ('switch', -27, QUAY, 20.3, switchgear, ()), ('rack', 29.5, 0, 0, plate_rack, ()),
    ]
    for i in (0, 1):
        for name, x, y, z, make, args in things:
            k = Kit(f'{name}{i}', i); k.grime = 0.4 if i == 0 else 0.5
            with k.at(ry=math.pi * i), k.at(x, y, z):
                make(k, *args)
            k.build()
        litter(i)
