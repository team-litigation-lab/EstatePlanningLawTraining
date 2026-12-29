/* ============================================================
   📄 LSH ONE-SCREEN FIT: long pages never scroll.
   Visual layer only. After every redraw of #app, and whenever the window is resized:
   - Reading containers (the Case Profile dossier, the desk's exhibits and client file, the Written Response sheet,
     Know Your Tools, the day's agenda and the day-done page) that are taller than their space are split into pages
     sized to the window, with a "‹ Prev · PAGE X OF Y · Next ›" pager instead of a scrollbar.
   - Interactive panes (the desk's task side, the Knowledge Check) shrink their type, down to 72%, until they fit.
   It hides and shows what the page already drew (class .nx-hide) and adds the pager; it changes no route, key,
   handler, saved answer or score. Typed answers stay in their boxes when a page is hidden.
   ============================================================ */
(function(){
"use strict";
// Containers to page, in the order they are fitted. Lists, tables and the desk's paper are paged item by item.
const PAGED = [".np-body", ".dk-doc", ".dk-intro .dk-sum", ".qa-list", ".stage-body > .tools-grid", ".stage-body > .vcards", ".stage-agenda .stage-body", ".stage-done .done-box"];
// Interactive panes: their content is shrunk to fit rather than paged.
const SHRINK = [".dk-work-body", ".ag-focus", ".nx-acts", ".stage-module .stage-body:has(.px-box):not(:has(.dk-desk))", ".stage-module .stage-body:has(.lab-box)"];
const MIN_ZOOM = 0.72, pageOf = new Map();
let busy = false, queued = 0;

const small = () => window.matchMedia("(max-width: 900px)").matches;   // phones keep the normal page flow
const S = () => window.state || {};

// The desk's exhibit paper is one block of pre-wrapped text; it is split into one block per line so it can be paged.
function splitPaper(p){
  if(p.dataset.nxSplit || p.children.length) return;
  const lines = p.textContent.split("\n");
  p.textContent = "";
  lines.forEach((l) => { const d = document.createElement("div"); d.className = "nx-line"; d.textContent = l || " "; p.appendChild(d); });
  p.dataset.nxSplit = "1";
}
// The units a page is made of: the container's children, with lists, tables and the paper opened up into their items.
function unitsOf(c){
  const out = [];
  const walk = (el) => {
    [].forEach.call(el.children, (k) => {
      if(k.classList.contains("nx-pager")) return;
      if(k.classList.contains("dk-paper")){ if(k.children.length && !k.dataset.nxSplit){ walk(k); return; } splitPaper(k); out.push(...k.children); return; }   // a sheet with its own headings, lists and tables pages by those
      if((/^(UL|OL)$/.test(k.tagName) || k.classList.contains("agenda-grid")) && c !== k){ out.push(...k.children); return; }
      if(k.tagName === "TABLE"){ [].forEach.call(k.tBodies, (b) => out.push(...b.rows)); return; }
      out.push(k);
    });
  };
  if(/^(UL|OL)$/.test(c.tagName) || c.classList.contains("tools-grid") || c.classList.contains("agenda-grid") || c.classList.contains("vcards")) out.push(...[].filter.call(c.children, (k) => !k.classList.contains("nx-pager")));
  else walk(c);
  return out;
}
// A list, table or paper whose items are all hidden is hidden too, so its heading row does not show alone.
function tidyGroups(c){
  [...c.querySelectorAll("ul,ol,table,.dk-paper,.agenda-grid")].reverse().forEach((g) => {   // inner groups first, so a sheet whose lists are all hidden hides too
    const items = g.tagName === "TABLE" ? [].concat(...[].map.call(g.tBodies, (b) => [...b.rows])) : [...g.children];
    g.classList.toggle("nx-hide", items.length > 0 && items.every((x) => x.classList.contains("nx-hide")));
  });
}
function keyOf(sel, i, c){
  const s = S(), first = c.firstElementChild;
  return [sel, i, s.view, s.dayNum, s.stepIdx, s.step, s.profileDay, s.profileTab, first && first.tagName === "H4" ? first.textContent : ""].join("|");
}

function page(c, sel, i){
  // undo an earlier pass
  c.querySelectorAll(".nx-hide").forEach((x) => x.classList.remove("nx-hide"));
  const host = c.tagName === "OL" || c.tagName === "UL" ? c.parentElement : c.parentElement;
  const old = host.querySelector(":scope > .nx-pager[data-for='" + i + sel + "']");
  if(old) old.remove();
  c.classList.remove("nx-paged");
  if(small() || c.clientHeight < 60 || c.scrollHeight <= c.clientHeight + 2) return;
  const units = unitsOf(c); if(units.length < 2){ shrink(c); return; }
  // the pager takes its room first, so the pages are measured in the space that is left
  const pg = document.createElement("div");
  pg.className = "nx-pager"; pg.dataset.for = i + sel;
  pg.innerHTML = `<button type="button" class="nx-prev" aria-label="Previous page">‹ Prev</button><span class="nx-pg" aria-live="polite"></span><button type="button" class="nx-more" aria-label="Next page">Next ›</button>`;
  c.insertAdjacentElement("afterend", pg);
  c.classList.add("nx-paged");
  const pages = [];
  let start = 0;
  while(start < units.length){
    units.forEach((u, k) => u.classList.toggle("nx-hide", k < start));
    tidyGroups(c);
    const bottom = c.getBoundingClientRect().top + c.clientHeight - parseFloat(getComputedStyle(c).paddingBottom || 0);
    let end = start + 1;
    while(end < units.length && units[end].getBoundingClientRect().bottom <= bottom + 1) end++;
    pages.push([start, end]); start = end;
    if(pages.length > 60) break;
  }
  if(pages.length < 2){ units.forEach((u) => u.classList.remove("nx-hide")); tidyGroups(c); pg.remove(); c.classList.remove("nx-paged"); return; }
  const key = keyOf(sel, i, c);
  const show = (p) => {
    p = Math.max(0, Math.min(pages.length - 1, p)); pageOf.set(key, p);
    const [a, b] = pages[p];
    units.forEach((u, k) => u.classList.toggle("nx-hide", k < a || k >= b));
    tidyGroups(c);
    pg.querySelector(".nx-pg").textContent = `PAGE ${p + 1} OF ${pages.length}`;
    pg.querySelector(".nx-prev").disabled = p === 0;
    pg.querySelector(".nx-more").disabled = p === pages.length - 1;
    c.scrollTop = 0;
    // one block taller than a whole page (a long paragraph) is set a little smaller rather than cut off
    const vis = units.slice(a, b); vis.forEach((u) => { u.style.zoom = ""; });
    for(let z = 0.94; z >= MIN_ZOOM - 0.001 && c.scrollHeight > c.clientHeight + 2; z -= 0.04) vis.forEach((u) => { u.style.zoom = z.toFixed(2); });
  };
  pg.querySelector(".nx-prev").onclick = () => guard(() => show(pageOf.get(key) - 1));
  pg.querySelector(".nx-more").onclick = () => guard(() => show(pageOf.get(key) + 1));
  // a focused answer box (Tab key) brings its page into view
  c.addEventListener("focusin", (e) => { const k = units.findIndex((u) => u.contains(e.target)); if(k < 0) return; const p = pages.findIndex(([a, b]) => k >= a && k < b); if(p >= 0 && p !== pageOf.get(key)) guard(() => show(p)); });
  // the box being typed in never goes out of view: its page is the one shown
  const fk = units.findIndex((u) => u.contains(document.activeElement)), fp = fk < 0 ? -1 : pages.findIndex(([a, b]) => fk >= a && fk < b);
  show(fp >= 0 ? fp : pageOf.has(key) ? pageOf.get(key) : 0);
}

function shrink(c){
  let kids = [...c.children];
  while(kids.length === 1 && kids[0].children.length && !kids[0].matches(".px-step,.dk-msg,.qa-list")) kids = [...kids[0].children];   // a wrapper that stretches to the pane: shrink what is inside it
  kids.forEach((k) => { k.style.zoom = ""; });
  c.classList.remove("nx-shrunk");
  if(small() || c.clientHeight < 60) return;
  for(let z = 0.96; z >= MIN_ZOOM - 0.001 && c.scrollHeight > c.clientHeight + 2; z -= 0.04){
    kids.forEach((k) => { k.style.zoom = z.toFixed(2); });
    c.classList.add("nx-shrunk");
  }
}

function guard(fn){ busy = true; try{ fn(); } finally { if(obs) obs.takeRecords(); busy = false; } }
function fitAll(){
  queued = 0;
  const app = document.getElementById("app"); if(!app) return;
  guard(() => {
    PAGED.forEach((sel) => app.querySelectorAll(sel).forEach((c, i) => page(c, sel, i)));
    SHRINK.forEach((sel) => { try{ app.querySelectorAll(sel).forEach(shrink); }catch(e){ /* :has() unsupported: leave the pane as it is */ } });
  });
}
// A second pass a moment later catches a layout that was still settling (web fonts, the desk's columns).
let late = 0;
function schedule(){ if(busy || queued) return; queued = requestAnimationFrame(() => requestAnimationFrame(fitAll)); clearTimeout(late); late = setTimeout(() => { if(!busy) fitAll(); }, 350); }

let obs = null;
function start(){
  const app = document.getElementById("app"); if(!app) return;
  obs = new MutationObserver(() => { if(!busy) schedule(); });
  obs.observe(app, { childList: true, subtree: true });
  window.addEventListener("resize", schedule);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  schedule();
}
if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
window.LSHFit = { refit: fitAll };
})();
