"""The rifle, after art/rifle/concepts/c.png: sage chassis, finned and fluted barrel, recoil damper on the left where
the shooter sees it. Muzzle along -z, bolt handle on the right, scope axis at y = 0.085. Parts that move are separate
meshes with their own origins: barrel, bolt, mag, round, and the hands."""
import math

from gear import ellipse, fuse, hand, sleeve
from kit import Kit, V

S = 0.00092                                                                # metres per pixel of the concept picture
Z = lambda px: 0.03 - (px - 455) * S
Y = lambda py: 0.085 - (py - 256) * S
B = Y(355)                                                                 # barrel axis
SCOPE = 0.085


def side(k, outline, w, mat, bevel=0.0015, x=0.0):
    """A plate cut to an outline read off the picture, w thick, centred on x."""
    k.prism([(-Z(a), Y(b)) for a, b in outline], (x - w / 2, 0, 0), (x + w / 2, 0, 0), mat, bevel=bevel)


def along(k, prof, a, b, mat, bevel=0.0012):
    """Extrude a cross-section (x, y from the barrel axis) between two pixels along the rifle."""
    k.prism([(-x, y + B) for x, y in prof], (0, 0, Z(a)), (0, 0, Z(b)), mat, bevel=bevel)


def knurl(k, c, axis, r, w, mat, n=28, depth=0.0011):
    """A grippy drum: a drum with ribs standing along its axis."""
    c, axis = V(c), V(axis).normalized()
    k.lathe(c - axis * w / 2, axis, [(r - 0.0012, 0), (r, 0.0012), (r, w - 0.0012), (r - 0.0012, w)], mat, 40)
    u = axis.orthogonal().normalized(); v = axis.cross(u)
    for i in range(n):
        t = 2 * math.pi * i / n; d = u * math.cos(t) + v * math.sin(t); s = axis.cross(d)
        e = math.pi * r / n * 0.55
        p = [c + d * (r - 0.0004) + s * e * a + axis * (w / 2 - 0.0015) * b for a in (-1, 1) for b in (-1, 1)] + [c + d * (r + depth) + s * e * 0.55 * a + axis * (w / 2 - 0.0022) * b for a in (-1, 1) for b in (-1, 1)]
        k.convex(p, mat, 0)


def cap(k, p, n, r=0.0042, mat='steel_dark_gear'):
    """Socket-head screw, sunk flush."""
    p, n = V(p), V(n).normalized()
    k.lathe(p - n * 0.001, n, [(r, 0), (r, 0.0022), (r - 0.0006, 0.0028), (r * 0.56, 0.0028), (r * 0.5, 0.0008), (0.0001, 0.0008)], mat, 20, caps=False)


def chassis():
    k = Kit('body'); k.grime = 0.3
    g, m = 'cerakote', 'anodized'
    oct_ = [(-0.0225, -0.024), (0.0225, -0.024), (0.0225, 0.012), (0.0125, 0.0385), (-0.0125, 0.0385), (-0.0225, 0.012)]
    # upper: solid at both ends, open on the right between them for the port
    k.convex([(x, y + B, Z(a)) for (x, y), a in [(p, 520) for p in oct_] + [((-0.0225, -0.024), 405), ((0.0225, -0.024), 405), ((0.0225, 0.010), 405), ((-0.0225, 0.010), 405), ((0.0125, 0.0385), 432), ((-0.0125, 0.0385), 432)]], g, 0.0016)
    along(k, oct_, 646, 694, g)
    port = [(0.0225, -0.024), (0.0225, -0.0125), (0.016, -0.0125), (-0.011, -0.0125), (-0.011, 0.0135), (0.018, 0.0155), (0.0192, 0.0205), (0.0125, 0.0385), (-0.0125, 0.0385), (-0.0225, 0.012), (-0.0225, -0.024)]
    along(k, port, 520, 646, g, 0.0008)
    for a in (522, 644):                                                   # rounded ends of the port
        k.box((0.0135, B - 0.0125, Z(a) - 0.0022), (0.0224, B + 0.015, Z(a) + 0.0022), g, 0.0018)
    k.box((-0.0112, B - 0.013, Z(520)), (-0.0104, B + 0.015, Z(646)), 'steel_dark_gear', 0)
    front = [(-0.0245, -0.030), (0.0245, -0.030), (0.0245, 0.013), (0.0135, 0.0375), (-0.0135, 0.0375), (-0.0245, 0.013)]
    along(k, front, 695, 799, g, 0.002)
    for s in (-1, 1):
        for a in (712, 785):
            cap(k, (s * 0.0245, Y(343), Z(a)), (s, 0, 0))
        k.box((s * 0.0238, Y(372), Z(704)), (s * 0.0251, Y(369), Z(792)), g, 0.0005)
    # rail: thirty-odd slots, each a real gap
    k.box((-0.0085, B + 0.038, Z(432)), (0.0085, B + 0.0425, Z(797)), m, 0.0006)
    n = 33
    for i in range(n):
        z0 = Z(434) - i * 0.01008
        k.prism([(-0.0106, 0.0), (-0.0080, -0.0026), (0.0080, -0.0026), (0.0106, 0.0), (0.0086, 0.0024), (-0.0086, 0.0024)], (0, B + 0.0455, z0), (0, B + 0.0455, z0 - 0.0052), m, bevel=0.0004)
    # tang behind the port, with the safety
    k.convex([(x * s, Y(b), Z(a)) for s in (-1, 1) for a, pts in ((343, ((0.0120, 338), (0.0185, 347), (0.0185, 406), (0.0150, 416))), (409, ((0.0120, 333), (0.0205, 344), (0.0205, 392), (0.0205, 400)))) for x, b in pts], g, 0.0014)
    for s in (-1, 1):                                                      # a raised panel along each flank
        side(k, [(440, 352), (512, 352), (512, 372), (440, 372)] if s > 0 else [(440, 340), (690, 340), (690, 366), (676, 374), (452, 374), (440, 366)], 0.0012, g, 0.0005, s * 0.0229)
    k.cyl((0, B, Z(392)), (0, B, Z(407)), 0.0135, 'steel_dark_gear', seg=28, bevel=0.001)
    for s in (-1, 1):
        k.cyl((s * 0.017, Y(404), Z(388)), (s * 0.0205, Y(404), Z(388)), 0.0052, m, seg=22, bevel=0.0007)
        k.convex([(s * 0.0205 + s * e, Y(404) + a * 0.0022, Z(388) - 0.001 + b) for e in (0, 0.0024) for a in (-1, 1) for b in (0, -0.017)], m, 0.0009)
    # lower: magazine well, trigger housing, and the guard
    side(k, [(346, 400), (694, 388), (694, 438), (656, 446), (651, 462), (509, 482), (503, 446), (432, 441), (372, 428)], 0.040, g, 0.002)
    side(k, [(513, 452), (655, 441), (650, 461), (511, 481)], 0.0435, g, 0.0016)
    side(k, [(426, 438), (434, 438), (440, 480), (498, 483), (505, 470), (512, 474), (503, 490), (434, 488)], 0.015, g, 0.0012)
    for s in (-1, 1):
        cap(k, (s * 0.02, Y(427), Z(680)), (s, 0, 0), 0.0055); cap(k, (s * 0.02, Y(420), Z(420)), (s, 0, 0), 0.0035); cap(k, (s * 0.02, Y(432), Z(478)), (s, 0, 0), 0.0035)
        k.box((s * 0.0195, Y(404), Z(672)), (s * 0.0207, Y(398), Z(530)), g, 0.0005)
    k.tube([(0, Y(444), Z(462)), (0, Y(456), Z(464)), (0, Y(466), Z(461)), (0, Y(475), Z(454))], 0.0028, 'steel_dark_gear', 12, bend=0.006)
    side(k, [(503, 474), (510, 474), (508, 500), (503, 503)], 0.011, m, 0.001)                         # magazine catch
    # grip
    grip = [(352, 420), (372, 424), (424, 440), (424, 462), (414, 492), (394, 575), (388, 578), (331, 562), (328, 555), (351, 488), (356, 462), (349, 432)]
    p = lambda a, b, x=0.0: (x, Y(b), Z(a))
    side(k, [(a + (5 if a < 375 else -5), b) for a, b in grip], 0.017, 'polymer', 0.004)
    fuse(k, [(p(366, 440), p(349, 548), 0.0125, 0.0130), (p(402, 446), p(381, 556), 0.0115, 0.0122), (p(366, 500, 0.003), p(352, 535, 0.003), 0.0140, 0.0138), (p(366, 500, -0.003), p(352, 535, -0.003), 0.0140, 0.0138),
             (p(360, 428), p(388, 428), 0.0105, 0.0105), (p(414, 462), p(408, 480), 0.0085, 0.0095)], lambda c: 'stipple' if Y(546) < c.y < Y(468) else 'polymer', 0.0016, 5)
    side(k, [(329, 556), (392, 573), (389, 581), (327, 564)], 0.0295, 'rubber_gear', 0.0015)
    # under the barrel: fore-end with long slots
    f0, f1 = 692, 940
    side(k, [(f0, 388), (f1, 388), (f1, 434), (f1 - 5, 439), (f0, 439)], 0.036, g, 0.0015)
    for s in (-1, 1):
        x = s * 0.0195
        for y0, y1 in ((386, 400), (417, 439)):
            k.box((s * 0.0175, Y(y1), Z(f0 + 8)), (s * 0.0215, Y(y0), Z(f1 - 1)), g, 0.0009)
        for a, b in ((f0 + 8, 806), (924, f1 - 1)):
            k.box((s * 0.0175, Y(418), Z(a)), (s * 0.0215, Y(399), Z(b)), g, 0.0009)
        k.box((s * 0.0178, Y(417), Z(806)), (s * 0.0184, Y(400), Z(924)), 'stipple', 0)
        cap(k, (x + s * 0.002, Y(409), Z(770)), (s, 0, 0), 0.0045); cap(k, (x + s * 0.002, Y(409), Z(933)), (s, 0, 0), 0.0028)
    for i in range(9):
        k.box((-0.0125, Y(443), Z(818 + i * 12)), (0.0125, Y(438), Z(824 + i * 12)), 'rubber_gear', 0.0008)
    knurl(k, (0, Y(410), Z(946)), (0, 0, -1), 0.0085, 0.011, 'steel_gear', 18, 0.0008)
    k.mark('rifle', (-0.0235, Y(345), Z(585)), '-x', 0.062, 0.0155, depth=0.004)
    k.mark('rifle2', (-0.0246, Y(352), Z(748)), '-x', 0.05, 0.0125, depth=0.004)

    # damper, left side: brackets on the body, the rod belongs to the barrel
    x = -0.0375; y = Y(411)
    k.lathe((x, y, Z(498)), (0, 0, -1), [(0.0125, 0), (0.0145, 0.0015), (0.0145, 0.012), (0.0158, 0.0135), (0.0158, (664 - 512) * S), (0.0135, (664 - 509) * S), (0.0135, (672 - 498) * S), (0.0075, (674 - 498) * S)], 'steel_gear', 40)
    for i in range(3):
        k.lathe((x, y, Z(520 + i * 5)), (0, 0, -1), [(0.0159, 0), (0.0164, 0.0006), (0.0164, 0.0016), (0.0159, 0.0022)], 'steel_dark_gear', 40, caps=False)
    for a in (530, 640):
        k.lathe((x, y, Z(a - 9)), (0, 0, -1), [(0.0160, 0), (0.0192, 0.0008), (0.0192, 0.0158), (0.0160, 0.0166)], m, 40, caps=False)
        for dy in (1, -1):
            k.box((-0.0205, y + dy * 0.0135 - 0.005, Z(a - 9)), (x + 0.004, y + dy * 0.0135 + 0.005, Z(a + 9)), m, 0.0012); cap(k, (x - 0.001, y + dy * 0.0215, Z(a)), (0, dy, 0), 0.0036)
            k.box((x - 0.007, y + dy * 0.0165, Z(a - 7)), (x + 0.006, y + dy * 0.0212, Z(a + 7)), m, 0.001)
    k.box((x - 0.004, y - 0.005, Z(486)), (-0.019, y + 0.005, Z(502)), m, 0.0015)
    k.mark('hot', (x - 0.0158, y, Z(590)), '-x', 0.03, 0.011, depth=0.006)
    stock(k); scope(k)
    return k.build()


def stock(k):
    g, m = 'cerakote', 'anodized'
    k.lathe((0, Y(361), Z(345)), (0, 0, 1), [(0.0215, 0), (0.0215, 0.004), (0.0195, 0.005), (0.0195, 0.010), (0.0215, 0.011), (0.0215, 0.016), (0.0185, 0.017), (0.0185, 0.03)], 'steel_dark_gear', 36)
    body = [(96, 340), (322, 340), (322, 383), (292, 390), (282, 418), (250, 424), (232, 474), (222, 492), (110, 503), (96, 500)]
    side(k, body, 0.026, g, 0.003)
    for s in (-1, 1):                                                      # skins with windows over the core
        x = s * 0.0145
        side(k, [(112, 345), (318, 345), (318, 379), (286, 386), (276, 414), (246, 419), (214, 419), (214, 372), (160, 372), (160, 419), (142, 419), (142, 388), (112, 388)], 0.0035, g, 0.0008, x)
        side(k, [(112, 448), (226, 448), (218, 486), (116, 497), (112, 494)], 0.0035, g, 0.0008, x)
        cap(k, (s * 0.0158, Y(398), Z(289)), (s, 0, 0), 0.0075); cap(k, (s * 0.0158, Y(361), Z(106)), (s, 0, 0), 0.0045); cap(k, (s * 0.0158, Y(466), Z(119)), (s, 0, 0), 0.0045); cap(k, (s * 0.0158, Y(470), Z(204)), (s, 0, 0), 0.003)
        for a in (172, 200):
            k.box((s * 0.0128, Y(410), Z(a - 4)), (s * 0.0142, Y(376), Z(a + 4)), m, 0.0006)
    knurl(k, (0, Y(415), Z(128)), (0, 1, 0), 0.0155, 0.040 * 0.9, m, 26); knurl(k, (0, Y(435), Z(185)), (0, 1, 0), 0.0165, 0.013, m, 30)
    k.cyl((0, Y(470), Z(128)), (0, Y(385), Z(128)), 0.004, 'steel_gear', seg=14)
    # cheek piece: saddle over the comb
    prof = [(0.0215, -0.030), (0.0228, -0.010), (0.0205, 0.006), (0.0135, 0.0135), (0.0, 0.0155), (-0.0135, 0.0135), (-0.0205, 0.006), (-0.0228, -0.010), (-0.0215, -0.030), (-0.0180, -0.030), (-0.0192, -0.010), (-0.0172, 0.003), (-0.0115, 0.0090), (0, 0.0105), (0.0115, 0.0090), (0.0172, 0.003), (0.0192, -0.010), (0.0180, -0.030)]
    k.prism([(a, b) for a, b in prof], (0, Y(340), Z(124)), (0, Y(340), Z(286)), g, bevel=0.0012)
    for s in (-1, 1):
        side(k, [(160, 360), (214, 360), (212, 404), (206, 409), (168, 409), (162, 404)], 0.003, g, 0.0008, s * 0.0205); cap(k, (s * 0.0218, Y(366), Z(140)), (s, 0, 0), 0.0032); cap(k, (s * 0.0218, Y(366), Z(270)), (s, 0, 0), 0.0032)
    # recoil pad
    side(k, [(86, 340), (100, 340), (100, 503), (88, 504)], 0.036, m, 0.0015)
    side(k, [(62, 338), (88, 338), (88, 505), (64, 505), (55, 498), (57, 420), (54, 350)], 0.038, 'rubber_gear', 0.005)
    for i in range(13):
        y = 352 + i * 11.4
        k.box((-0.0185, Y(y + 4.5), Z(55) + 0.001), (0.0185, Y(y), Z(62)), 'rubber_gear', 0.0012)


def scope(k):
    m = 'scope_black'; ax = (0, 0, -1)
    at = lambda px: (0, SCOPE, Z(px))
    d = lambda a, b: (b - a) * S
    # eyepiece: hollow at the back, with the glass set in
    k.lathe(at(433), (0, 0, 1), [(0.0175, 0), (0.0225, 0.004), (0.0235, 0.012), (0.0235, d(368, 433)), (0.0245, d(367, 433)), (0.0245, d(359, 433)), (0.0232, d(358, 433)), (0.0198, d(358, 433)), (0.0190, d(362, 433)), (0.0182, d(384, 433))], m, 56, caps=False)
    for i in range(3):
        k.lathe(at(402 - i * 7), (0, 0, 1), [(0.0234, 0), (0.0241, 0.0006), (0.0241, 0.0030), (0.0234, 0.0036)], 'rubber_gear', 56, caps=False)
    k.lathe((0, SCOPE, Z(384)), (0, 0, 1), [(0.0184, 0.0), (0.0184, 0.0005), (0.015, 0.0022), (0.009, 0.0034), (0.0001, 0.004)], 'lens', 48, caps=False)
    knurl(k, at(449), ax, 0.0208, d(436, 463), m, 34); k.box((-0.003, SCOPE + 0.0205, Z(440)), (0.003, SCOPE + 0.0285, Z(458)), m, 0.0014)
    k.cyl(at(460), at(645), 0.0170, m, seg=48)
    # saddle and turrets
    k.prism(ellipse(0.0235, 0.0235, 40, 3.2), at(541), at(591), m, bevel=0.003)
    k.lathe((0, SCOPE + 0.02, Z(566)), (0, 1, 0), [(0.0165, 0), (0.0165, 0.006), (0.0150, 0.0075), (0.0150, 0.010)], m, 40)
    knurl(k, (0, SCOPE + 0.0365, Z(566)), (0, 1, 0), 0.0182, 0.0145, m, 34); k.cyl((0, SCOPE + 0.043, Z(566)), (0, SCOPE + 0.0455, Z(566)), 0.0155, m, seg=36, bevel=0.0008); cap(k, (0, SCOPE + 0.0455, Z(566)), (0, 1, 0), 0.0045)
    for s in (-1, 1):
        k.lathe((s * 0.021, SCOPE, Z(566)), (s, 0, 0), [(0.0170, 0), (0.0170, 0.005), (0.0155, 0.0065)], m, 40)
        knurl(k, (s * 0.0335, SCOPE, Z(566)), (s, 0, 0), 0.0165, 0.0125, m, 30); k.cyl((s * 0.039, SCOPE, Z(566)), (s * 0.0412, SCOPE, Z(566)), 0.0142, m, seg=36, bevel=0.0007)
    k.mark('turret', (0, SCOPE + 0.0300, Z(566) + 0.0164), 'z', 0.026, 0.006, depth=0.012)
    k.mark('zoom', (0, SCOPE + 0.0238, Z(420)), 'y', 0.03, 0.0075, turn=0, depth=0.004)
    # bell and objective
    k.lathe(at(640), ax, [(0.0170, 0), (0.0180, 0.004), (0.0325, d(640, 722)), (0.0332, d(640, 728)), (0.0332, d(640, 786)), (0.0342, d(640, 787)), (0.0342, d(640, 793)), (0.0330, d(640, 794)), (0.0298, d(640, 794)), (0.0288, d(640, 788)), (0.0282, d(640, 768))], m, 64, caps=False)
    k.lathe((0, SCOPE, Z(768)), ax, [(0.0285, 0), (0.0285, 0.0004), (0.022, 0.0028), (0.012, 0.0044), (0.0001, 0.005)], 'lens', 56, caps=False)
    # rings
    for a in (504, 628):
        k.lathe(at(a - 14), ax, [(0.0172, 0), (0.0212, 0.0008), (0.0212, 0.0250), (0.0172, 0.0258)], m, 48, caps=False)
        side(k, [(a - 14, 268), (a + 14, 268), (a + 14, 300), (a + 18, 303), (a + 18, 311), (a - 18, 311), (a - 18, 303), (a - 14, 300)], 0.026, m, 0.0015)
        for s in (-1, 1):
            k.box((s * 0.0185, SCOPE - 0.0045, Z(a - 14)), (s * 0.0262, SCOPE + 0.0045, Z(a + 14)), m, 0.0014)
            for q in (-7, 7):
                cap(k, (s * 0.0225, SCOPE + 0.0046, Z(a + q)), (0, 1, 0), 0.0028)
            k.box((s * 0.0105, B + 0.0405, Z(a - 13)), (s * 0.0145, B + 0.0505, Z(a + 13)), m, 0.0012)
        k.bolt((-0.0145, B + 0.046, Z(a)), (-1, 0, 0), 0.0046, 'steel_dark_gear')


def barrel():
    """Origin on the barrel axis at the receiver's face; slides back a little when fired."""
    k = Kit('barrel'); k.grime = 0.35
    m = 'steel_gear'; o = lambda px: (0, B, Z(px)); ax = (0, 0, -1)
    k.cyl(o(780), o(1165), 0.0178, m, seg=40)
    for i in range(10):                                                    # cooling fins
        k.lathe(o(806 + i * 11.6), ax, [(0.0180, 0), (0.0290, 0.0009), (0.0298, 0.0016), (0.0298, 0.0046), (0.0290, 0.0053), (0.0180, 0.0062)], m, 56, caps=False)
    k.lathe(o(922), ax, [(0.0180, 0), (0.0222, 0.001), (0.0222, 0.012), (0.0205, 0.0135), (0.0200, 0.02)], m, 48, caps=False)
    prof = []                                                              # fluted length
    for i in range(72):
        t = 2 * math.pi * i / 72; f = (i % 12) / 12; r = 0.0200 - 0.0046 * max(0, math.sin(math.pi * (f - 0.2) / 0.6)) ** 0.7 * (0.2 < f < 0.8)
        prof.append((r * math.cos(t), r * math.sin(t)))
    k.prism(prof, o(946), o(1128), m)
    for a, b, r0, r1 in ((1122, 1150, 0.0200, 0.0200), (1150, 1158, 0.0200, 0.0178)):
        k.lathe(o(a), ax, [(0.0165, 0), (r0, 0.0035), (r1, (b - a) * S)], m, 48, caps=False)
    k.prism([(0.0235 * math.cos(math.pi / 3 * i), 0.0235 * math.sin(math.pi / 3 * i)) for i in range(6)], o(1157), o(1180), 'steel_dark_gear', bevel=0.0015)
    # brake: two shells joined by slanted baffles, so the ports really go through
    R = 0.0268
    k.lathe(o(1180), ax, [(0.020, 0), (R, 0.004), (R, 0.0165)], m, 48)
    for s in (-1, 1):
        shell = [(-0.0215, 0.0105), (0.0215, 0.0105), (0.0240, 0.0125), (0.0185, 0.0218), (0.009, 0.0268), (-0.009, 0.0268), (-0.0185, 0.0218), (-0.0240, 0.0125)]
        k.prism([(a, b * s) for a, b in shell], o(1197), o(1283), m, bevel=0.0012)
    for c in (1219, 1244, 1268):
        k.convex([(x, B + y, Z(c + (3.5 if y > 0 else -3.5) + e)) for x in (-0.0236, 0.0236) for y in (-0.0135, 0.0135) for e in (-3.6, 3.6)], m, 0.0012)
    k.lathe(o(1280), ax, [(0.0240, 0), (R, 0.002), (R, 0.0080), (R - 0.0025, 0.011), (0.0085, 0.011), (0.0078, 0.0095), (0.0070, 0.0)], m, 48, caps=False)
    k.cyl(o(1270), o(1282), 0.0078, 'bore', seg=20)
    # the damper's rod and the clamp that ties it to the barrel
    x, y = -0.0375, Y(411)
    k.cyl((x, y, Z(640)), (x, y, Z(752)), 0.0058, 'chrome', seg=24)
    k.box((x - 0.0105, y - 0.0105, Z(742)), (x + 0.0105, y + 0.0105, Z(772)), 'anodized', 0.002); k.box((x + 0.004, y - 0.0065, Z(745)), (-0.0235, y + 0.0065, Z(769)), 'anodized', 0.0012)
    k.cyl((x, y, Z(772)), (x, y, Z(782)), 0.0068, 'steel_dark_gear', seg=6); cap(k, (x - 0.0105, y, Z(757)), (-1, 0, 0), 0.0048); cap(k, (x, y + 0.0105, Z(757)), (0, 1, 0), 0.0038)
    return k.build()


def bolt():
    """Origin on the bolt axis; turns about z, then slides back."""
    k = Kit('bolt'); k.grime = 0.2
    m = 'chrome'; r = 0.0098
    prof = []
    for i in range(48):
        f = (i % 8) / 8; q = r - 0.0016 * max(0, math.sin(math.pi * (f - 0.25) / 0.5)) * (0.25 < f < 0.75)
        prof.append(q)
    rows, n = [], 42                                                       # spiral flutes
    for j in range(n + 1):
        z = Z(470) + (Z(640) - Z(470)) * j / n; tw = j / n * 2.4
        e = min(1, j / 2, (n - j) / 2)
        rows.append([((r + (q - r) * e) * math.cos(2 * math.pi * i / 48 + tw), (r + (q - r) * e) * math.sin(2 * math.pi * i / 48 + tw), z) for i, q in [(i % 48, prof[i % 48]) for i in range(49)]])
    k.sheet(rows, m)
    k.lathe((0, 0, Z(640)), (0, 0, -1), [(r, 0), (r, 0.004), (0.0086, 0.005), (0.0086, 0.010), (0.0060, 0.010), (0.0055, 0.004)], 'steel_gear', 32)
    k.cyl((0, 0, Z(404)), (0, 0, Z(472)), 0.0104, 'steel_gear', seg=36)
    k.lathe((0, 0, Z(407)), (0, 0, 1), [(0.0122, 0), (0.0130, 0.001), (0.0130, 0.010), (0.0108, 0.015), (0.0060, 0.0165), (0.0055, 0.0185), (0.0040, 0.0190)], 'steel_dark_gear', 36)
    # handle: root, swept arm, knob
    z = Z(458)
    k.convex([(x, y, z + e) for x, y in ((0.004, -0.0085), (0.004, 0.0085), (0.0265, -0.0035), (0.0265, 0.0062)) for e in (-0.0088, 0.0088)], 'steel_gear', 0.002)
    a, b = V((0.026, 0.0005, z)), V((0.0555, -0.044, z + 0.010))
    k.tube([a - V((0.006, -0.001, 0)), a + V((0.006, -0.004, 0)), a.lerp(b, 0.6), b], 0.0050, 'steel_gear', 18, bend=0.012)
    d = (b - a).normalized()
    knurl(k, b + d * 0.013, d, 0.0098, 0.018, 'steel_dark_gear', 22, 0.0007)
    k.lathe(b - d * 0.003, d, [(0.0052, 0), (0.0090, 0.006)], 'steel_gear', 28, caps=False); k.lathe(b + d * 0.022, d, [(0.0096, 0), (0.0082, 0.0030), (0.0045, 0.0048), (0.0001, 0.0052)], 'steel_dark_gear', 28, caps=False)
    return k.build()


def mag():
    """Origin at the top of the magazine, in the middle of the well."""
    k = Kit('mag'); k.grime = 0.45
    ox, oy = Z(583), Y(462)
    with k.at(y=-oy, z=-ox):
        side(k, [(526, 440), (643, 440), (645, 560), (522, 572)], 0.0255, 'mag_steel', 0.0022)
        for s in (-1, 1):
            for a, b in ((534, 548), (577, 590), (628, 637)):
                side(k, [(a, 474), (b, 473), (b + 1, 550), (a - 2, 556)], 0.0018, 'mag_steel', 0.0006, s * 0.0130)
        side(k, [(518, 566), (648, 553), (649, 562), (519, 577)], 0.0295, 'mag_steel', 0.0015)
        side(k, [(531, 432), (640, 432), (641, 441), (530, 441)], 0.012, 'polymer', 0.001)                 # follower
    return k.build()


def cartridge(name='round'):
    """One .338 round along -z, base at the origin. Also the case that flies out."""
    k = Kit(name); k.grime = 0.15
    case = [(0.0060, 0), (0.0073, 0.0007), (0.0073, 0.0020), (0.0062, 0.0026), (0.0062, 0.0042), (0.0074, 0.0052), (0.0070, 0.0540), (0.0049, 0.0585), (0.0049, 0.0680)]
    k.lathe((0, 0, 0), (0, 0, -1), case, 'brass', 28)
    if name == 'round':
        k.lathe((0, 0, -0.068), (0, 0, -1), [(0.0043, 0), (0.0043, 0.006), (0.0036, 0.016), (0.0022, 0.024), (0.0008, 0.0285), (0.0001, 0.029)], 'copper', 24, caps=False)
    return k.build()


def hands():
    """Each in the pose it spends its time in; client/rifle.js moves them. Wrist at the origin, see gear.hand."""
    k = Kit('hand grip')                                                   # right: round the pistol grip, finger by the trigger
    hand(k, [(0.35, 0.55, 0.35), (0.95, 1.25, 0.75), (1.0, 1.25, 0.75), (1.05, 1.2, 0.7)], [(-0.75, 0.25, -0.75), (-0.80, -0.05, -0.60), (-0.62, -0.15, -0.80)]); k.build()
    k = Kit('hand bolt')                                                   # right: thumb and two fingers on the knob
    hand(k, [(0.75, 1.0, 0.55), (0.85, 1.05, 0.6), (1.0, 1.15, 0.7), (1.1, 1.2, 0.7)], [(-0.70, 0.0, -0.75), (-0.60, -0.25, -0.75), (-0.45, -0.2, -0.85)]); k.build()
    k = Kit('hand cradle')                                                 # left: palm up under the fore-end
    with k.mirror('x'):
        hand(k, [(0.75, 0.75, 0.45), (0.80, 0.78, 0.45), (0.85, 0.78, 0.45), (0.90, 0.75, 0.45)], [(-0.62, 0.62, -0.50), (-0.80, 0.40, -0.45), (-0.90, 0.1, -0.42)], (0.12, 0.03, -0.05, -0.14)); k.build()
    for name, s in (('arm right', 1.0), ('arm left', 5.0)):
        k = Kit(name); k.grime = 0.4; sleeve(k, seed=s); k.build()


def places():
    """Where the moving parts sit, and the points the game needs to know."""
    r = lambda x, y, z: [round(x, 5), round(y, 5), round(z, 5)]
    return {'bolt': r(0, B, 0), 'mag': r(0, Y(462), Z(583)), 'boltFace': r(0, B, Z(648)), 'muzzle': r(0, B, Z(1292)), 'port': r(0.024, B, Z(580)), 'grip': r(0, Y(490), Z(384)), 'fore': r(0, Y(439), Z(830))}


def build():
    chassis(); barrel(); bolt(); mag(); cartridge(); cartridge('case'); hands()
    return {'gear': 0.05, 'at': places()}
