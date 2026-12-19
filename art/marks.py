"""Draws every painted or printed mark in the dock into one picture: public/textures/marks.webp, plus art/build/marks.json
saying where each one is. All names and companies are invented.

    python art/marks.py
"""
import json
import math
import pathlib
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ART = pathlib.Path(__file__).resolve().parent
W, H, PAD = 4096, 4096, 8
FONTS = pathlib.Path('C:/Windows/Fonts')
WHITE, YELLOW, BLACK, RED, BLUE = (214, 212, 203), (206, 152, 24), (26, 27, 28), (168, 38, 28), (28, 72, 124)
rng = random.Random(4)
cells, sheet = {}, Image.new('RGBA', (W, H), (128, 128, 128, 0))
cursor = [PAD, PAD, 0]


def font(size, kind='bold'):
    return ImageFont.truetype(str(FONTS / {'bold': 'ARIALNB.TTF', 'wide': 'ariblk.ttf', 'plain': 'arialbd.ttf', 'mono': 'consolab.ttf'}[kind]), size)


def place(name, im, scale=0.66):
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    w, h = im.size
    if cursor[0] + w + PAD > W:
        cursor[0], cursor[1], cursor[2] = PAD, cursor[1] + cursor[2] + PAD, 0
    assert cursor[1] + h + PAD <= H, f'no room for {name}'
    # bleed the colour outward so the edges do not pick up grey when the picture is shrunk
    rgb = np.asarray(im.convert('RGB'), np.float32); a = np.asarray(im.getchannel('A'), np.float32) / 255
    if 0 < a.mean() < 1:
        im = Image.fromarray(np.dstack([np.where(a[..., None] > 0.02, rgb, (rgb * a[..., None]).sum((0, 1)) / a.sum()), a * 255]).astype(np.uint8), 'RGBA')
    sheet.paste(im, (cursor[0], cursor[1]))
    cells[name] = [cursor[0] / W, cursor[1] / H, (cursor[0] + w) / W, (cursor[1] + h) / H, round(w / h, 4)]
    cursor[0] += w + PAD; cursor[2] = max(cursor[2], h)


def text(s, size, color=WHITE, kind='bold', stencil=False, gap=0, width=None):
    f = font(size, kind)
    spread = [f.getlength(c) + gap for c in s]
    w, (_, top, _, bottom) = int(sum(spread)) + 8, f.getbbox('H0')
    im = Image.new('L', (w, bottom - top + 8), 0); d = ImageDraw.Draw(im); x = 4
    for c, adv in zip(s, spread):
        d.text((x, 4 - top), c, 255, font=f); x += adv
    if stencil:
        x = 4
        for c, adv in zip(s, spread):
            if c in 'ABDOPQR046890':
                d.rectangle([x + adv * 0.44 - size * 0.028, 0, x + adv * 0.44 + size * 0.028, im.height], fill=0)
            x += adv
    out = Image.new('RGBA', im.size, color + (0,)); out.putalpha(im)
    return out if width is None else out.resize((width, round(out.height * width / out.width)), Image.LANCZOS)


def stack(parts, gap=10, align=0.0):
    w, h = max(p.width for p in parts), sum(p.height for p in parts) + gap * (len(parts) - 1)
    im, y = Image.new('RGBA', (w, h), (0, 0, 0, 0)), 0
    for p in parts:
        im.paste(p, (round((w - p.width) * align), y)); y += p.height + gap
    return im


def noise(w, h, cells_=6, octaves=5):
    r = np.random.default_rng(rng.randrange(1 << 30)); out = np.zeros((h, w)); amp = 1.0
    for o in range(octaves):
        n = cells_ * 2 ** o
        g = Image.fromarray((r.random((max(2, round(n * h / w)) + 1, n + 1)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += np.asarray(g, np.float32) / 255 * amp; amp *= 0.55
    return (out - out.min()) / np.ptp(out)


def sign(lines, w, h, ground, ink, band=None, mark=None):
    im = Image.new('RGBA', (w, h), ground + (255,)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([8, 8, w - 9, h - 9], 14, outline=ink + (255,), width=6)
    y = 26
    if band:
        d.rectangle([14, 14, w - 15, h * 0.34], fill=band[0] + (255,)); t = text(band[1], int(h * 0.22), band[2], 'plain')
        t = t if t.width < w - 50 else t.resize((w - 50, t.height)); im.paste(t, ((w - t.width) // 2, int(h * 0.34 + 14 - t.height) // 2), t); y = int(h * 0.4)
    if mark:
        s = int(h * 0.42); c = (w // 2, y + s // 2)
        if mark == 'bolt':
            d.polygon([(c[0], c[1] - s // 2), (c[0] + s * 0.58, c[1] + s // 2), (c[0] - s * 0.58, c[1] + s // 2)], fill=YELLOW + (255,), outline=BLACK + (255,), width=8)
            b = [(0.05, -0.2), (-0.13, 0.12), (0.0, 0.12), (-0.05, 0.38), (0.15, 0.04), (0.02, 0.04), (0.12, -0.2)]
            d.polygon([(c[0] + x * s, c[1] + v * s) for x, v in b], fill=BLACK + (255,))
        y += s + 8
    left = h - y - 20; size = int(left / len(lines) * 0.86)
    for s in lines:
        t = text(s, size, ink, 'plain')
        if t.width > w - 50:
            t = t.resize((w - 50, round(t.height * (w - 50) / t.width)), Image.LANCZOS)
        im.paste(t, ((w - t.width) // 2, y), t); y += int(left / len(lines))
    return im


def main():
    # the dock
    place('dock4', text('DOCK 4', 420, WHITE, 'wide', True, 10))
    for i in range(1, 13):
        place(f'bay{i}', text(f'{i:02d}', 260, YELLOW, 'wide', True, 6))
    stripes = Image.new('RGBA', (1024, 128), YELLOW + (255,)); d = ImageDraw.Draw(stripes)
    for x in range(-128, 1024, 256):
        d.polygon([(x, 128), (x + 128, 0), (x + 256, 0), (x + 128, 128)], fill=BLACK + (255,))
    place('hazard', stripes)
    place('line', Image.new('RGBA', (512, 48), YELLOW + (255,)))
    place('whiteline', Image.new('RGBA', (512, 48), WHITE + (255,)))
    place('keepclear', stack([text('KEEP', 170, YELLOW, 'wide', True, 8), text('CLEAR', 170, YELLOW, 'wide', True, 8)], 24, 0.5))
    arrow = Image.new('RGBA', (320, 320), WHITE + (0,)); ImageDraw.Draw(arrow).polygon([(160, 0), (320, 170), (215, 170), (215, 320), (105, 320), (105, 170), (0, 170)], fill=WHITE + (255,))
    place('arrow', arrow)
    ImageDraw.Draw(box := Image.new('RGBA', (512, 512), YELLOW + (0,))).rectangle([10, 10, 501, 501], outline=YELLOW + (255,), width=26)
    place('square', box)

    # the ship
    place('ship', text('HALDIS', 300, WHITE, 'wide', False, 34))
    place('port', text('TROMVIK', 120, WHITE, 'wide', False, 20))
    marks = Image.new('RGBA', (150, 1640), WHITE + (0,))
    for i, n in enumerate(range(44, 12, -4)):
        t = text(str(n), 118, WHITE, 'plain'); marks.paste(t, (4, i * 205), t)
        ImageDraw.Draw(marks).rectangle([4, i * 205 + 148, 70, i * 205 + 158], fill=WHITE + (255,))
    place('draft', marks)
    circle = Image.new('RGBA', (460, 300), WHITE + (0,)); d = ImageDraw.Draw(circle)
    d.ellipse([90, 10, 370, 290], outline=WHITE + (255,), width=24); d.rectangle([0, 138, 460, 162], fill=WHITE + (255,))
    place('plimsoll', circle)
    for i, s in enumerate(['BLK 07 P', 'BLK 08 S', 'FR 42', 'FR 43', 'TOP', 'UT OK 14/3', '12 mm', 'NO CUT']):
        place(f'chalk{i}', text(s, 110, (222, 220, 208) if i % 3 else (214, 186, 40), 'mono'))
    cross = Image.new('RGBA', (200, 200), WHITE + (0,)); d = ImageDraw.Draw(cross)
    d.line([100, 0, 100, 200], fill=WHITE + (255,), width=9); d.line([0, 100, 200, 100], fill=WHITE + (255,), width=9); d.ellipse([48, 48, 152, 152], outline=WHITE + (255,), width=9)
    place('cross', cross)

    # crane
    place('cap', text('SWL 40 t', 230, BLACK, 'wide', False, 6))
    place('crane2', text('CRANE 2', 230, BLACK, 'wide', False, 8))

    # containers: one livery each, and a code block for the doors
    place('nordhav', text('NORDHAV', 340, WHITE, 'wide', False, 14))
    place('tasman', stack([text('TASMAN', 270, WHITE, 'wide', False, 8), text('OCEAN FREIGHT', 92, WHITE, 'plain', False, 16)], 14, 0.5))
    place('ostra', text('ostra', 360, WHITE, 'wide', False, -6))
    k = text('KESTREL LINE', 220, WHITE, 'bold', False, 6); bar = Image.new('RGBA', (k.width, 34), YELLOW + (255,)); place('kestrel', stack([k, bar], 18))
    place('meridian', stack([text('MERIDIAN', 250, (24, 58, 92), 'wide', False, 4), text('SHIPPING', 110, (24, 58, 92), 'plain', False, 60)], 10, 0.5))
    for i, (own, num, chk) in enumerate([('NHVU', '418 226', 7), ('TOFU', '730 951', 2), ('OSTU', '205 644', 9), ('KSLU', '881 037', 4), ('MRDU', '562 190', 1), ('NHVU', '309 775', 5)]):
        a = text(f'{own} {num}', 120, WHITE, 'plain'); b = text(str(chk), 108, WHITE, 'plain')
        row = Image.new('RGBA', (a.width + b.width + 70, 128), WHITE + (0,)); row.paste(a, (0, 18)); row.paste(b, (a.width + 36, 20))
        ImageDraw.Draw(row).rectangle([a.width + 20, 4, row.width - 14, 124], outline=WHITE + (255,), width=7)
        rest = [text(s, 46, WHITE, 'plain') for s in ('22G1', 'MAX. GROSS   30 480 KG', '                     67 200 LB', 'TARE               2 230 KG', 'NET               28 250 KG', 'CU. CAP.        33.2 CU.M')]
        place(f'code{i}', row); place(f'weights{i}', stack(rest, 16)) if i < 2 else None
    plate = Image.new('RGBA', (220, 150), (150, 152, 150, 255)); d = ImageDraw.Draw(plate)
    for y in range(18, 136, 14):
        d.line([14, y, rng.randint(120, 204), y], fill=(50, 52, 54, 255), width=4)
    place('csc', plate)

    # on the rifle: rollmarks, the warning on the damper, the numbers on the scope
    PALE = (196, 198, 188)
    place('rifle', stack([text('TERN 338', 120, PALE, 'plain', False, 10), text('KVITBERG ARMS  TROMVIK', 44, PALE, 'plain', False, 6)], 12))
    place('rifle2', stack([text('CAL 8.6x70', 70, PALE, 'mono'), text('No 00417', 70, PALE, 'mono')], 8))
    place('hot', stack([text('OIL 14 ml', 62, (30, 30, 30), 'plain'), text('DO NOT OPEN', 62, (150, 40, 26), 'plain')], 8))
    dial = Image.new('RGBA', (560, 128), PALE + (0,)); d = ImageDraw.Draw(dial)
    for i in range(29):
        d.rectangle([i * 20 + 2, 0, i * 20 + 6, 56 if i % 5 == 0 else 30], fill=PALE + (255,))
    for i in range(6):
        t = text(str(i + 4), 60, PALE, 'plain'); dial.paste(t, (min(520, i * 100 + 2), 70), t)
    place('turret', dial)
    place('zoom', text('4   5   6   7   8 x', 70, PALE, 'plain'))

    # signs
    place('s_hat', sign(['HARD HATS', 'MUST BE WORN'], 420, 300, BLUE, WHITE))
    place('s_load', sign(['OVERHEAD', 'LOADS'], 420, 300, (222, 220, 212), BLACK, (RED, 'DANGER', WHITE)))
    place('s_volt', sign(['400 V'], 260, 300, (222, 220, 212), BLACK, mark='bolt'))
    place('s_edge', sign(['UNPROTECTED', 'EDGE'], 420, 300, YELLOW, BLACK))
    place('s_office', sign(['SITE OFFICE', 'REPORT HERE'], 520, 260, (24, 78, 52), WHITE))
    place('s_fire', sign(['FIRE POINT'], 420, 180, RED, WHITE))

    # wear and dirt
    def blot(name, w, h, color, level=0.5, soft=0.16, squash=1.0, top=0.85):
        y, x = np.mgrid[0:h, 0:w]; r = np.hypot((x / w - 0.5) * 2, (y / h - 0.5) * 2 * squash)
        a = np.clip((noise(w, h) * 0.75 + (1 - r) * 0.75 - level) / soft, 0, 1) * np.clip((1 - r) * 6, 0, 1) * top
        im = Image.new('RGBA', (w, h), color + (0,)); im.putalpha(Image.fromarray((a * 255).astype(np.uint8))); place(name, im)
    for i in range(3):
        blot(f'oil{i}', 420, 420, (20, 18, 16), 0.62, 0.3)
    blot('overspray', 512, 360, (122, 42, 30), 0.5, 0.5, 1.0, 0.8)
    blot('overspray2', 512, 360, (60, 74, 84), 0.5, 0.5, 1.0, 0.8)
    blot('patch', 420, 420, (186, 180, 168), 0.6, 0.08, 1.0, 0.75)
    for i in range(3):
        w, h = 200, 640; n = noise(w, h, 9, 4); x = np.linspace(-1, 1, w)[None]; y = np.linspace(0, 1, h)[:, None]
        streak = np.asarray(Image.fromarray((noise(w, 8, 24, 2) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255
        a = np.clip(1 - np.abs(x) * (1.1 + y * 0.6), 0, 1) * (1 - y) ** 1.2 * np.clip(streak * 1.9 - 0.45 + n * 0.3, 0, 1) * np.clip(y * 30, 0, 1)
        im = Image.new('RGBA', (w, h), (98, 48, 22, 0)); im.putalpha(Image.fromarray((np.clip(a * 1.2, 0, 0.9) * 255).astype(np.uint8))); place(f'run{i}', im)
    for i in range(2):
        w, h = 1400, 190; y, x = np.mgrid[0:h, 0:w]; bend = math.pi * x / w
        c = h * 0.5 + np.sin(bend) * h * (0.16 if i else -0.18); tread = (np.abs(y - c) < 34) * (0.55 + 0.45 * (np.sin(y * 0.55) > -0.2))
        a = tread * np.clip(noise(w, h, 14, 4) * 2.2 - 0.6, 0, 1) * np.sin(math.pi * x / w) ** 0.6 * 0.6
        im = Image.new('RGBA', (w, h), (22, 22, 22, 0)); im.putalpha(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))); place(f'skid{i}', im)

    used = cursor[1] + cursor[2] + PAD
    h = next(v for v in (1024, 2048, 3072, 4096) if v >= used)
    for c in cells.values():
        c[1] *= H / h; c[3] *= H / h
    out = ART.parent / 'public' / 'textures' / 'marks.webp'; out.parent.mkdir(parents=True, exist_ok=True)
    sheet.crop((0, 0, W, h)).save(out, quality=86, method=6, exact=True)
    (ART / 'build').mkdir(exist_ok=True); (ART / 'build' / 'marks.json').write_text(json.dumps(cells, indent=0))
    back = Image.new('RGBA', (W, h), (96, 110, 112, 255)); back.alpha_composite(sheet.crop((0, 0, W, h))); back.convert('RGB').resize((1600, 1600 * h // W)).save(ART / 'build' / 'marks.png')
    print(f'{len(cells)} marks, {W}x{h}, {out.stat().st_size / 1e6:.1f} MB')


main()
