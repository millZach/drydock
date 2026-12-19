"""Twenty-foot shipping container, real dimensions: 6.06 x 2.59 x 2.44 m. Origin under its centre, long axis x.
The doors are at +x. Also the reference for how parts in this dock are meant to look."""
from kit import Kit

L, H, W = 6.06, 2.59, 2.44


def container(k, mat, dent=0.03):
    hx, hz, post = L / 2, W / 2, 0.16
    steel = 'steel_dark'
    # corner posts and rails
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.box((sx * hx, 0.11, sz * hz), (sx * (hx - post), H - 0.11, sz * (hz - 0.07)), mat, 0.008)
            for y in (0, H - 0.118):                                   # corner castings with their slots
                k.box((sx * (hx + 0.003), y, sz * (hz + 0.003)), (sx * (hx - 0.178), y + 0.118, sz * (hz - 0.162)), mat, 0.012)
                k.box((sx * (hx + 0.005), y + 0.03, sz * (hz - 0.05)), (sx * (hx - 0.01), y + 0.09, sz * (hz - 0.1)), 'rubber', 0.004)
                k.box((sx * (hx - 0.055), y + 0.03, sz * (hz + 0.005)), (sx * (hx - 0.125), y + 0.09, sz * (hz - 0.01)), 'rubber', 0.004)
    for sz in (-1, 1):
        k.box((-hx + 0.17, 0, sz * (hz - 0.004)), (hx - 0.17, 0.158, sz * (hz - 0.052)), mat, 0.006)
        k.box((-hx + 0.17, H - 0.07, sz * (hz - 0.004)), (hx - 0.17, H - 0.01, sz * (hz - 0.064)), mat, 0.006)
        for x in (-1.03, 1.03):                                       # fork pockets
            k.box((x - 0.18, 0.02, sz * (hz - 0.001)), (x + 0.18, 0.135, sz * (hz - 0.05)), 'rubber', 0.004)
            k.box((x - 0.2, 0.135, sz * (hz + 0.002)), (x + 0.2, 0.155, sz * (hz - 0.05)), mat, 0.004)
    for sx in (-1, 1):
        k.box((sx * (hx - 0.002), 0, -hz + 0.165), (sx * (hx - 0.09), 0.14, hz - 0.165), mat, 0.006)
        k.box((sx * (hx - 0.002), H - 0.12, -hz + 0.165), (sx * (hx - 0.07), H - 0.012, hz - 0.165), mat, 0.006)
    # pressed sides, front and roof
    y0, h = 0.15, H - 0.21
    k.corrugated((-hx + post, y0, hz - 0.05), (1, 0, 0), (0, 1, 0), L - 2 * post, h, mat, dent=dent)
    k.corrugated((hx - post, y0, -hz + 0.05), (-1, 0, 0), (0, 1, 0), L - 2 * post, h, mat, dent=dent)
    k.corrugated((-hx + 0.05, y0, -hz + 0.07), (0, 0, 1), (0, 1, 0), W - 0.14, h, mat, pitch=0.25, depth=0.045, flat=0.11, slope=0.018)
    k.corrugated((-hx + 0.06, H - 0.05, hz - 0.06), (1, 0, 0), (0, 0, -1), L - 0.12, W - 0.12, mat, pitch=0.21, depth=0.02, flat=0.09, slope=0.014)
    # doors: two leaves, four lock rods with cams, keepers and handles
    x = hx - 0.045
    for s in (-1, 1):
        with k.mirror('z') if s < 0 else k.at():
            k.box((x - 0.035, 0.15, 0.012), (x, H - 0.13, hz - 0.085), mat, 0.006)
            for j in range(5):                                          # pressed door panels
                y = 0.25 + j * 0.44
                k.box((x - 0.01, y, 0.1), (x + 0.014, y + 0.32, hz - 0.17), mat, 0.012)
            k.box((x - 0.02, 0.15, 0.0), (x + 0.012, H - 0.13, 0.014), 'rubber', 0.003)
            k.box((x - 0.02, 0.15, hz - 0.088), (x + 0.008, H - 0.13, hz - 0.074), 'rubber', 0.003)
            for j in range(4):
                y = 0.32 + j * 0.62
                k.box((x - 0.02, y, hz - 0.13), (x + 0.03, y + 0.09, hz - 0.045), mat, 0.006)
                k.cyl((x + 0.022, y - 0.015, hz - 0.07), (x + 0.022, y + 0.105, hz - 0.07), 0.016, steel, seg=12, bevel=0.003)
            for z in (0.24, 0.8):
                k.cyl((x + 0.045, 0.1, z), (x + 0.045, H - 0.08, z), 0.0165, steel, seg=14)
                for y in (0.42, 1.0, 1.72, 2.2):
                    k.box((x, y, z - 0.045), (x + 0.058, y + 0.05, z + 0.045), steel, 0.005)
                    k.bolt((x + 0.058, y + 0.025, z - 0.033), (1, 0, 0), 0.006)
                    k.bolt((x + 0.058, y + 0.025, z + 0.033), (1, 0, 0), 0.006)
                for y, d in ((0.1, 1), (H - 0.14, -1)):
                    k.box((x + 0.02, y, z - 0.05), (x + 0.062, y + 0.05, z + 0.05), steel, 0.006)
                    k.box((x + 0.005, y - d * 0.045, z - 0.06), (x + 0.05, y - d * 0.012, z + 0.06), steel, 0.005)
                y = 0.98 if z < 0.5 else 1.06
                k.tube([(x + 0.062, y, z), (x + 0.075, y, z + 0.06), (x + 0.07, y - 0.02, z + 0.4)], 0.011, steel, 8, bend=0.04)
                k.box((x + 0.01, y - 0.05, z + 0.33), (x + 0.085, y + 0.03, z + 0.4), steel, 0.006)
    k.box((-hx + 0.05, 0.1, -hz + 0.05), (hx - 0.06, 0.148, hz - 0.05), 'planks', 0)


def build():
    k = Kit('container')
    container(k, 'paint_red')
    k.grime = 0.6
    with k.at(x=-1.2, y=H, z=0.12, ry=0.03):
        container(k, 'paint_teal')
    k.build()
