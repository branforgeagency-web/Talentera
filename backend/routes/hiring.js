// Batch hiring flow for companies (poster: "100 applicants -> 50 batch hires").
//   1 Applicants -> 2 Allocate exam -> 3 Auto-scored exam + cutoff gate -> 4 Technical round (panels)
//   -> 5 HR round -> 6 Management batch approval -> 7 Offers in parallel (+ audit trail)
// Three routers live here:
//   companyRouter   - mounted at /api/company/hiring           (company login)
//   candidateRouter - mounted at /api/candidate/hiring         (candidate login)
//   publicRouter    - mounted at /api/hiring-public            (integration key / check-in token)
const express = require("express");
const mongoose = require("mongoose");
const Application = require("../models/Application");
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const College = require("../models/College");
const Job = require("../models/Job");
const HiringExam = require("../models/HiringExam");
const Employee = require("../models/Employee");
const REF = require("../utils/referrals");
const ASM = require("../utils/assessments");
const HiringSetup = require("../models/HiringSetup");
const HiringOfferTemplate = require("../models/HiringOfferTemplate");
const OT = require("../utils/offerTemplate");
const { requireCompanyAuth, requireAuth } = require("../middleware/auth");
const { upload, handleUpload } = require("../middleware/upload");
const { calculateVerificationScore } = require("../utils/verificationScore");
const { DEFAULT_ASSESSMENT_DOMAINS } = require("../data/defaultAssessmentQuestions");
const H = require("../utils/hiringFlow");
const HRA = require("../utils/hrAllocation");
const Notification = require("../models/Notification");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const logger = require("../utils/logger");
const { eduUnlocked, eduDocsForCompany } = require("../utils/educationDocs");
const { routeCandidates } = require("../utils/panelRouting");
const CompanyReview = require("../models/CompanyReview");
const { canAdmin, pushInbox } = require("../utils/companyAccess");
const IT = require("../utils/interviewTimes");
const JM = require("../utils/jobMove");
const SD = require("../utils/shortlistDetails");
const { interviewEmailHtml } = require("../utils/interviewEmail");
const K = require("../utils/emailKit");
const { validateRelieving, applyRelievingToHistory, summarizeReviews } = require("../utils/employmentLinks");
const { buildOfferLetterHtml, buildOfferEmailHtml, makeLetterNo, validateJoiningDate, validateOfferProposal, offerExpired, day: formatOfferDay } = require("../utils/offerLetter");
const { HR_QUESTION_BANK, MAX_QUESTIONS, MIN_RECOMMENDED, buildQuestionList, HR_CATEGORIES, MARK_MAX, DEFAULT_HR_CUTOFF, scoreHrAssessment, hrFlags, manualsOf, MAX_MANUAL } = require("../utils/hrQuestions");

const h2link = (app) => (app.hiring && app.hiring.technical && app.hiring.technical.meetingLink) || "";
const IN_FLOW = ["exam", "technical", "hr", "custom", "approval", "offered", "hold", "rejected"];

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function setRejectedWithReason(app, round, reason, extra = {}) {
  const cleanReason = String(reason || "").trim() || "Not selected";
  H.setStage(app, "rejected");
  app.hiring.rejection = { at: new Date().toISOString(), round, reason: cleanReason, futurePool: true, ...extra };
  app.rejectionReason = cleanReason;
  if (app.referral && app.referral.employeeId && !["hired", "joined"].includes(app.referral.status)) {
    app.referral.status = "rejected";
    if (typeof app.markModified === "function") app.markModified("referral");
  }
}

async function getSetup(companyId) {
  let setup = await HiringSetup.findOne({ companyId });
  if (!setup) {
    setup = await HiringSetup.create({
      companyId,
      integrationKey: H.randomToken(16),
      panels: [{ name: "General Floater Panel", specialty: "General", keywords: "", isFloater: true, members: [] }],
    });
  } else if (!setup.integrationKey) {
    setup.integrationKey = H.randomToken(16);
    await setup.save();
  }
  return setup;
}

async function jobTitles(company, apps) {
  const titles = {};
  if (company?.jdPublished && company.jobId) titles[company.jobId] = company.stage9?.roletitle || "Untitled role";
  const ids = [...new Set(apps.map((a) => a.jobId).filter((id) => !titles[id]))];
  if (ids.length) {
    const jobs = await Job.find({ jobId: { $in: ids } }).select("jobId fields.roletitle").lean();
    jobs.forEach((j) => { titles[j.jobId] = j.fields?.roletitle || "Untitled role"; });
  }
  return titles;
}

function inferJobInterviewMode(rawMode, setup) {
  const arr = (Array.isArray(rawMode) ? rawMode : rawMode ? [rawMode] : [])
    .map((x) => String(x || "").trim().toLowerCase())
    .filter(Boolean);
  if (arr.length) {
    const hasOnline = arr.some((m) => /online|virtual|hybrid|remote|video/.test(m));
    const hasOffline = arr.some((m) => /offline|walk-?in|in[- ]?person/.test(m));
    if (hasOnline) return "virtual";
    if (hasOffline) return "offline";
  }
  return setup?.interviewMode === "offline" ? "offline" : "virtual";
}

async function jobInterviewModes(company, apps) {
  const modes = {};
  if (company?.jdPublished && company.jobId) modes[company.jobId] = company.stage9?.interviewmode || [];
  const ids = [...new Set((apps || []).map((a) => a.jobId).filter((id) => id && !modes[id]))];
  if (ids.length) {
    const jobs = await Job.find({ jobId: { $in: ids } }).select("jobId fields.interviewmode").lean();
    jobs.forEach((j) => { modes[j.jobId] = j.fields?.interviewmode || []; });
  }
  return modes;
}

const { candidateCode } = require("../utils/ids");
function candidateSummary(c) {
  const s1 = c.stage1 || {};
  const scoring = calculateVerificationScore(c.completedStages || [], c);
  return {
    id: c._id,
    code: candidateCode(c._id),
    name: s1.fullName || (c.email || "").split("@")[0],
    city: s1.city || "",
    experience: s1.experience || "",
    specialty: c.stage2?.specialty || c.rcmDomainSelection?.primaryDomain || s1.currentRole || "",
    domain: c.rcmDomainSelection?.primaryDomain || "",  // RCM department for the Hiring Flow department filter
    academyName: c.stage2?.academyName || "",
    batch: c.stage2?.batch || "",
    collegeId: c.collegeId ? String(c.collegeId) : "",
    talentScore: scoring.score,
    email: c.email || "",
  };
}

// An assessment the candidate never really took: the deadline passed without starting it, or the time ran
// out with not a single answer saved (older records were auto-graded 0% and rejected - shown as not attempted).
function examAttemptState(ex) {
  if (!ex || !ex.allocatedAt) return {};
  const noAnswers = !ex.answers || Object.keys(ex.answers).length === 0;
  const notAttempted = Boolean(ex.notAttempted) || Boolean(ex.completedAt && noAnswers && !Number(ex.correct) && !Number(ex.score) && (ex.source === "talentera" || ex.source === "library" || ex.source === "private"));
  const timeExpired = notAttempted || ex.status === "expired" || Boolean(!ex.startedAt && !ex.completedAt && ex.expiresAt && new Date(ex.expiresAt) < new Date());
  return { notAttempted, timeExpired };
}

// Never leak the candidate's answers / raw proctor payload to the company list.
function shapeApp(app, titles) {
  const h = app.hiring || {};
  const c = app.candidateId && app.candidateId._id ? app.candidateId : null;
  const cs = c ? candidateSummary(c) : { id: app.candidateId, name: "Candidate", city: "", experience: "", specialty: "", talentScore: 0, email: "" };
  let exam = h.exam ? { ...h.exam, ...examAttemptState(h.exam), answers: undefined, pool: undefined } : null;
  if (exam) {
    // If candidate was rejected in assessment or overall application is rejected
    if (app.status === "rejected" || h.stage === "rejected" || h.rejection?.round === "exam") {
      if (exam.score !== undefined && exam.cutoffPct) {
        exam.passed = exam.score >= Number(exam.cutoffPct);
      } else if (h.rejection?.round === "exam") {
        exam.passed = false;
      }
      if (!exam.completedAt && h.rejection?.at) {
        exam.completedAt = h.rejection.at;
      }
      if (!exam.status || exam.status === "pending") {
        exam.status = "completed";
      }
    }
  }
  return {
    id: app._id,
    jobId: app.jobId,
    jobTitle: titles[app.jobId] || "Untitled role",
    status: app.status,
    interviewOutcome: app.interviewOutcome || "",
    interviewOutcomeNote: app.interviewOutcomeNote || "",
    rescheduleCount: app.rescheduleCount || 0,
    stage: h.stage || "applied",
    selected: h.selected || null,
    appliedAt: app.createdAt,
    candidate: cs,
    exam,
    technical: h.technical || null,
    hr: h.hr || null,
    custom: h.custom || null,
    customDone: h.customDone || null,
    // the interviewers' own feedback, for the admin's final decision
    ...(["approval", "offered"].includes(h.stage) ? { panelFeedback: h.panelFeedback || [], customRounds: h.customRounds || [] } : {}),
    approval: h.approval || null,
    offerFlow: h.offerFlow || null,
    offer: h.offer || null,
    joining: h.joining || null,
    rejection: h.rejection || null,
    referral: REF.sanitizeReferralSummary(app.referral),
    composite: H.compositeScore(app, cs.talentScore),
    changeJob: JM.canChangeJob(app),
    interviewTimes: IT.timesOf(h),
  };
}

function funnelOf(apps) {
  const f = { applied: apps.length, examAllocated: 0, examTaken: 0, examPassed: 0, techCleared: 0, hrCleared: 0, approved: 0, offered: 0 };
  apps.forEach((a) => {
    const h = a.hiring || {};
    if (h.exam?.allocatedAt) f.examAllocated += 1;
    if (h.exam?.completedAt) f.examTaken += 1;
    if (h.exam?.passed) f.examPassed += 1;
    if (h.technical?.decision === "pass") f.techCleared += 1;
    if (h.hr?.decision === "hire") f.hrCleared += 1;
    if (h.approval?.decision === "approve") f.approved += 1;
    if (h.offer?.sentAt) f.offered += 1;
  });
  return f;
}

async function loadApps(companyId, { jobId, ids } = {}) {
  const q = { companyId };
  if (jobId) q.jobId = jobId;
  if (ids) q._id = { $in: ids };
  return Application.find(q).populate("candidateId").sort({ createdAt: -1 });
}

const examLive = (apps) => {
  const out = { completed: 0, inProgress: 0, notStarted: 0 };
  apps.forEach((a) => {
    const e = a.hiring?.exam;
    if (!e || !e.allocatedAt) return;
    if (e.completedAt) out.completed += 1;
    else if (e.startedAt) out.inProgress += 1;
    else out.notStarted += 1;
  });
  return out;
};

// ---------------------------------------------------------------------------
// Question-bank helpers
// ---------------------------------------------------------------------------
function libraryCatalog() {
  return DEFAULT_ASSESSMENT_DOMAINS.map((d) => ({
    key: d.domain,
    title: `${d.domain} - Talentera Library`,
    questionCount: d.sections.reduce((n, s) => n + s.questions.length, 0),
    topics: d.sections.map((s) => s.name),
  }));
}

// Fisher-Yates shuffle (returns a new array)
function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Per-attempt shuffle: the order of questions and of each question's options.
// answers coming back from the candidate are keyed by the shuffled positions.
function buildExamOrder(questions) {
  return shuffled(questions.map((_, i) => i)).map((q) => ({
    q,
    opts: shuffled((questions[q].options || []).map((_, i) => i)),
  }));
}

// Map answers given in shuffled positions back to the original question/option indexes.
function toOriginalAnswers(order, answers) {
  if (!Array.isArray(order) || !order.length) return answers || {};
  const out = {};
  Object.entries(answers || {}).forEach(([pos, opt]) => {
    const o = order[Number(pos)];
    if (!o) return;
    const oi = o.opts[Number(opt)];
    if (oi !== undefined) out[o.q] = oi;
  });
  return out;
}

function libraryQuestions(domain, count = 20) {
  const d = DEFAULT_ASSESSMENT_DOMAINS.find((x) => x.domain === domain);
  if (!d) return null;
  // Spread evenly across sections (random picks within each), then trim to `count`.
  const pools = d.sections.map((s) => shuffled(s.questions).map((q) => ({ topic: s.name, question: q.question, options: q.options, correct: q.correct })));
  const out = [];
  for (let i = 0; out.length < count && pools.some((p) => p[i]); i++) pools.forEach((p) => { if (p[i] && out.length < count) out.push(p[i]); });
  return out;
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", inQ = false;
  const s = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

// Expected columns: Question, Option A, Option B, Option C, Option D, Correct (A-D or 1-4), Topic (optional)
function questionsFromCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { error: "The file has no question rows." };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const find = (...names) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const iQ = find("question");
  const iOpts = ["a", "b", "c", "d"].map((l) => head.findIndex((h) => h === `option ${l}` || h === `opt ${l}` || h === l || h === `option${l}`));
  const iAns = find("correct", "answer");
  const iTopic = find("topic", "section", "category");
  if (iQ < 0 || iOpts.some((i) => i < 0) || iAns < 0) {
    return { error: "Columns needed: Question, Option A, Option B, Option C, Option D, Correct (A-D). Topic is optional." };
  }
  const questions = [];
  const problems = [];
  rows.slice(1).forEach((r, idx) => {
    const question = (r[iQ] || "").trim();
    const options = iOpts.map((i) => (r[i] || "").trim());
    const raw = String(r[iAns] || "").trim().toUpperCase();
    const correct = /^[A-D]$/.test(raw) ? raw.charCodeAt(0) - 65 : /^[1-4]$/.test(raw) ? Number(raw) - 1 : -1;
    if (!question || options.filter(Boolean).length < 2 || correct < 0 || !options[correct]) {
      problems.push(`Row ${idx + 2}`);
      return;
    }
    questions.push({ question, options, correct, topic: iTopic >= 0 && (r[iTopic] || "").trim() ? r[iTopic].trim() : "General" });
  });
  if (questions.length === 0) return { error: `No valid questions found (check rows: ${problems.slice(0, 5).join(", ")}).` };
  return { questions, skipped: problems.length };
}

// ---------------------------------------------------------------------------
// Shared "exam finished" logic (candidate submit, manual score, integration score)
// ---------------------------------------------------------------------------
const ROUND_LABEL = { technical: "Technical round", hr: "HR round", approval: "Final approval" };
const CRN = require("../utils/customRounds");
const { bgvGate } = require("../utils/bgv");
const { findRunnerUps, summary: runnerSummary } = require("../utils/runnerUps");
const { adminIds: hiringAdminIds } = require("../utils/hiringNotify");
const PW = require("../utils/panelWorkload");
const ASSESSMENT_TYPES = ["", "technical", "communication", "ai_video"];
const typeLabel = (t) => ({ technical: "Technical", communication: "Communication", ai_video: "AI / Video" }[t] || "Technical");
/** "Technical round" / "HR round" / the extra round's own name / "Final approval". */
const roundLabel = (r, setup) => ROUND_LABEL[r] || (CRN.isCustomKey(r) ? (CRN.findRound(setup, r)?.name || "Extra round") : r);
/** Short phrase for messages: "technical interview", "HR interview", "<name> round", "final approval". */
const roundWord = (r, setup) => (r === "technical" ? "technical interview" : r === "hr" ? "HR interview" : r === "approval" ? "final approval" : `${roundLabel(r, setup)} round`);

// Moves an application into a round and does the setup that round needs (HR owner pick for the HR round).
async function enterRound(app, stage, companyId) {
  if (CRN.isCustomKey(stage)) {
    const setup = await getSetup(companyId);
    const def = CRN.findRound(setup, stage);
    H.setStage(app, "custom");
    const h = H.ensureHiring(app);
    h.custom = {
      roundKey: stage, roundId: CRN.customId(stage), name: def?.name || "Extra round", description: def?.description || "",
      mode: def?.mode || "online", durationMin: def?.durationMin || 30, cutoffPct: def?.cutoffPct || 60, status: "pending",
      enteredAt: new Date().toISOString(),
    };
    H.audit(app, "System", "Extra round started", h.custom.name);
    app.markModified("hiring");
    return;
  }
  H.setStage(app, stage);
  if (stage === "technical") {
    const setup = await getSetup(companyId).catch(() => null);
    let rawMode = [];
    try {
      const [co, jobDoc] = await Promise.all([
        Company.findById(companyId).select("jobId jdPublished stage9").lean().catch(() => null),
        app.jobId ? Job.findOne({ jobId: app.jobId }).select("fields.interviewmode").lean().catch(() => null) : null,
      ]);
      rawMode = (jobDoc && jobDoc.fields && jobDoc.fields.interviewmode)
        || (co && co.jdPublished && String(co.jobId || "") === String(app.jobId || "") ? co.stage9?.interviewmode : [])
        || [];
    } catch (_) { rawMode = []; }
    const defaultMode = inferJobInterviewMode(rawMode, setup);
    const h = H.ensureHiring(app);
    h.technical = { ...(h.technical || {}), mode: (h.technical && h.technical.mode) || defaultMode };
  } else if (stage === "hr") {
    const setup = await getSetup(companyId);
    // Companies with HR executive logins match the candidate to one of them (auto / suggest-and-confirm / manual);
    // companies without any keep the older "HR round owners" list from Setup.
    const co = await Company.findById(companyId).select("companyName").lean().catch(() => null);
    const viaLogins = await HRA.allocateOnEntry(app, companyId, setup, co && co.companyName);
    let hr = null;
    if (!viaLogins) {
      const all = await Application.find({ companyId, "hiring.stage": "hr" }).select("hiring.hr.hrId");
      const load = {};
      all.forEach((a) => { const hid = a.hiring?.hr?.hrId; if (hid) load[hid] = (load[hid] || 0) + 1; });
      const cand = app.candidateId && app.candidateId._id ? app.candidateId : await Candidate.findById(app.candidateId);
      hr = H.pickHr(cand, setup.hrs, load);
    }
    const h = H.ensureHiring(app);
    if (!viaLogins) h.hr = { ...(h.hr || {}), hrId: hr ? String(hr._id) : (h.hr?.hrId || ""), hrName: hr ? hr.name : (h.hr?.hrName || ""), hrRole: hr ? hr.role : (h.hr?.hrRole || ""), status: "pending" };
    const defaultQs = manualsOf(setup.hrManualQuestions);
    if (defaultQs.length) h.hr.questions = { manual: defaultQs[0], manualList: defaultQs, categories: HR_CATEGORIES.map((c) => c.id), savedAt: new Date().toISOString() };
    if (hr) H.audit(app, "System", "HR assigned", hr.name);
  }
  app.markModified("hiring");
}

async function completeExam(app, { score, correct, total, topicBreakdown, source, by }) {
  const h = H.ensureHiring(app);
  const company = await Company.findById(app.companyId).select("companyName").lean();
  const companyName = company?.companyName || "the employer";
  const cutoff = Number(h.exam?.cutoffPct) || 65;
  h.exam = {
    ...h.exam,
    status: "completed",
    completedAt: new Date().toISOString(),
    score,
    correct: correct ?? null,
    total: total ?? null,
    topicBreakdown: topicBreakdown || [],
    source: source || h.exam?.source || "talentera",
    passed: score >= cutoff,
  };
  H.audit(app, by || "System", "Exam completed", `Score ${score}% (cutoff ${cutoff}%) - ${h.exam.passed ? "passed" : "below cutoff"}`);

  const cand = app.candidateId && app.candidateId._id ? app.candidateId : await Candidate.findById(app.candidateId).select("email stage1").lean();
  const email = cand?.email;
  const name = cand?.stage1?.fullName;
  const scoreHtml = ({ role } = {}) => `${K.hello(name)}${K.para(h.exam.passed
    ? `<strong>Congratulations!</strong> You have cleared the assessment for <strong>${K.esc(companyName)}</strong>.`
    : `Thank you for taking the assessment for <strong>${K.esc(companyName)}</strong>. Your score did not reach the pass mark this time, so we are not able to move your application forward for this opening.`)}${K.details("Your result", [
    ["Position", role && role.title], ["Assessment", h.exam.title], ["Your score", `${score}%`], ["Pass mark", `${cutoff}%`], ["Correct answers", total ? `${correct} of ${total}` : ""], ["Result", h.exam.passed ? "Cleared" : "Below the pass mark"],
  ])}${K.details("Score by topic", (topicBreakdown || []).map((t) => [t.topic, `${t.correct} of ${t.total}`]))}${K.steps(h.exam.passed ? "What happens next" : "What you can do next", h.exam.passed
    ? ["The company will confirm the details of your next round.", "You will get an email as soon as it is scheduled. Until then, no action is needed."]
    : ["Revise the topics with a low score. You can practise in the Learning section of your dashboard.", "Your profile stays active, and you can apply for other openings on Talentera."], { ordered: false })}`;

  if (h.exam.passed) {
    const nxt = H.nextRound(H.forJob(await getSetup(app.companyId), app.jobId), "exam");
    await enterRound(app, nxt, app.companyId);
    const setupAfterExam = await getSetup(app.companyId);
    H.audit(app, "System", "Auto-decision", `Passed Round 1 cutoff - moved to ${roundLabel(nxt, setupAfterExam)}`);
    await H.notifyCandidate(app, {
      title: `You cleared Round 1 at ${companyName}!`,
      message: `Your score was ${score}% (pass mark ${cutoff}%). The ${roundWord(nxt, setupAfterExam)} is next - we'll share the details soon.`,
      companyName, email, name, emailHtml: scoreHtml,
    });
  } else {
    setRejectedWithReason(app, "exam", `Assessment Failed (${score}% scored, cutoff ${cutoff}%)`);
    H.audit(app, "System", "Auto-decision", `Below cutoff - polite auto-reject, kept in future pool`);
    await H.notifyCandidate(app, {
      title: `Your ${companyName} assessment result`,
      message: `You scored ${score}% (pass mark ${cutoff}%). We are not able to move your application forward this time. We will keep your profile for future openings.`,
      companyName, email, name, emailHtml: scoreHtml,
    });
  }

  // Notify the company/recruiter in their company dashboard & email
  try {
    const candName = name || cand?.email || "Candidate";
    const job = app.jobId ? await Job.findOne({ jobId: app.jobId }).select("fields.roletitle").lean() : null;
    const roleTitle = job?.fields?.roletitle || "the role";
    const notifTitle = h.exam.passed
      ? `Assessment Cleared: ${candName} (${score}%)`
      : `Assessment Submitted: ${candName} (${score}%)`;
    const notifMsg = h.exam.passed
      ? `${candName} scored ${score}% (pass mark ${cutoff}%) on Round 1 assessment for ${roleTitle}. Passed and moved to Round 2 (Technical Interview). Verify results in Hiring Flow.`
      : `${candName} scored ${score}% on Round 1 assessment for ${roleTitle} (pass mark ${cutoff}%). Result recorded.`;

    await Notification.create({
      recipientType: "company",
      recipientId: String(app.companyId),
      title: notifTitle,
      message: notifMsg,
      type: "assessment_completed",
      category: "assessment",
      meta: {
        source: "candidate_assessment",
        applicationId: String(app._id),
        candidateId: String(cand?._id || app.candidateId),
        candidateName: candName,
        score,
        passed: h.exam.passed,
        jobId: app.jobId,
        actionUrl: "/companies/hiring?tab=exams",
      },
    });

    const companyUser = await Company.findById(app.companyId).select("email companyName").lean();
    if (companyUser?.email) {
      await sendTransactionalEmail({
        to: companyUser.email,
        toName: companyUser.companyName,
        subject: `Assessment result: ${candName} scored ${score}% (${h.exam.passed ? "cleared" : "below pass mark"})`,
        html: wrapEmailTemplate(h.exam.passed ? "A candidate has cleared the assessment" : "A candidate has completed the assessment",
          `${K.hello(companyUser.companyName, "Hiring Team")}${K.para(`<strong>${K.esc(candName)}</strong> has completed the assessment for <strong>${K.esc(roleTitle)}</strong>.`)}${K.details("Assessment result", [
            ["Candidate", candName], ["Position", roleTitle], ["Assessment", h.exam.title], ["Score", `${score}% (pass mark ${cutoff}%)`], ["Correct answers", total ? `${correct} of ${total}` : ""], ["Result", h.exam.passed ? "Cleared" : "Below the pass mark"],
          ])}${K.steps("What you can do next", h.exam.passed
            ? ["Check the answers and any exam warnings in <strong>Hiring</strong>.", "Allocate an interviewer for the next round."]
            : ["No action is needed. The candidate has been told the result politely.", "You can approve a retake if they ask for one."], { ordered: false })}`,
          { cta: { label: "Open Hiring", url: `${require("../utils/appUrl").appUrl()}/companies/hiring?tab=${h.exam.passed ? "technical" : "exams"}` }, preheader: `${candName} scored ${score}% for ${roleTitle}` }),
      }).catch((emailErr) => logger.warn(`Recruiter assessment email failed: ${emailErr.message}`));
    }
  } catch (notifErr) {
    logger.warn(`Could not notify recruiter of assessment completion: ${notifErr.message}`);
  }
  app.markModified("hiring");
  await app.save();
  return h.exam;
}

// ===========================================================================
// COMPANY ROUTER
// ===========================================================================
const companyRouter = express.Router();
const _isOid = (v) => /^[a-f0-9]{24}$/i.test(String(v || ""));
companyRouter.param("id", (req, res, next, v) => (_isOid(v) ? next() : res.status(404).json({ message: "Not found." })));
companyRouter.use(requireCompanyAuth);

// GET /overview?jobId=
const isHrLogin = (req) => !!(req.companyUser && req.companyUser.role === "hr_member");
const hrScope = (req, apps) => (isHrLogin(req) ? apps.filter((a) => String(a.hiring?.hr?.hrId || "") === String(req.companyUser._id)) : apps);

// An HR executive can only act on candidates allocated to them.
companyRouter.param("id", async (req, res, next, id) => {
  try {
    if (!isHrLogin(req)) return next();
    if (!/^[a-f0-9]{24}$/i.test(String(id))) return res.status(403).json({ message: "This candidate is not allocated to you." });
    const a = await Application.findOne({ _id: id, companyId: req.companyId }).select("hiring.hr.hrId");
    if (!a || String(a.hiring?.hr?.hrId || "") !== String(req.companyUser._id)) return res.status(403).json({ message: "This candidate is not allocated to you." });
    next();
  } catch (err) { next(err); }
});

// An HR executive's own notices (new candidate allocated, offer approved, changes requested).
companyRouter.get("/hr-desk/notifications", async (req, res) => {
  try {
    if (!isHrLogin(req)) return res.json({ notifications: [] });
    const u = await CompanyUser.findById(req.companyUser._id).select("inbox").lean();
    const inbox = (u && u.inbox) || [];
    res.json({ unread: inbox.filter((n) => !n.read).length, notifications: inbox.map((n) => ({ _id: n.id, title: n.title, message: n.message, createdAt: n.at, read: !!n.read })) });
  } catch (err) { res.status(500).json({ message: "Could not load notifications." }); }
});
companyRouter.post("/hr-desk/notifications/read", async (req, res) => {
  try {
    if (isHrLogin(req)) await CompanyUser.updateOne({ _id: req.companyUser._id }, { $set: { "inbox.$[].read": true } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: "Could not update notifications." }); }
});

companyRouter.get("/overview", async (req, res) => {
  try {
    const company = await Company.findById(req.companyId).select("companyName jobId jdPublished stage9").lean();
    const [setup, exams, rawApps] = await Promise.all([
      getSetup(req.companyId),
      HiringExam.find({ companyId: req.companyId }).sort({ createdAt: -1 }).lean(),
      loadApps(req.companyId),
    ]);
    // An HR executive only ever sees the candidates allocated to them.
    const allApps = hrScope(req, rawApps);
    const [titles, rawModes] = await Promise.all([
      jobTitles(company, allApps),
      jobInterviewModes(company, allApps).catch(() => ({})),
    ]);
    const jobId = req.query.jobId || "";
    const apps = jobId ? allApps.filter((a) => a.jobId === jobId) : allApps;

    const jobCounts = {};
    allApps.forEach((a) => { jobCounts[a.jobId] = (jobCounts[a.jobId] || 0) + 1; });
    // Where each candidate came from (Academy / College) so the company sees the link.
    const shaped = apps.map((a) => shapeApp(a, titles));
    const collegeIds = [...new Set(shaped.map((s) => s.candidate.collegeId).filter(Boolean))];
    if (collegeIds.length) {
      const colleges = await College.find({ _id: { $in: collegeIds } }).select("name").lean();
      const cn = {};
      colleges.forEach((c) => { cn[String(c._id)] = c.name; });
      shaped.forEach((s) => { if (s.candidate.collegeId) s.candidate.collegeName = cn[s.candidate.collegeId] || "College"; });
    }
    const setupOut = typeof setup?.toObject === "function" ? setup.toObject() : { ...(setup || {}) };
    setupOut.meetingLink = "";
    // HR executive logins (for the HR tab dropdown and the allocation preview); an HR login does not need the list.
    let hrLogins = [];
    if (!isHrLogin(req)) {
      const [users, hrLoad] = await Promise.all([HRA.hrLogins(req.companyId), HRA.hrLoadMap(req.companyId).catch(() => ({}))]);
      hrLogins = users.map((u) => ({ id: String(u._id), name: u.name, city: u.city || "", expertise: u.expertise || "", limit: Number(u.interviewLimit) || 0, load: hrLoad[String(u._id)] || 0 }));
    }
    setupOut.hrAllocMode = HRA.modeOf(setupOut);
    res.json({
      company: { name: company?.companyName || "" },
      jobs: Object.keys(jobCounts).map((id) => ({ jobId: id, title: titles[id] || "Untitled role", count: jobCounts[id], interviewMode: inferJobInterviewMode(rawModes[id], setup) })),
      setup: setupOut,
      hrLogins,
      exams: isHrLogin(req) ? [] : exams.map((e) => ({ _id: e._id, title: e.title, type: e.type || "technical", source: e.source, durationMin: e.durationMin, cutoffPct: e.cutoffPct, questionCount: (e.questions || []).length || Number(e.questionCount) || 0, createdAt: e.createdAt })),
      library: libraryCatalog(),
      applications: shaped,
      funnel: funnelOf(apps),
      examLive: examLive(apps),
    });
  } catch (err) {
    logger.error(`Hiring overview error: ${err.message}`);
    res.status(500).json({ message: "Could not load the hiring pipeline." });
  }
});

// PUT /setup/job/:jobId - interview workflow for ONE job opening (round on/off, order, pass marks, durations).
// Anything left out keeps following the company-wide setup. DELETE puts the job back on the company default.
const JOB_KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
companyRouter.put("/setup/job/:jobId", async (req, res) => {
  try {
    const jobId = String(req.params.jobId || "");
    if (!JOB_KEY_RE.test(jobId)) return res.status(400).json({ message: "Choose a job opening." });
    const b = req.body || {};
    const cfg = {};
    if (b.workflow && typeof b.workflow === "object") {
      cfg.workflow = { exam: b.workflow.exam !== false, technical: b.workflow.technical !== false, hr: b.workflow.hr !== false };
      if (!cfg.workflow.exam && !cfg.workflow.technical && !cfg.workflow.hr) return res.status(400).json({ message: "Keep at least one round switched on." });
      const mand0 = (await getSetup(req.companyId)).mandatory || {};
      const offMand = ["exam", "technical", "hr"].filter((k) => mand0[k] && !cfg.workflow[k]);
      if (offMand.length) return res.status(400).json({ message: `${offMand.map((k) => ({ exam: "The assessment round", technical: "The technical interview", hr: "The HR interview" })[k]).join(" and ")} ${offMand.length > 1 ? "are" : "is"} marked mandatory, so ${offMand.length > 1 ? "they" : "it"} can't be switched off for a job. Change it to optional in Setup first.` });
      Object.keys(b.workflow).forEach((k) => { if (/^custom:[a-z0-9_]{3,24}$/.test(k) && b.workflow[k] === false) cfg.workflow[k] = false; });
    }
    if (b.roundOrder !== undefined) {
      if (!H.ORDER_KEYS.includes(b.roundOrder)) return res.status(400).json({ message: "Choose a valid stage order." });
      cfg.roundOrder = b.roundOrder;
    }
    if (b.assessmentType !== undefined && b.assessmentType !== null) {
      if (!ASSESSMENT_TYPES.includes(b.assessmentType)) return res.status(400).json({ message: "Choose Technical, Communication or AI / Video assessment." });
      if (b.assessmentType) cfg.assessmentType = b.assessmentType; else delete cfg.assessmentType;
    }
    for (const [k, lo, hi, label] of [["examCutoffPct", 1, 100, "Assessment pass mark"], ["technicalCutoffPct", 1, 100, "Technical pass mark"], ["hrCutoffPct", 1, 100, "HR pass mark"], ["technicalDurationMin", 10, 240, "Technical interview duration"], ["hrDurationMin", 10, 240, "HR interview duration"], ["technicalMaxMarks", 10, 1000, "Technical maximum marks"], ["hrMaxMarks", 10, 1000, "HR maximum marks"]]) {
      if (b[k] === undefined || b[k] === "" || b[k] === null) continue;
      const n = Number(b[k]);
      if (!Number.isFinite(n) || n < lo || n > hi) return res.status(400).json({ message: `${label} must be between ${lo} and ${hi}.` });
      cfg[k] = Math.round(n);
    }
    const setup = await getSetup(req.companyId);
    const before = H.forJob(setup, jobId);
    const merged = H.forJob({ ...setup.toObject(), jobConfigs: { [jobId]: cfg } }, jobId);
    if (merged.roundOrder !== before.roundOrder) {
      const busy = await Application.countDocuments({ companyId: req.companyId, jobId, "hiring.stage": { $in: ["exam", "technical", "hr"] } });
      if (busy > 0) return res.status(409).json({ message: `${busy} candidate${busy === 1 ? " is" : "s are"} in a round for this job. Change the stage order when none are in the Assessment, Technical or HR stage.` });
    }
    setup.jobConfigs = { ...(setup.jobConfigs || {}), [jobId]: cfg };
    setup.markModified("jobConfigs");
    await setup.save();
    res.json({ jobConfigs: setup.jobConfigs });
  } catch (err) { logger.error(`Job setup: ${err.message}`); res.status(500).json({ message: "Could not save this job's workflow." }); }
});
companyRouter.delete("/setup/job/:jobId", async (req, res) => {
  try {
    const jobId = String(req.params.jobId || "");
    if (!JOB_KEY_RE.test(jobId)) return res.status(400).json({ message: "Choose a job opening." });
    const setup = await getSetup(req.companyId);
    const next = { ...(setup.jobConfigs || {}) };
    delete next[jobId];
    setup.jobConfigs = next;
    setup.markModified("jobConfigs");
    await setup.save();
    res.json({ jobConfigs: setup.jobConfigs });
  } catch (err) { res.status(500).json({ message: "Could not reset this job's workflow." }); }
});

// PUT /setup - panels, HRs, cutoffs, office address
companyRouter.put("/setup", async (req, res) => {
  try {
    const setup = await getSetup(req.companyId);
    const { panels, hrs, examCutoffPct, technicalCutoffPct, scorecardCriteria, officeAddress } = req.body;
    if (Array.isArray(panels)) {
      setup.panels = panels.filter((p) => p && String(p.name || "").trim()).map((p) => ({
        _id: p._id && mongoose.Types.ObjectId.isValid(p._id) ? p._id : undefined,
        name: String(p.name).trim(),
        specialty: String(p.specialty || "").trim(),
        keywords: String(p.keywords || "").trim(),
        isFloater: !!p.isFloater,
        capacity: Number.isFinite(Number(p.capacity)) && Number(p.capacity) >= 0 ? Math.min(500, Math.floor(Number(p.capacity))) : 0,
        members: (Array.isArray(p.members) ? p.members : []).filter((m) => m && String(m.name || "").trim()).map((m) => ({ name: String(m.name).trim(), email: String(m.email || "").trim() })),
      }));
      if (setup.panels.length === 0) {
        setup.panels.push({ name: "General Floater Panel", specialty: "General", keywords: "", isFloater: true, members: [] });
      }
    }
    if (Array.isArray(hrs)) {
      setup.hrs = hrs.filter((h) => h && String(h.name || "").trim()).map((h) => ({
        _id: h._id && mongoose.Types.ObjectId.isValid(h._id) ? h._id : undefined,
        name: String(h.name).trim(), role: String(h.role || "").trim(), city: String(h.city || "").trim(),
        specialty: String(h.specialty || "").trim(), email: String(h.email || "").trim(),
      }));
    }
    const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
    if (examCutoffPct !== undefined) { const n = num(examCutoffPct, 1, 100); if (n === null) return res.status(400).json({ message: "Exam cutoff must be between 1 and 100." }); setup.examCutoffPct = n; }
    if (req.body.hrCutoffPct !== undefined) { const n = num(req.body.hrCutoffPct, 1, 100); if (n === null) return res.status(400).json({ message: "HR pass mark must be between 1 and 100." }); setup.hrCutoffPct = n; }
    if (technicalCutoffPct !== undefined) { const n = num(technicalCutoffPct, 1, 100); if (n === null) return res.status(400).json({ message: "Technical cutoff must be between 1 and 100." }); setup.technicalCutoffPct = n; }
    if (req.body.technicalDurationMin !== undefined) { const n = num(req.body.technicalDurationMin, 10, 240); if (n === null) return res.status(400).json({ message: "Technical interview duration must be between 10 and 240 minutes." }); setup.technicalDurationMin = Math.round(n); }
    if (req.body.hrDurationMin !== undefined) { const n = num(req.body.hrDurationMin, 10, 240); if (n === null) return res.status(400).json({ message: "HR interview duration must be between 10 and 240 minutes." }); setup.hrDurationMin = Math.round(n); }
    if (Array.isArray(scorecardCriteria)) {
      const list = scorecardCriteria.map((x) => String(x).trim()).filter(Boolean).slice(0, 12);
      if (list.length) setup.scorecardCriteria = list;
    }
    if (officeAddress !== undefined) setup.officeAddress = String(officeAddress).slice(0, 300);
    if (Array.isArray(req.body.checklistQuestions)) {
      setup.checklistQuestions = req.body.checklistQuestions.map((x) => String(x || "").trim().slice(0, 200)).slice(0, 10);
    }
    if (Array.isArray(req.body.qaQuestions)) {
      setup.qaQuestions = req.body.qaQuestions
        .map((x) => ({ q: String((x && x.q) || "").trim().slice(0, 300), a: String((x && x.a) || "").trim().slice(0, 1000) }))
        .filter((x) => x.q)
        .slice(0, 30);
    }
    const b = req.body;
    if (b.hrAllocMode !== undefined) {
      if (!HRA.MODES.includes(b.hrAllocMode)) return res.status(400).json({ message: "Choose Automatic, Suggest and confirm, or Manual." });
      setup.hrAllocMode = b.hrAllocMode;
    }
    if (b.defaultExamId !== undefined) setup.defaultExamId = String(b.defaultExamId || "").trim().slice(0, 60);
    if (b.autoAllocateExam !== undefined) setup.autoAllocateExam = Boolean(b.autoAllocateExam);
    if (b.workflow && typeof b.workflow === "object") {
      const wf = { exam: b.workflow.exam !== false, technical: b.workflow.technical !== false, hr: b.workflow.hr !== false };
      if (!wf.exam && !wf.technical && !wf.hr) return res.status(400).json({ message: "Keep at least one round switched on." });
      setup.workflow = wf;
    }
    if (b.mandatory !== undefined) {
      const m = b.mandatory && typeof b.mandatory === "object" ? { exam: !!b.mandatory.exam, technical: !!b.mandatory.technical, hr: !!b.mandatory.hr } : {};
      setup.mandatory = m;
      setup.markModified("mandatory");
    }
    {
      const wfNow = setup.workflow || {}; const mNow = setup.mandatory || {};
      const bad = ["exam", "technical", "hr"].filter((k) => mNow[k] && wfNow[k] === false);
      if (bad.length) return res.status(400).json({ message: `${bad.map((k) => ({ exam: "Assessment round", technical: "Technical interview", hr: "HR interview" })[k]).join(" and ")} ${bad.length > 1 ? "are" : "is"} marked mandatory, so ${bad.length > 1 ? "they" : "it"} must stay switched on.` });
    }
    if (b.hrManualQuestions !== undefined) setup.hrManualQuestions = manualsOf(b.hrManualQuestions);
    if (b.assessmentType !== undefined) {
      if (!ASSESSMENT_TYPES.includes(b.assessmentType || "")) return res.status(400).json({ message: "Choose Technical, Communication or AI / Video assessment." });
      setup.assessmentType = b.assessmentType || "";
    }
    for (const [k, lbl] of [["technicalMaxMarks", "Technical maximum marks"], ["hrMaxMarks", "HR maximum marks"]]) {
      if (b[k] === undefined || b[k] === "" || b[k] === null) continue;
      const n = Number(b[k]);
      if (!Number.isFinite(n) || n < 10 || n > 1000) return res.status(400).json({ message: `${lbl} must be between 10 and 1000.` });
      setup[k] = Math.round(n);
    }
    if (b.roundOrder !== undefined) {
      if (!H.ORDER_KEYS.includes(b.roundOrder)) return res.status(400).json({ message: "Choose a valid stage order." });
      if (b.roundOrder !== (setup.roundOrder || "technical_first")) {
        const busy = await Application.countDocuments({ companyId: req.companyId, "hiring.stage": { $in: ["exam", "technical", "hr"] } });
        if (busy > 0) return res.status(409).json({ message: `${busy} candidate${busy === 1 ? " is" : "s are"} in a round right now. Change the stage order when none are in the Assessment, Technical or HR stage, so nobody's path changes mid-way.` });
      }
      setup.roundOrder = b.roundOrder;
    }
    if (b.customRounds !== undefined) {
      const v = CRN.validateCustomRounds(b.customRounds);
      if (!v.ok) return res.status(400).json({ message: v.message });
      const keep = new Set(v.data.map((r) => r.id));
      const removed = CRN.roundsOf(setup).filter((r) => r && !keep.has(r.id)).map((r) => r.id);
      if (removed.length) {
        const busy = await Application.countDocuments({ companyId: req.companyId, "hiring.stage": "custom", "hiring.custom.roundId": { $in: removed } });
        if (busy > 0) return res.status(409).json({ message: `${busy} candidate${busy === 1 ? " is" : "s are"} in an extra round you are removing. Finish or move them first, or just switch the round off instead.` });
      }
      setup.customRounds = v.data;
      setup.markModified("customRounds");
    }
    if (b.panelCanAddRounds !== undefined) setup.panelCanAddRounds = !(b.panelCanAddRounds === false || b.panelCanAddRounds === "false");
    if (b.interviewMode !== undefined) setup.interviewMode = b.interviewMode === "offline" ? "offline" : "virtual";
    if (b.interviewScheduledAt !== undefined) {
      const raw = String(b.interviewScheduledAt || "").trim();
      const d = raw ? new Date(raw) : null;
      if (raw && Number.isNaN(d.getTime())) return res.status(400).json({ message: "Enter a valid interview date and time." });
      setup.interviewScheduledAt = d ? d.toISOString() : "";
    }
    if (b.meetingLink !== undefined) {
      setup.meetingLink = "";
    }
    if (b.documentsToCarry !== undefined) setup.documentsToCarry = String(b.documentsToCarry).slice(0, 600);
    if (b.interviewInstructions !== undefined) setup.interviewInstructions = String(b.interviewInstructions).slice(0, 1200);
    if (b.rewardWaitDays !== undefined && b.rewardWaitDays !== "" && b.rewardWaitDays !== null) {
      const n = Number(b.rewardWaitDays);
      if (!Number.isFinite(n) || n < 0 || n > 3650) return res.status(400).json({ message: "Reward waiting period must be between 0 and 3650 days." });
      setup.rewardWaitDays = Math.round(n);
    }
    await setup.save();

    // Sync newly updated panel members to existing candidate applications currently waiting in the technical round
    try {
      const techApps = await Application.find({ companyId: req.companyId, "hiring.stage": "technical" });
      for (const app of techApps) {
        if (app.hiring?.technical) {
          const t = app.hiring.technical;
          const matchedPanel = setup.panels.find((p) => String(p._id) === String(t.panelId))
            || setup.panels.find((p) => p.name && p.name.toLowerCase() === (t.panelName || "").toLowerCase())
            || setup.panels.find((p) => p.isFloater)
            || setup.panels[0];
          if (matchedPanel && Array.isArray(matchedPanel.members) && matchedPanel.members.length > 0) {
            const currentMembers = new Set(t.members || []);
            matchedPanel.members.forEach((m) => {
              if (m.name) currentMembers.add(m.name);
            });
            t.members = Array.from(currentMembers);
            if (!t.panelId || t.panelId === "undefined") t.panelId = String(matchedPanel._id);
            if (!t.panelName) t.panelName = matchedPanel.name;
            app.markModified("hiring");
            await app.save();
          }
        }
      }
    } catch (syncErr) {
      logger.warn(`Could not sync tech apps after setup save: ${syncErr.message}`);
    }

    res.json({ setup });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not save the hiring setup." }));
  }
});

// POST /exams/library { domain, title?, durationMin?, cutoffPct? } - Option 1
companyRouter.post("/exams/library", async (req, res) => {
  try {
    const questions = libraryQuestions(req.body.domain, Number(req.body.count) || 20);
    if (!questions || questions.length === 0) return res.status(400).json({ message: "Pick a library assessment." });
    const setup = await getSetup(req.companyId);
    const exam = await HiringExam.create({
      companyId: req.companyId,
      title: String(req.body.title || `${req.body.domain} - Talentera Library`).slice(0, 120),
      source: "library",
      durationMin: Number(req.body.durationMin) || 30,
      cutoffPct: Number(req.body.cutoffPct) || setup.examCutoffPct || 65,
      questions,
    });
    res.json({ exam: { _id: exam._id, title: exam.title, source: exam.source, questionCount: questions.length } });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not add the library exam." }));
  }
});

// ---------------------------------------------------------------------------
// Private question bank template (Option 2): demo questions showing the exact column / answer pattern
// ---------------------------------------------------------------------------
const BANK_HEADERS = ["Question", "Option A", "Option B", "Option C", "Option D", "Correct (A-D)", "Topic"];
const BANK_DEMO = [
  ["What does ICD-10-CM primarily classify?", "Diagnoses and health conditions", "Physician procedures", "Drug dosages", "Insurance plan types", "A", "ICD-10-CM"],
  ["Which organisation maintains the CPT code set?", "World Health Organization", "American Medical Association", "Joint Commission", "American Hospital Association", "B", "CPT"],
  ["What is the maximum number of characters in an ICD-10-CM code?", "5", "6", "7", "9", "C", "ICD-10-CM"],
  ["Under the 2021 office/outpatient E/M guidelines, the visit level can be selected using:", "Medical decision making or total time", "Chief complaint only", "Number of diagnoses only", "Patient age", "A", "E/M"],
  ["Modifier 25 indicates:", "Bilateral procedure", "A significant, separately identifiable E/M service on the same day as a procedure", "Assistant surgeon", "Discontinued procedure", "B", "Modifiers"],
  ["HCPCS Level II codes are mainly used to report:", "Only inpatient diagnoses", "Supplies, drugs and services not described in CPT", "Only anesthesia services", "Patient demographics", "B", "HCPCS"],
  ["What does HCC stand for in risk adjustment?", "Hierarchical Condition Category", "Health Care Claim", "Hospital Charge Code", "High Cost Coverage", "A", "HCC"],
  ["Which document is the basis for assigning medical codes?", "Appointment schedule", "The provider's clinical documentation", "The patient's verbal request", "A billing manager's note", "B", "Documentation"],
  ["A claim denied for missing information is best handled by:", "Ignoring the denial", "Correcting the information and resubmitting", "Deleting the patient record", "Billing the patient immediately", "B", "Denials"],
  ["ICD-10-PCS is used to code:", "Outpatient physician services", "Inpatient hospital procedures", "Drug products", "Durable medical equipment", "B", "ICD-10-PCS"],
];
const BANK_NOTES = [
  ["How to fill in this template"],
  [""],
  ["1. Keep the header row on the 'Question Bank' sheet exactly as it is. Delete the 10 demo rows and add your own questions."],
  ["2. One question per row. Give 4 options (A to D). At least 2 options are required."],
  ["3. 'Correct (A-D)' takes one letter: A, B, C or D (the numbers 1 to 4 also work). The answer must point to a filled option."],
  ["4. 'Topic' is optional. Topics drive the topic-wise score breakdown. Rows without one are grouped under 'General'."],
  ["5. Rows that are incomplete or have an invalid answer are skipped, and the upload tells you how many were skipped."],
  ["6. Save as .xlsx or .csv, then upload it in Option 2. Questions are visible only inside your company login."],
];

companyRouter.get("/exams/template", async (req, res) => {
  try {
    const format = req.query.format === "csv" ? "csv" : "xlsx";
    if (format === "csv") {
      const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
      const csv = [BANK_HEADERS, ...BANK_DEMO].map((r) => r.map(esc).join(",")).join("\r\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="Talentera-question-bank-template.csv"');
      return res.send("\uFEFF" + csv);
    }
    const ExcelJS = require("exceljs");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Question Bank");
    ws.addRow(BANK_HEADERS);
    BANK_DEMO.forEach((r) => ws.addRow(r));
    ws.columns = [{ width: 62 }, { width: 34 }, { width: 34 }, { width: 34 }, { width: 34 }, { width: 15 }, { width: 18 }];
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1F3D" } };
    head.alignment = { vertical: "middle" };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.eachRow((row, n) => { if (n > 1) row.alignment = { vertical: "top", wrapText: true }; });
    ws.getColumn(6).alignment = { horizontal: "center", vertical: "top" };
    ws.dataValidations.add("F2:F500", { type: "list", allowBlank: true, formulae: ['"A,B,C,D"'], showErrorMessage: true, errorTitle: "Correct answer", error: "Choose A, B, C or D." });
    const guide = wb.addWorksheet("How to fill");
    BANK_NOTES.forEach((r) => guide.addRow(r));
    guide.getColumn(1).width = 120;
    guide.getRow(1).font = { bold: true, size: 14 };
    guide.eachRow((row) => { row.alignment = { wrapText: true, vertical: "top" }; });
    const buf = await wb.xlsx.writeBuffer();
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="Talentera-question-bank-template.xlsx"');
    res.send(Buffer.from(buf));
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not build the template." }));
  }
});

// .xlsx uploads are read with exceljs (first sheet) and converted to CSV text for the shared parser
async function bankText(file) {
  const isXlsx = /\.xlsx$/i.test(file.originalname || "") || (file.buffer[0] === 0x50 && file.buffer[1] === 0x4b);
  if (!isXlsx) return file.buffer.toString("utf-8");
  const ExcelJS = require("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(file.buffer);
  const ws = wb.worksheets[0];
  if (!ws) return "";
  const cell = (v) => {
    if (v == null) return "";
    if (typeof v === "object") v = v.richText ? v.richText.map((t) => t.text).join("") : v.text || v.result || "";
    return `"${String(v).replace(/"/g, '""')}"`;
  };
  const lines = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals = [];
    for (let c = 1; c <= 7; c++) vals.push(cell(row.getCell(c).value));
    lines.push(vals.join(","));
  });
  return lines.join("\n");
}

// POST /exams/upload (multipart: doc, fields: title, durationMin, cutoffPct) - Option 2: private Excel/CSV bank
companyRouter.post("/exams/upload", upload.single("doc"), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) return res.status(400).json({ message: "Attach an Excel or CSV file." });
    const parsed = questionsFromCsv(await bankText(req.file));
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const setup = await getSetup(req.companyId);
    const exam = await HiringExam.create({
      companyId: req.companyId,
      title: String(req.body.title || req.file.originalname || "Private exam").replace(/\.(csv|xlsx)$/i, "").slice(0, 120),
      source: "private",
      durationMin: Number(req.body.durationMin) || 30,
      cutoffPct: Number(req.body.cutoffPct) || setup.examCutoffPct || 65,
      questions: parsed.questions,
    });
    res.json({ exam: { _id: exam._id, title: exam.title, source: "private", questionCount: parsed.questions.length }, skipped: parsed.skipped });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not read that file." }));
  }
});

function sanitizeExamQuestions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((q) => {
      const text = String(q?.question || "").trim();
      const options = Array.isArray(q?.options) ? q.options.map((o) => String(o || "").trim()).filter(Boolean) : [];
      if (!text || options.length < 2) return null;
      const correct = Math.max(0, Math.min(options.length - 1, Number(q?.correct) || 0));
      return {
        topic: String(q?.topic || "General").trim() || "General",
        question: text.slice(0, 1000),
        options: options.slice(0, 6),
        correct,
      };
    })
    .filter(Boolean);
}

// POST /exams/external { title, source: "integration"|"manual", durationMin, cutoffPct, questionCount, questions } - Options 3 & 4
companyRouter.post("/exams/external", async (req, res) => {
  try {
    const source = req.body.source === "manual" ? "manual" : "integration";
    const setup = await getSetup(req.companyId);
    const questions = sanitizeExamQuestions(req.body.questions);
    const durationMin = Math.max(1, Math.min(300, Number(req.body.durationMin) || 30));
    const cutoffPct = Math.max(1, Math.min(100, Number(req.body.cutoffPct) || setup.examCutoffPct || 65));
    const questionCount = questions.length || Math.max(0, Math.min(500, Number(req.body.questionCount) || 0));
    const exam = await HiringExam.create({
      companyId: req.companyId,
      title: String(req.body.title || (source === "manual" ? "On-site written exam" : "External assessment")).trim().slice(0, 120) || (source === "manual" ? "On-site written exam" : "External assessment"),
      source,
      durationMin,
      cutoffPct,
      questionCount,
      questions,
    });
    res.json({ exam: { _id: exam._id, title: exam.title, source, durationMin: exam.durationMin, cutoffPct: exam.cutoffPct, questionCount: questions.length || exam.questionCount || 0 } });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not create the exam." }));
  }
});

// GET /exams/:id - return exam details & company's private question list for viewing/editing
companyRouter.get("/exams/:id", async (req, res) => {
  try {
    const exam = await HiringExam.findOne({ _id: req.params.id, companyId: req.companyId }).lean();
    if (!exam) return res.status(404).json({ message: "Exam not found." });
    res.json({
      exam: {
        _id: exam._id,
        title: exam.title,
        source: exam.source,
        durationMin: exam.durationMin,
        cutoffPct: exam.cutoffPct,
        questionCount: (exam.questions || []).length || Number(exam.questionCount) || 0,
        questions: exam.questions || [],
      },
    });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not load the exam." }));
  }
});

// PUT /exams/:id - update title, durationMin, cutoffPct, questionCount, and/or questions
companyRouter.put("/exams/:id", async (req, res) => {
  try {
    const exam = await HiringExam.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!exam) return res.status(404).json({ message: "Exam not found." });
    if (req.body.title !== undefined) {
      const nextTitle = String(req.body.title || "").trim().slice(0, 120);
      if (nextTitle) exam.title = nextTitle;
    }
    if (req.body.durationMin !== undefined) {
      exam.durationMin = Math.max(1, Math.min(300, Number(req.body.durationMin) || 30));
    }
    if (req.body.cutoffPct !== undefined) {
      exam.cutoffPct = Math.max(1, Math.min(100, Number(req.body.cutoffPct) || 65));
    }
    if (Array.isArray(req.body.questions)) {
      exam.questions = sanitizeExamQuestions(req.body.questions);
      exam.questionCount = exam.questions.length || Math.max(0, Math.min(500, Number(req.body.questionCount) || 0));
    } else if (req.body.questionCount !== undefined && !(exam.questions || []).length) {
      exam.questionCount = Math.max(0, Math.min(500, Number(req.body.questionCount) || 0));
    }
    await exam.save();
    res.json({
      exam: {
        _id: exam._id,
        title: exam.title,
        source: exam.source,
        durationMin: exam.durationMin,
        cutoffPct: exam.cutoffPct,
        questionCount: (exam.questions || []).length || Number(exam.questionCount) || 0,
      },
    });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not update the exam." }));
  }
});

companyRouter.delete("/exams/:id", async (req, res) => {
  await HiringExam.deleteOne({ _id: req.params.id, companyId: req.companyId });
  res.json({ ok: true });
});

// POST /applications/select { applicationIds?: [], all?: true, jobId?, undo?: true }
// Stage 1 -> Stage 2: the recruiter picks applicants to take forward. Nothing reaches the candidate yet; the exam is
// chosen and allocated from Stage 2 (POST /exams/:id/allocate), and that is when the candidate is notified.
companyRouter.post("/applications/select", async (req, res) => {
  try {
    let apps;
    if (Array.isArray(req.body.applicationIds) && req.body.applicationIds.length) {
      apps = await loadApps(req.companyId, { ids: req.body.applicationIds });
    } else if (req.body.all) {
      apps = await loadApps(req.companyId, { jobId: req.body.jobId || undefined });
    } else {
      return res.status(400).json({ message: "Choose at least one candidate." });
    }
    const undo = Boolean(req.body.undo);
    apps = apps.filter((a) => (a.hiring?.stage || "applied") === "applied" && (undo ? Boolean(a.hiring?.selected) : !a.hiring?.selected));
    if (!apps.length) return res.status(400).json({ message: undo ? "No selected candidates to move back." : "No applicants to move to Stage 2." });
    const setupForSelect = await getSetup(req.companyId);
    const defaultExam = !undo && setupForSelect.autoAllocateExam && setupForSelect.defaultExamId
      ? await HiringExam.findOne({ _id: setupForSelect.defaultExamId, companyId: req.companyId, active: { $ne: false } }).lean()
      : null;
    await H.runParallel(apps, async (app) => {
      const h = H.ensureHiring(app);
      if (undo) { h.selected = null; H.audit(app, req.body.by || "Company HR", "Moved back to Applicants", ""); }
      else {
        h.selected = { at: new Date().toISOString(), by: req.body.by || "Company HR" };
        const firstRound = H.nextRound(H.forJob(setupForSelect, app.jobId), null);
        if (firstRound !== "exam") {
          await enterRound(app, firstRound, req.companyId);
          H.audit(app, req.body.by || "Company HR", firstRound === "approval" ? "Selected - no rounds are switched on" : "Selected - assessment is not the first round", `Moved to ${roundLabel(firstRound, setupForSelect)}`);
        } else if (defaultExam) {
          const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
          const jobCut = Number(setupForSelect.jobConfigs?.[app.jobId]?.examCutoffPct);
          H.setStage(app, "exam");
          h.exam = {
            examId: String(defaultExam._id), title: defaultExam.title, type: defaultExam.type || "technical",
            source: defaultExam.source || "talentera", durationMin: defaultExam.durationMin || 30,
            cutoffPct: jobCut > 0 ? jobCut : (defaultExam.cutoffPct || 65),
            maxMarks: defaultExam.maxMarks || 100, allocatedAt: new Date().toISOString(), expiresAt,
            attempt: 1, status: "scheduled", retakeRequest: null,
          };
          H.audit(app, req.body.by || "Company HR", "Assessment auto-allocated", defaultExam.title);
        } else H.audit(app, req.body.by || "Company HR", "Selected for Stage 2 (assessment)", "");
      }
      app.markModified("hiring");
      await app.save();
    });
    res.json({ moved: apps.length, undo });
  } catch (err) {
    logger.error(`Select applicants error: ${err.message}`);
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not update the selection." }));
  }
});

// ---------------------------------------------------------------- Company / role facts for the candidate, and moving between openings
/** (jobId) => { roleTitle, detailsHtml } for a candidate email. Never throws. */
async function shortlistInfo(companyId, apps) {
  try {
    const company = await Company.findById(companyId).select(SD.COMPANY_SELECT).lean();
    const ids = [...new Set((apps || []).map((a) => a.jobId).filter(Boolean))];
    const fields = {};
    ((await Job.find({ jobId: { $in: ids } }).select("jobId fields").lean()) || []).forEach((j) => { fields[j.jobId] = j.fields; });
    if (company?.jdPublished && company.jobId) fields[company.jobId] = company.stage9;
    const co = SD.companyDetails(company);
    return (jobId) => {
      const role = SD.roleDetails(fields[jobId], jobId);
      return role ? { roleTitle: role.title, detailsHtml: SD.detailsEmailHtml(co, role) } : {};
    };
  } catch (e) { logger.warn(`Shortlist details skipped: ${e.message}`); return () => ({}); }
}

/** This company's openings that candidates can currently be hired into: [{ jobId, fields }]. */
async function openJobs(companyId) {
  const company = await Company.findById(companyId).select("companyName jobId jdPublished jdApprovalStatus stage9").lean();
  const jobs = (await Job.find({ companyId, published: true, approvalStatus: "approved", isDraft: { $ne: true } }).select("jobId fields").lean()) || [];
  const out = jobs.map((j) => ({ jobId: j.jobId, fields: j.fields || {} }));
  if (company?.jdPublished && company.jobId && company.jdApprovalStatus === "approved" && !out.some((j) => j.jobId === company.jobId)) out.unshift({ jobId: company.jobId, fields: company.stage9 || {} });
  return { company, jobs: out };
}

// GET /change-job/options - every opening with its interview workflow and the assessment that fits it
companyRouter.get("/change-job/options", async (req, res) => {
  try {
    const [{ jobs }, setup, exams, used] = await Promise.all([
      openJobs(req.companyId), getSetup(req.companyId),
      HiringExam.find({ companyId: req.companyId, active: { $ne: false } }).select("title type source durationMin cutoffPct active").sort({ createdAt: -1 }).lean(),
      Application.find({ companyId: req.companyId, "hiring.exam.examId": { $exists: true } }).select("jobId hiring.exam.examId hiring.exam.allocatedAt").lean(),
    ]);
    const last = {};
    (used || []).forEach((a) => { const e = a.hiring.exam; if (!last[a.jobId] || String(e.allocatedAt || "") > last[a.jobId].at) last[a.jobId] = { id: e.examId, at: String(e.allocatedAt || "") }; });
    res.json({
      jobs: jobs.map(({ jobId, fields }) => {
        const cfg = H.forJob(setup, jobId);
        const rounds = H.roundSequence(cfg).filter((r) => H.roundOn(cfg, r));
        return {
          jobId, title: fields.roletitle || "Untitled role", location: fields.location || "", specialty: fields.specialty || "",
          rounds: rounds.map((r) => ({ key: r, label: r === "exam" ? "Assessment" : roundLabel(r, setup) })),
          interviewMode: inferJobInterviewMode(fields.interviewmode, setup), assessmentType: cfg.assessmentType || "",
          suggested: JM.suggestExam({ title: `${fields.roletitle || ""} ${fields.department || ""}`, exams, assessmentType: cfg.assessmentType, lastExamId: last[jobId]?.id, defaultExamId: setup.defaultExamId }),
        };
      }),
      exams: exams.map((e) => ({ id: String(e._id), title: e.title, type: e.type || "technical", durationMin: e.durationMin, cutoffPct: e.cutoffPct })),
    });
  } catch (err) { logger.error(`Change job options: ${err.message}`); res.status(500).json({ message: "Could not load your job openings." }); }
});

// POST /applications/change-job { applicationIds, jobId, examId?, deadline? } - move shortlisted candidates to another opening.
// Only before their first interview. The job, assessment and interview rounds are rebuilt from the new opening's own workflow.
companyRouter.post("/applications/change-job", async (req, res) => {
  try {
    const ids = [...new Set((Array.isArray(req.body.applicationIds) ? req.body.applicationIds : []).map(String))].filter(_isOid);
    if (!ids.length) return res.status(400).json({ message: "Choose at least one candidate." });
    const toJobId = String(req.body.jobId || "");
    const { company, jobs } = await openJobs(req.companyId);
    const target = jobs.find((j) => j.jobId === toJobId);
    if (!target) return res.status(400).json({ message: "Choose one of your open job posts." });
    const toTitle = target.fields.roletitle || "Untitled role";
    const setup = await getSetup(req.companyId);
    const cfg = H.forJob(setup, toJobId);
    const first = H.nextRound(cfg, null);

    let exam = null, expiresAt = "", deadlineText = "";
    if (first === "exam" && req.body.examId) {
      exam = _isOid(req.body.examId) ? await HiringExam.findOne({ _id: req.body.examId, companyId: req.companyId }) : null;
      if (!exam || exam.active === false) return res.status(400).json({ message: "Choose an active assessment." });
      if (cfg.assessmentType && cfg.assessmentType !== (exam.type || "technical")) return res.status(400).json({ message: `The workflow for "${toTitle}" needs a ${typeLabel(cfg.assessmentType)} assessment, but "${exam.title}" is a ${typeLabel(exam.type)} assessment.` });
      const d = req.body.deadline ? new Date(req.body.deadline) : null;
      if (!d || Number.isNaN(d.getTime()) || d <= new Date()) return res.status(400).json({ message: "Choose an assessment deadline in the future." });
      expiresAt = d.toISOString();
      deadlineText = H.formatIst(d, { dateStyle: "medium", timeStyle: "short" });
    }

    const apps = await loadApps(req.companyId, { ids });
    const titles = await jobTitles(company, apps);
    const by = req.companyUser?.name || "Company admin";
    const info = await shortlistInfo(req.companyId, [{ jobId: toJobId }]);
    const { detailsHtml = "" } = info(toJobId);
    const companyName = company?.companyName || "the employer";
    const moved = [], skipped = [];
    // One at a time: panel / HR allocation in the new workflow depends on the load left by the previous candidate.
    for (const app of apps) {
      const name = app.candidateId?.stage1?.fullName || app.candidateId?.email || "Candidate";
      const skip = (reason) => skipped.push({ id: String(app._id), name, reason });
      const may = JM.canChangeJob(app);
      if (!may.ok) { skip(may.reason); continue; }
      if (app.jobId === toJobId) { skip(`Already in "${toTitle}".`); continue; }
      if (await Application.findOne({ candidateId: app.candidateId?._id || app.candidateId, jobId: toJobId }).select("_id")) { skip(`Already has a separate application for "${toTitle}".`); continue; }

      const h = H.ensureHiring(app);
      const fromTitle = titles[app.jobId] || "Untitled role";
      const holders = [h.technical, h.hr, h.custom].flatMap((r) => [...PW.idsOf(r), r?.hrId]).filter(_isOid);
      JM.resetForNewJob(app, { toJobId, fromTitle, toTitle, by });
      H.audit(app, by, "Moved to another job opening", `${fromTitle} -> ${toTitle}`);
      if (first !== "exam") {
        if (first === "approval") H.setStage(app, "approval"); else await enterRound(app, first, req.companyId);
      } else if (exam) {
        const jobCut = Number(setup.jobConfigs?.[toJobId]?.examCutoffPct);
        h.exam = {
          examId: String(exam._id), title: exam.title, type: exam.type || "technical", source: exam.source === "library" ? "talentera" : exam.source,
          status: "allocated", allocatedAt: new Date().toISOString(), expiresAt, durationMin: exam.durationMin, cutoffPct: jobCut > 0 ? jobCut : exam.cutoffPct, maxMarks: exam.maxMarks || 100, attempt: 1,
        };
        H.setStage(app, "exam");
        H.audit(app, by, "Exam allocated", `${exam.title} (${exam.source})`);
      } else {
        H.setStage(app, "applied");
        app.status = "shortlisted"; // still shortlisted, waiting in Stage 2 for the new opening's assessment
      }
      app.markModified("hiring");
      try { await app.save(); } catch (e) {
        if (e && e.code === 11000) { skip(`Already has a separate application for "${toTitle}".`); continue; }
        throw e;
      }
      moved.push({ id: String(app._id), name, stage: h.stage });

      const next = first !== "exam" ? `Your next step is the ${roundWord(first, setup)}. The details will appear in Hiring Rounds.`
        : exam ? `Your new assessment is "${exam.title}" (${exam.durationMin} min). Complete it before ${deadlineText}.`
        : "Your new assessment will appear in Hiring Rounds soon.";
      const safe = (v) => String(v || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
      await H.notifyCandidate(app, {
        title: `Your ${companyName} application moved to ${toTitle}`,
        message: `${companyName} moved your application from ${fromTitle} to ${toTitle}. ${next}`,
        type: "hiring_update", companyName, email: app.candidateId?.email, name: app.candidateId?.stage1?.fullName,
        emailHtml: `${K.hello(app.candidateId?.stage1?.fullName)}${K.para(`<strong>${safe(companyName)}</strong> has moved your application to another opening that suits your profile.`)}${K.details("What changed", [["Earlier position", fromTitle], ["New position", toTitle]])}${K.note(safe(next), "info")}${detailsHtml}`,
      });
      if (holders.length) await pushInbox([...new Set(holders.map(String))], { title: "Candidate moved to another opening", message: `${name} moved from ${fromTitle} to ${toTitle}. The earlier interview allocation is cancelled.` });
    }
    if (!moved.length) return res.status(409).json({ message: skipped.length ? `${skipped[0].name}: ${skipped[0].reason}` : "Candidate not found.", skipped });
    res.json({ moved, skipped, title: toTitle, needsAssessment: first === "exam" && !exam });
  } catch (err) { logger.error(`Change job: ${err.message}`); res.status(500).json({ message: "Could not move the candidate to the other opening." }); }
});

// ---------------------------------------------------------------- Assessments & Evaluations
// Configure assessments (technical / communication / AI-video), see results and evaluation status, handle retake requests.
companyRouter.get("/assessments", async (req, res) => {
  try {
    const [exams, apps] = await Promise.all([HiringExam.find({ companyId: req.companyId }).sort({ createdAt: -1 }).lean(), loadApps(req.companyId)]);
    const stat = {};
    apps.forEach((a) => {
      const e = a.hiring && a.hiring.exam;
      if (!e || !e.examId) return;
      const s = (stat[e.examId] = stat[e.examId] || { allocated: 0, completed: 0, passed: 0, pending: 0, retakes: 0 });
      s.allocated += 1;
      if (e.completedAt) { s.completed += 1; if (e.passed) s.passed += 1; } else s.pending += 1;
      if (e.retakeRequest && e.retakeRequest.status === "pending") s.retakes += 1;
    });
    res.json({
      types: ASM.TYPES.map((k) => ({ key: k, label: ASM.TYPE_LABEL[k] })),
      assessments: exams.map((x) => ({
        id: String(x._id), title: x.title, type: x.type || "technical", source: x.source, description: x.description || "", durationMin: x.durationMin, cutoffPct: x.cutoffPct,
        maxMarks: x.maxMarks || 100, active: x.active !== false, retakePolicy: x.retakePolicy || { allowed: true, maxAttempts: 2 },
        questionCount: (x.questions || []).length || Number(x.questionCount) || 0, stats: stat[String(x._id)] || { allocated: 0, completed: 0, passed: 0, pending: 0, retakes: 0 }, createdAt: x.createdAt,
      })),
    });
  } catch (err) { logger.error(`Assessments list: ${err.message}`); res.status(500).json({ message: "Could not load assessments." }); }
});

companyRouter.get("/assessments/results", async (req, res) => {
  try {
    const [exams, apps] = await Promise.all([HiringExam.find({ companyId: req.companyId }).select("title type maxMarks").lean(), loadApps(req.companyId)]);
    const meta = Object.fromEntries(exams.map((x) => [String(x._id), x]));
    const q = String(req.query.q || "").trim().toLowerCase();
    let rows = apps.map((a) => ASM.resultRow(a, meta[a.hiring && a.hiring.exam && a.hiring.exam.examId] || {})).filter(Boolean);
    if (req.query.examId) rows = rows.filter((r) => r.examId === String(req.query.examId));
    if (ASM.TYPES.includes(req.query.type)) rows = rows.filter((r) => r.type === req.query.type);
    const st = String(req.query.status || "");
    if (st === "pending") rows = rows.filter((r) => r.result === "Pending");
    else if (st === "completed") rows = rows.filter((r) => r.result !== "Pending");
    else if (st === "passed") rows = rows.filter((r) => r.result === "Passed");
    else if (st === "failed") rows = rows.filter((r) => r.result === "Failed");
    else if (st === "to_evaluate") rows = rows.filter((r) => r.evaluation === "Pending evaluation");
    if (q) rows = rows.filter((r) => `${r.candidate} ${r.assessment}`.toLowerCase().includes(q));
    const done = rows.filter((r) => r.percentage != null);
    res.json({
      rows,
      summary: { total: rows.length, completed: rows.filter((r) => r.result !== "Pending").length, pending: rows.filter((r) => r.result === "Pending").length, passed: rows.filter((r) => r.result === "Passed").length, failed: rows.filter((r) => r.result === "Failed").length, avgPct: done.length ? Math.round(done.reduce((s, r) => s + r.percentage, 0) / done.length) : 0 },
    });
  } catch (err) { logger.error(`Assessment results: ${err.message}`); res.status(500).json({ message: "Could not load assessment results." }); }
});

companyRouter.get("/assessments/retakes", async (req, res) => {
  try {
    const apps = await loadApps(req.companyId);
    const rows = apps.filter((a) => a.hiring && a.hiring.exam && a.hiring.exam.retakeRequest).map((a) => {
      const r = ASM.resultRow(a, {});
      const rr = a.hiring.exam.retakeRequest;
      return { ...r, status: rr.status, reason: rr.reason || "", requestedAt: rr.requestedAt || null, decidedAt: rr.decidedAt || null, note: rr.note || "", history: a.hiring.examHistory || [] };
    });
    res.json({ rows: rows.sort((x, y) => String(y.requestedAt || "").localeCompare(String(x.requestedAt || ""))) });
  } catch (err) { logger.error(`Assessment retakes: ${err.message}`); res.status(500).json({ message: "Could not load retake requests." }); }
});

companyRouter.get("/assessments/:id", async (req, res) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(String(req.params.id))) return res.status(404).json({ message: "Assessment not found." });
    const x = await HiringExam.findOne({ _id: req.params.id, companyId: req.companyId }).lean();
    if (!x) return res.status(404).json({ message: "Assessment not found." });
    res.json({ assessment: { id: String(x._id), title: x.title, type: x.type || "technical", source: x.source, description: x.description || "", durationMin: x.durationMin, cutoffPct: x.cutoffPct, maxMarks: x.maxMarks || 100, active: x.active !== false, retakePolicy: x.retakePolicy || { allowed: true, maxAttempts: 2 }, questions: x.questions || [] } });
  } catch (err) { res.status(500).json({ message: "Could not load the assessment." }); }
});

companyRouter.post("/assessments", async (req, res) => {
  try {
    const v = ASM.validateAssessment(req.body);
    if (!v.ok) return res.status(400).json({ message: v.message });
    if (!v.data.title) return res.status(400).json({ message: "Give the assessment a name (at least 3 characters)." });
    const type = v.data.type || "technical";
    const hasQ = (v.data.questions || []).length > 0;
    if (type === "technical" && !hasQ) return res.status(400).json({ message: "Add at least one question to a technical assessment." });
    const exam = await HiringExam.create({
      companyId: req.companyId, ...v.data, type, source: hasQ ? "private" : "manual",
      createdByName: req.companyUser ? (req.companyUser.name || req.companyUser.email) : "Company admin",
    });
    res.status(201).json({ id: String(exam._id), message: hasQ ? "Assessment created." : "Assessment created. Enter its scores from the results list, or allocate it for an external tool." });
  } catch (err) { logger.error(`Create assessment: ${err.message}`); res.status(500).json({ message: "Could not create the assessment." }); }
});

companyRouter.put("/assessments/:id", async (req, res) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(String(req.params.id))) return res.status(404).json({ message: "Assessment not found." });
    const x = await HiringExam.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!x) return res.status(404).json({ message: "Assessment not found." });
    const v = ASM.validateAssessment(req.body);
    if (!v.ok) return res.status(400).json({ message: v.message });
    if (v.data.questions) {
      const started = (await loadApps(req.companyId)).some((a) => a.hiring && a.hiring.exam && a.hiring.exam.examId === String(x._id) && a.hiring.exam.startedAt && !a.hiring.exam.completedAt);
      if (started) return res.status(409).json({ message: "A candidate is taking this assessment right now. Change the questions after they finish." });
    }
    Object.assign(x, v.data);
    if (v.data.questions) x.source = v.data.questions.length ? (x.source === "library" ? "library" : "private") : x.source;
    await x.save();
    res.json({ message: "Assessment updated." });
  } catch (err) { logger.error(`Update assessment: ${err.message}`); res.status(500).json({ message: "Could not update the assessment." }); }
});

// POST /applications/:id/retake { action: "approve"|"reject", deadline?, note? } - the admin decides a candidate's retake request
companyRouter.post("/applications/:id/retake", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    const h = app && app.hiring;
    const e = h && h.exam;
    if (!e || !e.retakeRequest || e.retakeRequest.status !== "pending") return res.status(400).json({ message: "There is no retake request waiting for this candidate." });
    const company = await Company.findById(req.companyId).select("companyName").lean();
    const companyName = company?.companyName || "the employer";
    const email = app.candidateId?.email, name = app.candidateId?.stage1?.fullName;
    const note = String(req.body.note || "").replace(/\s+/g, " ").trim().slice(0, 300);
    const by = req.companyUser ? (req.companyUser.name || req.companyUser.email) : "Company admin";
    if (req.body.action === "reject") {
      e.retakeRequest = { ...e.retakeRequest, status: "rejected", decidedAt: new Date().toISOString(), note, decidedBy: by };
      H.audit(app, by, "Retake declined", note);
      app.markModified("hiring");
      await app.save();
      await H.notifyCandidate(app, { title: `Your ${companyName} retake request`, message: `${companyName} could not offer another attempt for "${e.title}".${note ? ` Note: ${note}` : ""}`, companyName, email, name });
      return res.json({ status: "rejected" });
    }
    if (req.body.action !== "approve") return res.status(400).json({ message: "Choose approve or reject." });
    const exam = await HiringExam.findOne({ _id: e.examId, companyId: req.companyId });
    if (!exam) return res.status(404).json({ message: "The assessment no longer exists." });
    if (exam.active === false) return res.status(400).json({ message: "This assessment is switched off. Turn it on before approving a retake." });
    const deadline = req.body.deadline ? new Date(req.body.deadline) : null;
    if (!deadline || Number.isNaN(deadline.getTime())) return res.status(400).json({ message: "Choose the retake deadline (date and time)." });
    if (deadline <= new Date()) return res.status(400).json({ message: "The retake deadline must be in the future." });
    const gate = ASM.canRequestRetake({ retakePolicy: exam.retakePolicy }, { ...e, retakeRequest: null });
    if (!gate.ok && !/already waiting/.test(gate.message)) return res.status(400).json({ message: gate.message });
    const jc = (await getSetup(req.companyId)).jobConfigs;
    const jobCut = Number(jc && jc[app.jobId] && jc[app.jobId].examCutoffPct);
    ASM.resetForRetake(h, { _id: exam._id, title: exam.title, source: exam.source, durationMin: exam.durationMin, cutoffPct: jobCut > 0 ? jobCut : exam.cutoffPct }, deadline.toISOString());
    if (h.rejection && h.rejection.round === "exam") delete h.rejection;
    H.setStage(app, "exam");
    H.audit(app, by, "Retake approved", `Attempt ${h.exam.attempt} of ${exam.title}${note ? ` - ${note}` : ""}`);
    app.markModified("hiring");
    await app.save();
    const when = deadline.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
    const invite = H.buildExamInviteEmail({
      candidateName: name,
      companyName,
      examTitle: exam.title,
      durationMin: exam.durationMin,
      cutoffPct: h.exam.cutoffPct,
      deadlineText: when,
      external: exam.source === "manual" || exam.source === "integration",
      isRetake: true,
    });
    await H.notifyCandidate(app, { ...invite, companyName, email, name });
    res.json({ status: "approved", attempt: h.exam.attempt });
  } catch (err) { logger.error(`Retake decision: ${err.message}`); res.status(500).json({ message: "Could not save the retake decision." }); }
});

// POST /exams/:id/allocate { applicationIds?: [], jobId?, all?: true, specialty? } - Step 2 (bulk or individual)
companyRouter.post("/exams/:id/allocate", async (req, res) => {
  try {
    const exam = await HiringExam.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!exam) return res.status(404).json({ message: "Exam not found." });
    if (exam.active === false) return res.status(400).json({ message: "This assessment is switched off. Turn it on in Assessments & Evaluations before allocating it." });
    const company = await Company.findById(req.companyId).select("companyName").lean();
    let apps;
    if (Array.isArray(req.body.applicationIds) && req.body.applicationIds.length) {
      apps = await loadApps(req.companyId, { ids: req.body.applicationIds });
    } else if (req.body.all) {
      apps = (await loadApps(req.companyId, { jobId: req.body.jobId || undefined })).filter((a) => ((a.hiring?.stage || "applied") === "applied" && Boolean(a.hiring?.selected)) || (a.hiring?.stage === "exam" && !a.hiring?.exam?.examId));
    } else {
      return res.status(400).json({ message: "Choose candidates or use 'Allocate to all'." });
    }
    if (req.body.specialty) {
      const k = String(req.body.specialty).toLowerCase();
      apps = apps.filter((a) => H.candidateText(a.candidateId).includes(k));
    }
    const isReallocate = Boolean(req.body.reallocate || req.body.allowReallocate);
    if (!isReallocate) {
      // Only candidates selected in Stage 1 (or already in the exam round) can be given an exam.
      apps = apps.filter((a) => {
        const st = a.hiring?.stage || "applied";
        return !a.hiring?.exam?.completedAt && (st === "exam" || (st === "applied" && Boolean(a.hiring?.selected)));
      });
    }
    if (apps.length === 0) return res.status(400).json({ message: "No eligible candidates. Select applicants in Stage 1 and move them to Stage 2 first (or they are already examined / past this round)." });

    // "Set Assessment Type": when the workflow (company-wide or for the job) names a type, only an assessment of that type can be allocated.
    const typeSetup = await getSetup(req.companyId);
    const wrongType = apps.filter((a) => { const want = H.forJob(typeSetup, a.jobId).assessmentType; return want && want !== (exam.type || "technical"); });
    if (wrongType.length) {
      if (req.body.all && !(Array.isArray(req.body.applicationIds) && req.body.applicationIds.length)) {
        apps = apps.filter((a) => !wrongType.includes(a));
        if (!apps.length) return res.status(400).json({ message: `The workflow sets the assessment type for these openings to ${typeLabel(H.forJob(typeSetup, wrongType[0].jobId).assessmentType)}, but "${exam.title}" is a ${typeLabel(exam.type)} assessment. Pick a ${typeLabel(H.forJob(typeSetup, wrongType[0].jobId).assessmentType)} assessment.` });
      } else {
        const want = H.forJob(typeSetup, wrongType[0].jobId).assessmentType;
        return res.status(400).json({ message: `${wrongType.length} of the chosen candidates need a ${typeLabel(want)} assessment (set in the workflow), but "${exam.title}" is a ${typeLabel(exam.type)} assessment. Pick a ${typeLabel(want)} assessment or change the assessment type in the workflow.` });
      }
    }

    // The recruiter chooses the deadline - it is never defaulted or auto-generated.
    const deadline = req.body.deadline ? new Date(req.body.deadline) : null;
    if (!deadline || Number.isNaN(deadline.getTime())) return res.status(400).json({ message: "Choose the exam deadline (date and time)." });
    if (deadline <= new Date()) return res.status(400).json({ message: "The exam deadline must be in the future." });
    const expiresAt = deadline.toISOString();
    const deadlineText = deadline.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
    const allocSetup = await getSetup(req.companyId);
    const detailsFor = await shortlistInfo(req.companyId, apps);
    await H.runParallel(apps, async (app) => {
      const h = H.ensureHiring(app);
      // A job opening with its own assessment pass mark uses it; otherwise the assessment's own pass mark applies.
      const jobCut = Number(allocSetup.jobConfigs && allocSetup.jobConfigs[app.jobId] && allocSetup.jobConfigs[app.jobId].examCutoffPct);
      h.exam = {
        examId: String(exam._id), title: exam.title, source: exam.source === "library" ? "talentera" : exam.source,
        status: "allocated", allocatedAt: new Date().toISOString(), expiresAt,
        durationMin: exam.durationMin, cutoffPct: jobCut > 0 ? jobCut : exam.cutoffPct,
      };
      H.setStage(app, "exam");
      H.audit(app, req.body.by || "Company HR", isReallocate ? "Exam re-allocated" : "Exam allocated", `${exam.title} (${exam.source})`);
      await app.save();
      const external = exam.source === "manual" || exam.source === "integration";
      const invite = H.buildExamInviteEmail({
        candidateName: app.candidateId?.stage1?.fullName,
        companyName: company?.companyName || "",
        examTitle: exam.title,
        durationMin: exam.durationMin,
        cutoffPct: h.exam.cutoffPct,
        deadlineText,
        external,
        isRetake: Boolean(isReallocate),
        ...detailsFor(app.jobId),
      });
      await H.notifyCandidate(app, {
        ...invite,
        companyName: company?.companyName || "",
        email: app.candidateId?.email,
        name: app.candidateId?.stage1?.fullName,
      });
    });
    res.json({ allocated: apps.length });
  } catch (err) {
    logger.error(`Allocate exam error: ${err.message}`);
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not allocate the exam." }));
  }
});

// POST /applications/:id/exam-score { score } - Option 4 manual bypass / typed-in scores from an external tool
companyRouter.post("/applications/:id/exam-score", async (req, res) => {
  try {
    const score = Number(req.body.score);
    if (!Number.isFinite(score) || score < 0 || score > 100) return res.status(400).json({ message: "Enter a score between 0 and 100." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app) return res.status(404).json({ message: "Application not found." });
    if (!app.hiring?.exam?.allocatedAt) return res.status(400).json({ message: "Allocate an exam to this candidate first." });
    if (app.hiring.exam.completedAt) return res.status(400).json({ message: "This exam already has a result." });
    const exam = await completeExam(app, { score: Math.round(score), source: req.body.source === "integration" ? "integration" : "manual", by: "Company HR" });
    res.json({ exam });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not record the score." }));
  }
});

// POST /exam-gate { jobId? } - re-run the cutoff gate on finished exams that are still sitting in the exam round
companyRouter.post("/exam-gate", async (req, res) => {
  const apps = (await loadApps(req.companyId, { jobId: req.body.jobId || undefined })).filter((a) => a.hiring?.stage === "exam" && a.hiring?.exam?.completedAt);
  let moved = 0;
  await H.runParallel(apps, async (app) => { await completeExam(app, { ...app.hiring.exam, score: app.hiring.exam.score, source: app.hiring.exam.source, by: "Company HR (re-run)" }); moved += 1; });
  res.json({ processed: moved });
});

// Current panel load + the suggested panel for each waiting candidate (specialty match -> capacity -> floater).
async function planTechnical(companyId, apps, setup) {
  const all = await loadApps(companyId);
  const load = {};
  all.forEach((a) => { const pid = a.hiring?.technical?.panelId; if (pid && a.hiring?.stage === "technical") load[pid] = (load[pid] || 0) + 1; });
  const routes = routeCandidates(apps.map((a) => ({ id: String(a._id), text: H.candidateText(a.candidateId) })), setup.panels, load);
  return { load, routes };
}

// POST /technical/preview { applicationIds?, jobId? } - what auto-allocation WOULD do (nothing is saved or sent)
companyRouter.post("/technical/preview", async (req, res) => {
  try {
    const setup = await getSetup(req.companyId);
    if (!setup.panels.length) return res.status(400).json({ message: "Add at least one interview panel first." });
    let apps = await loadApps(req.companyId, Array.isArray(req.body.applicationIds) && req.body.applicationIds.length ? { ids: req.body.applicationIds } : { jobId: req.body.jobId || undefined });
    apps = apps.filter((a) => a.hiring?.stage === "technical" && !a.hiring?.technical?.panelId);
    if (!apps.length) return res.status(400).json({ message: "No candidates are waiting for the technical round." });
    const { load, routes } = await planTechnical(req.companyId, apps, setup);
    const byId = new Map(apps.map((a) => [String(a._id), a]));
    const after = { ...load };
    routes.forEach((r) => { if (r.panel) after[String(r.panel._id)] = (after[String(r.panel._id)] || 0) + 1; });
    res.json({
      items: routes.map((r) => {
        const a = byId.get(r.id);
        return {
          id: r.id, name: a.candidateId?.stage1?.fullName || "Candidate", specialty: a.candidateId?.stage2?.specialty || a.candidateId?.stage2?.domain || "",
          panelId: r.panel ? String(r.panel._id) : "", panelName: r.panel ? r.panel.name : "", reason: r.reason, matched: r.matched, overCapacity: r.overCapacity,
        };
      }),
      panels: setup.panels.map((p) => ({ id: String(p._id), name: p.name, isFloater: !!p.isFloater, capacity: p.capacity || 0, load: load[String(p._id)] || 0, after: after[String(p._id)] || 0 })),
    });
  } catch (err) {
    logger.error(`Technical preview error: ${err.message}`);
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not preview the allocation." }));
  }
});

// PUT /applications/:id/technical-panel { panelId } - move a candidate to another panel (before scoring starts)
companyRouter.put("/applications/:id/technical-panel", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    const t = app?.hiring?.technical;
    if (!app || app.hiring?.stage !== "technical" || !t?.panelId) return res.status(400).json({ message: "This candidate is not allocated to a technical panel." });
    if (t.interviewCompletedAt || (t.scores || []).length) return res.status(400).json({ message: "Scoring has started - the panel can no longer be changed." });
    const setup = await getSetup(req.companyId);
    const panel = setup.panels.find((p) => String(p._id) === String(req.body.panelId));
    if (!panel) return res.status(404).json({ message: "Panel not found." });
    if (String(panel._id) === String(t.panelId)) return res.json({ ok: true, unchanged: true });
    const from = t.panelName;
    t.panelId = String(panel._id); t.panelName = panel.name; t.panelSpecialty = panel.specialty;
    t.members = (panel.members || []).map((m) => m.name);
    H.audit(app, req.body.by || "Company HR", "Technical panel changed", `${from} -> ${panel.name}`);
    app.markModified("hiring");
    await app.save();
    res.json({ ok: true, panelName: panel.name });
  } catch (err) {
    logger.error(`Change panel error: ${err.message}`);
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not change the panel." }));
  }
});

// PUT /applications/:id/technical-reschedule { scheduledAt, mode?, meetingLink? } - new date/time (and link) for an allocated candidate; candidate is notified
companyRouter.put("/applications/:id/technical-reschedule", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    const t = app?.hiring?.technical;
    if (!app || app.hiring?.stage !== "technical" || !t?.panelId) return res.status(400).json({ message: "This candidate is not allocated to a technical panel." });
    if (t.interviewCompletedAt || (t.scores || []).length) return res.status(400).json({ message: "The interview has already taken place - it can no longer be rescheduled." });
    const when = new Date(req.body.scheduledAt || "");
    if (Number.isNaN(when.getTime())) return res.status(400).json({ message: "Set the new interview date and time." });
    if (when <= new Date()) return res.status(400).json({ message: "The new date and time must be in the future." });
    const setup = await getSetup(req.companyId);
    const mode = (req.body.mode || t.mode) === "offline" ? "offline" : "virtual";
    // The address typed here, else the one already set for this candidate, else the office address from Setup.
    const address = mode === "offline" ? String(req.body.address || t.office || setup.officeAddress || "").trim().slice(0, 300) : "";
    let link = "";
    if (mode === "virtual") {
      link = String(req.body.meetingLink || t.meetingLink || "").trim().slice(0, 400);
      if (!/^https?:\/\/\S+$/i.test(link)) return res.status(400).json({ message: "Paste the meeting link starting with https://" });
    }
    const was = t.scheduledAt;
    t.mode = mode; t.scheduledAt = when.toISOString(); t.meetingLink = link;
    t.office = address;
    t.panelStarts = {}; IT.clearOpenTimes(app.hiring, "technical");
    if (mode === "offline" && !t.checkinToken) t.checkinToken = H.randomToken(6);
    t.status = "scheduled"; t.joinedAt = null; t.panelJoinedAt = null; t.rescheduleRequest = null;
    app.interviewType = mode === "virtual" ? "Virtual" : "In-office";
    app.interviewMeetingLink = link;
    app.interviewScheduledAt = when; app.interviewTimeText = t.scheduledAt;
    H.audit(app, req.body.by || "Company HR", "Technical interview rescheduled", `${was || "-"} -> ${t.scheduledAt}`);
    app.markModified("hiring");
    await app.save();
    const company = await Company.findById(req.companyId).select(SD.COMPANY_SELECT).lean();
    const jobDoc = await Job.findOne({ jobId: app.jobId, companyId: req.companyId }).select("fields").lean().catch(() => null);
    const whenText = H.formatIst(when);
    await H.notifyCandidate(app, {
      title: `Technical interview rescheduled - ${company?.companyName || "employer"}`,
      message: mode === "virtual"
        ? `Your technical interview has been rescheduled to ${whenText}. Meeting link: ${link} - or tap "Join video interview" in Hiring Rounds.`
        : `Your technical interview has been rescheduled to ${whenText}${address ? ` at ${address}` : ""}. Check Hiring Rounds for details.`,
      type: "interview_scheduled", companyName: company?.companyName || "",
      email: app.candidateId?.email, name: app.candidateId?.stage1?.fullName,
      emailHtml: interviewEmailHtml({
        name: app.candidateId?.stage1?.fullName, round: "technical", roundLabel: "Technical round", companyName: company?.companyName, whenText, walkIn: mode === "offline",
        address, link, code: t.checkinToken, documents: t.documentsToCarry, instructions: t.instructions, company: SD.companyDetails(company), updated: true,
        role: SD.roleDetails(jobDoc ? jobDoc.fields : company?.jobId === app.jobId ? company.stage9 : null, app.jobId),
      }),
    });
    { const r = app.hiring.technical || {}; pushInbox(Array.isArray(r.assignedMemberIds) && r.assignedMemberIds.length ? r.assignedMemberIds : [r.assignedMemberId], { title: "Technical interview rescheduled", message: `${app.candidateId?.stage1?.fullName || "Candidate"} - ${t.scheduledAt ? H.formatIst(t.scheduledAt, { dateStyle: "medium", timeStyle: "short" }) : "time updated"}.` }); }
    res.json({ ok: true, scheduledAt: t.scheduledAt });
  } catch (err) {
    logger.error(`Reschedule error: ${err.message}`);
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not reschedule." }));
  }
});

// POST /technical/allocate { applicationIds?, all?, jobId?, mode: "virtual"|"offline", scheduledAt? } - Step 4
companyRouter.post("/technical/allocate", async (req, res) => {
  try {
    const company = await Company.findById(req.companyId).select(SD.COMPANY_SELECT).lean();
    const setup = await getSetup(req.companyId);
    const explicitMode = req.body.mode === "offline" || req.body.mode === "virtual" ? req.body.mode : "";
    if (!setup.panels.length) return res.status(400).json({ message: "Add at least one interview panel first." });
    let apps = await loadApps(req.companyId, Array.isArray(req.body.applicationIds) && req.body.applicationIds.length ? { ids: req.body.applicationIds } : { jobId: req.body.jobId || undefined });
    apps = apps.filter((a) => a.hiring?.stage === "technical" && !a.hiring?.technical?.panelId);
    if (!apps.length) return res.status(400).json({ message: "No candidates are waiting for the technical round." });
    const rawModes = await jobInterviewModes(company, apps).catch(() => ({}));

    // Panel per candidate: the recruiter's confirmed choice (from the preview) wins, otherwise the automatic routing.
    const { routes } = await planTechnical(req.companyId, apps, setup);
    const panelById = new Map(setup.panels.map((p) => [String(p._id), p]));
    const overrides = req.body.assignments && typeof req.body.assignments === "object" ? req.body.assignments : {};
    const panelFor = new Map();
    routes.forEach((r) => {
      const o = overrides[r.id] && panelById.get(String(overrides[r.id]));
      panelFor.set(r.id, o || r.panel);
    });

    const whenRaw = req.body.scheduledAt || setup.interviewScheduledAt || "";
    const when = whenRaw ? new Date(whenRaw) : null;
    if (whenRaw && (!when || Number.isNaN(when.getTime()))) return res.status(400).json({ message: "Choose a valid interview date and time." });
    if (when && when <= new Date()) return res.status(400).json({ message: "The interview date and time must be in the future." });
    const roundLink = String(req.body.meetingLink || "").trim().slice(0, 400);
    if (roundLink && !/^https?:\/\/\S+$/i.test(roundLink)) return res.status(400).json({ message: "The meeting link must start with https://" });
    for (const app of apps) {
      const panel = panelFor.get(String(app._id));
      if (!panel) continue;
      const h = H.ensureHiring(app);
      // A schedule the interviewer already set from their own dashboard is kept unless the admin overrides it here.
      const own = h.technical && h.technical.scheduledByPanel ? h.technical : null;
      const mode = explicitMode || (own && own.mode) || inferJobInterviewMode(rawModes[app.jobId], setup);
      // A panel member allocated before scheduling (Panel interviewer picker / Panel members tab) must survive this overwrite.
      const keep = {};
      ["assignedMemberId", "assignedMemberName", "assignedMemberIds", "assignedMemberNames", "meetingLink"].forEach((k) => { if (h.technical && h.technical[k] !== undefined) keep[k] = h.technical[k]; });
      const finalLink = mode === "virtual" ? (roundLink || keep.meetingLink || "") : "";
      h.technical = {
        ...keep,
        mode, panelId: String(panel._id), panelName: panel.name, panelSpecialty: panel.specialty,
        members: (panel.members || []).map((m) => m.name),
        scheduledAt: when && !Number.isNaN(when.getTime()) ? when.toISOString() : (own && own.scheduledAt) || null,
        meetingLink: finalLink,
        documentsToCarry: setup.documentsToCarry || "", instructions: setup.interviewInstructions || "",
        checkinToken: mode === "offline" ? H.randomToken(6) : "",
        office: mode === "offline" ? (own && own.office) || setup.officeAddress : "",
        scores: [], status: "scheduled",
      };
      app.interviewType = mode === "virtual" ? "Virtual" : "In-office";
      app.interviewMeetingLink = h.technical.meetingLink;
      if (h.technical.scheduledAt) { app.interviewScheduledAt = new Date(h.technical.scheduledAt); app.interviewTimeText = h.technical.scheduledAt; }
      H.audit(app, "Company HR", "Technical round allocated", `${panel.name} - ${mode}`);
      app.markModified("hiring");
      await app.save();
    }
    // notify in parallel - in-app + an email confirmation with every detail the candidate needs
    const jobRows = await Job.find({ companyId: req.companyId, jobId: { $in: [...new Set(apps.map((x) => x.jobId).filter(Boolean))] } }).select("jobId fields").lean().catch(() => []);
    const roleOf = (app) => { const j = (jobRows || []).find((x) => x.jobId === app.jobId); return SD.roleDetails(j ? j.fields : company?.jobId === app.jobId ? company.stage9 : null, app.jobId); };
    const companyInfo = SD.companyDetails(company);
    await H.runParallel(apps, (app) => {
      const t = H.ensureHiring(app).technical;
      const mode = t.mode === "offline" ? "offline" : "virtual";
      const name = app.candidateId?.stage1?.fullName;
      const whenText = t.scheduledAt ? H.formatIst(t.scheduledAt) : "To be confirmed - we will update you shortly";
      return H.notifyCandidate(app, {
        title: `Technical interview scheduled - ${company?.companyName || "employer"}`,
        message: mode === "virtual"
          ? ((h2link(app) || roundLink)
            ? `Your technical interview is set for ${whenText}. Meeting link: ${h2link(app) || roundLink} - or tap "Join video interview" in Hiring Rounds.`
            : `Your technical interview panel (${t.panelName}) has been assigned. Your interviewer will share the meeting link and schedule shortly in Hiring Rounds.`)
          : `Please walk in for your technical interview on ${whenText}${t.office ? ` at ${t.office}` : ""}. Use your check-in code at reception. Check Hiring Rounds for what to carry.`,
        type: "interview_scheduled", companyName: company?.companyName || "",
        email: app.candidateId?.email, name,
        emailHtml: interviewEmailHtml({
          name, round: "technical", roundLabel: "Technical round", companyName: company?.companyName, whenText: t.scheduledAt ? whenText : "", walkIn: mode === "offline",
          address: t.office || setup.officeAddress, link: t.meetingLink, code: t.checkinToken, documents: t.documentsToCarry, instructions: t.instructions,
          company: companyInfo, role: roleOf(app),
        }),
      });
    });
    res.json({ allocated: apps.length });
  } catch (err) {
    logger.error(`Technical allocate error: ${err.message}`);
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not allocate panels." }));
  }
});

// POST /applications/:id/checkin - reception marks an offline candidate as arrived
companyRouter.post("/applications/:id/checkin", async (req, res) => {
  const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
  if (!app || !app.hiring?.technical) return res.status(404).json({ message: "Not found." });
  app.hiring.technical.checkedInAt = new Date().toISOString();
  H.audit(app, "Reception", "Checked in", "");
  app.markModified("hiring");
  await app.save();
  res.json({ ok: true });
});

// A technical interview can only be scored once the candidate actually showed up: they joined the
// video room from their dashboard (joinedAt), checked in at reception (checkedInAt), or the recruiter
// recorded attendance (attendanceMarkedAt - audited). Scoring is also closed until the slot starts.
function technicalAttendanceError(t) {
  if (!t.joinedAt && !t.checkedInAt && !t.attendanceMarkedAt) {
    return "This candidate has not attended the interview yet. Scores can only be entered after they join (or check in) - or after you mark them as attended.";
  }
  if (!t.interviewCompletedAt) {
    return "Scores can only be entered once the technical interview is marked as completed. Click \"Mark interview completed\" when the interview has finished.";
  }
  const at = t.scheduledAt ? new Date(t.scheduledAt) : null;
  if (at && !Number.isNaN(at.getTime()) && at.getTime() - 15 * 60 * 1000 > Date.now()) {
    return `The interview is scheduled for ${H.formatIst(at, { dateStyle: "medium", timeStyle: "short" })}. Scoring opens when it starts.`;
  }
  return null;
}

// POST /applications/:id/interview-complete - the interview has taken place; this unlocks scoring
companyRouter.post("/applications/:id/interview-complete", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "technical" || !app.hiring.technical) return res.status(400).json({ message: "This candidate is not in the technical round." });
    const t = app.hiring.technical;
    if (!t.joinedAt && !t.checkedInAt && !t.attendanceMarkedAt) return res.status(400).json({ message: "The candidate has not attended yet - record their attendance first." });
    if (!t.interviewCompletedAt) {
      t.interviewCompletedAt = new Date().toISOString();
      t.status = "interview_completed";
      H.audit(app, "Recruiter", "Technical interview completed", "");
      app.markModified("hiring");
      await app.save();
    }
    res.json({ technical: t });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not mark the interview as completed." }));
  }
});

// POST /applications/:id/mark-attended - recruiter records that the candidate attended (kept in the audit trail)
companyRouter.post("/applications/:id/mark-attended", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "technical" || !app.hiring.technical) return res.status(400).json({ message: "This candidate is not in the technical round." });
    const t = app.hiring.technical;
    if (!t.attendanceMarkedAt) {
      t.attendanceMarkedAt = new Date().toISOString();
      H.audit(app, "Recruiter", "Attendance recorded", "Recruiter marked the candidate as attended");
      app.markModified("hiring");
      await app.save();
    }
    res.json({ technical: t });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not record attendance." }));
  }
});

// POST /applications/:id/technical-score { memberName, scores: {criterion: 0-10}, notes } - live panel scorecard
companyRouter.post("/applications/:id/technical-score", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "technical" || !app.hiring.technical) return res.status(400).json({ message: "This candidate is not in the technical round." });
    const member = String(req.body.memberName || "").trim();
    const attErr = technicalAttendanceError(app.hiring.technical);
    if (attErr) return res.status(400).json({ message: attErr });
    if (!member) return res.status(400).json({ message: "Choose or enter the panel member who is scoring." });
    // Panel members with their own login score from their Panel Dashboard; the admin cannot enter or overwrite those scores.
    const loginNames = (await CompanyUser.find({ companyId: req.companyId, role: "panel_member" }).select("name").lean()).map((u) => String(u.name || "").trim().toLowerCase());
    if (loginNames.includes(member.toLowerCase())) return res.status(403).json({ message: `${member} has a panel login and scores from their own Panel Dashboard. Their score cannot be entered or changed here.` });
    // Mongo field names can't contain "." or start with "$" - question text is used as the key in checklist / Q&A modes
    const entries = Object.entries(req.body.scores || {}).map(([k, v]) => [String(k).replace(/\./g, "·").replace(/^\$/, "＄").slice(0, 120), Number(v)]);
    if (!entries.length || entries.some(([, v]) => !Number.isFinite(v) || v < 0 || v > 10)) return res.status(400).json({ message: "Score every criterion from 0 to 10." });
    const total = entries.reduce((s, [, v]) => s + v, 0);
    const pctScore = Math.round((total / (entries.length * 10)) * 100);
    const t = app.hiring.technical;
    t.scores = (t.scores || []).filter((s) => s.member !== member);
    const mode = ["sliders", "checklist", "qa"].includes(req.body.mode) ? req.body.mode : "sliders";
    const qa = mode === "qa" && Array.isArray(req.body.qa)
      ? req.body.qa.slice(0, 30).map((x) => ({ q: String((x && x.q) || "").slice(0, 300), a: String((x && x.a) || "").slice(0, 1000), note: String((x && x.note) || "").slice(0, 600), score: Number.isFinite(Number(x && x.score)) ? Number(x.score) : null }))
      : undefined;
    t.scores.push({ member, mode, criteria: Object.fromEntries(entries), ...(qa ? { qa } : {}), pct: pctScore, notes: String(req.body.notes || "").slice(0, 600), at: new Date().toISOString() });
    t.avgScore = Math.round(t.scores.reduce((s, x) => s + x.pct, 0) / t.scores.length);
    t.status = "in_progress";

    // Keep candidate app members synced
    if (!Array.isArray(t.members)) t.members = [];
    if (!t.members.includes(member)) t.members.push(member);

    H.audit(app, member, "Technical score", `${pctScore}% (panel average ${t.avgScore}%)`);
    app.markModified("hiring");
    await app.save();

    // Persist this member to the panel in HiringSetup so future candidates have this member in dropdown
    try {
      const setup = await getSetup(req.companyId);
      let targetPanel = setup.panels.find((p) => String(p._id) === String(t.panelId))
        || setup.panels.find((p) => p.name && p.name.toLowerCase() === (t.panelName || "").toLowerCase())
        || setup.panels.find((p) => p.isFloater)
        || setup.panels[0];
      if (!targetPanel) {
        targetPanel = { name: t.panelName || "General Floater Panel", specialty: "General", keywords: "", isFloater: true, members: [] };
        setup.panels.push(targetPanel);
      }
      if (targetPanel && !targetPanel.members.some((m) => m.name && m.name.toLowerCase() === member.toLowerCase())) {
        targetPanel.members.push({ name: member });
        await setup.save();
      }
    } catch (saveSetupErr) {
      logger.warn(`Could not auto-add member to setup: ${saveSetupErr.message}`);
    }

    res.json({ technical: t });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not save the score." }));
  }
});

// POST /applications/:id/technical-complete { decision?: "pass"|"reject", notes } - "Save & Proceed to HR"
companyRouter.post("/applications/:id/technical-complete", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "technical" || !app.hiring.technical) return res.status(400).json({ message: "This candidate is not in the technical round." });
    const t = app.hiring.technical;
    const attErr = technicalAttendanceError(t);
    if (attErr) return res.status(400).json({ message: attErr });
    if (!t.scores || t.scores.length === 0) return res.status(400).json({ message: "Add at least one panel score first." });
    const setup = await getSetup(req.companyId);
    const company = await Company.findById(req.companyId).select("companyName").lean();
    const cutoff = H.forJob(setup, app.jobId).technicalCutoffPct || 60;
    const decision = req.body.decision === "reject" ? "reject" : req.body.decision === "pass" ? "pass" : (t.avgScore >= cutoff ? "pass" : "reject");
    // Every round decision must carry a reason: Reason of Selection (pass) or Reason of Rejection (reject).
    const reason = String(req.body.reason || "").replace(/\s+/g, " ").trim().slice(0, 800);
    if (reason.length < 5) return res.status(400).json({ message: decision === "pass" ? "Please record the reason of selection." : "Please record the reason of rejection." });
    t.decision = decision;
    t.decisionReason = reason;
    t.reasonType = decision === "pass" ? "selection" : "rejection";
    t.status = "completed";
    t.completedAt = new Date().toISOString();
    t.consensusNotes = String(req.body.notes || t.consensusNotes || "").slice(0, 800);
    H.audit(app, "Panel", "Technical decision", `${decision.toUpperCase()} - panel average ${t.avgScore}% (cutoff ${cutoff}%) - ${decision === "pass" ? "Reason of selection" : "Reason of rejection"}: ${reason.slice(0, 150)}`);
    const email = app.candidateId?.email, name = app.candidateId?.stage1?.fullName;
    if (decision === "pass") {
      const nxt = H.nextRound(H.forJob(setup, app.jobId), "technical");
      await enterRound(app, nxt, req.companyId);
      await H.notifyCandidate(app, { title: `Technical round complete - ${company?.companyName || "employer"}`, message: nxt === "approval" ? "You cleared the technical round. Your profile is now with management for final approval." : `You cleared the technical round. The ${roundWord(nxt, setup)} is next - we'll be in touch shortly.`, companyName: company?.companyName || "", email, name });
    } else {
      setRejectedWithReason(app, "technical", reason);
      await H.notifyCandidate(app, { title: `Update on your ${company?.companyName || "employer"} application`, message: "Thank you for interviewing with us. After careful review of the technical round, we are not able to move your application forward for this opening. We will keep your profile for future openings.", companyName: company?.companyName || "", email, name });
    }
    app.markModified("hiring");
    await app.save();
    res.json({ stage: app.hiring.stage, technical: t });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not complete the technical round." }));
  }
});

// POST /hr/allocate { applicationIds?, jobId? } - (re)assign HRs by city / specialty for candidates waiting at the HR round
// ---- HR executive logins: preview, confirm and one-click auto-assign
const hrCandidatesWaiting = async (req) => {
  const apps = await loadApps(req.companyId, Array.isArray(req.body.applicationIds) && req.body.applicationIds.length ? { ids: req.body.applicationIds } : { jobId: req.body.jobId || undefined });
  return apps.filter((a) => a.hiring?.stage === "hr" && !a.hiring?.hr?.hrId);
};
const hrCard = (u, load, after) => ({ id: String(u._id), name: u.name, city: u.city || "", expertise: u.expertise || "", limit: Number(u.interviewLimit) || 0, load: load[String(u._id)] || 0, after: after[String(u._id)] || 0, full: HRA.isFull(u, after) });

// POST /hr/preview { applicationIds?, jobId? } - who the system would give each waiting candidate to (nothing is saved or sent)
companyRouter.post("/hr/preview", async (req, res) => {
  try {
    const logins = await HRA.hrLogins(req.companyId);
    if (!logins.length) return res.status(400).json({ message: "Add HR executive logins first (Settings > Team Logins)." });
    const setup = await getSetup(req.companyId);
    const apps = await hrCandidatesWaiting(req);
    const load = await HRA.hrLoadMap(req.companyId);
    const after = { ...load };
    const items = apps.map((a) => {
      const pick = HRA.pickHrLogin(a.candidateId, logins, after);
      if (pick) after[String(pick.user._id)] = (after[String(pick.user._id)] || 0) + 1;
      const c = a.candidateId && a.candidateId._id ? a.candidateId : {};
      return { id: String(a._id), name: c.stage1?.fullName || "Candidate", city: c.stage1?.city || "", jobId: a.jobId || "", hrId: pick ? String(pick.user._id) : "", hrName: pick ? pick.user.name : "", reason: pick ? pick.reason : "No HR is free" };
    });
    res.json({ mode: HRA.modeOf(setup), items, hrs: logins.map((u) => hrCard(u, load, after)) });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not preview the HR allocation." }));
  }
});

// POST /hr/confirm { assignments: [{ applicationId, hrId }], force? } - the admin confirms (or changes) who takes each candidate
companyRouter.post("/hr/confirm", async (req, res) => {
  try {
    if (!canAdmin(req)) return res.status(403).json({ message: "Only the company admin (or backup admin) can allocate candidates to HR." });
    const list = (Array.isArray(req.body.assignments) ? req.body.assignments : []).filter((x) => x && x.applicationId && x.hrId).slice(0, 200);
    if (!list.length) return res.status(400).json({ message: "Choose at least one candidate and an HR." });
    const logins = await HRA.hrLogins(req.companyId);
    const byId = new Map(logins.map((u) => [String(u._id), u]));
    const apps = await loadApps(req.companyId, { ids: list.map((x) => String(x.applicationId)) });
    const appById = new Map(apps.map((a) => [String(a._id), a]));
    const load = await HRA.hrLoadMap(req.companyId);
    const plan = [];
    for (const x of list) {
      const app = appById.get(String(x.applicationId));
      const user = byId.get(String(x.hrId));
      if (!app || app.hiring?.stage !== "hr") return res.status(400).json({ message: "Only candidates in the HR round can be allocated." });
      if (!user) return res.status(400).json({ message: "That HR login is not active." });
      if (app.hiring?.hr?.assessment) return res.status(400).json({ message: `${app.candidateId?.stage1?.fullName || "A candidate"} already has an HR decision, so the HR cannot be changed.` });
      const cur = String(app.hiring?.hr?.hrId || "");
      if (cur === String(user._id)) continue;
      if (cur && load[cur]) load[cur] -= 1;
      plan.push({ app, user });
      load[String(user._id)] = (load[String(user._id)] || 0) + 1;
    }
    const full = [...new Set(plan.filter((p) => HRA.isFull(p.user, load) && (load[String(p.user._id)] || 0) > Number(p.user.interviewLimit)).map((p) => p.user.name))];
    if (full.length && !req.body.force) return res.status(409).json({ needsForce: true, full, message: `${full.join(", ")} would go over their interview limit. Confirm again to allocate anyway.` });
    const by = req.companyUser ? req.companyUser.name : "Company admin";
    const co = await Company.findById(req.companyId).select("companyName").lean().catch(() => null);
    const per = new Map();
    for (const { app, user } of plan) {
      HRA.assignHr(app, user, by, app.hiring?.hr?.proposedHrId === String(user._id) ? "confirmed" : "chosen by admin");
      await app.save();
      per.set(String(user._id), { user, n: ((per.get(String(user._id)) || {}).n || 0) + 1 });
    }
    for (const { user, n } of per.values()) HRA.notifyHr(user, n, co && co.companyName).catch(() => {});
    res.json({ assigned: plan.length });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not confirm the HR allocation." }));
  }
});

companyRouter.post("/hr/allocate", async (req, res) => {
  const setup = await getSetup(req.companyId);
  const logins = await HRA.hrLogins(req.companyId);
  if (logins.length) {
    // Same matching as the preview, applied straight away.
    const waiting = await hrCandidatesWaiting(req);
    const load = await HRA.hrLoadMap(req.companyId);
    const by = req.companyUser ? req.companyUser.name : "Company admin";
    const co = await Company.findById(req.companyId).select("companyName").lean().catch(() => null);
    const per = new Map();
    let n = 0;
    for (const app of waiting) {
      const pick = HRA.pickHrLogin(app.candidateId, logins, load);
      if (!pick) continue;
      load[String(pick.user._id)] = (load[String(pick.user._id)] || 0) + 1;
      HRA.assignHr(app, pick.user, by, `automatic - ${pick.reason}`);
      await app.save();
      n += 1;
      per.set(String(pick.user._id), { user: pick.user, n: ((per.get(String(pick.user._id)) || {}).n || 0) + 1 });
    }
    for (const { user, n: c } of per.values()) HRA.notifyHr(user, c, co && co.companyName).catch(() => {});
    return res.json({ assigned: n });
  }
  if (!setup.hrs.length) return res.status(400).json({ message: "Add at least one HR first." });
  let apps = await loadApps(req.companyId, Array.isArray(req.body.applicationIds) && req.body.applicationIds.length ? { ids: req.body.applicationIds } : { jobId: req.body.jobId || undefined });
  apps = apps.filter((a) => a.hiring?.stage === "hr" && !a.hiring?.hr?.hrId);
  const all = await loadApps(req.companyId);
  const load = {};
  all.forEach((a) => { const hid = a.hiring?.hr?.hrId; if (hid && a.hiring?.stage === "hr") load[hid] = (load[hid] || 0) + 1; });
  for (const app of apps) {
    const hr = H.pickHr(app.candidateId, setup.hrs, load);
    if (!hr) continue;
    load[String(hr._id)] = (load[String(hr._id)] || 0) + 1;
    app.hiring.hr = { ...(app.hiring.hr || {}), hrId: String(hr._id), hrName: hr.name, hrRole: hr.role, status: "pending" };
    H.audit(app, "System", "HR assigned", hr.name);
    app.markModified("hiring");
    await app.save();
  }
  res.json({ assigned: apps.length });
});

// ---------------------------------------------------------------- Offer approval: HR drafts, admin approves, HR sends
// status: draft -> pending (sent for approval) -> approved | changes | rejected -> sent. The letter cannot go out unless it is approved and unchanged.
const offerSnapshot = (app) => {
  const hr = app.hiring?.hr || {};
  const p = hr.offerProposal || {};
  return JSON.stringify([p.designation || "", p.department || "", p.workLocation || "", p.proposedDoj || "", p.validTill || "", p.template || "", Array.isArray(p.extraTerms) ? p.extraTerms : [], Number(hr.offeredCtc) || 0]);
};
const offerReady = (app) => {
  const hr = app.hiring?.hr || {};
  const p = hr.offerProposal || {};
  if (!p.designation || !validateJoiningDate(p.proposedDoj).ok) return "The offer details are incomplete: add the designation, department, location, joining date and validity date.";
  if (!(Number(hr.offeredCtc) > 0)) return "Enter the offered CTC (LPA) first.";
  return "";
};
const flowOf = (app) => app.hiring.offerFlow || { status: "draft", version: 0, history: [] };
const flowLog = (flow, by, action, note) => ({ ...flow, history: [...(flow.history || []).slice(-19), { at: new Date().toISOString(), by, action, note: String(note || "").slice(0, 300) }] });
const adminIds = async (companyId) => {
  try { return ((await CompanyUser.find({ companyId, active: true, $or: [{ role: "branch_admin" }, { isBackupAdmin: true }] }).select("_id").lean()) || []).map((u) => u._id); } catch (_) { return []; }
};

// PUT /applications/:id/offer/edit { offerProposal, offeredCtc } - HR changes the letter details. An approved letter that changes goes back for approval.
companyRouter.put("/applications/:id/offer/edit", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "approval") return res.status(400).json({ message: "The offer can only be edited while the candidate is waiting for approval." });
    const op = validateOfferProposal(req.body.offerProposal);
    if (!op.ok) return res.status(400).json({ message: op.message });
    const ctc = Number(req.body.offeredCtc);
    if (!(ctc > 0) || ctc > 1000) return res.status(400).json({ message: "Enter the offered CTC in LPA." });
    if (op.data.template === "custom" && !(await HiringOfferTemplate.exists({ companyId: req.companyId }))) return res.status(400).json({ message: "You chose your own offer letter file, but none is uploaded yet." });
    const by = req.companyUser ? req.companyUser.name : "HR";
    const h = H.ensureHiring(app);
    const flow = flowOf(app);
    h.hr = { ...(h.hr || {}), offeredCtc: ctc, offerProposal: { ...op.data, proposedBy: (h.hr && h.hr.hrName) || by, at: new Date().toISOString() } };
    const wasApproved = flow.status === "approved" || flow.status === "pending";
    h.offerFlow = flowLog({ ...flow, status: wasApproved ? "pending" : flow.status, ...(wasApproved ? { comment: "", approvedSnapshot: "" } : {}) }, by, wasApproved ? "Edited - sent back for approval" : "Edited", "");
    H.audit(app, by, "Offer details edited", wasApproved ? "back to Pending approval" : "");
    app.markModified("hiring");
    await app.save();
    res.json({ offerFlow: h.offerFlow, hr: h.hr });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not save the offer details." }));
  }
});

// POST /applications/:id/offer/submit - HR sends the drafted letter to the admin for approval
companyRouter.post("/applications/:id/offer/submit", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "approval") return res.status(400).json({ message: "This candidate is not waiting for an offer." });
    const flow = flowOf(app);
    if (!["draft", "changes"].includes(flow.status)) return res.status(400).json({ message: flow.status === "pending" ? "This offer is already with the admin for approval." : flow.status === "approved" ? "This offer is already approved - send it to the candidate." : "This offer cannot be submitted now." });
    const problem = offerReady(app);
    if (problem) return res.status(400).json({ message: problem });
    if (app.hiring.hr && app.hiring.hr.bgv && app.hiring.hr.bgv.status === "failed") return res.status(409).json({ message: bgvGate(app).message, code: "BGV_FAILED", bgvStatus: "failed" });
    const by = req.companyUser ? req.companyUser.name : "HR";
    const h = H.ensureHiring(app);
    h.offerFlow = flowLog({ ...flow, status: "pending", version: (Number(flow.version) || 0) + 1, submittedAt: new Date().toISOString(), submittedBy: by, comment: "", approvedSnapshot: "" }, by, "Sent for approval", "");
    H.audit(app, by, "Offer sent for approval", `${h.hr.offerProposal.designation} - ${h.hr.offeredCtc} LPA`);
    app.markModified("hiring");
    await app.save();
    const waitMsg = `${by} sent the offer for ${app.candidateId?.stage1?.fullName || "a candidate"} for approval.`;
    pushInbox(await adminIds(req.companyId), { title: "Offer waiting for your approval", message: waitMsg }).catch(() => {});
    try { await Notification.create({ recipientType: "company", recipientId: String(req.companyId), title: "Offer waiting for your approval", message: waitMsg, type: "application_update" }); } catch (_) { /* bell notice is best effort */ }
    res.json({ offerFlow: h.offerFlow });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not send the offer for approval." }));
  }
});

// POST /applications/:id/offer/review { decision: "approve"|"changes"|"reject", comment } - the admin's decision on the drafted offer
companyRouter.post("/applications/:id/offer/review", async (req, res) => {
  try {
    if (!canAdmin(req)) return res.status(403).json({ message: "Offers are approved by the company admin (or the backup admin)." });
    const decision = ["approve", "changes", "reject"].includes(req.body.decision) ? req.body.decision : null;
    if (!decision) return res.status(400).json({ message: "Choose Approve, Request changes or Reject." });
    const comment = String(req.body.comment || "").replace(/\s+/g, " ").trim().slice(0, 600);
    if (decision !== "approve" && comment.length < 5) return res.status(400).json({ message: decision === "changes" ? "Tell HR what to change (at least 5 characters)." : "Please record the reason for rejecting this offer." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "approval") return res.status(400).json({ message: "This candidate is not waiting for an offer approval." });
    const flow = flowOf(app);
    if (flow.status !== "pending") return res.status(400).json({ message: "This offer has not been sent for approval." });
    const by = req.companyUser ? req.companyUser.name : "Company admin";
    const h = H.ensureHiring(app);
    const now = new Date().toISOString();
    const hrOwner = h.hr && h.hr.hrId;
    const candName = app.candidateId?.stage1?.fullName || "the candidate";
    if (decision === "approve") {
      h.offerFlow = flowLog({ ...flow, status: "approved", reviewedAt: now, reviewedBy: by, comment, approvedSnapshot: offerSnapshot(app) }, by, "Approved", comment);
      h.approval = { ...(h.approval || {}), selected: true, selectedAt: now, selectedBy: by };
      H.audit(app, by, "Offer approved", "HR can now send it to the candidate");
      if (hrOwner) pushInbox([hrOwner], { title: "Offer approved", message: `The offer for ${candName} is approved. Open it and send it to the candidate.` }).catch(() => {});
    } else if (decision === "changes") {
      h.offerFlow = flowLog({ ...flow, status: "changes", reviewedAt: now, reviewedBy: by, comment }, by, "Changes requested", comment);
      H.audit(app, by, "Offer changes requested", comment);
      if (hrOwner) pushInbox([hrOwner], { title: "Offer needs changes", message: `${candName}: ${comment}` }).catch(() => {});
    } else {
      h.offerFlow = flowLog({ ...flow, status: "rejected", reviewedAt: now, reviewedBy: by, comment }, by, "Rejected", comment);
      h.approval = { decision: "reject", at: now, by, reason: comment };
      H.setStage(app, "rejected");
      h.rejection = { at: now, round: "approval", reason: comment, futurePool: true };
      H.audit(app, by, "Offer rejected", `Reason of rejection: ${comment}`);
      const co = await Company.findById(req.companyId).select("companyName").lean().catch(() => null);
      const companyName = (co && co.companyName) || "the employer";
      await H.notifyCandidate(app, { title: `Update on your ${companyName} application`, message: "Thank you for going through every round with us. After careful review, we are not able to offer you this position. We will keep your profile for future roles.", companyName, email: app.candidateId?.email, name: app.candidateId?.stage1?.fullName });
      if (hrOwner) pushInbox([hrOwner], { title: "Offer rejected", message: `${candName}: ${comment}` }).catch(() => {});
    }
    app.markModified("hiring");
    await app.save();
    res.json({ offerFlow: h.offerFlow, stage: h.stage });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not record the decision." }));
  }
});

// POST /applications/:id/offer/send - HR sends the approved letter to the candidate (nobody else can, and only if it is unchanged since approval)
companyRouter.post("/applications/:id/offer/send", async (req, res) => {
  try {
    if (!isHrLogin(req)) return res.status(403).json({ message: "The HR executive sends the offer after you approve it." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "approval") return res.status(400).json({ message: "This candidate is not waiting for an offer." });
    const flow = flowOf(app);
    if (flow.status !== "approved") return res.status(400).json({ message: "The offer must be approved by the admin before it can be sent." });
    if (flow.approvedSnapshot !== offerSnapshot(app)) {
      app.hiring.offerFlow = flowLog({ ...flow, status: "pending", approvedSnapshot: "" }, "System", "Changed after approval", "sent back for approval");
      app.markModified("hiring");
      await app.save();
      return res.status(409).json({ message: "The offer was changed after it was approved, so it needs approval again." });
    }
    const err0 = offerReady(app);
    if (err0) return res.status(400).json({ message: err0 });
    const gate = bgvGate(app, { conditional: req.body && req.body.conditional === true });
    if (!gate.ok) return res.status(409).json({ message: gate.message, code: gate.code, bgvStatus: gate.status });
    const co = await Company.findById(req.companyId).select("companyName stage9 jobId jdPublished").lean();
    const titles = await jobTitles(co, [app]);
    const by = req.companyUser ? req.companyUser.name : "HR";
    if (gate.conditional) H.audit(app, by, "Offer sent subject to BGV", `BGV status: ${gate.status}`);
    const out = await releaseOffer(app, { titles, companyName: (co && co.companyName) || "the employer", byName: by, bgv: gate });
    app.hiring.offerFlow = flowLog({ ...flowOf(app), status: "sent", sentAt: new Date().toISOString(), sentBy: by }, by, "Sent to candidate", `${out.role} - ${out.ctc} LPA`);
    app.markModified("hiring");
    await app.save();
    res.json({ offerFlow: app.hiring.offerFlow, offer: app.hiring.offer });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not send the offer." }));
  }
});


// POST /applications/:id/bgv { status: "in_progress"|"verified"|"failed", note } - BGV step between HR and final approval
companyRouter.post("/applications/:id/bgv", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "approval" || !app.hiring.hr?.bgv) return res.status(400).json({ message: "This candidate has no BGV pending." });
    const status = ["in_progress", "verified", "failed"].includes(req.body.status) ? req.body.status : null;
    if (!status) return res.status(400).json({ message: "Choose a BGV status." });
    const b = app.hiring.hr.bgv;
    b.status = status;
    b.note = String(req.body.note || "").slice(0, 400);
    b.updatedAt = new Date().toISOString();
    H.audit(app, "Recruiter", "BGV " + status.replace("_", " "), `${b.label}${b.note ? ` - ${b.note}` : ""}`);
    app.markModified("hiring");
    await app.save();
    res.json({ bgv: b });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not update BGV." }));
  }
});

// POST /applications/:id/exam-review { action: "open"|"confirm" } - results are only shown once the company asks to view them
companyRouter.post("/applications/:id/exam-review", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    const e = app?.hiring?.exam;
    if (!app || !e || !e.completedAt) return res.status(400).json({ message: "This assessment has not been submitted yet." });
    if (req.body.action === "confirm") {
      if (!e.evaluatedAt) {
        const by = req.companyUser?.name || req.companyUser?.email || "Recruiter";
        e.evaluatedAt = new Date().toISOString(); e.evaluatedBy = by;
        if (req.body.remarks) e.evaluationRemarks = String(req.body.remarks).replace(/\s+/g, " ").trim().slice(0, 500);
        H.audit(app, by, "Assessment evaluated", `${e.score}%`);
      }
      if (!e.reviewOpenedAt) e.reviewOpenedAt = e.evaluatedAt;
    } else if (!e.reviewOpenedAt) {
      e.reviewOpenedAt = new Date().toISOString();
      H.audit(app, "Recruiter", "Assessment results opened", "");
    }
    app.markModified("hiring");
    await app.save();
    res.json({ exam: { ...e, answers: undefined } });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not update the review." }));
  }
});

// POST /applications/:id/hr-schedule { mode: telephonic|virtual|offline, type: standard|additional, scheduledAt, meetingLink?, phone? }
// Books the HR interview and tells the candidate (in-app + email) before the HR decision / offer step.
// Background verification (BGV) method the HR team picks when recommending a hire
const BGV_METHODS = {
  digital: { label: "Digital verification via Talentera", candidateNote: "your Talentera-verified profile (identity, certificates, assessments) is used, so no extra paperwork is needed." },
  in_person: { label: "In-person verification at the company", candidateNote: "please carry your original documents when the company asks you to visit." },
  onboarding: { label: "BGV during onboarding", candidateNote: "verification will be completed after you join, as part of onboarding." },
};
const HR_MODES = { telephonic: "Telephonic", virtual: "Virtual (camera on)", offline: "In person / walk-in" };
const HR_TYPES = { standard: "Standard HR round", additional: "Additional HR round" };
companyRouter.post("/applications/:id/hr-schedule", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "hr") return res.status(400).json({ message: "This candidate is not in the HR round." });
    const mode = HR_MODES[req.body.mode] ? req.body.mode : null;
    const type = HR_TYPES[req.body.type] ? req.body.type : "standard";
    if (!mode) return res.status(400).json({ message: "Choose the interview mode: Telephonic, Virtual or In person." });
    const at = req.body.scheduledAt ? new Date(req.body.scheduledAt) : null;
    if (!at || Number.isNaN(at.getTime())) return res.status(400).json({ message: "Enter the HR interview date and time." });
    const setup = await getSetup(req.companyId);
    const company = await Company.findById(req.companyId).select("companyName").lean();
    const link = String(req.body.meetingLink || "").trim().slice(0, 400);
    if (link && !/^https?:\/\//i.test(link)) return res.status(400).json({ message: "The meeting link must start with http:// or https://" });
    const iv = {
      mode, modeLabel: HR_MODES[mode], type, typeLabel: HR_TYPES[type], scheduledAt: at.toISOString(),
      meetingLink: mode === "virtual" ? link : "",
      phone: mode === "telephonic" ? String(req.body.phone || "").slice(0, 30) : "",
      office: mode === "offline" ? String(req.body.address || app.hiring.hr?.interview?.office || setup.officeAddress || "").trim().slice(0, 300) : "",
      documentsToCarry: mode === "offline" ? setup.documentsToCarry || "" : "",
      scheduledBy: "Recruiter", scheduledOn: new Date().toISOString(),
    };
    app.hiring.hr = { ...(app.hiring.hr || {}), interview: iv, joinedAt: null, panelJoinedAt: null, panelStarts: {}, rescheduleRequest: null };
    IT.clearOpenTimes(app.hiring, "hr");
    H.audit(app, "Recruiter", "HR interview scheduled", `${iv.typeLabel} - ${iv.modeLabel} - ${at.toISOString()}`);
    app.markModified("hiring");
    await app.save();
    const name = app.candidateId?.stage1?.fullName;
    const whenText = H.formatIst(at);
    await H.notifyCandidate(app, {
      title: `HR interview scheduled - ${company?.companyName || "employer"}`,
      message: `Your ${iv.typeLabel.toLowerCase()} (${iv.modeLabel}) is on ${whenText}. See Hiring Rounds for details.`,
      type: "interview_scheduled", companyName: company?.companyName || "",
      email: app.candidateId?.email, name,
      emailHtml: (ctx) => interviewEmailHtml({
        name, round: "hr", roundLabel: iv.typeLabel, companyName: company?.companyName, whenText, walkIn: mode === "offline", phoneCall: mode === "telephonic", phone: iv.phone, address: iv.office, link: iv.meetingLink,
        documents: iv.documentsToCarry, interviewer: app.hiring.hr.hrName, durationMin: setup.hrDurationMin, company: ctx.companyInfo, role: ctx.role,
        intro: `Your <strong>HR interview</strong> with <strong>${K.esc(company?.companyName || "the employer")}</strong> is confirmed. Please be ready to talk about your experience, expected salary, notice period and preferred shifts.`,
      }),
    });
    { const r = app.hiring.hr || {}; pushInbox(Array.isArray(r.assignedMemberIds) && r.assignedMemberIds.length ? r.assignedMemberIds : [r.assignedMemberId], { title: "HR interview scheduled", message: `${app.candidateId?.stage1?.fullName || "Candidate"} - ${r.interview?.scheduledAt ? H.formatIst(r.interview.scheduledAt, { dateStyle: "medium", timeStyle: "short" }) : "time updated"}.` }); }
    res.json({ hr: app.hiring.hr });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not schedule the HR interview." }));
  }
});

// POST /applications/:id/interview-timer { action: "join" | "start" | "end" } - an HR executive times their own HR interview.
// "join" = they opened the interview room: the clock starts and the candidate's side sees that HR has joined.
// (panel members use /panel/:id/start and /end). The admin sees the duration per recruiter and round.
companyRouter.post("/applications/:id/interview-timer", async (req, res) => {
  try {
    if (!isHrLogin(req)) return res.status(403).json({ message: "Only the HR executive taking the interview can time it." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "hr") return res.status(400).json({ message: "This candidate is not in the HR round." });
    const who = { round: "hr", memberId: String(req.companyUser._id), member: req.companyUser.name };
    const { action } = req.body;
    if (!["join", "start", "end"].includes(action)) return res.status(400).json({ message: "Choose join, start or end." });
    if (action !== "end" && app.hiring.hr) app.hiring.hr.panelJoinedAt = app.hiring.hr.panelJoinedAt || new Date().toISOString();
    const t = action !== "end" ? IT.startTime(app.hiring, { ...who, scheduledAt: app.hiring.hr?.interview?.scheduledAt }) : IT.endTime(app.hiring, who);
    if (!t) return res.status(400).json({ message: "Start the interview first." });
    H.audit(app, req.companyUser.name, `HR interview ${{ join: "room joined", start: "started", end: "ended" }[action]}`, "");
    app.markModified("hiring");
    await app.save();
    res.json({ time: { ...t, minutes: IT.minutesOf(t) } });
  } catch (err) { logger.error(`Interview timer: ${err.message}`); res.status(500).json({ message: "Could not save the interview time." }); }
});

// GET /hr/question-bank - the predefined HR interview questions (recruiter ticks the ones to ask)
companyRouter.get("/hr/question-bank", async (req, res) => {
  const st = await getSetup(req.companyId).catch(() => null);
  res.json({ questions: HR_QUESTION_BANK, maxManual: MAX_MANUAL, max: MAX_QUESTIONS, recommendedMin: MIN_RECOMMENDED, categories: HR_CATEGORIES, markMax: MARK_MAX, passMark: Number(st?.hrCutoffPct) > 0 ? Number(st.hrCutoffPct) : DEFAULT_HR_CUTOFF });
});

// PUT /applications/:id/hr-questions { selected: ["q1",...], custom: ["..."] } - questions for this HR interview (max 5 in total)
companyRouter.put("/applications/:id/hr-questions", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "hr") return res.status(400).json({ message: "This candidate is not in the HR round." });
    if (req.body.manual !== undefined || Array.isArray(req.body.manualList)) {
      // Standardized HR round: the 5 categories are fixed; HR may add manual questions (up to MAX_MANUAL) before the interview.
      const manualList = manualsOf(Array.isArray(req.body.manualList) ? req.body.manualList : req.body.manual);
      app.hiring.hr = { ...(app.hiring.hr || {}), questions: { manual: manualList[0] || "", manualList, categories: HR_CATEGORIES.map((c) => c.id), savedAt: new Date().toISOString() } };
      H.audit(app, app.hiring.hr.hrName || "HR", "HR questions prepared", manualList.length ? `5 standard categories + ${manualList.length} manual question${manualList.length === 1 ? "" : "s"}` : "5 standard categories");
      app.markModified("hiring");
      await app.save();
      return res.json({ questions: app.hiring.hr.questions });
    }
    const built = buildQuestionList(req.body.selected, req.body.custom);
    if (!built.ok) return res.status(400).json({ message: built.message });
    app.hiring.hr = {
      ...(app.hiring.hr || {}),
      questions: { list: built.list, remarks: [], savedAt: new Date().toISOString() },
    };
    H.audit(app, app.hiring.hr.hrName || "HR", "HR questions selected", `${built.list.length} question(s) (${built.list.filter((q) => q.custom).length} custom)`);
    app.markModified("hiring");
    await app.save();
    res.json({ questions: app.hiring.hr.questions });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not save the HR questions." }));
  }
});

// POST /applications/:id/hr-submit { culture, noticePeriod, currentCtc, expectedCtc, offeredCtc, shift, decision: hire|hold|reject, notes }
companyRouter.post("/applications/:id/hr-submit", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "hr") return res.status(400).json({ message: "This candidate is not in the HR round." });
    const decision = ["hire", "hold", "reject"].includes(req.body.decision) ? req.body.decision : null;
    if (!decision) return res.status(400).json({ message: "Choose Hire, Hold or Reject." });
    const company = await Company.findById(req.companyId).select("companyName").lean();
    // Standardized assessment: marks for the 5 mandatory categories (+ the manual question, if HR added one).
    // When a panel member has submitted the HR scorecard, those marks are the record: the admin cannot change them here.
    // The admin still sets the offered CTC (a management decision), the BGV method, the reason and the decision.
    const panelCards = (app.hiring?.hr?.panelAssessments) || [];
    const usedPa = panelCards.length ? (panelCards.find((x) => x.memberId === String(req.body.panelMemberId || "")) || panelCards[panelCards.length - 1]) : null;
    let scoreBody = req.body;
    if (usedPa) {
      const cats = {};
      Object.keys(usedPa.categories || {}).forEach((id) => { cats[id] = { ...usedPa.categories[id] }; });
      const adminOffer = req.body.categories && req.body.categories.salary ? req.body.categories.salary.offeredCtc : undefined;
      if (cats.salary && adminOffer !== undefined && adminOffer !== null && adminOffer !== "") cats.salary.offeredCtc = adminOffer;
      scoreBody = { ...req.body, categories: cats, manuals: Array.isArray(usedPa.manuals) && usedPa.manuals.length ? usedPa.manuals.map((m) => ({ score: m.score, remarks: m.remarks })) : (usedPa.manual ? [{ score: usedPa.manual.score, remarks: usedPa.manual.remarks }] : (req.body.manuals || (req.body.manual ? [req.body.manual] : []))) };
    }
    const scored = scoreHrAssessment(scoreBody, app.hiring?.hr?.questions);
    if (!scored.ok) return res.status(400).json({ message: scored.message });
    const A = scored.data;
    const hrSetup = await getSetup(req.companyId);
    const hrCutoff = Number(H.forJob(hrSetup, app.jobId).hrCutoffPct) > 0 ? Number(H.forJob(hrSetup, app.jobId).hrCutoffPct) : DEFAULT_HR_CUTOFF;
    const belowPass = A.pct < hrCutoff;
    const current = A.categories.salary.currentCtc, expected = A.categories.salary.expectedCtc, offered = A.categories.salary.offeredCtc;
    if (decision === "hire" && !offered) return res.status(400).json({ message: "Enter the CTC you will offer (LPA) before recommending a hire." });
    const bgvKey = BGV_METHODS[req.body.bgvMethod] ? req.body.bgvMethod : "";
    if (decision === "hire" && !bgvKey) return res.status(400).json({ message: "Select the BGV method (Digital via Talentera, In-person at company, or During onboarding) before recommending a hire." });
    const decisionReason = String(req.body.decisionReason || "").trim().slice(0, 800);
    if ((decision === "hire" || decision === "reject") && decisionReason.length < 5) {
      return res.status(400).json({ message: decision === "hire" ? "Please record the reason for selecting this candidate." : "Please record the reason for rejecting this candidate." });
    }
    if (decision === "hire" && belowPass && decisionReason.length < 15) {
      return res.status(400).json({ message: `The HR score (${A.pct}%) is below the pass mark (${hrCutoff}%). To recommend a hire anyway, write the reason for the exception (at least 15 characters).` });
    }
    let proposal = null;
    if (decision === "hire") {
      const op = validateOfferProposal(req.body.offerProposal);
      if (!op.ok) return res.status(400).json({ message: op.message });
      if (op.data.template === "custom" && !(await HiringOfferTemplate.exists({ companyId: req.companyId }))) return res.status(400).json({ message: "You chose your own offer letter file, but none is uploaded yet. Upload it in Setup, or pick a built-in layout." });
      proposal = { ...op.data, proposedBy: app.hiring.hr?.hrName || "HR", at: new Date().toISOString() };
    }
    const flags = hrFlags(A.categories);
    if (belowPass) flags.push(`HR score ${A.pct}% is below the pass mark of ${hrCutoff}%`);
    const cultureFit = A.categories.fit.score;
    const shiftLabel = A.categories.shift.shift, noticeText = `${A.categories.notice.noticeDays} days`;
    app.hiring.hr = {
      ...(app.hiring.hr || {}),
      cultureFit, noticePeriod: noticeText, currentCtc: current, expectedCtc: expected, offeredCtc: offered,
      shift: shiftLabel, notes: String(req.body.notes || "").slice(0, 800), flags,
      decisionReason, reasonType: decision === "hire" ? "selection" : decision === "reject" ? "rejection" : "hold",
      assessment: { ...A, passMark: hrCutoff, passed: !belowPass, at: new Date().toISOString(), ...(usedPa ? { panelMember: usedPa.memberName } : {}) },
      decision, status: "completed", completedAt: new Date().toISOString(),
      ...(proposal ? { offerProposal: proposal } : {}),
      bgv: bgvKey
        ? { method: bgvKey, label: BGV_METHODS[bgvKey].label, at: new Date().toISOString(), status: bgvKey === "onboarding" ? "deferred" : (bgvKey === "digital" && app.candidateId?.isVerified ? "verified" : "pending") }
        : (app.hiring.hr?.bgv || null),
    };
    if (isHrLogin(req)) IT.endTime(app.hiring, { round: "hr", memberId: String(req.companyUser._id), member: req.companyUser.name, by: "feedback" });
    H.audit(app, app.hiring.hr.hrName || "HR", "HR decision", `${decision.toUpperCase()} - HR score ${A.total}/${A.outOf} (${A.pct}%)${offered ? ` - offer ${offered} LPA` : ""}${decisionReason ? ` - ${decisionReason.slice(0, 120)}` : ""}`);
    const email = app.candidateId?.email, name = app.candidateId?.stage1?.fullName;
    if (decision === "hire") {
      if (proposal && (await HRA.hrLogins(req.companyId)).length) app.hiring.offerFlow = { status: "draft", version: 0, history: [] };
      const afterHr = H.nextRound(H.forJob(hrSetup, app.jobId), "hr");
      if (afterHr !== "approval") await enterRound(app, afterHr, req.companyId); else H.setStage(app, "approval");
      await H.notifyCandidate(app, { title: `HR round complete - ${company?.companyName || "employer"}`, message: `Your HR round is complete. ${afterHr === "approval" ? "Your profile is now with management for final approval." : `The ${roundWord(afterHr, hrSetup)} is next - we'll share the schedule soon.`} Background verification: ${BGV_METHODS[bgvKey].label} - ${BGV_METHODS[bgvKey].candidateNote}`, companyName: company?.companyName || "", email, name });
    } else if (decision === "hold") {
      H.setStage(app, "hold");
      await H.notifyCandidate(app, { title: `Update from ${company?.companyName || "employer"}`, message: "Your application is on hold for now. We will update you as soon as the process moves ahead.", companyName: company?.companyName || "", email, name });
    } else {
      setRejectedWithReason(app, "hr", app.hiring.hr.decisionReason || app.hiring.hr.notes || "Not recommended after HR round");
      await H.notifyCandidate(app, { title: `Update on your ${company?.companyName || "employer"} application`, message: "Thank you for your time. After careful review of the HR round, we are not able to move your application forward for this opening. We will keep your profile for future openings.", companyName: company?.companyName || "", email, name });
    }
    app.markModified("hiring");
    await app.save();
    res.json({ stage: app.hiring.stage, hr: app.hiring.hr });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not save the HR round." }));
  }
});

// ---------------------------------------------------------------- Extra interview rounds (company-defined)
/** Active panel members of this company for the given ids (max 6). */
async function panelMembersFor(companyId, ids) {
  const want = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((x) => /^[a-f0-9]{24}$/i.test(x)))].slice(0, 6);
  const out = [];
  for (const id of want) {
    const m = await CompanyUser.findOne({ _id: id, companyId, role: "panel_member", active: true });
    if (m) out.push(m);
  }
  return out;
}
/** Put the chosen interviewers on the candidate's current extra round and tell them. Returns false when a member was not found. */
async function assignCustomMembers(app, companyId, ids, by) {
  const members = await panelMembersFor(companyId, ids);
  if (members.length !== new Set((ids || []).map(String)).size) return false;
  // an interviewer's limit covers every interview they hold: Technical, HR and extra rounds (this candidate does not count against them)
  if (members.some((m) => Number(m.interviewLimit) > 0)) {
    const flow = (await Application.find({ companyId, "hiring.stage": { $in: ["technical", "hr", "custom"] } }).select("hiring.stage hiring.technical hiring.hr hiring.custom")) || [];
    const load = PW.loadMap((Array.isArray(flow) ? flow : []).filter((a) => String(a._id) !== String(app._id)));
    const full = members.find((m) => Number(m.interviewLimit) > 0 && (load[String(m._id)] || 0) >= Number(m.interviewLimit));
    if (full) return { full: full.name, limit: full.interviewLimit };
  }
  const c = app.hiring.custom;
  c.assignedMemberIds = members.map((m) => String(m._id));
  c.assignedMemberNames = members.map((m) => m.name);
  c.assignedMemberId = c.assignedMemberIds[0] || "";
  c.assignedMemberName = c.assignedMemberNames[0] || "";
  H.audit(app, by, `${c.name} interviewers`, c.assignedMemberNames.join(", ") || "none");
  app.markModified("hiring");
  if (members.length) await pushInbox(c.assignedMemberIds, { title: `${c.name} assigned to you`, message: `${app.candidateId?.stage1?.fullName || "A candidate"} is waiting for your ${c.name.toLowerCase()}.` });
  return true;
}

// POST /applications/:id/custom-assign { memberIds } - choose who interviews this candidate in the extra round
companyRouter.post("/applications/:id/custom-assign", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "custom" || !app.hiring.custom) return res.status(400).json({ message: "This candidate is not in an extra round." });
    if (!Array.isArray(req.body.memberIds)) return res.status(400).json({ message: "Choose the interviewers." });
    const asg = await assignCustomMembers(app, req.companyId, req.body.memberIds, req.companyUser?.name || "Recruiter");
    if (asg && asg.full) return res.status(400).json({ message: `${asg.full} already has ${asg.limit} interviews (the limit). Raise the limit in Panel Member details or choose someone else.` });
    if (!asg) return res.status(404).json({ message: "A panel member was not found or is switched off." });
    await app.save();
    res.json({ custom: app.hiring.custom });
  } catch (err) { res.status(500).json((logger.error(`custom assign failed: ${err && err.message}`), { message: "Could not assign the interviewers." })); }
});

// GET /custom-rounds - the rounds the company set up and the candidates currently in an extra round
companyRouter.get("/custom-rounds", async (req, res) => {
  try {
    const company = await Company.findById(req.companyId).select("companyName jobId jdPublished stage9").lean();
    const setup = await getSetup(req.companyId);
    const all = await loadApps(req.companyId);
    const apps = all.filter((a) => a.hiring?.stage === "custom");
    const titles = await jobTitles(company, apps);
    // How often panel members add one-off rounds (this week, in total, and who), so the admin can keep an eye on it.
    const weekAgo = Date.now() - 7 * 86400000;
    const byMember = {};
    let week = 0, total = 0;
    all.forEach((a) => (Array.isArray(a.hiring?.adhocRounds) ? a.hiring.adhocRounds : []).forEach((x) => {
      total += 1; if (new Date(x.addedAt).getTime() >= weekAgo) week += 1;
      const k = x.addedBy || "Panel member"; byMember[k] = (byMember[k] || 0) + 1;
    }));
    const panelAdded = { week, total, byMember: Object.entries(byMember).map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count).slice(0, 8) };
    // One-off rounds a panel member added for a single candidate are listed too, so the admin can see, schedule and follow them.
    const rounds = [...CRN.roundsOf(setup)];
    apps.forEach((a) => {
      const c = a.hiring && a.hiring.custom;
      if (c && c.adhoc && !rounds.some((r) => r.id === c.roundId)) rounds.push({ id: c.roundId, name: c.name, description: c.description || "", after: "", mode: c.mode || "online", durationMin: c.durationMin || 30, cutoffPct: c.cutoffPct || 60, enabled: true, adhoc: true, addedBy: c.addedBy || "" });
    });
    res.json({ rounds, modes: CRN.MODES, panelCanAddRounds: setup.panelCanAddRounds !== false, panelAdded, items: apps.map((a) => shapeApp(a, titles)) });
  } catch (err) { res.status(500).json((logger.error(`custom rounds list failed: ${err && err.message}`), { message: "Could not load the extra rounds." })); }
});

// POST /applications/:id/custom-schedule { scheduledAt, mode, meetingLink?, phone?, location? }
companyRouter.post("/applications/:id/custom-schedule", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "custom" || !app.hiring.custom) return res.status(400).json({ message: "This candidate is not in an extra round." });
    const c = app.hiring.custom;
    const mode = CRN.MODES[req.body.mode] ? req.body.mode : c.mode;
    const at = req.body.scheduledAt ? new Date(req.body.scheduledAt) : null;
    if (!at || Number.isNaN(at.getTime())) return res.status(400).json({ message: "Enter the date and time for this round." });
    if (at.getTime() < Date.now() - 5 * 60 * 1000) return res.status(400).json({ message: "Pick a date and time that has not passed." });
    const setup = await getSetup(req.companyId);
    const link = String(req.body.meetingLink || "").trim().slice(0, 400);
    if (link && !/^https?:\/\//i.test(link)) return res.status(400).json({ message: "The meeting link must start with http:// or https://" });
    const iv = {
      mode, modeLabel: CRN.MODES[mode], scheduledAt: at.toISOString(),
      meetingLink: mode === "online" ? link : "",
      phone: mode === "phone" ? String(req.body.phone || "").slice(0, 30) : "",
      location: mode === "offline" ? String(req.body.location || setup.officeAddress || "").slice(0, 300) : "",
      scheduledBy: req.companyUser?.name || "Recruiter", scheduledOn: new Date().toISOString(),
    };
    if (Array.isArray(req.body.assignedMemberIds)) {
      const asg = await assignCustomMembers(app, req.companyId, req.body.assignedMemberIds, iv.scheduledBy);
      if (asg && asg.full) return res.status(400).json({ message: `${asg.full} already has ${asg.limit} interviews (the limit). Raise the limit in Panel Member details or choose someone else.` });
      if (!asg) return res.status(404).json({ message: "A panel member was not found or is switched off." });
    }
    const rescheduled = !!c.interview;
    c.interview = iv;
    c.joinedAt = null;
    c.panelJoinedAt = null;
    c.panelStarts = {}; IT.clearOpenTimes(app.hiring, "custom");
    c.rescheduleRequest = null;
    c.status = "scheduled";
    H.audit(app, iv.scheduledBy, rescheduled ? `${c.name} rescheduled` : `${c.name} scheduled`, `${iv.modeLabel} - ${at.toISOString()}`);
    app.markModified("hiring");
    await app.save();
    const company = await Company.findById(req.companyId).select("companyName").lean();
    const whenText = H.formatIst(at);
    if (Array.isArray(c.assignedMemberIds) && c.assignedMemberIds.length) await pushInbox(c.assignedMemberIds, { title: `${c.name} ${rescheduled ? "rescheduled" : "scheduled"}`, message: `${app.candidateId?.stage1?.fullName || "A candidate"} - ${whenText} (${iv.modeLabel}).` });
    await H.notifyCandidate(app, {
      title: `${c.name} ${rescheduled ? "rescheduled" : "scheduled"} - ${company?.companyName || "employer"}`,
      message: `Your ${c.name.toLowerCase()} (${iv.modeLabel}) is on ${whenText}. See Hiring Rounds for details.`,
      type: "interview_scheduled", companyName: company?.companyName || "",
      email: app.candidateId?.email, name: app.candidateId?.stage1?.fullName,
      emailHtml: (ctx) => interviewEmailHtml({
        name: app.candidateId?.stage1?.fullName, round: "custom", roundLabel: c.name, companyName: company?.companyName, whenText, walkIn: iv.mode === "offline", phoneCall: iv.mode === "phone", phone: iv.phone,
        address: iv.office || iv.location, link: iv.meetingLink, durationMin: c.durationMin, instructions: c.description, company: ctx.companyInfo, role: ctx.role, updated: rescheduled,
      }),
    });
    res.json({ custom: c });
  } catch (err) { res.status(500).json((logger.error(`custom schedule failed: ${err && err.message}`), { message: "Could not schedule this round." })); }
});

// POST /applications/:id/custom-submit { score, decision: pass|hold|reject, remarks, reason? } - record the outcome and move the candidate on
companyRouter.post("/applications/:id/custom-submit", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "custom" || !app.hiring.custom) return res.status(400).json({ message: "This candidate is not in an extra round." });
    const h = app.hiring;
    const c = h.custom;
    const v = CRN.validateOutcome(req.body, Number(c.cutoffPct) || 60);
    if (!v.ok) return res.status(400).json({ message: v.message });
    const D = v.data;
    const by = req.companyUser?.name || "Recruiter";
    const done = { ...c, score: D.score, decision: D.decision, remarks: D.remarks, reason: D.reason, passMark: D.passMark, passed: !D.below, status: "completed", completedAt: new Date().toISOString(), completedBy: by };
    h.customDone = { ...(h.customDone || {}), [c.roundId]: done };
    h.custom = done;
    H.audit(app, by, `${c.name} decision`, `${D.decision.toUpperCase()} - score ${D.score}/100 (pass mark ${D.passMark})${D.reason ? ` - ${D.reason}` : ""}`);
    const company = await Company.findById(req.companyId).select("companyName").lean();
    const co = company?.companyName || "employer";
    const email = app.candidateId?.email, name = app.candidateId?.stage1?.fullName;
    if (D.decision === "pass") {
      const setup = await getSetup(req.companyId);
      const nxt = H.nextRound(H.forJob(setup, app.jobId), CRN.afterKeyOf(c));
      if (nxt !== "approval") await enterRound(app, nxt, req.companyId); else H.setStage(app, "approval");
      await H.notifyCandidate(app, { title: `${c.name} complete - ${co}`, message: nxt === "approval" ? `You cleared the ${c.name.toLowerCase()}. Your profile is now with management for final approval.` : `You cleared the ${c.name.toLowerCase()}. The ${roundWord(nxt, setup)} is next - we'll share the details soon.`, companyName: co, email, name });
    } else if (D.decision === "hold") {
      H.setStage(app, "hold");
      await H.notifyCandidate(app, { title: `Update from ${co}`, message: "Your application is on hold for now. We will update you as soon as the process moves ahead.", companyName: co, email, name });
    } else {
      setRejectedWithReason(app, "custom", D.reason || D.remarks || `Not selected in ${c.name || "custom"} round`, { roundName: c.name });
      await H.notifyCandidate(app, { title: `Update on your ${co} application`, message: `Thank you for your time. After careful review of the ${c.name.toLowerCase()}, we are not able to move your application forward for this opening. We will keep your profile for future openings.`, companyName: co, email, name });
    }
    app.markModified("hiring");
    await app.save();
    res.json({ stage: app.hiring.stage, custom: app.hiring.custom });
  } catch (err) { res.status(500).json((logger.error(`custom submit failed: ${err && err.message}`), { message: "Could not save this round." })); }
});

// ---------------------------------------------------------------- Relieving confirmation (company side)
// Employees = candidates who accepted an offer through Talentera. Only head admin / branch admin / recruiter may update (not viewers).
const canRelieve = (req) => !req.companyUser || ["branch_admin", "recruiter"].includes(req.companyUser.role);

// GET /applications/:id/runner-ups - next-best candidates for the same opening after an offer was declined or expired
companyRouter.get("/applications/:id/runner-ups", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app) return res.status(404).json({ message: "Not found." });
    res.json({ runnerUps: await findRunnerUps(app, { limit: 5 }) });
  } catch (err) { res.status(500).json((logger.error(`runner-ups failed: ${err && err.message}`), { message: "Could not load the next-best candidates." })); }
});

// GET /employees - hired candidates with their relieving status
companyRouter.get("/employees", async (req, res) => {
  try {
    const apps = (await loadApps(req.companyId)).filter((a) => a.hiring?.offer?.status === "accepted");
    const reviews = await CompanyReview.find({ companyId: req.companyId, verified: true }).select("candidateId").lean();
    const reviewed = new Set(reviews.map((r) => String(r.candidateId)));
    res.json({
      canUpdate: canRelieve(req),
      employees: apps.map((a) => {
        const c = a.candidateId || {};
        const r = a.hiring?.relieving || null;
        return {
          id: String(a._id), name: c.stage1?.fullName || c.email || "Candidate", email: c.email || "",
          role: a.hiring.offer.role, joinDate: a.hiring.offer.joinDate, ctc: a.hiring.offer.ctc,
          relieving: r, joining: a.hiring?.joining || null, reviewed: reviewed.has(String(c._id)),
        };
      }),
    });
  } catch (err) { res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not load employees." })); }
});

// PUT /applications/:id/relieving { status: "notice"|"relieved", lastWorkingDate, remark } - recruiter updates relieving status
companyRouter.put("/applications/:id/relieving", async (req, res) => {
  try {
    if (!canRelieve(req)) return res.status(403).json({ message: "Your role cannot update relieving status." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.offer?.status !== "accepted") return res.status(400).json({ message: "Only candidates who accepted an offer through Talentera can be relieved here." });
    const v = validateRelieving(req.body, app.hiring.offer.joinDate);
    if (!v.ok) return res.status(400).json({ message: v.message });
    const company = await Company.findById(req.companyId).select("companyName").lean();
    const companyName = company?.companyName || "the company";
    const by = req.companyUser?.name || req.companyUser?.email || "Company admin";
    const relieving = { ...v.data, by, at: new Date().toISOString() };
    app.hiring.relieving = relieving;
    H.audit(app, by, v.data.status === "relieved" ? "Relieving confirmed" : "Serving notice", `${v.data.lastWorkingDate ? "LWD " + v.data.lastWorkingDate + " - " : ""}${v.data.remark}`.slice(0, 200));
    app.markModified("hiring");
    await app.save();
    // Write the verified record into the candidate's employment history.
    const cand = await Candidate.findById(app.candidateId?._id || app.candidateId);
    if (cand) {
      if (!cand.stage8) cand.stage8 = {};
      const out = applyRelievingToHistory(cand.stage8.employmentHistory, { applicationId: app._id, companyId: req.companyId, companyName, role: app.hiring.offer.role, joinDate: app.hiring.offer.joinDate, ctc: app.hiring.offer.ctc, relieving });
      cand.stage8.employmentHistory = out.history;
      if (v.data.status === "relieved" && cand.stage8.currentEmployment && cand.stage8.currentEmployment.id === out.record.id) cand.stage8.currentEmployment = null;
      cand.markModified("stage8");
      await cand.save();
    }
    const email = cand?.email, name = cand?.stage1?.fullName;
    await H.notifyCandidate(app, v.data.status === "relieved"
      ? { title: `Relieving confirmed by ${companyName}`, message: `${companyName} confirmed your relieving${v.data.lastWorkingDate ? ` (last working day ${v.data.lastWorkingDate})` : ""}. It is added to your employment history. You can now share a one-line review of your experience.`, companyName, email, name }
      : { title: `Notice period recorded by ${companyName}`, message: `${companyName} has recorded that you are serving your notice period.`, companyName, email, name });
    res.json({ relieving });
  } catch (err) {
    logger.error(`Relieving update error: ${err.message}`);
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not update relieving status." }));
  }
});

// PUT /applications/:id/joining { status: "pending"|"joined"|"deferred"|"not_joined", joinDate, note }
// HR confirms the joining date / outcome after the offer is accepted; the admin tracks the final joining status.
companyRouter.put("/applications/:id/joining", async (req, res) => {
  try {
    if (!canRelieve(req)) return res.status(403).json({ message: "Your role cannot update joining status." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.offer?.status !== "accepted") return res.status(400).json({ message: "Joining can be confirmed after the candidate accepts the offer." });
    const status = ["pending", "joined", "deferred", "not_joined"].includes(req.body.status) ? req.body.status : null;
    if (!status) return res.status(400).json({ message: "Choose a joining status." });
    const note = String(req.body.note || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const today = new Date().toISOString().slice(0, 10);
    let joinDate = app.hiring.offer.joinDate;
    if (req.body.joinDate) {
      const d = new Date(req.body.joinDate);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ message: "Joining date is not a valid date." });
      joinDate = d.toISOString();
    }
    const jd = String(joinDate || "").slice(0, 10);
    if (status === "joined" && jd > today) return res.status(400).json({ message: "A candidate cannot be marked joined before the joining date." });
    if (status === "deferred") {
      if (!req.body.joinDate || jd < today) return res.status(400).json({ message: "Enter the new joining date (today or later) for a deferred joining." });
    }
    if ((status === "deferred" || status === "not_joined") && note.length < 3) return res.status(400).json({ message: "Add a short note for the reason." });
    const by = req.companyUser?.name || "Company admin";
    const prevDate = String(app.hiring.offer.joinDate || "").slice(0, 10);
    app.hiring.offer.joinDate = joinDate;
    app.hiring.joining = { status, joinDate, note, by, at: new Date().toISOString() };
    H.audit(app, by, "Joining status", `${status.replace("_", " ")}${jd !== prevDate ? ` - DOJ ${prevDate} -> ${jd}` : ` - DOJ ${jd}`}${note ? ` - ${note}` : ""}`);
    if (status === "joined" && app.referral && app.referral.employeeId) {
      let joinSetup = null;
      try { joinSetup = await HiringSetup.findOne({ companyId: req.companyId }); } catch (_) { joinSetup = null; }
      await REF.applyReferralJoining(app, { joinDate, rewardWaitDays: joinSetup?.rewardWaitDays, Employee });
    }
    app.markModified("hiring");
    await app.save();
    const company = await Company.findById(req.companyId).select("companyName").lean();
    if (jd !== prevDate || status === "joined") {
      await H.notifyCandidate(app, { title: `Joining update from ${company?.companyName || "employer"}`, message: status === "joined" ? "Your joining has been confirmed. Welcome aboard!" : `Your date of joining is now ${new Date(joinDate).toDateString()}.`, companyName: company?.companyName || "", email: app.candidateId?.email, name: app.candidateId?.stage1?.fullName });
    }
    res.json({ joining: app.hiring.joining, joinDate });
  } catch (err) { res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not update joining status." })); }
});

// GET /reviews - what former employees said about this company (verified reviews only)
companyRouter.get("/reviews", async (req, res) => {
  try {
    const list = await CompanyReview.find({ companyId: req.companyId, verified: true }).sort({ createdAt: -1 }).limit(200).lean();
    res.json({
      summary: summarizeReviews(list),
      reviews: list.map((r) => ({ id: String(r._id), rating: r.rating, recommend: r.recommend, oneLine: r.oneLine, role: r.role, author: r.anonymous ? "Former employee" : r.authorName || "Former employee", at: r.createdAt })),
    });
  } catch (err) { res.status(500).json({ message: "Could not load reviews." }); }
});

async function letterFor(app, companyId) {
  const company = await Company.findById(companyId).select("companyName officeAddress").lean();
  const setup = await HiringSetup.findOne({ companyId }).select("officeAddress").lean();
  const cand = app.candidateId && app.candidateId.stage1 ? app.candidateId : await Candidate.findById(app.candidateId).select("email stage1").lean();
  return buildOfferLetterHtml({ companyName: company?.companyName || "Employer", companyAddress: setup?.officeAddress || company?.officeAddress || "", candidateName: cand?.stage1?.fullName, candidateEmail: cand?.email, offer: app.hiring.offer, issuedAt: app.hiring.offer.sentAt });
}

/** The letter to show: the company's own uploaded file merged for this candidate, or the built-in layout. { html } or { docx: { fileName, base64 } } */
async function letterPayload(app, companyId) {
  const offer = app.hiring.offer;
  if (offer && offer.template === "custom") {
    const tpl = await HiringOfferTemplate.findOne({ companyId });
    if (tpl) {
      const company = await Company.findById(companyId).select("companyName officeAddress").lean();
      const setup = await HiringSetup.findOne({ companyId }).select("officeAddress").lean();
      const cand = app.candidateId && app.candidateId.stage1 ? app.candidateId : await Candidate.findById(app.candidateId).select("email stage1").lean();
      const ctx = { companyName: company?.companyName || "Employer", companyAddress: setup?.officeAddress || company?.officeAddress || "", candidateName: cand?.stage1?.fullName, candidateEmail: cand?.email, offer, issuedAt: offer.sentAt };
      if (tpl.kind === "html") return { html: OT.mergeHtml(tpl.data.toString("utf8"), OT.valuesFor(ctx)) };
      if (tpl.kind === "pdf") {
        const pdf = await OT.mergePdf(tpl.data, OT.valuesFor(ctx, true));
        return { pdf: { fileName: `Offer_Letter_${String(cand?.stage1?.fullName || "candidate").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40)}.pdf`, base64: pdf.toString("base64") } };
      }
      const buf = await OT.mergeDocx(tpl.data, OT.valuesFor(ctx, true));
      const base = String(cand?.stage1?.fullName || "candidate").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40);
      return { docx: { fileName: `Offer_Letter_${base}.docx`, base64: buf.toString("base64") } };
    }
  }
  return { html: await letterFor(app, companyId) };
}

// ---- Company's own offer letter file (Word or HTML with {{placeholders}})
companyRouter.get("/offer-template", async (req, res) => {
  try {
    const t = await HiringOfferTemplate.findOne({ companyId: req.companyId }).select("fileName kind size placeholders updatedAt uploadedBy").lean();
    res.json({ template: t ? { ...t, fixed: t.kind === "pdf" && !(t.placeholders || []).length } : null, fields: OT.PLACEHOLDERS });
  } catch (err) { res.status(500).json({ message: "Could not load the offer letter file." }); }
});
companyRouter.post("/offer-template", upload.single("offerTemplate"), async (req, res) => {
  try {
    if (req.companyUser && !canAdmin(req)) return res.status(403).json({ message: "Only an admin can change the offer letter file." });
    const r = await OT.inspectUpload(req.file);
    if (!r.ok) return res.status(400).json({ message: r.message });
    const t = await HiringOfferTemplate.findOneAndUpdate(
      { companyId: req.companyId },
      { companyId: req.companyId, fileName: String(req.file.originalname || "offer-letter").slice(0, 120), kind: r.kind, data: r.data, size: r.data.length, placeholders: r.placeholders, uploadedBy: req.companyUser?.name || "Admin" },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).select("fileName kind size placeholders updatedAt uploadedBy").lean();
    res.json({ template: { ...t, fixed: !!r.fixed } });
  } catch (err) { res.status(500).json((logger.error(`offer template upload failed: ${err && err.message}`), { message: "Could not save the offer letter file." })); }
});
companyRouter.delete("/offer-template", async (req, res) => {
  try {
    if (req.companyUser && !canAdmin(req)) return res.status(403).json({ message: "Only an admin can remove the offer letter file." });
    await HiringOfferTemplate.deleteOne({ companyId: req.companyId });
    res.json({ template: null });
  } catch (err) { res.status(500).json({ message: "Could not remove the offer letter file." }); }
});
// GET /offer-template/preview - the file filled in with sample details
companyRouter.get("/offer-template/preview", async (req, res) => {
  try {
    const tpl = await HiringOfferTemplate.findOne({ companyId: req.companyId });
    if (!tpl) return res.status(404).json({ message: "Upload your offer letter file first." });
    if (tpl.kind === "html") return res.json({ html: OT.mergeHtml(tpl.data.toString("utf8"), OT.valuesFor(OT.SAMPLE)) });
    if (tpl.kind === "pdf") {
      const pdf = await OT.mergePdf(tpl.data, OT.valuesFor(OT.SAMPLE, true));
      return res.json({ pdf: { fileName: "Offer_Letter_Sample.pdf", base64: pdf.toString("base64") } });
    }
    const buf = await OT.mergeDocx(tpl.data, OT.valuesFor(OT.SAMPLE, true));
    res.json({ docx: { fileName: "Offer_Letter_Sample.docx", base64: buf.toString("base64") } });
  } catch (err) { res.status(500).json({ message: "Could not build the preview." }); }
});

// GET /applications/:id/offer-letter - the formal offer letter (HTML) for admin / recruiter
// GET /applications/:id/offer-letter-preview - the letter as it will read, built from HR's proposal, before the admin approves or releases it.
// A released offer returns the real letter. Nothing is saved and nothing is sent.
companyRouter.get("/applications/:id/offer-letter-preview", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app) return res.status(404).json({ message: "Not found." });
    if (app.hiring?.offer) return res.json(await letterPayload(app, req.companyId));
    const hr = app.hiring?.hr || {};
    const prop = hr.offerProposal;
    if (!prop || !prop.designation) return res.status(404).json({ message: "HR has not entered the offer details yet, so there is no letter to preview." });
    const company = await Company.findById(req.companyId).select("jobId jdPublished stage9").lean();
    const titles = await jobTitles(company, [app]);
    const base = typeof app.toObject === "function" ? app.toObject() : { ...app };
    const preview = {
      role: String(prop.designation || titles[app.jobId] || "the role").slice(0, 120), ctc: Number(hr.offeredCtc) || 0, joinDate: prop.proposedDoj ? new Date(prop.proposedDoj).toISOString() : new Date().toISOString(),
      department: prop.department || "", workLocation: prop.workLocation || "", validTill: prop.validTill || null, template: prop.template || "classic",
      extraTerms: Array.isArray(prop.extraTerms) ? prop.extraTerms : [], probationMonths: 3, status: "preview", letterNo: "PREVIEW",
    };
    base.hiring = { ...(base.hiring || {}), offer: preview };
    base.candidateId = app.candidateId;
    res.json(await letterPayload(base, req.companyId));
  } catch (err) { res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not build the offer letter preview." })); }
});

companyRouter.get("/applications/:id/offer-letter", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || !app.hiring?.offer) return res.status(404).json({ message: "No offer letter for this candidate yet." });
    res.json(await letterPayload(app, req.companyId));
  } catch (err) { res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not build the offer letter." })); }
});

// POST /applications/:id/hold { reason? } - Admin puts an active round on hold (e.g. awaiting panel or candidate availability)
companyRouter.post("/applications/:id/hold", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    const cur = app?.hiring?.stage;
    if (!app || !["applied", "exam", "technical", "hr", "custom", "approval"].includes(cur)) {
      return res.status(400).json({ message: "This candidate cannot be placed on hold from the current stage." });
    }
    const note = String(req.body.reason || req.body.note || "").trim().slice(0, 400);
    const by = req.companyUser?.name || "Admin";
    app.hiring.heldFromStage = cur;
    app.hiring.holdReason = note;
    H.setStage(app, "hold");
    H.audit(app, by, "Placed on hold", `${cur}${note ? ` - ${note}` : ""}`);
    const company = await Company.findById(req.companyId).select("companyName").lean();
    const companyName = company?.companyName || "employer";
    await H.notifyCandidate(app, {
      title: `Update from ${companyName}`,
      message: "Your application is temporarily on hold. We'll update you as soon as interviews resume.",
      companyName,
      email: app.candidateId?.email,
      name: app.candidateId?.stage1?.fullName,
    });
    app.markModified("hiring");
    await app.save();
    res.json({ stage: app.hiring.stage });
  } catch (err) {
    res.status(500).json((logger.error(`hiring hold failed: ${err && err.message}`), { message: "Could not hold this candidate." }));
  }
});

// POST /applications/:id/reconsider { to: "technical"|"hr"|"approval"|"rejected", note } - take a candidate OFF hold.
// Without this a held candidate had no way back into the pipeline.
companyRouter.post("/applications/:id/reconsider", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "hold") return res.status(400).json({ message: "This candidate is not on hold." });
    const to = ["technical", "hr", "approval", "rejected"].includes(req.body.to) ? req.body.to : null;
    if (!to) return res.status(400).json({ message: "Choose where to move this candidate." });
    const note = String(req.body.note || "").trim().slice(0, 400);
    const company = await Company.findById(req.companyId).select("companyName").lean();
    const companyName = company?.companyName || "employer";
    const email = app.candidateId?.email, name = app.candidateId?.stage1?.fullName;
    if (to === "technical") {
      app.hiring.technical = { ...(app.hiring.technical || {}), status: "scheduled", decision: null, completedAt: null };
      H.setStage(app, "technical");
      H.audit(app, "Company HR", "Taken off hold", `Moved back to Technical round${note ? ` - ${note}` : ""}`);
      await H.notifyCandidate(app, { title: `Update from ${companyName}`, message: `Your application is active again - the technical round continues.${note ? ` Note: ${note}` : ""}`, companyName, email, name });
    } else if (to === "hr") {
      app.hiring.hr = { ...(app.hiring.hr || {}), status: "pending", decision: null, completedAt: null };
      H.setStage(app, "hr");
      H.audit(app, "Company HR", "Taken off hold", `Moved back to HR round${note ? ` - ${note}` : ""}`);
      await H.notifyCandidate(app, { title: `Update from ${companyName}`, message: `Your application is active again - the HR round continues.${note ? ` Note: ${note}` : ""}`, companyName, email, name });
    } else if (to === "approval") {
      H.setStage(app, "approval");
      H.audit(app, "Company HR", "Taken off hold", `Moved to management approval${note ? ` - ${note}` : ""}`);
      await H.notifyCandidate(app, { title: `Update from ${companyName}`, message: "Your application is active again and is with management for final approval.", companyName, email, name });
    } else {
      setRejectedWithReason(app, "hold", note || "Not moved forward after hold");
      H.audit(app, "Company HR", "Hold closed - rejected", note);
      await H.notifyCandidate(app, { title: `Update on your ${companyName} application`, message: "Thank you for your patience. After careful review, we are not able to move your application forward for this opening. We will keep your profile for future openings.", companyName, email, name });
    }
    app.markModified("hiring");
    await app.save();
    res.json({ stage: app.hiring.stage });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not update this candidate." }));
  }
});

// POST /approval/select { applicationIds, undo? } - step 1 of 2: admin approves (or withdraws) the FINAL SELECTION.
// No offer is sent here; "Release offers" (/approval/bulk) only works for candidates selected here.
companyRouter.post("/approval/select", async (req, res) => {
  try {
    if (!canAdmin(req)) return res.status(403).json({ message: "Final selection is approved by the company admin (or the backup admin)." });
    const ids = Array.isArray(req.body.applicationIds) ? req.body.applicationIds : [];
    const undo = Boolean(req.body.undo);
    const apps = (await loadApps(req.companyId, { ids })).filter((a) => a.hiring?.stage === "approval");
    if (!apps.length) return res.status(400).json({ message: "No candidates are waiting for final approval." });
    const by = req.companyUser ? req.companyUser.name : "Company admin";
    for (const app of apps) {
      const h = H.ensureHiring(app);
      h.approval = undo ? { ...(h.approval || {}), selected: false, selectedAt: null } : { ...(h.approval || {}), selected: true, selectedAt: new Date().toISOString(), selectedBy: by };
      H.audit(app, by, undo ? "Final selection withdrawn" : "Final selection approved", undo ? "" : "Offer letter pending release");
      app.markModified("hiring");
      await app.save();
    }
    res.json({ updated: apps.length, undo });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not update the selection." }));
  }
});

// Builds and sends the offer: records it on the application, moves it to "offered" and tells the candidate (dashboard + email).
async function releaseOffer(app, { offerIn = {}, joinOverride = null, probation = 3, titles = {}, companyName = "the employer", byName = "Company admin", bgv = null } = {}) {
  const email = app.candidateId?.email, name = app.candidateId?.stage1?.fullName;
  const prop = app.hiring.hr?.offerProposal || {};
  const joinDate = joinOverride || new Date(prop.proposedDoj);
  const role = String(offerIn.role || prop.designation || titles[app.jobId] || "the role").slice(0, 120);
  const ctc = Number(app.hiring.hr?.offeredCtc) > 0 ? Number(app.hiring.hr.offeredCtc) : Number(offerIn.ctc);
  app.hiring.approval = { ...(app.hiring.approval || {}), decision: "approve", at: new Date().toISOString(), by: byName };
  app.hiring.offer = { role, ctc, joinDate: joinDate.toISOString(), department: prop.department || "", workLocation: prop.workLocation || "", validTill: prop.validTill || null, template: prop.template || "classic", extraTerms: [...(Array.isArray(prop.extraTerms) ? prop.extraTerms : []), ...(bgv && bgv.term ? [bgv.term] : [])], ...(bgv && bgv.conditional ? { bgvConditional: true } : {}), probationMonths: probation, sentAt: new Date().toISOString(), status: "sent", letterNo: makeLetterNo(companyName, app._id, Date.now()), channels: { email: email ? "sent" : "no email", dashboard: "sent", whatsapp: "not configured" } };
  H.setStage(app, "offered");
  H.audit(app, byName, "Offer released", `${role} - ${ctc} LPA - joining ${joinDate.toDateString()}`);
  await app.save();
  const html = buildOfferEmailHtml({
    name,
    companyName,
    role,
    ctc,
    joinDate,
    probationMonths: probation,
    letterNo: app.hiring.offer.letterNo,
    department: app.hiring.offer.department,
    workLocation: app.hiring.offer.workLocation,
    validTill: app.hiring.offer.validTill,
  });
  await H.notifyCandidate(app, {
    title: `Offer of Employment — ${role} at ${companyName}`,
    message: `${companyName} has issued your formal offer of employment for ${role} at ₹${ctc} LPA (Date of Joining: ${formatOfferDay(joinDate)}).${bgv && bgv.conditional ? " This offer is subject to background verification." : ""}`,
    type: "offer_received",
    companyName,
    email,
    name,
    emailHtml: html, signs: true,
  });
  return { role, ctc, joinDate };
}

// POST /approval/bulk { applicationIds?, topN?, jobId?, action: "approve"|"hold"|"reject", offer: { role, joinDate, probationMonths, ctc? } } - Steps 6 & 7
companyRouter.post("/approval/bulk", async (req, res) => {
  try {
    if (!canAdmin(req)) return res.status(403).json({ message: "Offer letters are released by the company admin (or the backup admin)." });
    const action = ["approve", "hold", "reject"].includes(req.body.action) ? req.body.action : null;
    if (!action) return res.status(400).json({ message: "Choose approve, hold or reject." });
    const actionReason = String(req.body.reason || "").replace(/\s+/g, " ").trim().slice(0, 600);
    if (action === "reject" && actionReason.length < 5) return res.status(400).json({ message: "Please record the reason for rejecting this offer." });
    if (action === "approve" && (await HRA.hrLogins(req.companyId)).length) return res.status(403).json({ message: "Offers are sent by the HR executive once you approve them. Open Offers waiting for approval." });
    const company = await Company.findById(req.companyId).select("companyName stage9 jobId jdPublished").lean();
    let apps;
    if (Array.isArray(req.body.applicationIds) && req.body.applicationIds.length) apps = await loadApps(req.companyId, { ids: req.body.applicationIds });
    else {
      const pool = (await loadApps(req.companyId, { jobId: req.body.jobId || undefined })).filter((a) => a.hiring?.stage === "approval");
      const ranked = pool.map((a) => ({ a, c: H.compositeScore(a, candidateSummary(a.candidateId).talentScore) })).sort((x, y) => y.c - x.c);
      const n = Number(req.body.topN);
      apps = (Number.isFinite(n) && n > 0 ? ranked.slice(0, n) : ranked).map((x) => x.a);
    }
    apps = apps.filter((a) => a.hiring?.stage === "approval");
    if (!apps.length) return res.status(400).json({ message: "No candidates are waiting for final approval." });
    let bgvSkipped = 0;
    let bulkGates = null;
    if (action === "approve") {
      // Two-step: an admin must first approve the final selection; offers go out only for selected candidates.
      const selectedOnly = apps.filter((a) => a.hiring?.approval?.selected);
      if (!selectedOnly.length) return res.status(400).json({ message: "Approve the final selection first, then release the offer letters." });
      apps = selectedOnly;
      const gates = new Map(apps.map((a) => [String(a._id), bgvGate(a, { conditional: req.body.conditional === true })]));
      const cleared = apps.filter((a) => gates.get(String(a._id)).ok);
      bgvSkipped = apps.length - cleared.length;
      apps = cleared;
      bulkGates = gates;
      if (!apps.length) return res.status(400).json({ message: "Background verification (BGV) is not complete for the selected candidates. Verify them in the BGV tab first, or release the offers as conditional on BGV.", code: "BGV_PENDING" });
    }

    const offerIn = req.body.offer || {};
    if (action === "approve") {
      const dj = offerIn.joinDate ? validateJoiningDate(offerIn.joinDate) : null;
      if (dj && !dj.ok) return res.status(400).json({ message: dj.message });
      const noDoj = apps.filter((a) => !dj && !validateJoiningDate(a.hiring?.hr?.offerProposal?.proposedDoj).ok);
      if (noDoj.length) return res.status(400).json({ message: `HR has not proposed a valid joining date for ${noDoj.length} candidate${noDoj.length === 1 ? "" : "s"} - pick a date of joining to use for the offer letters.` });
      if (apps.some((a) => !(Number(a.hiring?.hr?.offeredCtc) > 0) && !(Number(offerIn.ctc) > 0))) return res.status(400).json({ message: "Some candidates have no offered CTC from HR - enter a default CTC (LPA)." });
    }
    const titles = await jobTitles(company, apps);
    const joinOverride = offerIn.joinDate ? new Date(offerIn.joinDate) : null;
    const probation = Number(offerIn.probationMonths) >= 0 && offerIn.probationMonths !== "" && offerIn.probationMonths !== undefined ? Number(offerIn.probationMonths) : 3;
    const companyName = company?.companyName || "the employer";
    const started = Date.now();
    const byName = req.companyUser ? req.companyUser.name : "Company admin";

    const results = await H.runParallel(apps, async (app) => {
      const email = app.candidateId?.email, name = app.candidateId?.stage1?.fullName;
      if (action === "approve") {
        await releaseOffer(app, { offerIn, joinOverride, probation, titles, companyName, byName, bgv: bulkGates ? bulkGates.get(String(app._id)) : null });
      } else if (action === "hold") {
        app.hiring.approval = { decision: "hold", at: new Date().toISOString(), by: byName, ...(actionReason ? { reason: actionReason } : {}) };
        H.setStage(app, "hold");
        H.audit(app, byName, "Held at approval", actionReason);
        await app.save();
        await H.notifyCandidate(app, { title: `Update from ${companyName}`, message: "You're shortlisted but your decision is on hold for now. We'll update you soon.", companyName, email, name });
      } else {
        app.hiring.approval = { decision: "reject", at: new Date().toISOString(), by: byName, reason: actionReason };
        setRejectedWithReason(app, "approval", actionReason);
        H.audit(app, byName, "Rejected at approval", `Reason of rejection: ${actionReason}`);
        await app.save();
        await H.notifyCandidate(app, { title: `Update on your ${companyName} application`, message: "Thank you for going through every round with us. After careful review, we are not able to offer you this position. We will keep your profile for future roles.", companyName, email, name });
      }
      return { id: app._id };
    }, 10);
    res.json({ action, bgvSkipped, processed: results.filter((r) => r && !r.error).length, failed: results.filter((r) => r && r.error).length, seconds: Math.round((Date.now() - started) / 100) / 10 });
  } catch (err) {
    logger.error(`Bulk approval error: ${err.message}`);
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Bulk action failed." }));
  }
});

// GET /applications/:id/audit - full audit trail for one candidate (panel scores, HR notes, every decision)
// GET /applications/:id/education-docs - candidate's 10th / Intermediate / Graduation memos.
// Locked until the candidate is shortlisted or has reached the HR round.
companyRouter.get("/applications/:id/education-docs", async (req, res) => {
  try {
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app) return res.status(404).json({ message: "Not found." });
    const cand = await Candidate.findById(app.candidateId?._id || app.candidateId).select("documentVault").lean();
    const company = await Company.findById(req.companyId).select("kycStatus kycVerifiedAt").lean();
    const kyc = Boolean(company && (company.kycStatus === "verified" || company.kycVerifiedAt));
    res.json(eduDocsForCompany(cand || {}, kyc && eduUnlocked(app), app._id || app.id));
  } catch (err) {
    logger.error(`Education docs error: ${err.message}`);
    res.status(500).json({ message: "Could not load documents." });
  }
});

// GET /applications/:id/education-docs/:docId/file - streams one memo to an authorized recruiter.
// The raw storage URL is never sent to the company: access needs a company login (not a "viewer"),
// a KYC-verified company, a shortlisted / HR-round candidate, and every view is written to the audit trail.
companyRouter.get("/applications/:id/education-docs/:docId/file", require("../utils/lightLimiter").lightLimiter({ keyFn: (r) => `${r.companyId}:${r.companyUser?._id || "head"}` }), async (req, res) => {
  try {
    if (req.companyUser && req.companyUser.role === "viewer") return res.status(403).json({ message: "Your role cannot open candidate documents." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app) return res.status(404).json({ message: "Not found." });
    const company = await Company.findById(req.companyId).select("kycStatus kycVerifiedAt").lean();
    const kyc = Boolean(company && (company.kycStatus === "verified" || company.kycVerifiedAt));
    if (!kyc || !eduUnlocked(app)) return res.status(403).json({ message: "Documents unlock once this candidate is shortlisted or reaches the HR round." });
    const cand = await Candidate.findById(app.candidateId?._id || app.candidateId).select("documentVault").lean();
    const doc = require("../utils/educationDocs").eduDocsOf(cand).find((d) => d.id === req.params.docId);
    if (!doc || !doc.docUrl) return res.status(404).json({ message: "Document not found." });
    const loaded = await require("../utils/safeDocFetch").loadDocBuffer(doc.docUrl);
    if (!loaded.ok) return res.status(loaded.status).json({ message: loaded.message });
    const buf = loaded.buf;
    try {
      const who = req.companyUser ? `${req.companyUser.name || req.companyUser.email} (${req.companyUser.role})` : "Company admin";
      const full = await Application.findById(app._id || app.id);
      if (full) { H.audit(full, who, "Viewed education document", doc.docType); await full.save(); }
    } catch (e) { logger.warn(`Education doc audit failed: ${e.message}`); }
    res.set(require("../utils/safeDocFetch").docHeaders(doc));
    res.send(buf);
  } catch (err) {
    logger.error(`Education doc file error: ${err.message}`);
    res.status(500).json({ message: "Could not open the document." });
  }
});

// ---------------------------------------------------------------- All Candidates (company-wide candidate directory + profile)
// Only candidates who have an application with THIS company are visible; documents keep their own unlock rules.
const CP = require("../utils/candidateProfile");
companyRouter.get("/candidates", async (req, res) => {
  try {
    const company = await Company.findById(req.companyId).select("jobId jdPublished stage9").lean();
    const apps = await loadApps(req.companyId);
    const titles = await jobTitles(company, apps);
    const byCand = new Map();
    apps.forEach((a) => { const c = a.candidateId; if (!c || !c._id) return; const k = String(c._id); if (!byCand.has(k)) byCand.set(k, { c, apps: [] }); byCand.get(k).apps.push(a); });
    const all = [...byCand.values()].map((x) => CP.candidateRow(x.c, x.apps, titles));
    const rows = CP.filterRows(all, req.query);
    res.json({ total: all.length, candidates: rows.slice(0, 500), facets: CP.facets(all) });
  } catch (err) { logger.error(`Candidates list: ${err.message}`); res.status(500).json({ message: "Could not load candidates." }); }
});

companyRouter.get("/candidates/:candidateId/profile", async (req, res) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(String(req.params.candidateId))) return res.status(404).json({ message: "Candidate not found." });
    const company = await Company.findById(req.companyId).select("jobId jdPublished stage9 kycStatus kycVerifiedAt").lean();
    const apps = (await loadApps(req.companyId)).filter((a) => String((a.candidateId && a.candidateId._id) || a.candidateId) === req.params.candidateId);
    if (!apps.length) return res.status(404).json({ message: "Candidate not found." });
    const cand = apps[0].candidateId;
    const titles = await jobTitles(company, apps);
    const latest = [...apps].sort((x, y) => String(y.createdAt || "").localeCompare(String(x.createdAt || "")))[0];
    const kyc = Boolean(company && (company.kycStatus === "verified" || company.kycVerifiedAt));
    const viewer = req.companyUser && req.companyUser.role === "viewer";
    const hasResume = Boolean(require("../utils/resumeAccess").resumeOf(cand));
    const docs = {
      education: viewer ? { locked: true, count: require("../utils/educationDocs").eduDocsOf(cand).length, docs: [] } : eduDocsForCompany(cand, kyc && eduUnlocked(latest), latest._id),
      resume: hasResume && kyc && !viewer ? { fileApi: `/company/hiring/applications/${latest._id}/resume` } : null,
    };
    res.json(CP.buildCandidateProfile(cand, apps, titles, docs, await getSetup(req.companyId)));
  } catch (err) { logger.error(`Candidate profile: ${err.message}`); res.status(500).json({ message: "Could not load the candidate profile." }); }
});

// GET /applications/:id/resume - streams the candidate's resume to an authorized recruiter (company login, not a viewer, KYC-verified company).
companyRouter.get("/applications/:id/resume", require("../utils/lightLimiter").lightLimiter({ keyFn: (r) => `${r.companyId}:${r.companyUser?._id || "head"}` }), async (req, res) => {
  try {
    if (req.companyUser && req.companyUser.role === "viewer") return res.status(403).json({ message: "Your role cannot open candidate documents." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app) return res.status(404).json({ message: "Not found." });
    const company = await Company.findById(req.companyId).select("kycStatus kycVerifiedAt").lean();
    if (!(company && (company.kycStatus === "verified" || company.kycVerifiedAt))) return res.status(403).json({ message: "Complete company KYC to open candidate resumes." });
    const cand = await Candidate.findById(app.candidateId?._id || app.candidateId).select("resumeUrl resumeFileName stage7").lean();
    const sent = await require("../utils/resumeAccess").sendResume(res, cand);
    if (sent) {
      try {
        const who = req.companyUser ? `${req.companyUser.name || req.companyUser.email} (${req.companyUser.role})` : "Company admin";
        const full = await Application.findById(app._id || app.id);
        if (full) { H.audit(full, who, "Viewed resume", ""); await full.save(); }
      } catch (e) { logger.warn(`Resume audit failed: ${e.message}`); }
    }
  } catch (err) {
    logger.error(`Resume file error: ${err.message}`);
    if (!res.headersSent) res.status(500).json({ message: "Could not open the resume." });
  }
});

companyRouter.get("/applications/:id/audit", async (req, res) => {
  const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
  if (!app) return res.status(404).json({ message: "Not found." });
  const h = app.hiring || {};
  res.json({ audit: h.audit || [], technical: h.technical || null, hr: h.hr || null, exam: h.exam ? { ...h.exam, answers: undefined, order: undefined } : null });
});

// ---------------------------------------------------------------------------
// Employee Referrals (Admin only: list, verify/reject claim, reward tracking, CSV export)
// Panel and HR logins are blocked both by requireCompanyAuth whitelists and canAdmin(req).
// ---------------------------------------------------------------------------
async function loadFilteredReferrals(companyId, query = {}) {
  const cRes = Company.findById(companyId);
  const cSel = cRes && typeof cRes.select === "function" ? cRes.select("companyName jobId jdPublished stage9") : cRes;
  const company = cSel && typeof cSel.lean === "function" ? await cSel.lean() : await cSel;
  const q = Application.find({ companyId, "referral.employeeId": { $exists: true, $ne: "" } });
  const apps = q && typeof q.populate === "function" ? await q.populate("candidateId") : await (q || []);
  await REF.syncReferralEligibility(apps, Employee);
  const jIds = [...new Set(apps.map((a) => a.jobId).filter((id) => id && id !== company?.jobId))];
  let titles = {};
  if (company?.jdPublished && company.jobId) titles[company.jobId] = company.stage9?.roletitle || "Untitled role";
  if (jIds.length && Job && typeof Job.find === "function") {
    const jRes = Job.find({ jobId: { $in: jIds } });
    const jSel = jRes && typeof jRes.select === "function" ? jRes.select("jobId fields.roletitle") : jRes;
    const jobs = (jSel && typeof jSel.lean === "function" ? await jSel.lean() : await jSel) || [];
    jobs.forEach((j) => { titles[j.jobId] = j.fields?.roletitle || "Untitled role"; });
  }

  const statusF = String(query.status || "").trim().toLowerCase();
  const empF = String(query.employee || "").trim().toLowerCase();
  const jobF = String(query.job || "").trim().toLowerCase();
  const verF = String(query.verified || "").trim().toLowerCase();
  const srcF = String(query.source || "").trim().toLowerCase();

  const baseRows = apps
    .filter((a) => a.referral && String(a.referral.employeeId || "").trim())
    .map((a) => {
      const c = a.candidateId && a.candidateId._id ? a.candidateId : null;
      const cs = c ? candidateSummary(c) : { id: a.candidateId, name: "Candidate", email: "" };
      const r = a.referral;
      const rw = r.reward || {};
      const source = REF.normalizeReferralSource(r.source);
      return {
        applicationId: String(a._id),
        candidateId: String(cs.id || ""),
        candidateCode: cs.code || "",
        candidateName: cs.name || "Candidate",
        candidateEmail: cs.email || "",
        jobId: a.jobId || "",
        jobTitle: titles[a.jobId] || a.jobId || "Untitled role",
        applicationStatus: a.status || "applied",
        hiringStage: a.hiring?.stage || "applied",
        referral: {
          source,
          sourceLabel: REF.REFERRAL_SOURCES[source] || "Talentera Employee",
          employeeId: r.employeeId || "",
          employeeName: r.employeeName || "",
          relationship: r.relationship || "",
          verified: Boolean(r.verified),
          employeeRef: r.employeeRef ? String(r.employeeRef) : null,
          status: r.status || "submitted",
          hiredAt: r.hiredAt || null,
          joinedAt: r.joinedAt || null,
          emailSentAt: r.emailSentAt || null,
          reward: {
            status: rw.status || "none",
            eligibleOn: rw.eligibleOn || null,
            paidAt: rw.paidAt || null,
            paidBy: rw.paidBy || "",
            note: rw.note || "",
          },
        },
      };
    })
    .filter((item) => {
      if (statusF && String(item.referral.status || "").toLowerCase() !== statusF) return false;
      if (verF === "true" && !item.referral.verified) return false;
      if (verF === "false" && item.referral.verified) return false;
      if (empF && !`${item.referral.employeeId} ${item.referral.employeeName}`.toLowerCase().includes(empF)) return false;
      if (jobF && !`${item.jobId} ${item.jobTitle}`.toLowerCase().includes(jobF)) return false;
      return true;
    })
    .sort((a, b) => String(b.applicationId).localeCompare(String(a.applicationId)));

  const sourceCounts = { talentera_employee: 0, rcm_company: 0, rcm_academy: 0, registered_candidate: 0 };
  baseRows.forEach((x) => {
    const k = x.referral?.source || "talentera_employee";
    sourceCounts[k] = (sourceCounts[k] || 0) + 1;
  });

  const rows = srcF ? baseRows.filter((item) => item.referral.source === srcF) : baseRows;
  rows.sourceCounts = sourceCounts;
  return rows;
}

companyRouter.get("/referrals", async (req, res) => {
  try {
    if (!canAdmin(req)) return res.status(403).json({ message: "Admin access only." });
    const items = await loadFilteredReferrals(req.companyId, req.query);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const total = items.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    const sliced = items.slice((page - 1) * limit, page * limit);
    let setup = null;
    try { setup = await HiringSetup.findOne({ companyId: req.companyId }); } catch (_) { setup = null; }
    const sourceCounts = items.sourceCounts || { talentera_employee: 0, rcm_company: 0, rcm_academy: 0, registered_candidate: 0 };
    res.json({
      referrals: sliced,
      total,
      sourceCounts,
      page,
      limit,
      pages,
      rewardWaitDays: Number.isFinite(Number(setup?.rewardWaitDays)) ? Number(setup.rewardWaitDays) : 90,
    });
  } catch (err) {
    logger.error(`List referrals error: ${err.message}`);
    res.status(500).json({ message: "Could not load referrals." });
  }
});

companyRouter.get("/referrals/export", async (req, res) => {
  try {
    if (!canAdmin(req)) return res.status(403).json({ message: "Admin access only." });
    const items = await loadFilteredReferrals(req.companyId, req.query);
    const headers = ["Candidate", "Email", "Job", "Referral Source", "Employee ID", "Referrer Name", "Relationship", "Verified", "Referral Status", "Reward Status", "Eligible On", "Paid At", "Paid By", "Note"];
    const rows = items.map((x) => [
      x.candidateName,
      x.candidateEmail,
      x.jobTitle,
      x.referral.sourceLabel || "Talentera Employee",
      x.referral.employeeId,
      x.referral.employeeName,
      x.referral.relationship,
      x.referral.verified ? "Yes" : "No",
      x.referral.status,
      x.referral.reward.status,
      x.referral.reward.eligibleOn ? new Date(x.referral.reward.eligibleOn).toISOString().slice(0, 10) : "",
      x.referral.reward.paidAt ? new Date(x.referral.reward.paidAt).toISOString().slice(0, 10) : "",
      x.referral.reward.paidBy,
      x.referral.reward.note,
    ]);
    const csv = [headers, ...rows].map((r) => r.map(REF.csvCell).join(",")).join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="Talentera-referrals.csv"');
    res.send("\uFEFF" + csv);
  } catch (err) {
    logger.error(`Export referrals error: ${err.message}`);
    res.status(500).json({ message: "Could not export referrals." });
  }
});

companyRouter.post("/referrals/:applicationId/verify", async (req, res) => {
  try {
    if (!canAdmin(req)) return res.status(403).json({ message: "Admin access only." });
    if (!_isOid(req.params.applicationId)) return res.status(404).json({ message: "Application not found." });
    const q = Application.findOne({ _id: req.params.applicationId, companyId: req.companyId });
    const app = q && typeof q.populate === "function" ? await q.populate("candidateId", "email stage1") : await q;
    if (!app || !app.referral || !app.referral.employeeId) return res.status(404).json({ message: "Referral claim not found." });

    const rejectClaim = req.body.action === "reject" || req.body.reject === true;
    const by = req.companyUser?.name || "Company admin";
    if (rejectClaim) {
      app.referral.verified = false;
      app.referral.employeeRef = null;
      app.referral.status = "rejected";
      if (req.body.note) {
        if (!app.referral.reward) app.referral.reward = {};
        app.referral.reward.note = String(req.body.note).trim().slice(0, 300);
      }
      H.audit(app, by, "Referral rejected", `${app.referral.employeeId}${req.body.note ? ` - ${req.body.note}` : ""}`);
      if (typeof app.markModified === "function") app.markModified("referral");
      if (typeof app.markModified === "function") app.markModified("hiring");
      await app.save();
      return res.json({ referral: app.referral });
    }

    const empRefId = String(req.body.employeeRef || "").trim();
    const empCode = String(req.body.employeeId || "").trim();
    let emp = null;
    if (empRefId && _isOid(empRefId)) {
      emp = await Employee.findOne({ _id: empRefId, companyId: req.companyId });
    } else if (empCode) {
      emp = await Employee.findOne({ companyId: req.companyId, employeeId: new RegExp(`^${REF.escapeRegex(empCode)}$`, "i") });
    }
    if (!emp) return res.status(404).json({ message: "Select a valid employee from the directory." });
    if (emp.active === false) return res.status(400).json({ message: "That employee is deactivated." });

    const candEmail = String(app.candidateId?.email || "").trim().toLowerCase();
    const empEmail = String(emp.email || "").trim().toLowerCase();
    if (candEmail && empEmail && candEmail === empEmail) {
      return res.status(400).json({ message: "Self-referral is not allowed: candidate email matches employee email." });
    }

    app.referral.employeeId = emp.employeeId;
    app.referral.employeeName = emp.name;
    app.referral.employeeRef = emp._id;
    app.referral.verified = true;
    if (app.referral.status === "rejected" && app.status !== "rejected" && app.hiring?.stage !== "rejected") {
      app.referral.status = app.hiring?.offer?.status === "accepted" ? "hired" : "submitted";
    }
    H.audit(app, by, "Referral verified", `${emp.name} (${emp.employeeId})`);
    if (typeof app.markModified === "function") app.markModified("referral");
    if (typeof app.markModified === "function") app.markModified("hiring");
    await app.save();
    res.json({ referral: app.referral });
  } catch (err) {
    logger.error(`Verify referral error: ${err.message}`);
    res.status(500).json({ message: "Could not verify referral claim." });
  }
});

companyRouter.post("/referrals/:applicationId/reward", async (req, res) => {
  try {
    if (!canAdmin(req)) return res.status(403).json({ message: "Admin access only." });
    if (!_isOid(req.params.applicationId)) return res.status(404).json({ message: "Application not found." });
    const app = await Application.findOne({ _id: req.params.applicationId, companyId: req.companyId });
    if (!app || !app.referral || !app.referral.employeeId) return res.status(404).json({ message: "Referral not found." });

    const nextStatus = ["none", "eligible", "paid"].includes(req.body.status) ? req.body.status : null;
    if (!nextStatus) return res.status(400).json({ message: "Choose a valid reward status (none, eligible, or paid)." });
    if ((nextStatus === "eligible" || nextStatus === "paid") && !app.referral.verified) {
      return res.status(400).json({ message: "Verify the referring employee before marking a reward eligible or paid." });
    }

    const by = req.companyUser?.name || "Company admin";
    const note = String(req.body.note || "").trim().slice(0, 300);
    if (!app.referral.reward) app.referral.reward = {};
    app.referral.reward.status = nextStatus;
    if (note) app.referral.reward.note = note;
    if (nextStatus === "eligible" && !app.referral.reward.eligibleOn) {
      app.referral.reward.eligibleOn = new Date();
    }
    if (nextStatus === "paid") {
      app.referral.reward.paidAt = new Date();
      app.referral.reward.paidBy = by;
    } else if (nextStatus === "none") {
      app.referral.reward.paidAt = null;
      app.referral.reward.paidBy = "";
    }
    H.audit(app, by, "Referral reward updated", `${nextStatus}${note ? ` - ${note}` : ""}`);
    if (typeof app.markModified === "function") app.markModified("referral");
    if (typeof app.markModified === "function") app.markModified("hiring");
    await app.save();
    res.json({ referral: app.referral });
  } catch (err) {
    logger.error(`Referral reward error: ${err.message}`);
    res.status(500).json({ message: "Could not update referral reward." });
  }
});

// ===========================================================================
// CANDIDATE ROUTER
// ===========================================================================
const candidateRouter = express.Router();
candidateRouter.param("id", (req, res, next, v) => (_isOid(v) ? next() : res.status(404).json({ message: "Not found." })));
candidateRouter.use(requireAuth);

// Technical pass mark for a company (cached per request burst)
const _techCutoffCache = new Map();
async function technicalCutoffFor(companyRef, jobId) {
  const cid = String(companyRef?._id || companyRef || "");
  if (!cid) return 60;
  const id = `${cid}:${jobId || ""}`;
  const hit = _techCutoffCache.get(id);
  if (hit && Date.now() - hit.at < 60000) return hit.v;
  let v = 60;
  try { v = H.forJob(await getSetup(cid), jobId).technicalCutoffPct || 60; } catch { /* default */ }
  _techCutoffCache.set(id, { v, at: Date.now() });
  return v;
}

const safeDetails = (fn) => { try { return fn(); } catch (e) { logger.warn(`Company / role details skipped: ${e.message}`); return null; } };
/** (application) => the fields of its job post. Needs companyId populated. */
async function jobFieldsFor(apps) {
  const map = {};
  try {
    const ids = [...new Set(apps.map((a) => a.jobId).filter(Boolean))];
    if (ids.length) (await Job.find({ jobId: { $in: ids } }).select("jobId fields").lean()).forEach((j) => { map[j.jobId] = j.fields; });
  } catch (e) { logger.warn(`Job details skipped: ${e.message}`); }
  return (a) => (a.companyId && a.companyId.jdPublished && a.companyId.jobId === a.jobId ? a.companyId.stage9 : map[a.jobId]) || null;
}

// GET / - everything the candidate has going on in company hiring rounds
candidateRouter.get("/", async (req, res) => {
  try {
    const apps = await Application.find({ candidateId: req.candidateId, $or: [{ "hiring.stage": { $in: IN_FLOW } }, { status: "shortlisted" }] }).populate("companyId", `${SD.COMPANY_SELECT} logo companyLogo`).sort({ updatedAt: -1 });
    const jobFields = await jobFieldsFor(apps);
    const out = [];
    // Separate rounds for fresher / experienced profiles (?profileType=fresher|experienced)
    const wantType = ["fresher", "experienced"].includes(req.query.profileType) ? req.query.profileType : null;
    let currentType = "fresher";
    if (wantType) {
      const cand = await Candidate.findById(req.candidateId);
      if (cand) currentType = require("../utils/fresherToExperienced").activeType(cand);
    }
    for (const app of apps) {
      if (wantType && (app.profileType || currentType) !== wantType) continue;
      const h = app.hiring || {};
      // The stages this job opening runs, in the order the company set, so the candidate's progress bar matches their real path.
      let progress = null;
      let su = null;
      try {
        su = await getSetup(String((app.companyId && app.companyId._id) || app.companyId));
        const js = H.forJob(su, app.jobId);
        const steps = H.roundSequence(js).filter((r) => !CRN.isCustomKey(r) && H.roundOn(js, r));
        const at = h.stage === "custom" ? ((CRN.findRound(su, h.custom && CRN.afterKeyOf(h.custom)) || {}).after || (h.custom && h.custom.adhoc && steps.includes(CRN.afterKeyOf(h.custom)) ? CRN.afterKeyOf(h.custom) : null) || steps[steps.length - 1]) : h.stage;
        progress = { steps, at };
      } catch (e) { progress = null; }
      const company = app.companyId;
      const [titles, rawModes] = await Promise.all([
        jobTitles(company, [app]),
        jobInterviewModes(company, [app]).catch(() => ({})),
      ]);
      const defaultTechMode = inferJobInterviewMode(rawModes[app.jobId], su);
      const exam = h.exam ? { ...h.exam, ...examAttemptState(h.exam), answers: undefined, order: undefined, pool: undefined, topicBreakdown: h.exam.topicBreakdown || [] } : null;
      let retake = null;
      if (h.exam && h.exam.completedAt) {
        const ed = h.exam.examId && /^[a-f0-9]{24}$/i.test(String(h.exam.examId)) ? await HiringExam.findById(h.exam.examId).select("retakePolicy").lean() : null;
        const gate = ASM.canRequestRetake(ed, h.exam);
        retake = { canRequest: gate.ok, message: gate.ok ? "" : gate.message, status: (h.exam.retakeRequest && h.exam.retakeRequest.status) || "", attempt: Number(h.exam.attempt) || 1, maxAttempts: Number((ed && ed.retakePolicy && ed.retakePolicy.maxAttempts) || 2) };
      }
      out.push({
        id: app._id, company: company?.companyName || "Employer", companyLogo: (company && (company.companyLogo || company.logo || company.stage4?.blogo?.docUrl || company.stage2?.logo?.docUrl || company.stage2?.logosquare?.docUrl)) || null, role: titles[app.jobId] || "Role", companyDetails: safeDetails(() => SD.companyDetails(company)), roleDetails: safeDetails(() => SD.roleDetails(jobFields(app), app.jobId)), stage: !IN_FLOW.includes(h.stage) ? "shortlisted" : (exam && exam.notAttempted && h.stage === "rejected" && (!h.rejection || h.rejection.round === "exam")) ? "expired" : h.stage, progress,
        exam,
        retake,
        technicalMode: (h.technical && h.technical.mode) || defaultTechMode,
        technical: h.technical ? { mode: h.technical.mode || defaultTechMode, panelName: h.technical.panelName, scheduledAt: h.technical.scheduledAt, meetingLink: h.technical.meetingLink || app.interviewMeetingLink || "", checkinToken: h.technical.checkinToken, office: h.technical.office, checkedInAt: h.technical.checkedInAt, joinedAt: h.technical.joinedAt || null, panelJoined: Boolean(h.technical.panelJoinedAt || (h.technical.panelStarts && Object.keys(h.technical.panelStarts).length) || h.technical.interviewCompletedAt), rescheduleRequest: h.technical.rescheduleRequest || null, interviewCompletedAt: h.technical.interviewCompletedAt || null, documentsToCarry: h.technical.documentsToCarry || "", instructions: h.technical.instructions || "", status: h.technical.status, avgScore: h.technical.avgScore ?? null, decision: h.technical.decision || null, completedAt: h.technical.completedAt || null, cutoffPct: await technicalCutoffFor(app.companyId, app.jobId), scores: (h.technical.scores || []).map((x) => ({ member: x.member, pct: x.pct, notes: x.notes || "", mode: x.mode || "sliders", criteria: x.criteria || {}, qa: x.qa || [] })) } : null,
        extraRound: h.custom ? { name: h.custom.name, description: h.custom.description || "", status: h.custom.status, durationMin: h.custom.durationMin, joinedAt: h.custom.joinedAt || h.custom.interview?.joinedAt || null, panelJoined: Boolean(h.custom.panelJoinedAt || (h.custom.panelStarts && Object.keys(h.custom.panelStarts).length) || h.custom.completedAt), rescheduleRequest: h.custom.rescheduleRequest || null, interview: h.custom.interview || null } : null,
        extraRoundsDone: Object.values(h.customDone || {}).map((c) => ({ name: c.name, decision: c.decision })),
        hrStatus: h.hr ? { hrName: h.hr.hrName, status: h.hr.status, joinedAt: h.hr.joinedAt || h.hr.interview?.joinedAt || null, panelJoined: Boolean(h.hr.panelJoinedAt || (h.hr.panelStarts && Object.keys(h.hr.panelStarts).length) || h.hr.completedAt), rescheduleRequest: h.hr.rescheduleRequest || null, interview: h.hr.interview || null, bgv: h.hr.bgv || null } : null,
        offer: h.offer || null,
        rejection: h.rejection ? { round: h.rejection.round, roundName: h.rejection.roundName || "", futurePool: !!h.rejection.futurePool } : null,
      });
    }
    res.json({ items: out });
  } catch (err) {
    res.status(500).json({ message: "Could not load your hiring rounds." });
  }
});

// The question set this candidate actually got. Library exams can switch to the candidate's own domain;
// that set is drawn once at the first start and frozen on the attempt (e.pool), so resuming shows the
// same questions and grading uses the same answer key. Older attempts without a pool use the exam's own questions.
function examPool(e, exam) {
  return Array.isArray(e && e.pool) && e.pool.length ? e.pool : ((exam && exam.questions) || []);
}

async function ownApp(req) {
  return Application.findOne({ _id: req.params.id, candidateId: req.candidateId }).populate("candidateId", "email stage1 stage2 rcmDomainSelection specialty");
}

// POST /exams/:id/start - returns the questions (never the answers); one attempt, timer enforced server-side
candidateRouter.post("/exams/:id/start", async (req, res) => {
  try {
    const app = await ownApp(req);
    const e = app?.hiring?.exam;
    if (!app || !e || !e.allocatedAt) return res.status(404).json({ message: "No exam allocated." });
    if (e.completedAt) return res.status(400).json({ message: "You have already completed this exam." });
    if (e.source === "manual" || e.source === "integration") return res.status(400).json({ message: "This exam is taken outside Talentera - your result will appear here." });
    if (new Date(e.expiresAt) < new Date() && !e.startedAt) return res.status(400).json({ message: "This exam link has expired. Ask the employer to re-allocate it." });
    const exam = await HiringExam.findById(e.examId);
    if (!exam) return res.status(404).json({ message: "The exam is no longer available." });
    if (exam.active === false && !e.startedAt) return res.status(400).json({ message: "This assessment is not open right now. The employer will let you know." });

    // Domain-matching for library assessments:
    // If a candidate is a Medical Biller or AR specialist, ensure they receive questions matching their actual domain.
    let examTitle = e.title || exam.title;
    let questionsPool = examPool(e, exam);

    if (exam.source === "library" && !e.startedAt) {
      const cand = app.candidateId || {};
      const candText = [
        cand.stage1?.currentRole,
        cand.stage1?.specialty,
        cand.stage2?.domain,
        cand.stage2?.specialty,
        cand.stage2?.jobTitle,
        cand.rcmDomainSelection?.primaryDomain,
        cand.specialty,
      ].filter(Boolean).join(" ").toLowerCase();

      const isBillingCand = candText.includes("billing") || candText.includes("biller");
      const isARCand = /\breceivables?\b|\ba\s*\/?\s*r\b|\bar[\s-]*(calling|caller|follow[\s-]*up|executive|analyst|specialist)\b/.test(candText);

      let matchedDomain = null;
      if (isBillingCand && exam.domain !== "Medical Billing") {
        matchedDomain = "Medical Billing";
      } else if (isARCand && exam.domain !== "Accounts Receivable") {
        matchedDomain = "Accounts Receivable";
      }

      if (matchedDomain) {
        const domainQuestions = libraryQuestions(matchedDomain, questionsPool.length || 20);
        if (domainQuestions && domainQuestions.length > 0) {
          questionsPool = domainQuestions;
          examTitle = `${matchedDomain} - Talentera Library`;
        }
      }
    }

    if (!e.startedAt) {
      e.startedAt = new Date().toISOString();
      e.status = "in_progress";
      e.proctorFlags = [];
      e.answers = {};
      e.order = buildExamOrder(questionsPool); // every candidate gets their own question + option order
      if (questionsPool !== (exam.questions || [])) { e.pool = questionsPool; e.title = examTitle; }
      H.audit(app, "Candidate", "Exam started", "");
      app.markModified("hiring");
      await app.save();
    }
    const endsAt = new Date(new Date(e.startedAt).getTime() + (exam.durationMin || 30) * 60000);
    if (endsAt < new Date(Date.now() - 60000)) {
      // time is up before they came back
      if (!e.answers || Object.keys(e.answers).length === 0) {
        // nothing answered: not an attempt - record it as time expired, never as a 0% fail / rejection
        e.status = "expired";
        e.notAttempted = true;
        e.expiredAt = new Date().toISOString();
        H.audit(app, "System", "Exam time expired", "No answers saved - not attempted");
        app.markModified("hiring");
        await app.save();
        return res.status(400).json({ message: "The time for this assessment ran out before any answer was saved, so it is marked as not attempted. Ask the company to allocate it again." });
      }
      // some answers were saved - grade what was saved
      const g = H.gradeExam(questionsPool, toOriginalAnswers(e.order, e.answers || {}));
      await completeExam(app, { ...g, source: "talentera", by: "System (time expired)" });
      return res.status(400).json({ message: "Time is up - your saved answers were submitted." });
    }
    res.json({
      title: examTitle, durationMin: exam.durationMin, endsAt: endsAt.toISOString(), saved: e.answers || {},
      questions: Array.isArray(e.order) && e.order.length
        ? e.order.filter((o) => questionsPool[o.q]).map((o) => { const q = questionsPool[o.q]; return { topic: q.topic, question: q.question, options: o.opts.map((i) => q.options[i]) }; })
        : questionsPool.map((q) => ({ topic: q.topic, question: q.question, options: q.options })),
    });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not start the exam." }));
  }
});

candidateRouter.post("/exams/:id/save", async (req, res) => {
  const app = await ownApp(req);
  const e = app?.hiring?.exam;
  if (!app || !e || !e.startedAt || e.completedAt) return res.status(400).json({ message: "Exam is not in progress." });
  e.answers = req.body.answers && typeof req.body.answers === "object" ? req.body.answers : e.answers;
  app.markModified("hiring");
  await app.save();
  res.json({ ok: true });
});

// Proctoring flags a candidate's browser can report during an exam. The face_* / looking_* / camera_covered ones
// come from the on-device face monitor (frontend/src/utils/examProctor.js).
const FACE_FLAG_TYPES = ["camera_covered", "face_missing", "multiple_faces", "phone_detected", "looking_away", "looking_down"];
const EXAM_FLAG_TYPES = [
  "tab_switch",
  "window_blur",
  "multi_monitor",
  "duplicate_tab",
  "screen_share_attempt",
  "shortcut_or_capture",
  "malpractice_terminated",
  "webcam_denied",
  "camera_off",
  "mic_off",
  "background_voice",
  "voice_detected",
  "fullscreen_exit",
  "paste",
  "copy",
  "face_check_unavailable",
  ...FACE_FLAG_TYPES,
];
const FACE_FLAG_GAP_MS = 15000;

candidateRouter.post("/exams/:id/flag", async (req, res) => {
  const app = await ownApp(req);
  const e = app?.hiring?.exam;
  if (!app || !e || !e.startedAt || e.completedAt) return res.json({ ok: true });
  const type = EXAM_FLAG_TYPES.includes(req.body.type) ? req.body.type : "other";
  // Face-check flags come from a continuous on-device monitor; ignore a repeat of the same one inside
  // FACE_FLAG_GAP_MS so a buggy or tampered client cannot flood (and push out) the other flags.
  if (FACE_FLAG_TYPES.includes(type)) {
    const prev = [...(e.proctorFlags || [])].reverse().find((f) => f && f.type === type);
    if (prev && Date.now() - new Date(prev.at).getTime() < FACE_FLAG_GAP_MS) return res.json({ ok: true });
  }
  e.proctorFlags = [...(e.proctorFlags || []), { type, at: new Date().toISOString() }].slice(-200);
  app.markModified("hiring");
  await app.save();
  res.json({ ok: true });
});

candidateRouter.post("/exams/:id/submit", async (req, res) => {
  try {
    const app = await ownApp(req);
    const e = app?.hiring?.exam;
    if (!app || !e || !e.startedAt) return res.status(400).json({ message: "Exam has not been started." });
    if (e.completedAt) return res.status(400).json({ message: "You have already submitted this exam." });
    const exam = await HiringExam.findById(e.examId);
    if (!exam) return res.status(404).json({ message: "The exam is no longer available." });
    const answers = req.body.answers && typeof req.body.answers === "object" ? req.body.answers : (e.answers || {});
    const g = H.gradeExam(examPool(e, exam), toOriginalAnswers(e.order, answers));
    const flags = e.proctorFlags || [];
    const result = await completeExam(app, { ...g, source: "talentera", by: "Candidate" });
    res.json({ score: result.score, passed: result.passed, correct: g.correct, total: g.total, topicBreakdown: g.topicBreakdown, cutoffPct: result.cutoffPct, flags: flags.length });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not submit the exam." }));
  }
});

// POST /exams/:id/retake-request { reason? } - the candidate asks for another attempt after failing
candidateRouter.post("/exams/:id/retake-request", async (req, res) => {
  try {
    const app = await ownApp(req);
    const e = app && app.hiring && app.hiring.exam;
    if (!app || !e) return res.status(404).json({ message: "No assessment found." });
    const exam = await HiringExam.findById(e.examId).select("retakePolicy active title").lean();
    const gate = ASM.canRequestRetake(exam, e);
    if (!gate.ok) return res.status(400).json({ message: gate.message });
    const reason = String(req.body.reason || "").replace(/\s+/g, " ").trim().slice(0, 300);
    e.retakeRequest = { status: "pending", requestedAt: new Date().toISOString(), reason };
    H.audit(app, "Candidate", "Retake requested", reason);
    app.markModified("hiring");
    await app.save();
    const candName = app.candidateId?.stage1?.fullName || app.candidateId?.email || "A candidate";
    await Notification.create({
      recipientType: "company", recipientId: String(app.companyId), title: `Retake requested: ${candName}`,
      message: `${candName} asked for another attempt at "${e.title}" (scored ${e.score}%, pass mark ${e.cutoffPct}%).`,
      type: "hiring_update",
      meta: { applicationId: String(app._id), candidateName: candName, actionUrl: "/companies/home?section=hiring&tab=assessments" },
    });
    res.json({ status: "pending" });
  } catch (err) { logger.error(`Retake request: ${err.message}`); res.status(500).json({ message: "Could not send your retake request." }); }
});

// POST /exams/:id/recording (multipart field "video") - the webcam recording of the assessment, kept for the recruiter
candidateRouter.post("/exams/:id/recording", upload.single("video"), handleUpload({ resourceType: "video", folder: "talentera/assessment-recordings" }), async (req, res) => {
  try {
    const app = await ownApp(req);
    const e = app?.hiring?.exam;
    if (!app || !e || !e.startedAt) return res.status(400).json({ message: "No assessment attempt found." });
    if (!req.file || !req.file.fileUrl) return res.status(400).json({ message: "No recording received." });
    const part = Math.max(1, Math.min(20, Number(req.query.part) || 1));
    const rec = { part, url: req.file.fileUrl, at: new Date().toISOString(), size: req.file.size || req.file.buffer?.length || 0 };
    e.recordings = [...(Array.isArray(e.recordings) ? e.recordings.filter((x) => x.part !== part) : []), rec].sort((a, b) => a.part - b.part);
    e.recordingUrl = e.recordings[0].url; // first segment doubles as the main link
    e.recordingAt = rec.at;
    H.audit(app, "Candidate", "Assessment recording saved", `part ${part}`);
    app.markModified("hiring");
    await app.save();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not save the recording." }));
  }
});

/** Tell the interviewers (HR executive or panel members) that the candidate is waiting in the room. Best effort. */
function notifyCandidateJoined(app, r, label) {
  const ids = [r.hrId, ...(Array.isArray(r.assignedMemberIds) ? r.assignedMemberIds : []), r.assignedMemberId].filter((x) => /^[a-f0-9]{24}$/i.test(String(x || "")));
  const name = app.candidateId?.stage1?.fullName || "The candidate";
  return pushInbox(ids, { title: "Candidate joined the interview", message: `${name} is in the ${label} room. Join the interview room now.` });
}

// POST /technical/:id/join - candidate opened the video interview; this is what proves attendance
candidateRouter.post("/technical/:id/join", async (req, res) => {
  try {
    const app = await ownApp(req);
    const t = app?.hiring?.technical;
    if (!app || !t || app.hiring.stage !== "technical") return res.status(400).json({ message: "No open technical interview." });
    if (!t.joinedAt) {
      t.joinedAt = new Date().toISOString();
      H.audit(app, "Candidate", "Joined interview", "");
      app.markModified("hiring");
      await app.save();
      await notifyCandidateJoined(app, t, "technical interview").catch(() => {});
    }
    res.json({ joinedAt: t.joinedAt });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not record your attendance." }));
  }
});

// POST /interviews/:id/join { round? } - candidate clicked Join on Technical / HR / Extra round
candidateRouter.post("/interviews/:id/join", async (req, res) => {
  try {
    const app = await ownApp(req);
    if (!app || !app.hiring) return res.status(400).json({ message: "No open interview." });
    const round = ["technical", "hr", "custom"].includes(req.body?.round) ? req.body.round : app.hiring.stage;
    if (!["technical", "hr", "custom"].includes(round) || app.hiring.stage !== round) {
      return res.status(400).json({ message: "No open interview for this round." });
    }
    const r = app.hiring[round];
    if (!r) return res.status(400).json({ message: "No open interview for this round." });
    const now = new Date().toISOString();
    if (!r.joinedAt) {
      r.joinedAt = now;
      if (r.interview && typeof r.interview === "object") r.interview.joinedAt = now;
      H.audit(app, "Candidate", "Joined interview", round === "custom" ? (r.name || "Extra round") : round);
      app.markModified("hiring");
      await app.save();
      await notifyCandidateJoined(app, r, round === "custom" ? (r.name || "extra round") : round === "hr" ? "HR interview" : "technical interview").catch(() => {});
    }
    res.json({ joinedAt: r.joinedAt });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not record your attendance." }));
  }
});

// POST /interviews/:id/reschedule-request { round?, reason, details?, preferredAt? }
// Allowed 10+ minutes after scheduledAt (UI switches after 15 min) when either candidate or panel has not joined.
candidateRouter.post("/interviews/:id/reschedule-request", async (req, res) => {
  try {
    const app = await ownApp(req);
    if (!app || !app.hiring) return res.status(404).json({ message: "Application not found." });
    const h = app.hiring;
    const round = ["technical", "hr", "custom"].includes(req.body?.round) ? req.body.round : h.stage;
    if (!["technical", "hr", "custom"].includes(round) || h.stage !== round) {
      return res.status(400).json({ message: "This round is not currently active for rescheduling." });
    }
    const r = h[round];
    if (!r) return res.status(400).json({ message: "Interview details not found." });
    if (r.interviewCompletedAt || r.completedAt) {
      return res.status(400).json({ message: "This interview has already been marked completed." });
    }
    const schedIso = r.scheduledAt || r.interview?.scheduledAt;
    if (!schedIso) return res.status(400).json({ message: "This interview does not have a scheduled time yet." });
    const schedMs = new Date(schedIso).getTime();
    if (Number.isNaN(schedMs) || Date.now() < schedMs + 10 * 60 * 1000) {
      return res.status(400).json({ message: "Reschedule request opens 10–15 minutes after the scheduled interview time." });
    }
    const candidateJoined = Boolean(r.joinedAt || r.checkedInAt || r.attendanceMarkedAt || r.interview?.joinedAt);
    const panelJoined = Boolean(r.panelJoinedAt || (r.panelStarts && Object.keys(r.panelStarts).length > 0));
    if (candidateJoined && panelJoined) {
      return res.status(400).json({ message: "Both candidate and panel have already joined this interview." });
    }

    const reason = String(req.body?.reason || "").trim().slice(0, 200);
    if (reason.length < 3) return res.status(400).json({ message: "Please select a reason for rescheduling." });
    const details = String(req.body?.details || "").trim().slice(0, 500);
    let preferredAt = null;
    if (req.body?.preferredAt) {
      const pd = new Date(req.body.preferredAt);
      if (Number.isNaN(pd.getTime())) return res.status(400).json({ message: "Choose a valid preferred date and time." });
      preferredAt = pd.toISOString();
    }

    const reqObj = {
      requestedAt: new Date().toISOString(),
      reason,
      details,
      preferredAt,
      status: "pending",
    };
    r.rescheduleRequest = reqObj;
    const roundLabel = round === "custom" ? (r.name || "Extra round") : round === "hr" ? "HR round" : "Technical round";
    H.audit(app, "Candidate", "Requested interview reschedule", `${roundLabel}: ${reason}${details ? ` - ${details}` : ""}`);
    app.markModified("hiring");
    await app.save();

    // Notify allocated panel member(s), HR owner, and company admin inbox (best effort)
    try {
      const candName = app.candidateId?.stage1?.fullName || app.candidateId?.email || "Candidate";
      const coRes = Company.findById(app.companyId);
      const coSel = coRes && typeof coRes.select === "function" ? coRes.select("companyName jobId jdPublished stage9") : coRes;
      const company = coSel && typeof coSel.lean === "function" ? await coSel.lean() : await coSel;
      const titles = await jobTitles(company, [app]).catch(() => ({}));
      const roleTitle = titles[app.jobId] || "the role";
      const whenText = H.formatIst(schedIso, { dateStyle: "medium", timeStyle: "short" });
      const prefText = preferredAt ? H.formatIst(preferredAt, { dateStyle: "medium", timeStyle: "short" }) : "";
      const fullReason = `${reason}${details ? ` — ${details}` : ""}${prefText ? ` (Preferred: ${prefText})` : ""}`;
      const memberIds = [
        ...(Array.isArray(r.assignedMemberIds) ? r.assignedMemberIds : []),
        ...(r.assignedMemberId ? [r.assignedMemberId] : []),
        ...(round === "hr" && r.hrId ? [r.hrId] : []),
      ].map(String).filter(Boolean);
      const uniqueIds = [...new Set(memberIds)];

      if (uniqueIds.length) {
        await pushInbox(uniqueIds, {
          title: `Reschedule requested · ${candName}`,
          message: `${candName} (${roleTitle}, ${roundLabel} at ${whenText}) requested to reschedule: ${fullReason}`,
        });
        const users = await CompanyUser.find({ _id: { $in: uniqueIds } });
        for (const u of (users || [])) {
          if (!u?.email) continue;
          sendTransactionalEmail({
            to: u.email,
            toName: u.name || "Panel Member",
            subject: `Reschedule Request: ${candName} (${roundLabel})`,
            html: wrapEmailTemplate("Interview reschedule request",
              `${K.hello(u.name, "Interviewer")}${K.para(`<strong>${K.esc(candName)}</strong> has asked for a new time for an interview with you. Please choose a new slot so the candidate can be informed.`)}${K.details("Interview details", [
                ["Candidate", candName], ["Position", roleTitle], ["Round", roundLabel], ["Current time", whenText], ["Reason", fullReason],
              ])}${K.steps("What to do", ["Open the candidate in your dashboard and choose a new date and time.", "The candidate is informed automatically once you save it."])}`,
              { cta: { label: "Open my dashboard", url: `${require("../utils/appUrl").appUrl()}/companies/register?tab=login` }, preheader: `${candName} asked to reschedule the ${roundLabel}` }),
          }).catch((e) => logger.warn(`Panel reschedule email failed: ${e.message}`));
        }
      }

      await Notification.create({
        recipientType: "company",
        recipientId: String(app.companyId),
        title: `Reschedule requested · ${candName}`,
        message: `${candName} requested to reschedule the ${roundLabel} (${roleTitle}): ${fullReason}`,
        type: "interview_scheduled",
        meta: { source: "candidate", applicationId: String(app._id), round, reason },
      });
    } catch (notifErr) {
      logger.warn(`Reschedule request notification failed: ${notifErr.message}`);
    }

    res.json({ rescheduleRequest: reqObj });
  } catch (err) {
    res.status(500).json((logger.error(`reschedule-request failed: ${err && err.message}`), { message: "Could not submit your reschedule request." }));
  }
});

// GET /offers/:id/letter - the candidate's own offer letter
candidateRouter.get("/offers/:id/letter", async (req, res) => {
  try {
    const app = await ownApp(req);
    if (!app || !app.hiring?.offer) return res.status(404).json({ message: "No offer letter yet." });
    res.json(await letterPayload(app, app.companyId));
  } catch (err) { res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not load the offer letter." })); }
});

// POST /offers/:id/respond { accept: boolean }
candidateRouter.post("/offers/:id/respond", async (req, res) => {
  const app = await ownApp(req);
  if (app && app.hiring?.offer?.status === "expired") return res.status(400).json({ message: "This offer has expired. Please contact the company if you are still interested." });
  if (!app || !app.hiring?.offer || app.hiring.offer.status !== "sent") return res.status(400).json({ message: "No open offer to respond to." });
  if (offerExpired(app.hiring.offer)) return res.status(400).json({ message: "This offer has expired. Please contact the company if you are still interested." });
  const accept = !!req.body.accept;
  app.hiring.offer.status = accept ? "accepted" : "declined";
  app.hiring.offer.respondedAt = new Date().toISOString();
  if (!accept && app.referral && app.referral.employeeId && !["hired", "joined"].includes(app.referral.status)) {
    app.referral.status = "withdrawn";
    if (typeof app.markModified === "function") app.markModified("referral");
  }
  H.audit(app, "Candidate", accept ? "Offer accepted" : "Offer declined", "");
  app.markModified("hiring");
  await app.save();

  // Tell the company (in-app + email) what the candidate decided - best effort, never blocks the response.
  let cand = null;
  let company = null;
  try {
    cand = app.candidateId && app.candidateId.stage1 ? app.candidateId : await Candidate.findById(app.candidateId).select("email stage1").lean();
    const candName = cand?.stage1?.fullName || cand?.email || "The candidate";
    const offer = app.hiring.offer;
    const roleText = offer.role ? ` for ${offer.role}` : "";
    const title = accept ? `Offer accepted - ${candName}` : `Offer declined - ${candName}`;
    const message = accept
      ? `${candName} accepted your offer${roleText}${offer.ctc ? ` (${offer.ctc} LPA)` : ""}${offer.joinDate ? `. Joining date: ${new Date(offer.joinDate).toLocaleDateString("en-IN")}` : ""}. Next step: share joining and onboarding details.`
      : `${candName} declined your offer${roleText}. You can reach out or move to another candidate.`;
    let runnerLine = "";
    if (!accept) {
      try { const ru = await findRunnerUps(app, { limit: 3 }); if (ru.length) runnerLine = ` Next-best candidates for this opening: ${runnerSummary(ru)}.`; } catch (_) { runnerLine = ""; }
    }
    if (!accept) { try { require("../utils/companyAccess").pushInbox([...(await hiringAdminIds(app.companyId)), ...(app.hiring.hr?.hrId ? [app.hiring.hr.hrId] : [])], { title, message: `${message}${runnerLine}` }); } catch (_) { /* best effort */ } }
    await Notification.create({
      recipientType: "company",
      recipientId: String(app.companyId),
      title,
      message: `${message}${runnerLine}`,
      type: "offer_response",
      meta: { source: "candidate", applicationId: String(app._id), candidateId: String(cand?._id || app.candidateId), accepted: accept },
    });
    company = await Company.findById(app.companyId).select("email companyName").lean();
    if (company?.email) {
      sendTransactionalEmail({
        to: company.email,
        toName: company.companyName || "there",
        subject: title,
        html: wrapEmailTemplate(K.esc(title), `${K.hello(company.companyName, "Hiring Team")}${K.para(K.esc(accept ? `${candName} has accepted your offer.` : `${candName} has declined your offer.`))}${K.details("Offer details", [
          ["Candidate", candName], ["Position", offer.role], ["Annual CTC", offer.ctc ? `${offer.ctc} LPA` : ""], ["Joining date", offer.joinDate ? new Date(offer.joinDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : ""], ["Offer letter no.", offer.letterNo], ["Response", accept ? "Accepted" : "Declined"],
        ])}${K.steps("What you can do next", accept
          ? ["Share the joining and onboarding details with the candidate.", "Update the joining status in <strong>Hiring</strong> on the joining date."]
          : ["Contact the candidate if you want to discuss the offer again.", "Consider the next-best candidates for this opening."], { ordered: false })}${runnerLine ? K.note(K.esc(runnerLine.trim()), "info") : ""}`, { cta: { label: "Open Hiring", url: `${require("../utils/appUrl").appUrl()}/companies/hiring?tab=offers` }, preheader: message }),
      }).catch((e) => logger.warn(`Offer response email failed: ${e.message}`));
    }
  } catch (notifyErr) {
    logger.warn(`Offer response notification failed: ${notifyErr.message}`);
  }
  if (accept && app.referral && app.referral.employeeId) {
    try {
      if (!cand) {
        try { cand = app.candidateId && app.candidateId.stage1 ? app.candidateId : await Candidate.findById(app.candidateId).select("email stage1").lean(); } catch (_) { cand = null; }
      }
      if (!company) {
        try { company = await Company.findById(app.companyId).select("email companyName").lean(); } catch (_) { company = null; }
      }
      await REF.handleReferralOfferAccepted(app, {
        candName: cand?.stage1?.fullName || cand?.email || "Candidate",
        roleTitle: app.hiring.offer?.role || "",
        companyName: company?.companyName || "",
        Employee,
        sendTransactionalEmail,
        wrapEmailTemplate,
        logger,
      });
    } catch (refErr) {
      logger.warn(`Referral offer-accept handling failed: ${refErr.message}`);
    }
  }
  res.json({ status: app.hiring.offer.status });
});

// ===========================================================================
// PUBLIC ROUTER (no login)
// ===========================================================================
const publicRouter = express.Router();
publicRouter.use(require("express-rate-limit")({ windowMs: 15 * 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false, message: { message: "Too many requests - please slow down." } }));

// POST /integration-score  header x-api-key  body { applicationId | candidateEmail, score, tool }
// Option 3: Mettl / iMocha / HackerRank etc. push scores here and they land on the same scoreboard.
publicRouter.post("/integration-score", async (req, res) => {
  try {
    const key = String(req.headers["x-api-key"] || "");
    if (!key) return res.status(401).json({ message: "Missing x-api-key." });
    const setup = await HiringSetup.findOne({ integrationKey: key });
    if (!setup) return res.status(401).json({ message: "Invalid API key." });
    const score = Number(req.body.score);
    if (!Number.isFinite(score) || score < 0 || score > 100) return res.status(400).json({ message: "score must be 0-100." });
    let app = null;
    if (req.body.applicationId) app = await Application.findOne({ _id: req.body.applicationId, companyId: setup.companyId }).populate("candidateId", "email stage1");
    else if (req.body.candidateEmail) {
      const cand = await Candidate.findOne({ email: String(req.body.candidateEmail).toLowerCase().trim() }).select("_id");
      if (cand) app = await Application.findOne({ candidateId: cand._id, companyId: setup.companyId, ...(req.body.jobId ? { jobId: req.body.jobId } : {}) }).populate("candidateId", "email stage1");
    }
    if (!app) return res.status(404).json({ message: "Application not found for this company." });
    if (!app.hiring?.exam?.allocatedAt) return res.status(400).json({ message: "No exam is allocated to this candidate." });
    if (app.hiring.exam.completedAt) return res.status(400).json({ message: "This exam already has a result." });
    const exam = await completeExam(app, { score: Math.round(score), source: `integration${req.body.tool ? ` (${String(req.body.tool).slice(0, 40)})` : ""}`, by: `Integration${req.body.tool ? ` - ${String(req.body.tool).slice(0, 40)}` : ""}` });
    res.json({ ok: true, passed: exam.passed });
  } catch (err) {
    res.status(500).json((logger.error(`hiring route failed: ${err && err.message}`), { message: "Could not record the score." }));
  }
});

// POST /checkin/:token - candidate (or reception) scans the check-in code for an offline round
publicRouter.post("/checkin/:token", async (req, res) => {
  const token = String(req.params.token || "");
  if (token.length < 6) return res.status(400).json({ message: "Invalid check-in code." });
  const app = await Application.findOne({ "hiring.technical.checkinToken": token }).populate("candidateId", "stage1");
  if (!app) return res.status(404).json({ message: "Check-in code not found." });
  if (!app.hiring.technical.checkedInAt) {
    app.hiring.technical.checkedInAt = new Date().toISOString();
    H.audit(app, "Candidate", "Checked in at reception", "");
    app.markModified("hiring");
    await app.save();
  }
  res.json({ ok: true, name: app.candidateId?.stage1?.fullName || "Candidate", panel: app.hiring.technical.panelName, at: app.hiring.technical.checkedInAt });
});

module.exports = { companyRouter, candidateRouter, publicRouter, completeExam };
