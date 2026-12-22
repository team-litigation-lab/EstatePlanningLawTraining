// 🕷 The Trainee crawler: signs in as a trainee through the Portal's single sign-on and visits everything a trainee can
// reach, failing on anything broken. It covers the dashboard (every card, tile and Topics pop-up; Training Expectations
// lives in the Foundational course only), every Day page, every step of every day through the player (Next, Previous, the Slide Map, the agenda rows, the
// one-screen pager on each paged step, every Practice Lab and Knowledge Check task, every desk tab, Tips, Every activity and
// the 📞 Client call pop-up, the Written Response grader, the handouts), every top-nav button and every item of the Tools ▾,
// Guides ▾ and Open Lessons ▾ menus, Switch View (both ways), the LSH Academy Index link (its href only), the Case Profile
// (every day's file, all 12 tabs, every page), the Scorecard, and Sign out.
// What fails: an uncaught page error or console error, a same-origin request that fails or answers ≥400 (but /api/ai/*,
// which answers 503 or "off" with no ANTHROPIC_API_KEY), an empty stage, "undefined", "null" or "NaN" in visible text,
// a broken image, a button that throws, a page that scrolls vertically, a same-origin link that doesn't answer 200, and an
// external deck or video address that isn't well formed. Every request off this site is stubbed (no Canva, Google or Portal).
// Usage: node .github/scripts/crawl-trainee.cjs http://localhost:8791/   (server.mjs with PORTAL_SSO_SECRET=ci-portal)
//        CRAWL_VP=1920x1080 picks the viewport (default 1366x768); CRAWL_DAYS=1,2 narrows a local run.
const { chromium } = require('playwright');
const crypto = require('node:crypto');

const BASE = process.argv[2] || 'http://localhost:8791/';
const ORIGIN = new URL(BASE).origin;
const [VW, VH] = (process.env.CRAWL_VP || '1366x768').split('x').map(Number);
const ONLY = process.env.CRAWL_DAYS ? process.env.CRAWL_DAYS.split(',').map(Number) : null;
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ticket = (t) => { const p = b64u(JSON.stringify(t)); return `${p}.${b64u(crypto.createHmac('sha256', 'portal-sso:ci-portal').update(p).digest())}`; };
const DECK = /^https:\/\/www\.canva\.com\/design\/[\w-]+\/[\w-]+\/view\?embed$/, VIDEO = /^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/preview$/;
const DRIVE_PAGE = /^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/(view|preview)$/;
const AI = /\/api\/ai\//;   // no ANTHROPIC_API_KEY locally: 503 or "off" is expected

const t0 = Date.now();
const RUN = t0.toString(36).slice(-5).toUpperCase();   // a fresh trainee each run: the local server keeps its records while it runs
const lap = (what) => { if(process.env.CRAWL_DEBUG) console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${what}`); };
const fails = [], seenFail = new Set(), ignored = new Map();
let where = 'sign-in';
const fail = (msg) => { const k = `${where}: ${msg}`; if(!seenFail.has(k)){ seenFail.add(k); fails.push(k); } };
const ignore = (why) => ignored.set(why, (ignored.get(why) || 0) + 1);
const count = { days: 0, dayPages: 0, steps: 0, pagedSteps: 0, pages: 0, tasks: 0, deskTabs: 0, overlays: 0, nav: 0, menuItems: 0, profileTabs: 0, sameOrigin: 0, external: 0, aiCalls: 0 };
const links = new Map();   // href → where it was first seen
const sameOriginOk = new Set();

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  // Off this site, nothing goes out: an empty script or stylesheet, or a stub page.
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if(u.startsWith(ORIGIN) || u.startsWith('data:') || u.startsWith('blob:')) return r.continue();
    ignore(`stubbed external request (${new URL(u).host})`);
    const type = r.request().resourceType();
    return r.fulfill({ status: 200, contentType: type === 'script' ? 'text/javascript' : type === 'stylesheet' ? 'text/css' : 'text/html', body: type === 'script' || type === 'stylesheet' ? '' : '<html><body>stub</body></html>' });
  });
  const watch = (p, tag) => {
    p.on('pageerror', (e) => fail(`${tag}uncaught page error: ${e.message}`));
    p.on('console', (m) => {
      if(m.type() !== 'error') return;
      const url = (m.location() || {}).url || '', text = m.text();
      if(AI.test(url) || (/Failed to load resource/.test(text) && AI.test(url))) return ignore('console error for /api/ai/* (no ANTHROPIC_API_KEY locally)');
      if(url && !url.startsWith(ORIGIN)) return ignore(`console error from a stubbed external embed (${url.slice(0, 60)})`);
      fail(`${tag}console error: ${text}${url ? ` (${url})` : ''}`);
    });
    p.on('requestfailed', (r) => { if(r.url().startsWith(ORIGIN) && !/ERR_ABORTED/.test((r.failure() || {}).errorText || '')) fail(`${tag}request failed: ${r.method()} ${r.url()} ${(r.failure() || {}).errorText}`); });
    p.on('response', (r) => {
      const u = r.url(); if(!u.startsWith(ORIGIN) || r.status() < 400) return;
      if(AI.test(u)) return ignore(`/api/ai/* answered ${r.status()} (no ANTHROPIC_API_KEY locally)`);
      fail(`${tag}${r.request().method()} ${u.replace(ORIGIN, '')} answered ${r.status()}`);
    });
  };
  const page = await ctx.newPage();
  watch(page, '');
  ctx.on('page', (p) => watch(p, '[pop-up window] '));

  // ---------- helpers ----------
  const raf = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async (long) => { await raf(); await page.waitForTimeout(long ? 420 : 40); };   // js/lsh-fit.js re-pages 350 ms after a redraw
  const click = async (sel, what, opts) => {
    try { await page.click(sel, Object.assign({ timeout: 5000 }, opts || {})); return true; }
    catch(e) { fail(`couldn't click ${what || sel}: ${e.message.split('\n')[0]}`); return false; }
  };
  const harvest = async () => {
    for(const h of await page.$$eval('a[href], iframe[src]', (els) => els.map((e) => e.getAttribute('href') || e.getAttribute('src'))))
      if(h && !h.startsWith('javascript:') && !h.startsWith('#') && !links.has(h)) links.set(h, where);
  };
  // the light checks every screen gets
  const check = async (opts) => {
    opts = opts || {};
    const r = await page.evaluate((o) => {
      const vis = (el) => !!(el && el.offsetParent !== null && el.getClientRects().length);
      const main = document.querySelector(o.stage || 'main') || document.querySelector('#app');
      const text = (main && main.innerText || '').trim();
      const media = main ? [...main.querySelectorAll('img, iframe, svg')].some(vis) : false;
      const body = document.body.innerText;
      const bad = [];
      for(const m of body.matchAll(/(.{0,40})\b(undefined|NaN|null)\b(.{0,40})/g)) bad.push(m[0].replace(/\s+/g, ' ').trim());
      const imgs = [...document.querySelectorAll('img')].filter((i) => vis(i) && i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src'));
      const pending = [...document.querySelectorAll('img')].filter((i) => vis(i) && !i.complete).length;
      return { view: window.state && state.view, empty: !text && !media, bad, imgs, pending, scroll: document.scrollingElement.scrollHeight - window.innerHeight,
        hscroll: document.documentElement.scrollWidth - window.innerWidth };
    }, opts);
    if(r.empty) fail(`${opts.stage || 'main'} is empty (no visible text)`);
    for(const b of r.bad) fail(`visible text shows "${b}"`);
    if(r.pending) { await page.waitForFunction(() => [...document.querySelectorAll('img')].every((i) => i.complete), null, { timeout: 8000 }).catch(() => {});
      for(const s of await page.$$eval('img', (is) => is.filter((i) => i.offsetParent && i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')))) fail(`broken image ${s}`); }
    for(const s of r.imgs) fail(`broken image ${s}`);
    // one screen, no scrolling: the dashboard, the Day pages, the player's steps and the Case Profile (as fit.cjs). Report
    // pages such as the Scorecard are long by design and may scroll.
    const oneScreen = ['dashboard', 'day', 'player', 'profile'].includes(r.view);
    if(!opts.scrollOk && oneScreen && r.scroll > 2) fail(`the page scrolls vertically by ${r.scroll}px`);
    if(!oneScreen && r.scroll > 2) ignore(`the ${r.view} page scrolls (${r.scroll}px): not a one-screen view`);
    if(r.hscroll > 1) fail(`the page scrolls sideways by ${r.hscroll}px`);
    await harvest();
  };
  // an overlay opens (with something in it) and closes with its Close button, or by a click on the backdrop
  const overlayCycle = async (open, what, how) => {
    if(!(await open())) return;
    try { await page.waitForSelector('#overlay .overlay-card', { timeout: 4000 }); }
    catch(e) { fail(`${what}: the pop-up didn't open`); return; }
    count.overlays++;
    await settle();
    const txt = (await page.textContent('#overlay .overlay-body')).trim();
    if(!txt) fail(`${what}: the pop-up is empty`);
    await check({ stage: '#overlay', scrollOk: true });
    if(how === 'backdrop') await page.mouse.click(4, VH - 4);
    else await click('#overlay .overlay-foot .btn', `${what}: Close`);
    if(await page.$('#overlay')) { fail(`${what}: the pop-up didn't close (${how || 'Close'})`); await page.evaluate(() => window.closeOverlay && closeOverlay()); }
  };
  // every page of each one-screen pager on the screen, and back to page 1
  const pagers = async () => {
    const n = await page.$$eval('.nx-pager', (ps) => ps.filter((p) => p.offsetParent).length);
    if(!n) return;
    count.pagedSteps++;
    for(let k = 0; k < n; k++) {
      const pg = page.locator('.nx-pager:visible').nth(k);
      const lbl = (await pg.locator('.nx-pg').textContent()) || '';
      const m = /^PAGE (\d+) OF (\d+)$/.exec(lbl.trim());
      if(!m) { fail(`pager ${k + 1} shows "${lbl}" (expected PAGE X OF Y)`); continue; }
      const total = Number(m[2]);
      if(total < 2) fail(`pager ${k + 1} shows ${lbl} (a pager with one page)`);
      // back to page 1 first (a page shown earlier is remembered)
      for(let g = 0; g < total && !(await pg.locator('.nx-prev').isDisabled()); g++) await pg.locator('.nx-prev').click();
      for(let p = 1; p <= total; p++) {
        const now = ((await pg.locator('.nx-pg').textContent()) || '').trim();
        if(now !== `PAGE ${p} OF ${total}`) { fail(`pager ${k + 1}: expected PAGE ${p} OF ${total}, got "${now}"`); break; }
        count.pages++;
        const r = await page.evaluate((k) => {
          const pg = [...document.querySelectorAll('.nx-pager')].filter((p) => p.offsetParent)[k], c = pg && pg.previousElementSibling;
          return c ? { text: c.innerText.trim().length, over: c.scrollHeight - c.clientHeight } : null;
        }, k);
        if(r && !r.text) fail(`pager ${k + 1} PAGE ${p} OF ${total} is blank`);
        if(r && r.over > 2) fail(`pager ${k + 1} PAGE ${p} OF ${total} needs ${r.over}px more (it should fit)`);
        if(p < total) {
          if(await pg.locator('.nx-more').isDisabled()) { fail(`pager ${k + 1}: Next › is disabled on PAGE ${p} OF ${total}`); break; }
          await pg.locator('.nx-more').click();
        } else if(!(await pg.locator('.nx-more').isDisabled())) fail(`pager ${k + 1}: Next › is still enabled on the last page`);
      }
      await check({ scrollOk: false });
      for(let g = 0; g < total && !(await pg.locator('.nx-prev').isDisabled()); g++) await pg.locator('.nx-prev').click();
      const back = ((await pg.locator('.nx-pg').textContent()) || '').trim();
      if(back !== `PAGE 1 OF ${total}`) fail(`pager ${k + 1}: ‹ Prev doesn't lead back to page 1 ("${back}")`);
    }
  };
  const stepInfo = () => page.evaluate(() => { const m = /Step (\d+) of (\d+)/.exec((document.querySelector('.step-count') || {}).textContent || ''); return m ? [Number(m[1]), Number(m[2])] : null; });
  const atDashboard = async () => { await page.evaluate(() => goto('dashboard')); await page.waitForSelector('.day-card'); };
  // a top-bar ▾ menu: open it, then click the item
  const menuItem = async (menu, idx) => {
    await page.click(`.nx-menu:has(.nx-dd[aria-label="${menu}"]) > .nx-dd-btn`);
    const it = page.locator(`.nx-dd[aria-label="${menu}"] [role="menuitem"]`).nth(idx);
    try { await it.waitFor({ state: 'visible', timeout: 3000 }); }
    catch(e) { fail(`${menu} ▾ item ${idx + 1} isn't visible when the menu is open`); await page.keyboard.press('Escape'); return false; }
    await it.click({ timeout: 5000 });
    return true;
  };

  // ---------- sign in ----------
  await page.goto(BASE + '?ticket=' + encodeURIComponent(ticket({ first: 'Crawl', last: 'Trainee ' + RUN, b: 'B100926', exp: Date.now() + 5 * 60 * 1000 })));
  await page.waitForFunction(() => window.state && state.progress, null, { timeout: 15000 });
  await page.waitForSelector('.day-card');
  if(await page.evaluate(() => state.isAdmin)) fail('the Portal sign-in opened as an admin, not a trainee');
  if(!/Crawl Trainee/.test(await page.textContent('.topbar .who'))) fail('the top bar doesn\'t show the trainee\'s name');
  const course = await page.evaluate(() => LN_COURSE.days.map((d) => ({ day: d.day, title: d.title, modules: d.modules.map((m) => ({ id: m.id, kind: m.kind, title: m.title })) })));
  const days = course.filter((d) => !ONLY || ONLY.includes(d.day));

  // ---------- the dashboard ----------
  where = 'Dashboard';
  await settle(true); await check();
  const dayIds = await page.$$eval('.day-card', (els) => els.map((e) => e.id));
  if(dayIds.join() !== course.map((d) => 'day-' + d.day).join()) fail(`the Day cards are ${dayIds.join()} (expected one per day)`);
  // Training Expectations lives in the Foundational course only: this course's dashboard must not carry it
  if(/Training Expectations/i.test(await page.textContent('.nx-dash'))) fail('the dashboard still shows Training Expectations (it belongs to the Foundational course only)');
  for(const d of course) {
    where = `Dashboard · Day ${d.day} ☰ Topics`;
    await overlayCycle(() => click(`#day-${d.day} .module-topics-btn`, 'Topics'), 'Topics', d.day % 2 ? 'backdrop' : 'close');
    if(await page.$(`#day-${d.day} .nx-part`)) {
      where = `Dashboard · Day ${d.day} 🧪 Lab`;
      if(await click(`#day-${d.day} .nx-part`, '🧪 Lab')) { await page.waitForSelector('.stage-module .px-box', { timeout: 5000 }).catch(() => fail('🧪 Lab doesn\'t open the Practice Lab')); await settle(); await check(); }
      await atDashboard();
    }
  }
  where = 'Dashboard · Know Your Tools Start →';
  if(await click('.nx-ucard:has-text("Know Your Tools") .nx-start', 'Know Your Tools Start →')) { await page.waitForSelector('.tool-card', { timeout: 5000 }).catch(() => fail('it doesn\'t open Know Your Tools')); await settle(true); await check(); }
  await atDashboard();
  // the KPI tiles that are links, and the utility cards' Open buttons
  const tiles = await page.$$eval('.nx-kpi-link', (t) => t.length);
  for(let k = 0; k < tiles; k++) {
    where = `Dashboard · KPI tile ${k + 1}`;
    await page.locator('.nx-kpi-link').nth(k).click(); await settle(true); await check();
    await atDashboard();
  }
  for(const [k, label] of (await page.$$eval('.nx-card-util', (cs) => cs.map((c) => c.querySelector('.nx-card-t').textContent))).entries()) {
    where = `Dashboard · ${label} card · Open`;
    await page.locator('.nx-card-util .nx-card-bar button').nth(k).click(); await settle(true); await check();
    await atDashboard();
  }
  where = 'Dashboard · LSH Atlas card';
  const atlas = await page.getAttribute('.nx-atlas a.nx-open', 'href');
  if(!/^https:\/\/[\w.-]+\/api\/launch\?tool=kb$/.test(atlas || '')) fail(`the Atlas Open ↗ href is malformed: ${atlas}`);

  // ---------- the top bar ----------
  const navCheck = async () => {
    where = 'Top bar · LSH Academy Index';
    const idx = await page.getAttribute('.nav a.nav-portal', 'href');
    try { const u = new URL(idx); if(u.protocol !== 'https:' || !u.hostname.includes('.')) throw new Error(); } catch(e) { fail(`the LSH Academy Index href is malformed: ${idx}`); }
    count.nav++;
    for(const label of await page.$$eval('.nav > button', (bs) => bs.map((b) => b.textContent.trim()))) {
      if(/Sign out|Switch View/.test(label)) continue;
      where = `Top bar · ${label}`;
      count.nav++;
      if(await click(`.nav > button:has-text("${label}")`, label)) { await settle(true); await check(); if(await page.$('.nav > button.active') === null && !/Practice/.test(label)) fail('no top-nav button is marked active'); }
      await atDashboard();
    }
    for(const menu of ['Tools', 'Guides', 'Lessons']) {
      const items = await page.$$eval(`.nx-dd[aria-label="${menu}"] [role="menuitem"]`, (is) => is.map((i) => i.textContent.trim()));
      if(!items.length) fail(`the ${menu} ▾ menu is empty`);
      count.nav++;
      for(let k = 0; k < items.length; k++) {
        where = `Top bar · ${menu} ▾ · ${items[k]}`;
        count.menuItems++;
        if(await menuItem(menu, k)) { await settle(true); await check({ scrollOk: !!(await page.$('#overlay')) }); }
        if(await page.$('#overlay')) await overlayCycle(async () => true, items[k]);
        await atDashboard();
      }
    }
    where = 'Top bar · ⇄ Switch View (dashboard → lesson view)';
    count.nav++;
    if(await click('.nav .nx-switch', 'Switch View')) { await page.waitForSelector('.obj-list', { timeout: 5000 }).catch(() => fail('Switch View doesn\'t open a Day page')); await settle(); await check(); }
    await atDashboard();
  };
  await navCheck();

  // ---------- every day: its page, then every step through the player ----------
  const answerTask = async (id) => {
    const w = await page.evaluate((id) => { const x = CSPractice.where(id); return x.step ? { t: x.step.t, n: (x.step.items || x.step.fields || []).length } : null; }, id);
    if(!w) return false;
    const box = `#px-${id}`;
    if(w.t === 'choice') await click(`${box} .px-opts .px-opt >> nth=0`, 'an answer');
    else if(w.t === 'fields') { const ins = page.locator(`${box} .px-fields input`); for(let i = 0; i < await ins.count(); i++) await ins.nth(i).fill('Crawler answer'); await click(`${box} button:has-text("Check")`, 'Check'); }
    else if(w.t === 'number') { await page.fill(`${box} .px-num input`, '100'); await click(`${box} button:has-text("Check")`, 'Check'); }
    else if(w.t === 'order') { for(let i = 0; i < w.n; i++) await click(`${box} .px-opts .px-opt >> nth=0`, 'an order step'); }
    else { fail(`a task of an unknown type "${w.t}"`); return false; }
    if(!(await page.$(`${box} .px-fb, ${box} .px-order li.ok, ${box} .px-order li.bad`))) fail('an answer gets no feedback');
    return true;
  };
  const playPractice = async (m, label, dayN) => {
    const box = `#px-${m.id}`;
    await check();
    const desk = !!(await page.$(`${box} .dk-intro`));
    if(!(await click(`${box} .px-intro .btn-primary`, 'Start'))) return;
    let n = 0, lastSi = -1, seenFile = false;
    for(let guard = 0; guard < 80; guard++) {
      const w = await page.evaluate((id) => CSPractice.where(id), m.id);
      if(w.at >= w.n) break;
      where = `${label} · task ${w.at + 1} of ${w.n}`;
      await settle(!desk && n === 0);
      await check();
      if(!desk) await pagers();
      if(n === 0) {
        // 💡 Tips, 🧪 Every activity and 📞 Client call from the lab frame
        where = `${label} · 💡 Tips`;
        await overlayCycle(() => click(`${box} .nx-tips`, '💡 Tips'), '💡 Tips');
        where = `${label} · 🧪 Every activity`;
        await overlayCycle(() => click(`${box} .nx-every`, '🧪 Every activity'), 'Every activity');
        if(await page.$(`${box} .nx-call`)) {
          where = `${label} · 📞 Client call`;
          count.aiCalls++;
          await overlayCycle(async () => {
            if(!(await click(`${box} .nx-call`, '📞 Client call'))) return false;
            await page.waitForSelector('#overlay .ec', { timeout: 8000 }).catch(() => fail('the call pop-up never draws'));
            const t = await page.textContent('#overlay .ec').catch(() => '');
            if(/couldn't be loaded/.test(t)) fail(`the calls don't load: ${t.trim().slice(0, 120)}`);
            else if(!(await page.$('#overlay .ec-brief'))) fail('the call opens without its brief (the caller and what you know)');
            else if(!(await page.$('#overlay .ec-who'))) fail('the call pop-up shows no caller');
            // no ANTHROPIC_API_KEY locally: the phone is off, with a note saying so (never a real call)
            if(!(await page.$('#overlay .ec-off'))) ignore('the call pop-up shows no "AI calls aren\'t available" note');
            if(await page.$('#overlay #ec-in:not([disabled])')) fail('with AI off, the call\'s answer box is still enabled');
            // ← Every call: one call per day
            if(await page.$('#overlay .ec-brief .btn')) {
              await page.click('#overlay .ec-brief .btn');
              await page.waitForSelector('#overlay .ec-list', { timeout: 5000 }).catch(() => {});
              const calls = await page.$$eval('#overlay .ec-pick', (b) => b.map((x) => x.querySelector('small').textContent));
              if(calls.length !== course.length) fail(`← Every call lists ${calls.length} calls (expected one per day: ${course.length})`);
              if(!calls.some((c) => new RegExp(`^DAY ${dayN} `).test(c))) fail(`← Every call has no call for Day ${dayN}`);
            }
            return true;
          }, '📞 Client call');
        }
        where = `${label} · task ${w.at + 1} of ${w.n}`;
      }
      // a new activity: every tab of its case file
      if(desk) {
        const si = await page.evaluate((id) => { const t = document.querySelector('#px-' + id + ' .nx-trail'); return t ? t.textContent : ''; }, m.id);
        if(si !== lastSi) {
          lastSi = si;
          const tabs = await page.$$eval(`${box} .dk-tab`, (t) => t.map((x) => x.textContent.trim()));
          for(let k = 0; k < tabs.length; k++) {
            where = `${label} · task ${w.at + 1} · desk tab "${tabs[k]}"`;
            await page.click(`${box} .dk-tab >> nth=${k}`); count.deskTabs++;
            // the Client File is the same in every activity of a day: its pages are walked once
            const again = /Client File/.test(tabs[k]) && seenFile;
            await settle(!again); await check(); if(!again) await pagers();
            if(/Client File/.test(tabs[k])) seenFile = true;
          }
          await page.click(`${box} .dk-tab >> nth=0`);
          where = `${label} · task ${w.at + 1} of ${w.n}`;
        }
      }
      if(!(await answerTask(m.id))) break;
      count.tasks++; n++;
      await settle(); await check();
      if(!(await click(`${box} .px-next .btn-primary`, 'Next question →'))) break;
    }
    where = `${label} · the result`;
    await settle(true);
    if(!(await page.$(`${box} .px-done`))) fail('playing every task doesn\'t reach the result card');
    else { await check(); if(!/\d+\/100/.test(await page.textContent(`${box} .px-done h3`))) fail('the result card shows no score'); }
    // the result card hands back to the player: Next → must be there to move on
    if(!(await page.isVisible('.next-btn'))) fail('with the result card up, the player\'s Next → is hidden: the trainee can\'t move on');
    // ↻ Practice again opens the first task (a shift is open again, so the Previous / Next bar steps aside, by design)
    where = `${label} · ↻ Practice again`;
    if(await click(`${box} .px-done .btn`, '↻ Practice again')) {
      await settle();
      if(!(await page.$(`${box} .nx-lab, ${box} .px-step`))) fail('↻ Practice again doesn\'t open the first task');
      else await check();
    }
    return n;
  };

  for(const d of days) {
    count.days++;
    where = `Day ${d.day} page`;
    await atDashboard();
    await click(`#day-${d.day} .module-start-btn`, 'the Day card\'s Start');
    await page.waitForSelector('.obj-list li');
    count.dayPages++;
    await settle(); await check();
    await click('.stage-bar .btn-primary', `Start Day ${d.day} →`);
    await page.waitForSelector('.stage');
    const info = await stepInfo();
    if(!info) { fail('the player shows no Step n of N'); continue; }
    const total = info[1];
    if(info[0] !== 1) { ignore('a Day reopened at its saved step (the crawler goes back to step 1)'); await page.evaluate(() => stepTo(0)); }
    const steps = await page.evaluate((n) => stepsOf(dayByNum(n)).map((s) => ({ type: s.type, kind: s.module && s.module.kind, id: s.module && s.module.id, title: s.title, slide: s.slide })), d.day);
    if(steps.length !== total) fail(`the player counts ${total} steps, stepsOf has ${steps.length}`);
    for(let i = 0; i < total; i++) {
      const s = steps[i];
      if(s.type !== 'module' || s.slide === 0 || s.slide == null) lap(`Day ${d.day} step ${i + 1} ${s.title}`);
      where = `Day ${d.day} step ${i + 1}/${total} (${s.title})`;
      count.steps++;
      const now = await stepInfo();
      if(!now || now[0] !== i + 1) { fail(`the player shows Step ${now && now[0]} (expected ${i + 1})`); await page.evaluate((i) => stepTo(i), i); }
      await settle(s.kind !== 'slides');
      await check({ stage: '.stage-body' });
      await pagers();
      if(s.type === 'agenda') {
        // each Activity & Task Sequence row goes to its module's first step
        const rows = await page.$$eval('.ag-row', (r) => r.length);
        if(rows !== d.modules.length) fail(`the agenda lists ${rows} activities for ${d.modules.length} modules`);
        for(let k = 0; k < rows; k++) {
          await page.locator('.ag-row').nth(k).click();
          const want = steps.findIndex((x) => x.type === 'module' && x.id === d.modules[k].id) + 1, got = (await stepInfo() || [])[0];
          if(got !== want) fail(`agenda row ${k + 1} goes to step ${got} (expected ${want})`);
          await page.evaluate(() => stepTo(0)); await page.waitForSelector('.stage-agenda');
        }
        // the Slide Map: one row per module (a deck once), and a row jumps to its step
        where = `Day ${d.day} · 🗺 Slide Map`;
        await overlayCycle(() => click('.nx-map-btn', 'Slide Map'), 'Slide Map');
        await click('.nx-map-btn', 'Slide Map');
        const mapRows = await page.$$eval('#overlay .map-list li button', (b) => b.length);
        if(mapRows !== d.modules.length + 2) fail(`the Slide Map lists ${mapRows} rows (expected ${d.modules.length + 2}: the agenda, each module, Day complete)`);
        await page.click(`#overlay .map-list li button >> nth=${mapRows - 1}`);
        if(!(await page.$('.stage-done'))) fail('the Slide Map\'s last row doesn\'t open Day Complete');
        await page.evaluate(() => stepTo(0)); await page.waitForSelector('.stage-agenda');
      }
      if(s.kind === 'slides') {
        const src = await page.getAttribute('.slide-frame img', 'src').catch(() => null);
        if(!/^\/decks\/[a-z0-9-]+\/\d{2,3}\.webp$/.test(src || '')) fail(`the slide image src is ${src}`);
        await page.waitForFunction(() => { const i = document.querySelector('.slide-frame img'); return i && i.complete; }, null, { timeout: 10000 }).catch(() => {});
        if(await page.$eval('.slide-frame img', (i) => i.naturalWidth === 0).catch(() => true)) fail(`the slide image ${src} is broken`);
        if(s.slide === 0) {
          // the slide's right half pages the deck (a step per slide), its left half goes back
          if(!(await page.$('.slide-nav.prev[disabled]'))) fail('the first slide\'s ‹ isn\'t disabled');
          await click('.slide-nav.next', 'the slide\'s ›');
          if((await stepInfo() || [])[0] !== i + 2) fail('the slide\'s › doesn\'t move to the next step');
          await click('.slide-nav.prev', 'the slide\'s ‹');
          if((await stepInfo() || [])[0] !== i + 1) fail('the slide\'s ‹ doesn\'t move back');
        }
        if(await page.$('.sl-upd')) await overlayCycle(() => click('.sl-upd', '✎ Updated'), '✎ Updated');
      }
      if(s.kind === 'practice') { count.tasks += 0; await playPractice({ id: s.id }, `Day ${d.day} · ${s.title}`, d.day); where = `Day ${d.day} step ${i + 1}/${total} (${s.title})`; }
      if(s.kind === 'tools') {
        const tools = await page.$$eval('.tool-card', (cs) => cs.filter((c) => c.querySelector('button')).map((c) => c.querySelector('b').textContent));
        for(const name of tools) {
          where = `Day ${d.day} · Know Your Tools · ${name} · Open →`;
          await page.evaluate((i) => { state.step = i; goto('player'); }, i); await settle(true);
          // the card may be on a later page of the pager
          for(let g = 0; g < 10 && !(await page.isVisible(`.tool-card:has-text("${name}") button`)); g++) { if(!(await page.$('.nx-pager .nx-more:not([disabled])'))) break; await page.click('.nx-pager .nx-more'); }
          await click(`.tool-card:has-text("${name}") button`, `${name} Open →`);
          await settle(true); await check();
          await page.evaluate((i) => { state.step = i; goto('player'); }, i);
        }
        where = `Day ${d.day} step ${i + 1}/${total} (${s.title})`;
      }
      if(s.kind === 'questions') {
        const qs = await page.$$eval('.qa-list textarea', (t) => t.length);
        if(!qs) fail('the Written Response shows no answer boxes');
        await page.locator('.qa-list textarea').first().fill(`An answer from the crawler for Day ${d.day}: the attorney decides; I record facts and escalate.`);
        if(!/^1\//.test((await page.textContent('.qa-count')) || '')) fail('the answered count doesn\'t count the typed answer');
        await click('.qa-ai-btn', '🏅 Check my answers');
        await page.waitForFunction(() => !document.querySelector('.qa-ai-btn') || !document.querySelector('.qa-ai-btn').disabled, null, { timeout: 15000 }).catch(() => fail('🏅 Check my answers never finishes'));
        await page.waitForSelector('.qa-grade', { timeout: 5000 }).catch(() => fail('🏅 Check my answers shows no grade'));
        await settle(true); await check({ stage: '.stage-body' }); await pagers();
        if(!/\d+\/100/.test((await page.textContent('.qa-grade').catch(() => '')) || '')) fail('the grade line shows no score');
        await click('.qa-head .btn-orange', '⧉ Copy all answers');
      }
      if(s.kind === 'files') {
        const cards = await page.$$eval('.ho-card', (as) => as.map((a) => a.getAttribute('href')));
        if(!cards.length) fail('the handouts show no cards');
        for(const h of cards) if(!/^\//.test(h) && !DRIVE_PAGE.test(h)) fail(`a handout link is malformed: ${h}`);
        await click('.ho-card >> nth=0', 'the first handout');
        await page.waitForSelector('#lecture-viewer-pane.open', { timeout: 5000 }).then(async () => { await harvest(); await click('#lecture-viewer-close', 'the viewer\'s close'); }).catch(() => fail('a handout doesn\'t open the viewer'));
      }
      if(s.type === 'done') {
        if(!/is complete/.test(await page.textContent('.done-box h2'))) fail(`Day Complete says "${await page.textContent('.done-box h2')}" after every module was visited`);
        if(await page.$('.trainer-notes')) fail('a trainee sees trainer notes');
      }
      // Previous, then back (once a day, on the third step)
      if(i === 2) {
        await click('.nx-prev-btn', '← Previous');
        if((await stepInfo() || [])[0] !== i) fail('← Previous doesn\'t go back a step');
        await click('.next-btn', 'Next →');
      }
      if(i === 1) {
        // Switch View in the player opens the Presenter view in a second window
        where = `Day ${d.day} · ⇄ Switch View (Presenter view)`;
        try {
          const [pv] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }), page.click('.nav .nx-switch')]);
          await pv.waitForLoadState('domcontentloaded'); await pv.waitForTimeout(400);
          if(!(await pv.evaluate(() => document.body.innerText.trim().length))) fail('the Presenter view is empty');
          await pv.close();
        } catch(e) { fail(`Switch View in the player doesn't open the Presenter view: ${e.message.split('\n')[0]}`); }
        where = `Day ${d.day} step ${i + 1}/${total} (${s.title})`;
      }
      if(i < total - 1) {
        // after ↻ Practice again a shift is open and the bar steps aside (by design): Next is pressed as its own handler
        if(s.kind === 'practice' && !(await page.isVisible('.next-btn'))) await page.$eval('.next-btn', (b) => b.click());
        else if(!(await click('.next-btn', 'Next →'))) break;
      }
      else {
        if(!/Finish/.test(await page.textContent('.next-btn'))) fail('the last step has no Finish →');
        await click('.next-btn', 'Finish →'); await page.waitForSelector('.day-card');
        if(!(await page.$(`#day-${d.day}.mc-done`))) fail(`Day ${d.day} doesn't show as completed on the dashboard`);
      }
    }
  }

  // ---------- the Case Profile: every day's file, all 12 tabs, every page ----------
  await atDashboard();
  if(await page.$('.nav button:has-text("Case Profile")')) {
    await click('.nav button:has-text("Case Profile")', 'Case Profile');
    await page.waitForSelector('.np-tab');
    const nd = await page.$$eval('.np-day', (x) => x.length);
    for(let d = 0; d < nd; d++) {
      await page.click(`.np-day >> nth=${d}`);
      const nt = await page.$$eval('.np-tab', (x) => x.length);
      if(nt !== 12) fail(`Case Profile file ${d + 1} has ${nt} tabs (expected 12)`);
      for(let k = 0; k < nt; k++) {
        await page.click(`.np-tab >> nth=${k}`);
        where = `Case Profile · file ${d + 1} · tab ${k + 1} "${(await page.textContent(`.np-tab >> nth=${k}`)).trim()}"`;
        count.profileTabs++;
        await settle(true); await check(); await pagers();
      }
    }
  } else { where = 'Case Profile'; fail('the top bar has no Case Profile'); }

  // ---------- every link: same-origin ones must answer 200; external deck and video addresses must be well formed ----------
  for(const [h, at] of links) {
    where = `link ${h} (first seen at ${at})`;
    let u; try { u = new URL(h, BASE); } catch(e) { fail('the link is malformed'); continue; }
    if(u.origin === ORIGIN) {
      count.sameOrigin++;
      const r = await page.request.get(u.href);
      if(r.status() !== 200) fail(`answers ${r.status()}`);
      else if(/\.pdf$/i.test(u.pathname) && !/pdf/.test(r.headers()['content-type'] || '')) fail(`answers ${r.headers()['content-type']}, not a PDF`);
    } else {
      count.external++;
      if(u.protocol !== 'https:') fail('an external link that isn\'t https');
      if(/canva\.com/.test(u.host) && !DECK.test(h) && !/^https:\/\/www\.canva\.com\/design\/[\w-]+\/[\w-]+\/view$/.test(h)) fail('a Canva address that isn\'t a well-formed design link');
      if(/drive\.google\.com/.test(u.host) && !VIDEO.test(h) && !DRIVE_PAGE.test(h)) fail('a Google Drive address that isn\'t a well-formed file link');
    }
  }

  // ---------- Sign out ----------
  where = 'Top bar · Sign out';
  await atDashboard();
  count.nav++;
  if(await click('.nav .nx-signout', 'Sign out')) {
    await settle();
    if(await page.$('.day-card')) fail('Sign out leaves the dashboard up');
    if(await page.evaluate(() => !!(window.state && state.traineeId))) fail('Sign out keeps the trainee signed in');
  }

  await browser.close();
  const secs = Math.round((Date.now() - t0) / 1000);
  if(ignored.size) console.log('Ignored (expected):\n' + [...ignored].map(([k, n]) => `  ${n}× ${k}`).join('\n'));
  const summary = `${count.days} days, ${count.dayPages} Day pages, ${count.steps} steps (${count.pagedSteps} paged screens, ${count.pages} pages), `
    + `${count.tasks} practice tasks, ${count.deskTabs} desk tabs, ${count.overlays} pop-ups, ${count.nav} nav buttons, ${count.menuItems} menu items, ${count.aiCalls} AI call pop-ups, `
    + `${count.profileTabs} Case Profile tabs, ${count.sameOrigin} same-origin links (200), ${count.external} external links checked`;
  if(fails.length) { console.error(`Covered: ${summary}.`); console.error(`\nFAIL: ${fails.length} problem(s) at ${VW}×${VH} (${secs}s):\n` + fails.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log(`OK: trainee crawl at ${VW}×${VH} in ${secs}s: ${summary}.`);
})().catch((e) => { console.error(`crawler crashed at ${where}:`, e); if(fails.length) console.error(fails.join('\n')); process.exit(1); });
