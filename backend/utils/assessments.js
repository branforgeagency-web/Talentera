/** Assessment configuration, results and retake rules for the company's Assessments & Evaluations section. */
const TYPES = ["technical", "communication", "ai_video"];
const TYPE_LABEL = { technical: "Technical", communication: "Communication", ai_video: "AI / Video" };

const clean = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);

/** Validates create/edit input. Returns { ok, message, data } - data only holds the fields that were given. */
function validateAssessment(body, { requireQuestions = false } = {}) {
  const b = body || {};
  const data = {};
  if (b.title !== undefined) { data.title = clean(b.title, 120); if (data.title.length < 3) return { ok: false, message: "Give the assessment a name (at least 3 characters)." }; }
  if (b.type !== undefined) { if (!TYPES.includes(b.type)) return { ok: false, message: "Choose Technical, Communication or AI / Video." }; data.type = b.type; }
  if (b.description !== undefined) data.description = clean(b.description, 500);
  const num = (v, lo, hi, what) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : { err: `${what} must be between ${lo} and ${hi}.` }; };
  for (const [k, lo, hi, what] of [["durationMin", 5, 240, "Duration (minutes)"], ["cutoffPct", 1, 100, "Passing score (%)"], ["maxMarks", 1, 1000, "Maximum marks"]]) {
    if (b[k] === undefined || b[k] === "") continue;
    const n = num(b[k], lo, hi, what);
    if (typeof n === "object") return { ok: false, message: n.err };
    data[k] = Math.round(n);
  }
  if (b.active !== undefined) data.active = !!b.active;
  if (b.retakePolicy !== undefined) {
    const rp = b.retakePolicy || {};
    const max = Number(rp.maxAttempts);
    if (rp.maxAttempts !== undefined && !(Number.isInteger(max) && max >= 1 && max <= 5)) return { ok: false, message: "Total attempts allowed must be between 1 and 5." };
    data.retakePolicy = { allowed: rp.allowed !== false, maxAttempts: Number.isInteger(max) ? max : 2 };
  }
  if (b.questions !== undefined) {
    if (!Array.isArray(b.questions)) return { ok: false, message: "Questions must be a list." };
    if (b.questions.length > 200) return { ok: false, message: "An assessment can have at most 200 questions." };
    const qs = [];
    for (let i = 0; i < b.questions.length; i += 1) {
      const q = b.questions[i] || {};
      const question = clean(q.question, 500);
      const options = (Array.isArray(q.options) ? q.options : []).map((o) => clean(o, 200)).filter(Boolean);
      const correct = Number(q.correct);
      if (question.length < 5) return { ok: false, message: `Question ${i + 1}: write the question.` };
      if (options.length < 2 || options.length > 6) return { ok: false, message: `Question ${i + 1}: give 2 to 6 answer options.` };
      if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) return { ok: false, message: `Question ${i + 1}: mark the correct answer.` };
      qs.push({ topic: clean(q.topic, 80) || "General", question, options, correct });
    }
    if (requireQuestions && qs.length === 0) return { ok: false, message: "Add at least one question." };
    data.questions = qs;
  }
  return { ok: true, data };
}

/** Evaluation status as the admin sees it. */
function evaluationStatus(e) {
  if (!e) return "Not allocated";
  if (!e.completedAt) return e.startedAt ? "In progress" : "Not submitted";
  return e.evaluatedAt ? "Evaluated" : "Pending evaluation";
}

function resultRow(app, examMeta = {}) {
  const h = app.hiring || {}, e = h.exam;
  if (!e) return null;
  const c = (app.candidateId && typeof app.candidateId === "object") ? app.candidateId : {};
  const name = (c.stage1 && String(c.stage1.fullName || "").trim()) || String(c.email || "").split("@")[0] || "Candidate";
  const done = !!e.completedAt;
  const maxMarks = Number(examMeta.maxMarks) || 100;
  return {
    applicationId: String(app._id), candidate: name, candidateId: c._id ? String(c._id) : "", assessment: e.title || examMeta.title || "", examId: e.examId || "", type: examMeta.type || "technical",
    score: done && e.score != null ? Math.round((Number(e.score) / 100) * maxMarks * 10) / 10 : null, maxMarks,
    percentage: done && e.score != null ? e.score : null, cutoffPct: e.cutoffPct ?? null,
    result: done ? (e.passed ? "Passed" : "Failed") : "Pending", completedAt: e.completedAt || null,
    attempts: Number(e.attempt) || 1, evaluation: evaluationStatus(e), retake: e.retakeRequest ? e.retakeRequest.status : "",
    expiresAt: e.expiresAt || null, startedAt: e.startedAt || null,
    evaluatedAt: e.evaluatedAt || null, evaluatedBy: e.evaluatedBy || "", remarks: e.evaluationRemarks || "",
  };
}

/** Can the candidate ask for another attempt? */
function canRequestRetake(examDoc, e) {
  if (!e || !e.completedAt) return { ok: false, message: "Finish the assessment before asking for a retake." };
  if (e.passed) return { ok: false, message: "You passed this assessment, so a retake is not needed." };
  if (e.retakeRequest && e.retakeRequest.status === "pending") return { ok: false, message: "Your retake request is already waiting for the employer." };
  const policy = (examDoc && examDoc.retakePolicy) || { allowed: true, maxAttempts: 2 };
  if (policy.allowed === false) return { ok: false, message: "This assessment does not allow retakes." };
  const used = Number(e.attempt) || 1;
  if (used >= (Number(policy.maxAttempts) || 2)) return { ok: false, message: `You have used all ${policy.maxAttempts || 2} attempts for this assessment.` };
  return { ok: true };
}

/** Starts attempt N+1: the finished attempt moves to history and the exam record is reset for the candidate. */
function resetForRetake(h, examDoc, expiresAtIso, now = new Date()) {
  const prev = h.exam || {};
  h.examHistory = [...(h.examHistory || []), { attempt: Number(prev.attempt) || 1, score: prev.score ?? null, passed: !!prev.passed, completedAt: prev.completedAt || null, title: prev.title || "" }];
  h.exam = {
    examId: String(examDoc._id), title: examDoc.title, source: examDoc.source === "library" ? "talentera" : examDoc.source,
    status: "allocated", allocatedAt: now.toISOString(), expiresAt: expiresAtIso, durationMin: examDoc.durationMin, cutoffPct: examDoc.cutoffPct,
    attempt: (Number(prev.attempt) || 1) + 1,
    retakeRequest: { ...(prev.retakeRequest || {}), status: "approved", decidedAt: now.toISOString() },
  };
  return h.exam;
}

/** Assessments the candidate does NOT take on Talentera (communication / AI-video / external / on-site): an evaluator scores them. */
const panelScorable = (e) => !!e && (e.source === "manual" || String(e.source || "").startsWith("integration"));

/** A panel member with the "Assessment" responsibility evaluates assessment results (reviews and signs them off). */
const isAssessmentEvaluator = (user) => !!user && user.role === "panel_member" && /assess/i.test(String(user.responsibility || ""));

module.exports = { panelScorable, isAssessmentEvaluator, TYPES, TYPE_LABEL, validateAssessment, evaluationStatus, resultRow, canRequestRetake, resetForRetake };
