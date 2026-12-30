/**
 * Panel-member access for the company hiring flow.
 *
 *  ADMIN side (head admin / branch admin / recruiter; NOT panel members - see requireCompanyAuth):
 *    GET  /members                      panel members with their responsibility, limit and current load
 *    POST /members/assign               { appIds, memberId }  allocate candidates to one member (respects their limit)
 *    POST /members/auto-assign          { stage: "technical"|"hr" }  spread unassigned candidates across members
 *    POST /members/unassign             { appIds, memberId? }  remove one interviewer (or all)
 *    POST /members/reassign             { fromMemberId, toMemberId, appIds? }  move pending interviews to another member
 *    GET  /members/dashboard            monitoring: allocations, interviews, results, reasons, approvals waiting
 *    GET  /members/feedback             panel recommendations for candidates waiting on the admin's decision
 *
 *  PANEL MEMBER side (a CompanyUser with role "panel_member"; the ONLY routes such a login can reach):
 *    GET  /panel/my-interviews          only the candidates allocated to them
 *    POST /panel/:id/feedback           scores + notes + recommendation + reason (+ final-selection recommendation)
 *    GET  /panel/assessments            "Assessment" members only: submitted assessments to evaluate
 *    POST /panel/assessments/:id/evaluate  { remarks }  sign off an assessment result
 *
 * Decisions (moving a candidate on, final approval, offer release) stay with the admin: a panel member only recommends.
 */
const express = require("express");
const mongoose = require("mongoose");
const Application = require("../models/Application");
const CompanyUser = require("../models/CompanyUser");
const Company = require("../models/Company");
const HiringSetup = require("../models/HiringSetup");
const H = require("../utils/hiringFlow");
const HRA = require("../utils/hrAllocation");
const { requireCompanyAuth } = require("../middleware/auth");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const { appUrl } = require("../utils/appUrl");
const logger = require("../utils/logger");
const { HR_CATEGORIES, MARK_MAX, DEFAULT_HR_CUTOFF, scoreHrAssessment, manualsOf, MAX_MANUAL } = require("../utils/hrQuestions");
const { canAssign, pushInbox } = require("../utils/companyAccess");
const { memberCode, candidateCode } = require("../utils/ids");
const { allocationEvents } = require("../utils/allocationHistory");
const { buildCandidateHistory, offerStatusOf } = require("../utils/candidateHistory");
const { sanitizeReferralSummary } = require("../utils/referrals");
const PW = require("../utils/panelWorkload");
const Job = require("../models/Job");
const Notification = require("../models/Notification");
const HiringExam = require("../models/HiringExam");
const ASM = require("../utils/assessments");
const CRN = require("../utils/customRounds");
const SD = require("../utils/shortlistDetails");
const { interviewEmailHtml } = require("../utils/interviewEmail");
const { NEW_DEFAULT_INTERVIEW_QUESTIONS } = require("../data/defaultInterviewQuestions");

const EXTRA_CODING_QUESTIONS = [
  { q: "Explain the difference between CPT Category I, Category II and Category III codes.", a: "Category I covers standard procedures/services; Category II tracks performance/quality measures (optional); Category III tracks emerging/experimental technologies." },
  { q: "When would you apply Modifier 25 versus Modifier 59 on an outpatient claim?", a: "Modifier 25 is appended to a significant, separately identifiable E/M service on the same day as a procedure; Modifier 59 identifies distinct procedural services not normally reported together." },
];
let _presetsCache = null;
function buildQuestionBankPresets() {
  if (_presetsCache) return _presetsCache;
  const domains = ["Medical Coding", "Accounts Receivable", "Medical Billing", "Eligibility & Verification"];
  const out = {};
  for (const d of domains) {
    const seen = new Set();
    const list = [];
    for (const item of NEW_DEFAULT_INTERVIEW_QUESTIONS) {
      if (item.domain !== d || seen.has(item.text)) continue;
      seen.add(item.text);
      list.push({ q: String(item.text).slice(0, 200), a: String(item.correctAnswer || "").slice(0, 1000) });
      if (list.length >= 10) break;
    }
    if (d === "Medical Coding") {
      for (const ex of EXTRA_CODING_QUESTIONS) {
        if (list.length >= 10) break;
        if (!seen.has(ex.q)) list.push(ex);
      }
    }
    out[d] = list;
  }
  _presetsCache = out;
  return out;
}

/** jobId -> title (the company's published role first, then Job records). Never throws. */
async function jobTitleMap(companyId, jobIds) {
  const titles = {};
  try {
    const co = await Company.findById(companyId).select("jobId jdPublished stage9").lean();
    if (co && co.jdPublished && co.jobId) titles[co.jobId] = (co.stage9 && co.stage9.roletitle) || "Untitled role";
    const ids = [...new Set((jobIds || []).filter((id) => id && !titles[id]))];
    if (ids.length) (await Job.find({ jobId: { $in: ids } }).select("jobId fields.roletitle").lean()).forEach((j) => { titles[j.jobId] = (j.fields && j.fields.roletitle) || "Untitled role"; });
  } catch (_) { /* titles are cosmetic */ }
  return titles;
}
/** The job description behind each opening ({ jobId: details }), so an interviewer can read the requirements before the interview. */
async function jobDescriptionMap(companyId, jobIds) {
  const out = {};
  try {
    const ids = [...new Set((jobIds || []).filter(Boolean))];
    if (!ids.length) return out;
    const co = await Company.findById(companyId).select("jobId stage9").lean();
    const add = (id, fields) => { const d = SD.roleDetails(fields, id); if (d) out[id] = d; };
    if (co && co.jobId && ids.includes(co.jobId)) add(co.jobId, co.stage9);
    ((await Job.find({ companyId, jobId: { $in: ids } }).select("jobId fields").lean()) || []).forEach((j) => add(j.jobId, j.fields));
  } catch (err) { logger.warn(`Job descriptions skipped: ${err.message}`); }
  return out;
}
const K = require("../utils/emailKit");
const { eduDocsForCompany, eduDocsOf, eduUnlocked } = require("../utils/educationDocs");

const router = express.Router();
router.param("id", (req, res, next, v) => (/^[a-f0-9]{24}$/i.test(String(v || "")) ? next() : res.status(404).json({ message: "Not found." })));
/** Best available display name for a candidate: full name, else the part of their email before the @ (same fallback the admin side uses). */
const candName = (c) => { const n = c && c.stage1 && String(c.stage1.fullName || "").trim(); return n || String((c && c.email) || "").split("@")[0] || "Candidate"; };
const ROUND_STAGES = ["technical", "hr"];
const ownerKey = (stage) => (stage === "technical" ? "technical" : "hr");

// A round can have more than one interviewer (assignedMemberIds); assignedMemberId/Name stay as the primary.
const { findClash } = require("../utils/interviewClash");
const IT = require("../utils/interviewTimes");
const clashText = (name, at) => `${name || "That interviewer"} already has another interview at ${H.formatIst(new Date(at))}. Pick a different time (at least 45 minutes apart) or a different interviewer.`;
const idsOf = (r) => (r ? (Array.isArray(r.assignedMemberIds) && r.assignedMemberIds.length ? r.assignedMemberIds : r.assignedMemberId ? [r.assignedMemberId] : []) : []).map(String);
const assignedIds = (app) => { const h = app.hiring || {}; return h.stage === "technical" ? idsOf(h.technical) : h.stage === "hr" ? idsOf(h.hr) : []; };
const assignedId = (app) => assignedIds(app)[0] || "";
const namesOf = (r) => (Array.isArray(r?.assignedMemberNames) && r.assignedMemberNames.length ? r.assignedMemberNames : r?.assignedMemberName ? [r.assignedMemberName] : []);

async function loadFlowApps(companyId, extra = {}) {
  return Application.find({ companyId, "hiring.stage": { $in: ROUND_STAGES }, ...extra }).populate("candidateId");
}
const adminOnly = (req, res, next) => (req.companyUser && req.companyUser.role === "panel_member" ? res.status(403).json({ message: "Admin access only." }) : next());
// Allocation and reassignment are the admin's (head admin, branch admin or backup admin) - not a plain recruiter.
const adminWrite = (req, res, next) => (canAssign(req) ? next() : res.status(403).json({ message: "Only the company admin (or backup admin) can allocate candidates." }));
const panelOnly = (req, res, next) => (req.companyUser && req.companyUser.role === "panel_member" ? next() : res.status(403).json({ message: "This page is for panel member logins." }));

// `apps` stays the Technical / HR candidates (what allocation and reassignment work on); `load` also counts candidates a member holds in an extra round,
// so a member's interview limit covers every interview they are asked to take.
async function memberLoads(companyId) {
  const apps = await loadFlowApps(companyId);
  let extra = [];
  try { extra = (await Application.find({ companyId, "hiring.stage": "custom" }).select("hiring.stage hiring.custom")) || []; } catch (e) { extra = []; }
  return { apps, load: PW.loadMap([...apps, ...(Array.isArray(extra) ? extra : [])]) };
}

function memberJson(u, load) {
  return { id: String(u._id), memberCode: memberCode(u._id), expertise: u.expertise || "", availability: u.availability || "", mobile: u.mobile || "", name: u.name, email: u.email, designation: u.designation || "", responsibility: u.responsibility || "", rounds: u.rounds || [], interviewLimit: u.interviewLimit || 0, assigned: load[String(u._id)] || 0, active: u.active !== false };
}

router.get("/members", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const users = await CompanyUser.find({ companyId: req.companyId, role: "panel_member" }).sort({ name: 1 }).lean();
    const { apps, load } = await memberLoads(req.companyId);
    const titles = await jobTitleMap(req.companyId, apps.map((a) => a.jobId));
    const waiting = apps.map((a) => {
      const h = a.hiring || {};
      const c = a.candidateId || {};
      return { id: String(a._id), code: candidateCode(c._id), jobId: a.jobId || "", jobTitle: titles[a.jobId] || "", name: candName(c), city: c.stage1?.city || "", stage: h.stage, assignedMemberId: assignedId(a) || "", assignedMemberIds: assignedIds(a), assignedMemberName: namesOf(h.stage === "technical" ? h.technical : h.hr).join(", "), panelName: h.technical?.panelName || "" };
    });
    res.json({ members: users.map((u) => memberJson(u, load)), candidates: waiting });
  } catch (err) { logger.error(`Panel members list: ${err.message}`); res.status(500).json({ message: "Could not load panel members." }); }
});

async function notifyMember(member, count, company) {
  if (count) pushInbox([member._id], { title: `${count} candidate${count === 1 ? "" : "s"} allocated to you`, message: `${company?.companyName || "Your company"} allocated ${count} candidate${count === 1 ? "" : "s"} for you to interview. Open My Candidates.` });
  if (!member.email || !count) return;
  sendTransactionalEmail({
    to: member.email, toName: member.name, subject: `${count} candidate${count === 1 ? "" : "s"} allocated to you for interview`,
    html: wrapEmailTemplate("New interviews allocated", `${K.hello(member.name, "Interviewer")}${K.para(`<strong>${K.esc(company?.companyName || "Your company")}</strong> has allocated new interviews to you.`)}${K.details("Allocation details", [["Company", company?.companyName], ["Candidates allocated", String(count)], ["Your login email", member.email]])}${K.steps("What to do", [
      "Sign in and open <strong>My Candidates</strong> to see each profile and job description.",
      "Set the interview type, date and time, and add the meeting link. The candidate is informed automatically.",
      "Submit your scores and recommendation after the interview.",
    ])}`, { preheader: `${count} candidate${count === 1 ? "" : "s"} waiting for your interview`, cta: { label: "Open My Candidates", url: `${appUrl()}/companies/register?tab=login` } }),
  }).catch((e) => logger.warn(`Panel member email failed: ${e.message}`));
}

function memberCovers(member, roundKey) {
  const rs = (member && member.rounds) || [];
  return !rs.length || rs.includes(roundKey);
}

async function applyAssignments(req, pairs, by, mode = "replace") {
  // pairs: [{ app, member }]. Assigns the current stage AND pre-assigns any upcoming rounds the member covers
  // so the candidate flows automatically across their assigned rounds without separate Admin re-allocation.
  const touched = {};
  for (const { app, member } of pairs) {
    const h = H.ensureHiring(app);
    const assignOn = (key, m, assignMode) => {
      const cur = h[key] || {};
      const ids = assignMode === "add" ? [...new Set([...idsOf(cur), String(m._id)])] : [String(m._id)];
      const names = assignMode === "add" ? [...new Set([...namesOf(cur), m.name])] : [m.name];
      h[key] = { ...cur, assignedMemberId: ids[0], assignedMemberName: names[0], assignedMemberIds: ids, assignedMemberNames: names };
    };
    const isFlowStage = ["technical", "hr"].includes(h.stage);
    const primaryKey = isFlowStage ? ownerKey(h.stage) : (memberCovers(member, "technical") ? "technical" : "hr");
    assignOn(primaryKey, member, mode);
    if (primaryKey !== "technical" && memberCovers(member, "technical") && !idsOf(h.technical).length) {
      assignOn("technical", member, "replace");
    }
    if (primaryKey !== "hr" && memberCovers(member, "hr") && !idsOf(h.hr).length) {
      assignOn("hr", member, "replace");
    }
    if (memberCovers(member, "custom") && h.custom && !idsOf(h.custom).length) {
      assignOn("custom", member, "replace");
    }
    H.audit(app, by, mode === "add" ? "Co-interviewer added" : "Allocated to panel member", `${member.name} (${h.stage || primaryKey})`);
    app.markModified("hiring");
    await app.save();
    touched[String(member._id)] = (touched[String(member._id)] || 0) + 1;
  }
  return touched;
}

router.post("/members/assign", requireCompanyAuth, adminOnly, adminWrite, async (req, res) => {
  try {
    const member = await CompanyUser.findOne({ _id: req.body.memberId, companyId: req.companyId, role: "panel_member", active: true });
    if (!member) return res.status(404).json({ message: "Panel member not found or disabled." });
    const ids = Array.isArray(req.body.appIds) ? req.body.appIds : [];
    const mode = req.body.mode === "add" ? "add" : "replace";
    const found = await Application.find({ companyId: req.companyId, _id: { $in: ids }, "hiring.stage": { $in: ["applied", "exam", "technical", "hr", "custom"] } }).populate("candidateId");
    const apps = found.filter((a) => {
      const curIds = assignedIds(a);
      if (["technical", "hr"].includes(a.hiring?.stage)) return !curIds.includes(String(member._id)) || (mode === "replace" && curIds.length > 1);
      return true; // pre-allocation from applied/exam/custom
    });
    if (!apps.length) return res.status(400).json({ message: "Select candidates that are eligible for allocation." });
    const { load } = await memberLoads(req.companyId);
    const room = member.interviewLimit > 0 ? member.interviewLimit - (load[String(member._id)] || 0) : Infinity;
    if (apps.length > room) return res.status(400).json({ message: `${member.name} can take ${Math.max(0, room)} more interview(s) (limit ${member.interviewLimit}). Raise their limit or pick fewer candidates.` });
    const by = req.companyUser ? req.companyUser.name : "Company admin";
    await applyAssignments(req, apps.map((app) => ({ app, member })), by, mode);
    notifyMember(member, apps.length, await Company.findById(req.companyId).select("companyName").lean());
    res.json({ assigned: apps.length });
  } catch (err) { logger.error(`Panel assign: ${err.message}`); res.status(500).json({ message: "Could not allocate." }); }
});

router.post("/members/unassign", requireCompanyAuth, adminOnly, adminWrite, async (req, res) => {
  try {
    const ids = Array.isArray(req.body.appIds) ? req.body.appIds : [];
    const only = req.body.memberId ? String(req.body.memberId) : "";
    const apps = await loadFlowApps(req.companyId, { _id: { $in: ids } });
    let n = 0;
    for (const app of apps) {
      const h = H.ensureHiring(app); const key = ownerKey(h.stage); const cur = h[key] || {};
      const curIds = idsOf(cur);
      if (!curIds.length) continue;
      if (h.stage === "technical" && (cur.scores || []).length) continue; // scoring already started
      const keepIdx = only ? curIds.map((x, i) => (x === only ? -1 : i)).filter((i) => i >= 0) : [];
      const names = namesOf(cur);
      const nIds = keepIdx.map((i) => curIds[i]), nNames = keepIdx.map((i) => names[i]);
      h[key] = { ...cur, assignedMemberId: nIds[0] || "", assignedMemberName: nNames[0] || "", assignedMemberIds: nIds, assignedMemberNames: nNames };
      H.audit(app, req.companyUser ? req.companyUser.name : "Company admin", "Panel member allocation removed", only ? names[curIds.indexOf(only)] || "" : "");
      app.markModified("hiring"); await app.save(); n += 1;
    }
    res.json({ unassigned: n });
  } catch (err) { res.status(500).json({ message: "Could not remove allocation." }); }
});

// Move a member's pending interviews to someone else (absence / overload). Interviews they already gave feedback on stay with them.
router.post("/members/reassign", requireCompanyAuth, adminOnly, adminWrite, async (req, res) => {
  try {
    const [from, to] = await Promise.all([
      CompanyUser.findOne({ _id: req.body.fromMemberId, companyId: req.companyId, role: "panel_member" }),
      CompanyUser.findOne({ _id: req.body.toMemberId, companyId: req.companyId, role: "panel_member", active: true }),
    ]);
    if (!from || !to || String(from._id) === String(to._id)) return res.status(400).json({ message: "Choose two different panel members." });
    const want = Array.isArray(req.body.appIds) && req.body.appIds.length ? new Set(req.body.appIds.map(String)) : null;
    const apps = (await loadFlowApps(req.companyId)).filter((a) => assignedIds(a).includes(String(from._id)) && (!want || want.has(String(a._id)))
      && !(a.hiring.panelFeedback || []).some((f) => f.memberId === String(from._id) && f.round === a.hiring.stage) && !assignedIds(a).includes(String(to._id)));
    if (!apps.length) return res.status(400).json({ message: `${from.name} has no pending interviews to move.` });
    const { load } = await memberLoads(req.companyId);
    const room = to.interviewLimit > 0 ? to.interviewLimit - (load[String(to._id)] || 0) : Infinity;
    if (apps.length > room) return res.status(400).json({ message: `${to.name} can take only ${Math.max(0, room)} more (limit ${to.interviewLimit}).` });
    const by = req.companyUser ? req.companyUser.name : "Company admin";
    for (const app of apps) {
      const h = H.ensureHiring(app); const key = ownerKey(h.stage); const cur = h[key];
      const ids = idsOf(cur).map((x) => (x === String(from._id) ? String(to._id) : x));
      const names = idsOf(cur).map((x, i) => (x === String(from._id) ? to.name : namesOf(cur)[i] || ""));
      h[key] = { ...cur, assignedMemberId: ids[0], assignedMemberName: names[0], assignedMemberIds: ids, assignedMemberNames: names };
      H.audit(app, by, "Interview reassigned", `${from.name} -> ${to.name} (${h.stage})`);
      app.markModified("hiring"); await app.save();
    }
    notifyMember(to, apps.length, await Company.findById(req.companyId).select("companyName").lean());
    res.json({ moved: apps.length });
  } catch (err) { logger.error(`Panel reassign: ${err.message}`); res.status(500).json({ message: "Could not reassign." }); }
});

// Spread unassigned candidates over members (who cover that round), least-loaded first, never past a member's limit.
router.post("/members/auto-assign", requireCompanyAuth, adminOnly, adminWrite, async (req, res) => {
  try {
    const stage = req.body.stage === "hr" ? "hr" : "technical";
    const users = (await CompanyUser.find({ companyId: req.companyId, role: "panel_member", active: true }).lean())
      .filter((u) => !(u.rounds || []).length || u.rounds.includes(stage));
    if (!users.length) return res.status(400).json({ message: `No active panel member covers the ${stage === "hr" ? "HR" : "technical"} round. Add one in Team Logins.` });
    const { apps, load } = await memberLoads(req.companyId);
    const todo = apps.filter((a) => a.hiring.stage === stage && !assignedIds(a).length);
    const pairs = []; let left = 0;
    for (const app of todo) {
      const open = users.filter((u) => !(u.interviewLimit > 0) || (load[String(u._id)] || 0) < u.interviewLimit)
        .sort((a, b) => (load[String(a._id)] || 0) - (load[String(b._id)] || 0) || String(a.name).localeCompare(String(b.name)))[0];
      if (!open) { left += 1; continue; }
      load[String(open._id)] = (load[String(open._id)] || 0) + 1;
      pairs.push({ app, member: open });
    }
    const touched = await applyAssignments(req, pairs, req.companyUser ? req.companyUser.name : "Company admin");
    const company = await Company.findById(req.companyId).select("companyName").lean();
    users.forEach((u) => notifyMember(u, touched[String(u._id)] || 0, company));
    res.json({ assigned: pairs.length, notAssigned: left });
  } catch (err) { logger.error(`Panel auto-assign: ${err.message}`); res.status(500).json({ message: "Could not auto-allocate." }); }
});

// What the panel recommended - shown to the admin before they decide.
// GET /members/candidate/:id/history - one candidate's full round-wise record for the admin
router.get("/members/candidate/:id/history", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Candidate not found." });
    const titles = await jobTitleMap(req.companyId, [app.jobId]);
    const hs = await HiringSetup.findOne({ companyId: req.companyId }).lean();
    const jc = H.forJob(hs || {}, app.jobId);
    const out = buildCandidateHistory(app, app.candidateId, titles[app.jobId] || "", { maxes: { technical: jc.technicalMaxMarks, hr: jc.hrMaxMarks } });
    out.documents = { resume: require("../utils/resumeAccess").resumeOf(app.candidateId) ? { fileApi: `/company/hiring/applications/${app._id}/resume` } : null, education: eduDocsForCompany(app.candidateId, eduUnlocked(app), app._id) };
    out.applicationId = String(app._id);
    out.jobId = app.jobId || "";
    res.json(out);
  } catch (err) { logger.error(`Candidate history: ${err.message}`); res.status(500).json({ message: "Could not load the candidate history." }); }
});

// GET /members/allocation-history?member=<name> - every allocate / reassign / release event
router.get("/members/allocation-history", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const apps = await Application.find({ companyId: req.companyId, "hiring.audit.action": { $in: require("../utils/allocationHistory").ACTIONS } }).populate("candidateId", "stage1 email").lean();
    res.json({ events: allocationEvents(apps, { memberName: req.query.member }) });
  } catch (err) { logger.error(`Allocation history: ${err.message}`); res.status(500).json({ message: "Could not load the allocation history." }); }
});

router.get("/members/feedback", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const apps = await Application.find({ companyId: req.companyId, "hiring.panelFeedback.0": { $exists: true } }).populate("candidateId", "stage1.fullName email");
    res.json({ items: apps.map((a) => ({ id: String(a._id), name: candName(a.candidateId), stage: a.hiring.stage, feedback: a.hiring.panelFeedback })) });
  } catch (err) { res.status(500).json({ message: "Could not load feedback." }); }
});

// GET /members/interview-records - every submitted interview result of the company, newest first (Training Manager and admins)
router.get("/members/interview-records", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const apps = await Application.find({ companyId: req.companyId, "hiring.panelFeedback.0": { $exists: true } }).populate("candidateId", "stage1.fullName stage1.specialty email").lean();
    const jobIds = [...new Set(apps.map((a) => a.jobId).filter(Boolean))];
    const [jobs, co] = await Promise.all([Job.find({ jobId: { $in: jobIds } }).select("jobId fields.roletitle").lean(), Company.findById(req.companyId).select("jobId stage9.roletitle").lean()]);
    const titles = Object.fromEntries(jobs.map((j) => [j.jobId, (j.fields && j.fields.roletitle) || ""]));
    if (co && co.jobId && !titles[co.jobId]) titles[co.jobId] = (co.stage9 && co.stage9.roletitle) || "";
    const records = apps.flatMap((a) => (a.hiring.panelFeedback || []).map((f) => ({
      id: `${a._id}-${f.memberId}-${f.round}-${f.roundId || ""}`, applicationId: String(a._id), candidate: candName(a.candidateId), email: (a.candidateId && a.candidateId.email) || "",
      specialty: [].concat((a.candidateId && a.candidateId.stage1 && a.candidateId.stage1.specialty) || []).join(", "),
      jobTitle: titles[a.jobId] || a.jobId || "", stageNow: a.hiring.stage, round: f.round === "custom" ? f.roundName || "Extra round" : f.round === "hr" ? "HR round" : "Technical round",
      interviewer: f.memberName || "", pct: f.pct ?? null, passMark: f.passMark ?? null, recommendation: f.recommendation || "", reason: f.reason || "", notes: f.notes || "",
      scores: Object.entries(f.scores || {}).map(([label, value]) => ({ label, value })), at: f.at || null,
    }))).sort((x, y) => new Date(y.at || 0) - new Date(x.at || 0));
    res.json({ records });
  } catch (err) { logger.error(`Interview records: ${err.message}`); res.status(500).json({ message: "Could not load the interview records." }); }
});

// ---------------------------------------------------------------- panel member side
/** Is the HR round still ahead of a candidate who is in round `afterKey`? */
function hrIsAhead(setup, jobId, afterKey) {
  const s = H.forJob(setup, jobId);
  let k = afterKey;
  for (let i = 0; i < 20; i += 1) {
    k = H.nextRound(s, k);
    if (k === "hr") return true;
    if (k === "approval") return false;
  }
  return false;
}

/** Who can take the HR round: the HR executive logins, or (when the company has none) the panel members who take HR rounds. */
async function hrChoices(companyId) {
  const logins = await HRA.hrLogins(companyId);
  if (logins.length) {
    const load = await HRA.hrLoadMap(companyId).catch(() => ({}));
    return logins.map((u) => ({ id: String(u._id), kind: "hr", name: u.name, city: u.city || "", load: load[String(u._id)] || 0, limit: Number(u.interviewLimit) || 0, full: HRA.isFull(u, load) }));
  }
  const members = (await CompanyUser.find({ companyId, role: "panel_member", active: true }).lean()) || [];
  const { load } = await memberLoads(companyId).catch(() => ({ load: {} }));
  return members.filter((u) => memberCovers(u, "hr")).map((u) => ({ id: String(u._id), kind: "panel", name: u.name, city: u.city || "", load: load[String(u._id)] || 0, limit: Number(u.interviewLimit) || 0, full: HRA.isFull(u, load) }));
}

/** Remember (or forget) the HR interviewer this member chose. Returns an error message, or "". */
async function rememberHrChoice({ h, companyId, id, actorUser }) {
  const me = String(actorUser._id);
  if (!id) {
    if (h.preferredHr && h.preferredHr.byId === me) delete h.preferredHr; // back to automatic
    return "";
  }
  const pick = (await hrChoices(companyId)).find((x) => x.id === String(id));
  if (!pick) return "The HR you chose is not available any more. Choose another one, or use automatic.";
  if (pick.full) return `${pick.name} already has the maximum number of interviews (${pick.limit}). Choose another HR, or use automatic.`;
  h.preferredHr = { id: pick.id, kind: pick.kind, name: pick.name, byId: me, by: actorUser.name || "Interviewer", at: new Date().toISOString() };
  return "";
}

router.get("/panel/my-interviews", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const meIds = mongoose.Types.ObjectId.isValid(me) ? [me, new mongoose.Types.ObjectId(me)] : [me];
    const [mine, setup] = await Promise.all([
      Application.find({
        companyId: req.companyId,
        $or: [
          { "hiring.technical.assignedMemberId": { $in: meIds } },
          { "hiring.hr.assignedMemberId": { $in: meIds } },
          { "hiring.custom.assignedMemberId": { $in: meIds } },
          { "hiring.technical.assignedMemberIds": { $in: meIds } },
          { "hiring.hr.assignedMemberIds": { $in: meIds } },
          { "hiring.custom.assignedMemberIds": { $in: meIds } },
        ],
      }).populate("candidateId"),
      HiringSetup.findOne({ companyId: req.companyId }).lean(),
    ]);
    const titles = await jobTitleMap(req.companyId, mine.map((a) => a.jobId));
    const items = mine.map((a) => {
      const h = a.hiring || {}; const c = a.candidateId || {}; const s1 = c.stage1 || {};
      const inT = idsOf(h.technical).includes(me), inH = idsOf(h.hr).includes(me), inC = !!h.custom && idsOf(h.custom).includes(me);
      // the round that is running now wins; otherwise the member's latest involvement
      const round = inC && h.stage === "custom" ? "custom" : inT && h.stage === "technical" ? "technical" : inH && h.stage === "hr" ? "hr" : (inC ? "custom" : inT ? "technical" : "hr");
      const r = (round === "custom" ? h.custom : h[round]) || {};
      const cid = round === "custom" ? (h.custom && h.custom.roundId) || "" : "";
      const sameRound = (f) => f.round === round && (round !== "custom" || f.roundId === cid);
      const myFeedback = (h.panelFeedback || []).filter((f) => f.memberId === me && sameRound(f)).slice(-1)[0] || null;
      const allFeedback = (h.panelFeedback || []).filter((f) => f.memberId === me).map((f) => ({ round: f.round, roundName: f.roundName || "", recommendation: f.recommendation, reason: f.reason, pct: f.pct, final: !!f.recommendFinal, at: f.at }));
      return {
        id: String(a._id), round, active: h.stage === (round === "custom" ? "custom" : round) && (round !== "custom" || cid === ((h.custom && h.custom.roundId) || "")),
        maxMarks: round === "custom" ? 100 : round === "hr" ? (Number(H.forJob(setup, a.jobId).hrMaxMarks) || 100) : (Number(H.forJob(setup, a.jobId).technicalMaxMarks) || 100),
        roundName: round === "custom" ? ((h.custom && h.custom.name) || "Extra round") : round === "hr" ? "HR round" : "Technical round",
        jobId: a.jobId || "", jobTitle: titles[a.jobId] || "",
        durationMin: round === "custom" ? ((h.custom && h.custom.durationMin) || 30) : round === "hr" ? ((H.forJob(setup, a.jobId).hrDurationMin) || 30) : ((H.forJob(setup, a.jobId).technicalDurationMin) || 45),
        candidate: { code: candidateCode(c._id), email: c.email || "", mobile: c.mobile || s1.mobile || "", hasResume: !!c.resumeUrl, name: candName(c), city: s1.city || "", experience: s1.experience || "", degree: s1.degree || "", college: s1.collegeName || "", specialty: c.stage2?.specialty || c.rcmDomainSelection?.primaryDomain || "", certification: c.stage3 && !c.stage3.skipped ? String(c.stage3.certName || c.stage3.name || "") : "" },
        referral: sanitizeReferralSummary(a.referral),
        examPct: h.exam?.pct ?? h.exam?.score ?? null,
        stage: h.stage,
        status: h.stage === "rejected" ? "rejected" : h.stage === "hold" ? "hold" : (h.stage === "approval" || h.stage === "offered") ? "selected" : "pending",
        reason: (h.stage === "rejected" && (h.rejection?.reason || h.hr?.decisionReason)) || (h.stage === "hold" && (h.hr?.decisionReason || h.hr?.notes)) || (h.technical?.decisionReason && !h.hr?.decisionReason ? h.technical.decisionReason : "") || h.hr?.decisionReason || "",
        finalApproval: h.stage === "offered" ? "offer released" : h.approval?.selected ? "selected by admin - offer pending" : h.stage === "approval" ? "waiting for admin approval" : "",
        offer: h.offer ? { status: h.offer.status, role: h.offer.role, joinDate: h.offer.joinDate } : null,
        hrAssessment: h.hr?.assessment ? { pct: h.hr.assessment.pct, total: h.hr.assessment.total, outOf: h.hr.assessment.outOf, passed: h.hr.assessment.passed } : null,
        schedule: { mode: r.mode || r.interview?.mode || "", scheduledAt: r.scheduledAt || r.interview?.scheduledAt || null, meetingLink: r.meetingLink || r.interview?.meetingLink || (round === "technical" && (r.mode || "virtual") === "virtual" ? (a.interviewMeetingLink || "") : ""), office: r.office || r.interview?.office || r.interview?.location || "", joinOpen: h.stage === round && !r.interviewCompletedAt && !r.completedAt && !r.decision && !myFeedback, panelJoined: Boolean(r.panelJoinedAt || (r.panelStarts && Object.keys(r.panelStarts).length)), candidateJoinedAt: r.joinedAt || r.interview?.joinedAt || null, rescheduleRequest: r.rescheduleRequest || null },
        hrManualQ: (h.hr && h.hr.questions && h.hr.questions.manual) || "",
        hrManualQs: manualsOf(h.hr && h.hr.questions),
        myFeedback, allFeedback,
        interviewStatus: myFeedback ? "Completed" : (r.panelStarts && r.panelStarts[me]) ? "In Progress" : "Scheduled",
        ...(round === "custom" ? { passMark: Number(h.custom && h.custom.cutoffPct) || 60, adminOutcome: h.custom && h.custom.decision ? { decision: h.custom.decision, score: h.custom.score } : null } : {}),
        startedAt: (r.panelStarts && r.panelStarts[me]) || null,
        canChooseHr: h.stage === round && round !== "hr" && !(h.hr && h.hr.decision) && hrIsAhead(setup || {}, a.jobId, round === "custom" ? CRN.afterKeyOf(h.custom) : round),
        chosenHr: h.preferredHr ? { id: h.preferredHr.id, name: h.preferredHr.name, by: h.preferredHr.by } : null,
        myTime: IT.timesOf(h).find((x) => x.memberId === me && x.round === round && x.roundId === cid) || null,
      };
    });
    const hrList = items.some((x) => x.active && x.canChooseHr) ? await hrChoices(req.companyId).catch(() => []) : [];
    res.json({ jobs: await jobDescriptionMap(req.companyId, mine.map((a) => a.jobId)), hrChoices: hrList, hrAllocMode: HRA.modeOf(setup), officeAddress: (setup && setup.officeAddress) || "", canAddRounds: !setup || setup.panelCanAddRounds !== false, member: { name: req.companyUser.name, responsibility: req.companyUser.responsibility || "", limit: req.companyUser.interviewLimit || 0 }, criteria: (setup && setup.scorecardCriteria) || [], hrCategories: HR_CATEGORIES, hrMarkMax: MARK_MAX, hrMaxQuestions: MAX_MANUAL, hrPassMark: Number(setup && setup.hrCutoffPct) > 0 ? Number(setup.hrCutoffPct) : DEFAULT_HR_CUTOFF, checklistQuestions: ((setup && setup.checklistQuestions) || []).slice(0, 10), qaQuestions: ((setup && setup.qaQuestions) || []).slice(0, 30).map((x) => ({ q: x.q, a: x.a })), questionBankPresets: buildQuestionBankPresets(), cutoffs: { exam: (setup && setup.examCutoffPct) || 65, technical: (setup && setup.technicalCutoffPct) || 60, hr: (setup && setup.hrCutoffPct) || 60 }, durations: { technical: (setup && setup.technicalDurationMin) || 45, hr: (setup && setup.hrDurationMin) || 30 }, items });
  } catch (err) { logger.error(`My interviews: ${err.message}`); res.status(500).json({ message: "Could not load your interviews." }); }
});

// Save reusable technical question bank defaults (10-question checklist and/or Q&A bank) for the company's panel.
router.put("/panel/question-bank", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const update = {};
    if (Array.isArray(req.body.checklistQuestions)) {
      update.checklistQuestions = req.body.checklistQuestions.map((x) => String(x || "").trim().slice(0, 200)).slice(0, 10);
    }
    if (Array.isArray(req.body.qaQuestions)) {
      update.qaQuestions = req.body.qaQuestions
        .map((x) => ({ q: String((x && x.q) || "").trim().slice(0, 300), a: String((x && x.a) || "").trim().slice(0, 1000) }))
        .filter((x) => x.q)
        .slice(0, 30);
    }
    if (!Object.keys(update).length) {
      return res.status(400).json({ message: "Provide checklistQuestions or qaQuestions to save." });
    }
    const saved = await HiringSetup.findOneAndUpdate(
      { companyId: req.companyId },
      { $set: update },
      { upsert: true, new: true }
    ).lean();
    res.json({
      checklistQuestions: (saved && saved.checklistQuestions) || [],
      qaQuestions: ((saved && saved.qaQuestions) || []).map((x) => ({ q: x.q, a: x.a })),
    });
  } catch (err) {
    logger.error(`Save panel question bank: ${err.message}`);
    res.status(500).json({ message: "Could not save question bank." });
  }
});

// Panel member adds or updates the meeting link (and optional date/time) for their assigned interview,
// updates the shared application record (visible in Admin Dashboard & Candidate Dashboard), and notifies the student.
router.put("/panel/:id/meeting-link", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const link = String(req.body.meetingLink || "").trim().slice(0, 400);
    if (!/^https?:\/\/\S+$/i.test(link)) {
      return res.status(400).json({ message: "Paste a valid meeting link (Zoom / Meet / Teams) starting with https://" });
    }
    let whenIso = null;
    if (req.body.scheduledAt) {
      const d = new Date(req.body.scheduledAt);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ message: "Choose a valid interview date and time." });
      if (d <= new Date()) return res.status(400).json({ message: "The interview date and time must be in the future." });
      whenIso = d.toISOString();
    }
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage === "hr" ? "hr" : h.stage === "custom" ? "custom" : "technical";
    const r = round === "custom" ? h.custom : h[round];
    if (!["technical", "hr", "custom"].includes(h.stage) || !r || !idsOf(r).includes(me)) {
      return res.status(403).json({ message: "This interview is not allocated to you." });
    }
    if (whenIso) {
      const clash = await findClash({ companyId: req.companyId, memberIds: idsOf(r), atMs: new Date(whenIso).getTime(), excludeAppId: app._id });
      if (clash) return res.status(409).json({ message: clashText(namesOf(r)[idsOf(r).indexOf(clash.memberId)], clash.at) });
    }
    const by = req.companyUser.name || req.companyUser.email || "Panel member";
    if (round === "technical") {
      r.mode = "virtual";
      r.meetingLink = link;
      if (whenIso) { r.scheduledAt = whenIso; r.joinedAt = null; r.panelJoinedAt = null; r.rescheduleRequest = null; }
    } else if (round === "hr") {
      r.interview = {
        ...(r.interview || {}),
        mode: "virtual",
        modeLabel: "Virtual (camera on)",
        type: (r.interview && r.interview.type) || "standard",
        typeLabel: (r.interview && r.interview.typeLabel) || "Standard HR round",
        meetingLink: link,
        ...(whenIso ? { scheduledAt: whenIso, joinedAt: null } : {}),
      };
      if (whenIso) { r.joinedAt = null; r.panelJoinedAt = null; r.rescheduleRequest = null; }
    } else {
      r.interview = {
        ...(r.interview || {}),
        mode: "online",
        meetingLink: link,
        ...(whenIso ? { scheduledAt: whenIso, joinedAt: null } : {}),
      };
      if (whenIso) { r.joinedAt = null; r.panelJoinedAt = null; r.rescheduleRequest = null; }
    }
    app.interviewType = "Virtual";
    app.interviewMeetingLink = link;
    const finalWhen = whenIso || r.scheduledAt || (r.interview && r.interview.scheduledAt) || null;
    if (finalWhen) {
      app.interviewScheduledAt = new Date(finalWhen);
      app.interviewTimeText = finalWhen;
    }
    const roundLabel = round === "hr" ? "HR round" : round === "custom" ? (r.name || "Extra round") : "Technical round";
    H.audit(app, by, "Meeting link updated", `${roundLabel} - ${link}`);
    app.markModified("hiring");
    await app.save();

    const company = await Company.findById(req.companyId).select("companyName").lean();
    const companyName = (company && company.companyName) || "employer";
    const email = app.candidateId && app.candidateId.email;
    const name = app.candidateId && app.candidateId.stage1 && app.candidateId.stage1.fullName;
    const whenText = finalWhen ? new Date(finalWhen).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "";
    await H.notifyCandidate(app, {
      title: `${roundLabel} meeting link - ${companyName}`,
      message: `Your ${roundLabel.toLowerCase()} meeting link with ${companyName}${whenText ? ` (${whenText})` : ""} is ready: ${link}`,
      type: "interview_scheduled",
      companyName,
      email,
      name,
      emailHtml: (ctx) => interviewEmailHtml({ name, round, roundLabel, companyName, whenText, link, interviewer: by, company: ctx.companyInfo, role: ctx.role, intro: `The meeting link for your <strong>${K.esc(roundLabel)}</strong> with <strong>${K.esc(companyName)}</strong> is ready. Please find the details below.` }),
    });

    res.json({ meetingLink: link, scheduledAt: finalWhen });
  } catch (err) {
    logger.error(`Panel meeting link update: ${err.message}`);
    res.status(500).json({ message: "Could not save meeting link." });
  }
});

// PUT /panel/:id/schedule { mode: "offline" | "virtual", scheduledAt, address? , meetingLink? }
// The interviewer picks how this round happens: Direct Walk-in (address + date & time) or Virtual (Zoom link + date & time).
// Works for the Technical, HR and extra rounds; the admin record and the candidate's Hiring Rounds show the same details.
router.put("/panel/:id/schedule", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const mode = ["offline", "virtual"].includes(req.body.mode) ? req.body.mode : null;
    if (!mode) return res.status(400).json({ message: "Choose Direct Walk-in or Virtual." });
    const walkIn = mode === "offline";
    const address = String(req.body.address || "").replace(/\s+/g, " ").trim().slice(0, 300);
    const link = String(req.body.meetingLink || "").trim().slice(0, 400);
    if (walkIn && address.length < 5) return res.status(400).json({ message: "Enter the interview address." });
    if (!walkIn && !/^https?:\/\/\S+$/i.test(link)) return res.status(400).json({ message: "Paste a valid Zoom link starting with https://" });
    const d = new Date(req.body.scheduledAt || "");
    if (Number.isNaN(d.getTime())) return res.status(400).json({ message: "Choose the interview date and time." });

    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage;
    const r = h[round];
    if (!["technical", "hr", "custom"].includes(round) || !r || !idsOf(r).includes(me)) return res.status(403).json({ message: "This interview is not allocated to you." });
    if (r.interviewCompletedAt || r.completedAt || r.decision) return res.status(400).json({ message: "This interview is already completed." });

    // Correcting only the address or link keeps the slot (it may already have started); a new slot must be in the future and free.
    const oldWhen = r.scheduledAt || (r.interview && r.interview.scheduledAt) || null;
    const minute = (v) => Math.floor(new Date(v).getTime() / 60000);
    const newSlot = !oldWhen || minute(oldWhen) !== minute(d);
    const whenIso = newSlot ? d.toISOString() : new Date(oldWhen).toISOString();
    if (newSlot) {
      if (d <= new Date()) return res.status(400).json({ message: "The interview date and time must be in the future." });
      const clash = await findClash({ companyId: req.companyId, memberIds: idsOf(r), atMs: d.getTime(), excludeAppId: app._id });
      if (clash) return res.status(409).json({ message: clashText(namesOf(r)[idsOf(r).indexOf(clash.memberId)], clash.at) });
      Object.assign(r, { joinedAt: null, panelJoinedAt: null, panelStarts: {}, rescheduleRequest: null });
      IT.clearOpenTimes(h, round);
    }
    const by = req.companyUser.name || req.companyUser.email || "Panel member";
    if (round === "technical") {
      // What to carry and the instructions come from the company's Setup
      const setup = await Promise.resolve(HiringSetup.findOne({ companyId: req.companyId }).select("documentsToCarry interviewInstructions").lean()).catch(() => null);
      if (setup) { r.documentsToCarry = r.documentsToCarry || setup.documentsToCarry || ""; r.instructions = r.instructions || setup.interviewInstructions || ""; }
      Object.assign(r, { mode, status: r.status || "scheduled", scheduledAt: whenIso, meetingLink: walkIn ? "" : link, office: walkIn ? address : "", scheduledByPanel: true });
      if (walkIn && !r.checkinToken) r.checkinToken = H.randomToken(6);
      if (!walkIn) r.checkinToken = "";
    } else {
      const setup = walkIn && round === "hr" ? await HiringSetup.findOne({ companyId: req.companyId }).select("documentsToCarry").lean().catch(() => null) : null;
      const prev = r.interview || {};
      r.interview = {
        ...prev, scheduledAt: whenIso, phone: "", meetingLink: walkIn ? "" : link, scheduledBy: by, scheduledOn: new Date().toISOString(),
        ...(newSlot ? { joinedAt: null } : {}),
        ...(round === "hr"
          ? { mode, modeLabel: walkIn ? "In person / walk-in" : "Virtual (camera on)", type: prev.type || "standard", typeLabel: prev.typeLabel || "Standard HR round", office: walkIn ? address : "", documentsToCarry: walkIn ? prev.documentsToCarry || (setup && setup.documentsToCarry) || "" : "" }
          : { mode: walkIn ? "offline" : "online", modeLabel: CRN.MODES[walkIn ? "offline" : "online"], location: walkIn ? address : "" }),
      };
      if (round === "custom" && r.status === "pending") r.status = "scheduled";
    }
    app.interviewType = walkIn ? "In-office" : "Virtual";
    app.interviewMeetingLink = walkIn ? "" : link;
    app.interviewScheduledAt = new Date(whenIso);
    app.interviewTimeText = whenIso;

    const roundLabel = round === "hr" ? "HR round" : round === "custom" ? r.name || "Extra round" : "Technical round";
    const typeText = walkIn ? "Direct Walk-in" : "Virtual";
    const whenText = H.formatIst(whenIso, { dateStyle: "medium", timeStyle: "short" });
    H.audit(app, by, "Interview scheduled by panel", `${roundLabel} - ${typeText} - ${whenText} - ${walkIn ? address : link}`);
    app.markModified("hiring");
    await app.save();

    const company = await Company.findById(req.companyId).select(SD.COMPANY_SELECT).lean();
    const companyName = (company && company.companyName) || "employer";
    const c = app.candidateId || {};
    const name = c.stage1 && c.stage1.fullName;
    const code = walkIn && round === "technical" ? r.checkinToken : "";
    const jobDoc = await Job.findOne({ jobId: app.jobId, companyId: req.companyId }).select("fields").lean().catch(() => null);
    const role = SD.roleDetails(jobDoc ? jobDoc.fields : company && company.jobId === app.jobId ? company.stage9 : null, app.jobId);
    await H.notifyCandidate(app, {
      title: `${roundLabel} scheduled (${typeText}) - ${companyName}`,
      message: `Your ${roundLabel.toLowerCase()} with ${companyName} is a ${typeText.toLowerCase()} interview on ${whenText}. ${walkIn ? `Address: ${address}.${code ? ` Check-in code: ${code}.` : ""}` : `Zoom link: ${link}`}`,
      type: "interview_scheduled", companyName, email: c.email, name,
      emailHtml: interviewEmailHtml({
        name, round, roundLabel, companyName, whenText, walkIn, address, link, code, role, company: SD.companyDetails(company), updated: Boolean(oldWhen),
        documents: r.documentsToCarry || (r.interview && r.interview.documentsToCarry) || "", instructions: round === "technical" ? r.instructions : "",
      }),
    });
    res.json({ mode, scheduledAt: whenIso, address: walkIn ? address : "", meetingLink: walkIn ? "" : link });
  } catch (err) {
    logger.error(`Panel schedule: ${err.message}`);
    res.status(500).json({ message: "Could not save the interview schedule." });
  }
});

// Panel member asks for a new slot after the scheduled time passed without the interview happening
// (candidate or panel did not join). Moves the round to the new date/time, clears the join markers, tells the
// candidate (in-app + email) and drops a note in the company inbox. Meeting link is kept as is.
router.post("/panel/:id/reschedule", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const reason = String(req.body.reason || "").trim().slice(0, 300);
    if (reason.length < 3) return res.status(400).json({ message: "Add a short reason for the reschedule (for example candidate did not join)." });
    const d = new Date(req.body.scheduledAt);
    if (!req.body.scheduledAt || Number.isNaN(d.getTime())) return res.status(400).json({ message: "Choose the new interview date and time." });
    if (d <= new Date()) return res.status(400).json({ message: "The new interview date and time must be in the future." });
    const whenIso = d.toISOString();

    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage === "hr" ? "hr" : h.stage === "custom" ? "custom" : "technical";
    const r = round === "custom" ? h.custom : h[round];
    if (!["technical", "hr", "custom"].includes(h.stage) || !r || !idsOf(r).includes(me)) {
      return res.status(403).json({ message: "This interview is not allocated to you." });
    }
    if (r.interviewCompletedAt || r.completedAt || r.decision) return res.status(400).json({ message: "This interview is already completed." });
    if ((h.panelFeedback || []).some((f) => f.memberId === me && f.round === round && (round !== "custom" || f.roundId === h.custom.roundId))) {
      return res.status(400).json({ message: "You have already submitted feedback for this interview." });
    }
    const oldWhen = r.scheduledAt || (r.interview && r.interview.scheduledAt) || null;
    if (oldWhen && new Date(oldWhen) > new Date()) {
      return res.status(400).json({ message: "The scheduled time has not passed yet. Use Edit interview type to change the time." });
    }
    {
      const clash = await findClash({ companyId: req.companyId, memberIds: idsOf(r), atMs: d.getTime(), excludeAppId: app._id });
      if (clash) return res.status(409).json({ message: clashText(namesOf(r)[idsOf(r).indexOf(clash.memberId)], clash.at) });
    }

    if (round === "technical") {
      r.scheduledAt = whenIso;
    } else {
      r.interview = { ...(r.interview || {}), scheduledAt: whenIso, joinedAt: null };
    }
    r.joinedAt = null;
    r.panelJoinedAt = null;
    r.panelStarts = {};
    IT.clearOpenTimes(h, round);
    r.rescheduleRequest = null;
    app.interviewScheduledAt = d;
    app.interviewTimeText = whenIso;

    const by = req.companyUser.name || req.companyUser.email || "Panel member";
    const roundLabel = round === "hr" ? "HR round" : round === "custom" ? (r.name || "Extra round") : "Technical round";
    H.audit(app, by, "Interview rescheduled by panel", `${roundLabel}: ${reason}`);
    app.markModified("hiring");
    await app.save();

    const company = await Company.findById(req.companyId).select("companyName").lean();
    const companyName = (company && company.companyName) || "employer";
    const candName = (app.candidateId && app.candidateId.stage1 && app.candidateId.stage1.fullName) || (app.candidateId && app.candidateId.email) || "Candidate";
    const whenText = H.formatIst ? H.formatIst(whenIso, { dateStyle: "medium", timeStyle: "short" }) : whenIso;
    const link = r.meetingLink || (r.interview && r.interview.meetingLink) || app.interviewMeetingLink || "";
    const place = (r.mode || (r.interview && r.interview.mode)) === "offline" ? r.office || (r.interview && (r.interview.office || r.interview.location)) || "" : "";
    try {
      await H.notifyCandidate(app, {
        title: `${roundLabel} rescheduled - ${companyName}`,
        message: `Your ${roundLabel.toLowerCase()} with ${companyName} has been moved to ${whenText}.${place ? ` Address: ${place}` : link ? ` Meeting link: ${link}` : ""}`,
        type: "interview_scheduled",
        companyName,
        email: app.candidateId && app.candidateId.email,
        name: app.candidateId && app.candidateId.stage1 && app.candidateId.stage1.fullName,
        emailHtml: (ctx) => interviewEmailHtml({ name: candName, round, roundLabel, companyName, whenText, walkIn: Boolean(place), address: place, link, code: place && round === "technical" ? r.checkinToken : "", company: ctx.companyInfo, role: ctx.role, intro: `Your <strong>${K.esc(roundLabel)}</strong> with <strong>${K.esc(companyName)}</strong> could not take place at the earlier time. It has been moved to a new slot. We are sorry for the inconvenience.` }),
      });
    } catch (e) { logger.warn(`Panel reschedule candidate notice failed: ${e.message}`); }
    try {
      await Notification.create({
        recipientType: "company",
        recipientId: String(app.companyId),
        title: `Interview rescheduled · ${candName}`,
        message: `${by} rescheduled the ${roundLabel} for ${candName} to ${whenText}. Reason: ${reason}`,
        type: "interview_scheduled",
        meta: { source: "panel", applicationId: String(app._id), round, reason },
      });
    } catch (e) { logger.warn(`Panel reschedule company notice failed: ${e.message}`); }

    res.json({ scheduledAt: whenIso, round });
  } catch (err) {
    logger.error(`Panel reschedule: ${err.message}`);
    res.status(500).json({ message: "Could not reschedule the interview." });
  }
});

// Start Interview: marks the member's interview for the candidate In Progress (the admin sees it in monitoring).
router.post("/panel/:id/start", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage === "hr" ? "hr" : h.stage === "custom" ? "custom" : "technical";
    const r = round === "custom" ? h.custom : h[round];
    if (!["technical", "hr", "custom"].includes(h.stage) || !idsOf(r).includes(me)) return res.status(403).json({ message: "This interview is not allocated to you." });
    if ((h.panelFeedback || []).some((f) => f.memberId === me && f.round === round && (round !== "custom" || f.roundId === h.custom.roundId))) return res.json({ interviewStatus: "Completed" });
    r.panelStarts = { ...(r.panelStarts || {}) };
    if (!r.panelStarts[me]) {
      r.panelStarts[me] = new Date().toISOString();
      IT.startTime(h, { round, memberId: me, member: req.companyUser.name, at: r.panelStarts[me] });
      H.audit(app, req.companyUser.name || "Panel member", `${round === "hr" ? "HR" : round === "custom" ? h.custom.name : "Technical"} interview started`, "");
      app.markModified("hiring");
      await app.save();
    }
    res.json({ interviewStatus: "In Progress", startedAt: r.panelStarts[me] });
  } catch (err) { logger.error(`Start interview: ${err.message}`); res.status(500).json({ message: "Could not start the interview." }); }
});

// End Interview: stops the clock. The admin sees how long each interviewer took for each round.
router.post("/panel/:id/end", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage === "hr" ? "hr" : h.stage === "custom" ? "custom" : "technical";
    const r = round === "custom" ? h.custom : h[round];
    if (!["technical", "hr", "custom"].includes(h.stage) || !idsOf(r).includes(me)) return res.status(403).json({ message: "This interview is not allocated to you." });
    const before = IT.findTime(h, round, me);
    const wasEnded = Boolean(before && before.endedAt);
    const t = IT.endTime(h, { round, memberId: me, member: req.companyUser.name });
    if (!t) return res.status(400).json({ message: "Start the interview first." });
    if (!wasEnded) {
      H.audit(app, req.companyUser.name || "Panel member", `${t.roundName} interview ended`, IT.minutesOf(t) ? `${IT.minutesOf(t)} min` : "");
      app.markModified("hiring");
      await app.save();
    }
    res.json({ endedAt: t.endedAt, minutes: IT.minutesOf(t) });
  } catch (err) { logger.error(`End interview: ${err.message}`); res.status(500).json({ message: "Could not end the interview." }); }
});

// Panel member clicks "Join meeting" from Panel Dashboard -> marks panel presence.
router.post("/panel/:id/join", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage === "hr" ? "hr" : h.stage === "custom" ? "custom" : "technical";
    const r = round === "custom" ? h.custom : h[round];
    if (!["technical", "hr", "custom"].includes(h.stage) || !idsOf(r).includes(me)) return res.status(403).json({ message: "This interview is not allocated to you." });
    const now = new Date().toISOString();
    r.panelJoinedAt = r.panelJoinedAt || now;
    r.panelStarts = { ...(r.panelStarts || {}) };
    if (!r.panelStarts[me]) r.panelStarts[me] = now;
    IT.startTime(h, { round, memberId: me, member: req.companyUser.name, at: now, scheduledAt: r.scheduledAt || (r.interview && r.interview.scheduledAt) });
    H.audit(app, req.companyUser.name || "Panel member", "Panel joined interview", round);
    app.markModified("hiring");
    await app.save();
    res.json({ panelJoinedAt: r.panelJoinedAt });
  } catch (err) { logger.error(`Panel join: ${err.message}`); res.status(500).json({ message: "Could not record panel join." }); }
});

router.post("/panel/:id/feedback", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = req.body.round === "hr" ? "hr" : req.body.round === "custom" ? "custom" : "technical";
    const roundObj = round === "custom" ? h.custom : h[round];
    if (h.stage !== round || !idsOf(roundObj).includes(me)) return res.status(403).json({ message: "This interview is not allocated to you." });
    const cRoundId = round === "custom" ? String(h.custom.roundId || "") : "";
    const recommendation = ["advance", "hold", "reject"].includes(req.body.recommendation) ? req.body.recommendation : null;
    if (!recommendation) return res.status(400).json({ message: "Choose Recommend next round, Hold or Reject." });
    const reason = String(req.body.reason || "").trim().slice(0, 800);
    if (reason.length < 5) return res.status(400).json({ message: "Please give the reason for your recommendation." });
    const notes = String(req.body.notes || "").trim().slice(0, 1500);
    // The member may add a one-off extra round for this candidate instead of moving straight to the next configured round.
    let adhoc = null;
    if (req.body.addRound) {
      if (recommendation !== "advance") return res.status(400).json({ message: "An extra round can be added only when you recommend the next round." });
      const prep = await prepareAdhocRound({ body: req.body.addRound, app, companyId: req.companyId, actorUser: req.companyUser });
      if (!prep.ok) return res.status(prep.status).json({ message: prep.message });
      adhoc = prep.adhoc;
    }
    const entries = Object.entries(req.body.scores || {}).map(([k, v]) => [String(k).replace(/\./g, "·").replace(/^\$/, "＄").slice(0, 120), Number(v)]);
    if (round !== "hr" && (!entries.length || entries.some(([, v]) => !Number.isFinite(v) || v < 0 || v > 10))) return res.status(400).json({ message: "Score every criterion from 0 to 10." });
    // HR round: the same standardized scorecard the admin's HR form uses (5 mandatory categories + the optional manual question).
    let hrA = null;
    if (round === "hr") {
      // Questions the interviewer added during the interview join the prepared ones (up to MAX_MANUAL in all).
      const added = (Array.isArray(req.body.addedQuestions) ? req.body.addedQuestions : []).map((q) => String(q || "").trim()).filter(Boolean);
      const prepared = manualsOf(h.hr && h.hr.questions);
      if (prepared.length + added.length > MAX_MANUAL) return res.status(400).json({ message: `You can ask up to ${MAX_MANUAL} questions of your own in the HR round.` });
      const all = manualsOf([...prepared, ...added]);
      const questions = added.length ? { ...((h.hr && h.hr.questions) || {}), manual: all[0] || "", manualList: all } : h.hr && h.hr.questions;
      const scored = scoreHrAssessment(req.body, questions);
      if (!scored.ok) return res.status(400).json({ message: scored.message });
      if (added.length) h.hr = { ...(h.hr || {}), questions };
      hrA = scored.data;
    }
    const pct = hrA ? hrA.pct : entries.length ? Math.round((entries.reduce((s, [, v]) => s + v, 0) / (entries.length * 10)) * 100) : null;
    // Same three scoring styles the admin scorecard has: drag sliders, 10-question yes/no checklist, interview Q&A.
    const mode = round !== "hr" && ["sliders", "checklist", "qa"].includes(req.body.mode) ? req.body.mode : "sliders";
    const qa = mode === "qa" && Array.isArray(req.body.qa)
      ? req.body.qa.slice(0, 30).map((x) => ({ q: String((x && x.q) || "").slice(0, 300), a: String((x && x.a) || "").slice(0, 1000), note: String((x && x.note) || "").slice(0, 600), score: Number.isFinite(Number(x && x.score)) ? Math.min(10, Math.max(0, Number(x.score))) : null }))
      : undefined;
    // Pass mark: a panel member may still recommend "advance" below it, but the admin is told so the override is a conscious decision.
    let passMark = null;
    let st = null;
    try {
      st = await HiringSetup.findOne({ companyId: req.companyId }).select("technicalCutoffPct hrCutoffPct jobConfigs workflow roundOrder customRounds hrAllocMode").lean();
      const jc = H.forJob(st, app.jobId);
      passMark = round === "custom" ? (Number(h.custom.cutoffPct) > 0 ? Number(h.custom.cutoffPct) : 60) : round === "hr" ? (Number(jc.hrCutoffPct) > 0 ? Number(jc.hrCutoffPct) : DEFAULT_HR_CUTOFF) : (Number(jc.technicalCutoffPct) > 0 ? Number(jc.technicalCutoffPct) : 60);
    } catch (_) { passMark = null; }
    const belowPassMark = recommendation === "advance" && pct != null && passMark != null && pct < passMark;
    IT.endTime(h, { round, memberId: me, member: req.companyUser.name, by: "feedback" });
    const fb = { memberId: me, memberName: req.companyUser.name, round, ...(round === "custom" ? { roundId: cRoundId, roundName: h.custom.name } : {}), mode, ...(passMark != null ? { passMark, belowPassMark } : {}), scores: Object.fromEntries(entries), ...(qa ? { qa } : {}), ...(hrA ? { hrAssessment: hrA } : {}), pct, notes, recommendation, reason, recommendFinal: recommendation === "advance" && !!req.body.recommendFinal, at: new Date().toISOString() };
    h.panelFeedback = (h.panelFeedback || []).filter((f) => !(f.memberId === me && f.round === round && (round !== "custom" || f.roundId === cRoundId))).concat(fb);
    if (round === "custom") {
      // The admin's Extra rounds tab reads these: each member's score and recommendation, plus the average.
      const c = h.custom;
      const prev = (c.panelScores || []).filter((x) => x.memberId !== me);
      c.panelScores = prev.concat({ memberId: me, member: req.companyUser.name, mode, criteria: fb.scores, ...(qa ? { qa } : {}), pct, recommendation, reason, notes, at: fb.at });
      c.avgScore = Math.round(c.panelScores.reduce((n, x) => n + (x.pct || 0), 0) / c.panelScores.length);
      if (c.status !== "completed") c.status = "in_progress";
    } else if (round === "technical") {
      // Same record the admin's Technical tab already reads, so scores and averages show up there too.
      const t = h.technical;
      t.scores = (t.scores || []).filter((s) => s.member !== req.companyUser.name);
      t.scores.push({ member: req.companyUser.name, mode, criteria: fb.scores, ...(qa ? { qa } : {}), pct, notes: `${notes}${notes ? " | " : ""}Recommendation: ${recommendation}. ${reason}`.slice(0, 600), at: fb.at });
      t.avgScore = Math.round(t.scores.reduce((s, x) => s + (x.pct || 0), 0) / t.scores.length);
      t.status = "in_progress";
    } else {
      const prev = (h.hr && h.hr.panelAssessments) || [];
      h.hr = {
        ...(h.hr || {}), panelRecommendation: recommendation, panelReason: reason,
        panelAssessments: prev.filter((x) => x.memberId !== me).concat({ memberId: me, memberName: req.companyUser.name, ...hrA, recommendation, reason, notes, at: fb.at }),
      };
    }
    H.audit(app, req.companyUser.name, `Panel feedback (${round})`, `${recommendation.toUpperCase()}${fb.recommendFinal ? " + recommended for final selection" : ""}${belowPassMark ? ` [BELOW PASS MARK: ${pct}% vs ${passMark}% - admin must confirm override]` : ""} - ${reason.slice(0, 120)}`);
    const nextMeetingLink = String(req.body.nextMeetingLink || "").trim().slice(0, 400);
    if (nextMeetingLink && !/^https?:\/\/\S+$/i.test(nextMeetingLink)) {
      return res.status(400).json({ message: "Paste a valid Zoom / meeting link starting with https://" });
    }
    // The interviewer may choose who takes the HR round. It is kept even if the candidate has to wait, and used when they enter the HR round.
    if (round !== "hr") {
      const problem = await rememberHrChoice({ h, companyId: req.companyId, id: recommendation === "advance" ? req.body.nextHrId : "", actorUser: req.companyUser });
      if (problem) return res.status(400).json({ message: problem });
    }
    let nextStage = h.stage;
    // The candidate moves on only when every assigned interviewer has submitted and the group agrees; otherwise it waits (and the admin is told).
    const wantsAdvance = recommendation === "advance" && (adhoc
      || (round === "technical" && req.body.moveToHr !== false)
      || (round === "custom" && req.body.autoAdvance === true)
      || (round === "hr" && req.body.moveToApproval === true));
    let held = null;
    if (wantsAdvance) {
      const gate = advanceGate({ h, round, roundObj, cid: cRoundId, passMark });
      const allowed = adhoc ? gate.ready && !gate.rejected : gate.ok;
      if (!allowed) {
        held = { message: gate.message || "The admin will decide.", waitingFor: gate.missing.map((m) => m.name), average: gate.avg, passMark: gate.passMark, addRoundSkipped: !!adhoc };
        if (adhoc) held.message = gate.ready ? "Someone recommended rejecting this candidate, so the extra round was not added. The admin will decide." : `${gate.message} Add the extra round when you are the last interviewer to submit.`;
        adhoc = null;
        H.audit(app, req.companyUser.name, `Held after ${round} feedback`, held.message.slice(0, 200));
        if (gate.ready) {
          const candLabel = (app.candidateId && app.candidateId.stage1 && app.candidateId.stage1.fullName) || "A candidate";
          await notifyAdmins(req.companyId, { title: `${candLabel}: your decision is needed`, message: `${round === "custom" ? (h.custom.name || "Extra round") : round === "hr" ? "HR round" : "Technical round"} - all interviewers have submitted. ${gate.message}` });
        }
      }
    }
    if (held) {
      // saved without moving
    } else if (round === "technical" && recommendation === "advance" && (adhoc || req.body.moveToHr !== false)) {
      nextStage = await advanceTechnicalToNext({ app, setup: st, companyId: req.companyId, reason, notes, actorUser: req.companyUser, nextMeetingLink, adhoc });
    } else if (round === "custom" && recommendation === "advance" && (adhoc || req.body.autoAdvance === true)) {
      nextStage = await advanceCustomToNext({ app, setup: st, companyId: req.companyId, reason, notes, actorUser: req.companyUser, nextMeetingLink, adhoc });
    } else if (round === "hr" && recommendation === "advance" && (adhoc || req.body.moveToApproval === true)) {
      nextStage = await advanceHrToNext({ app, setup: st, companyId: req.companyId, hrA, reason, notes, actorUser: req.companyUser, adhoc });
    }
    app.markModified("hiring");
    await app.save();
    // Tell the company side (Training Manager and admins) that a result is in; the full record is under "Interview Records".
    const recWord = { advance: "Recommended for the next round", hold: "Hold", reject: "Not recommended" }[recommendation];
    Promise.resolve(Notification.create({
      recipientType: "company", recipientId: String(req.companyId), type: "hiring_update", title: `Interview result: ${candName(app.candidateId)}`,
      message: `${req.companyUser.name} submitted the ${round === "hr" ? "HR round" : round === "custom" ? h.custom?.name || "extra round" : "technical round"} result${pct != null ? ` (${pct}%)` : ""}. ${recWord}.`,
      meta: { actionUrl: "/companies/home?section=records" },
    })).catch((e) => logger.warn(`Interview result notice failed: ${e.message}`));
    const hrName = nextStage === "hr" && round !== "hr" ? (h.hr && (h.hr.hrName || (h.hr.assignedMemberNames || [])[0])) || "" : "";
    res.json({ feedback: fb, stage: nextStage, ...(hrName ? { hrName } : {}), ...(held ? { held } : {}), ...(adhoc && h.custom ? { custom: h.custom } : {}) });
  } catch (err) { logger.error(`Panel feedback: ${err.message}`); res.status(500).json({ message: "Could not save feedback." }); }
});

function carryPanelMember(target, actorUser, roundKey) {
  if (!actorUser || idsOf(target).length || !memberCovers(actorUser, roundKey)) return target || {};
  const id = String(actorUser._id || "");
  const name = actorUser.name || "";
  if (!id) return target || {};
  return { ...(target || {}), assignedMemberId: id, assignedMemberName: name, assignedMemberIds: [id], assignedMemberNames: [name] };
}

async function enterNextStageFromPanel({ app, setup, companyId, afterKey, reason, actorUser, roundTitle, nextMeetingLink = "" }) {
  const h = H.ensureHiring(app);
  const now = new Date().toISOString();
  let st = setup;
  if (!st) {
    try { st = await HiringSetup.findOne({ companyId }).select("workflow roundOrder customRounds jobConfigs hrAllocMode").lean(); } catch (_) { st = null; }
  }
  st = st || {};
  const nxt = H.nextRound(H.forJob(st, app.jobId), afterKey);
  const actor = (actorUser && actorUser.name) || "Panel member";
  if (CRN.isCustomKey(nxt)) {
    const def = CRN.findRound(st, nxt);
    H.setStage(app, "custom");
    h.custom = carryPanelMember({ roundKey: nxt, roundId: CRN.customId(nxt), name: (def && def.name) || "Extra round", description: (def && def.description) || "", mode: (def && def.mode) || "online", durationMin: (def && def.durationMin) || 30, cutoffPct: (def && def.cutoffPct) || 60, status: "pending", enteredAt: now, ...(nextMeetingLink ? { interview: { mode: "online", modeLabel: "Online", meetingLink: nextMeetingLink } } : {}) }, actorUser, "custom");
    if (nextMeetingLink) { app.interviewType = "Virtual"; app.interviewMeetingLink = nextMeetingLink; }
    H.audit(app, actor, "Extra round started", h.custom.name);
  } else {
    H.setStage(app, nxt);
    if (nxt === "hr") {
      const hrIv = nextMeetingLink ? { interview: { ...((h.hr && h.hr.interview) || {}), mode: "virtual", modeLabel: "Virtual (camera on)", type: (h.hr?.interview?.type) || "standard", typeLabel: (h.hr?.interview?.typeLabel) || "Standard HR round", meetingLink: nextMeetingLink } } : {};
      const hrBase = { ...(h.hr || {}), ...hrIv, status: (h.hr && h.hr.status) || "pending" };
      if (h.preferredHr) {
        // Someone else was chosen for the HR round, so this interviewer does not carry on into it.
        const mine = String((actorUser && actorUser._id) || "");
        const others = idsOf(hrBase).filter((x) => x !== mine);
        if (!others.length) Object.assign(hrBase, { assignedMemberId: "", assignedMemberName: "", assignedMemberIds: [], assignedMemberNames: [] });
        h.hr = hrBase;
      } else h.hr = carryPanelMember(hrBase, actorUser, "hr");
      if (nextMeetingLink) { app.interviewType = "Virtual"; app.interviewMeetingLink = nextMeetingLink; }
      // Match the candidate to an HR executive login (auto / suggest-and-confirm / manual). No HR logins: nothing changes.
      try {
        const co0 = await Company.findById(companyId).select("companyName").lean();
        await HRA.allocateOnEntry(app, companyId, st, co0 && co0.companyName);
      } catch (e) { logger.warn(`HR allocation on move failed: ${e.message}`); }
    }
  }
  H.audit(app, actor, "Moved to next round by panel", `${nxt === "hr" ? "HR round" : nxt}${nextMeetingLink ? ` (Zoom: ${nextMeetingLink})` : ""} - ${String(reason || "").slice(0, 120)}`);
  try {
    const co = await Company.findById(companyId).select("companyName").lean();
    const companyName = (co && co.companyName) || "employer";
    const email = app.candidateId && app.candidateId.email;
    const name = app.candidateId && app.candidateId.stage1 && app.candidateId.stage1.fullName;
    const nextLabel = nxt === "approval" ? "final approval" : nxt === "hr" ? "HR round" : ((h.custom && h.custom.name) || "next round");
    const linkSuffix = nextMeetingLink && nxt !== "approval" ? ` Meeting link: ${nextMeetingLink}` : "";
    await H.notifyCandidate(app, {
      title: `${roundTitle} complete - ${companyName}`,
      message: nxt === "approval" ? `You cleared the ${roundTitle.toLowerCase()}. Your profile is now with management for final approval.` : `You have moved to the ${nextLabel}.${linkSuffix || " We'll share the details shortly."}`,
      companyName,
      email,
      name,
      ...(nextMeetingLink && nxt !== "approval" ? {
        emailHtml: (ctx) => interviewEmailHtml({ name, round: nxt === "hr" ? "hr" : "custom", roundLabel: nextLabel, companyName, link: nextMeetingLink, company: ctx.companyInfo, role: ctx.role, intro: `<strong>Congratulations!</strong> You have cleared the <strong>${K.esc(roundTitle.toLowerCase())}</strong> with <strong>${K.esc(companyName)}</strong> and moved to the <strong>${K.esc(nextLabel)}</strong>.` }),
      } : {}),
    });
  } catch (_) { /* notification failure shouldn't block progression */ }
  return h.stage;
}

// ---------------------------------------------------------------- One-off extra rounds added by a panel member
// A panel member can add an extra round for ONE candidate right after their own round, with no admin approval, and choose who
// conducts it (themselves or other panel members). The flow then continues after the round it was inserted behind.

/** Admin inbox for a company (branch admins and backup admins). */
async function notifyAdmins(companyId, payload) {
  try {
    const heads = (await CompanyUser.find({ companyId, active: true, $or: [{ role: { $in: ["branch_admin", "hr_manager"] } }, { isBackupAdmin: true }] }).select("_id").lean()) || [];
    if (heads.length) await pushInbox(heads.map((u) => u._id), payload);
  } catch (_) { /* optional */ }
}

/**
 * May the candidate move on automatically after this feedback? Only when EVERY assigned interviewer has submitted, all of them recommend
 * the next round, and the average score reaches the pass mark. Anything else waits for the admin (Technical / HR / Extra rounds tab).
 */
function advanceGate({ h, round, roundObj, cid, passMark }) {
  const assigned = idsOf(roundObj);
  const names = namesOf(roundObj);
  const latest = {};
  (h.panelFeedback || []).filter((f) => f.round === round && (round !== "custom" || f.roundId === cid)).forEach((f) => { latest[String(f.memberId)] = f; });
  const missing = assigned.map((id, i) => ({ id, name: names[i] || "another interviewer" })).filter((m) => !latest[m.id]);
  const subs = assigned.map((id) => latest[id]).filter(Boolean);
  const avg = subs.length ? Math.round(subs.reduce((n, f) => n + (Number(f.pct) || 0), 0) / subs.length) : null;
  const mark = Number(passMark) > 0 ? Number(passMark) : 60;
  const rejected = subs.some((f) => f.recommendation === "reject");
  const disagree = subs.some((f) => f.recommendation !== "advance");
  const ready = missing.length === 0;
  const belowPass = avg != null && avg < mark;
  let message = "";
  if (!ready) message = `Waiting for ${missing.map((m) => m.name).join(", ")} to submit feedback. The candidate moves on automatically once everyone has submitted and the average reaches the pass mark.`;
  else if (disagree) message = "The interviewers do not all recommend the next round, so the admin will decide.";
  else if (belowPass) message = `The average score (${avg}%) is below the pass mark (${mark}%), so the admin will confirm before the candidate moves on.`;
  return { ok: ready && !disagree && !belowPass, ready, rejected, disagree, belowPass, avg, passMark: mark, missing, message };
}

/** Check and build what a panel member sent in `addRound`. Returns { ok, status, message, adhoc }. */
async function prepareAdhocRound({ body, app, companyId, actorUser }) {
  const h = H.ensureHiring(app);
  const me = String(actorUser._id);
  let allowed = true;
  try { const su = await HiringSetup.findOne({ companyId }).select("panelCanAddRounds").lean(); allowed = !su || su.panelCanAddRounds !== false; } catch (_) { allowed = true; }
  if (!allowed) return { ok: false, status: 403, message: "Your admin has turned off adding extra rounds from the Panel Dashboard." };
  if (!memberCovers(actorUser, "custom")) return { ok: false, status: 403, message: "Your login is not allowed to run extra rounds. Ask your admin to switch on Extra rounds for you." };
  if ((h.adhocRounds || []).length >= CRN.MAX_ADHOC_PER_CANDIDATE) return { ok: false, status: 400, message: `You can add up to ${CRN.MAX_ADHOC_PER_CANDIDATE} extra rounds for one candidate.` };
  const b = body && typeof body === "object" ? body : {};
  const v = CRN.validateAdhocRound(b);
  if (!v.ok) return { ok: false, status: 400, message: v.message };
  const def = v.data;
  const addReason = String(b.reason || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (addReason.length < 5) return { ok: false, status: 400, message: "Say why this candidate needs an extra round (at least 5 characters). The admin will see it." };
  // interviewers: "self" / empty = the member adding the round
  const want = [...new Set((Array.isArray(b.interviewerIds) ? b.interviewerIds : []).map((x) => (x === "self" ? me : String(x))).filter((x) => /^[a-f0-9]{24}$/i.test(x)))].slice(0, 6);
  if (!want.length) want.push(me);
  const members = [];
  for (const id of want) {
    const m = id === me ? actorUser : await CompanyUser.findOne({ _id: id, companyId, role: "panel_member", active: true });
    if (!m) return { ok: false, status: 404, message: "A panel member was not found or is switched off." };
    if (!memberCovers(m, "custom")) return { ok: false, status: 400, message: `${m.name} is not allowed to take extra rounds. Choose someone else.` };
    members.push(m);
  }
  if (members.some((m) => Number(m.interviewLimit) > 0)) {
    const flow = (await Application.find({ companyId, "hiring.stage": { $in: ["technical", "hr", "custom"] } }).select("hiring.stage hiring.technical hiring.hr hiring.custom")) || [];
    const load = PW.loadMap((Array.isArray(flow) ? flow : []).filter((a) => String(a._id) !== String(app._id)));
    const full = members.find((m) => String(m._id) !== me && Number(m.interviewLimit) > 0 && (load[String(m._id)] || 0) >= Number(m.interviewLimit));
    if (full) return { ok: false, status: 400, message: `${full.name} already has ${full.interviewLimit} interviews (the limit). Choose someone else.` };
  }
  let schedule = null;
  if (b.scheduledAt) {
    const at = new Date(b.scheduledAt);
    if (Number.isNaN(at.getTime())) return { ok: false, status: 400, message: "Choose a valid date and time for the extra round." };
    if (at.getTime() <= Date.now()) return { ok: false, status: 400, message: "The date and time must be in the future." };
    const link = String(b.meetingLink || "").trim().slice(0, 400);
    if (link && !/^https?:\/\/\S+$/i.test(link)) return { ok: false, status: 400, message: "Paste a valid meeting link starting with https://" };
    const clash = await findClash({ companyId, memberIds: members.map((m) => String(m._id)), atMs: at.getTime(), excludeAppId: app._id });
    if (clash) return { ok: false, status: 409, message: clashText((members.find((m) => String(m._id) === clash.memberId) || {}).name, clash.at) };
    schedule = {
      mode: def.mode, modeLabel: CRN.MODES[def.mode], scheduledAt: at.toISOString(),
      meetingLink: def.mode === "online" ? link : "",
      phone: def.mode === "phone" ? String(b.phone || "").trim().slice(0, 30) : "",
      location: def.mode === "offline" ? String(b.location || "").trim().slice(0, 300) : "",
      scheduledBy: actorUser.name || "Panel member", scheduledOn: new Date().toISOString(),
    };
  }
  return { ok: true, adhoc: { def, members, schedule, addReason } };
}

/** Put the candidate into the one-off round (the current round has just been closed by the caller). */
async function startAdhocRound({ app, companyId, afterKey, reason, actorUser, roundTitle, adhoc }) {
  const h = H.ensureHiring(app);
  const now = new Date().toISOString();
  const { def, members, schedule, addReason } = adhoc;
  const actor = (actorUser && actorUser.name) || "Panel member";
  const ids = members.map((m) => String(m._id));
  const names = members.map((m) => m.name);
  H.setStage(app, "custom");
  h.custom = {
    roundKey: `custom:${def.id}`, roundId: def.id, adhoc: true, afterKey, name: def.name, description: def.description, mode: def.mode, durationMin: def.durationMin, cutoffPct: def.cutoffPct,
    status: schedule ? "scheduled" : "pending", enteredAt: now, addReason, addedBy: actor, addedById: String(actorUser._id || ""), addedAt: now,
    assignedMemberId: ids[0], assignedMemberName: names[0], assignedMemberIds: ids, assignedMemberNames: names,
    ...(schedule ? { interview: schedule } : {}),
  };
  h.adhocRounds = [...(h.adhocRounds || []), { roundId: def.id, name: def.name, addedBy: actor, addedAt: now, afterRound: roundTitle, interviewers: names, reason: addReason }];
  if (schedule) {
    app.interviewType = schedule.mode === "online" ? "Virtual" : app.interviewType;
    if (schedule.meetingLink) app.interviewMeetingLink = schedule.meetingLink;
    app.interviewScheduledAt = new Date(schedule.scheduledAt);
    app.interviewTimeText = schedule.scheduledAt;
  }
  H.audit(app, actor, "Extra round added by panel member", `${def.name} after ${roundTitle} - interviewers: ${names.join(", ")}${schedule ? ` - ${schedule.modeLabel} on ${schedule.scheduledAt}` : ""} - why: ${addReason}`);
  const candName = (app.candidateId && app.candidateId.stage1 && app.candidateId.stage1.fullName) || "A candidate";
  try {
    const others = ids.filter((x) => x !== String(actorUser._id));
    if (others.length) await pushInbox(others, { title: `${def.name} assigned to you`, message: `${actor} added a ${def.name.toLowerCase()} for ${candName} and assigned it to you. Open Extra Rounds.` });
  } catch (_) { /* inbox failure shouldn't block progression */ }
  await notifyAdmins(companyId, { title: `Extra round added: ${def.name}`, message: `${actor} added a ${def.name.toLowerCase()} for ${candName} (interviewers: ${names.join(", ")}). Reason: ${addReason}` });
  try {
    const co = await Company.findById(companyId).select("companyName").lean();
    const companyName = (co && co.companyName) || "employer";
    const whenText = schedule ? H.formatIst(new Date(schedule.scheduledAt)) : "";
    await H.notifyCandidate(app, {
      title: `${roundTitle} complete - ${companyName}`,
      message: schedule
        ? `You cleared the ${roundTitle.toLowerCase()}. A ${def.name.toLowerCase()} (${schedule.modeLabel}) is next, on ${whenText}.${schedule.meetingLink ? ` Meeting link: ${schedule.meetingLink}` : ""}`
        : `You cleared the ${roundTitle.toLowerCase()}. A ${def.name.toLowerCase()} is next - we'll share the details shortly.`,
      type: schedule ? "interview_scheduled" : undefined,
      ...(schedule ? { emailHtml: (ctx) => interviewEmailHtml({ name: app.candidateId?.stage1?.fullName, round: "custom", roundLabel: def.name, companyName, whenText, walkIn: schedule.mode === "offline", phoneCall: schedule.mode === "phone", phone: schedule.phone, address: schedule.location, link: schedule.meetingLink, durationMin: def.durationMin, instructions: def.description, company: ctx.companyInfo, role: ctx.role, intro: `<strong>Congratulations!</strong> You have cleared the <strong>${K.esc(roundTitle.toLowerCase())}</strong> with <strong>${K.esc(companyName)}</strong>. The next step is the <strong>${K.esc(def.name)}</strong>.` }) } : {}),
      companyName, email: app.candidateId && app.candidateId.email, name: app.candidateId && app.candidateId.stage1 && app.candidateId.stage1.fullName,
    });
  } catch (_) { /* notification failure shouldn't block progression */ }
  return h.stage;
}

/** Either the normal next round, or the one-off round the panel member chose to add. */
function nextOrAdhoc(args) {
  return args.adhoc ? startAdhocRound(args) : enterNextStageFromPanel(args);
}

async function advanceTechnicalToNext({ app, setup, companyId, reason, notes, actorUser, nextMeetingLink = "", adhoc = null }) {
  const h = H.ensureHiring(app);
  const t = h.technical || {};
  const now = new Date().toISOString();
  t.attendanceMarkedAt = t.attendanceMarkedAt || t.joinedAt || t.checkedInAt || now;
  t.interviewCompletedAt = t.interviewCompletedAt || now;
  t.decision = "pass";
  t.decisionReason = reason;
  t.reasonType = "selection";
  t.status = "completed";
  t.completedAt = t.completedAt || now;
  if (notes) t.consensusNotes = String(notes).slice(0, 800);
  h.technical = t;
  return nextOrAdhoc({ app, setup, companyId, afterKey: "technical", reason, actorUser, roundTitle: "Technical round", nextMeetingLink, adhoc });
}

async function advanceCustomToNext({ app, setup, companyId, reason, notes, actorUser, nextMeetingLink = "", adhoc = null }) {
  const h = H.ensureHiring(app);
  const c = h.custom || {};
  const now = new Date().toISOString();
  c.decision = "pass";
  c.decisionReason = reason;
  c.remarks = String(notes || reason || "").slice(0, 800);
  c.score = c.avgScore ?? c.score ?? null;
  c.status = "completed";
  c.completedAt = now;
  h.customRounds = [...(h.customRounds || []), { roundKey: c.roundKey, roundId: c.roundId, ...(c.adhoc ? { adhoc: true, addedBy: c.addedBy || "" } : {}), name: c.name, decision: c.decision, score: c.score, reason, remarks: c.remarks, panelScores: c.panelScores || [], completedAt: now }];
  h.custom = c;
  return nextOrAdhoc({ app, setup, companyId, afterKey: CRN.afterKeyOf(c), reason, actorUser, roundTitle: c.name || "Extra round", nextMeetingLink, adhoc });
}

async function advanceHrToNext({ app, setup, companyId, hrA, reason, notes, actorUser, adhoc = null }) {
  const h = H.ensureHiring(app);
  const now = new Date().toISOString();
  const actor = (actorUser && actorUser.name) || "HR Panel";
  let st = setup;
  if (!st) {
    try { st = await HiringSetup.findOne({ companyId }).select("hrCutoffPct workflow roundOrder customRounds jobConfigs").lean(); } catch (_) { st = null; }
  }
  st = st || {};
  const jc = H.forJob(st, app.jobId);
  const passMark = Number(jc.hrCutoffPct) > 0 ? Number(jc.hrCutoffPct) : DEFAULT_HR_CUTOFF;
  const sal = (hrA && hrA.categories && hrA.categories.salary) || {};
  h.hr = {
    ...(h.hr || {}),
    offeredCtc: sal.offeredCtc ?? (h.hr && h.hr.offeredCtc) ?? null,
    currentCtc: sal.currentCtc ?? (h.hr && h.hr.currentCtc) ?? null,
    expectedCtc: sal.expectedCtc ?? (h.hr && h.hr.expectedCtc) ?? null,
    notes: String(notes || "").slice(0, 800),
    decision: "hire",
    decisionReason: reason,
    reasonType: "selection",
    status: "completed",
    completedAt: now,
    assessment: hrA ? { ...hrA, passMark, passed: hrA.pct >= passMark, at: now, panelMember: actor } : (h.hr && h.hr.assessment),
  };
  return nextOrAdhoc({ app, setup: st, companyId, afterKey: "hr", reason, actorUser, roundTitle: "HR round", adhoc });
}

// Active panel members of this company, so a panel member can choose who conducts an extra round they add (themselves or a colleague).
router.get("/panel/members-directory", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const users = await CompanyUser.find({ companyId: req.companyId, role: "panel_member", active: true }).sort({ name: 1 }).lean();
    const { load } = await memberLoads(req.companyId);
    res.json({ members: users.map((u) => ({ id: String(u._id), name: u.name, designation: u.designation || "", responsibility: u.responsibility || "", isMe: String(u._id) === me, canTakeExtra: memberCovers(u, "custom"), limit: u.interviewLimit || 0, assigned: load[String(u._id)] || 0 })) });
  } catch (err) { logger.error(`Panel directory: ${err.message}`); res.status(500).json({ message: "Could not load panel members." }); }
});

// A panel member who has already submitted feedback recommending the next round adds a one-off extra round for this candidate
// (no admin approval) and picks who conducts it: themselves or other panel members. Body: { name, description?, mode, durationMin, cutoffPct,
// interviewerIds: ["self" | memberId], scheduledAt?, meetingLink?, phone?, location? }
router.post("/panel/:id/add-round", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage === "hr" ? "hr" : h.stage === "custom" ? "custom" : h.stage === "technical" ? "technical" : null;
    const roundObj = round === "custom" ? h.custom : round ? h[round] : null;
    if (!round || !roundObj || !idsOf(roundObj).includes(me)) return res.status(403).json({ message: "This candidate is not in a round allocated to you." });
    const cid = round === "custom" ? String(h.custom.roundId || "") : "";
    const mine = (h.panelFeedback || []).filter((f) => f.memberId === me && f.round === round && (round !== "custom" || f.roundId === cid)).slice(-1)[0];
    if (!mine || mine.recommendation !== "advance") return res.status(400).json({ message: "Submit your feedback recommending the next round first, then add the extra round." });
    if (round === "hr" && !mine.hrAssessment) return res.status(400).json({ message: "Submit your HR scorecard first." });
    const gate = advanceGate({ h, round, roundObj, cid, passMark: null });
    if (!gate.ready) return res.status(400).json({ message: gate.message });
    if (gate.rejected) return res.status(400).json({ message: "Someone recommended rejecting this candidate, so an extra round cannot be added. The admin will decide." });
    const prep = await prepareAdhocRound({ body: req.body, app, companyId: req.companyId, actorUser: req.companyUser });
    if (!prep.ok) return res.status(prep.status).json({ message: prep.message });
    const st = await HiringSetup.findOne({ companyId: req.companyId }).select("technicalCutoffPct hrCutoffPct jobConfigs workflow roundOrder customRounds hrAllocMode").lean().catch(() => null);
    const base = { app, setup: st, companyId: req.companyId, reason: mine.reason || "", notes: mine.notes || "", actorUser: req.companyUser, adhoc: prep.adhoc };
    const stage = round === "technical" ? await advanceTechnicalToNext(base) : round === "custom" ? await advanceCustomToNext(base) : await advanceHrToNext({ ...base, hrA: mine.hrAssessment });
    app.markModified("hiring");
    await app.save();
    res.json({ stage, custom: h.custom });
  } catch (err) { logger.error(`Panel add round: ${err.message}`); res.status(500).json({ message: "Could not add the extra round." }); }
});

// Panel member moves a candidate directly from Technical round to the HR round (or next configured round).
router.post("/panel/:id/move-to-hr", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    if (h.stage !== "technical" || !h.technical || !idsOf(h.technical).includes(me)) {
      return res.status(403).json({ message: "This candidate is not currently in your Technical round." });
    }
    const mine = (h.panelFeedback || []).filter((f) => f.memberId === me && f.round === "technical").slice(-1)[0];
    if (!(h.technical.scores || []).length && !mine) {
      return res.status(400).json({ message: "Submit your technical feedback/scores before moving this candidate to the HR round." });
    }
    const reason = String(req.body.reason || (mine && mine.reason) || h.technical.decisionReason || "").replace(/\s+/g, " ").trim().slice(0, 800);
    if (reason.length < 5) {
      return res.status(400).json({ message: "Provide a selection reason (min 5 characters) before moving to HR." });
    }
    const nextMeetingLink = String(req.body.nextMeetingLink || req.body.meetingLink || "").trim().slice(0, 400);
    if (nextMeetingLink && !/^https?:\/\/\S+$/i.test(nextMeetingLink)) {
      return res.status(400).json({ message: "Paste a valid Zoom / meeting link starting with https://" });
    }
    if (req.body.nextHrId) {
      const problem = await rememberHrChoice({ h, companyId: req.companyId, id: req.body.nextHrId, actorUser: req.companyUser });
      if (problem) return res.status(400).json({ message: problem });
    }
    const stage = await advanceTechnicalToNext({ app, setup: null, companyId: req.companyId, reason, notes: req.body.notes, actorUser: req.companyUser, nextMeetingLink });
    app.markModified("hiring");
    await app.save();
    res.json({ stage, technical: h.technical });
  } catch (err) {
    logger.error(`Panel move to HR: ${err.message}`);
    res.status(500).json({ message: "Could not move candidate to the HR round." });
  }
});

// ---- panel member: notifications, student documents (HR round), admin instructions
const assessmentOnly = (req, res, next) => (ASM.isAssessmentEvaluator(req.companyUser) ? next() : res.status(403).json({ message: "Only panel members with the Assessment responsibility can evaluate assessments." }));

router.get("/panel/assessments", requireCompanyAuth, panelOnly, assessmentOnly, async (req, res) => {
  try {
    const [exams, apps] = await Promise.all([
      HiringExam.find({ companyId: req.companyId }).select("title type maxMarks").lean(),
      Application.find({ companyId: req.companyId, "hiring.exam.allocatedAt": { $exists: true, $ne: null } }).populate("candidateId", "email stage1").lean(),
    ]);
    const meta = Object.fromEntries(exams.map((x) => [String(x._id), x]));
    const rows = apps.map((a) => {
      const r = ASM.resultRow(a, meta[a.hiring.exam.examId] || {});
      if (!r) return null;
      const e = a.hiring.exam;
      const techLink = (a.hiring && a.hiring.technical && a.hiring.technical.meetingLink) || a.interviewMeetingLink || "";
      return { ...r, code: candidateCode(r.candidateId), jobId: a.jobId || "", scorable: ASM.panelScorable(e), status: e.completedAt ? "Completed" : e.startedAt ? "In progress" : "Scheduled", conductedBy: e.conductedBy || "", meetingLink: techLink };
    }).filter(Boolean)
      .sort((x, y) => (x.evaluation === y.evaluation ? String(y.completedAt || "").localeCompare(String(x.completedAt || "")) : x.evaluation === "Pending evaluation" ? -1 : 1));
    res.json({ rows, pending: rows.filter((r) => r.evaluation === "Pending evaluation" || (r.scorable && r.status !== "Completed")).length });
  } catch (err) { logger.error(`Panel assessments: ${err.message}`); res.status(500).json({ message: "Could not load assessments." }); }
});

function parseAssessmentZoom(body) {
  const link = String((body && body.meetingLink) || "").trim().slice(0, 400);
  if (link && !/^https?:\/\/\S+$/i.test(link)) return { error: "Paste a valid Zoom / meeting link starting with https://" };
  let whenIso = null;
  if (body && body.scheduledAt) {
    const d = new Date(body.scheduledAt);
    if (Number.isNaN(d.getTime())) return { error: "Choose a valid interview date and time." };
    if (d <= new Date()) return { error: "The interview date and time must be in the future." };
    whenIso = d.toISOString();
  }
  return { link, whenIso };
}

async function attachTechnicalZoomFromPanel({ app, companyId, link, whenIso, by }) {
  if (!link) return;
  const h = H.ensureHiring(app);
  h.technical = {
    ...(h.technical || {}),
    mode: "virtual",
    meetingLink: link,
    ...(whenIso ? { scheduledAt: whenIso } : {}),
  };
  app.interviewType = "Virtual";
  app.interviewMeetingLink = link;
  if (whenIso) {
    app.interviewScheduledAt = new Date(whenIso);
    app.interviewTimeText = whenIso;
  }
  H.audit(app, by, "Meeting link added (Assessment -> Technical)", link);
  try {
    const co = await Company.findById(companyId).select("companyName").lean();
    const companyName = (co && co.companyName) || "employer";
    const email = app.candidateId && app.candidateId.email;
    const name = app.candidateId && app.candidateId.stage1 && app.candidateId.stage1.fullName;
    const whenText = whenIso ? new Date(whenIso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "";
    await H.notifyCandidate(app, {
      title: `Moved to Technical round & meeting link - ${companyName}`,
      message: `You have moved to the Technical round with ${companyName}${whenText ? ` (${whenText})` : ""}. Zoom / meeting link: ${link}`,
      type: "interview_scheduled",
      companyName,
      email,
      name,
      emailHtml: (ctx) => interviewEmailHtml({ name, round: "technical", roundLabel: "Technical round", companyName, whenText, link, company: ctx.companyInfo, role: ctx.role, intro: `<strong>Congratulations!</strong> You have moved to the <strong>Technical round</strong> with <strong>${K.esc(companyName)}</strong>. Please find the details below.` }),
    });
  } catch (_) { /* best-effort candidate notice */ }
}

router.post("/panel/assessments/:id/evaluate", requireCompanyAuth, panelOnly, assessmentOnly, async (req, res) => {
  try {
    const z = parseAssessmentZoom(req.body);
    if (z.error) return res.status(400).json({ message: z.error });
    const q = Application.findOne({ _id: req.params.id, companyId: req.companyId });
    const app = q && typeof q.populate === "function" ? await q.populate("candidateId", "email stage1") : await q;
    const e = app && app.hiring && app.hiring.exam;
    if (!e || !e.completedAt) return res.status(400).json({ message: "This assessment has not been submitted yet." });
    if (e.evaluatedAt && !z.link) return res.json({ already: true, evaluatedBy: e.evaluatedBy || "" });
    const by = req.companyUser.name || req.companyUser.email;
    if (!e.evaluatedAt) {
      e.evaluatedAt = new Date().toISOString(); e.evaluatedBy = by;
      if (!e.reviewOpenedAt) e.reviewOpenedAt = e.evaluatedAt;
      e.evaluationRemarks = String(req.body.remarks || "").replace(/\s+/g, " ").trim().slice(0, 500);
      H.audit(app, by, "Assessment evaluated", `${e.score}%${e.evaluationRemarks ? ` - ${e.evaluationRemarks}` : ""}`);
    }
    if (z.link && e.passed) {
      await attachTechnicalZoomFromPanel({ app, companyId: req.companyId, link: z.link, whenIso: z.whenIso, by });
    }
    app.markModified("hiring");
    await app.save();
    res.json({ evaluatedBy: e.evaluatedBy || by, meetingLink: z.link || "" });
  } catch (err) { logger.error(`Evaluate assessment: ${err.message}`); res.status(500).json({ message: "Could not save the evaluation." }); }
});

// Start an assessment the candidate does not take on Talentera (communication / AI-video / on-site): marks it In progress.
router.post("/panel/assessments/:id/start", requireCompanyAuth, panelOnly, assessmentOnly, async (req, res) => {
  try {
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId });
    const e = app && app.hiring && app.hiring.exam;
    if (!e || !e.allocatedAt) return res.status(404).json({ message: "This assessment is not allocated." });
    if (!ASM.panelScorable(e)) return res.status(400).json({ message: "The candidate takes this assessment on Talentera. You can evaluate it once it is submitted." });
    if (e.completedAt) return res.status(400).json({ message: "This assessment is already completed." });
    if (!e.startedAt) {
      const by = req.companyUser.name || req.companyUser.email;
      e.startedAt = new Date().toISOString(); e.conductedBy = by;
      H.audit(app, by, "Assessment started", e.title || "");
      app.markModified("hiring");
      await app.save();
    }
    res.json({ status: "In progress" });
  } catch (err) { logger.error(`Start assessment: ${err.message}`); res.status(500).json({ message: "Could not start the assessment." }); }
});

// Submit the marks for such an assessment; the result flows to the candidate's pipeline exactly like an auto-graded one.
router.post("/panel/assessments/:id/submit", requireCompanyAuth, panelOnly, assessmentOnly, async (req, res) => {
  try {
    const z = parseAssessmentZoom(req.body);
    if (z.error) return res.status(400).json({ message: z.error });
    const q = Application.findOne({ _id: req.params.id, companyId: req.companyId });
    const app = q && typeof q.populate === "function" ? await q.populate("candidateId", "email stage1") : await q;
    const e = app && app.hiring && app.hiring.exam;
    if (!e || !e.allocatedAt) return res.status(404).json({ message: "This assessment is not allocated." });
    if (!ASM.panelScorable(e)) return res.status(400).json({ message: "The candidate takes this assessment on Talentera - it is graded automatically." });
    if (e.completedAt) return res.status(400).json({ message: "This assessment already has a result." });
    const examDoc = e.examId && /^[a-f0-9]{24}$/i.test(String(e.examId)) ? await HiringExam.findById(e.examId).select("maxMarks").lean() : null;
    const maxMarks = Number(examDoc && examDoc.maxMarks) || 100;
    const marks = Number(req.body.marks);
    if (!Number.isFinite(marks) || marks < 0 || marks > maxMarks) return res.status(400).json({ message: `Enter marks between 0 and ${maxMarks}.` });
    const remarks = String(req.body.remarks || "").replace(/\s+/g, " ").trim().slice(0, 500);
    if (remarks.length < 3) return res.status(400).json({ message: "Add your remarks on the candidate's performance." });
    const by = req.companyUser.name || req.companyUser.email;
    const now = new Date().toISOString();
    e.startedAt = e.startedAt || now; e.conductedBy = e.conductedBy || by;
    e.evaluatedAt = now; e.evaluatedBy = by; e.evaluationRemarks = remarks; e.marks = marks; e.maxMarks = maxMarks;
    const score = Math.round((marks / maxMarks) * 100);
    const exam = await require("./hiring").completeExam(app, { score, source: e.source, by });
    if (exam.passed && app.hiring.stage === "technical" && z.link) {
      await attachTechnicalZoomFromPanel({ app, companyId: req.companyId, link: z.link, whenIso: z.whenIso, by });
      app.markModified("hiring");
      await app.save();
    }
    res.json({ score, passed: !!exam.passed, stage: app.hiring.stage, meetingLink: z.link || "" });
  } catch (err) { logger.error(`Submit assessment: ${err.message}`); res.status(500).json({ message: "Could not save the assessment result." }); }
});

router.get("/panel/notifications", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const u = await CompanyUser.findById(req.companyUser._id).select("inbox").lean();
    const inbox = u?.inbox || [];
    res.json({ unread: inbox.filter((n) => !n.read).length, notifications: inbox });
  } catch (err) { res.status(500).json({ message: "Could not load notifications." }); }
});
router.post("/panel/notifications/read", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    await CompanyUser.updateOne({ _id: req.companyUser._id }, { $set: { "inbox.$[].read": true } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: "Could not update notifications." }); }
});

// Student documents are visible to the HR interviewer allocated to that candidate, while the candidate is in the HR round.
async function hrDocsAccess(req) {
  const me = String(req.companyUser._id);
  const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId", "documentVault");
  if (!app) return { error: [404, "Not found."] };
  const h = app.hiring || {};
  if (h.stage !== "hr" || !idsOf(h.hr).includes(me)) return { error: [403, "Student documents open for the HR interviewer while the candidate is in the HR round."] };
  const company = await Company.findById(req.companyId).select("kycStatus kycVerifiedAt").lean();
  const kyc = Boolean(company && (company.kycStatus === "verified" || company.kycVerifiedAt));
  if (!kyc || !eduUnlocked(app)) return { error: [403, "Documents are not unlocked yet."] };
  return { app, cand: app.candidateId };
}
// Does this login hold the candidate's current interview? A panel member they are allocated to or, in the HR round, their HR executive.
const interviews = (u, h) => Boolean(u) && ((u.role === "panel_member" && idsOf(h.stage === "custom" ? h.custom : h[ownerKey(h.stage)]).includes(String(u._id)))
  || (u.role === "hr_member" && h.stage === "hr" && String((h.hr && h.hr.hrId) || "") === String(u._id)));
// GET /panel/:id/profile - the complete profile, only for the interviewer who has this candidate in the current round
router.get("/panel/:id/profile", requireCompanyAuth, async (req, res) => {
  try {
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    const h = app && app.hiring;
    if (!app || !h || ![...ROUND_STAGES, "custom"].includes(h.stage) || !interviews(req.companyUser, h)) return res.status(403).json({ message: "This candidate is not allocated to you." });
    const [titles, setup] = await Promise.all([jobTitleMap(req.companyId, [app.jobId]), HiringSetup.findOne({ companyId: req.companyId }).lean()]);
    const c = app.candidateId || {};
    res.json(require("../utils/panelProfile").panelProfile(c.toObject ? c.toObject() : c, app, { round: h.stage, jobTitle: titles[app.jobId] || "", setup }));
  } catch (err) { logger.error(`Panel candidate profile: ${err.message}`); res.status(500).json({ message: "Could not load the profile." }); }
});
// GET /panel/:id/resume - only the panel member allocated to this candidate in the current round
router.get("/panel/:id/resume", requireCompanyAuth, panelOnly, require("../utils/lightLimiter").lightLimiter({ keyFn: (r) => `${r.companyId}:${r.companyUser?._id}` }), async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId", "resumeUrl resumeFileName stage7");
    const h = app && app.hiring;
    if (!app || !h || ![...ROUND_STAGES, "custom"].includes(h.stage) || !idsOf(h.stage === "custom" ? h.custom : h[ownerKey(h.stage)]).includes(me)) return res.status(403).json({ message: "This candidate is not allocated to you." });
    const company = await Company.findById(req.companyId).select("kycStatus kycVerifiedAt").lean();
    if (!(company && (company.kycStatus === "verified" || company.kycVerifiedAt))) return res.status(403).json({ message: "Resumes open once the company KYC is complete." });
    const sent = await require("../utils/resumeAccess").sendResume(res, app.candidateId);
    if (sent) { H.audit(app, `${req.companyUser.name} (panel)`, "Viewed resume", ""); app.markModified("hiring"); await app.save().catch(() => {}); }
  } catch (err) { if (!res.headersSent) res.status(500).json({ message: "Could not open the resume." }); }
});

router.get("/panel/:id/education-docs", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const a = await hrDocsAccess(req);
    if (a.error) return res.status(a.error[0]).json({ message: a.error[1] });
    const info = eduDocsForCompany(a.cand || {}, true, a.app._id);
    info.docs = info.docs.map((d) => ({ ...d, fileApi: `/company/hiring/panel/${a.app._id}/education-docs/${encodeURIComponent(d.id)}/file` }));
    res.json(info);
  } catch (err) { res.status(500).json({ message: "Could not load documents." }); }
});
router.get("/panel/:id/education-docs/:docId/file", requireCompanyAuth, panelOnly, require("../utils/lightLimiter").lightLimiter({ keyFn: (r) => `${r.companyId}:${r.companyUser?._id}` }), async (req, res) => {
  try {
    const a = await hrDocsAccess(req);
    if (a.error) return res.status(a.error[0]).json({ message: a.error[1] });
    const doc = eduDocsOf(a.cand).find((d) => d.id === req.params.docId);
    if (!doc || !doc.docUrl) return res.status(404).json({ message: "Document not found." });
    const loaded = await require("../utils/safeDocFetch").loadDocBuffer(doc.docUrl);
    if (!loaded.ok) return res.status(loaded.status).json({ message: loaded.message });
    const buf = loaded.buf;
    H.audit(a.app, `${req.companyUser.name} (panel)`, "Viewed education document", doc.docType);
    a.app.markModified("hiring");
    await a.app.save().catch(() => {});
    res.set(require("../utils/safeDocFetch").docHeaders(doc));
    res.send(buf);
  } catch (err) { res.status(500).json({ message: "Could not open the document." }); }
});

// POST /members/instruction { memberIds?: [], message } - admin sends an instruction to panel members (all active members when none chosen)
router.post("/members/instruction", requireCompanyAuth, adminOnly, adminWrite, async (req, res) => {
  try {
    const message = String(req.body.message || "").replace(/\s+/g, " ").trim().slice(0, 400);
    if (message.length < 3) return res.status(400).json({ message: "Write the instruction for your panel members." });
    const q = { companyId: req.companyId, role: "panel_member", active: true };
    if (Array.isArray(req.body.memberIds) && req.body.memberIds.length) q._id = { $in: req.body.memberIds };
    const users = await CompanyUser.find(q).select("_id").lean();
    await pushInbox(users.map((u) => u._id), { title: "Instruction from admin", message });
    res.json({ sent: users.length });
  } catch (err) { res.status(500).json({ message: "Could not send the instruction." }); }
});

// ---------------------------------------------------------------- admin monitoring dashboard
const specialtyOf = (c) => [].concat((c && ((c.stage2 && c.stage2.specialty) || (c.rcmDomainSelection && c.rcmDomainSelection.primaryDomain))) || []).join(", ");
router.get("/members/dashboard", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const [newApplicants, users, apps, setup] = await Promise.all([
      // Applied, and nobody has shortlisted or rejected them yet
      Promise.resolve(Application.countDocuments({ companyId: req.companyId, status: "applied", "hiring.stage": { $in: [null, "", "applied"] } })).catch(() => 0),
      CompanyUser.find({ companyId: req.companyId, role: "panel_member" }).lean(),
      Application.find({ companyId: req.companyId, "hiring.stage": { $exists: true, $ne: null } }).populate("candidateId", "stage1.fullName stage1.city email stage2.specialty rcmDomainSelection.primaryDomain"),
      HiringSetup.findOne({ companyId: req.companyId }).select("workflow technicalCutoffPct technicalDurationMin hrDurationMin jobConfigs officeAddress").lean(),
    ]);
    // The same new applicants by name, so the Training Manager can see them by specialty
    const waiting = await Promise.resolve(Application.find({ companyId: req.companyId, status: "applied", "hiring.stage": { $in: [null, "", "applied"] } }).populate("candidateId", "stage1.fullName stage2.specialty rcmDomainSelection.primaryDomain")).catch(() => []);
    const inFlow = apps.filter((a) => a.hiring && a.hiring.stage);
    const stages = { exam: 0, technical: 0, hr: 0, custom: 0, approval: 0, offered: 0, hold: 0, rejected: 0 };
    const customDoneOf = (a) => Object.keys((a.hiring && a.hiring.customDone) || {}).length;
    const customsOf = (a) => { const h = a.hiring || {}; const m = { ...(h.customDone || {}) }; if (h.custom && h.custom.roundId && !m[h.custom.roundId]) m[h.custom.roundId] = h.custom; return Object.values(m).filter(Boolean); };
    inFlow.forEach((a) => { if (stages[a.hiring.stage] !== undefined) stages[a.hiring.stage] += 1; });
    const awaitingApproval = inFlow.filter((a) => a.hiring.stage === "approval" && !a.hiring.approval?.selected);
    const awaitingOffer = inFlow.filter((a) => a.hiring.stage === "approval" && a.hiring.approval?.selected);
    const selected = inFlow.filter((a) => a.hiring.approval?.selected || a.hiring.stage === "offered");

    const members = users.map((u) => {
      const id = String(u._id);
      let allocated = 0, pendingFeedback = 0, conducted = 0; const rec = { advance: 0, hold: 0, reject: 0 };
      inFlow.forEach((a) => {
        const h = a.hiring;
        if (PW.workloadIds(a).includes(id)) { allocated += 1; if (!PW.hasFeedback(a, id)) pendingFeedback += 1; }
        (h.panelFeedback || []).filter((f) => f.memberId === id).forEach((f) => { conducted += 1; if (rec[f.recommendation] !== undefined) rec[f.recommendation] += 1; });
      });
      const completed = (inFlow.filter((a) => (a.hiring.panelFeedback || []).some((f) => f.memberId === id))).length;
      return { id, memberCode: memberCode(u._id), name: u.name, responsibility: u.responsibility || "", expertise: u.expertise || "", availability: u.availability || "", rounds: u.rounds || [], limit: u.interviewLimit || 0, active: u.active !== false, allocated, interviewsConducted: conducted, interviewsPending: pendingFeedback, candidatesCompleted: completed, pendingFeedback, recommendations: rec };
    });

    const titles = await jobTitleMap(req.companyId, [...inFlow, ...waiting].map((a) => a.jobId));
    const nameById = Object.fromEntries(users.map((u) => [String(u._id), u.name]));
    // Interview time: one row per interviewer, round and candidate, next to the planned length for that job.
    const interviewTimes = inFlow.flatMap((a) => {
      const cfg = H.forJob(setup || {}, a.jobId);
      const planned = (x) => (x.round === "hr" ? cfg.hrDurationMin || 30 : x.round === "technical" ? cfg.technicalDurationMin || 45
        : ((a.hiring.customDone || {})[x.roundId] || (a.hiring.custom && String(a.hiring.custom.roundId) === x.roundId ? a.hiring.custom : {})).durationMin || null);
      return IT.timesOf(a.hiring).map((x) => ({
        id: String(a._id), candidate: candName(a.candidateId), code: candidateCode(a.candidateId && a.candidateId._id), jobTitle: titles[a.jobId] || "",
        memberId: x.memberId, member: x.member, round: x.round, roundId: x.roundId || "", roundName: x.roundName, startedAt: x.startedAt, endedAt: x.endedAt, endedBy: x.endedBy, minutes: x.minutes, status: x.status, plannedMin: planned(x),
      }));
    }).sort((x, y) => String(y.startedAt || y.endedAt || "").localeCompare(String(x.startedAt || x.endedAt || "")));
    const rows = inFlow.map((a) => {
      const h = a.hiring; const t = h.technical || {}; const hr = h.hr || {};
      const outcome = h.stage === "rejected" ? "Rejected" : h.stage === "hold" ? "On hold" : h.stage === "offered" ? "Offer released" : h.approval?.selected ? "Selected - offer pending" : h.stage === "approval" ? "Awaiting final approval" : "In progress";
      const reason = (h.stage === "rejected" && (h.rejection?.reason || hr.decisionReason)) || (h.stage === "hold" && (hr.decisionReason || hr.notes)) || ((h.approval?.selected || h.stage === "offered" || h.stage === "approval") && hr.decisionReason) || "";
      return {
        id: String(a._id), code: candidateCode(a.candidateId && a.candidateId._id), name: candName(a.candidateId), stage: h.stage, outcome, reason,
        referral: sanitizeReferralSummary(a.referral),
        jobId: a.jobId || "", jobTitle: titles[a.jobId] || "", offerStatus: offerStatusOf(h),
        specialty: specialtyOf(a.candidateId),
        interviewDates: [t.scheduledAt || (t.interview && t.interview.scheduledAt), (hr.interview && hr.interview.scheduledAt) || hr.scheduledAt, ...customsOf(a).map((c) => c.interview && c.interview.scheduledAt)].filter(Boolean),
        rounds: [...(h.technical ? ["technical"] : []), ...(h.hr && (h.hr.assignedMemberId || (h.hr.assignedMemberIds || []).length || h.hr.status) ? ["hr"] : []), ...(customsOf(a).length ? ["custom"] : [])],
        rejectedAt: h.stage === "rejected" ? h.rejection?.round || "" : "",
        examPct: h.exam?.score ?? null, technicalPct: t.avgScore ?? null,
        interviewers: [...new Set([...namesOf(t), ...namesOf(hr), ...customsOf(a).flatMap((c) => namesOf(c))])],
        recommendations: (h.panelFeedback || []).map((f) => ({ member: f.memberName, round: f.round, recommendation: f.recommendation, reason: f.reason, pct: f.pct, final: !!f.recommendFinal, at: f.at || f.submittedAt || f.createdAt || null })),
        activeRound: ["technical", "hr", "custom"].includes(h.stage) ? h.stage : "",
        // In a round, but nobody (panel member or HR executive) has been given the interview
        needsInterviewer: ["technical", "hr", "custom"].includes(h.stage) && !PW.workloadIds(a).length && !(h.stage === "hr" && hr.hrId),
        interviewerIds: ["technical", "hr", "custom"].includes(h.stage) ? PW.workloadIds(a) : [],
        activeRoundName: h.stage === "custom" ? ((h.custom && h.custom.name) || "Extra round") : "",
        // Panel members allocated for the current round (Technical, HR or an extra round) who have not submitted their evaluation yet.
        pendingMembers: ["technical", "hr", "custom"].includes(h.stage) ? PW.workloadIds(a).filter((mid) => !PW.hasFeedback(a, mid)).map((mid) => nameById[mid] || "Panel member") : [],
        // What the admin needs to book (or re-book) the current round's interview from the Interview Scheduling screen.
        slot: h.stage === "technical"
          ? { round: "technical", booked: !!t.scheduledAt, at: t.scheduledAt || null, mode: t.mode || "", meetingLink: t.meetingLink || "", address: t.office || "", locked: !!(t.interviewCompletedAt || (t.scores || []).length), rescheduleRequest: t.rescheduleRequest || null }
          : h.stage === "hr"
            ? { round: "hr", booked: !!(hr.interview && hr.interview.scheduledAt), at: (hr.interview && hr.interview.scheduledAt) || null, mode: (hr.interview && hr.interview.mode) || "", meetingLink: (hr.interview && hr.interview.meetingLink) || "", phone: (hr.interview && hr.interview.phone) || "", address: (hr.interview && hr.interview.office) || "", hrType: (hr.interview && hr.interview.type) || "standard", locked: false, rescheduleRequest: hr.rescheduleRequest || null }
            : h.stage === "custom" && h.custom
              ? { round: "custom", booked: !!(h.custom.interview && h.custom.interview.scheduledAt), at: (h.custom.interview && h.custom.interview.scheduledAt) || null, mode: { online: "virtual", phone: "telephonic" }[h.custom.interview && h.custom.interview.mode] || (h.custom.interview && h.custom.interview.mode) || "", rescheduleRequest: h.custom.rescheduleRequest || null }
              : null,
        schedule: [
          ...((t.scheduledAt || t.interview?.scheduledAt) ? [{ round: "technical", at: t.scheduledAt || t.interview.scheduledAt, interviewers: namesOf(t) }] : []),
          ...(((hr.interview && hr.interview.scheduledAt) || hr.scheduledAt) ? [{ round: "hr", at: (hr.interview && hr.interview.scheduledAt) || hr.scheduledAt, interviewers: namesOf(hr) }] : []),
          ...customsOf(a).filter((c) => c.interview && c.interview.scheduledAt).map((c) => ({ round: "custom", roundName: c.name || "Extra round", at: c.interview.scheduledAt, interviewers: namesOf(c) })),
        ],
      };
    });
    const total = inFlow.length;
    const interviewsScheduled = inFlow.filter((a) => a.hiring.technical?.scheduledAt || a.hiring.technical?.interview?.scheduledAt || a.hiring.hr?.interview?.scheduledAt || a.hiring.hr?.scheduledAt || customsOf(a).some((c) => c.interview && c.interview.scheduledAt)).length;
    const extraCompleted = inFlow.reduce((n, a) => n + customDoneOf(a), 0);
    const offersGenerated = inFlow.filter((a) => a.hiring.offer).length;
    res.json({
      overview: {
        jobOpenings: new Set(inFlow.map((a) => a.jobId).filter(Boolean)).size,
        shortlisted: total,
        allocated: inFlow.filter((a) => PW.workloadIds(a).length).length,
        panelMembersAssigned: members.filter((m) => m.allocated > 0).length,
        interviewsScheduled,
        interviewsCompleted: inFlow.filter((a) => a.hiring.technical?.completedAt).length + inFlow.filter((a) => a.hiring.hr?.completedAt).length + extraCompleted,
        selected: selected.length, rejected: stages.rejected, onHold: stages.hold,
        pendingAdminApprovals: awaitingApproval.length,
        offerLettersGenerated: offersGenerated,
        offerLettersPending: awaitingOffer.length,
      },
      newApplicants: Number(newApplicants) || 0,
      waitingApplicants: waiting.map((a) => ({ id: String(a._id), name: candName(a.candidateId), specialty: specialtyOf(a.candidateId), jobId: a.jobId || "", jobTitle: titles[a.jobId] || "" })),
      officeAddress: setup?.officeAddress || "",
      workflow: setup?.workflow || { exam: true, technical: true, hr: true },
      totals: {
        candidates: total,
        allocated: inFlow.filter((a) => PW.workloadIds(a).length).length,
        interviewsConducted: members.reduce((s, m) => s + m.interviewsConducted, 0),
        sessionsCompleted: inFlow.filter((a) => a.hiring.technical?.completedAt).length + inFlow.filter((a) => a.hiring.hr?.completedAt).length + extraCompleted,
        selected: selected.length, rejected: stages.rejected, onHold: stages.hold,
        awaitingFinalApproval: awaitingApproval.length, awaitingOfferLetters: awaitingOffer.length, offersReleased: stages.offered,
        progressPct: total ? Math.round(((stages.offered + stages.rejected + stages.hold) / total) * 100) : 0,
      },
      stages, members, candidates: rows,
      interviewTimes, interviewTimeSummary: IT.summarizeTimes(interviewTimes),
    });
  } catch (err) { logger.error(`Panel dashboard: ${err.message}`); res.status(500).json({ message: "Could not load the dashboard." }); }
});

module.exports = router;
