/* ============================================================
   📞 AI client calls (worker-calls.js on the Worker: /api/ai/calls, /api/ai/call, /api/ai/call-grade)

   One call per day, from that day's Practice Lab file. The trainee answers the phone and types what they would say; Claude
   plays the caller. "End call & get feedback" has Claude grade the call as Atty. Hollister would. A trainee's grade saves to
   progress.aiCalls[<call id>] = {best, last, runs, at, done, missed, boundary, feedback}; trainers can try the calls, nothing saves.
   Opened from the Practice Lab (🧪 Every activity, and the 📞 Client call button on each day's lab): EPCalls.open(day or id).
   Each caller line comes back signed by the Worker ({started, sig}); the page sends that back with the next line and with the
   grading, so only the call that really happened goes on and gets graded.
   ============================================================ */
(function(){
  const E = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let list = null, on = false, cur = null, timer = null;
  const prog = () => (window.state && window.state.progress) || {};
  const savedOf = (id) => (prog().aiCalls || {})[id];
  const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

  async function load(){
    if(list) return list;
    try{ const r = await window.api("/api/ai/calls", {}); list = r.calls || []; on = !!r.on; }
    catch(e){ list = null; throw e; }
    return list;
  }
  function show(body, sub){
    window.overlay(`<div class="mh-day">📞 Practice Lab · AI client calls</div><div class="mh-title">${E(sub || "Take the call")}</div>`, `<div class="ec">${body}</div>`);
  }
  function stopTimer(){ clearInterval(timer); timer = null; }

  // every call, by day
  function menu(){
    stopTimer(); cur = null;
    const rows = list.map((c) => { const s = savedOf(c.id);
      return `<li><button type="button" class="ec-pick" onclick="EPCalls.open('${c.id}')"><span class="ec-av">${E(c.caller[0])}</span><span><small>DAY ${c.day} · ${E(c.who)}</small><b>${E(c.title)}</b><em>${E(c.caller)} is calling</em></span><span class="ec-best">${s ? `best <b class="${s.best >= 80 ? "good" : "low"}">${s.best}</b>` : "not tried"}</span></button></li>`; }).join("");
    show(`${on ? "" : offNote()}<p class="ec-lead">Answer the phone as you would at the firm. The caller is played by AI and reacts to what you say. When you hang up, Atty. Hollister's review grades the call.</p><ul class="ec-list">${rows}</ul>`, "Every call");
  }
  const offNote = () => `<p class="ec-off">⚠️ AI calls aren't available right now${window.state && window.state.isAdmin ? ": add the secret <b>ANTHROPIC_API_KEY</b> to this site's Worker, then run 🤖 AI check in Admin." : ". Please try again later."}</p>`;

  async function open(which){
    try{ await load(); }catch(e){ show(`<p class="ec-off">⚠️ The calls couldn't be loaded: ${E(e.message)}</p>`); return; }
    const c = typeof which === "number" ? list.find((x) => x.day === which) : list.find((x) => x.id === which);
    if(!c) return menu();
    stopTimer();
    cur = { c, lines: [], busy: false, ended: false, grade: null, t0: 0, err: "" };
    draw();
  }

  function draw(){
    if(!cur) return;
    const { c } = cur;
    if(cur.grade) return result();
    const live = cur.lines.length > 0;
    const log = cur.lines.map((l) => `<div class="ec-line ${l.who === "me" ? "me" : "them"}"><small>${l.who === "me" ? "You" : E(c.caller.split(" ")[0])}</small><p>${E(l.text)}</p></div>`).join("")
      + (cur.busy && !cur.grading ? `<div class="ec-line them ec-typing"><small>${E(c.caller.split(" ")[0])}</small><p><i></i><i></i><i></i></p></div>` : "")
      + (cur.ended ? `<div class="ec-sys">📴 ${E(c.caller.split(" ")[0])} hung up.</div>` : "");
    show(`<div class="ec-wrap">
      <aside class="ec-brief">
        <p class="ec-who"><span class="ec-av">${E(c.caller[0])}</span><span><b>${E(c.caller)}</b><small>${E(c.who)}</small></span></p>
        <p class="ec-date">🗓 ${E(c.date)}</p>
        <h5>What you know</h5><p>${E(c.brief)}</p>
        <h5>A good call</h5><ul>${c.goals.map((g) => `<li>${E(g)}</li>`).join("")}</ul>
        <button type="button" class="btn btn-ghost btn-sm" onclick="EPCalls.menu()">← Every call</button>
      </aside>
      <section class="ec-phone" aria-label="The call">
        <header class="ec-ph"><span class="ec-dot ${live && !cur.ended ? "on" : ""}"></span><b>${live ? (cur.ended ? "Call ended" : "On the call") : "📞 Incoming call…"}</b><span>${E(c.caller)}</span><span class="ec-time">${live ? mmss(Date.now() - cur.t0) : ""}</span></header>
        <div class="ec-log" id="ec-log">${log || `<div class="ec-ring"><span class="ec-av big">${E(c.caller[0])}</span><b>${E(c.caller)}</b><small>is calling Hollister Estate Planning Group</small><em>Type how you answer the phone, then press Enter.</em></div>`}</div>
        ${cur.err ? `<p class="ec-err">⚠️ ${E(cur.err)}</p>` : ""}
        <div class="ec-say">
          <textarea id="ec-in" rows="2" maxlength="1500" placeholder="${live ? "Your reply…" : "“Hollister Estate Planning Group, this is …”"}" ${cur.busy || cur.ended || !on ? "disabled" : ""} onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();EPCalls.send();}"></textarea>
          <button type="button" class="btn btn-primary btn-sm" onclick="EPCalls.send()" ${cur.busy || cur.ended || !on ? "disabled" : ""}>Send</button>
        </div>
        <div class="ec-acts">
          <button type="button" class="btn btn-sm ec-end" onclick="EPCalls.end()" ${cur.busy || cur.lines.filter((l) => l.who === "me").length < 2 ? "disabled" : ""}>${cur.grading ? "⏳ Atty. Hollister is reviewing your call…" : "📴 End call & get feedback"}</button>
          ${live ? `<button type="button" class="btn btn-ghost btn-sm" onclick="EPCalls.open('${c.id}')" ${cur.busy ? "disabled" : ""}>↺ Start over</button>` : ""}
        </div>
        ${on ? "" : offNote()}
      </section></div>`, c.title);
    const lg = document.getElementById("ec-log"); if(lg) lg.scrollTop = lg.scrollHeight;
    const inp = document.getElementById("ec-in"); if(inp && !inp.disabled) inp.focus();
    if(live && !cur.ended && !timer) timer = setInterval(() => { const t = document.querySelector(".ec-time"); if(!t || !cur){ stopTimer(); return; } t.textContent = mmss(Date.now() - cur.t0); }, 1000);
    if(cur.ended) stopTimer();
  }

  async function send(){
    const inp = document.getElementById("ec-in"); if(!cur || !inp || cur.busy || cur.ended) return;
    const text = inp.value.trim(); if(!text) return;
    if(!cur.lines.length) cur.t0 = Date.now();
    cur.lines.push({ who: "me", text }); cur.busy = true; cur.err = ""; draw();
    const me = cur;
    try{
      const r = await window.api("/api/ai/call", { id: me.c.id, lines: me.lines, started: me.started, sig: me.sig });
      if(cur !== me) return;
      me.lines.push({ who: "caller", text: r.text }); me.started = r.started; me.sig = r.sig; if(r.ended) me.ended = me.hungUp = true;
    }catch(e){ if(cur !== me) return; me.lines.pop(); me.err = e.message + " Your line wasn't sent; try again."; setTimeout(() => { const i = document.getElementById("ec-in"); if(i) i.value = text; }, 0); }
    me.busy = false; draw();
  }

  async function end(){
    if(!cur || cur.busy) return;
    const me = cur; me.busy = true; me.grading = true; me.ended = true; me.err = ""; draw();
    try{
      const g = await window.api("/api/ai/call-grade", { id: me.c.id, lines: me.lines, started: me.started, sig: me.sig });
      if(cur !== me) return;
      me.grade = g;
      if(!(window.state && window.state.isAdmin)){
        const p = window.state.progress = window.state.progress || {}; p.aiCalls = p.aiCalls || {};
        const was = p.aiCalls[me.c.id] || { best: 0, runs: 0 };
        p.aiCalls[me.c.id] = { best: Math.max(was.best || 0, g.score), last: g.score, runs: (was.runs || 0) + 1, at: new Date().toISOString(), done: g.done, missed: g.missed, boundary: g.boundary, feedback: g.feedback };
        window.saveProgress();
      }
    }catch(e){ if(cur !== me) return; me.err = e.message; me.ended = me.hungUp; }
    me.busy = false; me.grading = false; draw();
    if(me.grade && window.toast) window.toast(`Your call: ${me.grade.score}/100.`);
  }

  function result(){
    stopTimer();
    const { c, grade: g } = cur, s = savedOf(c.id);
    show(`<div class="ec-res">
      <div class="ec-score ${g.score >= 80 ? "good" : "low"}"><b>${g.score}</b><small>/ 100</small><span>${g.score >= 80 ? "Well handled" : g.score >= 60 ? "Getting there" : "Needs another try"}</span>${s && !(window.state && window.state.isAdmin) ? `<em>Best ${s.best} · ${s.runs} call${s.runs === 1 ? "" : "s"}</em>` : ""}</div>
      <div class="ec-fb">
        ${g.boundary ? `<p class="ec-bound">⚖️ <b>Role boundary:</b> ${E(g.boundary)}</p>` : ""}
        <p class="ec-say-fb">${E(g.feedback)}</p>
        <div class="ec-cols">${g.done.length ? `<div><h5>✓ You did</h5><ul class="ok">${g.done.map((x) => `<li>${E(x)}</li>`).join("")}</ul></div>` : ""}${g.missed.length ? `<div><h5>✗ Next time</h5><ul>${g.missed.map((x) => `<li>${E(x)}</li>`).join("")}</ul></div>` : ""}</div>
        <details class="ec-tr"><summary>📝 Your call (${cur.lines.length} lines)</summary>${cur.lines.map((l) => `<p><b>${l.who === "me" ? "You" : E(c.caller.split(" ")[0])}:</b> ${E(l.text)}</p>`).join("")}</details>
        <div class="ec-acts"><button type="button" class="btn btn-primary btn-sm" onclick="EPCalls.open('${c.id}')">📞 Take the call again</button><button type="button" class="btn btn-ghost btn-sm" onclick="EPCalls.menu()">Every call</button></div>
      </div></div>`, `${c.title} · your review`);
  }

  window.EPCalls = { open, send, end, menu: async () => { try{ await load(); menu(); }catch(e){ show(`<p class="ec-off">⚠️ ${E(e.message)}</p>`); } }, savedOf };

  const st = document.createElement("style"); st.id = "ep-calls"; st.textContent = `
.overlay-card:has(.ec){width:min(1120px,94vw) !important;max-width:none !important;}
.ec{font-family:inherit;color:#1E293B;}
.ec h5{margin:10px 0 4px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#B45309;}
.ec-lead{font-size:15.5px;font-weight:600;margin:0 0 10px;}
.ec-off{background:#FEF3C7;border:1px solid #FCD34D;border-radius:8px;padding:8px 12px;font-weight:600;}
.ec-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:8px;}
.ec-pick{padding:8px 12px !important;}
.ec-pick{width:100%;display:flex;align-items:center;gap:12px;text-align:left;background:#fff;border:1px solid #CBD5E1;border-left:5px solid #F59E0B;border-radius:10px;padding:10px 14px;cursor:pointer;font:inherit;color:inherit;}
.ec-pick:hover{background:#FFFBEB;}
.ec-pick > span:nth-child(2){flex:1;display:flex;flex-direction:column;}
.ec-pick small{font-size:12px;font-weight:700;letter-spacing:.06em;color:#64748B;}
.ec-pick b{font-size:17px;color:#0F1A3A;} .ec-pick em{font-style:normal;font-size:14px;color:#475569;}
.ec-best{font-size:13px;font-weight:700;color:#64748B;white-space:nowrap;}
.ec-best .good,.ec-score.good b{color:#047857;} .ec-best .low,.ec-score.low b{color:#B45309;}
.ec-av{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;flex:none;border-radius:50%;background:#0F1A3A;color:#F5C99A;font-weight:800;font-size:17px;}
.ec-av.big{width:64px;height:64px;font-size:28px;}
.ec-wrap{display:grid;grid-template-columns:minmax(240px,34%) 1fr;gap:14px;height:min(62vh,620px);}
.ec-brief{overflow-y:auto;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;font-size:14px;line-height:1.45;}
.ec-brief p{margin:0 0 6px;} .ec-brief ul{margin:0 0 10px;padding-left:18px;} .ec-brief li{margin:0 0 3px;}
.ec-who{display:flex;gap:10px;align-items:center;} .ec-who b{display:block;font-size:17px;} .ec-who small{color:#64748B;font-weight:600;}
.ec-date{font-weight:700;color:#334155;}
.ec-phone{display:flex;flex-direction:column;min-height:0;border:1px solid #CBD5E1;border-radius:12px;overflow:hidden;background:#fff;}
.ec-ph{display:flex;align-items:center;gap:10px;background:#0F1A3A;color:#fff;padding:9px 14px;font-size:14.5px;}
.ec-ph > span:nth-of-type(2){flex:1;color:#F5C99A;font-weight:700;}
.ec-time{font-family:ui-monospace,monospace;font-weight:700;}
.ec-dot{width:10px;height:10px;border-radius:50%;background:#94A3B8;} .ec-dot.on{background:#22C55E;box-shadow:0 0 0 3px rgba(34,197,94,.3);}
.ec-log{flex:1;min-height:0;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:8px;background:#F1F5F9;}
.ec-line{max-width:82%;} .ec-line.me{align-self:flex-end;}
.ec-line small{display:block;font-size:12px;font-weight:700;color:#64748B;margin:0 4px 2px;} .ec-line.me small{text-align:right;}
.ec-line p{margin:0;padding:8px 12px;border-radius:12px;font-size:15.5px;line-height:1.45;background:#fff;border:1px solid #E2E8F0;}
.ec-line.me p{background:#0F1A3A;color:#fff;border-color:#0F1A3A;}
.ec-typing i{display:inline-block;width:7px;height:7px;margin:0 2px;border-radius:50%;background:#94A3B8;animation:ecb 1s infinite;} .ec-typing i:nth-child(2){animation-delay:.15s;} .ec-typing i:nth-child(3){animation-delay:.3s;}
@keyframes ecb{0%,100%{opacity:.3}50%{opacity:1}}
.ec-sys{align-self:center;font-size:13.5px;font-weight:700;color:#64748B;}
.ec-ring{margin:auto;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;}
.ec-ring b{font-size:20px;} .ec-ring small{color:#475569;font-weight:600;} .ec-ring em{margin-top:8px;font-style:normal;font-weight:700;color:#B45309;}
.ec-err{margin:0;padding:6px 14px;background:#FEF2F2;color:#B91C1C;font-weight:600;font-size:14px;}
.ec-say{display:flex;gap:8px;padding:8px 10px;border-top:1px solid #E2E8F0;}
.ec-say textarea{flex:1;resize:none;font:inherit;font-size:15px;padding:7px 10px;border:1px solid #CBD5E1;border-radius:8px;}
.ec-acts{display:flex;gap:8px;flex-wrap:wrap;padding:0 10px 10px;}
.ec-end{background:#B91C1C !important;color:#fff !important;border-color:#B91C1C !important;}
.ec-end[disabled]{opacity:.5;}
.ec-res{display:grid;grid-template-columns:180px 1fr;gap:16px;}
.ec-score{display:flex;flex-direction:column;align-items:center;justify-content:center;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;text-align:center;}
.ec-score b{font-size:54px;line-height:1;} .ec-score small{font-weight:700;color:#64748B;} .ec-score span{margin-top:6px;font-weight:800;} .ec-score em{margin-top:6px;font-style:normal;font-size:13px;color:#64748B;font-weight:600;}
.ec-fb{font-size:15px;line-height:1.5;} .ec-fb .ec-acts{padding:8px 0 0;}
.ec-say-fb{font-weight:600;margin:0 0 8px;}
.ec-bound{background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;padding:8px 12px;color:#991B1B;margin:0 0 8px;}
.ec-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px;} .ec-cols ul{margin:0;padding-left:18px;color:#B91C1C;} .ec-cols ul.ok{color:#047857;} .ec-cols li span{color:#1E293B;}
.ec-tr{margin-top:8px;font-size:14px;} .ec-tr summary{cursor:pointer;font-weight:700;} .ec-tr p{margin:4px 0;}
@media (max-width:820px){ .ec-list{grid-template-columns:1fr;} .ec-wrap{grid-template-columns:1fr;height:auto;} .ec-brief{max-height:30vh;} .ec-phone{height:60vh;} .ec-res,.ec-cols{grid-template-columns:1fr;} }
`;
  document.head.appendChild(st);
})();
