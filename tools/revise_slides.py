"""Rebuild revised slides in the original deck design.

Originals live in assets/slides/original/dayN/K.webp (never edited).
Text corrections are defined in content/slide_revisions/dayN.json as patches
(position, background, HTML) drawn over the original slide.

Usage: python3 tools/revise_slides.py [day:n ...]   (default: all)
"""
import json, pathlib, shutil, subprocess, sys, tempfile
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent
slides = []
for f in sorted((root / "content/slide_revisions").glob("day*.json")):
    slides += json.loads(f.read_text())["slides"]
spec = {"slides": slides}
only = sys.argv[1:]
for s in spec["slides"]:
    orig = root / f"assets/slides/original/day{s['day']}/{s['n']}.webp"
    if not orig.exists():  # archive the original once, before it is replaced
        orig.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(root / f"assets/slides/day{s['day']}/{s['n']}.webp", orig)
with tempfile.TemporaryDirectory() as tmp:
    spec_file = pathlib.Path(tmp) / "spec.json"
    spec_file.write_text(json.dumps(spec))
    subprocess.run(["node", str(root / "tools/render_slides.js"), str(spec_file), tmp, *only], check=True)
    for png in pathlib.Path(tmp).glob("*.png"):
        day, n = png.stem[3:].split("-")
        Image.open(png).convert("RGB").save(root / f"assets/slides/day{day}/{n}.webp", "WEBP", quality=88, method=6)
        print("wrote", f"assets/slides/day{day}/{n}.webp")
# Day 3's banner typo is fixed on the image itself (tools/fix_day3_header.py); a slide just re-rendered from its original
# has it back, so fix it again here.
subprocess.run([sys.executable, str(root / "tools/fix_day3_header.py")], check=True)
