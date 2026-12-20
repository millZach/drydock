"""The pistol everyone carries, after art/pistol/concepts/c.png: a thick graphite slide, a brake built onto the barrel, and
trigger and magazine foot in burnt orange. The line over its sights is y = 0, the rear sight stands at z = 0, muzzle along -z.
client/pistol.js moves the parts; the soldier holds 'pistol far', all of it in one light piece."""
import math

import bpy
from arms import Plan, cap, pillow, soft, within
from kit import Kit

S = 0.0003                                                                 # metres per pixel of the concept picture
SKIN, CORE, TOP = 0.0131, 0.0117, 0.0094                                   # half widths: the slide's side, what lies under its cuts, its flat top
G, D, F, M = 'slide_grey', 'steel_dark_gear', 'frame_grey', 'scope_black'


class Picture(Plan):
    """Pixels of this picture to the pistol's own space. B is the barrel's axis."""
    def __init__(self): self.B = self.Y(220)
    def Z(self, px): return (386 - px) * S
    def Y(self, py): return (159 - py) * S
    def px(self, z): return 386 - z / S
    def py(self, y): return 159 - y / S


P = Picture()
Z, Y, B = P.Z, P.Y, P.B
BOTH = (-1, 1)


def along(k, prof, a, b, mat, bevel=0.0006):
    """A cross-section without hollows (metres across, pixels down) between two pixels along the pistol."""
    k.convex([(x, Y(v), Z(q)) for x, v in prof for q in (a, b)], mat, bevel)


def floor(k, cuts, x, mat):
    """The bottom of each cut as a piece of its own: shading kept in corners that lie under the plate would leave blotches."""
    for c in cuts:
        P.side(k, c, 0.0006, mat, 0, x)


def back(py):
    """The slide's rear end leans forward."""
    return 343 + (260 - py) * 0.22


def slide():
    k = Kit('slide'); k.chip = 0.0016; k.grime = 0.25
    roof = [(-SKIN, 192), (-SKIN, 190), (-TOP, 178), (TOP, 178), (SKIN, 190), (SKIN, 192)]
    k.convex([(x, Y(v), Z(q)) for x, v in roof for q in (back(v), 613)], G, 0.0006)
    k.convex([(s * CORE, Y(v), Z(q)) for s in BOTH for v in (191, 260) for q in (back(v), 613)], G, 0.0005)
    along(k, roof, 722, 950, G); along(k, [(-CORE, 260), (-CORE, 191), (CORE, 191), (CORE, 260)], 722, 950, G)
    # round the port: a floor, the left wall and the left half of the top. What fills it is the barrel
    along(k, [(-CORE, 260), (-CORE, 223), (CORE, 223), (CORE, 260)], 613, 722, G, 0.0002); along(k, [(-CORE, 224), (-CORE, 190), (-0.0080, 190), (-0.0080, 224)], 613, 722, G, 0.0002)
    along(k, [(-SKIN, 192), (-SKIN, 190), (-TOP, 178), (-0.0080, 178), (-0.0080, 192)], 613, 722, G, 0.0004)
    k.box((-0.0079, Y(223), Z(613.5)), (0.0115, Y(222), Z(721.5)), 'bore', 0); k.box((-0.0079, Y(222), Z(613.2)), (0.0110, Y(182), Z(614.2)), D, 0)      # inside, and the face of the breech
    # the sides: plates with the grips and the pocket cut through, so the cuts are real
    grips = [[(b, 254), (b + 12, 254), (b + 28, 198), (b + 16, 198)] for b in [375 + 20.5 * i for i in range(7)] + [814 + 20.5 * i for i in range(4)]]
    pocket = [(540, 229, 3), (722, 229, 5), (737, 206, 4), (800, 206, 5), (789, 246, 5), (784, 251, 3), (537, 251, 3)]
    right = [(345, 259), (359.5, 191), (613, 191), (613, 223, 1), (717, 223, 4), (722, 217, 1), (722, 191), (950, 191), (950, 259)]
    P.side(k, right, 0.0016, G, 0.0005, SKIN - 0.0008, grips + [pocket, [(549, 200), (606, 200), (606, 216), (549, 216)]], r=1.5, lip=0.0005)
    P.side(k, [(345, 259), (359.5, 191), (950, 191), (950, 259)], 0.0016, G, 0.0005, -SKIN + 0.0008, grips + [pocket], r=1.5, lip=0.0005)
    for s in BOTH:
        floor(k, grips + [pocket], s * (CORE + 0.00005), G)
    P.side(k, [(556, 203), (611, 202), (611, 214), (564, 214), (556, 210)], 0.0022, D, 0.0004, SKIN - 0.0012)                 # extractor
    k.box((-0.0080, Y(179), Z(420)), (0.0080, Y(175.6), Z(572)), M, 0.0005)                                                   # cover where a small sight could go
    for q in (436, 556):
        cap(k, (0, Y(175.6), Z(q)), (0, 1, 0), 0.0021, D)
    # what you see when you aim: the rear end, with the cover of the striker and its pin
    rear = lambda x, v, h: (x, Y(v), Z(back(v)) + h)
    k.convex([rear(s * x, v, h) for s in BOTH for x, v in ((0.0062, 199), (0.0074, 204), (0.0074, 246), (0.0062, 251)) for h in (-0.0004, 0.0007)], D, 0.0003)
    k.lathe(rear(0, 231, 0.0004), (0, 0.22, 1), [(0.0024, 0), (0.0024, 0.0008), (0.0019, 0.0011), (0.0015, 0.0011), (0.0013, 0.0005), (0.0001, 0.0005)], G, 24, caps=False)
    # sights: a wide notch, a post, and one bright dot
    P.side(k, [(372, 180), (373, 170), (401, 170), (402, 180)], 0.0178, M, 0.0004)
    for s in BOTH:
        P.side(k, [(373, 173), (376, 159), (397, 159), (402, 173)], 0.0062, M, 0.0004, s * 0.0058)
    P.side(k, [(902, 180), (906, 165), (911, 159), (934, 159), (940, 167), (940, 180)], 0.0036, M, 0.0003)
    k.lathe((0, Y(166.4), Z(905.4)), (0, 0.25, 1), [(0.0014, -0.0004), (0.0014, 0.0003), (0.0010, 0.0005), (0.0001, 0.0005)], 'anod_orange', 20, caps=False)
    return k.build()


def barrel():
    """Hood, barrel and brake. They stay where they are while the slide runs."""
    k = Kit('barrel'); k.chip = 0.0016; k.grime = 0.35
    along(k, [(-0.0077, 221.5), (-0.0077, 178.6), (TOP, 178.6), (SKIN - 0.0008, 190.5), (SKIN - 0.0008, 221.5)], 615, 720, D)
    k.cyl((0, B, Z(690)), (0, B, Z(1001)), 0.0070, D, seg=32)
    slot = [(1003, 238, 4), (1008, 248, 4), (1016, 246, 4), (1031, 214, 4), (1029, 204, 4), (1019, 205, 4)]; pocket = [(966, 204, 4), (1006, 204, 4), (994, 246, 4), (967, 246, 4), (963, 239, 3)]
    P.side(k, [(953, 262), (953, 181), (956, 178), (988, 178), (992, 187), (1003, 187), (1007, 178), (1012, 178), (1015, 187), (1023, 187), (1026, 178), (1031, 178), (1034, 187), (1040, 187), (1043, 178), (1047, 182), (1047, 254), (1040, 262)], TOP * 2, G, 0.0005, holes=[slot], r=1)
    side = [(953, 262), (953, 190), (1047, 190), (1047, 254), (1040, 262)]
    for s in BOTH:
        P.side(k, side, 0.0027, G, 0.0003, s * (TOP + 0.00125), [slot]); P.side(k, side, 0.0014, G, 0.0006, s * (SKIN - 0.0007), [slot, pocket], lip=0.0006); floor(k, [pocket], s * (SKIN - 0.0013), G)
        for a, b in ((953, 989), (1006, 1013), (1025, 1032), (1042, 1046.5)):                                                # the sloped shoulder between the ports on top
            k.convex([(s * x, Y(v), Z(q)) for q in (a, b) for x, v in ((TOP - 0.0012, 178.6), (TOP, 178.6), (TOP - 0.0012, 191), (SKIN - 0.0002, 191))], G, 0)
    k.lathe((0, B, Z(1044)), (0, 0, -1), [(0.0086, 0), (0.0086, 0.0016), (0.0074, 0.0026), (0.0054, 0.0026), (0.0048, 0.0012)], D, 36, caps=False); k.cyl((0, B, Z(1040)), (0, B, Z(1048)), 0.0048, 'bore', seg=24)
    return k.build()


def frame():
    k = Kit('frame'); k.chip = 0.0016; k.grime = 0.4
    P.side(k, [(340, 261), (1041, 261, 3), (1047, 268, 2), (1047, 291), (806, 291), (796, 324), (590, 331), (572, 352), (560, 385), (400, 380), (386, 350, 10), (372, 323, 10), (352, 309, 8), (325, 305, 4), (303, 298, 3), (300, 291, 2), (322, 286, 8), (336, 274, 6)], 0.0250, F, 0.0012, r=1)
    along(k, [(-0.0125, 290), (-0.0125, 294), (-0.0098, 314), (0.0098, 314), (0.0125, 294), (0.0125, 290)], 806, 1043, F, 0.0008)
    k.convex([(s * x, Y(v), Z(q)) for s in BOTH for x, v, q in ((0.0098, 290, 808), (0.0098, 290, 780), (0.0098, 325, 796), (0.0098, 325, 808), (0.0078, 327, 798))], F, 0.0005)
    along(k, [(-0.0076, 312), (-0.0076, 320), (0.0076, 320), (0.0076, 312)], 803, 1036, F, 0.0003)                            # rail under the front
    for a, b in ((803, 875), (893, 908), (925, 940), (957, 972), (990, 1035)):
        along(k, [(-0.0096, 317), (-0.0096, 321), (-0.0080, 327), (0.0080, 327), (0.0096, 321), (0.0096, 317)], a, b, F, 0.0005)
    # sides: a plate with a panel and the slot of the takedown lever in it
    for s in BOTH:
        P.side(k, [(466, 264, 2), (803, 264, 2), (796, 302, 4), (788, 318, 5), (612, 321, 4), (590, 323, 4), (466, 306, 6)], 0.0010, F, 0.0004, s * 0.0128, [[(717, 271, 3), (790, 271, 3), (783, 296, 3), (711, 296, 3)], [(677, 274, 3), (694, 274, 3), (689, 306, 3), (671, 306, 3)]], r=2, lip=0.0005); floor(k, [[(717, 271), (790, 271), (783, 296), (711, 296)], [(677, 274), (694, 274), (689, 306), (671, 306)]], s * 0.0124, F)
        P.side(k, [(680, 279), (690, 279), (685, 301), (676, 301)], 0.0012, D, 0.0004, s * 0.0130, r=2)
        for a, b, r in ((356, 277, 0.0016), (617, 275, 0.0016), (629, 301, 0.0023), (734, 308, 0.0019)):
            cap(k, (s * (0.0125 if a < 400 else 0.0133), Y(b), Z(a)), (s, 0, 0), r, D)
        # slide stop: a crescent that swells under the thumb; and the ribbed catch ahead of it
        P.side(k, [(389, 285, 4), (399, 268, 10), (424, 259, 10), (452, 261, 3), (458, 266, 3), (436, 272, 8), (417, 287, 8), (401, 293, 5)], 0.0030, D, 0.0009, s * 0.0137, r=3)
        P.side(k, [(484, 263), (553, 263), (546, 291), (491, 291)], 0.0012, F, 0.0004, s * 0.0135, r=4); P.side(k, [(501, 262), (539, 262), (537, 285), (503, 285)], 0.0026, D, 0.0006, s * 0.0140, r=3)
        for i in range(4):
            k.box((s * 0.0150, Y(266.5 + i * 4.6), Z(505)), (s * 0.0157, Y(268.7 + i * 4.6), Z(535)), D, 0.0003)
        P.side(k, [(508, 384), (520, 379), (545, 379), (553, 387), (553, 400), (542, 411), (520, 411), (508, 402)], 0.0026, D, 0.0007, s * 0.0146, r=2)                          # magazine catch
        cap(k, (s * 0.0137, Y(368), Z(401)), (s, 0, 0), 0.0018, D); cap(k, (s * 0.0139, Y(597), Z(324)), (s, 0, 0), 0.0017, D)
    # guard and trigger
    P.side(k, [(560, 326), (797, 326, 3), (777, 332, 10), (762, 348, 10), (754, 402, 4), (754, 420, 4), (744, 431, 4), (602, 430, 10), (575, 418, 10), (556, 404)], 0.0128, F, 0.0012, holes=[[(573, 360, 10), (592, 331, 8), (733, 331, 6), (742, 345, 8), (742, 396, 4), (729, 416, 6), (620, 416, 12), (592, 405, 12), (573, 382, 8)]], lip=0.0014)
    for i in range(9):
        b = 346 + i * 6.2; k.box((-0.0045, Y(b + 2.4), Z(762.5 - (b - 346) * 0.14)), (0.0045, Y(b), Z(757 - (b - 346) * 0.14)), F, 0.0003)
    P.side(k, [(582, 330), (637, 330), (634, 358, 6), (640, 385, 8), (645, 408, 2), (636, 411, 2), (622, 395, 10), (606, 372, 10), (592, 354, 6)], 0.0082, 'anod_orange', 0.0010, r=2)
    P.side(k, [(628, 340), (638, 345), (640, 372, 6), (655, 398, 2), (645, 403, 2), (630, 375, 6)], 0.0034, 'polymer', 0.0006, r=2)
    for s in BOTH:
        cap(k, (s * 0.0041, Y(344), Z(615)), (s, 0, 0), 0.0014, D); cap(k, (s * 0.0041, Y(366), Z(620)), (s, 0, 0), 0.0014, D)
    grip(k)
    return k.build()


def grip(k):
    """One sculpted piece: rough panels on the flanks, the back and the front strap, and a hollow where the finger lies along the frame."""
    out = [(346, 296), (372, 323, 10), (384, 345, 10), (388, 374, 12), (378, 398, 14), (352, 455, 30), (331, 520, 30), (306, 588, 8), (299, 604, 4), (301, 613, 3), (322, 626, 4), (350, 627, 2), (356, 613, 3), (471, 610, 3), (478, 623, 3), (489, 624, 3), (496, 616, 3), (495, 600, 8), (500, 585, 20), (513, 540, 30), (527, 480, 20), (531, 452, 12), (545, 426, 14), (565, 412, 8), (575, 390, 8), (572, 330), (560, 296)]
    panel = within(soft([(407, 386, 6), (420, 382, 6), (488, 395, 8), (503, 406, 8), (502, 430, 12), (456, 590, 8), (446, 598, 5), (342, 588, 5), (337, 578, 5), (398, 400, 14)]))
    strap = [within(q) for q in ([(372, 391), (386, 393), (386, 410), (352, 478), (318, 586), (296, 584), (320, 520), (344, 455)], [(508, 474), (534, 472), (520, 545), (502, 592), (478, 592), (492, 545)])]
    hollow = within(soft([(446, 322, 8), (556, 322, 8), (568, 345, 8), (556, 372, 10), (470, 360, 10), (440, 342, 6)]))
    edge = lambda d: -0.0007 * math.exp(-(d / 2.6) ** 2)
    relief = lambda a, b: edge(panel(a, b)) + sum(edge(f(a, b)) * 0.8 for f in strap) - 0.0020 * max(0.0, min(1.0, hollow(a, b) / 12))
    mat = lambda a, b: 'stipple' if panel(a, b) > 1 or any(f(a, b) > 1 for f in strap) else F
    pillow(k, P, soft(out), [], lambda a, b: 0.0146 - 0.0012 * max(0, min(1, (340 - b) / 40)), 0.0118, mat, relief, p=2.5, step=0.0012)
    P.side(k, [(305, 596, 4), (302, 612, 3), (322, 626, 4), (350, 627, 2), (356, 613, 3), (471, 610, 3), (478, 623, 3), (489, 624, 3), (495, 616, 3), (496, 598)], 0.0276, F, 0.0022)      # flared mouth of the well


def mag():
    """In its place; it leaves along the grip."""
    k = Kit('mag'); k.chip = 0.0016; k.grime = 0.4
    P.side(k, [(425, 330), (527, 330), (478, 630), (348, 630)], 0.0205, 'mag_steel', 0.0012, r=3)
    for i in range(4):
        b = 400 + i * 48; a = 478 - (b - 400) * 0.17
        k.cyl((-0.01035, Y(b), Z(a)), (0.01035, Y(b), Z(a)), 0.0016, 'bore', seg=14)
    P.side(k, [(338, 629, 3), (488, 629, 3), (494, 636, 3), (493, 650, 4), (484, 656, 3), (340, 656, 3), (334, 650, 3), (334, 636, 3)], 0.0292, 'anod_orange', 0.0016, r=2)
    k.box((-0.0148, Y(644.5), Z(336)), (0.0148, Y(643), Z(491)), 'bore', 0)
    with k.at(y=Y(322), z=Z(436), rx=-0.10):
        shell(k); k.lathe((0, 0, -0.0190), (0, 0, -1), [(0.0044, 0), (0.0043, 0.004), (0.0034, 0.008), (0.0014, 0.0105), (0.0001, 0.0108)], 'copper', 20, caps=False)
    return k.build()


def shell(k):
    k.lathe((0, 0, 0), (0, 0, -1), [(0.0040, 0), (0.0049, 0.0006), (0.0049, 0.0014), (0.0042, 0.0018), (0.0042, 0.0028), (0.0049, 0.0036), (0.0048, 0.0190), (0.0043, 0.0190), (0.0041, 0.0100)], 'brass', 24, caps=False)
    k.lathe((0, 0, -0.0004), (0, 0, 1), [(0.0040, 0), (0.0021, 0.0001), (0.0018, 0.0003), (0.0001, 0.0003)], 'copper', 20, caps=False)


def parts():
    return [slide(), barrel(), frame(), mag()]


def build():
    far = []
    for o in parts():                                                      # and once more, light and in one piece
        c = o.copy(); c.data = o.data.copy(); c['marks'] = '[]'; bpy.context.scene.collection.objects.link(c); c.modifiers.clear(); far.append(c)
    bpy.ops.object.select_all(action='DESELECT')
    for o in far:
        o.select_set(True)
    ob = bpy.context.view_layer.objects.active = far[0]; bpy.ops.object.join(); ob.name = 'pistol far'; ob.data.calc_loop_triangles()
    d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, 2600 / len(ob.data.loop_triangles)); bpy.ops.object.modifier_apply(modifier='d')
    ob.data.set_sharp_from_angle(angle=math.radians(40)); w = ob.modifiers.new('weighted', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    k = Kit('case'); k.chip = 0.0016; k.grime = 0.15; shell(k); k.build()
    r = lambda x, y, z: [round(v, 5) for v in (x, y, z)]
    return {'gear': 0.028, 'at': {'muzzle': r(0, B, Z(1052)), 'port': r(0.0115, Y(196), Z(668)), 'grip': r(0, Y(436), Z(452)), 'fore': r(0, Y(650), Z(405)), 'support': r(0, Y(470), Z(470)), 'magGrip': r(0, Y(648), Z(412)), 'rear': r(0, Y(225), Z(352))}}
