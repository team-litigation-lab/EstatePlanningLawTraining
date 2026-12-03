"""Merge content/dayN.json into data/course.js (window.COURSE) and validate it.

Usage: python3 scripts/build_course.py [N ...]   (validate only the given days; default: every day)
"""
import json, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
only = {int(a) for a in sys.argv[1:] if a.isdigit()}
VIA = {"email", "call", "voicemail", "teams", "text", "walk-in", "portal", "meeting"}
days, errors = [], []
for f in sorted((root / "content").glob("day*.json"), key=lambda p: int(p.stem[3:])):
    d = json.loads(f.read_text(encoding="utf-8"))
    n = d["day"]
    if only and n not in only:
        continue
    count = len(list((root / f"assets/slides/day{n}").glob("*.webp")))
    if len(d["slides"]) != count:
        errors.append(f"day{n}: {len(d['slides'])} slide entries vs {count} images")
    if [s["n"] for s in d["slides"]] != list(range(1, len(d["slides"]) + 1)):
        errors.append(f"day{n}: slides must be numbered 1..{len(d['slides'])} in order")
    secs = d.get("sections", [])
    if secs and (secs[0]["start"] != 1 or secs[-1]["end"] != len(d["slides"]) or any(a["end"] + 1 != b["start"] for a, b in zip(secs, secs[1:]))):
        errors.append(f"day{n}: sections must cover slides 1..{len(d['slides'])} with no gaps or overlaps")
    lab, kc, tk = d.get("practiceLab"), d.get("knowledgeCheck", []), d.get("takeaways", [])
    if len(kc) != 20: errors.append(f"day{n}: knowledgeCheck has {len(kc)} questions, expected 20")
    if len(tk) != 2: errors.append(f"day{n}: takeaways has {len(tk)} prompts, expected 2")
    for t in tk:   # the Written Response's answer grader: key concepts, each a group of words of which any one counts
        k = t.get("keys")
        if not k or len(k) < 3 or any(not g or not all(isinstance(w, str) and w for w in g) for g in k):
            errors.append(f"day{n}: takeaway {t['prompt'][:50]!r} needs keys: at least 3 groups of words for the answer grader")
        elif any(not any(w.lower() in " " + t["modelAnswer"].lower() + " " for w in g) for g in k):
            errors.append(f"day{n}: the model answer to {t['prompt'][:50]!r} misses a key concept; the grader would mark it down")
    if not lab or len(lab.get("activities", [])) != 5: errors.append(f"day{n}: practiceLab needs 5 activities")
    cf = (lab or {}).get("caseFile", {})
    for k in ("client", "matter", "summary", "people", "assets", "keyDates"):
        if not cf.get(k): errors.append(f"day{n}: caseFile.{k} is missing")
    for a in (lab or {}).get("activities", []):
        tasks = a.get("tasks", [])
        if not 5 <= len(tasks) <= 8: errors.append(f"day{n}: activity '{a.get('title')}' has {len(tasks)} tasks (5-8)")
        if not a.get("clock"): errors.append(f"day{n}: activity '{a.get('title')}' has no clock")
        if not any(t["type"] in ("fields", "number") for t in tasks):
            errors.append(f"day{n}: activity '{a.get('title')}' needs at least one hands-on task (fields or number)")
        if sum(1 for t in tasks if t.get("from")) < 2:
            errors.append(f"day{n}: activity '{a.get('title')}' needs at least two tasks that arrive as a message or call (from)")
        for t in tasks:
            fr = t.get("from")
            if fr and (fr.get("via") not in VIA or not fr.get("who") or not fr.get("line")):
                errors.append(f"day{n}: bad 'from' in {t.get('prompt')!r} (who, via in {sorted(VIA)}, time, line)")
    items = kc + [t for a in (lab or {}).get("activities", []) for t in a["tasks"]]
    for q in items:
        label = q.get("q") or q.get("prompt")
        refs = [q.get("slideRef")] if q.get("slideRef") else []
        if any(not 1 <= r <= len(d["slides"]) for r in refs): errors.append(f"day{n}: slideRef out of range in {label}")
        if not q.get("explanation"): errors.append(f"day{n}: no explanation in {label}")
        t = q.get("type", "mc")
        if t == "order":
            if len(q["items"]) < 3: errors.append(f"day{n}: order task too short: {label}")
            continue
        if t == "fields":
            for fl in q.get("fields", []):
                try:
                    rx = re.compile(fl["re"], re.I)
                except re.error as e:
                    errors.append(f"day{n}: bad regex in {label}: {e}"); continue
                tidy = re.sub(r"\s*-\s*", " - ", re.sub(r"\s+", " ", re.sub("[‐-―−]", "-", fl["answer"])).strip())
                if not rx.search(tidy): errors.append(f"day{n}: the field '{fl['label']}' rejects its own answer {fl['answer']!r}")
            if not q.get("fields"): errors.append(f"day{n}: fields task with no fields: {label}")
            continue
        if t == "number":
            if not isinstance(q.get("answer"), (int, float)) or q.get("unit") not in ("$", "%", ""): errors.append(f"day{n}: number task needs a numeric answer and unit $, % or '': {label}")
            continue
        ans = q["answer"] if isinstance(q["answer"], list) else [q["answer"]]
        if any(not isinstance(a, int) or a >= len(q["options"]) for a in ans):
            errors.append(f"day{n}: answer out of range in {label}")
    d.pop("quiz", None); d.pop("lab", None)
    for u in d.get("updates", []):
        if any(not 1 <= s <= len(d["slides"]) for s in u["slides"]):
            errors.append(f"day{n}: update '{u['title']}' points at a missing slide")
        for s in u["slides"]:
            if not (root / f"assets/slides/original/day{n}/{s}.webp").exists():
                errors.append(f"day{n}: update '{u['title']}' slide {s} has no archived original (add a patch in content/slide_revisions/day{n}.json and run tools/revise_slides.py)")
    days.append(d)
if errors:
    sys.exit("\n".join(errors))
if only:
    print(f"OK: day(s) {sorted(only)} valid"); sys.exit(0)
out = "window.COURSE = " + json.dumps({"reviewedOn": "December 3, 2026", "days": days}, ensure_ascii=False, separators=(",", ":")) + ";\n"
(root / "data").mkdir(exist_ok=True)
(root / "data/course.js").write_text(out, encoding="utf-8")
print(f"wrote data/course.js: {len(days)} days, {sum(len(d['slides']) for d in days)} slides")
