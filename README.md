# LSH Estate Planning Law Track

Estate Planning Law Training (5 days) runs on the standard LSH course engine, in the same format as the Business Law, Real Estate Law, Family Law, CM and EA / PA courses:
- the Elite dashboard design, over a light "legacy oak" page background (`img/legacy-tree-light.webp`, drawn by `tools/make_bg.py`);
- big and bold type (`css/ep-bold.css`);
- the standard EA PA Scorecard and Admin shell;
- standard routing: trainees sign in once on the LSH Training Portal and open the course from there;
- the one-screen rule: every step fits the window with no page scrolling (`.github/scripts/fit.cjs` checks it, including the Practice Lab desk).

Inside the course, a trainee goes from the Day cards to the day's **Before you start** objectives page, then through the day's steps one at a time. Each slide of the deck is a step, followed by the Practice Lab, the Knowledge Check and the Handouts. The course also has Presenter view with speaker's notes, the 🏅 Scorecard and the Admin batch scorecard.

DAY_TABLE

## The Practice Lab: the role at its desk
Each day's Practice Lab simulates a shift as the estate planning legal assistant (VA) at the fictional **Hollister Estate Planning Group** in Pasadena, California, supervised by **Atty. Eleanor Hollister**, with senior paralegal Marcus Bell and office manager / notary Dana Ortiz. It plays on the **Desk** (`js/cs-practice.js`, `sim.desk`; styled by `css/ep-desk.css`):
- **Left, the desk:** tabs for the activity's assignment, each exhibit (intake notes, emails, deeds, beneficiary forms, draft clauses, calendars) and the 🗂 **Client File** (the people, the asset inventory with totals and how each asset passes, and the key dates).
- **Right, the work:** the simulated clock, the task arriving as it would in real life (an email from the attorney, a call from the client's daughter, a Teams message from the paralegal, a walk-in, a voicemail), and the task itself.
- **Hands-on tasks:** besides single-choice, select-all and ordering tasks, the trainee types real work product checked against the firm's house rules (document file names, email subject lines, client file notes, calendar entries) and works out figures from the exhibits (the probate estate, statutory fees, each beneficiary's share).
- **Judgment:** every day has ethical traps (a client asking for advice, a relative asking for confidential information, pressure to skip a witness, undue-influence and capacity red flags) where the right move is to escalate to the attorney.
- **Debrief:** the end screen scores each activity, so the trainee and the trainer see where the shift went wrong. Each lab is 5 activities of about 10 minutes, scored out of 100.

The **Knowledge Check** has 20 questions a day with feedback on every answer, scored out of 100.

The **Written Response** has two real situations a day from the lab's client file (a relative calling for confidential information, a status memo for the attorney, a beneficiary offering to witness). The trainee writes what they would say and do.

## Autograders (automatic, no trainer action)
Every graded piece scores itself and lands on the 🏅 Scorecard and the Admin batch scorecard as the trainee works:
- **Practice Lab desk** (`js/cs-practice.js`): each task is scored when it is answered. At the end of the shift the run saves the score, each activity's score (`bestParts`) and each task that lost points (`bestMissed`). The Scorecard row shows them as ⭐ done well, ❌ what was wrong and 💡 to do better.
- **Knowledge Check**: scored per question and saved as the day's best run.
- **Written Response** (`gradeAnswer` in `index.html`): each answer is scored by the key concepts it covers (`takeaways[].keys` in `content/dayN.json`, each a group of words of which any one counts). An answer under 25 words earns at most half. The grader runs by itself 1.5 seconds after the trainee stops typing, once both questions have an answer. The **Check my answers** button grades on demand and shows which concepts are missing. `scripts/build_course.py` checks that every model answer earns full marks.
- **Day result**: the day's score is the average of its graded pieces. A day is **Passed** when its steps are done and every piece is at the pass mark, **80**, or above.

`.github/scripts/desk.cjs` plays every Practice Lab and Knowledge Check through the page with the model answers. Each one must finish at 100/100, save its activity grades and fit the window at every task.

**Legal review:** the slides have not been re-rendered; every day's `updates` is empty. Where a slide is generic (UPC) or outdated, the Practice Lab and Knowledge Check test the current California or federal rule (for example the 2026 federal basic exclusion of $15,000,000 and the $19,000 annual gift exclusion). To correct a slide in the deck, use the slide-correction steps below.

## Edit content
Each day lives in `content/dayN.json` (format: `content/SPEC.md`), which holds:
- the slide text and sections;
- the objectives (`learningOutcomes`);
- the legal `updates`;
- `practiceLab` (the case file and five desk activities), `knowledgeCheck`, and `takeaways` (the Written Response, with the grader's `keys`).

After any edit, rebuild:

    python3 scripts/build_course.py        # validates every day (counts, answer indexes, regexes accept their answers, slide references, desk rules)
    python3 tools/build_platform.py        # writes decks/ep-dayN, handouts, js/cs-course.js, js/ep-practice.js, js/cs-decks.js

Use `--no-images` to skip re-encoding the slide images and the PDF handouts when only text changed.

## Slide corrections
- **Corrections:** `content/slide_revisions/dayN.json`. Each entry is a set of text patches drawn over the original slide.
- **Originals:** `assets/slides/original/dayN/K.webp` is the untouched copy of each corrected slide (never edited). Re-rendering creates it.
- **Re-render:** `python3 tools/revise_slides.py [N:K ...]`. This needs Node with Playwright, plus Pillow. Then add the change to the day's `updates` and run `tools/build_platform.py`.

## Hosting
- **Worker:** the Cloudflare Worker is `estateplanninglawtraining` (`wrangler.json`). Workers Builds deploys every push to `main`.
- **Storage:** the shared `LSH_KV` namespace, under the `ep:` prefix.
- **Portal tickets:** only tickets for the Portal topic `ESTATE PLANNING` are accepted.
- **Secrets on the Worker:** `MASTER_ADMIN_PASSWORD`, and `PORTAL_SSO_SECRET` (the same value the Training Portal signs its tickets with).
- **The Portal side:** the Training Portal needs this course in its LSH Academy Index, pointing at the Worker's address.

## Checks
`.github/workflows/checks.yml` runs the site check, the SSO rules, a Worker dry-run build and the browser smoke, fit and contrast tests. To run them locally, start a fresh server for each run (it keeps trainee records in memory):

    MASTER_ADMIN_PASSWORD=ci-admin PORTAL_SSO_SECRET=ci-portal node .github/scripts/server.mjs 8787 &
    node .github/scripts/smoke.cjs http://localhost:8787/
