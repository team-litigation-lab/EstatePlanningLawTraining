#!/usr/bin/env python3
"""Draw img/lsh-nexus-watermark.webp: the LSH Nexus viewport canvas (css/lsh-nexus.css). A soft blue-slate #F4F6F9 field
over a low-opacity (about 13%) desaturated, gently waving U.S. flag, with the scales of justice drawn in outline.

Usage: python3 tools/make_bg.py
"""
import math, pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 2400, 1350
FW = 2700; FH = int(FW / 1.9)
RED, BLUE = (178, 34, 52), (60, 59, 110)
CANVAS = np.array([244, 246, 249], np.float32)       # #F4F6F9
STRENGTH, DESAT = 0.13, 0.7

f = Image.new("RGB", (FW, FH), "white"); d = ImageDraw.Draw(f)
sh = FH / 13
for i in range(0, 13, 2):
    d.rectangle([0, round(i * sh), FW, round((i + 1) * sh)], fill=RED)
cw, ch = FW * 0.76 / 1.9, sh * 7
d.rectangle([0, 0, cw, ch], fill=BLUE)
r = FH * 0.0616 / 2
for row in range(9):
    for c in range(6 if row % 2 == 0 else 5):
        x, y = cw / 12 * (2 * c + 1 + row % 2), ch / 10 * (row + 1)
        d.polygon([(x + (r if k % 2 == 0 else r * .382) * math.cos(-math.pi / 2 + k * math.pi / 5),
                    y + (r if k % 2 == 0 else r * .382) * math.sin(-math.pi / 2 + k * math.pi / 5)) for k in range(10)], fill="white")
a = np.asarray(f).astype(np.float32)
ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
amp = 36
phase = xs / W * 2 * math.pi * 1.6 + ys / H * 0.6
sx = np.clip(xs * (FW - 60) / W + 20, 0, FW - 1).astype(int)
sy = np.clip(ys * (FH - 2 * amp - 60) / H + amp + 30 + amp * np.sin(phase), 0, FH - 1).astype(int)
img = np.clip(a[sy, sx] * (1 + 0.13 * np.cos(phase))[..., None], 0, 255)
grey = img.mean(axis=2, keepdims=True)
img = img * (1 - DESAT) + grey * DESAT
img = img * STRENGTH + CANVAS * (1 - STRENGTH)
out = Image.fromarray(img.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))

# the scales of justice, a navy outline at low opacity, right of centre
S = Image.new("L", (W, H), 0); g = ImageDraw.Draw(S)
cx, top, lw = int(W * .72), int(H * .2), 10
g.line([(cx, top), (cx, int(H * .78))], fill=255, width=lw)                     # the pillar
g.polygon([(cx - 150, int(H * .82)), (cx + 150, int(H * .82)), (cx + 60, int(H * .78)), (cx - 60, int(H * .78))], outline=255, width=lw)
g.line([(cx - 330, top + 60), (cx + 330, top + 60)], fill=255, width=lw)         # the beam
g.ellipse([cx - 26, top - 26, cx + 26, top + 26], outline=255, width=lw)
for side in (-1, 1):
    px = cx + side * 330
    g.line([(px, top + 60), (px - 120, top + 330)], fill=255, width=6); g.line([(px, top + 60), (px + 120, top + 330)], fill=255, width=6)
    g.chord([px - 140, top + 250, px + 140, top + 410], 0, 180, outline=255, width=lw)
mask = S.filter(ImageFilter.GaussianBlur(1.5)).point(lambda v: int(v * 0.10))
out.paste(Image.new("RGB", (W, H), (26, 34, 56)), (0, 0), mask)
(ROOT / "img").mkdir(exist_ok=True)
out.save(ROOT / "img/lsh-nexus-watermark.webp", "WEBP", quality=82, method=6)
print("wrote img/lsh-nexus-watermark.webp")
