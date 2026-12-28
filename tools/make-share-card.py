#!/usr/bin/env python3
"""Draws register/card.jpg, the picture Facebook and other sites show when a
workshop's registration link is shared (S12-P3, |Q1142, |Q1145): HABO's
emblem with words beside it. The same card serves every workshop, so it
changes only when this is run again with new words and the site is
published.

  python3 tools/make-share-card.py EMBLEM.png [TITLE] [BUTTON]

EMBLEM.png is "Help a Brother Out Foundation Emblem.png" from HABO's Drive."""
import os
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
emblem_path = sys.argv[1]
title = sys.argv[2] if len(sys.argv) > 2 else 'Bale Gardening Workshop'
button = sys.argv[3] if len(sys.argv) > 3 else 'Register here'
W, H = 1200, 630

FONTS = '/usr/share/fonts/opentype/inter/'
def font(name, size):
    return ImageFont.truetype(os.path.join(FONTS, name), size)

# A deep green, a little lighter toward the bottom.
card = Image.new('RGB', (W, H))
top, bottom = (11, 61, 32), (22, 101, 52)
draw = ImageDraw.Draw(card)
for y in range(H):
    t = y / (H - 1)
    draw.line([(0, y), (W, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))

# The emblem on the left, with a soft shadow under it.
size = 500
emblem = Image.open(emblem_path).convert('RGBA').resize((size, size), Image.LANCZOS)
x, y = 50, (H - size) // 2
shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
shadow.paste((0, 0, 0, 110), (x + 8, y + 14, x + size + 8, y + size + 14), emblem.split()[3])
card.paste(shadow.filter(ImageFilter.GaussianBlur(14)), (0, 0), shadow.filter(ImageFilter.GaussianBlur(14)))
card.paste(emblem, (x, y), emblem)

# The words on the right: the title over two lines if it needs them, then the button.
left, right = 590, W - 50
def wrap(f):
    lines = []
    for w in title.split():
        trial = (lines[-1] + ' ' + w) if lines else w
        if lines and draw.textlength(trial, font=f) <= right - left:
            lines[-1] = trial
        else:
            lines.append(w)
    return lines
# The biggest size that keeps the title to two lines.
for pt in range(84, 40, -2):
    big = font('InterDisplay-Bold.otf', pt)
    lines = wrap(big)
    if len(lines) <= 2 and all(draw.textlength(l, font=big) <= right - left for l in lines):
        break
line_h = round(pt * 1.13)
block = len(lines) * line_h + 40 + 96 + 36 + 70
ty = (H - block) // 2
for i, line in enumerate(lines):
    draw.text((left, ty + i * line_h), line, font=big, fill=(255, 255, 255))
by = ty + len(lines) * line_h + 40
btn_font = font('Inter-Bold.otf', 44)
bw = draw.textlength(button, font=btn_font) + 80
draw.rounded_rectangle([left, by, left + bw, by + 96], radius=48, fill=(245, 183, 0))
draw.text((left + 40, by + 48), button, font=btn_font, fill=(11, 61, 32), anchor='lm')
small = font('Inter-Medium.otf', 28) if os.path.exists(FONTS + 'Inter-Medium.otf') else font('Inter-Bold.otf', 28)
draw.text((left, by + 96 + 36), 'Help A Brother Out Foundation', font=small, fill=(187, 247, 208))
draw.text((left, by + 96 + 36 + 36), 'Montgomery, Alabama', font=small, fill=(187, 247, 208))

out = os.path.join(root, 'register', 'card.jpg')
os.makedirs(os.path.dirname(out), exist_ok=True)
card.save(out, quality=88, optimize=True, progressive=True)
print(out, os.path.getsize(out), 'bytes')
