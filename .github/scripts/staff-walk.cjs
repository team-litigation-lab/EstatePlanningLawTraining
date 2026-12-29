// The staff edition, walked end to end: every step of every day and every page, as staff and as an admin. Nothing on
// screen may name a trainer-run feature, every day opens from the start, and a Knowledge Check can be retaken with the best kept.
// (js/lsh-staff.js and worker.js's staff edition, on the course's own site)
// Usage: node .github/scripts/staff-walk.cjs http://localhost:8787/   (server.mjs with ci-admin / ci-portal)
const { chromium } = require('playwright');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const BASE = process.argv[2] || 'http://localhost:8787/';
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ticket = (t) => { const p = b64u(JSON.stringify(Object.assign({ p: 'STAFF ESTATE PLANNING' }, t))); return `${p}.${b64u(crypto.createHmac('sha256', 'portal-sso:ci-portal').update(p).digest())}`; };
const BAD = /\btrainers?\b|\btrainees?\b|\bbatch sheet\b|\branking|\bpresenter\b|\bclassroom\b|\battendance sheet\b|\bfacilitator|\bmock call|\bshadowing\b|\bbatch(es)?\b/i;

(async () => {
  const browser = await chromium.launch(), errors = [], bad = [];
  const open = async (t) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cm-training-activity/, (r) => r.fulfill({ status: 200, body: '' }));
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(BASE + '?ticket=' + encodeURIComponent(ticket(t))); await p.waitForSelector('.day-card'); return p;
  };
  // the page's words, tooltips and labels; the case file's own words (a spoiled "batch" of beer) aren't the course's
  const look = async (p, what) => {
    const t = await p.evaluate(() => { const o = document.querySelector('#overlay'), a = [document.getElementById('app').innerText, o ? o.innerText : ''];
      document.querySelectorAll('#app [title], #app [aria-label], #app [placeholder]').forEach((e) => e.offsetParent && a.push(e.title, e.getAttribute('aria-label'), e.getAttribute('placeholder'))); return a.filter(Boolean).join('\n'); });
    assert.ok(t.length > 60, what + ' is blank');
    for (const l of t.split('\n')) if (BAD.test(l) && !/spoiled batch|small-batch|processor batch|batch and forced/i.test(l)) bad.push(`${what}: ${l.slice(0, 140)}`);
  };
  const p = await open({ first: 'Sam', last: 'Staff', b: 'B100926', exp: Date.now() + 3e5 });
  await look(p, 'dashboard');
  assert.equal(await p.locator('.day-card .module-start-btn:not([disabled])').count(), await p.evaluate(() => [...document.querySelectorAll('.day-card')].filter((c) => c.querySelector('.module-start-btn')).length), 'every day opens from the start');
  let steps = 0;
  for (const n of await p.evaluate(() => LN_COURSE.days.map((d) => d.day))) {
    await p.evaluate((d) => goto('day', d), n); await look(p, `day ${n}`);
    const count = await p.evaluate((d) => { state.dayNum = d; state.step = 0; goto('player'); return stepsOf(dayByNum(d)).length; }, n);
    for (let i = 0; i < count; i++) { await p.evaluate((k) => stepTo(k), i); await look(p, `day ${n} step ${i + 1}`); steps++; }
    assert.equal(await p.locator('.pb-pres:visible').count(), 0);
    if (await p.evaluate((d) => { const k = Object.keys(window).find((x) => /Lab$/.test(x) && window[x] && typeof window[x].open === 'function'); if (k) window[k].open(d); return !!k; }, n)) await look(p, `day ${n} Practice Lab`);
  }
  await p.evaluate(() => goto('dashboard'));
  if (await p.evaluate(() => !!(window.BLA && BLA.kcPicker))) {
    await p.evaluate(() => BLA.kcPicker()); await look(p, 'Knowledge Check list');
    await p.evaluate(() => { closeOverlay(); BLA.lessons(); }); await look(p, 'Open Lessons'); await p.evaluate(() => closeOverlay());
  }

  // ✍️ Knowledge Check: right answers, then wrong ones: the best score stands
  const kc = await p.evaluate(() => { if (!/^Business Law/.test(LN_COURSE.title)) return ''; const m = dayByNum(1).modules.find((x) => /knowledge check/i.test(x.title)); openModule(1, m.id); return m.id; });
  const take = async (right) => {
    await p.waitForSelector('.px-start, .px-opt, .stage-body button');
    for (let g = 0; g < 80; g++) {
      if (await p.locator('.px-opt:not([disabled])').count()) {
        const k = await p.evaluate((ok) => { const o = [...document.querySelectorAll('.px-opt:not([disabled])')], id = state.stepId; void id; return ok ? 0 : o.length - 1; }, right);
        await p.locator('.px-opt:not([disabled])').nth(k).click();
      } else if (await p.locator('.px-next button').count()) await p.locator('.px-next button').first().click();
      else { const s = p.locator('.stage-body button:has-text("Start"), .stage-body button:has-text("again"), .stage-body button:has-text("Again")').first();
        if (g && (await p.evaluate((id) => ((state.progress.practice || {})[id] || {}).runs || 0, kc)) > (right ? 0 : 1)) return; await s.click(); }
    }
    throw new Error('the Knowledge Check never ended');
  };
  if (kc) {
  await take(true); const one = await p.evaluate((id) => state.progress.practice[id], kc);
  await take(false); const two = await p.evaluate((id) => state.progress.practice[id], kc);
  assert.equal(two.runs, 2, 'a Knowledge Check can be taken again'); assert.equal(two.best, Math.max(one.last, two.last), 'the best score stands');
  }
  await p.evaluate(() => goto('scorecard')); await p.waitForTimeout(1200); await look(p, 'My Scorecard');
  await p.waitForTimeout(1500);

  const a = await open({ r: 'a', n: 'Admin', exp: Date.now() + 3e5 });
  await look(a, 'admin dashboard');
  if (await a.evaluate(() => !!(window.BLA && BLA.switchView))) { await a.evaluate(() => BLA.switchView()); await look(a, 'admin staff view'); await a.evaluate(() => BLA.switchView()); }
  await a.click('.nav button:has-text("Admin")'); await a.waitForFunction(() => /sam staff/i.test(document.getElementById('app').innerText)); await look(a, 'admin scorecards');
  await a.evaluate(() => { const r = document.querySelector('.lsc-sheet tbody tr'); if (r) r.click(); }); await look(a, 'admin card');
  assert.equal(await a.locator('.lsc-fb:visible').count(), 0, 'no trainer feedback box');
  if (await a.evaluate(() => !!window.LSHAdmin)) {
  for (const s of ['ranks', 'people']) { await a.evaluate((x) => LSHAdmin.sub(x), s); await a.waitForFunction(() => /sam staff/i.test(document.getElementById('app').innerText)); await look(a, 'admin ' + s); }
  for (const s of ['files', 'links']) { await a.evaluate((x) => LSHAdmin.amc(x), s); await look(a, 'admin ' + s); }
  }
  await browser.close();
  if (errors.length || bad.length) { console.error([...new Set([...errors.map((e) => 'page error: ' + e), ...bad])].slice(0, 40).join('\n')); process.exit(1); }
  console.log(`OK: ${steps} steps over every day, the labs, the scorecard and Admin: nothing trainer-run, and the Knowledge Check retakes.`);
})().catch((e) => { console.error(e); process.exit(1); });
