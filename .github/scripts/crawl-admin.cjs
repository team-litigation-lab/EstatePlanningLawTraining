// 🛡 Admin & security crawler.
//
// Local mode (default), against .github/scripts/server.mjs started with MASTER_ADMIN_PASSWORD=ci-admin and
// PORTAL_SSO_SECRET=ci-portal:
//   node .github/scripts/crawl-admin.cjs http://localhost:8793/
//   1. the access rules, straight against the Worker's API: no token, a forged or expired token, a trainee's token and the
//      admin's, on every /api/storage/* and /api/ai/* endpoint; /api/ai/calls gives the callers' public fields only (never a
//      persona or the hidden facts); the Worker's own files are not served; GET /api/* is 405.
//   2. seed data: trainees signed in with Portal tickets (separate browsers); one plays the Day 1 Knowledge Check with the
//      page's own functions and saves Written Response answers, so Admin has rows with scores.
//   3. every Admin screen: 🏅 Scorecard (Scorecards · Rankings & Progress Report · Trainees & Actions), View Detail and
//      ✍️ Answers, the batch picker and Include archived, the three exports (each must download), Revoke / ♻ Restore and
//      📦 Archive This Batch / ↩ Restore batch on a throwaway trainee only, 🛡 Admin Master Control (Trainee Files, Videos,
//      Course Links), 📞 the AI client calls list, and 🤖 AI check with no key and with /api/ai/check stubbed as working.
//   Any page error or console error fails the crawl.
//
// Live mode: a credential-free health check of production. It never signs in, never writes and never reaches AI: the only
// POSTs are /api/auth/status and requests with no token, which the Worker must refuse before touching storage or AI.
//   node .github/scripts/crawl-admin.cjs --live https://estateplanninglawtraining.legalsupporthelp.workers.dev/
//
// Exit code 1 with a list of failures on any problem; "OK: …" with counts otherwise.
const { chromium } = require('playwright');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const LIVE = args.includes('--live');
const BASE = (args.find((a) => !a.startsWith('--')) || (LIVE ? 'https://estateplanninglawtraining.legalsupporthelp.workers.dev/' : 'http://localhost:8793/')).replace(/\/?$/, '/');
const ROOT = path.resolve(__dirname, '..', '..');
const T0 = Date.now();

const fails = [], warns = [];
let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) fails.push(msg); return !!cond; };
const warn = (msg) => warns.push(msg);
// One section at a time: a section that throws is one failure, and the crawl goes on with the next.
async function section(name, fn) {
  const t = Date.now();
  try { await fn(); } catch (e) { fails.push(`${name}: ${String(e && e.message || e).split('\n')[0]}`); }
  console.log(`  · ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
}

const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ticket = (t) => { const p = b64u(JSON.stringify(t)); return `${p}.${b64u(crypto.createHmac('sha256', 'portal-sso:ci-portal').update(p).digest())}`; };
const url = (p) => new URL(p.replace(/^\//, ''), BASE).href;
async function post(p, body, tok) {
  const r = await fetch(url(p), { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: JSON.stringify(body || {}) });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch (e) { /* not JSON */ }
  return { status: r.status, j, text };
}
async function get(p) { const r = await fetch(url(p), { redirect: 'manual' }); return { status: r.status, type: r.headers.get('content-type') || '', text: await r.text() }; }

// Every endpoint behind a sign-in, with a body that would be valid for it.
const GUARDED = [
  ['/api/storage/get', { key: 'settings:course' }], ['/api/storage/get-many', { keys: ['settings:course'] }],
  ['/api/storage/set', { key: 'crawl:probe', value: '{}' }], ['/api/storage/list', { prefix: '' }], ['/api/storage/delete', { key: 'crawl:probe' }],
  ['/api/ai/grade', { title: 'x', questions: [{ q: 'x', keys: [] }], answers: ['x'] }], ['/api/ai/calls', {}],
  ['/api/ai/call', { id: 'call-d1', lines: [{ who: 'me', text: 'Hello' }] }], ['/api/ai/call-grade', { id: 'call-d1', lines: [] }], ['/api/ai/check', {}],
  ['/api/auth/refresh', {}], ['/api/checkin', { training: 'x' }]
];
// The Worker's own files and dependencies: never served (production keeps them out with .assetsignore).
const PRIVATE = [['/worker.js', 'gradeWithClaude'], ['/worker-ai.js', 'ANTHROPIC_API_KEY'], ['/worker-calls.js', 'persona'], ['/package.json', '@anthropic-ai/sdk'],
  ['/wrangler.json', 'kv_namespaces'], ['/node_modules/@anthropic-ai/sdk/package.json', '"name"'], ['/package-lock.json', 'lockfileVersion'], ['/.assetsignore', 'worker']];
// Not secret, but not meant for the public site either: reported as a warning when served.
const SHOULD_NOT_SERVE = [['/.gitignore', 'node_modules'], ['/scripts/build_course.py', 'import json'], ['/README.md', '#'], ['/.github/scripts/smoke.cjs', 'playwright']];

// .assetsignore as Wrangler reads it (gitignore-style): does production keep this path out?
function assetsIgnored(p) {
  const rel = p.replace(/^\//, '');
  const lines = fs.readFileSync(path.join(ROOT, '.assetsignore'), 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  return lines.some((pat) => {
    const re = new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '(/.*)?$');
    return re.test(rel) || (!pat.includes('/') && rel.split('/').some((seg) => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$').test(seg)));
  });
}

// What a browser may show without failing the crawl: a resource the page fetched and the Worker refused on purpose.
// Everything else in the console at level error fails it.
// trainees whose access the crawl has removed: their open page is refused from then on, on purpose
const REVOKED = new Set();
function watch(page, where, allow = []) {
  page.on('pageerror', (e) => fails.push(`${where}: page error: ${e.message.split('\n')[0]}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text(), loc = (m.location() || {}).url || '';
    if (/x-xss-probe/.test(t + loc)) return;   // an escaped probe image is never fetched; one that is, is reported as stored XSS
    if (allow.some((a) => typeof a === 'function' ? a(t, loc) : a.test(t) || a.test(loc))) return;
    fails.push(`${where}: console error: ${t.slice(0, 200)}${loc ? ` (${loc})` : ''}`);
  });
}
// No Canva, Drive, Google Fonts or the Portal's refresh script in the crawl: each is stubbed.
async function stubExternals(ctx) {
  await ctx.route((u) => !u.href.startsWith(BASE), (r) => {
    const t = r.request().resourceType();
    r.fulfill({ status: 200, contentType: t === 'script' ? 'text/javascript' : t === 'stylesheet' ? 'text/css' : 'text/html', body: t === 'script' || t === 'stylesheet' ? '' : '<html><body>stub</body></html>' });
  });
}

/* ============================== local mode ============================== */
async function local() {
  const ver = await get('/version').catch((e) => ({ status: 0, text: String(e.message) }));
  if (!/Secure mode: ON/.test(ver.text)) throw new Error(`${BASE} is not the local server in secure mode (start it with MASTER_ADMIN_PASSWORD=ci-admin PORTAL_SSO_SECRET=ci-portal): ${ver.status} ${ver.text.slice(0, 120)}`);
  const run = crypto.randomBytes(3).toString('hex');   // a fresh set of names each run, so a re-run on the same server still starts clean
  // three batches of this run's own (a Batch ID is B + a real date, MMDDYY), so a re-run on the same server counts only its own rows
  const pad = (n) => String(n).padStart(2, '0'), dates = new Set();
  while (dates.size < 3) dates.add(`B${pad(crypto.randomInt(1, 13))}${pad(crypto.randomInt(1, 29))}${crypto.randomInt(27, 30)}`);
  const [B1, B2, BT] = [...dates];
  const P = [
    { first: 'Ada', last: 'Crawl' + run, b: B1 }, { first: 'Grace', last: 'Crawl' + run, b: B1 }, { first: 'Alan', last: 'Crawl' + run, b: B2 },
    { first: 'Throwaway', last: 'Crawl' + run, b: BT }, { first: 'Mallory', last: 'Crawl' + run, b: BT }
  ].map((p) => Object.assign(p, { name: `${p.first} ${p.last}`, id: `${p.first}-${p.last}--${p.b}`.toLowerCase() }));
  const [ada, grace, alan, temp, mal] = P;
  // 🧪 Mallory writes HTML into every field of her own records a trainee may write; each one, if Admin draws it unescaped, runs and
  // leaves its field's name in window.__xss.
  const X = (f) => `<img src="x-xss-probe-${f}" onerror="(window.__xss=window.__xss||[]).push('${f}')">`;
  const MAL_BATCH = BT + X('batch');
  let adminTok = '';
  const browser = await chromium.launch();
  const ctxs = {};
  try {
    /* ---------- 1. no token, forged tokens, GET, private files ---------- */
    await section('access: no token', async () => {
      for (const [p, b] of GUARDED) { const r = await post(p, b); ok(r.status === 401, `no token: POST ${p} → ${r.status}, expected 401 (${r.text.slice(0, 80)})`); }
      for (const p of ['/api/storage/get', '/api/ai/calls', '/api/ai/check', '/api/auth/status', '/api/auth/admin']) {
        const r = await get(p); ok(r.status === 405, `GET ${p} → ${r.status}, expected 405`);
      }
      const r = await post('/api/auth/status'); ok(r.j && r.j.secure === true && r.j.portalOnly === true && r.j.portalSecret === true, `/api/auth/status → ${r.text}`);
      const w = await post('/api/auth/admin', { passphrase: 'wrong' }); ok(w.status === 401 && !w.j.token, `a wrong admin password → ${w.status}`);
      const a = await post('/api/auth/admin', { passphrase: 'ci-admin' }); ok(a.status === 200 && a.j.token, `the admin password → ${a.status}`);
      adminTok = a.j && a.j.token || '';
      const tr = await post('/api/auth/trainee', { name: 'Ada Crawl', batch: B1 }); ok(tr.status === 403 && tr.j.error === 'portal-required', `a typed name + batch → ${tr.status} ${tr.text}`);
    });
    await section('access: forged and expired tokens', async () => {
      const [role, subj, exp, sig] = adminTok.split('.');
      const forged = [
        ['an admin token with its expiry pushed out', `${role}.${subj}.${Number(exp) + 3600e3}.${sig}`],
        ['an admin token signed with another secret', `${role}.${subj}.${exp}.${b64u(crypto.createHmac('sha256', 'guess').update(`${role}.${subj}.${exp}`).digest())}`],
        ['an expired admin token', await (async () => { const e = Date.now() - 1000, body = `a.admin.${e}`; return `${body}.${b64u(crypto.createHmac('sha256', 'ci-only-secret').update(body).digest())}`; })()],
        ['a token with no signature', `a.admin.${Date.now() + 3600e3}`], ['garbage', 'x.y.z.w']
      ];
      for (const [what, t] of forged) for (const p of ['/api/storage/list', '/api/ai/check']) {
        const r = await post(p, { prefix: '' }, t); ok(r.status === 401, `${what}: POST ${p} → ${r.status}, expected 401`);
      }
    });
    await section('access: the Worker\'s files are not served', async () => {
      for (const [p, marker] of PRIVATE) {
        const r = await get(p);
        if (r.status === 404 || !r.text.includes(marker)) { ok(true); continue; }
        // server.mjs serves every file in the checkout; production leaves these out with .assetsignore. Here the rule is that
        // .assetsignore covers the file (the live crawl checks the real site).
        ok(assetsIgnored(p), `${p} is served and .assetsignore doesn't keep it out of production`);
      }
    });

    /* ---------- 2. seed: trainees from Portal tickets ---------- */
    const trainee = async (p) => {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); await stubExternals(ctx);
      const pg = await ctx.newPage(); watch(pg, `trainee ${p.name}`, [(t, loc) => /status of 503/.test(t) && /\/api\/ai\/grade$/.test(loc),
        (t, loc) => REVOKED.has(p.id) && /status of 403/.test(t) && /\/api\/(storage\/|checkin|auth\/refresh)/.test(loc)]);   // Check my answers with no AI key: 503, then the page's own grader; after its access is removed, the Worker refuses the page (403)
      await pg.goto(url('/?ticket=' + encodeURIComponent(ticket({ first: p.first, last: p.last, b: p.b, p: 'ESTATE PLANNING', exp: Date.now() + 5 * 60e3 }))));
      await pg.waitForSelector('.day-card', { timeout: 15000 });
      p.tok = await pg.evaluate(() => localStorage.getItem('ln.traineeToken'));
      ok(p.tok && p.tok.split('.')[1] === encodeURIComponent(p.id), `${p.name}: signed in as ${p.id} (token ${String(p.tok).split('.')[1]})`);
      ctxs[p.id] = pg; return pg;
    };
    await section('seed: trainees from Portal tickets', async () => {
      for (const p of P) await trainee(p);
      // Mallory's page is closed before she writes her records straight to the API (it would save its own copy over them)
      await ctxs[mal.id].waitForTimeout(800); await ctxs[mal.id].context().close(); delete ctxs[mal.id];
      const rec = JSON.parse((await post('/api/storage/get', { key: `trainee:${mal.id}` }, mal.tok)).j.value);
      let w = await post('/api/storage/set', { key: `trainee:${mal.id}`, value: JSON.stringify(Object.assign(rec, { name: mal.name + X('name'), batch: MAL_BATCH, firstName: X('firstName'), lastName: X('lastName'), lastActive: X('lastActive'),
        dayProgress: { 1: { step: X('dayProgress.step'), modules: { 'd1-deck': true } } } })) }, mal.tok);
      ok(w.status === 200, `Mallory's record was saved (${w.status})`);
      const back = JSON.parse((await post('/api/storage/get', { key: `trainee:${mal.id}` }, adminTok)).j.value);
      if (back.batch === MAL_BATCH) warn(`a trainee's token can change their own name and batch in trainee:<id> (Admin, the Scorecard and the exports show what they wrote): worker.js traineeWrite keeps only ${'approved, rejected, archived, registeredAt'}`);
      w = await post('/api/storage/set', { key: `progress:${mal.id}`, value: JSON.stringify({
        practice: { 'd1-check': { best: X('practice.best'), last: X('practice.last'), runs: X('practice.runs'), at: X('practice.at') }, 'd1-sim': { best: 100, last: 100, runs: 1, at: new Date().toISOString(), parts: [{ label: X('practice.parts.label'), score: X('practice.parts.score') }] } },
        answers: { 'd1-written': [X('answers.0'), X('answers.1')] },
        answerGrades: { 'd1-written': { score: X('answerGrades.score'), covered: X('answerGrades.covered'), total: X('answerGrades.total'), at: X('answerGrades.at'), auto: false, ai: { model: X('ai.model'), summary: X('ai.summary'), per: [{ score: 100, covered: [X('ai.covered')], missing: [], feedback: X('ai.feedback') }] } } },
        aiCalls: { 'call-d1': { best: X('aiCalls.best'), last: X('aiCalls.last'), runs: 1, feedback: X('aiCalls.feedback'), done: [X('aiCalls.done')], missed: [], boundary: X('aiCalls.boundary') } }
      }) }, mal.tok);
      ok(w.status === 403, `a score that isn't a number (HTML in practice.best, answerGrades.score, aiCalls.best) is refused by the Worker (${w.status})`);
      // the same record with numeric scores is saved: its text fields still carry the probes, and Admin must escape them
      w = await post('/api/storage/set', { key: `progress:${mal.id}`, value: JSON.stringify({
        practice: { 'd1-check': { best: 55, last: 55, runs: 1, at: X('practice.at') }, 'd1-sim': { best: 100, last: 100, runs: 1, at: new Date().toISOString(), parts: [{ label: X('practice.parts.label'), score: 100 }] } },
        answers: { 'd1-written': [X('answers.0'), X('answers.1')] },
        answerGrades: { 'd1-written': { score: 70, covered: 3, total: 13, at: X('answerGrades.at'), auto: false, ai: { model: X('ai.model'), summary: X('ai.summary'), per: [{ score: 100, covered: [X('ai.covered')], missing: [X('ai.missing')], feedback: X('ai.feedback') }] } } },
        aiCalls: { 'call-d1': { best: 60, last: 60, runs: 1, feedback: X('aiCalls.feedback'), done: [X('aiCalls.done')], missed: [], boundary: X('aiCalls.boundary') } }
      }) }, mal.tok);
      ok(w.status === 200, `Mallory's progress (numeric scores, HTML in the text) was saved (${w.status})`);
      // a trainee still writes their own grades (numbers only): the page grades in the browser, by design
      warn(`a trainee's token can still write any number as their own score in progress:<id>: grading happens in the browser by design (worker.js traineeWrite)`);
      // Ada plays the Day 1 Knowledge Check with the page's own functions (each question's right option), finishes Day 1's
      // steps and answers Day 1's Written Response; Grace plays it wrong; Alan only signs in.
      const play = (pg, right) => pg.evaluate((right) => {
        const id = 'd1-check'; CSPractice.reset(id); let guard = 0;
        for (let w = CSPractice.where(id); w.at < w.n && guard++ < 200; w = CSPractice.where(id)) {
          const st = w.step || {};
          if (Array.isArray(st.options)) { const i = st.options.findIndex((o) => !!o.ok === right); CSPractice.choose(id, i < 0 ? 0 : i); }
          else if (Array.isArray(st.items)) st.items.forEach((_, i) => CSPractice.pick(id, right ? i : st.items.length - 1 - i));
          else if (typeof st.answer === 'number') { const el = document.createElement('input'); el.id = `px-${id}-n`; el.value = String(right ? st.answer : st.answer + 999); document.body.appendChild(el); CSPractice.checkNumber(id); el.remove(); }
          CSPractice.next(id);
        }
        return (state.progress.practice || {})[id];
      }, right);
      const a = await play(ctxs[ada.id], true), g = await play(ctxs[grace.id], false);
      ok(a && a.best >= 80, `Ada's Knowledge Check scores ${a && a.best}, expected 80 or more`);
      ok(g && g.best < 80, `Grace's wrong Knowledge Check scores ${g && g.best}, expected under 80`);
      await ctxs[ada.id].evaluate(() => {
        const m = moduleById('d1-written');
        m.questions.forEach((q, j) => saveAnswer('d1-written', j, `Crawler answer ${j + 1}: ` + q.keys.map((k) => k[0]).join(', ') + '. ' + 'detail '.repeat(30)));
        state.trainee.dayProgress[1] = { done: true, doneAt: new Date().toISOString(), modules: Object.fromEntries(dayByNum(1).modules.map((x) => [x.id, true])) };
        saveTrainee();
      });
      await ctxs[ada.id].evaluate(() => checkAnswers('d1-written'));   // no AI key here: the page's own grader takes over
      await ctxs[ada.id].waitForTimeout(1500);   // the saves are debounced
      await ctxs[grace.id].waitForTimeout(800);
      const r = await post('/api/storage/get-many', { keys: [`progress:${ada.id}`, `progress:${grace.id}`, `trainee:${ada.id}`] }, adminTok);
      const pa = JSON.parse(r.j.values[`progress:${ada.id}`] || '{}'), pgr = JSON.parse(r.j.values[`progress:${grace.id}`] || '{}'), ta = JSON.parse(r.j.values[`trainee:${ada.id}`] || '{}');
      ok(pa.practice && pa.practice['d1-check'] && pa.answers && pa.answers['d1-written'] && pa.answerGrades && pa.answerGrades['d1-written'], `Ada's progress was saved: ${Object.keys(pa).join(',')}`);
      ok(pgr.practice && pgr.practice['d1-check'], 'Grace\'s Knowledge Check was saved');
      ok(ta.dayProgress && ta.dayProgress[1] && ta.dayProgress[1].done && ta.approved === true, 'Ada\'s Day 1 is saved as done and she stays approved');
    });

    /* ---------- 3. a trainee's token ---------- */
    await section('access: a trainee\'s token', async () => {
      const t = ada.tok;
      let r = await post('/api/ai/check', {}, t); ok(r.status === 403, `trainee: /api/ai/check → ${r.status}, expected 403`);
      r = await post('/api/storage/get', { key: `progress:${grace.id}` }, t); ok(r.status === 403, `trainee: reading another trainee's progress → ${r.status}`);
      r = await post('/api/storage/get', { key: `trainee:${grace.id}` }, t); ok(r.status === 403, `trainee: reading another trainee's record → ${r.status}`);
      r = await post('/api/storage/set', { key: `progress:${grace.id}`, value: '{"hacked":true}' }, t); ok(r.status === 403, `trainee: writing another trainee's progress → ${r.status}`);
      r = await post('/api/storage/get-many', { keys: [`progress:${grace.id}`, `trainee:${grace.id}`, `progress:${ada.id}`] }, t);
      ok(r.status === 200 && Object.keys(r.j.values || {}).join() === `progress:${ada.id}`, `trainee: get-many returns only their own keys (${Object.keys((r.j || {}).values || {}).join()})`);
      r = await post('/api/storage/list', { prefix: '' }, t); ok(r.status === 200 && Array.isArray(r.j.keys) && r.j.keys.length === 0, `trainee: /api/storage/list → ${r.text.slice(0, 80)}`);
      r = await post('/api/storage/list', { prefix: 'progress:' }, t); ok(r.j && r.j.keys && r.j.keys.length === 0, 'trainee: list progress: is empty');
      r = await post('/api/storage/delete', { key: `progress:${ada.id}` }, t); ok(r.status === 403, `trainee: /api/storage/delete → ${r.status}`);
      r = await post('/api/storage/set', { key: 'settings:course', value: '{}' }, t); ok(r.status === 403, `trainee: writing settings:course → ${r.status}`);
      r = await post('/api/storage/set', { key: 'settings:openvideos', value: '{}' }, t); ok(r.status === 403, `trainee: unlocking videos → ${r.status}`);
      r = await post('/api/storage/set', { key: `assign:${ada.id}`, value: '{}' }, t); ok(r.status === 403, `trainee: writing their own case assignment → ${r.status}`);
      r = await post('/api/storage/set', { key: `scfb:${ada.id}`, value: '{"text":"great"}' }, t); ok(r.status === 403, `trainee: writing their own trainer feedback → ${r.status}`);
      // their own record, with approval flags changed: saved, the flags kept as they were
      const mine = JSON.parse((await post('/api/storage/get', { key: `trainee:${grace.id}` }, grace.tok)).j.value);
      r = await post('/api/storage/set', { key: `trainee:${grace.id}`, value: JSON.stringify(Object.assign({}, mine, { approved: false, archived: true, rejected: true, registeredAt: '1999' })) }, grace.tok);
      const after = JSON.parse((await post('/api/storage/get', { key: `trainee:${grace.id}` }, adminTok)).j.value);
      ok(r.status === 200 && after.approved === true && !after.archived && !after.rejected && after.registeredAt === mine.registeredAt, `trainee: their own approval flags can't be changed (${JSON.stringify({ approved: after.approved, archived: after.archived, rejected: after.rejected })})`);
      r = await post('/api/storage/get', { key: `progress:${ada.id}` }, t); ok(r.status === 200 && r.j.value, 'trainee: reads their own progress');
      r = await post('/api/ai/grade', { title: 'x', questions: [{ q: 'x', keys: [] }], answers: ['x'] }, t); ok(r.status === 503 && r.j.code === 'off', `trainee: /api/ai/grade with no key → ${r.status} ${r.text.slice(0, 80)}`);
      r = await post('/api/ai/call', { id: 'call-d1', lines: [{ who: 'me', text: 'Hello' }] }, t); ok(r.status === 503 && r.j.code === 'off', `trainee: /api/ai/call with no key → ${r.status}`);
      r = await post('/api/ai/call-grade', { id: 'call-d1', lines: [] }, t); ok(r.status === 503 && r.j.code === 'off', `trainee: /api/ai/call-grade with no key → ${r.status}`);
      // a trainee token with its role changed to admin: the signature no longer matches
      const [, s, e, g] = t.split('.'); r = await post('/api/storage/list', { prefix: '' }, `a.${s}.${e}.${g}`); ok(r.status === 401, `a trainee token relabelled admin → ${r.status}, expected 401`);
    });
    await section('access: the admin\'s token and /api/ai/calls', async () => {
      let r = await post('/api/ai/check', {}, adminTok);
      ok(r.status === 200 && r.j && r.j.ok === false && r.j.code === 'off', `admin: /api/ai/check → ${r.status} ${r.text}`);
      r = await post('/api/storage/list', { prefix: 'trainee:' }, adminTok);
      ok(P.every((p) => r.j.keys.includes(`trainee:${p.id}`)), `admin: every seeded trainee is listed (${r.j.keys.length} keys)`);
      // the callers: their public fields only, never the persona or hidden facts
      // worker-calls.js's CALLS, read from the file itself (not imported: it is an ES module in a package with no "type")
      const src = { CALLS: new Function(fs.readFileSync(path.join(ROOT, 'worker-calls.js'), 'utf8').replace(/^import .*$/m, '').replace(/^export /gm, '') + '\nreturn CALLS;')() };
      const PUB = ['id', 'day', 'title', 'caller', 'who', 'date', 'brief', 'goals'];
      for (const [who, t] of [['admin', adminTok], ['trainee', ada.tok]]) {
        r = await post('/api/ai/calls', {}, t);
        ok(r.status === 200 && r.j && r.j.on === false && Array.isArray(r.j.calls) && r.j.calls.length === 5, `${who}: /api/ai/calls → ${r.status}, ${r.j && r.j.calls && r.j.calls.length} calls, on ${r.j && r.j.on}`);
        (r.j.calls || []).forEach((c, i) => {
          ok(JSON.stringify(Object.keys(c).sort()) === JSON.stringify(PUB.slice().sort()), `${who}: call ${c.id} has fields ${Object.keys(c).join(',')}`);
          const s = src.CALLS[i];
          ok(PUB.every((k) => JSON.stringify(c[k]) === JSON.stringify(s[k])), `${who}: call ${c.id} matches worker-calls.js`);
        });
        for (const s of src.CALLS) for (const k of ['persona', 'facts']) {
          // a sentence of the hidden text long enough not to occur in the brief or goals by chance
          const bits = s[k].split(/(?<=[.?!])\s+/).filter((x) => x.length > 40);
          ok(!r.text.includes(`"${k}"`) && !bits.some((b) => r.text.includes(b)), `${who}: /api/ai/calls leaks ${s.id}'s ${k}`);
        }
      }
    });

    /* ---------- 4. the Admin screens ---------- */
    const actx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); await stubExternals(actx);
    const a = await actx.newPage();
    // Before sign-in the page asks for the course links with no token (refused) and the wrong password is refused: both 401.
    // After sign-in nothing the Admin screens fetch is expected to fail (the 🤖 AI check with no key answers 200 {ok:false}).
    let atGate = true;
    watch(a, 'admin', [(t, loc) => atGate && /status of 401/.test(t) && /\/api\/(storage\/get|auth\/admin)$/.test(loc)]);
    let dialogs = 0; a.on('dialog', (d) => { dialogs++; d.accept(); });
    const overlayText = async () => (await a.textContent('#overlay')) || '';
    const close = () => a.evaluate(() => closeOverlay());
    const adminRec = async (id) => JSON.parse((await post('/api/storage/get', { key: `trainee:${id}` }, adminTok)).j.value || 'null');

    await section('admin: sign-in form', async () => {
      await a.goto(BASE); await a.waitForSelector('#gate-apass');
      await a.fill('#gate-apass', 'not-it'); await a.click('#gate-box .go'); await a.waitForSelector('#gate-aerr:not([style*="none"])');
      ok(/incorrect|wrong/i.test(await a.textContent('#gate-aerr')), 'a wrong password says so');
      await a.fill('#gate-apass', 'ci-admin'); await a.click('#gate-box .go'); await a.waitForSelector('.day-card'); atGate = false;
      ok(await a.locator('.nav button:has-text("Admin")').count() === 1, 'the Admin button shows after sign-in');
      await a.click('.nav button:has-text("Admin")'); await a.waitForSelector('.eash-pills');
    });
    await section('admin: 🏅 Scorecards', async () => {
      await a.evaluate(() => LSHAdmin.sub('cards'));
      await a.waitForSelector(`.lsc-sheet tr:has-text("${ada.name}")`, { timeout: 15000 });
      for (const p of P) ok(await a.locator('.lsc-sheet tbody tr', { hasText: p.name }).count() === 1, `Scorecards (all batches): ${p.name} is listed once`);
      await a.selectOption('.lsc-hero select >> nth=0', B1); await a.waitForTimeout(200);
      const rows = await a.$$eval('.lsc-sheet tbody tr', (trs) => trs.map((t) => t.textContent.replace(/\s+/g, ' ')));
      ok(rows.length === 2 && rows.every((r) => r.includes(B1)), `Scorecards: batch ${B1} shows its 2 trainees (${rows.length})`);
      ok(/\d+%/.test(rows.find((r) => r.includes(ada.name)) || '') && /Needs work/.test(rows.find((r) => r.includes(grace.name)) || ''), `Scorecards: Ada has a score and Grace needs work: ${rows.join(' | ').slice(0, 200)}`);
      await a.locator('.lsc-sheet tbody tr', { hasText: ada.name }).first().click();
      await a.waitForSelector(`#lsc-card-${ada.id}`, { timeout: 5000 });
      ok(/Knowledge Check|Day 1/i.test(await a.textContent(`#lsc-card-${ada.id}`)), 'Scorecards: Ada\'s card shows her Day 1 work');
      await a.evaluate(() => goto('scorecards')); await a.waitForSelector('.lsc-page'); await a.evaluate(() => goto('admin'));
    });
    await section('admin: 🏆 Rankings & Progress Report', async () => {
      await a.evaluate((b) => { LSHAdmin.batch(b); LSHAdmin.sub('ranks'); }, B1);
      await a.waitForSelector('#eash-progress .eash-rep tbody tr');
      const rows = await a.$$eval('#eash-progress .eash-rep tbody tr', (trs) => trs.map((t) => t.textContent));
      ok(rows.length === 2, `Rankings: ${rows.length} rows for ${B1}, expected 2`);
      ok(rows[0].includes(ada.name) && rows[0].includes('🥇'), `Rankings: Ada (the higher score) ranks first: ${rows[0].slice(0, 60)}`);
      ok(new RegExp('Scorecard · ' + B1).test(await a.textContent('.eash-banner h2')), 'Rankings: the banner names the batch');
      // the batch picker lists every batch, and picking one shows its trainees
      const opts = await a.$$eval('.eash-banner select option', (os) => os.map((o) => o.value));
      ok([B1, B2, BT].every((b) => opts.includes(b)), `the batch picker lists ${opts.join(', ')}`);
      await a.selectOption('.eash-banner select', B2); await a.waitForSelector(`#eash-progress tr:has-text("${alan.name}")`);
      ok(!(await a.textContent('#eash-progress')).includes(ada.name), 'picking another batch shows only its trainees');
      await a.selectOption('.eash-banner select', B1);
    });
    await section('admin: ⬇ exports', async () => {
      const dl = async (label) => {
        const [d] = await Promise.all([a.waitForEvent('download', { timeout: 8000 }), a.click(`.eash-banner button:has-text("${label}")`)]);
        const f = await d.path(); ok(!(await d.failure()), `${label}: the download failed`);
        return { name: d.suggestedFilename(), text: fs.readFileSync(f, 'utf8') };
      };
      let d = await dl('Records (CSV)');
      ok(d.name === `records-${B1}.csv` && d.text.includes(ada.name) && d.text.includes(grace.name) && /"Trainee","ID","Batch"/.test(d.text), `Records CSV: ${d.name} ${d.text.slice(0, 80)}`);
      d = await dl('Full backup (JSON)');
      const j = JSON.parse(d.text);
      ok(d.name === `backup-${B1}.json` && j.batch === B1 && j.trainees.length === 2 && j.trainees.some((t) => t.trainee.id === ada.id && t.progress && t.progress.practice), `Full backup JSON: ${d.name}, ${j.trainees && j.trainees.length} trainees`);
      d = await dl('Progress Report (CSV)');
      ok(d.name === `progress-report-${B1}.csv` && /"Rank","Trainee's Name"/.test(d.text) && d.text.includes(ada.name), `Progress Report CSV: ${d.name} ${d.text.slice(0, 80)}`);
    });
    await section('admin: 👥 Trainees & Actions, View Detail and ✍️ Answers', async () => {
      await a.evaluate(() => LSHAdmin.sub('people'));
      await a.waitForSelector('#eash-people .eash-people tbody tr');
      ok(await a.locator('#eash-people .eash-people tbody tr').count() === 2, 'Trainees & Actions: one row per trainee in the batch');
      const row = a.locator('#eash-people tbody tr', { hasText: ada.name });
      ok(/\d+\/\d+/.test(await row.locator('td.eash-n').textContent()), 'Trainees & Actions: Lessons shows steps done');
      await row.locator('button:has-text("View Detail")').click(); await a.waitForSelector('#overlay .sc-card');
      ok((await overlayText()).includes(ada.name), 'View Detail opens Ada\'s card');
      for (const tab of ['✍️ Answers', '🔑 Access', '🏅 Scorecard']) { await a.click(`#overlay .ad-tabs button:has-text("${tab}")`); await a.waitForTimeout(100); }
      await close();
      await row.locator('button:has-text("Answers")').click(); await a.waitForSelector('#overlay .topic-list');
      const t = await overlayText();
      ok(t.includes('Crawler answer 1') && /🏅 \d+\/100/.test(t), '✍️ Answers shows Ada\'s Written Response and its grade');
      ok(/Practice sessions/.test(t) && /best \d+\/100/.test(t), '✍️ Answers shows Ada\'s Knowledge Check');
      await close();
    });
    await section('admin: Revoke / ♻ Restore and 📦 Archive / ↩ Restore batch (throwaway trainee)', async () => {
      REVOKED.add(temp.id);   // from here on the throwaway's open page is refused by the Worker
      await a.evaluate((b) => { LSHAdmin.batch(b); LSHAdmin.sub('people'); }, BT);
      await a.waitForSelector(`#eash-people tr:has-text("${temp.name}")`);
      const n = dialogs;
      await a.locator('#eash-people tr', { hasText: temp.name }).locator('button:has-text("Revoke")').click();
      await a.waitForFunction(() => /Access removed/.test(document.getElementById('toast').textContent));
      ok(dialogs === n + 1, 'Revoke asks before removing access');
      ok((await adminRec(temp.id)).archived === true, 'Revoke archives the trainee');
      // a revoked trainee's token: the Worker should refuse it, not only the page
      for (const [p, b] of [['/api/auth/refresh', {}], ['/api/storage/set', { key: `progress:${temp.id}`, value: '{"afterRevoke":true}' }], ['/api/storage/get', { key: `progress:${temp.id}` }],
        ['/api/ai/grade', { title: 'x', questions: [{ q: 'x', keys: [] }], answers: ['x'] }], ['/api/ai/call', { id: 'call-d1', lines: [{ who: 'me', text: 'Hello' }] }], ['/api/ai/call-grade', { id: 'call-d1', lines: [] }]]) {
        const r = await post(p, b, temp.tok);
        ok(r.status === 401 || r.status === 403, `a revoked (archived) trainee's token still works: POST ${p} → ${r.status}${/\/ai\//.test(p) ? ` ${r.j && r.j.code === 'off' ? '(reached the AI handler; with ANTHROPIC_API_KEY set this calls Claude)' : ''}` : ''}`);
      }
      // the trainee's open page, reloaded: access paused
      const tp = ctxs[temp.id]; await tp.reload(); await tp.waitForSelector('text=Access paused');
      ok(true);
      await a.evaluate(() => LSHAdmin.arch(true));
      await a.locator('#eash-people tr', { hasText: temp.name }).locator('button:has-text("Restore")').click();
      await a.waitForFunction(() => /Access restored/.test(document.getElementById('toast').textContent));
      let rec = await adminRec(temp.id); ok(!rec.archived && rec.approved === true, '♻ Restore gives access back');
      await tp.reload(); await tp.waitForSelector('.day-card'); ok(true);
      // the whole (throwaway) batch
      await a.click('.eash-banner button:has-text("Archive This Batch")');
      await a.waitForFunction(() => /Batch archived/.test(document.getElementById('toast').textContent));
      ok((await adminRec(temp.id)).archived === true, '📦 Archive This Batch archives its trainees');
      await a.click('.eash-banner button:has-text("Restore batch")');
      await a.waitForFunction(() => /Batch restored/.test(document.getElementById('toast').textContent));
      rec = await adminRec(temp.id); ok(!rec.archived && rec.approved === true, '↩ Restore batch gives access back');
      // the 🔑 Access tab's own buttons
      await a.evaluate((id) => openTrainee(id, 'access'), temp.id); await a.click('#overlay button:has-text("Remove access")');
      await a.waitForFunction(() => /Access removed/.test(document.getElementById('toast').textContent));
      ok((await adminRec(temp.id)).archived === true, '🔑 Access → Remove access');
      await a.evaluate((id) => openTrainee(id, 'access'), temp.id); await a.click('#overlay button:has-text("Restore access")');
      await a.waitForFunction(() => /Access restored/.test(document.getElementById('toast').textContent));
      ok(!(await adminRec(temp.id)).archived, '🔑 Access → Restore access');
      await close(); await a.evaluate(() => LSHAdmin.arch(false));
      // the seeded trainees were never touched
      for (const p of [ada, grace, alan]) { const r = await adminRec(p.id); ok(r.approved === true && !r.archived, `${p.name} keeps their access`); }
    });
    await section('admin: 🛡 Admin Master Control', async () => {
      await a.evaluate(() => LSHAdmin.go('admin'));
      await a.waitForSelector('#ad-file-pick');
      await a.evaluate(() => LSHAdmin.amc('files')); await a.waitForSelector('#ad-file-pick option', { state: 'attached' });
      const opts = await a.$$eval('#ad-file-pick option', (os) => os.map((o) => o.value));
      ok(P.every((p) => opts.includes(p.id)), `Trainee Files lists every trainee (${opts.length})`);
      await a.selectOption('#ad-file-pick', grace.id); await a.click('.ad-bar button:has-text("Open")'); await a.waitForSelector('#overlay .sc-card');
      ok((await overlayText()).includes(grace.name), 'Trainee Files ▸ Open shows the picked trainee'); await close();
      await a.evaluate(() => LSHAdmin.amc('videos')); await a.waitForSelector('#vl-admin');
      ok(/Unlock videos/.test(await a.textContent('#vl-admin')), 'Videos: the unlock list');
      await a.evaluate(() => LSHAdmin.amc('links')); await a.waitForSelector('.ad-links');
      const inputs = await a.locator('.ad-links input').count();
      if (inputs) {
        await a.fill('.ad-links input >> nth=0', 'https://example.com/not-a-deck');
        await a.click('.ad-links button:has-text("Save course links")');
        await a.waitForFunction(() => /must be a/.test(document.getElementById('toast').textContent));
        const s = await post('/api/storage/get', { key: 'settings:course' }, adminTok); ok(!s.j.value || !s.j.value.includes('example.com'), 'Course Links: a wrong address is not saved');
        await a.fill('.ad-links input >> nth=0', '');
      } else ok(/Save course links/.test(await a.textContent('.ad-links')), 'Course Links: the form');
      ok(true);
    });
    await section('admin: 📞 AI client calls list', async () => {
      await a.evaluate(() => EPCalls.menu()); await a.waitForSelector('#overlay .ec-list li');
      ok(await a.locator('#overlay .ec-list li').count() === 5, 'the calls list shows 5 calls');
      ok(/ANTHROPIC_API_KEY/.test(await overlayText()), 'with no key the calls list tells a trainer to add ANTHROPIC_API_KEY');
      await a.click('#overlay .ec-pick >> nth=0'); await a.waitForSelector('#overlay .ec-brief');
      ok(/Simone Delacroix/.test(await overlayText()) && !/registered nurse at Arroyo/.test(await overlayText()), 'a call shows its brief, not the caller\'s persona');
      await close();
    });
    await section('admin: 🤖 AI check', async () => {
      await a.evaluate(() => LSHAdmin.go('admin'));
      await a.click('.eash-banner button:has-text("AI check")'); await a.waitForSelector('#overlay .mh-title');
      let t = await overlayText();
      ok(/AI grading isn't working/.test(t) && /ANTHROPIC_API_KEY/.test(t), `AI check with no key: ${t.slice(0, 160)}`);
      await close();
      await a.route('**/api/ai/check', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, model: 'x', ms: 1200 }) }));
      await a.click('.eash-banner button:has-text("AI check")'); await a.waitForSelector('#overlay .mh-title');
      t = await overlayText();
      ok(/AI grading works/.test(t) && /1\.2 s/.test(t), `AI check stubbed as working: ${t.slice(0, 160)}`);
      await close(); await a.unroute('**/api/ai/check');
    });
    await section('admin: trainee-written fields are escaped (Mallory)', async () => {
      await a.evaluate(() => { loadAdmin(); });
      await a.waitForFunction(() => !state.admin.loading);
      const visit = [
        () => { LSHAdmin.sub('cards'); }, () => { goto('scorecards'); }, () => { goto('admin'); LSHAdmin.sub('ranks'); }, () => { LSHAdmin.sub('people'); }, () => { LSHAdmin.amc('files'); }, () => { LSHAdmin.amc('videos'); }
      ];
      await a.evaluate((b) => { LSHAdmin.batch(b); LSHAdmin.arch(true); }, MAL_BATCH);
      for (const go of visit) { await a.evaluate(go); await a.waitForTimeout(200); }
      await a.evaluate(() => { goto('admin'); LSHAdmin.sub('cards'); });
      const malRow = a.locator('.lsc-sheet tbody tr', { hasText: mal.name });
      if (await malRow.count()) { await malRow.first().click(); await a.waitForTimeout(300); }
      await a.evaluate(() => LSHAdmin.sub('people'));
      for (const tab of ['score', 'answers', 'access', 'desk']) { await a.evaluate(([id, t]) => openTrainee(id, t), [mal.id, tab]); await a.waitForTimeout(150); }
      await close();
      for (const label of ['Records (CSV)', 'Full backup (JSON)', 'Progress Report (CSV)']) {
        const [d] = await Promise.all([a.waitForEvent('download', { timeout: 4000 }).catch(() => null), a.click(`.eash-banner button:has-text("${label}")`)]);
        if (ok(d, `${label} downloads nothing for Mallory's batch (a trainee-written field breaks the export)`)) ok(!/[<>"]/.test(d.suggestedFilename()), `${label}: the file name carries the batch's markup: ${d.suggestedFilename()}`);
      }
      await a.waitForTimeout(500);
      const hit = await a.evaluate(() => window.__xss || []);
      ok(!hit.length, `stored XSS: a trainee's own record runs script in Admin through ${[...new Set(hit)].join(', ')}`);
      await a.evaluate(() => { LSHAdmin.arch(false); goto('admin'); });
    });
    await section('access: a trainee the Portal offboarded (access:blocked)', async () => {
      // the key the Portal writes (worker.js BLOCK_KEY); written here by the admin, for the throwaway trainee only, then removed
      await post('/api/storage/set', { key: 'access:blocked', value: JSON.stringify({ ids: { [temp.id]: { why: 'offboarded', by: 'crawl-admin' } } }) }, adminTok);
      try {
        const t = await post('/api/auth/portal', { ticket: ticket({ first: temp.first, last: temp.last, b: temp.b, p: 'ESTATE PLANNING', exp: Date.now() + 5 * 60e3 }) });
        ok(t.status === 403 && t.j.code === 'access-offboarded', `an offboarded trainee's Portal ticket → ${t.status} ${t.j && t.j.code}`);
        for (const [p, b] of [['/api/storage/get', { key: `progress:${temp.id}` }], ['/api/auth/refresh', {}], ['/api/ai/call', { id: 'call-d1', lines: [{ who: 'me', text: 'Hello' }] }]]) {
          const r = await post(p, b, temp.tok); ok(r.status === 401 || r.status === 403, `an offboarded trainee's token still works: POST ${p} → ${r.status}`);
        }
      } finally { await post('/api/storage/delete', { key: 'access:blocked' }, adminTok); }
    });
    await section('admin: no sideways scroll on Admin', async () => {
      for (const go of [() => LSHAdmin.sub('cards'), () => LSHAdmin.sub('ranks'), () => LSHAdmin.sub('people'), () => LSHAdmin.amc('files'), () => LSHAdmin.amc('videos'), () => LSHAdmin.amc('links')]) {
        await a.evaluate(go); await a.waitForTimeout(150);
        const w = await a.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
        ok(w[0] <= w[1] + 1, `Admin ${go.toString().slice(6, 40)} scrolls sideways (${w[0]} > ${w[1]})`);
      }
    });
  } finally {
    await browser.close();
  }
  return { trainees: P.length };
}

/* ============================== live mode ============================== */
async function live() {
  const html = { status: 0, text: '' };
  await section('live: the page and /version', async () => {
    Object.assign(html, await get('/'));
    ok(html.status === 200 && /text\/html/.test(html.type), `/ → ${html.status} ${html.type}`);
    ok(/portal-gate\.js/.test(html.text) && /<div id="app">/.test(html.text), '/ carries the sign-in gate (js/portal-gate.js and #app)');
    const v = await get('/version');
    ok(v.status === 200, `/version → ${v.status}`);
    ok(/Secure mode: ON/.test(v.text), `/version: Secure mode is not ON:\n${v.text}`);
    ok(/Portal sign-in secret: set/.test(v.text), '/version: the Portal sign-in secret is not set');
    ok(/^AI grading \(Claude\): on, \S+/m.test(v.text), `/version: AI grading is not on: ${(v.text.match(/AI grading.*$/m) || ['(no AI line)'])[0]}`);
    const s = await post('/api/auth/status'); ok(s.status === 200 && s.j && s.j.secure === true, `/api/auth/status → ${s.status} ${s.text}`);
    ok(s.j && s.j.portalOnly === true && s.j.portalSecret === true, `/api/auth/status: ${s.text}`);
  });
  await section('live: no-token probes and GET /api', async () => {
    for (const [p, b] of GUARDED) { const r = await post(p, b); ok(r.status === 401, `no token: POST ${p} → ${r.status}, expected 401`); }
    for (const p of ['/api/storage/get', '/api/storage/list', '/api/ai/calls', '/api/ai/check', '/api/ai/grade', '/api/auth/status']) { const r = await get(p); ok(r.status === 405, `GET ${p} → ${r.status}, expected 405`); }
    const r = await post('/api/storage/list', { prefix: '' }, `a.admin.${Date.now() + 3600e3}.forged`); ok(r.status === 401, `a forged admin token → ${r.status}`);
  });
  await section('live: private files', async () => {
    for (const [p, marker] of PRIVATE) { const r = await get(p); ok(r.status === 404 || (r.status !== 200 || !r.text.includes(marker)), `${p} is served (${r.status}, ${r.text.length} bytes)`); }
    for (const [p, marker] of SHOULD_NOT_SERVE) { const r = await get(p); if (r.status === 200 && r.text.includes(marker)) warn(`${p} is served publicly (${r.text.length} bytes): not secret, but add it to .assetsignore`); }
  });
  let assets = 0;
  await section('live: versioned assets', async () => {
    const refs = [...new Set([...html.text.matchAll(/(?:src|href)="(\/[^"]+\?v=[^"]+)"/g)].map((m) => m[1]))];
    ok(refs.length >= 15, `index.html has ${refs.length} versioned assets, expected 15 or more`);
    for (const ref of refs) { const r = await fetch(url(ref)); assets++; ok(r.status === 200, `${ref} → ${r.status}`); }
  });
  let loaded = 0;
  await section('live: the page in a browser', async () => {
    const browser = await chromium.launch();
    try {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } }); await stubExternals(ctx);
      const page = await ctx.newPage();
      // The page itself asks only /api/auth/status and, with no token, the course links (refused, so the console shows a 401).
      await ctx.route((u) => u.href.startsWith(BASE + 'api/'), (r) => {
        const q = r.request(), p = new URL(q.url()).pathname;
        if (q.headers().authorization) { fails.push(`the page sent a token to ${p}`); return r.abort(); }
        if (q.method() === 'POST' && p !== '/api/auth/status') apiNoToken.push(p);
        return r.continue();
      });
      const apiNoToken = [], seen = [];
      watch(page, 'live page', [/status of 401/]);
      page.on('response', (res) => { const q = res.request(); if (res.url().startsWith(BASE) && ['script', 'stylesheet', 'font', 'image', 'document'].includes(q.resourceType())) seen.push([res.url(), res.status(), q.resourceType()]); });
      page.on('requestfailed', (q) => { if (q.url().startsWith(BASE)) fails.push(`live page: ${q.url()} failed (${q.failure() && q.failure().errorText})`); });
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await page.waitForSelector('#gate-box', { timeout: 15000 });
      ok(await page.locator('#gate-box').isVisible(), 'the sign-in gate shows');
      // the admin sign-in form is there (not used: live mode never signs in)
      if (!(await page.locator('#gate-apass').count())) { const t = page.locator('#gate-box button:has-text("Admin"), #gate-box a:has-text("Admin")'); if (await t.count()) await t.first().click(); }
      ok(await page.locator('#gate-apass').count() === 1, 'the admin sign-in form is on the gate');
      for (const [u, s, t] of seen) { loaded++; ok(s === 200 || s === 304, `live page: ${t} ${u.replace(BASE, '/')} → ${s}`); }
      ok(seen.some(([, , t]) => t === 'script') && seen.some(([, , t]) => t === 'stylesheet') && seen.some(([, , t]) => t === 'image'), `live page: scripts, stylesheets and images were loaded (${seen.length})`);
      ok(apiNoToken.every((p) => /^\/api\/storage\/get$/.test(p)), `live page: unexpected API calls ${apiNoToken.join(', ')}`);
    } finally { await browser.close(); }
  });
  return { assets, loaded };
}

(async () => {
  console.log(`Admin & security crawl (${LIVE ? 'live' : 'local'}): ${BASE}`);
  let out = {};
  try { out = LIVE ? await live() : await local(); }
  catch (e) { fails.push(String(e && e.stack || e)); }
  const secs = ((Date.now() - T0) / 1000).toFixed(1);
  if (warns.length) console.warn(`Warnings (${warns.length}):\n` + warns.map((w) => '  ! ' + w).join('\n'));
  if (fails.length) {
    console.error(`FAILED: ${fails.length} of ${checks} checks failed (${secs} s):\n` + fails.map((f) => '  ✗ ' + f).join('\n'));
    process.exit(1);
  }
  console.log(`OK: ${checks} checks passed in ${secs} s (${LIVE ? `live: ${out.assets} versioned assets, ${out.loaded} same-origin page loads` : `local: ${out.trainees} trainees seeded, every Admin screen`}).`);
})();
