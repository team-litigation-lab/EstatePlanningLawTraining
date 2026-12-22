/* ============================================================
   🛡 The Admin screen in sections, cloned from the EA / PA Training (js/eapa-admin-shell.js) for this course's engine.

   Two section pills: 🏅 Scorecard and 🛡 Admin Master Control.
     🏅 Scorecard            sub-tabs:
                               🏅 Scorecards                  the standard LSH Scorecard (js/lsh-scorecard.js): its own hero
                                                              and batch picker, every trainee read by itself
                               🏆 Rankings & Progress Report  each trainee ranked in the batch: Strength, Challenges and the
                                                              General Attribute Rating (a general summary), days passed
                               👥 Trainees & Actions          every trainee: where they are now, lessons, days, Knowledge
                                                              Checks, Practice Labs, case work, review, and every action on
                                                              the row (View Detail, Answers, Lien Desk, Remove / Restore access)
                             the last two under a navy banner with every batch button: the batch, Include archived,
                             🔄 Refresh, ⬇ Records (CSV), ⬇ Full backup (JSON), ⬇ Progress Report (CSV), 📦 Archive This Batch.
     🛡 Admin Master Control 🗂 Trainee files · 🎬 Videos · ⚙ Course links, each under the same navy banner.
   It reads what Admin already loads (state.admin: rows = trainee:<id>, progress = progress:<id>) and scores each trainee
   with CSScore.compute, the same numbers as their own 🏅 Scorecard. index.html's viewAdmin calls LSHAdmin.html(parts).
   ============================================================ */
(function(){
"use strict";
const E = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const Q = (s) => E(String(s == null ? "" : s).replace(/\\/g, "\\\\").replace(/'/g, "\\'"));
const COURSE = () => window.LN_COURSE;
const S = () => window.state.admin;
const KICKER = () => "Legal Support Help · " + COURSE().title;
const NB = "(no batch)";
const fin = (v) => typeof v === "number" && isFinite(v);
const avg = (xs) => { const v = xs.filter(fin); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
const pc = (v) => fin(v) ? v + "%" : "—";
const tone = (v) => !fin(v) ? "" : v >= 85 ? "eash-hi" : v >= 70 ? "eash-mid" : "eash-lo";
const nameOf = (r) => r.name || r.id;
const batchOf = (r) => r.batch || NB;
const isArch = (r) => !!(r.archived || r.rejected);

function batches(){
  const all = S().rows || [];
  const keys = [...new Set(all.map(batchOf))];
  // (a Batch ID is B + MMDDYY: the newest first)
  const d = (k) => { const m = /^B?(\d{2})(\d{2})(\d{2})$/i.exec(k); return m ? `20${m[3]}${m[1]}${m[2]}` : ""; };
  return keys.sort((a, b) => d(b).localeCompare(d(a)) || b.localeCompare(a));
}
function pickBatch(){
  const ks = batches(); if(!ks.length) return null;
  if(S().scBatch && ks.includes(S().scBatch)) return S().scBatch;
  const live = ks.filter((k) => (S().rows || []).some((r) => batchOf(r) === k && !isArch(r)));
  return (live[0] || ks[0]);
}
const members = (k, withArch) => (S().rows || []).filter((r) => batchOf(r) === k && (withArch || !isArch(r)));

// one trainee's numbers, from CSScore (the same as their own 🏅 Scorecard)
function statsOf(r){
  const P = (S().progress || {})[r.id] || {};
  const c = window.CSScore.compute(r, P), days = COURSE().days;
  const pieces = c.days.flatMap((d) => d.pieces);
  const checks = pieces.filter((p) => p.kind === "practice" && /check/i.test(p.title));
  const labs = pieces.filter((p) => p.kind === "practice" && !/check/i.test(p.title));
  const work = pieces.filter((p) => p.kind === "case" || p.kind === "questions");
  let steps = 0, stepsDone = 0, now = "Not started";
  days.forEach((d) => {
    const dp = ((r.dayProgress || {})[d.day]) || ((r.dayProgress || {})[String(d.day)]) || {};
    const ms = d.modules.filter((m) => m.kind !== "video" && m.kind !== "videos");
    steps += ms.length; stepsDone += dp.done ? ms.length : ms.filter((m) => dp.modules && dp.modules[m.id]).length;
  });
  const open = days.find((d) => { const dp = (r.dayProgress || {})[d.day] || (r.dayProgress || {})[String(d.day)] || {}; return !dp.done; });
  if(!open) now = "✓ All days done";
  else { const dp = (r.dayProgress || {})[open.day] || (r.dayProgress || {})[String(open.day)] || {}; if(stepsDone || dp.step) now = `Day ${open.day}${dp.step ? ` · step ${dp.step + 1}` : ""}`; }
  return { c, checks, labs, work, kc: avg(checks.map((p) => p.score)), pr: avg(labs.map((p) => p.score)), cw: avg(work.map((p) => p.score)),
    steps, stepsDone, now, any: pieces.some((p) => fin(p.score)), passed: c.days.filter((d) => d.result === "Passed").length };
}
const scoreList = (ps) => ps.length ? ps.map((p) => `<span class="${tone(p.score)}" title="${E(p.title)}">${fin(p.score) ? p.score : "—"}</span>`).join("") : "<small>—</small>";
const resPill = (r) => `<span class="eash-res eash-res-${r === "Ready for certification" || r === "Passed" ? "ok" : r === "Needs work" ? "bad" : r === "In progress" ? "mid" : "none"}">${E(r)}</span>`;

function peopleHtml(k){
  const list = members(k, S().showArch);
  if(!list.length) return `<div class="empty-note">No trainee in this batch yet.</div>`;
  const days = COURSE().days, desk = (typeof HAS_DESK === "function" && HAS_DESK());
  const rows = list.map((r) => { const s = statsOf(r), id = Q(r.id);
    const dayCells = s.c.days.map((d) => `<span class="eash-dc eash-dc-${d.result === "Passed" ? "ok" : d.result === "Needs work" ? "bad" : d.result === "In progress" ? "mid" : "none"}" title="Day ${d.day}: ${E(d.result)}${fin(d.score) ? " · " + d.score : ""}">${d.day}</span>`).join("");
    return `<tr${isArch(r) ? ` class="eash-arch"` : ""}><th scope="row">${E(nameOf(r))}<small>${E(r.id)}${r.lastActive && !isNaN(Date.parse(r.lastActive)) ? ` · ${E(new Date(r.lastActive).toLocaleDateString())}` : ""}</small>${isArch(r) ? `<small class="eash-tagx">access removed</small>` : ""}</th>
      <td>${E(s.now)}</td>
      <td class="eash-n">${s.stepsDone}/${s.steps}</td>
      <td><div class="eash-cells">${dayCells}</div></td>
      <td><div class="eash-cells">${scoreList(s.checks)}</div></td>
      <td><div class="eash-cells">${scoreList(s.labs)}</div></td>
      ${s.work.length || COURSE().days.some((d) => d.modules.some((m) => m.kind === "lab" || m.kind === "questions")) ? `<td><div class="eash-cells">${scoreList(s.work)}</div></td>` : ""}
      <td>${resPill(s.c.result)}${fin(s.c.average) ? `<small>Overall ${s.c.average}</small>` : ""}</td>
      <td class="at-act"><div class="at-btns">
        <button class="btn btn-sm btn-primary" onclick="openTrainee('${id}','score')">View Detail</button>
        <button class="btn btn-sm btn-ghost" onclick="openTrainee('${id}','answers')">✍️ Answers</button>
        ${desk ? `<button class="btn btn-sm btn-ghost" onclick="openTrainee('${id}','desk')">🗂 Lien Desk</button>` : ""}
        ${isArch(r) ? `<button class="btn btn-sm btn-ghost" onclick="setTraineeFlag('${id}','restore')">♻ Restore</button>`
          : `<button class="btn btn-sm btn-ghost eash-rv" onclick="if(confirm('Remove ${Q(nameOf(r))}\\'s access to this course?'))setTraineeFlag('${id}','archive')">Revoke</button>`}
      </div></td></tr>`; }).join("");
  const hasWork = COURSE().days.some((d) => d.modules.some((m) => m.kind === "lab" || m.kind === "questions"));
  return `<div class="eash-tw"><table class="eash-t eash-people"><thead><tr><th>Trainee</th><th>Now</th><th>Lessons</th><th>Days</th><th>Knowledge Checks</th><th>Practice Labs</th>${hasWork ? "<th>Case Work</th>" : ""}<th>Review</th><th>Actions</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="eash-note">Lessons = steps done of every step in the course · Days = each day's result (green passed, amber in progress, red needs work) · Knowledge Checks and Practice Labs = each one's best score, in course order${hasWork ? " · Case Work = the Lien Desk grader and the process questions" : ""}. View Detail opens the trainee's 🏅 Scorecard, answers${(typeof HAS_DESK === "function" && HAS_DESK()) ? ", Lien Desk case" : ""} and access.</p>`;
}

// 🏆 the batch ranked on the overall score, with a general summary of each trainee's strengths and challenges
const AREAS = [
  { id: "kc", label: "Lesson knowledge", good: "understands the lessons and applies them", gap: "reviewing the lessons until each Knowledge Check is passed" },
  { id: "pr", label: "Practical skills", good: "works the Practice Lab cases the way a specialist would on the job", gap: "practicing the lab cases until they meet the standard" },
  { id: "cw", label: "Case work", good: "handles the case work and process questions in full", gap: "completing the case work and process questions to the standard" }];
const ATTRS = [["Knowledge & Understanding", ["kc"]], ["Practical Execution", ["pr", "cw"]], ["Reliability & Pace", ["pace"]]];
const stars = (v) => v == null ? "N/A (insufficient data)" : (() => { const n = Math.max(1, Math.min(5, Math.round(v / 20))); return "★".repeat(n) + "☆".repeat(5 - n); })();
const andList = (xs) => xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0] || "";
function summaryOf(s){
  const D = COURSE().days.length, vals = { kc: s.kc, pr: s.pr, cw: s.cw, pace: s.any || s.stepsDone ? Math.round(s.stepsDone / s.steps * 100) : null };
  const have = AREAS.filter((z) => fin(vals[z.id])), good = have.filter((z) => vals[z.id] >= 80), weak = have.filter((z) => vals[z.id] < 70);
  const st = [], ch = [];
  if(good.length) st.push(`Strong in ${andList(good.map((z) => z.label.toLowerCase()))}: ${andList(good.map((z) => z.good))}.`);
  else if(have.length){ const t = have.slice().sort((p, q) => vals[q.id] - vals[p.id])[0]; st.push(`Strongest area so far is ${t.label.toLowerCase()}, though not yet at the standard.`); }
  if(s.c.daysDone >= D) st.push("Has completed every training day.");
  if(weak.length) ch.push(`Needs work on ${andList(weak.map((z) => z.label.toLowerCase()))}: ${andList(weak.map((z) => z.gap))}.`);
  else if(have.length) ch.push("No area below the standard so far.");
  if(s.any && s.c.daysDone < D && s.stepsDone / s.steps < 0.5) ch.push("Is behind the batch's pace: keeping up with each day's work would help.");
  const attrs = ATTRS.map(([l, ids]) => ({ l, v: avg(ids.map((id) => vals[id])) }));
  return { strength: st.length ? st.join(" ") : "No graded work yet to draw strengths from.", challenges: ch.length ? ch.join(" ") : (s.any ? "No significant challenges so far." : "No graded work yet: nothing handed in to assess."), attrs };
}
function ranked(k){
  return members(k, S().showArch).map((r) => ({ r, s: statsOf(r) }))
    .sort((a, b) => (fin(b.s.c.average) ? b.s.c.average : -1) - (fin(a.s.c.average) ? a.s.c.average : -1) || nameOf(a.r).localeCompare(nameOf(b.r)))
    .map((x, i) => Object.assign(x, { rank: i + 1, sm: summaryOf(x.s) }));
}
function ranksHtml(k){
  const rows = ranked(k); if(!rows.length) return `<div class="empty-note">No trainee in this batch yet.</div>`;
  const D = COURSE().days.length, medals = ["🥇", "🥈", "🥉"];
  return `<div class="eash-tw"><table class="eash-t eash-rep"><thead><tr><th>Rank</th><th>Trainee's Name</th><th>Overall Score</th><th>Strength</th><th>Challenges</th><th>General Attribute Rating</th><th>Progress</th></tr></thead>
    <tbody>${rows.map((x) => `<tr><td class="eash-n">${!x.s.any ? "—" : medals[x.rank - 1] || "#" + x.rank}</td><th scope="row">${E(nameOf(x.r))}</th>
      <td class="eash-n ${tone(x.s.c.average)}"><b>${fin(x.s.c.average) ? x.s.c.average : "—"}</b></td>
      <td class="eash-txt">${E(x.sm.strength)}</td><td class="eash-txt">${E(x.sm.challenges)}</td>
      <td class="eash-attr">${x.sm.attrs.map((t) => `<span>${E(t.l)}</span><b${t.v == null ? ` class="eash-na"` : ""}>${E(stars(t.v))}</b>`).join("")}</td>
      <td class="eash-prog">Days passed ${x.s.passed}/${D}<br>Lessons ${x.s.stepsDone}/${x.s.steps}<br>${E(x.s.c.result)}</td></tr>`).join("")}</tbody></table></div>
    <p class="eash-note">Overall Score = the average of the day scores on each trainee's own 🏅 Scorecard (pass mark ${window.CSScore.PASS}). Strength, Challenges and the ratings are a general summary of how each trainee works, not a detail of one piece of work.</p>`;
}

// ⬇ downloads
function save(name, type, text){
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
const safe = (k) => String(k).replace(/[^A-Za-z0-9_-]/g, "_");
function recordsCsv(k){
  const list = members(k, S().showArch); if(!list.length){ toast("Nothing to export yet."); return; }
  const D = COURSE().days;
  const head = ["Trainee", "ID", "Batch", "Access", "Now", "Lessons"].concat(D.map((d) => `Day ${d.day}`), ["Knowledge Checks", "Practice Labs", "Case Work", "Overall", "Result", "Last active"]);
  const lines = [head.map(q).join(",")].concat(list.map((r) => { const s = statsOf(r);
    return [nameOf(r), r.id, batchOf(r), isArch(r) ? "removed" : "active", s.now, `${s.stepsDone}/${s.steps}`].concat(s.c.days.map((d) => fin(d.score) ? d.score : ""),
      [s.kc, s.pr, s.cw, s.c.average, s.c.result, r.lastActive && !isNaN(Date.parse(r.lastActive)) ? new Date(r.lastActive).toISOString() : ""]).map(q).join(","); }));
  save(`records-${safe(k)}.csv`, "text/csv", "﻿" + lines.join("\r\n"));
}
function backupJson(k){
  const list = members(k, true), P = S().progress || {}, A = S().assign || {};
  save(`backup-${safe(k)}.json`, "application/json", JSON.stringify({ course: COURSE().title, batch: k, exportedAt: new Date().toISOString(),
    trainees: list.map((r) => ({ trainee: r, progress: P[r.id] || null, assign: A[r.id] || null })) }, null, 2));
}
function progressCsv(k){
  const rows = ranked(k); if(!rows.length){ toast("Nothing to export yet."); return; }
  const head = ["Rank", "Trainee's Name", "Overall Score", "Strength", "Challenges"].concat(ATTRS.map((a) => a[0]), ["Days passed", "Lessons", "Result"]);
  const lines = [head.map(q).join(",")].concat(rows.map((x) => [x.rank, nameOf(x.r), x.s.c.average, x.sm.strength, x.sm.challenges].concat(x.sm.attrs.map((t) => stars(t.v)),
    [`${x.s.passed}/${COURSE().days.length}`, `${x.s.stepsDone}/${x.s.steps}`, x.s.c.result]).map(q).join(",")));
  save(`progress-report-${safe(k)}.csv`, "text/csv", "﻿" + lines.join("\r\n"));
}
async function archiveBatch(k, restore){
  const list = members(k, true).filter((r) => restore ? isArch(r) : !isArch(r)); if(!list.length) return;
  if(!confirm(restore ? `Restore access for the ${list.length} trainee(s) in ${k}?` : `Remove access for every trainee in ${k} (${list.length})? You can restore it later.`)) return;
  for(const r of list){
    if(restore){ delete r.archived; delete r.rejected; r.approved = true; } else r.archived = true;
    try{ await kvSet("trainee:" + r.id, r); }catch(e){ toast(e.message); break; }
  }
  toast(restore ? "Batch restored." : "Batch archived."); render();
}

const SUBS = [["cards", "🏅 Scorecards"], ["ranks", "🏆 Rankings & Progress Report"], ["people", "👥 Trainees & Actions"]];
const AMC = [["files", "🗂 Trainee Files"], ["videos", "🎬 Videos"], ["links", "⚙ Course Links"]];
function pills(sec){
  return `<div class="eash-pills" role="tablist">
    <button type="button" role="tab" class="eash-pill ${sec === "score" ? "on" : ""}" onclick="LSHAdmin.go('score')">🏅 Scorecard</button>
    <button type="button" role="tab" class="eash-pill ${sec === "admin" ? "on" : ""}" onclick="LSHAdmin.go('admin')">🛡 Admin Master Control</button></div>`;
}
const strip = (list, on, fn) => `<nav class="eash-subs" role="tablist">${list.map(([id, l]) => `<button type="button" role="tab" class="eash-sub-b ${on === id ? "on" : ""}" onclick="LSHAdmin.${fn}('${id}')">${l}</button>`).join("")}</nav>`;
const banner = (title, sub, acts, extraK) => `<div class="eash-banner${extraK ? " eash-amc-banner" : ""}"><div class="eash-banner-t"><p class="eash-k">${E(KICKER())}${extraK ? " · Admin Master Control" : ""}</p><h2>${title}</h2>${sub ? `<p class="eash-sub">${sub}</p>` : ""}</div>${acts ? `<div class="eash-acts">${acts}</div>` : ""}</div>`;
const part = (id, title, note, html) => `<section class="eash-part" id="eash-${id}"><h3 class="eash-h">${title}</h3>${note ? `<p class="eash-note">${note}</p>` : ""}${html}</section>`;

function scoreHtml(){
  const sub = SUBS.some((x) => x[0] === S().scSub) ? S().scSub : "cards";
  if(sub === "cards") return `<div class="eash-page">${strip(SUBS, sub, "sub")}<div class="adm-sc">${window.CSScore.adminView()}</div></div>`;
  if(S().rows == null) return `<div class="eash-page">${strip(SUBS, sub, "sub")}<div class="eash-part" style="text-align:center">Loading the trainees…</div></div>`;
  const k = pickBatch();
  if(!k) return `<div class="eash-page">${banner("🏅 Scorecard", "", "")}${strip(SUBS, sub, "sub")}<div class="empty-note">No trainees yet: a batch appears here as trainees sign in from the Training Portal.</div></div>`;
  const live = members(k, false), all = members(k, true), kq = Q(k);
  const opts = batches().map((x) => `<option value="${E(x)}" ${x === k ? "selected" : ""}>${E(x)}${members(x, false).length ? "" : " (archived)"}</option>`).join("");
  const acts = `<label class="eash-f">Batch <select onchange="LSHAdmin.batch(this.value)">${opts}</select></label>
    <label class="eash-chk"><input type="checkbox" ${S().showArch ? "checked" : ""} onchange="LSHAdmin.arch(this.checked)"> Include archived</label>
    <button class="btn btn-sm eash-b" onclick="loadAdmin()">🔄 Refresh</button>
    <button class="btn btn-sm eash-b" onclick="LSHAdmin.recordsCsv('${kq}')" title="Spreadsheet of every trainee's progress and scores">⬇ Records (CSV)</button>
    <button class="btn btn-sm eash-b" onclick="LSHAdmin.backupJson('${kq}')" title="Complete backup of this batch's records">⬇ Full backup (JSON)</button>
    <button class="btn btn-sm eash-b" onclick="LSHAdmin.progressCsv('${kq}')">⬇ Progress Report (CSV)</button>
    ${live.length ? `<button class="btn btn-sm eash-b eash-danger" onclick="LSHAdmin.archiveBatch('${kq}')">📦 Archive This Batch</button>`
      : `<button class="btn btn-sm eash-o" onclick="LSHAdmin.archiveBatch('${kq}',true)">↩ Restore batch</button>`}`;
  const head = banner(`🏅 Scorecard · ${E(k)}`, `${live.length} trainee${live.length === 1 ? "" : "s"}${all.length > live.length ? ` · ${all.length - live.length} archived${S().showArch ? "" : " hidden"}` : ""}${S().loading ? " · refreshing…" : ""}`, acts);
  const body = sub === "ranks" ? part("progress", "📊 Progress Report", "Each trainee ranked in the batch, with a general summary of their strengths and challenges.", ranksHtml(k))
    : part("people", "👥 Trainees & Actions", "Every trainee in the batch: where they are, their scores, and every action on their row: View Detail, ✍️ Answers, Revoke and ♻ Restore.", peopleHtml(k));
  return `<div class="eash-page">${head}${strip(SUBS, sub, "sub")}${body}</div>`;
}
function adminHtml(parts){
  const tab = AMC.some((x) => x[0] === S().amc) ? S().amc : "files";
  const T = { files: ["🗂 Trainee Files", "One trainee's answers, case work and access, in one place."],
    videos: ["🎬 Videos", "Unlock a recorded session for a trainee or a batch."],
    links: ["⚙ Course Links", "Replace a module's deck or video without a deploy."] }[tab];
  return `<div class="eash-page eash-amc">${banner(E(T[0]), E(T[1]), (tab === "files" ? `<button class="btn btn-sm eash-b" onclick="loadAdmin()">🔄 Refresh</button>` : "") + `<button class="btn btn-sm eash-b" onclick="aiCheck()" title="Does Claude grade the Written Responses on this site?">🤖 AI check</button>`, true)}
    ${strip(AMC, tab, "amc")}<section class="eash-part eash-amc-body">${parts[tab] || ""}</section></div>`;
}

window.LSHAdmin = {
  html(parts){ const sec = S().sec === "admin" ? "admin" : "score"; return pills(sec) + (sec === "admin" ? adminHtml(parts || {}) : scoreHtml()); },
  go(sec){ S().sec = sec; render(); },
  sub(id){ S().sec = "score"; S().scSub = id; render(); },
  amc(id){ S().sec = "admin"; S().amc = id; render(); },
  batch(k){ S().scBatch = k; render(); },
  arch(on){ S().showArch = !!on; render(); },
  recordsCsv, backupJson, progressCsv, archiveBatch, statsOf
};

const st = document.createElement("style"); st.id = "lsh-admin-shell"; st.textContent = `
.eash-pills{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 14px;}
.eash-pill{font:800 15px 'Inter',system-ui,sans-serif;padding:10px 18px;border-radius:999px;border:2px solid #1E2340;background:#fff;color:#1E2340;cursor:pointer;}
.eash-pill.on{background:#1E2340;color:#fff;box-shadow:inset 0 -3px 0 #DB8437;}
.eash-page{display:flex;flex-direction:column;gap:18px;}
.eash-banner{display:flex;flex-wrap:wrap;gap:14px 20px;align-items:flex-end;justify-content:space-between;background:linear-gradient(135deg,#1E2340,#2B3157);color:#fff;border-radius:16px;padding:20px 22px;border-bottom:4px solid #DB8437;}
.eash-k{margin:0;font-size:14px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#F2A65E;}
.eash-banner h2{margin:4px 0 2px;font-size:28px;color:#fff;font-weight:800;}
.eash-sub{margin:0;font-size:15px;font-weight:700;color:#E6E8F2;}
.eash-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;}
.eash-f{display:flex;align-items:center;gap:6px;font-weight:800;font-size:14px;color:#E6E8F2;}
.eash-f select{font:700 14px 'Inter',system-ui,sans-serif;padding:7px 10px;border-radius:8px;border:1px solid #4A5070;background:#fff;color:#1E2340;}
.eash-chk{display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px;color:#E6E8F2;cursor:pointer;}
.eash-banner .btn.eash-b{background:#262B45;border:1px solid #5A6080;color:#fff;font-weight:800;}
.eash-banner .btn.eash-b:hover{background:#343A5C;}
.eash-banner .btn.eash-danger{color:#FFD2CC;}
.eash-banner .btn.eash-o{background:#F2A65E;border:1px solid #e0a43a;color:#241304;font-weight:800;}
.eash-subs{display:flex;flex-wrap:wrap;gap:4px;border-bottom:2px solid #DCE0EA;background:#fff;border-radius:12px 12px 0 0;padding:0 8px;}
.eash-sub-b{font:800 15px 'Inter',system-ui,sans-serif;color:#3B4160;background:transparent;border:0;border-bottom:3px solid transparent;margin-bottom:-2px;padding:12px 16px;cursor:pointer;}
.eash-sub-b:hover{color:#1E2340;}
.eash-sub-b.on{color:#1E2340;border-bottom-color:#DB8437;}
.eash-part{background:#fff;color:#141A2E;border:1px solid #DCE0EA;border-radius:14px;padding:16px 18px;box-shadow:0 2px 10px rgba(30,35,64,.06);}
.eash-h{margin:0 0 4px;font-size:19px;font-weight:800;color:#1E2340;}
.eash-note{margin:10px 0 12px;font-size:14px;font-weight:600;color:#3B4160;max-width:110ch;}
.eash-page .empty-note{background:#fff;color:#3B4160;border-radius:12px;padding:20px;font-weight:700;}
.eash-tw{overflow-x:auto;border:1px solid #DCE0EA;border-radius:10px;}
.eash-t{width:100%;min-width:980px;border-collapse:collapse;font:600 14px/1.35 'Inter',system-ui,sans-serif;color:#141A2E;background:#fff;}
.eash-t thead th{background:#262B45;color:#fff;font-weight:800;font-size:12px;letter-spacing:.04em;text-transform:uppercase;text-align:left;padding:10px 12px;border-left:1px solid rgba(255,255,255,.14);border-bottom:2px solid #DB8437;}
.eash-t td,.eash-t tbody th{padding:10px 12px;border-top:1px solid #E4E7EF;text-align:left;vertical-align:top;}
.eash-t tbody th{font-weight:800;color:#1E2340;white-space:nowrap;} .eash-t tbody th small,.eash-t td small{display:block;font-size:12.5px;font-weight:600;color:#3B4160;margin-top:3px;}
.eash-t tbody tr:hover td,.eash-t tbody tr:hover th{background:#F8F9FC;}
.eash-t tr.eash-arch th,.eash-t tr.eash-arch td{background:#F6F6F8;color:#5F6368;} .eash-tagx{color:#A50E0E !important;font-weight:800 !important;}
.eash-t td.eash-n{text-align:center;white-space:nowrap;}
.eash-cells{display:flex;flex-wrap:wrap;gap:4px;max-width:150px;}
.eash-cells > span{min-width:30px;text-align:center;border-radius:6px;padding:3px 5px;font-weight:800;font-size:13px;background:#F1F3F4;color:#3B4160;}
.eash-dc-ok{background:#E6F4EA !important;color:#0B5D1E !important;} .eash-dc-mid{background:#FFF4E0 !important;color:#7A4B00 !important;} .eash-dc-bad{background:#FCE8E6 !important;color:#A50E0E !important;}
.eash-t .eash-hi{background:#E6F4EA;color:#0B5D1E;} .eash-t .eash-mid{background:#FFF4E0;color:#7A4B00;} .eash-t .eash-lo{background:#FCE8E6;color:#A50E0E;}
.eash-res{display:inline-block;border-radius:999px;padding:4px 10px;font-weight:800;font-size:12.5px;white-space:nowrap;}
.eash-res-ok{background:#E6F4EA;color:#0B5D1E;} .eash-res-mid{background:#FFF4E0;color:#7A4B00;} .eash-res-bad{background:#FCE8E6;color:#A50E0E;} .eash-res-none{background:#F1F3F4;color:#3B4160;}
.eash-people .at-act{min-width:250px;}
.eash-people .at-btns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
.eash-people .at-btns .btn{width:100%;font-size:13px;font-weight:700;padding:6px 8px;white-space:normal;line-height:1.2;text-align:center;}
.eash-people .at-btns .btn-ghost{background:#fff;color:#1E2340;border:1px solid #C9CED8;} .eash-people .eash-rv{color:#A50E0E !important;}
.eash-rep td.eash-txt{min-width:240px;max-width:380px;line-height:1.45;color:#2E3450;}
.eash-rep td.eash-attr{min-width:210px;} .eash-rep td.eash-attr span{display:block;font-size:13px;color:#46508A;font-weight:700;} .eash-rep td.eash-attr b{display:block;color:#C77A1D;font-size:16px;letter-spacing:1px;margin-bottom:6px;}
.eash-rep td.eash-attr b.eash-na{font-size:13px;letter-spacing:0;color:#5F6368;}
.eash-rep td.eash-prog{white-space:nowrap;font-size:13.5px;}
.eash-amc-banner .eash-sub{max-width:90ch;font-size:14px;line-height:1.5;color:#D9DDEA;margin:4px 0 0;}
.eash-amc-body{display:flex;flex-direction:column;gap:14px;}
.eash-amc-body > .card,.eash-amc-body .card{background:#fff !important;color:#141A2E;box-shadow:none;border:0;margin:0;padding:0;}
.eash-amc-body h2{font-size:18px;color:#1E2340;margin:0 0 6px;}
@media (min-width:1100px){ body:has(.eash-page) main{max-width:none;} }
`;
(document.head || document.documentElement).appendChild(st);
})();
