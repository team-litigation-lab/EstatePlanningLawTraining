/* ============================================================
   🏅 This course on the standard LSH Scorecard (js/lsh-scorecard.js, the same file in every linear LSH course).
   It plugs in what this course grades, with CSScore's own computation (js/cs-scorecard.js): each day's score, result
   and remark, and a row per graded piece with its 🧾 why, ⭐ done well, ❌ what was wrong and 💡 to do better.
   Every approved trainee (trainee:<id>, written by the Worker when the LSH Training Portal signs them in) is on the
   trainer's 🏅 Scorecards by themselves, in their batch, read again once a minute while the page is open.

   It reads, per trainee: trainee:<id> (dayProgress; the standard reads it with the grades) and progress:<id> (practice,
   answerGrades, answers, desk), in one get-many.
   CSScoreSource.list / getMany are the store reads (the Worker's /api/storage/list and /api/storage/get-many).
   ============================================================ */
(function(){
"use strict";
if(!window.LSHScorecard || !window.CSScore || !window.LN_COURSE) return;
const COURSE = () => window.LN_COURSE;
const asObj = (v) => { if(v && typeof v === "string"){ try{ v = JSON.parse(v); }catch(e){ return null; } } return v && typeof v === "object" ? v : null; };

// the store, 100 keys a request: values in key order, null where there is nothing, null for every key of a request that failed
const SRC = window.CSScoreSource = {
  async list(prefix){ const j = await window.api("/api/storage/list", { prefix }); return (j && j.keys) || []; },
  async getMany(keys){
    const out = [];
    for(let i = 0; i < keys.length; i += 100){
      const part = keys.slice(i, i + 100);
      let vals = null;
      try{ vals = ((await window.api("/api/storage/get-many", { keys: part })) || {}).values || null; }catch(e){ vals = null; }
      part.forEach((k) => out.push(vals && vals[k] != null ? vals[k] : null));
    }
    return out;
  }
};

// 📚 the day's steps done, as the trainee's card shows them (dayProgress[day].modules)
function stepsLine(d, t){
  if(!d || !Array.isArray(d.modules) || !d.modules.length) return "";
  const dp = ((t || {}).dayProgress || {})[d.day] || ((t || {}).dayProgress || {})[String(d.day)] || {};
  const ms = d.modules.filter((m) => m.kind !== "video" && m.kind !== "videos"), done = ms.filter((m) => dp.modules && dp.modules[m.id]).length;
  return `📚 Steps ${dp.done ? ms.length : done} / ${ms.length}`;
}
// CSScore's card, in the standard's shape
function compute(rec, extra){
  const id = rec.id, t = asObj((extra || {})["trainee:" + id]) || rec, prog = asObj((extra || {})["progress:" + id]) || {};
  const s = CSScore.compute(t, prog);
  return {
    days: s.days.map((x, i) => ({ n: x.day, score: x.score, result: x.result, remark: x.remark, progress: stepsLine(COURSE().days[i], t),
      pieces: CSScore.rowsOf(COURSE().days[i], t, prog).map((p) => ({ name: p.name, sub: p.sub, score: p.score, why: p.why, great: p.great, wrong: p.wrong, better: p.better })) })),
    overall: s.average, result: s.result
  };
}

window.CSScoreSetup = { compute };
LSHScorecard.setup({
  course: COURSE().title,
  pass: CSScore.PASS,
  days: () => COURSE().days.map((d) => ({ n: d.day, title: d.title })),
  keys: (id) => ["progress:" + id],
  compute,
  list: (prefix) => SRC.list(prefix),
  getMany: (keys) => SRC.getMany(keys),
  // the signed-in trainee's own records, as this page holds them (their latest work, saved or about to be)
  me: () => { const S = window.state; return S && S.trainee ? { rec: Object.assign({ id: S.traineeId }, S.trainee), extra: { ["trainee:" + S.traineeId]: S.trainee, ["progress:" + S.traineeId]: S.progress || {} } } : null; },
  redraw: () => window.render()
});
})();
