# Generates the app icons (PWA + Android launcher + notification icon) from code. Run: python3 scripts/make_icons.py
from PIL import Image, ImageDraw, ImageFont
import os, sys
FONT = '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf'
NAVY, GOLD, PAPER = (31, 78, 140), (214, 170, 82), (250, 247, 240)

def draw(size, maskable=False, bg=True):
    s = size
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg:
        if maskable: d.rectangle([0, 0, s, s], fill=NAVY)
        else: d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * .22), fill=NAVY)
    pad = s * (0.25 if maskable else 0.18)
    x0, y0, x1, y1 = pad, pad + s * .04, s - pad, s - pad + s * .02
    d.rounded_rectangle([x0, y0, x1, y1], radius=int(s * .06), fill=PAPER)
    d.rounded_rectangle([x0, y0, x1, y0 + (y1 - y0) * .26], radius=int(s * .06), fill=GOLD)
    d.rectangle([x0, y0 + (y1 - y0) * .16, x1, y0 + (y1 - y0) * .26], fill=GOLD)
    for fx in (.3, .7):
        cx = x0 + (x1 - x0) * fx
        d.rounded_rectangle([cx - s * .022, y0 - s * .05, cx + s * .022, y0 + s * .06], radius=int(s * .02), fill=PAPER if bg else NAVY)
    # Star of David outline in the page
    import math
    cx, cy, r = (x0 + x1) / 2, y0 + (y1 - y0) * .62, (x1 - x0) * .27
    for rot in (90, 270):
        pts = [(cx + r * math.cos(math.radians(rot + k * 120)), cy - r * math.sin(math.radians(rot + k * 120))) for k in range(3)]
        d.polygon(pts, outline=NAVY, width=max(2, int(s * .028)))
    return im

out = sys.argv[1] if len(sys.argv) > 1 else '.'
os.makedirs(f'{out}/public/icons', exist_ok=True)
draw(192).save(f'{out}/public/icons/icon-192.png')
draw(512).save(f'{out}/public/icons/icon-512.png')
draw(512, maskable=True).save(f'{out}/public/icons/icon-maskable-512.png')
# Android launcher icons (legacy + adaptive foreground) and a white status-bar icon
dens = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
res = f'{out}/android-res'
for k, px in dens.items():
    p = f'{res}/mipmap-{k}'; os.makedirs(p, exist_ok=True)
    draw(px).save(f'{p}/ic_launcher.png'); draw(px).save(f'{p}/ic_launcher_round.png')
    fg = Image.new('RGBA', (int(px * 2.25), int(px * 2.25)), (0, 0, 0, 0))
    inner = draw(int(px * 1.5), maskable=True, bg=False)
    fg.paste(inner, ((fg.width - inner.width) // 2, (fg.height - inner.height) // 2), inner)
    fg.save(f'{p}/ic_launcher_foreground.png')
    n = {'mdpi': 24, 'hdpi': 36, 'xhdpi': 48, 'xxhdpi': 72, 'xxxhdpi': 96}[k]
    q = f'{res}/drawable-{k}'; os.makedirs(q, exist_ok=True)
    ic = draw(n, maskable=True, bg=False)
    alpha = ic.split()[3]
    white = Image.new('RGBA', ic.size, (255, 255, 255, 0)); white.putalpha(alpha)
    white.save(f'{q}/ic_stat_notify.png')
print('icons done')
