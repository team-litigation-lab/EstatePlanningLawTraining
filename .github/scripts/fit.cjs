// Every step fits on one screen and fills it, as in the CM course (the stage takes the window's width and height): at 1366×768, 1920×1080 and 1280×720, each day's Objectives page
// ends with its Start bar inside the window, and every step of the day (the Training Agenda, each module, Day complete)
// ends with its Previous / Next bar inside the window. The deck and video frames are stubbed.
// Usage: node .github/scripts/fit.cjs http://localhost:8787/   (server.mjs with PORTAL_SSO_SECRET=ci-portal)
const { chromium } = require('playwright');
const crypto = require('node:crypto');

const BASE = process.argv[2] || 'http://localhost:8787/';
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ticket = (t) => { const p = b64u(JSON.stringify(t)); return `${p}.${b64u(crypto.createHmac('sha256', 'portal-sso:ci-portal').update(p).digest())}`; };
// One screen, no scrolling: no reading or work container may need a scrollbar (js/lsh-fit.js pages or shrinks them).
const INNER = '.stage-body, .np-body, .dk-doc, .dk-work-body, .qa-list, .tools-grid, .done-box, .vcards, .ag-focus, .ag-list, .nx-acts, .nx-grid';
const inner = (p) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((c) => c.offsetParent && c.scrollHeight > c.clientHeight + 2)
  .map((c) => `.${c.className.split(' ')[0]} needs ${c.scrollHeight - c.clientHeight}px more`), INNER);
const settle = async (p) => { await p.waitForTimeout(120); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); };
const bottom = (p, sel) => p.evaluate((s) => document.querySelector(s).getBoundingClientRect().bottom, sel);

(async () => {
  const browser = await chromium.launch();
  const fail = [];
  // FIT_VP=1280x720 and FIT_DAYS=4,5 narrow a local run; CI checks everything.
  const VPS = [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 1280, height: 720 }].filter((v) => !process.env.FIT_VP || process.env.FIT_VP === `${v.width}x${v.height}`);
  for (const vp of VPS) {
    const p = await browser.newPage({ viewport: vp });
    await p.route(/canva\.com|drive\.google\.com|fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'stub' }));
    await p.goto(BASE + '?ticket=' + encodeURIComponent(ticket({ first: 'Fit', last: 'Check' + vp.width, b: 'B100926', exp: Date.now() + 300000 })));
    await p.waitForSelector('.day-card');
    for (const n of (await p.$$eval('.day-card', (els) => els.map((e) => e.id.replace('day-', '')))).filter((n) => !process.env.FIT_DAYS || process.env.FIT_DAYS.split(',').includes(n))) {
      await p.click(`#day-${n} .module-start-btn`);
      await p.waitForSelector('.obj-list');
      if ((await bottom(p, '.stage-bar')) > vp.height) fail.push(`${vp.width}×${vp.height} Day ${n} Objectives: the Start bar is below the window`);
      await p.click('.stage-bar .btn-primary');
      await p.waitForSelector('.stage');
      const total = Number((await p.textContent('.step-count')).match(/of (\d+)/)[1]);
      for (let i = 1; i <= total; i++) {
        if ((await bottom(p, '.player-bar')) > vp.height) fail.push(`${vp.width}×${vp.height} Day ${n} step ${i}: the Previous / Next bar is below the window`);
        const fillW = await p.evaluate(() => document.querySelector('.stage').getBoundingClientRect().width / window.innerWidth);
        const gap = vp.height - (await bottom(p, '.player-bar'));
        if (fillW < 0.7) fail.push(`${vp.width}×${vp.height} Day ${n} step ${i}: the stage is only ${Math.round(fillW * 100)}% of the window's width`);
        await settle(p);
        for (const x of await inner(p)) fail.push(`${vp.width}×${vp.height} Day ${n} step ${i}: ${x} (it should be paged or fit)`);
        if (gap > 70) fail.push(`${vp.width}×${vp.height} Day ${n} step ${i}: ${Math.round(gap)}px left empty under the player (it should fill the window)`);
        // 🗂 the Practice Lab desk: start the shift, then its first task and its feedback must fit too, with no page scroll
        if (await p.$('.dk-intro')) {
          await p.click('.dk-intro .btn-primary');
          await p.waitForSelector('.dk-desk');
          const deskFits = async (when) => {
            // while a shift is open the Previous / Next bar steps aside and the lab runs to the foot of the window
            const r = await p.evaluate(() => { const b = document.querySelector('.player-bar'), shown = b && b.offsetParent !== null, foot = document.querySelector('.lsh-foot');
              const lim = shown ? b.getBoundingClientRect().top : (foot ? foot.getBoundingClientRect().top : innerHeight); return { bar: shown ? b.getBoundingClientRect().bottom : 0,
              desk: document.querySelector('.dk-desk').getBoundingClientRect().bottom, top: lim,
              scroll: document.scrollingElement.scrollHeight - window.innerHeight }; });
            if (r.bar > vp.height) fail.push(`${vp.width}×${vp.height} Day ${n} Practice Lab desk (${when}): the Previous / Next bar is below the window`);
            if (r.desk > r.top + 1) fail.push(`${vp.width}×${vp.height} Day ${n} Practice Lab desk (${when}): the desk runs under the Previous / Next bar or the window's foot`);
            if (r.scroll > 1) fail.push(`${vp.width}×${vp.height} Day ${n} Practice Lab desk (${when}): the page scrolls by ${r.scroll}px`);
            await settle(p);
            for (const x of await inner(p)) fail.push(`${vp.width}×${vp.height} Day ${n} Practice Lab desk (${when}): ${x}`);
          };
          await deskFits('first task');
          const tabs = await p.$$eval('.dk-tab', (t) => t.length);
          for (let k = 0; k < tabs; k++) { await p.click(`.dk-tab >> nth=${k}`); await deskFits(`desk tab ${k + 1}`); }
          if (await p.$('.dk-work .px-opt')) { await p.click('.dk-work .px-opt'); await deskFits('feedback'); }
        }
        // ✅ the Knowledge Check plays in the lab frame too: its first question and its feedback fit with no page scroll
        else if (await p.$('.px-intro:not(.dk-intro)')) {
          await p.click('.px-intro .btn-primary');
          await p.waitForSelector('.nx-kc');
          for (const when of ['first question', 'feedback']) {
            if (when === 'feedback') await p.click('.nx-kc .px-opt');
            await settle(p);
            const r = await p.evaluate(() => ({ desk: document.querySelector('.dk-desk').getBoundingClientRect().bottom, foot: document.querySelector('.lsh-foot').getBoundingClientRect().top, scroll: document.scrollingElement.scrollHeight - innerHeight }));
            if (r.desk > r.foot + 1) fail.push(`${vp.width}×${vp.height} Day ${n} Knowledge Check (${when}): it runs under the window's foot`);
            if (r.scroll > 1) fail.push(`${vp.width}×${vp.height} Day ${n} Knowledge Check (${when}): the page scrolls by ${r.scroll}px`);
            for (const x of await inner(p)) fail.push(`${vp.width}×${vp.height} Day ${n} Knowledge Check (${when}): ${x}`);
          }
        }
        if (i < total) { if (await p.isVisible('.next-btn')) await p.click('.next-btn'); else await p.$eval('.next-btn', (b) => b.click()); }
      }
      await p.click('.nav button:has-text("Dashboard")');
      await p.waitForSelector('.day-card');
    }
    // 🗂 the Case Profile: every day's file, every one of its 12 tabs, on one screen
    if (await p.$('.nav button:has-text("Case Profile")')) {
      await p.click('.nav button:has-text("Case Profile")');
      await p.waitForSelector('.np-tab');
      for (let d = 0; d < await p.$$eval('.np-day', (x) => x.length); d++) {
        await p.click(`.np-day >> nth=${d}`);
        for (let k = 0; k < 12; k++) {
          await p.click(`.np-tab >> nth=${k}`); await settle(p);
          const sc = await p.evaluate(() => document.scrollingElement.scrollHeight - window.innerHeight);
          if (sc > 1) fail.push(`${vp.width}×${vp.height} Case Profile file ${d + 1} tab ${k + 1}: the page scrolls by ${sc}px`);
          for (const x of await inner(p)) fail.push(`${vp.width}×${vp.height} Case Profile file ${d + 1} tab ${k + 1}: ${x}`);
          // every page of a paged tab fits too
          while (await p.$('.nx-pager .nx-more:not([disabled])')) { await p.click('.nx-pager .nx-more'); await settle(p);
            for (const x of await inner(p)) fail.push(`${vp.width}×${vp.height} Case Profile file ${d + 1} tab ${k + 1} (${await p.textContent('.nx-pg')}): ${x}`); }
        }
      }
    }
    await p.close();
  }
  await browser.close();
  if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
  console.log('OK: every step, every desk tab and every Case Profile tab fits on one screen with no scrolling.');
})().catch((e) => { console.error(e); process.exit(1); });
