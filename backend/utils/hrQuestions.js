/**
 * HR round question bank. The recruiter ticks the questions they want to ask (and may add their own),
 * but the HR round is meant to stay short: at most MAX_QUESTIONS in total (4-5 recommended).
 */
const MAX_QUESTIONS = 5;
const MIN_RECOMMENDED = 4;
const MAX_CUSTOM_LEN = 300;

const HR_QUESTION_BANK = [
  { id: "q1", text: "Tell me about yourself." },
  { id: "q2", text: "Why are you looking for a job change?" },
  { id: "q3", text: "Why do you want to join our company?" },
  { id: "q4", text: "What are your strengths and weaknesses?" },
  { id: "q5", text: "Why should we hire you?" },
  { id: "q6", text: "How do you handle pressure and deadlines?" },
  { id: "q7", text: "How do you handle criticism or feedback?" },
  { id: "q8", text: "Are you willing to work night shifts and rotational shifts?" },
  { id: "q9", text: "Are you comfortable working from the office?" },
  { id: "q10", text: "How soon can you join?" },
];

/** Validate and normalise a selection. Returns { ok, list, message }. */
function buildQuestionList(selectedIds, customTexts) {
  const bank = new Map(HR_QUESTION_BANK.map((q) => [q.id, q]));
  const ids = [...new Set((Array.isArray(selectedIds) ? selectedIds : []).map(String))].filter((id) => bank.has(id));
  const custom = (Array.isArray(customTexts) ? customTexts : [])
    .map((t) => String(t || "").trim().slice(0, MAX_CUSTOM_LEN))
    .filter(Boolean);
  const total = ids.length + custom.length;
  if (total < 1) return { ok: false, message: "Select at least one question for the HR interview." };
  if (total > MAX_QUESTIONS) return { ok: false, message: `Keep the HR round to ${MAX_QUESTIONS} important questions at most (you selected ${total}).` };
  const list = [
    ...ids.map((id) => ({ id, text: bank.get(id).text, custom: false })),
    ...custom.map((text, i) => ({ id: `c${i + 1}`, text, custom: true })),
  ];
  return { ok: true, list };
}


// ---- Standardized HR round (Talentera-configured). Five mandatory categories + one optional manual question. ----
const MARK_MAX = 10;
const HR_CATEGORIES = [
  { id: "salary", title: "Salary discussion", prompt: "Discuss current CTC, expected CTC and the CTC you can offer.", fields: ["currentCtc", "expectedCtc", "offeredCtc"],
    guide: "0-3 expectation far above budget / unwilling to negotiate; 4-6 some gap, negotiable; 7-10 aligned with the offer band." },
  { id: "relocation", title: "Relocation flexibility", prompt: "Is the candidate willing to relocate / work from the company location?", fields: ["relocation"], options: ["yes", "conditional", "no"],
    guide: "0-3 not open to relocation; 4-6 open with conditions; 7-10 fully flexible." },
  { id: "shift", title: "Shift preferences", prompt: "Day, rotational or night shifts - what can the candidate do?", fields: ["shift"], options: ["day", "rotational", "night", "any"],
    guide: "0-3 cannot meet the shift need; 4-6 partly; 7-10 comfortable with the required shifts." },
  { id: "notice", title: "Joining availability / notice period", prompt: "How soon can the candidate join? Is the notice period buyout / negotiable?", fields: ["noticeDays"],
    guide: "0-3 more than 90 days, not negotiable; 4-6 31-90 days; 7-10 within 30 days / immediate." },
  { id: "fit", title: "Communication and role fit", prompt: "Clarity of communication, motivation for the role, attitude and long-term fit.", fields: [],
    guide: "0-3 poor; 4-6 average; 7-10 strong communication and clear fit." },
];
const DEFAULT_HR_CUTOFF = 60;

/** Validate the HR form. Returns { ok, message, data }. data = { categories, manual, total, outOf, pct } */
function scoreHrAssessment(body, manualQuestion) {
  const src = (body && body.categories) || {};
  const categories = {};
  let total = 0, count = 0;
  for (const c of HR_CATEGORIES) {
    const r = src[c.id] || {};
    const score = r.score === "" || r.score === undefined || r.score === null ? NaN : Number(r.score);
    if (!Number.isFinite(score) || score < 0 || score > MARK_MAX) return { ok: false, message: `Give marks (0-${MARK_MAX}) for "${c.title}".` };
    const rec = { score: Math.round(score * 10) / 10, remarks: String(r.remarks || "").trim().slice(0, 500) };
    const money = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
    if (c.id === "salary") {
      for (const f of c.fields) { const n = money(r[f]); if (n !== null && (!Number.isFinite(n) || n < 0)) return { ok: false, message: "CTC values must be positive numbers (LPA)." }; rec[f] = n; }
    } else if (c.id === "notice") {
      const n = money(r.noticeDays);
      if (n === null || !Number.isFinite(n) || n < 0 || n > 365) return { ok: false, message: "Enter the notice period / joining availability in days (0 for immediate)." };
      rec.noticeDays = Math.round(n);
    } else if (c.options) {
      const v = String(r[c.fields[0]] || "");
      if (!c.options.includes(v)) return { ok: false, message: `Choose an answer for "${c.title}".` };
      rec[c.fields[0]] = v;
    }
    categories[c.id] = rec; total += rec.score; count += 1;
  }
  let manual = null;
  const mText = String(manualQuestion || "").trim();
  if (mText) {
    const m = (body && body.manual) || {};
    const score = m.score === "" || m.score === undefined || m.score === null ? NaN : Number(m.score);
    if (!Number.isFinite(score) || score < 0 || score > MARK_MAX) return { ok: false, message: `Give marks (0-${MARK_MAX}) for the manual question.` };
    manual = { question: mText, score: Math.round(score * 10) / 10, remarks: String(m.remarks || "").trim().slice(0, 500) };
    total += manual.score; count += 1;
  }
  const outOf = count * MARK_MAX;
  return { ok: true, data: { categories, manual, total: Math.round(total * 10) / 10, outOf, pct: Math.round((total / outOf) * 1000) / 10 } };
}

/** Auto-flags raised from the structured answers. */
function hrFlags(cat) {
  const f = [];
  const s = cat.salary || {};
  if (s.currentCtc && s.expectedCtc && s.expectedCtc > s.currentCtc * 1.5) f.push("Expected CTC is more than 50% above current");
  if (s.offeredCtc && s.expectedCtc && s.offeredCtc < s.expectedCtc * 0.85) f.push("Offer is more than 15% below expectation");
  if (cat.relocation?.relocation === "no") f.push("Not open to relocation");
  if (cat.shift?.shift === "day") f.push("Prefers day shift only");
  if (cat.notice?.noticeDays > 60) f.push(`Long notice period (${cat.notice.noticeDays} days)`);
  return f;
}

module.exports = { HR_QUESTION_BANK, MAX_QUESTIONS, MIN_RECOMMENDED, buildQuestionList, HR_CATEGORIES, MARK_MAX, DEFAULT_HR_CUTOFF, scoreHrAssessment, hrFlags };
