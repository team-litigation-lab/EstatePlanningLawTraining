/* ============================================================
   🗂 CASE PROFILE: the LSH Nexus dossier view of each day's client file (the Practice Lab's single source of truth).
   Visual layer only: it reads window.EP_PROFILES (js/ep-profiles.js, generated from content/dayN.json) and keeps its
   own UI state (which day, which tab) in state.profileDay / state.profileTab. It saves nothing and touches no
   route, key or score. Opened from the top bar (🗂 Case Profile) and from the Practice Lab desk's Client File tab.

   The 12-tab matrix is the LSH Nexus Case Profile standard, with the personal-injury tabs given their estate
   planning equivalents (Liability & Facts → Family & Goals, Injuries & Treatment → Planning Timeline,
   Insurance & Coverage → Assets & Titling, Damages & Liens → How Each Asset Passes, Evidence → Exhibits).
   ============================================================ */
(function(){
"use strict";
const E = (t) => window.esc(t);
const DATA = () => window.EP_PROFILES || { profiles: [] };
const usd = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
const TABS = [
  ["first", "📌", "Read This First"], ["snapshot", "📋", "Case Snapshot"], ["rules", "⛔", "Non-Negotiables & Deadlines"],
  ["complex", "🧩", "Why This Case Is Complex"], ["parties", "👥", "Parties & Counsel Directory"], ["standing", "📎", "Standing Case Instructions"],
  ["family", "🏡", "Family & Goals Summary"], ["timeline", "🗓", "Planning Timeline"], ["assets", "🏦", "Assets & Titling"],
  ["passes", "🔀", "How Each Asset Passes"], ["docs", "📂", "Key Documents & Exhibits"], ["quick", "✅", "Quick Reference: Do's and Don'ts"]
];

function current(){
  const ps = DATA().profiles, S = window.state || {};
  const want = Number(S.profileDay) || Number(S.dayNum) || (ps[0] && ps[0].day);
  return ps.find((p) => p.day === want) || ps[0];
}
// Names of the people on the file, bold in warm amber wherever they appear (the dossier's scan-in-seconds rule).
function hl(text, P){
  let h = E(text);
  const names = [];
  (P.file.people || []).forEach((p) => String(p.name).split(/\s*(?:\/|\band\b)\s*/).forEach((n) => { n = n.replace(/\(.*?\)/g, "").trim(); if(n.length > 3) names.push(n); }));
  names.sort((a, b) => b.length - a.length).forEach((n) => {
    const en = E(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    h = h.replace(new RegExp("(^|[^\\w>])(" + en + ")(?![^<]*<\\/b>)", "g"), "$1<b class=\"np-hl\">$2</b>");
  });
  return h;
}
const para = (t, P) => `<p>${hl(t, P)}</p>`;
const list = (xs, P, cls) => `<ul class="np-list${cls ? " " + cls : ""}">${(xs || []).map((x) => `<li>${hl(x, P)}</li>`).join("")}</ul>`;
function passesOf(a){ const p = String(a.passes || "Other").trim(); return p.replace(/\s*\(.*\)$/, ""); }

function body(tab, P){
  const F = P.file, pr = F.profile || {}, D = DATA();
  const total = (F.assets || []).reduce((s, a) => s + (Number(a.value) || 0), 0);
  switch(tab){
    case "first": return ["Read This First", `${para(F.summary, P)}
      <div class="np-callout np-coach"><b>Your role on this file.</b> You are the estate planning legal assistant at ${E(D.firm)}. ${E(D.attorney)} supervises the file and makes every legal judgment. You gather facts, prepare documents from approved templates, organize, calendar and communicate on logistics. You never give legal advice.</div>`];
    case "snapshot": return ["Case Snapshot", `<table class="np-kv"><tbody>
      <tr><th>Client</th><td>${hl(F.client, P)}</td></tr><tr><th>Matter</th><td>${hl(F.matter, P)}</td></tr>
      <tr><th>Practice Lab</th><td>Day ${P.day} · ${E(P.lab)}</td></tr><tr><th>Day's lesson</th><td>${E(P.dayTitle)}</td></tr>
      <tr><th>Supervising attorney</th><td><b class="np-hl">${E(D.attorney)}</b></td></tr>
      <tr><th>Assets on file</th><td class="num">${(F.assets || []).length} assets · ${usd(total)}</td></tr>
      <tr><th>People on file</th><td class="num">${(F.people || []).length}</td></tr>
      <tr><th>Next key date</th><td>${F.keyDates && F.keyDates.length ? `<span class="num">${E(F.keyDates[F.keyDates.length - 1].date)}</span> · ${hl(F.keyDates[F.keyDates.length - 1].item, P)}` : "—"}</td></tr></tbody></table>`];
    case "rules": return ["Non-Negotiables & Deadlines", `${list(pr.rules, P, "np-must")}
      <h3 class="np-sub">Deadlines</h3><table class="np-t"><thead><tr><th>Date</th><th>What happens</th></tr></thead><tbody>${(F.keyDates || []).map((k) => `<tr><td class="num">${E(k.date)}</td><td>${hl(k.item, P)}</td></tr>`).join("")}</tbody></table>`];
    case "complex": return ["Why This Case Is Complex", list(pr.complexity, P)];
    case "parties": return ["Parties & Counsel Directory", `<table class="np-t"><thead><tr><th>Name</th><th>Role</th><th>Details</th></tr></thead><tbody>${(F.people || []).map((p) => `<tr><td><b class="np-hl">${E(p.name)}</b></td><td>${E(p.role)}</td><td>${E(p.detail || "")}</td></tr>`).join("")}
      <tr><td><b class="np-hl">${E(D.attorney)}</b></td><td>Supervising attorney</td><td>Makes every legal judgment, signs and gives all legal advice.</td></tr></tbody></table>`];
    case "standing": return ["Standing Case Instructions", `${list([
        "Every legal question, from the client, family or advisors, goes to " + D.attorney + ". Take the exact question and contact details, then log it.",
        "Confidentiality: discuss the matter only with the clients and the firm, unless the clients have authorized someone in writing.",
        "Escalate at once any undue-influence or capacity red flag, and any pressure to skip a witness or change a document.",
        "Document file names: LASTNAME - Document Title - MM.DD.YYYY (DRAFT vN for drafts; EXECUTED for signed originals).",
        "Email subjects: Client Full Name - Topic. Client file notes: MM/DD/YYYY - what you did. (your initials)",
        "Calendar entries: MM/DD/YYYY - CLIENT SURNAME - event."], P)}`];
    case "family": return ["Family & Goals Summary", `${para(F.matter, P)}<table class="np-t"><thead><tr><th>Family member</th><th>Relationship</th><th>What matters</th></tr></thead><tbody>${(F.people || []).filter((p) => !/advisor|paralegal|notary|bank|counsel|branch/i.test(p.role)).map((p) => `<tr><td><b class="np-hl">${E(p.name)}</b></td><td>${E(p.role)}</td><td>${E(p.detail || "")}</td></tr>`).join("")}</tbody></table>`];
    case "timeline": return ["Planning Timeline", `<ol class="np-time">${(P.week || []).map((w, i) => `<li><span class="num">${E(w.clock)}</span><b>Activity ${i + 1} · ${E(w.title)}</b></li>`).join("")}</ol>
      <h3 class="np-sub">Key dates</h3>${list((F.keyDates || []).map((k) => k.date + " - " + k.item), P)}`];
    case "assets": return ["Assets & Titling", `<table class="np-t"><thead><tr><th>Asset</th><th>Titled / owner</th><th class="num">Value</th></tr></thead><tbody>${(F.assets || []).map((a) => `<tr><td>${E(a.asset)}</td><td>${hl(a.title || "", P)}</td><td class="num">${usd(a.value)}</td></tr>`).join("")}<tr class="np-tot"><td colspan="2">Total on file</td><td class="num">${usd(total)}</td></tr></tbody></table>`];
    case "passes": {
      const g = {}; (F.assets || []).forEach((a) => { const k = passesOf(a); (g[k] = g[k] || []).push(a); });
      return ["How Each Asset Passes", `<table class="np-t"><thead><tr><th>Passes by</th><th>Assets</th><th class="num">Total</th></tr></thead><tbody>${Object.entries(g).map(([k, xs]) => `<tr><td><b>${E(k)}</b></td><td>${xs.map((a) => E(a.asset)).join("; ")}</td><td class="num">${usd(xs.reduce((s, a) => s + (Number(a.value) || 0), 0))}</td></tr>`).join("")}</tbody></table>
        <div class="np-callout np-info">How an asset is titled, or whom its beneficiary form names, decides how it passes. You record it exactly; ${E(D.attorney)} decides what it means for the plan.</div>`];
    }
    case "docs": return ["Key Documents & Exhibits", `<table class="np-t"><thead><tr><th>Activity</th><th>Exhibits on the desk</th></tr></thead><tbody>${(P.week || []).map((w, i) => `<tr><td><b>${i + 1}. ${E(w.title)}</b></td><td>${w.exhibits.map((x) => E(x)).join("<br>") || "—"}</td></tr>`).join("")}</tbody></table>`];
    case "quick": return ["Quick Reference: Do's and Don'ts", `<div class="np-dd"><div><h3 class="np-sub np-do">✅ Do</h3>${list(pr.dos, P)}</div><div><h3 class="np-sub np-dont">⛔ Don't</h3>${list(pr.donts, P)}</div></div>`];
  }
  return ["", ""];
}

function view(){
  const ps = DATA().profiles, P = current();
  if(!P) return `<div class="empty">No case profiles yet.</div>`;
  const S = window.state, tab = TABS.some((t) => t[0] === S.profileTab) ? S.profileTab : "first", t = TABS.find((x) => x[0] === tab);
  const [h, b] = body(tab, P), pr = P.file.profile || {};
  const surname = (c) => (String(c.file.client).match(/([A-Z][a-zà-ÿ'-]+)(?:\s*\(|,|$|\s+and\b)/) || [])[1] || "";
  return `<div class="np-wrap">
    <div class="np-days" role="tablist" aria-label="Choose the client file">${ps.map((p) => `<button type="button" role="tab" aria-selected="${p.day === P.day}" class="np-day${p.day === P.day ? " on" : ""}" onclick="EPProfile.day(${p.day})">Day ${p.day} · ${E(p.lab.replace(/^Practice Lab:\s*/, ""))}</button>`).join("")}</div>
    <section class="np-hero">
      <div class="np-emblem" aria-hidden="true">${E(pr.emblem || "🗂")}</div>
      <div class="np-id"><p class="np-eyebrow">Case Profile · Day ${P.day} · ${E(DATA().firm)}</p><h1>${E(P.file.client)}</h1>
        <p class="np-role">${E(P.file.matter)} · Los Angeles County, California</p>${pr.epithet ? `<p class="np-epithet">"${E(pr.epithet)}"</p>` : ""}</div>
    </section>
    <div class="np-tabs" role="tablist" aria-label="Dossier sections">${TABS.map((x) => `<button type="button" role="tab" aria-selected="${x[0] === tab}" class="np-tab${x[0] === tab ? " on" : ""}" onclick="EPProfile.tab('${x[0]}')">${x[0] === tab ? "📌 " : ""}${E(x[2])}</button>`).join("")}</div>
    <article class="np-card"><p class="np-kicker">${t[1]} ${E(t[2])}</p><h2>${E(h)}</h2><div class="np-body">${b}</div></article>
  </div>`;
}

window.EPProfile = {
  view,
  day(n){ window.state.profileDay = n; window.render(); },
  tab(k){ window.state.profileTab = k; window.render(); },
  open(n, tab){ window.state.profileDay = n; if(tab) window.state.profileTab = tab; window.goto("profile"); }
};
})();
