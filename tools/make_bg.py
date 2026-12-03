#!/usr/bin/env python3
"""Draw img/legacy-tree-light.webp: the page background, a light, washed-out "legacy oak" (a family tree drawn as
an oak, its roots and branches) in navy and gold over the Elite off-white (css/ep-bold.css).

Usage: python3 tools/make_bg.py
"""
import math, pathlib, random
from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 2400, 1350
BASE, NAVY, GOLD = (247, 246, 242), (30, 35, 64), (224, 164, 58)
S = 2                                    # supersample
img = Image.new("RGB", (W * S, H * S), BASE)
d = ImageDraw.Draw(img)
random.seed(7)
leaves = []


def branch(x, y, ang, length, width, depth):
    if depth == 0 or length < 18 * S:
        leaves.append((x, y)); return
    x2, y2 = x + length * math.cos(ang), y - length * math.sin(ang)
    d.line([(x, y), (x2, y2)], fill=NAVY, width=max(1, int(width)))
    d.ellipse([x2 - width / 2, y2 - width / 2, x2 + width / 2, y2 + width / 2], fill=NAVY)
    n = 2 if depth > 2 else 3
    for i in range(n):
        spread = (i - (n - 1) / 2) * random.uniform(.55, .8)
        branch(x2, y2, ang + spread + random.uniform(-.12, .12), length * random.uniform(.7, .8), width * .66, depth - 1)


cx, ground = W * S * .5, H * S * .84
branch(cx, ground, math.pi / 2, 230 * S, 44 * S, 10)
for x, y in leaves:                        # the canopy: gold and navy leaves
    r = random.uniform(7, 15) * S
    d.ellipse([x - r, y - r * .7, x + r, y + r * .7], fill=GOLD if random.random() < .55 else NAVY)
for k in range(9):                         # the roots
    ang = -math.pi / 2 + (k - 4) * .28
    x, y, w = cx, ground, 26 * S
    for _ in range(6):
        nx, ny = x + 70 * S * math.cos(ang) * 1.6, y - 70 * S * math.sin(ang) * .55
        d.line([(x, y), (nx, ny)], fill=NAVY, width=max(1, int(w))); x, y, w = nx, ny, w * .62
        ang += random.uniform(-.25, .25)
d.line([(0, ground), (W * S, ground)], fill=GOLD, width=3 * S)
img = img.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.4))
img = Image.blend(Image.new("RGB", (W, H), BASE), img, 0.16)   # washed out: the tree only shows through faintly
(ROOT / "img").mkdir(exist_ok=True)
img.save(ROOT / "img/legacy-tree-light.webp", "WEBP", quality=84, method=6)
print("wrote img/legacy-tree-light.webp")
