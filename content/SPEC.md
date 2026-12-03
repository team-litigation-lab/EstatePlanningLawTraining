# Estate Planning course content: how to write `content/dayN.json`

Each day of the LSH Estate Planning Law Track is one JSON file, written from that day's slide images
(`assets/slides/dayN/K.webp`, 1920x1080, K = 1..count). Validate with `python3 scripts/build_course.py N`.

Reference for tone and depth: `/home/user/team-litigation-lab/businesslawtraining/content/day1.json`
(the Business Law course, same platform). Match its style: plain, precise, legal-assistant-level English;
American spelling; no em-dash clutter; never invent things a slide does not say when describing a slide.

## The fictional firm (every day's Practice Lab, Knowledge Check and takeaways use it)
- **Hollister Estate Planning Group**, 225 South Lake Avenue, Suite 900, Pasadena, CA 91101 (Los Angeles County).
- **Atty. Eleanor Hollister (she/her)**, supervising attorney. She makes every legal judgment, signs, and gives all legal advice.
- **Marcus Bell (he/him)**, senior paralegal; **Dana Ortiz (she/her)**, office manager and notary public.
- The trainee is the **Estate Planning Legal Assistant (VA)**. They do intake, conflict checks, scheduling, document
  preparation from attorney-approved templates, asset/beneficiary inventories, trust-funding paperwork, execution-ceremony
  logistics, calendaring, file naming, client communication on logistics. They never give legal advice, never pick
  fiduciaries/beneficiaries/strategies for the client, never act as a witness for a client they prepared documents for
  when the attorney says not to, never notarize (unless they are the notary), and route every legal question to Atty. Hollister.
- "Today" in the simulation is the week of **Monday, December 7, 2026** (the course is reviewed December 3, 2026).
- **Firm house rules** (use them in typed `fields` tasks so answers are checkable):
  - Document file name: `LASTNAME - Document Title - MM.DD.YYYY` e.g. `ABERNATHY - Revocable Living Trust DRAFT v1 - 12.08.2026`
    (client surname in capitals; "DRAFT vN" for drafts; "EXECUTED" for signed originals).
  - Email subject: `Client Full Name - Topic` e.g. `Ruth Abernathy - Signing Appointment Confirmation`.
  - Client file note: `MM/DD/YYYY - what you did. (your initials)` — in a regex accept any 2-3 letter initials: `\([a-z]{2,3}\)`.
  - Calendar entry: `MM/DD/YYYY - CLIENT SURNAME - event`.
- Law: California law (Probate Code) and federal law, current as of December 2026. Where a slide is generic (UPC) or
  outdated, the slide description stays faithful to the slide, but every question, lab task and explanation must be
  correct under **current** law. Figures you may rely on: 2026 federal basic exclusion amount **$15,000,000** per person
  (made permanent and indexed by the July 4, 2025 reconciliation act, "OBBBA"); 2026 annual gift tax exclusion **$19,000**;
  California has no state estate or inheritance tax; California small-estate (Prob. Code §13100) limit **$208,850** for
  deaths on or after April 1, 2025; California will execution: signed by testator, two adult witnesses present at the same
  time who understand it is the will (Prob. Code §6110), holographic wills valid if signature and material provisions are in
  the testator's handwriting (§6111); California statutory probate fees (Prob. Code §10810): 4% of first $100k, 3% next $100k,
  2% next $800k, 1% next $9M, 0.5% next $15M. Avoid any other precise figure unless you are certain it is current;
  prefer process questions to number trivia.
- All people, addresses, phone numbers (use 555-01xx), emails (`@example.com`) and cases are fictional.

## Top-level keys (in this order)
```
day, title, subtitle, objective, learningOutcomes, sections, glossary, slides, updates, practiceLab, knowledgeCheck, takeaways
```
- `day` (int). `title`: the day's theme in title case from the deck (e.g. "Foundations of Estate Planning and the Legal Assistant's Role").
- `subtitle`: one sentence listing the day's topics. `objective`: the deck's objective slide, cleaned up.
- `learningOutcomes`: 6-8 strings, each starting with a verb ("Explain...", "Prepare...").
- `sections`: [{title, start, end, summary, keyPoints:[3-5 strings]}] — contiguous, covering every slide 1..count, first is "Overview",
  following the deck's own agenda; 8-14 sections.
- `glossary`: 12-25 {term, definition} from the day's content.
- `slides`: one entry per image, in order: {n, title, text}. `title` = the slide's heading (or a short descriptive title).
  `text` = everything the slide says, faithfully (bullets joined into sentences, tables summarized row by row), then a short
  parenthetical description of the image if it carries meaning, e.g. "(Shown beside a photo of a couple signing documents.)".
  For a title/section-break slide, describe it ("Section title: 'Trust Funding'."). LOOK AT EVERY SLIDE — do not guess.
- `updates`: [] (leave empty; slides are not re-rendered).
- `knowledgeCheck`: exactly 20 {q, options:[4], answer:int, explanation, slideRef} spread across the day's sections,
  mostly applied scenarios at Hollister Estate Planning Group. Vary the right answer's position (not mostly index 1).
- `takeaways`: exactly 2 {prompt, modelAnswer} — realistic written-response scenarios tied to the lab's case file.

## practiceLab — a realistic role simulation (the important part)
The lab must feel like a real day at the desk on ONE client file: messages arrive from the attorney, the client, family
members, the paralegal, banks, a financial advisor; the trainee reads real-looking exhibits (intake forms, asset lists,
deeds, beneficiary forms, draft clauses, emails, calendar) and does the actual work — types the file name, the calendar
entry, the client note, works out the probate estate, puts the signing ceremony in order, spots the error in a draft,
decides what to escalate. Scenarios must be grounded in the day's slides (cite slideRef/slideRefs).

```
"practiceLab": {
  "title": "Practice Lab: The <Surname> File",
  "role": "Estate planning legal assistant (VA) at Hollister Estate Planning Group",
  "caseFile": {
    "client": "...", "matter": "...",
    "summary": "a rich paragraph: who, family, goals, assets, deadlines, how they came to the firm, what the VA does and does not do",
    "people":   [{"name": "...", "role": "Client / Spouse / Daughter / Financial advisor ...", "detail": "age, relationship, contact, relevant facts"}],   // 5-9
    "assets":   [{"asset": "...", "title": "how it is titled / owner", "value": 850000, "passes": "Probate / Trust / Beneficiary designation / Joint tenancy / ..."}],  // 5-10, numeric values
    "keyDates": [{"date": "12/08/2026", "item": "..."}]   // 3-6
  },
  "activities": [   // exactly 5, in the order the work really happens; ~10 minutes each
    {
      "id": "d1a1", "title": "...", "minutes": 10, "slideRefs": [..],
      "clock": "Mon 12/07/2026 · 8:45 a.m.",        // simulated time the activity starts; later activities later in the week
      "brief": "2-3 sentences: what just landed on your desk and what you must get done",
      "exhibits": [{"label": "Exhibit 1 - ...", "kind": "email|intake|document|form|note|calendar|table|call", "content": "multi-line realistic text (\n)"}],  // 1-3
      "tasks": [   // 5-7
        { "type": "mc", "prompt": "...", "options": ["4 options"], "answer": 2, "explanation": "...", "slideRef": 12,
          "from": {"who": "Atty. Eleanor Hollister", "via": "email", "time": "9:12 a.m.", "line": "the message, in their own voice"} },
        { "type": "multi", "prompt": "... Select ALL that apply.", "options": ["5-6"], "answer": [0, 2, 3], "explanation": "...", "slideRef": 14 },
        { "type": "order", "prompt": "...", "items": ["4-6 steps in the RIGHT order"], "explanation": "...", "slideRef": 20 },
        { "type": "fields", "prompt": "Type ...", "fields": [{"label": "File name", "re": "^okafor - last will and testament draft v1 - 12\\.08\\.2026$", "answer": "OKAFOR - Last Will and Testament DRAFT v1 - 12.08.2026"}],
          "explanation": "...", "slideRef": 30 },
        { "type": "number", "prompt": "... (to the dollar)", "answer": 412500, "tol": 1, "unit": "$", "explanation": "show the working", "slideRef": 41 }
      ]
    }
  ]
}
```
Rules for tasks:
- `from` is optional per task; **at least 2 tasks per activity must have it** (via: email, call, voicemail, teams, text, walk-in,
  portal, meeting). `line` is what the person actually says/writes, in character (a worried daughter, a hurried advisor, the attorney's
  terse instruction). The `prompt` is then the question to the trainee ("What do you do?", "Type your reply's subject line.").
- **Every activity needs at least one hands-on task** (`fields` or `number`); aim for 2. Over the lab: about 30 tasks, with
  roughly 12 mc, 5 multi, 4 order, 6 fields, 3+ number.
- `fields` regexes are matched case-insensitively against the trainee's text after spaces are squeezed, dashes normalized and
  " - " spacing normalized. Anchor with ^...$ but be tolerant: allow optional trailing period `\.?`, optional "the", either "and"/"&",
  `\s*` where spacing may vary, alternative wordings with (a|b). Escape dots in dates. The `answer` MUST match its own regex
  (the validator checks this). 1-4 fields per task. Tell the trainee in the prompt exactly which house rule/format to use.
- `number` tasks: real arithmetic from exhibits (probate vs non-probate estate, statutory fee, value passing by trust, share for each
  child under the plan, a date count is NOT a number task). Give the working in the explanation.
- `explanation` teaches: why the right answer is right, tied to the slide/current law. Wrong-option thinking where useful.
- Realism: include at least one ethical trap per day (client asks for advice; a family member asks for confidential info;
  pressure to skip a witness; a beneficiary wants to be in the room at signing; an undue-influence red flag; a capacity concern)
  where the right move is to escalate to Atty. Hollister.
- Never make the trainee give legal advice in a "right" answer. The right answer routes legal judgments to the attorney.
