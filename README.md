# LSH Estate Planning Law Track

Estate Planning Law Training (5 days) runs on the standard LSH course engine, in the same format as the Business Law, Real Estate Law, Family Law, CM and EA / PA courses:
- the **LSH Nexus** design standard (`css/lsh-nexus.css`, loaded last; visual only): the midnight navy top bar with the gold track title, gold pill buttons, the light canvas with a faint U.S. flag and scales of justice watermark (`img/lsh-nexus-watermark.webp`, drawn by `tools/make_bg.py`), Plus Jakarta Sans with Merriweather headings, and the LSH Legal VA instructor emblem in the corner of the lesson slides;
- big and bold type (`css/ep-bold.css`); the lesson content (every step, the desk, the Knowledge Check, the Written Response, the Objectives page) is set in **League Spartan**, embedded in the platform (`fonts/`, SIL Open Font License) so it never depends on Google Fonts;
- the standard EA PA Scorecard and Admin shell;
- standard routing: trainees sign in once on the LSH Training Portal and open the course from there;
- the one-screen rule: every view fits the window with no scrolling, the page or any panel in it. Long reading content (Case Profile tabs, desk exhibits and the client file, the Written Response, Know Your Tools, the agenda, Day complete) is split into **PAGE X OF Y** pages sized to the window; interactive panes (the desk's task side, the Knowledge Check) set their type a little smaller until they fit (`js/lsh-fit.js`). `.github/scripts/fit.cjs` checks every step, every desk tab and every Case Profile tab at 1366×768, 1920×1080 and 1280×720.

Inside the course, a trainee goes from the Day cards to the day's **Before you start** objectives page, then through the day's steps one at a time. Each slide of the deck is a step, followed by the Practice Lab, the Knowledge Check and the Handouts. The course also has Presenter view with speaker's notes, the 🏅 Scorecard and the Admin batch scorecard.

| Day | Title | Slides | Practice Lab |
|---|---|---|---|
| 1 | Foundations of Estate Planning and the Legal Assistant's Role | 70 | The Delacroix File |
| 2 | Probate, Intestacy, Wills, Trusts and Incapacity Documents | 77 | The Brennan File |
| 3 | Succession Planning, Diverse Families, Retirement Accounts, Elder Law and Trust Funding | 59 | The Takeda File |
| 4 | Wills, Trusts, Execution Formalities and Guardianship | 100 | The Abernathy File |
| 5 | Client Intake, Matter Management and Client Coordination | 97 | The Montoya File |

## The Practice Lab: the role at its desk
Each day's Practice Lab simulates a shift as the estate planning legal assistant (VA) at the fictional **Hollister Estate Planning Group** in Pasadena, California, supervised by **Atty. Eleanor Hollister**, with senior paralegal Marcus Bell and office manager / notary Dana Ortiz. It plays on the **Desk** (`js/cs-practice.js`, `sim.desk`; styled by `css/ep-desk.css`):
- **Left, the desk:** tabs for the activity's assignment, each exhibit (intake notes, emails, deeds, beneficiary forms, draft clauses, calendars) and the 🗂 **Client File** (the people, the asset inventory with totals and how each asset passes, and the key dates).
- **Right, the work:** the simulated clock, the task arriving as it would in real life (an email from the attorney, a call from the client's daughter, a Teams message from the paralegal, a walk-in, a voicemail), and the task itself.
- **Hands-on tasks:** besides single-choice, select-all and ordering tasks, the trainee types real work product checked against the firm's house rules (document file names, email subject lines, client file notes, calendar entries) and works out figures from the exhibits (the probate estate, statutory fees, each beneficiary's share).
- **Judgment:** every day has ethical traps (a client asking for advice, a relative asking for confidential information, pressure to skip a witness, undue-influence and capacity red flags) where the right move is to escalate to the attorney.
- **Debrief:** the end screen scores each activity, so the trainee and the trainer see where the shift went wrong. Each lab is 5 activities of about 10 minutes, scored out of 100.

The **Knowledge Check** has 20 questions a day with feedback on every answer, scored out of 100.

The **Written Response** has two real situations a day from the lab's client file (a relative calling for confidential information, a status memo for the attorney, a beneficiary offering to witness). The trainee writes what they would say and do.

## 🗂 Case Profile
The top bar's **🗂 Case Profile** (also opened from the desk's Client File tab) shows each day's client file as a dossier (`js/ep-case-profile.js`): a hero with the client and the file's epithet, 12 tabs (Read This First, Case Snapshot, Non-Negotiables & Deadlines, Why This Case Is Complex, Parties & Counsel Directory, Standing Case Instructions, Family & Goals, Planning Timeline, Assets & Titling, How Each Asset Passes, Key Documents & Exhibits, Do's and Don'ts). It is generated from the same `practiceLab.caseFile` as the desk (`js/ep-profiles.js`), so the profile and the exercises never disagree.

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
- **Secrets on the Worker:** `MASTER_ADMIN_PASSWORD`, and `PORTAL_SSO_SECRET` (the same value the Training Portal signs its tickets with). Without `MASTER_ADMIN_PASSWORD` the Worker runs in open mode and treats every visitor as an admin.
- **The Portal side:** the Training Portal needs this course in its LSH Academy Index, pointing at the Worker's address.

## Checks
`.github/workflows/checks.yml` runs the site check, the SSO rules, a Worker dry-run build and the browser tests: smoke, fit, the Practice Lab desk (`desk.cjs`), a failed read never saving over a record (`load-fail.cjs`) and contrast. To run them locally, start a fresh server for each run (it keeps trainee records in memory):

    MASTER_ADMIN_PASSWORD=ci-admin PORTAL_SSO_SECRET=ci-portal node .github/scripts/server.mjs 8787 &
    node .github/scripts/smoke.cjs http://localhost:8787/

## 🧑‍💼 Staff edition (self-paced)

LSH staff take this same course from its Staff card on the LSH Training Portal: same site, nothing a trainer runs. The Portal's ticket names the topic `STAFF ESTATE PLANNING`; `worker.js` (`editionEnv`) then keeps their records under `epstaff:`, apart from the trainees', and `js/lsh-staff.js` opens every video, hides rankings, Batch Sheet, Presenter view and trainer feedback, and says staff / admin instead of trainee / trainer. Nothing changes for trainees and trainers. Checked by `.github/scripts/staff-records.mjs` and `staff-walk.cjs`.
