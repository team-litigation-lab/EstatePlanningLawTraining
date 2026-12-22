// 🧪 The Practice & AI crawler: every interactive, graded part of the course, played as a trainee, with each grade checked
// on screen, in the trainee's saved progress, and again after signing back in (a fresh Portal ticket for the same trainee).
//   1. Practice Labs (ep1-sim … ep5-sim): every task answered right; the case-file tabs, the activity list, the score chip,
//      100/100 at the end, progress.practice[<id>] saved and read back.
//   2. Knowledge Checks (d1-check … d5-check): one question answered wrong on purpose (the grid's ✗), the rest right; the
//      saved score; then "Practice again" played perfectly (best 100, 2 runs).
//   3. Written Responses (d1-written … d5-written): 🏅 Check my answers with no API key (the key-concept grade), with a
//      stubbed /api/ai/grade answering 502 (the same fallback), and with a stubbed Claude grade (🤖 cards, saved .ai).
//   4. 📞 AI client calls (js/ep-calls.js): with no key ("not available", Send disabled); with stubbed /api/ai/calls,
//      /api/ai/call and /api/ai/call-grade: a 3-line call on each day, the caller hanging up, the review, the boundary
//      note, progress.aiCalls saved, the best in the hub, Take the call again, Start over, a failed line put back.
//      The call screen, the review and the hub overlay must not scroll at 1366×768 and 1280×720.
//   5. 🏅 The Scorecard and the dashboard reflect the saved practice and written scores.
// The real Anthropic API is never called: the server has no ANTHROPIC_API_KEY, and every AI answer here is a page.route stub.
// Usage: node .github/scripts/crawl-practice.cjs http://localhost:8792/
//   (server: MASTER_ADMIN_PASSWORD=ci-admin PORTAL_SSO_SECRET=ci-portal node .github/scripts/server.mjs 8792)
const { chromium } = require('playwright');
const crypto = require('node:crypto');

const BASE = process.argv[2] || 'http://localhost:8792/';
const ORIGIN = new URL(BASE).origin;
const T0 = Date.now();
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ticket = (t) => { const p = b64u(JSON.stringify(t)); return `${p}.${b64u(crypto.createHmac('sha256', 'portal-sso:ci-portal').update(p).digest())}`; };
// a new trainee each run, so a server kept running between runs never carries an earlier run's grades
const WHO = { first: 'Crawl', last: 'Practice' + crypto.randomBytes(3).toString('hex').replace(/\d/g, (d) => 'abcdefghij'[d]), b: 'B100926' };
const DAYS = [1, 2, 3, 4, 5];
const VIEWPORTS = [{ width: 1366, height: 768 }, { width: 1280, height: 720 }];

const failures = [];
const counts = { labs: 0, labTasks: 0, tabs: 0, checks: 0, checkQuestions: 0, written: 0, writtenModes: 0, calls: 0, callLines: 0, fitChecks: 0, reloads: 0, textScans: 0 };
const fail = (msg) => { failures.push(msg); console.error('  ✗ ' + msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); return !!cond; };
const step = (msg) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0).padStart(3)}s] ${msg}`);

// AI requests allowed to fail: the Worker's 503 with no key, and the errors this crawler stubs on purpose
const expectedErr = new Set();
const aiPath = (u) => { try { const x = new URL(u); return x.origin === ORIGIN && x.pathname.startsWith('/api/ai/') ? x.pathname : null; } catch (e) { return null; } };
const allowed = (url, status) => { const p = aiPath(url); return !!p && (status === 503 || expectedErr.has(p)); };

function watch(page, where) {
  page.on('pageerror', (e) => fail(`${where()}: page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // a failed fetch logs "Failed to load resource"; the response listener below judges those (and allows the expected ones)
    if (/Failed to load resource/.test(m.text())) return;
    fail(`${where()}: console error: ${m.text().slice(0, 300)}`);
  });
  page.on('response', (r) => {
    const u = r.url();
    if (!u.startsWith(ORIGIN) || r.status() < 400) return;
    if (allowed(u, r.status())) return;
    fail(`${where()}: ${r.request().method()} ${new URL(u).pathname} → HTTP ${r.status()}`);
  });
}

// Visible text: no undefined, null or NaN.
async function scanText(page, what) {
  counts.textScans++;
  const hits = await page.evaluate(() => {
    const t = (document.body.innerText || '') + '\n' + [...document.querySelectorAll('input,textarea')].map((e) => e.placeholder || '').join('\n');
    const out = []; const re = /\b(undefined|null|NaN)\b/g; let m;
    while ((m = re.exec(t)) && out.length < 5) out.push(t.slice(Math.max(0, m.index - 50), m.index + 30).replace(/\s+/g, ' '));
    return out;
  });
  for (const h of hits) fail(`${what}: "undefined/null/NaN" in the visible text: …${h}…`);
}
async function noScroll(page, what) {
  counts.fitChecks++;
  const r = await page.evaluate(() => { const b = document.querySelector('#overlay .overlay-body'); return b ? { sh: b.scrollHeight, ch: b.clientHeight } : null; });
  if (!ok(r, `${what}: the overlay is open`)) return;
  ok(r.sh <= r.ch + 2, `${what}: the overlay scrolls (.overlay-body scrollHeight ${r.sh} > clientHeight ${r.ch} + 2)`);
}

async function signIn(page) {
  counts.reloads++;
  await page.goto(BASE + '?ticket=' + encodeURIComponent(ticket({ ...WHO, exp: Date.now() + 5 * 60 * 1000 })));
  await page.waitForFunction(() => window.state && state.progress && state.traineeId && document.querySelector('.day-card'), null, { timeout: 20000 });
}
// the progress save is debounced (600 ms): wait until no save is pending, then until the last one has answered
async function settle(page) {
  await page.waitForTimeout(900);
  await page.waitForLoadState('networkidle').catch(() => {});
}
const prog = (page) => page.evaluate(() => JSON.parse(JSON.stringify(state.progress || {})));
const txt = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);

/* ---------------- 1 & 2: a practice module played through the page ---------------- */
// wrongAt: the index of a choice step to answer wrong on purpose (Knowledge Checks), or -1
async function playPractice(page, day, id, { desk, wrongAt = -1, where, fromIntro = true }) {
  const sel = `#px-${id}`;
  const course = await page.evaluate((id) => { const m = moduleById(id), sim = CS_PRACTICE[m.sim]; return { scen: sim.scenarios.map((s) => ({ title: s.title, n: s.steps.length, ex: (s.exhibits || []).length })), desk: !!sim.desk }; }, id);
  ok(course.desk === desk, `${id}: ${desk ? 'a Practice Lab desk' : 'a Knowledge Check'} as expected`);
  if (fromIntro) {
    if (!(await page.$(`${sel} .px-intro .btn-primary`))) { fail(`${id}: no start button on the intro`); return null; }
    await page.click(`${sel} .px-intro .btn-primary`);
  }
  let lastSi = -1, expected = { e: 0, w: 0 };
  for (let guard = 0; guard < 400; guard++) {
    const w = await page.evaluate((id) => CSPractice.where(id), id);
    if (w.at >= w.n) break;
    const st = w.step, tag = `${where} ${id} task ${w.at + 1}/${w.n}`;
    const scen = await page.evaluate((id) => { const m = moduleById(id), all = CSPractice.steps(CS_PRACTICE[m.sim]); return all[CSPractice.where(id).at].si; }, id);
    if (desk) {
      counts.labTasks++;
      if (scen !== lastSi) {
        // a new activity: it opens on the Assignment; every case-file tab shows text; the activity list and the chip
        const tabs = await page.$$eval(`${sel} .dk-tab`, (b) => b.map((x) => x.textContent.trim()));
        ok(tabs[0] && /Assignment/.test(tabs[0]) && /Client File/.test(tabs[tabs.length - 1]), `${tag}: the case-file tabs are Assignment … Client File (${tabs.join(' | ')})`);
        ok(tabs.length === course.scen[scen].ex + 2, `${tag}: one tab per exhibit (${tabs.length} tabs, ${course.scen[scen].ex} exhibits)`);
        ok(await page.$eval(`${sel} .dk-tab.on`, (b) => /Assignment/.test(b.textContent)).catch(() => false), `${tag}: a new activity opens on its Assignment`);
        for (let k = 0; k < tabs.length; k++) {
          await page.click(`${sel} .dk-tab >> nth=${k}`);
          counts.tabs++;
          const d = await page.$eval(`${sel} .dk-doc`, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
          ok(d.length > 40, `${tag}: the "${tabs[k]}" tab shows text (${d.length} chars)`);
          ok(await page.$eval(`${sel} .dk-tab >> nth=${k}`, (b) => b.classList.contains('on')).catch(() => false), `${tag}: the "${tabs[k]}" tab is marked open`);
        }
        await page.click(`${sel} .dk-tab >> nth=0`);
        const lis = await page.$$eval(`${sel} .nx-acts li`, (l) => l.map((x) => ({ cls: x.className, t: x.textContent.replace(/\s+/g, ' ').trim() })));
        ok(lis.length === course.scen.length, `${tag}: the activity list has ${course.scen.length} activities (${lis.length})`);
        lis.forEach((li, k) => {
          if (k < scen) ok(/\bok\b/.test(li.cls) && /Done · score 100\b/.test(li.t), `${tag}: activity ${k + 1} shows done with score 100 (${li.t})`);
          else if (k === scen) ok(/\bon\b/.test(li.cls) && /In progress/.test(li.t), `${tag}: activity ${k + 1} shows in progress (${li.t})`);
          else ok(/Not started/.test(li.t), `${tag}: activity ${k + 1} shows not started (${li.t})`);
        });
        await scanText(page, tag);
        lastSi = scen;
      }
    } else {
      counts.checkQuestions++;
      const grid = await page.$$eval(`${sel} .nx-qgrid li`, (l) => l.map((x) => ({ cls: x.className, t: x.textContent.trim() })));
      ok(grid.length === w.n, `${tag}: the question grid has ${w.n} cells (${grid.length})`);
      grid.forEach((c, i) => {
        if (i < w.at) { const want = i === wrongAt ? 'bad' : 'ok'; ok(c.cls === want && c.t === (want === 'ok' ? '✓' : '✗'), `${tag}: grid cell ${i + 1} is marked ${want} (${c.cls} "${c.t}")`); }
        else if (i === w.at) ok(c.cls === 'on', `${tag}: grid cell ${i + 1} is the current one (${c.cls})`);
        else ok(c.cls === '' && c.t === String(i + 1), `${tag}: grid cell ${i + 1} is still to go (${c.cls} "${c.t}")`);
      });
      const sum = await txt(page, `${sel} .nx-qsum`);
      const right = w.at - (wrongAt >= 0 && wrongAt < w.at ? 1 : 0), wrong = w.at - right;
      ok(sum && sum.includes(`✓ ${right} right`) && sum.includes(`✗ ${wrong} to review`) && sum.includes(`${w.n - w.at} to go`), `${tag}: the tally reads ${right} right, ${wrong} to review, ${w.n - w.at} to go (${sum})`);
    }
    // the score chip shows the run's score so far
    const chip = await page.$$eval(`${sel} .nx-chip`, (c) => c.map((x) => x.textContent)).catch(() => []);
    const want = expected.w ? Math.round(100 * expected.e / expected.w) : 0;
    ok(chip.some((c) => c.includes(`Score so far: ${want}`)), `${tag}: the score chip reads ${want} (${chip.join(' | ')})`);

    const worth = st.t === 'fields' ? st.fields.length : st.t === 'order' ? st.items.length : 1;
    const wrongHere = w.at === wrongAt;
    if (st.t === 'choice') {
      const k = wrongHere ? st.options.findIndex((o) => !o.ok) : st.options.findIndex((o) => o.ok);
      await page.click(`${sel} .px-opt >> nth=${k}`);
    } else if (st.t === 'fields') { for (let k = 0; k < st.fields.length; k++) await page.fill(`#px-${id}-f${k}`, st.fields[k].answer); await page.click(`${sel} .px-step .btn-primary`); }
    else if (st.t === 'number') { await page.fill(`#px-${id}-n`, String(st.answer)); await page.click(`${sel} .px-step .btn-primary`); }
    else if (st.t === 'order') { for (let k = 0; k < st.items.length; k++) await page.click(`${sel} .px-opts .px-opt:text-is(${JSON.stringify(st.items[k])})`); }
    else { fail(`${tag}: unknown step kind ${st.t}`); return null; }
    expected.e += wrongHere ? 0 : worth; expected.w += worth;
    const fb = await page.$$eval(`${sel} .px-fb, ${sel} .px-order li`, (e) => e.map((x) => ({ bad: x.classList.contains('bad'), t: x.textContent.slice(0, 140) })));
    ok(fb.length > 0, `${tag}: feedback shows after answering`);
    const bad = fb.filter((x) => x.bad);
    if (wrongHere) ok(bad.length > 0, `${tag}: a wrong answer is marked wrong`);
    else ok(!bad.length, `${tag} (${st.t}): the model answer is marked wrong: ${bad.map((x) => x.t).join(' | ')}`);
    if (!(await page.$(`${sel} .px-next .btn-primary`))) { fail(`${tag}: no Next after answering`); return null; }
    await page.click(`${sel} .px-next .btn-primary`);
  }
  const want = Math.round(100 * expected.e / expected.w);
  const score = await page.evaluate((id) => CSPractice.score(id), id);
  ok(score === want, `${where} ${id}: finished at ${score}/100, expected ${want}`);
  const done = await txt(page, `${sel} .px-done h3`);
  ok(done && done.includes(`${want}/100`), `${where} ${id}: the end card shows ${want}/100 (${done})`);
  if (desk) {
    const rows = await page.$$eval(`${sel} .dk-score tr`, (r) => r.map((x) => [...x.cells].map((c) => c.textContent.trim())));
    ok(rows.length === course.scen.length && rows.every((r, k) => r[0] === course.scen[k].title && r[1] === '100'), `${where} ${id}: the end card scores every activity 100 (${rows.map((r) => r.join(' ')).join(' | ')})`);
  }
  await scanText(page, `${where} ${id} end card`);
  return want;
}

// a lab's desk, started (the 📞 Client call button is on the desk, not on its intro)
async function openDesk(page, day) {
  const id = `d${day}-sim`, sel = `#px-${id}`;
  await page.evaluate(({ day, id }) => openModule(day, id), { day, id });
  await page.waitForSelector(`${sel} .px-intro, ${sel} .dk-desk, ${sel} .px-done`);
  if (await page.$(`${sel} .px-done`)) await page.click(`${sel} .px-done .btn`);   // ↻ Practice again
  if (await page.$(`${sel} .px-intro .btn-primary`)) await page.click(`${sel} .px-intro .btn-primary`);
  await page.waitForSelector(`${sel} .nx-call`);
}

/* ---------------- 3: Written Responses ---------------- */
async function openWritten(page, day) {
  const id = `d${day}-written`;
  await page.evaluate(({ day, id }) => openModule(day, id), { day, id });
  await page.waitForSelector('.qa-list');
  return id;
}
async function fillWritten(page, id) {
  // the model answers where the course has them (content/dayN.json), otherwise answers built from the key concepts
  const n = await page.evaluate((id) => {
    const m = moduleById(id);
    m.questions.forEach((q, j) => {
      const keys = (q.keys || []).map((g) => g[0]).join(', ');
      const t = q.modelAnswer || `I would handle this carefully and by the book. I would cover ${keys}. I would not give legal advice, would keep the matter confidential, and would route every legal question to Atty. Hollister, recapping the next steps and documenting the call in the file the same day.`;
      saveAnswer(id, j, t);
    });
    render();
    return m.questions.length;
  }, id);
  await page.waitForTimeout(400);
  const c = await txt(page, '.qa-count');
  ok(c && c.startsWith(`${n}/${n}`), `${id}: the count reads ${n}/${n} answered after filling every page (${c})`);
  return n;
}
async function clickCheck(page) {
  await page.click('.qa-ai-btn');
  await page.waitForFunction(() => { const g = document.querySelector('.qa-grade'); return g && !/is grading/.test(g.textContent) && !window.aiGrading; }, null, { timeout: 15000 });
  await page.waitForTimeout(200);
}

/* ---------------- 4: the AI calls stubs ---------------- */
function callStubs(page, cfg) {
  return Promise.all([
    page.route('**/api/ai/calls', async (route) => {
      const r = await route.fetch();   // the real list, switched on
      const j = await r.json();
      cfg.realCalls = j;
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...j, on: true }) });
    }),
    page.route('**/api/ai/call', async (route) => {
      const body = JSON.parse(route.request().postData() || '{}');
      cfg.callBodies.push(body);
      const me = (body.lines || []).filter((l) => l.who === 'me');
      const last = me[me.length - 1] || {};
      if (/FAIL-LINE/.test(last.text || '')) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'The caller dropped off (stub).' }) });
      await new Promise((r) => setTimeout(r, 150));
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, text: `Caller reply ${me.length} for ${body.id}.`, ended: me.length >= 3 }) });
    }),
    page.route('**/api/ai/call-grade', async (route) => {
      const body = JSON.parse(route.request().postData() || '{}');
      if (cfg.gradeFail) { cfg.gradeFail = false; return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'The review is unavailable (stub).' }) }); }
      cfg.gradeBodies.push(body);
      const g = cfg.nextGrade(body);
      await new Promise((r) => setTimeout(r, 150));
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ...g }) });
    })
  ]);
}
async function sendLine(page, text, what) {
  await page.waitForSelector('#overlay #ec-in:not([disabled])', { timeout: 5000 }).catch(() => fail(`${what}: the reply box is enabled before sending`));
  await page.fill('#overlay #ec-in', text);
  await page.press('#overlay #ec-in', 'Enter');
  counts.callLines++;
}
const callerLines = (page) => page.$$eval('#overlay .ec-line.them:not(.ec-typing)', (l) => l.length).catch(() => 0);
const myLines = (page) => page.$$eval('#overlay .ec-line.me', (l) => l.map((x) => x.textContent)).catch(() => []);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: VIEWPORTS[0] });
  await ctx.route(/canva\.com|drive\.google\.com|fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
  // never the real Anthropic API, whatever the page does
  await ctx.route(/anthropic\.com/, (r) => { fail(`the page called ${r.request().url()}`); r.abort(); });
  const page = await ctx.newPage();
  let where = 'sign-in';
  watch(page, () => where);
  page.on('dialog', (d) => { fail(`${where}: an unexpected dialog: ${d.message()}`); d.dismiss().catch(() => {}); });

  await signIn(page);
  step(`signed in as ${WHO.first} ${WHO.last} (${await page.evaluate(() => state.traineeId)})`);
  const mods = await page.evaluate(() => LN_COURSE.days.map((d) => ({ day: d.day, sims: d.modules.filter((m) => m.kind === 'practice').map((m) => m.id), written: d.modules.filter((m) => m.kind === 'questions').map((m) => m.id) })));
  ok(JSON.stringify(mods.map((m) => m.day)) === JSON.stringify(DAYS), `the course has Days 1–5 (${mods.map((m) => m.day)})`);
  for (const d of mods) ok(d.sims.includes(`d${d.day}-sim`) && d.sims.includes(`d${d.day}-check`) && d.written.includes(`d${d.day}-written`), `Day ${d.day} has its lab, check and written response (${d.sims.concat(d.written)})`);

  /* ---- 1. Practice Labs ---- */
  const kcWant = {};
  for (const day of DAYS) {
    const id = `d${day}-sim`; where = `lab ${id}`;
    await page.evaluate(({ day, id }) => openModule(day, id), { day, id });
    await page.waitForSelector(`#px-${id} .px-intro`);
    const s = await playPractice(page, day, id, { desk: true, where: 'lab' });
    counts.labs++;
    const p = await prog(page);
    const rec = (p.practice || {})[id];
    ok(rec && rec.best === 100 && rec.last === 100 && rec.runs === 1, `${id}: progress.practice saved {best:100,last:100,runs:1} (${JSON.stringify(rec && { best: rec.best, last: rec.last, runs: rec.runs })})`);
    ok(rec && Array.isArray(rec.bestParts) && rec.bestParts.length && rec.bestParts.every((x) => x.score === 100), `${id}: the activity scores are saved (bestParts)`);
    step(`lab ${id}: ${s}/100`);
  }
  await settle(page);
  where = 'reload after the labs';
  await signIn(page);
  {
    const p = await prog(page);
    for (const day of DAYS) { const r = (p.practice || {})[`d${day}-sim`]; ok(r && r.best === 100, `d${day}-sim: the best score 100 is read back after signing in again (${JSON.stringify(r && r.best)})`); }
    await page.evaluate(() => openModule(1, 'd1-sim'));
    await page.waitForSelector('#px-d1-sim .px-intro');
    ok(/your best so far: 100/.test(await txt(page, '#px-d1-sim .px-intro')), 'd1-sim: the intro shows "your best so far: 100" after signing in again');
  }
  step('labs read back after signing in again');

  /* ---- 2. Knowledge Checks ---- */
  for (const day of DAYS) {
    const id = `d${day}-check`; where = `check ${id}`;
    await page.evaluate(({ day, id }) => openModule(day, id), { day, id });
    await page.waitForSelector(`#px-${id} .px-intro`);
    const wrongAt = await page.evaluate((id) => CSPractice.steps(CS_PRACTICE[moduleById(id).sim]).findIndex((x, i) => i >= 1 && x.st.t === 'choice'), id);
    const s1 = await playPractice(page, day, id, { desk: false, wrongAt, where: 'check run 1' });
    let rec = ((await prog(page)).practice || {})[id];
    ok(rec && rec.best === s1 && rec.last === s1 && rec.runs === 1, `${id}: run 1 saved at ${s1} (${JSON.stringify(rec && { best: rec.best, last: rec.last, runs: rec.runs })})`);
    ok(s1 < 100, `${id}: a wrong answer costs points (${s1})`);
    // ↻ Practice again, perfectly
    await page.click(`#px-${id} .px-done .btn`);
    await page.waitForSelector(`#px-${id} .nx-qgrid`);
    const before = await page.evaluate((id) => CSPractice.where(id), id);
    ok(before.at === 0 && before.started, `${id}: Practice again starts over at question 1`);
    const s2 = await playPractice(page, day, id, { desk: false, where: 'check run 2', fromIntro: false });
    rec = ((await prog(page)).practice || {})[id];
    ok(rec && rec.best === 100 && rec.last === 100 && rec.runs === 2, `${id}: run 2 saved (best 100, last 100, 2 runs) (${JSON.stringify(rec && { best: rec.best, last: rec.last, runs: rec.runs })})`);
    ok(/Your best: 100 \(2 runs\)/.test(await txt(page, `#px-${id} .px-done`)), `${id}: the end card shows "Your best: 100 (2 runs)"`);
    kcWant[id] = s1;
    counts.checks++;
    step(`check ${id}: ${s1}/100, then ${s2}/100`);
  }

  /* ---- 3a/3c. Written Responses: no key, then a stubbed 502 ---- */
  let toastSeen = '';
  for (const day of DAYS) {
    where = `written d${day} (no key)`;
    const id = await openWritten(page, day);
    const n = await fillWritten(page, id);
    await page.waitForTimeout(1700);   // the auto-grader runs a moment after typing stops
    const auto = ((await prog(page)).answerGrades || {})[id];
    ok(auto && auto.auto && typeof auto.score === 'number', `${id}: the auto-grader saved a grade once every question had an answer`);
    await clickCheck(page);
    const g = await txt(page, '.qa-grade');
    ok(/key concepts/.test(g || ''), `${id} (no key): the grade falls back to key concepts (${g})`);
    ok(!/undefined|NaN/.test(g || ''), `${id}: the grade line reads cleanly (${g})`);
    toastSeen = await txt(page, '#toast');
    ok(/AI grading unavailable/.test(toastSeen || ''), `${id} (no key): the toast says AI grading is unavailable (${toastSeen})`);
    let rec = ((await prog(page)).answerGrades || {})[id];
    ok(rec && !rec.ai && rec.total > 0 && typeof rec.score === 'number', `${id} (no key): a key-concept grade is saved with no .ai (${JSON.stringify(rec && { score: rec.score, ai: !!rec.ai })})`);
    const fbs = await page.$$eval('.qa-list .qa-fb', (e) => e.map((x) => x.textContent));
    ok(fbs.length === n && fbs.every((t) => /key concepts/.test(t)), `${id} (no key): each answer has key-concept feedback (${fbs.length}/${n})`);
    ok(!(await page.$('.qa-list .qa-ai')), `${id} (no key): no Claude feedback cards`);
    await scanText(page, where);

    // 3c: Claude is down (502): the same fallback
    where = `written d${day} (AI 502)`;
    expectedErr.add('/api/ai/grade');
    await page.route('**/api/ai/grade', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'Claude is busy (stub)' }) }));
    await clickCheck(page);
    const g2 = await txt(page, '.qa-grade');
    ok(/key concepts/.test(g2 || '') && !/Claude/.test(g2 || ''), `${id} (502): the grade falls back to key concepts (${g2})`);
    rec = ((await prog(page)).answerGrades || {})[id];
    ok(rec && !rec.ai, `${id} (502): no .ai is saved`);
    ok(await page.$eval('.qa-ai-btn', (b) => !b.disabled).catch(() => false), `${id} (502): the Check button is usable again`);
    await page.unroute('**/api/ai/grade');
    expectedErr.delete('/api/ai/grade');
    counts.written++; counts.writtenModes += 2;
  }
  step('written responses: key-concept fallback with no key and with a 502');

  /* ---- 4a. AI calls with no key ---- */
  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    const tag = `${vp.width}×${vp.height}`;
    where = `calls, no key, ${tag}`;
    const real = await page.evaluate(async () => { const r = await fetch('/api/ai/calls', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + state.authToken }, body: '{}' }); return { status: r.status, j: await r.json() }; });
    ok(real.status === 200 && real.j.on === false && Array.isArray(real.j.calls) && real.j.calls.length === 5, `the real /api/ai/calls answers on:false with 5 calls (${real.status}, on:${real.j.on}, ${(real.j.calls || []).length})`);
    ok((real.j.calls || []).every((c) => !('persona' in c) && !('facts' in c)), '/api/ai/calls sends no caller persona or hidden facts');
    await openDesk(page, 1);
    await page.click('#px-d1-sim .nx-call');
    await page.waitForSelector('#overlay .ec-wrap');
    ok(await page.$('#overlay .ec-off'), `${tag}: the call shows the "not available" note with no key`);
    ok(/aren't available/.test(await txt(page, '#overlay .ec-off') || ''), `${tag}: the note says AI calls aren't available`);
    ok(await page.$eval('#overlay #ec-in', (e) => e.disabled), `${tag}: the reply box is disabled with no key`);
    ok(await page.$eval('#overlay .ec-say .btn-primary', (e) => e.disabled), `${tag}: Send is disabled with no key`);
    ok(await page.$eval('#overlay .ec-end', (e) => e.disabled), `${tag}: End call is disabled before the call starts`);
    await noScroll(page, `${tag} call screen (no key)`);
    await scanText(page, where);
    // the hub: a Client call item on each day
    await page.evaluate(() => { closeOverlay(); CSPractice.hub(); });
    await page.waitForSelector('#overlay .nx-hub');
    const items = await page.$$eval('#overlay .nx-hub-b', (b) => b.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    ok(items.filter((t) => /Client call/.test(t)).length === 5, `${tag}: the hub has a Client call item for each day (${items.filter((t) => /Client call/.test(t)).length})`);
    ok(items.filter((t) => /Client call/.test(t)).every((t) => /not tried/.test(t)), `${tag}: every Client call reads "not tried" before any call`);
    ok(items.filter((t) => /Client call/.test(t)).length + 10 === items.length, `${tag}: the hub lists 5 labs, 5 checks and 5 calls (${items.length})`);
    ok(items.filter((t) => !/Client call/.test(t)).every((t) => /best 100\b/.test(t)), `${tag}: the hub shows every lab's and check's saved best of 100`);
    await noScroll(page, `${tag} hub overlay`);
    await scanText(page, `${tag} hub`);
    // from the hub, a Client call opens the call (still off)
    await page.click('#overlay .nx-hub-b:has-text("Client call") >> nth=2');
    await page.waitForSelector('#overlay .ec-wrap');
    ok(/Before the surgery|Kenji/.test(await txt(page, '#overlay') || ''), `${tag}: the hub's Day 3 Client call opens Day 3's caller`);
    ok(await page.$eval('#overlay #ec-in', (e) => e.disabled), `${tag}: the reply box stays disabled with no key (from the hub)`);
    // ← Every call
    await page.click('#overlay .ec-brief .btn');
    await page.waitForSelector('#overlay .ec-list');
    ok((await page.$$('#overlay .ec-pick')).length === 5 && await page.$('#overlay .ec-off'), `${tag}: Every call lists 5 calls with the not-available note`);
    await noScroll(page, `${tag} every-call menu`);
    await page.evaluate(() => closeOverlay());
  }
  await page.setViewportSize(VIEWPORTS[0]);
  step('AI calls with no key');

  /* ---- 3b + 4b. Stubbed Claude: written grades and calls ---- */
  const cfg = { callBodies: [], gradeBodies: [], realCalls: null, nextGrade: null };
  const grades = {};
  cfg.nextGrade = (body) => grades[body.id].shift() || { score: 1, done: [], missed: [], boundary: '', feedback: 'extra grade (stub)' };
  await callStubs(page, cfg);
  const aiGradeBodies = [];
  expectedErr.add('/api/ai/call');   // the error line test, below
  await page.route('**/api/ai/grade', async (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    aiGradeBodies.push(body);
    const n = (body.questions || []).length;
    await new Promise((x) => setTimeout(x, 200));
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, score: 88, model: 'claude-stub', summary: 'Solid answers overall (stub).',
      questions: Array.from({ length: n }, (_, j) => ({ score: j ? 76 : 95, covered: ['Stayed in role', 'Routed to the attorney'], missing: j ? ['Recap the next steps'] : [], feedback: `Feedback for answer ${j + 1} (stub).` })) }) });
  });
  where = 'reload for the AI stubs';
  await signIn(page);   // EPCalls keeps the calls list it first loaded: a fresh page reads the stubbed one

  for (const day of DAYS) {
    where = `written d${day} (Claude stub)`;
    const id = await openWritten(page, day);
    await clickCheck(page);
    const g = await txt(page, '.qa-grade');
    ok(/88\/100/.test(g || '') && /graded by Claude/.test(g || '') && /Solid answers overall/.test(g || ''), `${id} (Claude): the grade line shows 88/100, "graded by Claude" and the summary (${g})`);
    const n = await page.evaluate((id) => moduleById(id).questions.length, id);
    const cards = await page.$$eval('.qa-list .qa-fb.qa-ai', (e) => e.map((x) => ({ ok: x.classList.contains('ok'), t: x.textContent })));
    ok(cards.length === n, `${id} (Claude): one 🤖 feedback card per answer (${cards.length}/${n})`);
    if (cards[0]) ok(cards[0].ok && /95\/100/.test(cards[0].t) && /Feedback for answer 1/.test(cards[0].t) && /Stayed in role/.test(cards[0].t), `${id} (Claude): the first card shows its score, feedback and what was covered`);
    if (cards[1]) ok(!cards[1].ok && /76\/100/.test(cards[1].t) && /Recap the next steps/.test(cards[1].t), `${id} (Claude): the second card shows a lower score and what was missed`);
    const body = aiGradeBodies[aiGradeBodies.length - 1] || {};
    const ans = ((await prog(page)).answers || {})[id] || [];
    ok(body.answers && body.answers.length === n && body.answers.every((a, j) => a === ans[j]) && body.questions.every((q) => q.q && Array.isArray(q.keys)), `${id} (Claude): the request carries every question with its keys and every saved answer`);
    const rec = ((await prog(page)).answerGrades || {})[id];
    ok(rec && rec.score === 88 && rec.auto === false && rec.ai && rec.ai.model === 'claude-stub' && Array.isArray(rec.ai.per) && rec.ai.per.length === n, `${id} (Claude): answerGrades.ai is saved (${JSON.stringify(rec && { score: rec.score, model: rec.ai && rec.ai.model })})`);
    ok(/Claude graded your answers: 88\/100/.test(await txt(page, '#toast') || ''), `${id} (Claude): the toast reports Claude's grade`);
    await scanText(page, where);
    counts.writtenModes++;
  }
  step('written responses graded by the Claude stub');

  // the calls: a grade per day, then a second, lower one for Day 1
  for (const day of DAYS) grades[`call-d${day}`] = [{ score: 60 + day * 6, done: [`Greeted with the firm's name (day ${day})`, 'Took a message'], missed: ['Recap the next steps'], boundary: `Told the caller what the attorney would decide (day ${day}).`, feedback: `Good start on day ${day} (stub).` }];
  grades['call-d1'].push({ score: 40, done: [], missed: ['Gave legal advice'], boundary: '', feedback: 'A weaker second call (stub).' });

  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    const tag = `${vp.width}×${vp.height}`;
    const daysHere = vp === VIEWPORTS[0] ? DAYS : [];
    for (const day of daysHere) {
      const cid = `call-d${day}`; where = `call ${cid} (${tag})`;
      await openDesk(page, day);
      await page.click(`#px-d${day}-sim .nx-call`);
      await page.waitForSelector('#overlay .ec-ring');
      ok(!(await page.$('#overlay .ec-off')), `${cid}: no "not available" note once calls are on`);
      ok(await page.$eval('#overlay #ec-in', (e) => !e.disabled), `${cid}: the reply box is enabled`);
      ok(await page.$eval('#overlay .ec-end', (e) => e.disabled), `${cid}: End call stays disabled before two lines`);
      const pub = (cfg.realCalls.calls || []).find((c) => c.id === cid);
      ok(pub && (await txt(page, '#overlay .ec-brief')).includes(pub.caller), `${cid}: the brief names the caller`);
      await noScroll(page, `${tag} ${cid} ringing`);
      for (let k = 1; k <= 3; k++) {
        const before = await callerLines(page);
        await sendLine(page, `Hollister Estate Planning Group, line ${k} for ${cid}.`, `${cid} line ${k}`);
        await page.waitForFunction((n) => document.querySelectorAll('#overlay .ec-line.them:not(.ec-typing)').length > n, before, { timeout: 5000 }).catch(() => fail(`${cid}: the caller's reply ${k} shows`));
        const mine = await myLines(page);
        ok(mine.length === k && mine[k - 1].includes(`line ${k} for ${cid}`), `${cid}: my line ${k} shows in the log (${mine.length})`);
        ok(/Caller reply/.test((await page.$$eval('#overlay .ec-line.them', (l) => l.map((x) => x.textContent))).pop() || ''), `${cid}: the caller's line ${k} shows`);
        if (k < 3) ok(await page.$eval('#overlay #ec-in', (e) => !e.disabled && e.value === ''), `${cid}: the reply box is cleared and ready after line ${k}`);
      }
      const sent = cfg.callBodies[cfg.callBodies.length - 1] || {};
      ok(sent.id === cid && sent.lines && sent.lines.length === 5 && sent.lines[4].who === 'me', `${cid}: /api/ai/call gets the call id and the whole conversation (${sent.lines && sent.lines.length} lines)`);
      ok(/hung up/.test(await txt(page, '#overlay .ec-sys') || ''), `${cid}: the caller hanging up shows (.ec-sys)`);
      ok(await page.$eval('#overlay #ec-in', (e) => e.disabled) && await page.$eval('#overlay .ec-say .btn-primary', (e) => e.disabled), `${cid}: no more lines after the caller hangs up`);
      ok(/Call ended/.test(await txt(page, '#overlay .ec-ph') || ''), `${cid}: the phone header reads "Call ended"`);
      await noScroll(page, `${tag} ${cid} after the call`);
      await scanText(page, where);
      ok(await page.$eval('#overlay .ec-end', (e) => !e.disabled), `${cid}: End call is enabled after the caller hangs up`);
      await page.click('#overlay .ec-end');
      await page.waitForSelector('#overlay .ec-res', { timeout: 8000 }).catch(() => fail(`${cid}: the review shows after End call`));
      const want = 60 + day * 6;
      ok((await txt(page, '#overlay .ec-score b')) === String(want), `${cid}: the review shows ${want}`);
      ok(/Role boundary/.test(await txt(page, '#overlay .ec-bound') || ''), `${cid}: a non-empty boundary shows .ec-bound`);
      ok(/Best \d+ · 1 call\b/.test(await txt(page, '#overlay .ec-score em') || ''), `${cid}: the review shows the best and 1 call (${await txt(page, '#overlay .ec-score em')})`);
      ok((await page.$$('#overlay .ec-cols ul.ok li')).length === 2 && (await page.$$('#overlay .ec-cols ul:not(.ok) li')).length === 1, `${cid}: the review lists what was done and missed`);
      ok(/\(6 lines\)/.test(await txt(page, '#overlay .ec-tr summary') || ''), `${cid}: the transcript has 6 lines`);
      await noScroll(page, `${tag} ${cid} review`);
      await scanText(page, `${where} review`);
      const gb = cfg.gradeBodies[cfg.gradeBodies.length - 1] || {};
      ok(gb.id === cid && (gb.lines || []).length === 6, `${cid}: /api/ai/call-grade gets the whole call (${(gb.lines || []).length} lines)`);
      const rec = ((await prog(page)).aiCalls || {})[cid];
      ok(rec && rec.best === want && rec.last === want && rec.runs === 1 && rec.boundary && Array.isArray(rec.done), `${cid}: progress.aiCalls saved (${JSON.stringify(rec && { best: rec.best, last: rec.last, runs: rec.runs })})`);
      counts.calls++;

      // 📞 Take the call again → a fresh call
      await page.click('#overlay .ec-res .btn-primary');
      await page.waitForSelector('#overlay .ec-ring');
      ok((await myLines(page)).length === 0 && await page.$eval('#overlay #ec-in', (e) => !e.disabled), `${cid}: Take the call again starts a fresh call`);
      // ↺ Start over, part-way through
      await sendLine(page, 'A line before starting over.', `${cid} start over`);
      await page.waitForFunction(() => document.querySelectorAll('#overlay .ec-line.them:not(.ec-typing)').length >= 1, null, { timeout: 5000 }).catch(() => fail(`${cid}: the caller answers before Start over`));
      await page.click('#overlay .ec-acts .btn-ghost:has-text("Start over")');
      await page.waitForSelector('#overlay .ec-ring');
      ok((await myLines(page)).length === 0, `${cid}: Start over clears the call`);
      // a failed line: the error shows and the line goes back in the box
      await sendLine(page, 'An opening line.', `${cid} error`);
      await page.waitForFunction(() => document.querySelectorAll('#overlay .ec-line.them:not(.ec-typing)').length >= 1, null, { timeout: 5000 }).catch(() => {});
      const failText = `FAIL-LINE: this one does not get through (${cid}).`;
      await sendLine(page, failText, `${cid} error line`);
      await page.waitForSelector('#overlay .ec-err', { timeout: 5000 }).catch(() => fail(`${cid}: a failed line shows .ec-err`));
      ok(/dropped off \(stub\)/.test(await txt(page, '#overlay .ec-err') || '') && /wasn't sent/.test(await txt(page, '#overlay .ec-err') || ''), `${cid}: the error explains the line wasn't sent (${await txt(page, '#overlay .ec-err')})`);
      await page.waitForTimeout(100);
      ok(await page.$eval('#overlay #ec-in', (e) => e.value), `${cid}: the failed line is put back in the box`);
      ok((await page.$eval('#overlay #ec-in', (e) => e.value)) === failText, `${cid}: the box holds exactly the failed line`);
      ok((await myLines(page)).length === 1, `${cid}: the failed line is taken out of the log (${(await myLines(page)).length} of mine)`);
      await noScroll(page, `${tag} ${cid} with an error`);
      await scanText(page, `${where} error`);
      // send it again without the failure marker: the call carries on
      await sendLine(page, 'Sorry, let me say that again.', `${cid} retry`);
      await page.waitForFunction(() => document.querySelectorAll('#overlay .ec-line.them:not(.ec-typing)').length >= 2, null, { timeout: 5000 }).catch(() => fail(`${cid}: the call carries on after an error`));
      ok(!(await page.$('#overlay .ec-err')), `${cid}: the error clears on the next line`);
      await page.evaluate(() => closeOverlay());
      step(`call ${cid}: ${want}/100, again, start over, error line`);
    }

    // Day 1 again, a lower grade: the best stays, the last and runs move; an empty boundary shows no note
    if (vp === VIEWPORTS[0]) {
      where = `call call-d1 second run (${tag})`;
      await page.evaluate(() => EPCalls.open(1));
      await page.waitForSelector('#overlay .ec-ring');
      await sendLine(page, 'Hello, second call.', 'call-d1 run 2');
      await page.waitForFunction(() => document.querySelectorAll('#overlay .ec-line.them:not(.ec-typing)').length >= 1, null, { timeout: 5000 }).catch(() => {});
      ok(await page.$eval('#overlay .ec-end', (e) => e.disabled), 'call-d1: End call stays disabled after one line');
      await sendLine(page, 'Let me take a message.', 'call-d1 run 2');
      await page.waitForFunction(() => document.querySelectorAll('#overlay .ec-line.them:not(.ec-typing)').length >= 2, null, { timeout: 5000 }).catch(() => {});
      ok(!(await page.$('#overlay .ec-sys')), 'call-d1: the caller has not hung up after two lines');
      // the review fails once (502): the error shows, nothing is saved, and the call (not hung up) carries on
      expectedErr.add('/api/ai/call-grade'); cfg.gradeFail = true;
      await page.click('#overlay .ec-end');
      await page.waitForSelector('#overlay .ec-err', { timeout: 5000 }).catch(() => fail('call-d1: a failed review shows .ec-err'));
      ok(/review is unavailable/.test(await txt(page, '#overlay .ec-err') || ''), `call-d1: the failed review's error shows (${await txt(page, '#overlay .ec-err')})`);
      ok(!(await page.$('#overlay .ec-res')) && await page.$eval('#overlay #ec-in', (e) => !e.disabled), 'call-d1: after a failed review the call is still open and the reply box usable');
      ok(await page.$eval('#overlay .ec-end', (e) => !e.disabled && /End call/.test(e.textContent)), 'call-d1: End call can be pressed again after a failed review');
      ok((((await prog(page)).aiCalls || {})['call-d1'] || {}).runs === 1, 'call-d1: a failed review saves nothing');
      expectedErr.delete('/api/ai/call-grade');
      await page.click('#overlay .ec-end');   // the trainee ends the call
      await page.waitForSelector('#overlay .ec-res', { timeout: 8000 });
      ok((await txt(page, '#overlay .ec-score b')) === '40' && !(await page.$('#overlay .ec-bound')), 'call-d1 run 2: 40 with no boundary note');
      ok(/Best 66 · 2 calls/.test(await txt(page, '#overlay .ec-score em') || ''), `call-d1 run 2: the review shows "Best 66 · 2 calls" (${await txt(page, '#overlay .ec-score em')})`);
      const rec = ((await prog(page)).aiCalls || {})['call-d1'];
      ok(rec && rec.best === 66 && rec.last === 40 && rec.runs === 2, `call-d1 run 2: saved best 66, last 40, 2 runs (${JSON.stringify(rec && { best: rec.best, last: rec.last, runs: rec.runs })})`);
      // Every call: each call's best
      await page.click('#overlay .ec-res .btn-ghost');
      await page.waitForSelector('#overlay .ec-list');
      const bests = await page.$$eval('#overlay .ec-best', (e) => e.map((x) => x.textContent.trim()));
      ok(JSON.stringify(bests) === JSON.stringify(DAYS.map((d) => `best ${60 + d * 6}`)), `Every call shows each call's best (${bests.join(' | ')})`);
      await noScroll(page, `${tag} every-call menu (calls on)`);
      await page.evaluate(() => closeOverlay());
    }
    // the hub shows each call's best; the hub and the call screen fit
    where = `hub with calls (${tag})`;
    await page.evaluate(() => CSPractice.hub());
    await page.waitForSelector('#overlay .nx-hub');
    const calls = await page.$$eval('#overlay .nx-hub-b', (b) => b.map((x) => x.textContent.replace(/\s+/g, ' ').trim()).filter((t) => /Client call/.test(t)));
    ok(calls.length === 5 && calls.every((t, i) => t.includes(`best ${60 + (i + 1) * 6}`)), `${tag}: the hub shows each call's best (${calls.join(' | ')})`);
    await noScroll(page, `${tag} hub overlay with scores`);
    await scanText(page, where);
    // a full call screen at this size: a long conversation still fits (the log scrolls inside, not the overlay)
    await page.click('#overlay .nx-hub-b:has-text("Client call") >> nth=4');
    await page.waitForSelector('#overlay .ec-ring');
    await noScroll(page, `${tag} call screen from the hub`);
    for (let k = 1; k <= 3; k++) {
      await sendLine(page, `A longer line number ${k}: `.padEnd(400, 'so I can see the log fill up and stay inside the phone. '), `fit ${tag}`);
      await page.waitForFunction((n) => document.querySelectorAll('#overlay .ec-line.them:not(.ec-typing)').length >= n, k, { timeout: 5000 }).catch(() => {});
    }
    await noScroll(page, `${tag} call screen with a long conversation`);
    await page.click('#overlay .ec-end');
    await page.waitForSelector('#overlay .ec-res', { timeout: 8000 }).catch(() => fail(`${tag}: the review shows`));
    await noScroll(page, `${tag} call review`);
    await page.evaluate(() => closeOverlay());
  }
  await page.setViewportSize(VIEWPORTS[0]);
  step('AI calls with stubs');

  /* ---- read back after signing in again, then 5. the Scorecard ---- */
  await settle(page);
  where = 'final sign-in';
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await signIn(page);
  const P = await prog(page);
  for (const day of DAYS) {
    const s = (P.practice || {})[`d${day}-sim`], c = (P.practice || {})[`d${day}-check`], w = (P.answerGrades || {})[`d${day}-written`], a = (P.aiCalls || {})[`call-d${day}`];
    ok(s && s.best === 100, `Day ${day}: the lab's 100 is read back`);
    ok(c && c.best === 100 && c.runs === 2, `Day ${day}: the check's best 100 (2 runs) is read back`);
    ok(w && w.ai && w.score === 88, `Day ${day}: the written response's Claude grade is read back (${w && w.score})`);
    // the last call of day 5 (the fit check at 1366×768 and 1280×720) graded 1 from the fallback stub; its best stays
    ok(a && a.best === 60 + day * 6, `Day ${day}: the call's best ${60 + day * 6} is read back (${a && a.best})`);
  }
  // the Written Response page shows the saved Claude grade after signing in again
  where = 'written after signing in again';
  await openWritten(page, 2);
  ok(/88\/100/.test(await txt(page, '.qa-grade') || '') && /graded by Claude/.test(await txt(page, '.qa-grade') || ''), 'd2-written: the Claude grade shows after signing in again');
  ok((await page.$$('.qa-list .qa-ai')).length === 2, 'd2-written: the 🤖 cards show after signing in again');
  // the hub after signing in again (no stubs: calls are off again, the bests still show)
  await page.evaluate(() => CSPractice.hub());
  await page.waitForSelector('#overlay .nx-hub');
  const hubCalls = await page.$$eval('#overlay .nx-hub-b', (b) => b.map((x) => x.textContent.replace(/\s+/g, ' ').trim()).filter((t) => /Client call/.test(t)));
  ok(hubCalls.every((t, i) => t.includes(`best ${60 + (i + 1) * 6}`)), `the hub shows each call's best after signing in again (${hubCalls.join(' | ')})`);
  await page.evaluate(() => closeOverlay());

  where = 'scorecard';
  const sc = await page.evaluate(() => CSScore.compute(state.trainee, state.progress));
  for (const d of sc.days) {
    const pr = d.pieces.filter((p) => p.kind === 'practice'), q = d.pieces.find((p) => p.kind === 'questions');
    ok(pr.length === 2 && pr.every((p) => p.score === 100), `Scorecard day ${d.day}: both practice pieces at 100 (${pr.map((p) => p.score)})`);
    ok(q && q.score === 88, `Scorecard day ${d.day}: the written response at 88 (${q && q.score})`);
    ok(d.score === Math.round((100 + 100 + 88) / 3), `Scorecard day ${d.day}: the day score is ${Math.round(288 / 3)} (${d.score})`);
  }
  await page.evaluate(() => goto('scorecard'));
  await page.waitForTimeout(1500);
  const scText = await page.evaluate(() => document.querySelector('#app, main, body').innerText);
  ok(scText.length > 200, 'the Scorecard page renders');
  ok((scText.match(/\b100\b/g) || []).length >= 10, `the Scorecard shows the practice scores of 100 (${(scText.match(/\b100\b/g) || []).length} found)`);
  ok(/\b88\b/.test(scText), 'the Scorecard shows the written score 88');
  ok(/\b96\b/.test(scText), 'the Scorecard shows the day score 96');
  await scanText(page, 'Scorecard');
  // the trainee's card rows: why each score
  const rows = await page.evaluate(() => { const S = window.state; return CSScore.rowsOf(LN_COURSE.days[0], S.trainee, S.progress).map((r) => ({ name: r.name, sub: r.sub, score: r.score, why: r.why.join(' ') })); });
  ok(rows.length === 3 && rows.every((r) => typeof r.score === 'number'), `Scorecard rows for Day 1 are scored (${JSON.stringify(rows.map((r) => r.score))})`);
  const wr = rows.find((r) => /Process questions/.test(r.sub));
  if (wr) ok(!/key concepts covered/.test(wr.why) || /Claude/.test(wr.why), `Scorecard: the Claude-graded written response is explained as Claude's grade, not by key concepts ("${wr.why.slice(0, 160)}")`);
  // the dashboard's stats band
  where = 'dashboard';
  await page.evaluate(() => goto('dashboard'));
  await page.waitForSelector('.day-card');
  const dash = await page.evaluate(() => document.body.innerText);
  ok(/Day score 96%/.test(dash), `the dashboard's Day cards show "Day score 96%"`);
  await scanText(page, 'dashboard');

  await browser.close();
  const secs = ((Date.now() - T0) / 1000).toFixed(0);
  if (failures.length) {
    const uniq = [...new Set(failures)];
    console.error(`\nFAILED: ${uniq.length} problem${uniq.length === 1 ? '' : 's'} (${secs} s):\n` + uniq.map((f) => ' - ' + f).join('\n'));
    process.exit(1);
  }
  console.log(`OK: ${counts.labs} Practice Labs (${counts.labTasks} tasks, ${counts.tabs} case-file tabs), ${counts.checks} Knowledge Checks (${counts.checkQuestions} questions over 2 runs each), ${counts.written} Written Responses × ${counts.writtenModes / counts.written} grading paths, ${counts.calls} AI client calls (${counts.callLines} lines), ${counts.fitChecks} no-scroll checks, ${counts.textScans} text scans, ${counts.reloads} sign-ins; saved and read back, Scorecard consistent (${secs} s).`);
})().catch((e) => { console.error('Crawler crashed:', e && e.stack || e); if (failures.length) console.error([...new Set(failures)].map((f) => ' - ' + f).join('\n')); process.exit(1); });
