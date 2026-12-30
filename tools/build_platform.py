#!/usr/bin/env python3
"""Build the course for the LSH platform engine from content/dayN.json.

content/dayN.json is the one place each day is written (slides, sections, objectives, legal updates,
Practice Lab, Knowledge Check). This script writes what the site loads:

  decks/ep-dayN/NN.webp, text.json, notes.json, deck.json   the lesson deck (1280x720, from assets/slides/dayN,
                                                            which already carry the legal-review corrections)
  handouts/ep-dayN.pdf                                      the full deck as a PDF handout
  js/cs-course.js                                           days, objectives, topics and modules (LN_COURSE)
  js/ep-practice.js                                         each day's Practice Lab and Knowledge Check (CS_PRACTICE)

then runs decks/build_decks.py (js/cs-decks.js).

Usage: python3 tools/build_platform.py [--no-images]
"""
import json, pathlib, re, subprocess, sys
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
NO_IMAGES = "--no-images" in sys.argv

COURSE = {
    "title": "Estate Planning Law Training",
    "track": "Estate Planning Law Track",
    "headline": "Estate Planning Law Professional Training Workshop",
    "role": "Estate Planning Legal Assistant",
    "strapline": "Five days for estate planning legal assistants: the lesson deck, a Practice Lab that puts you at the desk on a live client file, and a Knowledge Check that opens the next day.",
}
# The Day card's short theme and icon, per day (filled from each day's deck).
THEME = {
    1: ("Foundations, the Legal Assistant's Role & Intake", "🏛️"),
    2: ("Probate, Intestacy, Wills, Trusts & Incapacity", "📜"),
    3: ("Succession, Diverse Families, Retirement Accounts & Trust Funding", "🧭"),
    4: ("Wills, Trusts, Execution & Guardianship", "✍️"),
    5: ("Client Intake, Matter Management & Coordination", "🗂️"),
}
FIRM = "Hollister Estate Planning Group"
ATTY = "Atty. Eleanor Hollister"


def deck_title(n):
    return f"Estate Planning Law Training · Day {n}"


def load_days():
    days = []
    for f in sorted((ROOT / "content").glob("day*.json"), key=lambda p: int(p.stem[3:])):
        days.append(json.loads(f.read_text(encoding="utf-8")))
    return days


def notes_for(d, s, sec):
    """The presenter's speaker note for a slide: what to say, from the slide's own text."""
    text = s["text"].strip()
    if s["n"] == 1:
        return f"Welcome to Day {d['day']} of the Estate Planning Law training: {d['title']}. {d['subtitle']}"
    lead = f"{sec}: " if sec and sec.lower() not in s["title"].lower() else ""
    return f"{lead}{text}"


def write_deck(d):
    n = d["day"]
    deck = f"ep-day{n}"
    out = ROOT / "decks" / deck
    out.mkdir(parents=True, exist_ok=True)
    slides = d["slides"]
    if not NO_IMAGES:
        for old in out.glob("*.webp"):
            old.unlink()
        for s in slides:
            im = Image.open(ROOT / f"assets/slides/day{n}/{s['n']}.webp").convert("RGB").resize((1280, 720), Image.LANCZOS)
            im.save(out / f"{s['n']:02d}.webp", "WEBP", quality=86, method=6)
    sec_of = lambda k: next((x["title"] for x in d["sections"] if x["start"] <= k <= x["end"]), "")
    texts = [f"{s['title']}\n{s['text']}" for s in slides]
    notes = [notes_for(d, s, sec_of(s["n"])) for s in slides]
    spec = {
        "title": deck_title(n),
        "sections": [[x["start"], x["end"], x["title"]] for x in d["sections"]],
        "sources": [{"src": deck, "n": s["n"]} for s in slides],
        "titles": [s["title"] for s in slides],
        "handouts": {deck: f"/handouts/{deck}.pdf"},
        "updates": slide_updates(d),
    }
    for k, u in spec["updates"].items():   # the presenter sees the change in the speaker's notes too
        notes[int(k) - 1] += f" [Updated {REVIEWED}: {u['title']}. {u['text']}]"
    (out / "text.json").write_text(json.dumps(texts, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "notes.json").write_text(json.dumps(notes, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "deck.json").write_text(json.dumps(spec, ensure_ascii=False, indent=1), encoding="utf-8")
    if not NO_IMAGES:
        pages = [Image.open(ROOT / f"assets/slides/day{n}/{s['n']}.webp").convert("RGB").resize((1280, 720), Image.LANCZOS) for s in slides]
        (ROOT / "handouts").mkdir(exist_ok=True)
        pages[0].save(ROOT / f"handouts/{deck}.pdf", "PDF", save_all=True, append_images=pages[1:], resolution=96, quality=72)
    return deck


# ---------- practice: the Practice Lab and the Knowledge Check, as CS_PRACTICE sims ----------
LETTERS = "ABCDEFGH"


def choice_step(q, options, answer, explanation, who=None, line=None):
    step = {"t": "choice", "q": q, "options": []}
    for i, o in enumerate(options):
        if i == answer:
            step["options"].append({"a": o, "ok": True, "fb": "Right. " + explanation})
        else:
            step["options"].append({"a": o, "fb": "Not quite. " + explanation})
    return step


def multi_step(t):
    """A select-all task, as one choice between sets of the options: the right set and three near misses."""
    opts, right = t["options"], sorted(t["answer"])
    allidx = list(range(len(opts)))
    wrong_out = [i for i in allidx if i not in right]
    cands = []
    for drop in right:                      # the right set missing one
        s = [i for i in right if i != drop]
        if s: cands.append(s)
    for add in wrong_out:                   # the right set plus a wrong one
        cands.append(sorted(right + [add]))
    if wrong_out and len(right) > 1:        # swap one
        cands.append(sorted([i for i in right if i != right[0]] + [wrong_out[0]]))
    if len(allidx) != len(right):
        cands.append(allidx)
    seen, picks = set(), []
    for c in cands:
        k = tuple(c)
        if k != tuple(right) and k not in seen:
            seen.add(k); picks.append(c)
    picks = picks[:3]
    sets = picks + [right]
    # a fixed, varied position for the right set
    pos = (sum(right) + len(opts)) % len(sets)
    sets.remove(right); sets.insert(pos, right)
    label = lambda s: " + ".join(opts[i] for i in s)
    return choice_step(t["prompt"] + " (Choose the option that lists all of them.)", [label(s) for s in sets], pos, t["explanation"])


def fields_step(t):
    return {"t": "fields", "q": t["prompt"], "fields": [{"label": f["label"], "re": f["re"], "answer": f["answer"]} for f in t["fields"]]}


def number_step(t):
    return {"t": "number", "q": t["prompt"], "answer": t["answer"], "tol": t.get("tol", 1), "unit": t.get("unit", ""), "fb": t["explanation"]}


def task_step(t):
    ty = t.get("type", "mc")
    if ty == "order":
        st = {"t": "order", "q": t["prompt"], "items": t["items"]}
    elif ty == "multi":
        st = multi_step(t)
    elif ty == "fields":
        st = fields_step(t)
    elif ty == "number":
        st = number_step(t)
    else:
        st = choice_step(t["prompt"], t["options"], t["answer"], t["explanation"])
    if t.get("from"):
        f = t["from"]
        st["from"] = {k: f[k] for k in ("who", "via", "time", "line") if f.get(k)}
    return st


def practice_for(d):
    n, lab = d["day"], d["practiceLab"]
    cf = lab["caseFile"]
    sim = {
        "title": lab["title"],
        "intro": f"{cf['summary']} {ATTY} supervises the file and makes every legal call.",
        "desk": {"firm": FIRM, "role": lab["role"], "file": {k: cf.get(k) for k in ("client", "matter", "summary", "people", "assets", "keyDates")}},
        "scenarios": [],
    }
    for a in lab["activities"]:
        sim["scenarios"].append({
            "title": a["title"],
            "clock": a.get("clock", ""),
            "brief": [a["brief"]],
            "exhibits": [{"label": e["label"], "kind": e.get("kind", "document"), "content": e["content"]} for e in a.get("exhibits", [])],
            "steps": [task_step(t) for t in a["tasks"]],
        })
    check = {
        "title": f"Day {n} Knowledge Check",
        "intro": f"Twenty questions on Day {n}: {d['title']}. Each answer gets feedback before the next question. Pass mark: 80.",
        "scenarios": [{
            "title": f"Day {n} · {d['title']}",
            "brief": [f"Answer each question as you would on a live estate planning matter at {FIRM}."],
            "steps": [choice_step(q["q"], q["options"], q["answer"], q["explanation"]) for q in d["knowledgeCheck"]],
        }],
    }
    return {f"ep{n}-sim": sim, f"ep{n}-check": check}


REVIEWED = "December 3, 2026"
KIND = {"Outdated": "Rule updated", "Slide error": "Error corrected", "Clarification": "Context added"}


def slide_updates(d):
    """Each revised slide's legal update, shown on the slide itself in the deck (Updated badge)."""
    out = {}
    for u in d.get("updates", []):
        for n in u["slides"]:
            out.setdefault(str(n), {"kind": KIND.get(u["kind"], u["kind"]), "title": u["title"], "text": u["text"], "reviewed": REVIEWED,
                                    "sources": [{"t": x["label"], "u": x["url"]} for x in u.get("sources", []) if str(x.get("url", "")).startswith("https://")]})
    return out


def updates_guide(d):
    secs = [{"h": "Reviewed against current law",
             "p": "These slides were checked against the law as of December 2026 and corrected in the original deck design (only the wording changed). The deck you study already shows the corrected slides. Re-check the sources before each new cohort."}]
    kind = {"Outdated": "Rule updated", "Slide error": "Error corrected", "Clarification": "Context added"}
    for u in d.get("updates", []):
        sl = ", ".join(str(x) for x in u["slides"])
        g = {"h": f"{kind.get(u['kind'], u['kind'])} · {u['title']}", "p": f"Slide{'s' if len(u['slides']) > 1 else ''} {sl}. {u['text']}"}
        links = [{"t": x["label"], "u": x["url"]} for x in u.get("sources", []) if str(x.get("url", "")).startswith("https://")]
        if links: g["links"] = links
        secs.append(g)
    return secs


def objective(o):
    """ "You will be able to explain X." -> "Explain X" (the page already says "you'll be able to")."""
    o = re.sub(r"^(you will be able to|be able to)\s+", "", o.strip(), flags=re.I).rstrip(".")
    return o[:1].upper() + o[1:]


# 🧰 Know Your Tools: the dashboard bar (as in CM) opens this module, the first step of Day 1.
TOOLS = [
    {"icon": "🗂", "name": "The Client File (matter management)",
     "what": "The firm's file of record for each estate plan: the client and family, the asset and beneficiary inventory, drafts and executed originals, the deadline calendar, notes and the communications log.",
     "how": "Every day. Each Practice Lab puts you at the desk on a Hollister Estate Planning Group client file."},
    {"icon": "📝", "name": "Estate planning intake questionnaire",
     "what": "The client's family tree, assets and how each is titled, beneficiary designations, existing documents, and the people the client is considering as fiduciaries.",
     "how": "Days 1 to 5. Collect and organize the facts; Atty. Hollister advises on the plan."},
    {"icon": "📘", "name": "California Probate Code",
     "what": "The statutes behind wills, trusts, intestate succession, powers of attorney, advance health care directives, small-estate procedures and probate.",
     "how": "Days 1 to 5. Look up the section a slide or an instruction cites; the attorney applies it to the client.",
     "link": "https://leginfo.legislature.ca.gov/faces/codesTOCSelected.xhtml?tocCode=PROB"},
    {"icon": "⚖️", "name": "California Courts: wills, estates and probate",
     "what": "The courts' self-help pages and Judicial Council forms (DE- and GC- series) for probate, small estates and conservatorships.",
     "how": "Days 4 and 5. Pull the current form version before preparing anything for the attorney's review.",
     "link": "https://selfhelp.courts.ca.gov/wills-estates-probate"},
    {"icon": "🏠", "name": "County Recorder (Los Angeles County RR/CC)",
     "what": "Recording trust transfer deeds and other real property documents, and pulling vesting deeds to confirm how a home is titled.",
     "how": "Days 2 and 3. Pull the current vesting deed before trust funding; record deeds only on the attorney's instruction.",
     "link": "https://www.lavote.gov/"},
    {"icon": "🩺", "name": "Advance Health Care Directive registry (CA Secretary of State)",
     "what": "California's registry where a client may register an advance health care directive so providers can find it.",
     "how": "Day 3. Prepare the registration form for the client's signature when the attorney approves.",
     "link": "https://www.sos.ca.gov/registries/advance-health-care-directive-registry"},
    {"icon": "💰", "name": "IRS: estate and gift taxes",
     "what": "The current federal estate tax basic exclusion amount, the annual gift tax exclusion, and Forms 706 and 709.",
     "how": "Days 1 to 5. Check the current year's figures before preparing any summary for the attorney.",
     "link": "https://www.irs.gov/businesses/small-businesses-self-employed/estate-and-gift-taxes"},
    {"icon": "✍", "name": "E-signature and the signing ceremony checklist",
     "what": "E-signature for engagement letters and questionnaires only. Wills, trusts and deeds are signed in person, with witnesses and a notary as the attorney's checklist requires.",
     "how": "Days 2 to 5. Prepare envelopes and signing-ceremony logistics for attorney review; never send without approval."},
]


def course_day(d, deck):
    n = d["day"]
    theme, icon = THEME.get(n, (d["title"], "📘"))
    mods = [{"id": "d1-tools", "kind": "tools", "title": "Know Your Tools", "label": "Know Your Tools",
             "note": "Every tool the estate planning legal assistant uses. Open each one now, and keep them to hand every day.",
             "items": TOOLS}] if n == 1 else []
    mods += [
        {"id": f"d{n}-deck", "kind": "slides", "deck": deck, "title": deck_title(n), "slides": len(d["slides"])},
    ]
    if d.get("stateRules"):   # the California rules the day grades, where the slides use general or other states' rules
        g = d["stateRules"]
        mods.append({"id": f"d{n}-rules", "kind": "guide", "title": g["title"], "label": g["label"], "sections": g["sections"]})
    mods += [
        {"id": f"d{n}-sim", "kind": "practice", "sim": f"ep{n}-sim", "title": d["practiceLab"]["title"], "label": "Practice Lab",
         "note": f"Your shift at the desk at {FIRM}: five activities on one client file, about 10 minutes each, scored out of 100."},
        {"id": f"d{n}-check", "kind": "practice", "sim": f"ep{n}-check", "title": "Knowledge Check", "label": "Knowledge Check",
         "note": "Twenty questions on today's lesson, scored out of 100, with feedback on every answer."},
        {"id": f"d{n}-written", "kind": "questions", "title": "Written Response", "label": "Written Response",
         "note": "Two real situations from today's client file. Write what you would say and do; the answer grader scores each answer by the key points it covers.",
         "naming": f"LASTNAME - Day {n} Written Response - MM.DD.YYYY",
         "questions": [{"q": t["prompt"], "keys": t["keys"], "core": True} for t in d["takeaways"]]},
        {"id": f"d{n}-handouts", "kind": "files", "title": "Handouts", "label": "Handouts",
         "note": "The full deck, to keep and read after the session.",
         "items": [{"title": deck_title(n), "link": f"/handouts/{deck}.pdf"}]},
    ]
    return {
        "day": n, "title": d["title"], "theme": theme, "icon": icon,
        "objectives": [objective(o) for o in d["learningOutcomes"]],
        "topics": [{"h": x["title"]} for x in d["sections"] if x["title"].strip().lower() not in ("overview", "wrap-up", "wrap up")],
        "modules": mods,
    }


HEAD = """/* ============================================================
   \U0001f4da The Estate Planning Law course, in the CM course's format:
   the dashboard's Day cards → a day's Objectives page (what the trainee
   will be able to do, and the day's outline) → the day's steps, one at a
   time: the Training Agenda, then each module, then Day complete.

   GENERATED by tools/build_platform.py from content/dayN.json. Edit the
   content there and rebuild; don't edit this file by hand.

   day        — the day's number. Progress is saved against it (the trainee
                record's dayProgress[<day>], which the Portal reads), so never
                renumber a day.
   modules    — kind "slides" (the lesson deck, js/cs-decks.js), "guide"
                (the day's Legal Updates), "practice" (the Practice Lab and the
                Knowledge Check, js/ep-practice.js) and "files" (handouts).
   ============================================================ */
"""


def main():
    days = load_days()
    if not days:
        sys.exit("no content/day*.json")
    course = dict(COURSE, days=[])
    practice = {}
    for d in days:
        deck = write_deck(d)
        course["days"].append(course_day(d, deck))
        practice.update(practice_for(d))
        print(f"day {d['day']}: {len(d['slides'])} slides, {len(d['practiceLab']['activities'])} activities, {len(d['knowledgeCheck'])} questions, {len(d.get('updates', []))} updates")
    tail = (ROOT / "tools/cs-course-tail.js").read_text(encoding="utf-8")
    (ROOT / "js/cs-course.js").write_text(HEAD + "window.LN_COURSE = " + json.dumps(course, ensure_ascii=False, indent=1) + ";\n\n" + tail, encoding="utf-8")
    (ROOT / "js/ep-practice.js").write_text(
        "/* GENERATED by tools/build_platform.py from content/dayN.json (practiceLab, knowledgeCheck). Do not edit by hand.\n"
        "   ep<N>-sim: Day N Practice Lab (five activities at the desk on one client file); ep<N>-check: Day N Knowledge Check (20 questions).\n"
        "   All clients, firms and cases are fictional. */\n"
        "Object.assign(window.CS_PRACTICE, " + json.dumps(practice, ensure_ascii=False, indent=1) + ");\n", encoding="utf-8")
    profiles = [{"day": d["day"], "dayTitle": d["title"], "lab": d["practiceLab"]["title"],
                 "file": {k: d["practiceLab"]["caseFile"].get(k) for k in ("client", "matter", "summary", "people", "assets", "keyDates", "profile")},
                 "week": [{"title": a["title"], "clock": a.get("clock", ""), "exhibits": [e["label"] for e in a.get("exhibits", [])]} for a in d["practiceLab"]["activities"]]}
                for d in days]
    (ROOT / "js/ep-profiles.js").write_text(
        "/* GENERATED by tools/build_platform.py from content/dayN.json (practiceLab.caseFile). Do not edit by hand.\n"
        "   The 🗂 Case Profile dossiers (js/ep-case-profile.js): one per day's client file. All clients are fictional. */\n"
        "window.EP_PROFILES = " + json.dumps({"firm": FIRM, "attorney": ATTY, "profiles": profiles}, ensure_ascii=False, indent=1) + ";\n", encoding="utf-8")
    subprocess.run([sys.executable, str(ROOT / "decks/build_decks.py")], check=True)


if __name__ == "__main__":
    main()
