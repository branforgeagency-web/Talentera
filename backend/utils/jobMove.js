// Moving a shortlisted candidate from one job opening to another (for example AR Caller -> ED Medical Coder).
// Allowed only until the first interview: once an interviewer or the candidate has attended any round, the job is fixed.
const { timesOf } = require("./interviewTimes");

const some = (o) => Boolean(o && Object.keys(o).length);

/** Has any interview round (Technical, HR or extra) been attended, started, scored or decided? The assessment is not an interview. */
function interviewAttempted(hiring) {
  const h = hiring || {};
  const touched = (r) => Boolean(r && (r.joinedAt || (r.interview && r.interview.joinedAt) || r.panelJoinedAt || r.checkedInAt || r.attendanceMarkedAt || r.interviewCompletedAt || r.completedAt || r.decision || r.assessment
    || some(r.panelStarts) || (r.scores || []).length || (r.panelAssessments || []).length || (r.panelScores || []).length));
  return touched(h.technical) || touched(h.hr) || touched(h.custom) || some(h.customDone) || (h.customRounds || []).length > 0 || (h.panelFeedback || []).length > 0 || timesOf(h).length > 0;
}

function assessmentRunning(exam, now = Date.now()) {
  if (!exam || !exam.startedAt || exam.completedAt) return false;
  return now < new Date(exam.startedAt).getTime() + ((Number(exam.durationMin) || 30) + 5) * 60000;
}

/** { ok, reason } - may this candidate be moved to another opening right now? */
function canChangeJob(app) {
  const h = (app && app.hiring) || {};
  const stage = h.stage || "applied";
  if (stage === "applied" && !h.selected && !["shortlisted", "interviewing"].includes(app && app.status)) return { ok: false, reason: "Shortlist this candidate first." };
  if (!["applied", "exam", "technical", "hr", "custom"].includes(stage)) return { ok: false, reason: "This candidate is no longer in an active round." };
  if (interviewAttempted(h)) return { ok: false, reason: "This candidate has already attempted an interview round." };
  if (assessmentRunning(h.exam)) return { ok: false, reason: "This candidate is taking the assessment right now." };
  return { ok: true, reason: "" };
}

const STOP = new Set(["medical", "the", "and", "for", "of", "senior", "junior", "sr", "jr", "trainee", "executive", "specialist", "talentera", "library", "assessment", "exam", "test", "round"]);
const stem = (w) => w.replace(/(ers|er|ing|or|s)$/, "") || w;
const words = (t) => [...new Set(String(t || "").toLowerCase().replace(/a\/r/g, "ar").split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).flatMap((w) => (w === "ar" ? ["ar", "receivable"] : [stem(w)])).map((w) => (w === "accounts" ? "account" : w)))];

/**
 * The assessment that fits an opening: the one already used for it, else the one whose name matches the role, else the company default.
 * Respects the assessment type set in the job's workflow. Returns { examId, why } (examId "" when nothing fits).
 */
function suggestExam({ title, exams, assessmentType = "", lastExamId = "", defaultExamId = "" }) {
  const pool = (exams || []).filter((x) => x.active !== false && (!assessmentType || (x.type || "technical") === assessmentType));
  const byId = (id) => id && pool.find((x) => String(x._id) === String(id));
  const last = byId(lastExamId);
  if (last) return { examId: String(last._id), why: "Already used for this opening" };
  const want = words(title);
  const best = pool.map((x) => ({ x, n: words(x.title).filter((w) => want.includes(w)).length })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n)[0];
  if (best) return { examId: String(best.x._id), why: "Matches the role title" };
  const def = byId(defaultExamId);
  if (def) return { examId: String(def._id), why: "Your default assessment" };
  return { examId: "", why: "" };
}

/** Clears everything that belonged to the old opening. The old assessment result stays in hiring.jobHistory and the audit trail. */
function resetForNewJob(app, { toJobId, fromTitle, toTitle, by, at = new Date().toISOString() }) {
  const h = app.hiring;
  const e = h.exam;
  h.jobHistory = [...(h.jobHistory || []), {
    fromJobId: app.jobId, fromTitle, toJobId, toTitle, by, at, fromStage: h.stage || "applied",
    exam: e ? { ...e, answers: undefined, pool: undefined, order: undefined } : null, // result, flags and recordings stay on record
  }];
  ["exam", "technical", "hr", "custom", "approval", "offerFlow", "adhocRounds"].forEach((k) => { delete h[k]; });
  h.selected = { at, by };
  app.jobId = toJobId;
  Object.assign(app, { interviewScheduledAt: null, interviewTimeText: "", interviewType: "", interviewMeetingLink: "", interviewConfirmed: false, interviewConfirmedAt: null, interviewOutcome: "", interviewOutcomeNote: "", interviewOutcomeAt: null, rescheduleCount: 0 });
}

module.exports = { interviewAttempted, assessmentRunning, canChangeJob, suggestExam, resetForNewJob };
