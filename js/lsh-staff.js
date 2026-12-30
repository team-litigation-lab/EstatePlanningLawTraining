/* 🧑‍💼 lsh-staff.js — the self-paced staff edition of a course, on the course's own site.
   LSH staff open the course from its Staff card on the LSH Training Portal. The Worker signs them in to the course's staff
   records (worker.js, "staff edition") with a token whose signature starts "staff-"; this file sees that and takes out
   everything a trainer runs, because nobody runs this edition:
     • every recorded video is open (no waiting for a trainer to unlock it);
     • no rankings, Batch Sheet, Presenter view, trainer notes, trainer feedback box or Unlock videos (attendance is off in the Worker);
     • the wording says staff / admin / group instead of trainee / trainer / batch.
   Slides, handouts, Knowledge Checks, practice and their scores are the course's own, unchanged.
   For a trainee or a trainer it does nothing at all. The same file is in every course on this engine; change it in all of them. */
(function(){
"use strict";
var S = function(){ return window.state || {}; };
function on(){ var p = String(S().adminToken || S().authToken || "").split("."); return p.length === 4 && p[3].indexOf("staff-") === 0; }

var css = document.createElement("style");
css.textContent = ["#bla-rank", ".bla-upd", ".lsc-fb", ".trainer-notes", ".pb-pres", "[onclick*='openPresenter']", "[title*='Presenter view']", "[onclick*=\"LSHAdmin.sub('weekly')\"]", ".eash-rep tr > :first-child", "#vl-admin", ".lsh-staff-off"]
  .map(function(s){ return "html.lsh-staff " + s; }).join(",") + "{display:none !important}";
document.head.appendChild(css);

css.textContent += "@media (max-width:600px){html:root.lsh-staff body:not(#a):not(#b):not(#c):not(#d):not(#e) .topbar .brand-text b{font-size:13px !important;letter-spacing:0 !important}html:root.lsh-staff body:not(#a):not(#b):not(#c):not(#d):not(#e) .stage-module::after{display:none !important}}" +
  ".lsh-left{margin:10px 0 0;padding:10px 14px;border-radius:10px;background:#FFF4E5;color:#7A3E00;font-size:16px;line-height:1.45}";

// what is said differently: the course's own phrases first, then the plain words
var WORDS = [
  [/Weekly, from your trainer|Posted by your trainer|Set by your trainer on the batch sheet/g, "From your graded work"], [/The batch, ranked/g, "Everyone's progress"], [/\bBatch Scorecards\b/g, "Scorecards"], [/Weekly Progress & Ranking/g, "Progress"], [/\bFacilitators?\b/g, "Admin"], [/\bfacilitators?\b/g, "admin"], [/ · weekly from your trainer/g, ""],
  [/Progress, scores, daily outputs, rank/g, "Each day's scores and progress"], [/^\s*The batch\s*$/g, "Everyone"],
  [/Rankings & Progress Report/g, "Progress Report"], [/\bCLASSROOM ACTIVITY\b/g, "SELF-PACED"], [/Classroom Activity|Classroom/g, "Self-paced"],
  [/Shadowing and Training Video Viewing/g, "Training Videos"], [/Live Demo & Shadowing/g, "Demo & Training Videos"], [/\bShadowing Video/g, "Training Video"], [/\bShadowing\b/g, "Training Video"], [/Training Agenda/g, "Agenda"],
  [/a Knowledge Check that opens the next day/g, "a Knowledge Check. Every day is open: go at your own pace"],
  [/\b0 of 0 graded pieces done/g, "nothing in this course is graded"],
  [/every activity of the day \(one not done counts as 0\)/g, "the average of the day's graded activities you have done"],
  [/Trainer · trainee view/g, "Admin · staff view"], [/exactly as a trainee does/g, "exactly as staff do"],
  [/Each trainee ranked in the batch, with/g, "Each person's progress, with"],
  [/\b(?:tell|contact) your trainer\b/gi, "tell a training administrator"], [/\byour trainer\b/g, "a training administrator"], [/\bYour trainer\b/g, "A training administrator"],
  [/\bno trainees? in this batch yet/gi, "Nobody in this group yet"],
  [/\btrainee\(s\)/g, "staff"], [/\bTrainees\b/g, "Staff"], [/\btrainees\b/g, "staff"], [/\bTrainee\b/g, "Staff member"], [/\btrainee\b/g, "staff member"],
  [/\bTrainers\b/g, "Admins"], [/\btrainers\b/g, "admins"], [/\ba trainer\b/g, "an admin"], [/\bTrainer\b/g, "Admin"], [/\btrainer\b/g, "admin"]
];
// "batch" is also an ordinary word in a case file (a spoiled batch of beer), so it changes only on the scorecards and in Admin
var GROUP = [[/\bBatch Sheet\b/g, "Scorecards"], [/\bBatches\b/g, "Groups"], [/\bbatches\b/g, "groups"], [/\bBatch\b/g, "Group"], [/\bbatch\b/g, "group"]];
var GROUP_IN = ".lsc-page,.lsc-sec,.eash-page,.sec,.topbar,.ax-kpi,.ad-bar";
function say(t, near){
  var r = t, i; for(i = 0; i < WORDS.length; i++) r = r.replace(WORDS[i][0], WORDS[i][1]);
  if(S().view === "admin" || (near && near.closest && near.closest(GROUP_IN))) for(i = 0; i < GROUP.length; i++) r = r.replace(GROUP[i][0], GROUP[i][1]);
  return r;
}
var MAYBE = /train|batch|class|rank|shadowing|posted by|facilitat|knowledge check that|counts as 0|0 of 0 graded/i;
function words(root){
  var n, w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while((n = w.nextNode())){ var p = n.parentElement;
    if(!p || !MAYBE.test(n.data) || p.closest("script,style,textarea,[contenteditable]")) continue;
    var t = say(n.data, p); if(t !== n.data) n.data = t; }
  [].forEach.call(root.querySelectorAll("[title],[aria-label],[placeholder]"), function(el){
    ["title", "aria-label", "placeholder"].forEach(function(a){ var v = el.getAttribute(a); if(v && MAYBE.test(v)){ var t = say(v, el); if(t !== v) el.setAttribute(a, t); } }); });
}
// the dashboard's Ranking and Batch Sheet tiles are the person's own average and scorecard here; Unlock videos goes
function tiles(root){
  [].forEach.call(root.querySelectorAll("[class*=kpi] span, [class*=tile] span, [class*=kpi] small, [class*=tile] small, .kpi-lbl"), function(s){
    var admin = S().isAdmin && !S().adminPreview, t = s.textContent.trim(), b = s.parentElement.querySelector("b,strong,.kpi-num");
    if(t === "Ranking"){ s.textContent = admin ? "Progress Report" : "Average score";
      var c = null; try{ c = window.CSScore.compute(S().isAdmin ? {dayProgress: {}} : S().trainee, S().isAdmin ? {} : S().progress); }catch(e){}
      if(!admin && b) b.textContent = c && typeof c.average === "number" ? c.average + "%" : "—"; }
    if(/^Batch sheet$/i.test(t)) s.textContent = admin ? "Scorecards" : "My Scorecard"; });
  [].forEach.call(root.querySelectorAll("button"), function(b){ if(/^🎬 (Unlock )?Videos$/i.test(b.textContent.trim())) b.classList.add("lsh-staff-off"); });
}
// the day's Knowledge Check, while it is still to pass
function toPass(n){
  var C = window.LN_COURSE, done = (S().progress || {}).practice || {}, d = C && (C.days || []).filter(function(x){ return x.day === n; })[0];
  return d && !(S().isAdmin && !S().adminPreview) ? (d.modules || []).filter(function(x){ return /-check$/.test(x.id) && !((done[x.id] || {}).best >= 80); })[0] : null;
}
if(typeof window.toast === "function"){ var toast0 = window.toast; window.toast = function(m){
  var x = on() && /^Day (\d+) completed\b/.exec(String(m)); return toast0.call(this, x && toPass(+x[1]) ? "Day " + x[1] + ": one thing left, the Knowledge Check." : m); }; }
// "Day N is complete" says so while its Knowledge Check is still to pass: gone through isn't finished here
function left(root){
  var h = root.querySelector(".done-box h2"), m = h && /^Day (\d+) is complete$/.exec(h.textContent.trim());
  [].forEach.call(root.querySelectorAll(".day-card"), function(c, i){ // … and on its dashboard card
    var w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), t, n; while((t = w.nextNode())) if(/✓ Completed/.test(t.data)){ n = n || +((/\bDay (\d+)\b/i.exec(c.textContent) || [])[1] || i + 1); if(toPass(n)) t.data = t.data.replace("✓ Completed", "Check to pass"); } });
  if(!m || !toPass(+m[1])) return;
  h.textContent = "Day " + m[1] + ": one thing left";
  var p = document.createElement("p"); p.className = "lsh-left";
  p.textContent = "Pass the day's Knowledge Check (80%) to complete it on your training record. You can take it as often as you like."; h.after(p);
}
function names(yes){
  var C = window.LN_COURSE; if(!C) return;
  if(!C._own) C._own = {title: C.title, track: C.track};
  C.title = C._own.title + (yes ? " (Staff)" : "");
  if(C._own.track) C.track = yes ? C._own.track.replace(/\s*Track$/i, "") + " (Staff)" : C._own.track;
}
function apply(){
  var yes = on(), root = document.documentElement;
  if(root.classList.contains("lsh-staff") !== yes){ root.classList.toggle("lsh-staff", yes); names(yes); }
  if(yes && document.body){ tiles(document.body); left(document.body); words(document.body); }
}
if(window.CSVideos){ var open0 = window.CSVideos.unlocked; window.CSVideos.unlocked = function(m){ return on() || open0.apply(this, arguments); }; }
window.lshStaff = {on: on, apply: apply};
// right after each render (before the page is painted), and after anything drawn later
var watch = new MutationObserver(function(){ watch.disconnect(); try{ apply(); }finally{ look(); } });
function look(){ watch.observe(document.documentElement, {childList: true, subtree: true, characterData: true}); }
look();
})();
