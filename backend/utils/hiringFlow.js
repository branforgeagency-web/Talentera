// Shared helpers for the batch hiring flow (routes/hiring.js).
const crypto = require("crypto");
const mongoose = require("mongoose");
const { candidateCode } = require("./ids");
const Notification = require("../models/Notification");
const { sendTransactionalEmail, wrapEmailTemplate } = require("./email");
const logger = require("./logger");

// Pipeline stage -> Application.status kept in sync so the older Applicants / candidate views still work.
const STAGE_TO_STATUS = {
  applied: "applied",
  exam: "shortlisted",
  technical: "interviewing",
  hr: "interviewing",
  custom: "interviewing",
  approval: "interviewing",
  offered: "hired",
  hold: "on_hold",
  rejected: "rejected",
};

const STAGES = ["applied", "exam", "technical", "hr", "custom", "approval", "offered", "hold", "rejected"];

function ensureHiring(app) {
  if (!app.hiring || typeof app.hiring !== "object") app.hiring = {};
  if (!app.hiring.stage) app.hiring.stage = "applied";
  if (!Array.isArray(app.hiring.audit)) app.hiring.audit = [];
  return app.hiring;
}

const ROUND_ORDER = ["exam", "technical", "hr"];
const CR = require("./customRounds");
const roundOn = (setup, r) => {
  if (CR.isCustomKey(r)) {
    const def = CR.findRound(setup, r);
    return !!def && def.enabled !== false && !(setup.workflow && setup.workflow[r] === false);
  }
  return !setup || !setup.workflow || setup.workflow[r] !== false;
};
/** First enabled round after `from` (null = before the first round); "approval" when none are left. */
/** The rounds in the order this company runs them: the assessment first, then technical/HR in the admin's chosen order. */
/** Every order the admin may choose for the three built-in stages. The first two are the original "technical, then HR" / "HR, then technical" (assessment first). */
const ORDERS = {
  technical_first: ["exam", "technical", "hr"],
  hr_first: ["exam", "hr", "technical"],
  tech_exam_hr: ["technical", "exam", "hr"],
  tech_hr_exam: ["technical", "hr", "exam"],
  hr_exam_tech: ["hr", "exam", "technical"],
  hr_tech_exam: ["hr", "technical", "exam"],
};
const ORDER_KEYS = Object.keys(ORDERS);
const orderKeyOf = (seq) => ORDER_KEYS.find((k) => ORDERS[k].join() === seq.join()) || "technical_first";
const roundSequence = (setup) => {
  const base = ORDERS[setup && setup.roundOrder] || ROUND_ORDER;
  const extra = CR.roundsOf(setup);
  if (!extra.length) return base;
  // each extra round runs right after the built-in round it is attached to (several on one round keep their saved order)
  return base.flatMap((r) => [r, ...extra.filter((c) => c.after === r).map((c) => CR.keyFor(c.id))]);
};
function nextRound(setup, from) {
  const seq = roundSequence(setup);
  if (from && seq.indexOf(from) === -1) return "approval"; // a round that was removed while a candidate was in it
  const start = from ? seq.indexOf(from) + 1 : 0;
  return seq.slice(start).find((r) => roundOn(setup, r)) || "approval";
}

const JOB_KEYS = ["workflow", "roundOrder", "examCutoffPct", "technicalCutoffPct", "hrCutoffPct", "technicalDurationMin", "hrDurationMin", "technicalMaxMarks", "hrMaxMarks", "assessmentType"];
/** The setup that applies to one job opening: the company-wide values with that job's overrides on top. */
function forJob(setup, jobId) {
  const s = (setup && typeof setup.toObject === "function" ? setup.toObject() : setup) || {};
  const o = (jobId && s.jobConfigs && s.jobConfigs[jobId]) || null;
  const out = {};
  JOB_KEYS.forEach((k) => { if (s[k] !== undefined) out[k] = s[k]; });
  if (s.mandatory && typeof s.mandatory === "object") out.mandatory = s.mandatory; // company-wide: a mandatory stage can't be switched off for a job
  if (Array.isArray(s.customRounds)) out.customRounds = s.customRounds; // company-wide; a job can only switch one off via workflow["custom:<id>"]
  if (!o) return out;
  JOB_KEYS.forEach((k) => { if (o[k] !== undefined && o[k] !== null && k !== "workflow") out[k] = o[k]; });
  if (o.workflow) out.workflow = { ...(out.workflow || {}), ...o.workflow };
  return out;
}

function setStage(app, stage) {
  const h = ensureHiring(app);
  h.stage = stage;
  h.stageAt = new Date().toISOString(); // when the candidate entered this stage (the stuck-candidate reminder reads it)
  if (STAGE_TO_STATUS[stage]) app.status = STAGE_TO_STATUS[stage];
  app.markModified("hiring");
}

function audit(app, by, action, detail = "") {
  const h = ensureHiring(app);
  h.audit.push({ at: new Date().toISOString(), by: by || "System", action, detail: String(detail || "").slice(0, 400) });
  app.markModified("hiring");
}

function randomToken(bytes = 8) {
  return crypto.randomBytes(bytes).toString("hex");
}

// No third-party meeting site is used by default: the company supplies the link (Setup / HR booking).
// Set ALLOW_AUTO_MEET_LINKS=true only if free auto-generated Jitsi rooms are wanted again.
function buildMeetingLink(app) {
  if (process.env.ALLOW_AUTO_MEET_LINKS !== "true") return "";
  return `https://meet.jit.si/Talentera-${String(app._id).slice(-8)}-${randomToken(3)}`;
}

function candidateText(candidate) {
  const c = candidate || {};
  return [
    c.stage2?.specialty, c.stage2?.domain, c.stage2?.courseName, c.stage1?.currentRole,
    c.rcmDomainSelection?.primaryDomain, (c.rcmDomainSelection?.secondaryDomains || []).join(" "),
    c.stage3?.certName, c.stage3?.certCode,
  ].filter(Boolean).join(" ").toLowerCase();
}

function candidateCity(candidate) {
  return String(candidate?.stage1?.city || candidate?.stage1?.currentCity || "").toLowerCase();
}

// Pick a specialty panel: keyword match first (least loaded wins), otherwise the floater / least loaded panel.
function pickPanel(candidate, panels, load) {
  if (!panels || panels.length === 0) return null;
  const text = candidateText(candidate);
  const kw = (p) => String(`${p.keywords || ""},${p.specialty || ""}`).toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  const matches = panels.filter((p) => !p.isFloater && kw(p).some((k) => text.includes(k)));
  const pool = matches.length > 0 ? matches : (panels.filter((p) => p.isFloater).length ? panels.filter((p) => p.isFloater) : panels);
  return pool.slice().sort((a, b) => (load[String(a._id)] || 0) - (load[String(b._id)] || 0))[0];
}

function pickHr(candidate, hrs, load) {
  if (!hrs || hrs.length === 0) return null;
  const text = candidateText(candidate);
  const city = candidateCity(candidate);
  const score = (h) => {
    let s = 0;
    if (city && h.city && city.includes(String(h.city).toLowerCase())) s += 2;
    if (h.specialty && String(h.specialty).toLowerCase().split(",").some((k) => k.trim() && text.includes(k.trim()))) s += 1;
    return s;
  };
  const best = Math.max(...hrs.map(score));
  const pool = hrs.filter((h) => score(h) === best);
  return pool.slice().sort((a, b) => (load[String(a._id)] || 0) - (load[String(b._id)] || 0))[0];
}

function pct(n, d) {
  return d > 0 ? Math.round((n / d) * 100) : 0;
}

// Composite for ranking at management approval: exam 40% + technical 40% + verified Talentera score 20%.
function compositeScore(app, talenteraScore = 0) {
  const h = app.hiring || {};
  const exam = Number(h.exam?.score);
  const tech = Number(h.technical?.avgScore);
  const parts = [];
  if (Number.isFinite(exam)) parts.push([exam, 0.4]);
  if (Number.isFinite(tech)) parts.push([tech, 0.4]);
  parts.push([Number(talenteraScore) || 0, 0.2]);
  const w = parts.reduce((s, p) => s + p[1], 0);
  return Math.round(parts.reduce((s, p) => s + p[0] * p[1], 0) / w);
}

// In-app notification + (best-effort) email to a candidate.
async function notifyCandidate(app, { title, message, type = "hiring_update", companyName = "", email, name, emailHtml, steps, signs } ) {
  try {
    await Notification.create({
      recipientType: "candidate",
      recipientId: String(app.candidateId?._id || app.candidateId),
      title,
      message,
      type,
      meta: { source: "company", companyName, applicationId: String(app._id), actionType: "hiring", actionLabel: "Open Hiring Rounds" },
    });
  } catch (err) {
    logger.warn(`Hiring notification failed: ${err.message}`);
  }
  if (email) {
    // taken now, because the application may move on while the company and job details are being read
    const h = app.hiring || {};
    const snapshot = { stage: h.stage, roundName: h.custom && h.custom.name, code: candidateCode(app.candidateId?._id || app.candidateId), on: formatIst(new Date(), { dateStyle: "medium" }) };
    sendHiringEmail(app, { title, message, companyName, email, name, emailHtml, steps, signs, snapshot }).catch((err) => logger.warn(`Hiring email failed for ${email}: ${err.message}`));
  }
}

/** emailHtml: a ready body, or a function that builds it from { companyInfo, role }. signs: the body already ends with its own sign-off. */
async function sendHiringEmail(app, { title, message, companyName, email, name, emailHtml, steps, signs, snapshot }) {
  const HE = require("./hiringEmail");
  const ctx = mongoose.connection.readyState === 1 ? await HE.hiringContext(app) : {};
  const co = companyName && companyName !== "employer" ? companyName : (ctx.company && ctx.company.companyName) || "";
  const body = typeof emailHtml === "function" ? emailHtml(ctx) : emailHtml || HE.updateBody({ name, message, companyName: co, role: ctx.role, snapshot, steps });
  return sendTransactionalEmail({
    to: email,
    toName: name || "there",
    subject: title,
    html: wrapEmailTemplate(escapeHtml(title), body, {
      cta: { label: "Open Hiring Rounds", url: `${require("./appUrl").appUrl()}/login` },
      preheader: message,
      signoffHtml: signs ? false : HE.companySignoff(co, ctx.company),
      footerNote: `You are receiving this email because you applied${co ? ` to ${escapeHtml(co)}` : ""} through Talentera. This is an automated message, so please do not reply to it.`,
    }),
  });
}

// Run `fn` over items with a small concurrency limit (offers fire "in parallel" without flooding Mongo / Brevo).
async function runParallel(items, fn, limit = 10) {
  const results = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try { results[idx] = await fn(items[idx], idx); } catch (err) { results[idx] = { error: err.message }; }
    }
  });
  await Promise.all(workers);
  return results;
}

function gradeExam(questions, answers) {
  const total = questions.length;
  let correct = 0;
  const topics = {};
  questions.forEach((q, i) => {
    const t = q.topic || "General";
    topics[t] = topics[t] || { topic: t, correct: 0, total: 0 };
    topics[t].total += 1;
    if (Number(answers?.[i]) === Number(q.correct)) {
      correct += 1;
      topics[t].correct += 1;
    }
  });
  return { total, correct, score: pct(correct, total), topicBreakdown: Object.values(topics) };
}

function resolveRejectionReason(app) {
  if (!app) return "";
  const explicit = String(app.rejectionReason || "").trim();
  if (explicit) return explicit;
  const h = app.hiring || {};
  const rejReason = String(h.rejection?.reason || "").trim();
  if (rejReason) {
    if (h.rejection?.round === "exam" && !/^Assessment Failed/i.test(rejReason)) {
      return `Assessment Failed (${rejReason})`;
    }
    return rejReason;
  }
  const ex = h.exam;
  if (ex && ex.score != null && ex.cutoffPct && Number(ex.score) < Number(ex.cutoffPct)) {
    return `Assessment Failed (${ex.score}% scored, cutoff ${ex.cutoffPct}%)`;
  }
  return (
    String(h.hr?.decisionReason || "").trim() ||
    String(h.technical?.decisionReason || "").trim() ||
    String((h.approval?.decision === "reject" && h.approval?.reason) || "").trim() ||
    ""
  );
}

function escapeHtml(val) {
  return String(val == null ? "" : val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildExamInviteEmail({ candidateName, companyName, examTitle, durationMin, cutoffPct, deadlineText, external = false, isRetake = false, roleTitle = "", detailsHtml = "" }) {
  const K = require("./emailKit");
  const co = companyName || "the employer";
  const examName = examTitle || "Assessment";
  const forRole = roleTitle ? ` for the ${roleTitle} role` : "";
  const title = isRetake ? `Assessment retake approved - ${co}` : `You are shortlisted for the assessment - ${co}`;

  const intro = isRetake
    ? `<strong>${escapeHtml(co)}</strong> has approved your request to retake the assessment${escapeHtml(forRole)}. Please read the details below before you start.`
    : `<strong>Congratulations!</strong> <strong>${escapeHtml(co)}</strong> has shortlisted you${escapeHtml(forRole)}. The next step is the assessment round. Please read the details below before you start.`;
  const table = K.details("Assessment details", [
    ["Assessment", examName], ["Position", roleTitle], ["Duration", durationMin ? `${Number(durationMin)} minutes` : ""],
    ["Pass mark", !external && cutoffPct ? `${Number(cutoffPct)}%` : ""], ["Complete before", deadlineText ? `${deadlineText} (IST)` : ""],
    ["Where", external ? `${co} will share how to take it` : "Hiring Rounds in your Talentera dashboard"],
  ]);
  const rules = external
    ? [`<strong>${escapeHtml(co)}</strong> will send you the link or instructions to take this assessment.`, "Use a laptop or desktop in a quiet place with a stable internet connection.", "Your result will appear under <strong>Hiring Rounds</strong>."]
    : ["Use a <strong>laptop or desktop</strong> with a stable internet connection, not a mobile phone.", "Keep your <strong>camera and microphone on</strong> for the whole assessment. Access is needed before the timer starts.",
      "Sit alone in a quiet, well-lit place. Keep your phone away.", "Do not switch tabs, leave full screen, or copy and paste. These are recorded and shared with the company.", "Complete it in one sitting. The timer does not stop once you start."];
  const message = external
    ? `${isRetake ? `Your retake request for "${examName}" with ${co} has been approved` : `Congratulations! You have been shortlisted by ${co}${forRole}. Your assessment is "${examName}"`}${deadlineText ? ` (complete before ${deadlineText})` : ""}. ${co} will share how to take the assessment, and your result will appear here.`
    : `${isRetake ? `Your retake for "${examName}" with ${co} is ready` : `Congratulations! You have been shortlisted by ${co}${forRole}. Your assessment is "${examName}"`} (${durationMin} min, deadline ${deadlineText}). Use a laptop/desktop, keep your camera on, and ensure a quiet, noise-free space. Click here to get ready for the assessment.`;
  return { title, message, emailHtml: `${K.hello(candidateName)}${K.para(intro)}${table}${K.steps("Important instructions", rules, { ordered: false })}${detailsHtml}${K.para("We wish you all the best.")}` };
}

function formatIst(value, opts = { dateStyle: "full", timeStyle: "short" }) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...opts });
}

module.exports = {
  STAGES, STAGE_TO_STATUS, ensureHiring, setStage, audit, randomToken, buildMeetingLink,
  pickPanel, pickHr, nextRound, roundSequence, ORDERS, ORDER_KEYS, orderKeyOf, forJob, JOB_KEYS, roundOn, compositeScore, notifyCandidate, runParallel, gradeExam, pct, candidateText, resolveRejectionReason, buildExamInviteEmail, formatIst,
};
