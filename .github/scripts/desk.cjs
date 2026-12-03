// 🗂 The Practice Lab desk, played end to end: every Practice Lab and Knowledge Check is answered right through the page
// (each choice, each typed box with its model answer, each figure, each order), and must finish at 100/100. At every task
// the desk must fit the window with no page scroll and nothing under the Previous / Next bar.
// Usage: node .github/scripts/desk.cjs http://localhost:8787/ [width height]   (server.mjs with PORTAL_SSO_SECRET=ci-portal)
const { chromium } = require('playwright');
const crypto = require('node:crypto');
const BASE = process.argv[2] || 'http://localhost:8787/';
const vp = { width: +(process.argv[3] || 1366), height: +(process.argv[4] || 768) };
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ticket = (t) => { const p = b64u(JSON.stringify(t)); return `${p}.${b64u(crypto.createHmac('sha256', 'portal-sso:ci-portal').update(p).digest())}`; };
(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: vp });
  const fail = [];
  p.on('pageerror', (e) => fail.push('page error: ' + e.message));
  await p.route(/canva\.com|drive\.google\.com|fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
  await p.goto(BASE + '?ticket=' + encodeURIComponent(ticket({ first: 'Desk', last: 'Check', b: 'B100926', exp: Date.now() + 600000 })));
  await p.waitForSelector('.day-card');
  const mods = await p.evaluate(() => LN_COURSE.days.flatMap((d) => d.modules.filter((m) => m.kind === 'practice').map((m) => ({ day: d.day, id: m.id }))));
  for (const { day, id } of mods) {
    await p.evaluate((day) => goto('day', day), day);
    await p.click('.stage-bar .btn-primary'); await p.waitForSelector('.stage');
    for (let i = 0; i < 300 && !(await p.$(`#px-${id}`)); i++) await p.click('.next-btn');
    await p.click(`#px-${id} .px-intro .btn-primary`);
    for (let guard = 0; guard < 80; guard++) {
      const w = await p.evaluate((id) => CSPractice.where(id), id);
      if (w.at >= w.n) break;
      const st = w.step, sel = `#px-${id}`;
      if (await p.$('.dk-desk')) {
        const r = await p.evaluate(() => ({ bar: document.querySelector('.player-bar').getBoundingClientRect(), scroll: document.scrollingElement.scrollHeight - innerHeight }));
        if (r.bar.bottom > vp.height || r.scroll > 1) fail.push(`${id} task ${w.at + 1}: the page does not fit the window`);
      }
      if (st.t === 'choice') await p.click(`${sel} .px-opt >> nth=${st.options.findIndex((o) => o.ok)}`);
      else if (st.t === 'fields') { for (let k = 0; k < st.fields.length; k++) await p.fill(`#px-${id}-f${k}`, st.fields[k].answer); await p.click(`${sel} .px-step .btn-primary`); }
      else if (st.t === 'number') { await p.fill(`#px-${id}-n`, String(st.answer)); await p.click(`${sel} .px-step .btn-primary`); }
      else if (st.t === 'order') { for (let k = 0; k < st.items.length; k++) await p.click(`${sel} .px-opts .px-opt:text-is(${JSON.stringify(st.items[k])})`); }
      const bad = await p.$$eval(`${sel} .px-fb.bad, ${sel} .px-order li.bad`, (e) => e.map((x) => x.textContent.slice(0, 160)));
      if (bad.length) fail.push(`${id} task ${w.at + 1} (${st.t}) marked wrong with the model answer: ${bad.join(' | ')}`);
      await p.click(`${sel} .px-next .btn-primary`);
    }
    const score = await p.evaluate((id) => CSPractice.score(id), id);
    if (score !== 100) fail.push(`${id}: finished at ${score}/100 with every model answer`);
    else console.log(`${id}: 100/100`);
    const saved = await p.evaluate((id) => ((state.progress || {}).practice || {})[id] || null, id);
    if (!saved || saved.best !== 100) fail.push(`${id}: the run was not saved to the trainee's progress at 100`);
    const desk = await p.evaluate((id) => !!(CS_PRACTICE[moduleById(id).sim] || {}).desk, id);
    if (desk && !(Array.isArray(saved && saved.bestParts) && saved.bestParts.length === 5 && saved.bestParts.every((x) => x.score === 100))) fail.push(`${id}: the desk's automated grader did not save its five activity scores`);
  }
  await browser.close();
  if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
  console.log(`OK: ${mods.length} practice sessions play through at 100/100 and fit at ${vp.width}×${vp.height}.`);
})().catch((e) => { console.error(e); process.exit(1); });
