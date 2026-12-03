"""Make the background for a text patch on a revised slide: the slide's own background with the old text wiped out.

The box's background is rebuilt from the slide pixels just outside it (the rows above and below, blended down the
box; or the columns left and right with --sideways), lightly blurred, and printed as a CSS style fragment
(a small WebP data URI) to paste into a patch's "style" in content/slide_revisions/dayN.json.

Usage: python3 tools/patch_bg.py DAY N X Y W H [--sideways] [--solid]
       --solid prints a flat colour (the median of the edge pixels) instead, for flat panels and banners.
Coordinates are in the 1920x1080 original (assets/slides/original/dayN/N.webp, or assets/slides/dayN/N.webp
before the slide has been revised).
"""
import base64, io, pathlib, sys
import numpy as np
from PIL import Image, ImageFilter

root = pathlib.Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if not a.startswith("--")]
day, n, x, y, w, h = (int(a) for a in args)
src = root / f"assets/slides/original/day{day}/{n}.webp"
if not src.exists():
    src = root / f"assets/slides/day{day}/{n}.webp"
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
H, W, _ = im.shape
x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
m = 4
if "--sideways" in sys.argv:
    a = im[y0:y1, max(0, x0 - m):x0].mean(axis=1) if x0 > 0 else im[y0:y1, x1:x1 + m].mean(axis=1)
    b = im[y0:y1, x1:min(W, x1 + m)].mean(axis=1) if x1 < W else a
    t = np.linspace(0, 1, x1 - x0)[None, :, None]
    patch = a[:, None, :] * (1 - t) + b[:, None, :] * t
else:
    a = im[max(0, y0 - m):y0, x0:x1].mean(axis=0) if y0 > 0 else im[y1:y1 + m, x0:x1].mean(axis=0)
    b = im[y1:min(H, y1 + m), x0:x1].mean(axis=0) if y1 < H else a
    t = np.linspace(0, 1, y1 - y0)[:, None, None]
    patch = a[None, :, :] * (1 - t) + b[None, :, :] * t
if "--solid" in sys.argv:
    edge = np.concatenate([a.reshape(-1, 3), b.reshape(-1, 3)])
    r, g, bl = (int(v) for v in np.median(edge, axis=0))
    print(f"#{r:02x}{g:02x}{bl:02x}")
    sys.exit()
img = Image.fromarray(patch.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))
img = img.resize((max(8, (x1 - x0) // 2), max(8, (y1 - y0) // 2)), Image.LANCZOS)
buf = io.BytesIO()
img.save(buf, "WEBP", quality=70)
uri = base64.b64encode(buf.getvalue()).decode()
print(f"background-image:url(data:image/webp;base64,{uri});background-size:100% 100%")
