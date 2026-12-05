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
 *
 * Decisions (moving a candidate on, final approval, offer release) stay with the admin: a panel member only recommends.
 */
const express = require("express");
const Application = require("../models/Application");
const CompanyUser = require("../models/CompanyUser");
const Company = require("../models/Company");
const HiringSetup = require("../models/HiringSetup");
const H = require("../utils/hiringFlow");
const { requireCompanyAuth } = require("../middleware/auth");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const { appUrl } = require("../utils/appUrl");
const logger = require("../utils/logger");
const { HR_CATEGORIES, MARK_MAX, DEFAULT_HR_CUTOFF, scoreHrAssessment } = require("../utils/hrQuestions");
const { canAdmin, pushInbox } = require("../utils/companyAccess");
const { eduDocsForCompany, eduDocsOf, eduUnlocked } = require("../utils/educationDocs");

const router = express.Router();
router.param("id", (req, res, next, v) => (/^[a-f0-9]{24}$/i.test(String(v || "")) ? next() : res.status(404).json({ message: "Not found." })));
/** Best available display name for a candidate: full name, else the part of their email before the @ (same fallback the admin side uses). */
const candName = (c) => { const n = c && c.stage1 && String(c.stage1.fullName || "").trim(); return n || String((c && c.email) || "").split("@")[0] || "Candidate"; };
const ROUND_STAGES = ["technical", "hr"];
const ownerKey = (stage) => (stage === "technical" ? "technical" : "hr");

// A round can have more than one interviewer (assignedMemberIds); assignedMemberId/Name stay as the primary.
const idsOf = (r) => (r ? (Array.isArray(r.assignedMemberIds) && r.assignedMemberIds.length ? r.assignedMemberIds : r.assignedMemberId ? [r.assignedMemberId] : []) : []).map(String);
const assignedIds = (app) => { const h = app.hiring || {}; return h.stage === "technical" ? idsOf(h.technical) : h.stage === "hr" ? idsOf(h.hr) : []; };
const assignedId = (app) => assignedIds(app)[0] || "";
const namesOf = (r) => (Array.isArray(r?.assignedMemberNames) && r.assignedMemberNames.length ? r.assignedMemberNames : r?.assignedMemberName ? [r.assignedMemberName] : []);

async function loadFlowApps(companyId, extra = {}) {
  return Application.find({ companyId, "hiring.stage": { $in: ROUND_STAGES }, ...extra }).populate("candidateId");
}
const adminOnly = (req, res, next) => (req.companyUser && req.companyUser.role === "panel_member" ? res.status(403).json({ message: "Admin access only." }) : next());
// Allocation and reassignment are the admin's (head admin, branch admin or backup admin) - not a plain recruiter.
const adminWrite = (req, res, next) => (canAdmin(req) ? next() : res.status(403).json({ message: "Only the company admin (or backup admin) can allocate candidates." }));
const panelOnly = (req, res, next) => (req.companyUser && req.companyUser.role === "panel_member" ? next() : res.status(403).json({ message: "This page is for panel member logins." }));

async function memberLoads(companyId) {
  const apps = await loadFlowApps(companyId);
  const load = {};
  apps.forEach((a) => { assignedIds(a).forEach((id) => { load[id] = (load[id] || 0) + 1; }); });
  return { apps, load };
}

function memberJson(u, load) {
  return { id: String(u._id), name: u.name, email: u.email, designation: u.designation || "", responsibility: u.responsibility || "", rounds: u.rounds || [], interviewLimit: u.interviewLimit || 0, assigned: load[String(u._id)] || 0, active: u.active !== false };
}

router.get("/members", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const users = await CompanyUser.find({ companyId: req.companyId, role: "panel_member" }).sort({ name: 1 }).lean();
    const { apps, load } = await memberLoads(req.companyId);
    const waiting = apps.map((a) => {
      const h = a.hiring || {};
      const c = a.candidateId || {};
      return { id: String(a._id), name: candName(c), city: c.stage1?.city || "", stage: h.stage, assignedMemberId: assignedId(a) || "", assignedMemberIds: assignedIds(a), assignedMemberName: namesOf(h.stage === "technical" ? h.technical : h.hr).join(", "), panelName: h.technical?.panelName || "" };
    });
    res.json({ members: users.map((u) => memberJson(u, load)), candidates: waiting });
  } catch (err) { logger.error(`Panel members list: ${err.message}`); res.status(500).json({ message: "Could not load panel members." }); }
});

async function notifyMember(member, count, company) {
  if (count) pushInbox([member._id], { title: `${count} candidate${count === 1 ? "" : "s"} allocated to you`, message: `${company?.companyName || "Your company"} allocated ${count} candidate${count === 1 ? "" : "s"} for you to interview. Open My Candidates.` });
  if (!member.email || !count) return;
  sendTransactionalEmail({
    to: member.email, toName: member.name, subject: `${count} candidate${count === 1 ? "" : "s"} allocated to you for interview`,
    html: wrapEmailTemplate("New interviews allocated", `<p>Hi ${member.name},</p><p>${company?.companyName || "Your company"} has allocated <strong>${count}</strong> candidate${count === 1 ? "" : "s"} to you. Sign in to Talentera and open <strong>My Interviews</strong> to see them and submit your feedback.</p>`, { cta: { label: "Open My Interviews", url: `${appUrl()}/companies/register?tab=login` } }),
  }).catch((e) => logger.warn(`Panel member email failed: ${e.message}`));
}

async function applyAssignments(req, pairs, by, mode = "replace") {
  // pairs: [{ app, member }]. mode "add" makes the member a co-interviewer; "replace" makes them the only interviewer.
  const touched = {};
  for (const { app, member } of pairs) {
    const h = H.ensureHiring(app);
    const key = ownerKey(h.stage);
    const cur = h[key] || {};
    const ids = mode === "add" ? [...new Set([...idsOf(cur), String(member._id)])] : [String(member._id)];
    const names = mode === "add" ? [...new Set([...namesOf(cur), member.name])] : [member.name];
    h[key] = { ...cur, assignedMemberId: ids[0], assignedMemberName: names[0], assignedMemberIds: ids, assignedMemberNames: names };
    H.audit(app, by, mode === "add" ? "Co-interviewer added" : "Allocated to panel member", `${member.name} (${h.stage})`);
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
    const apps = (await loadFlowApps(req.companyId, { _id: { $in: ids } })).filter((a) => !assignedIds(a).includes(String(member._id)) || (mode === "replace" && assignedIds(a).length > 1));
    if (!apps.length) return res.status(400).json({ message: "Select candidates that are in the Technical or HR round." });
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
router.get("/members/feedback", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const apps = await Application.find({ companyId: req.companyId, "hiring.panelFeedback.0": { $exists: true } }).populate("candidateId", "stage1.fullName email");
    res.json({ items: apps.map((a) => ({ id: String(a._id), name: candName(a.candidateId), stage: a.hiring.stage, feedback: a.hiring.panelFeedback })) });
  } catch (err) { res.status(500).json({ message: "Could not load feedback." }); }
});

// ---------------------------------------------------------------- panel member side
router.get("/panel/my-interviews", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const [mine, setup] = await Promise.all([
      Application.find({ companyId: req.companyId, $or: [{ "hiring.technical.assignedMemberId": me }, { "hiring.hr.assignedMemberId": me }, { "hiring.technical.assignedMemberIds": me }, { "hiring.hr.assignedMemberIds": me }] }).populate("candidateId"),
      HiringSetup.findOne({ companyId: req.companyId }).lean(),
    ]);
    const items = mine.map((a) => {
      const h = a.hiring || {}; const c = a.candidateId || {}; const s1 = c.stage1 || {};
      const inT = idsOf(h.technical).includes(me), inH = idsOf(h.hr).includes(me);
      const round = inT && h.stage === "technical" ? "technical" : inH && h.stage === "hr" ? "hr" : (inT ? "technical" : "hr");
      const r = h[round] || {};
      const myFeedback = (h.panelFeedback || []).filter((f) => f.memberId === me && f.round === round).slice(-1)[0] || null;
      const allFeedback = (h.panelFeedback || []).filter((f) => f.memberId === me).map((f) => ({ round: f.round, recommendation: f.recommendation, reason: f.reason, pct: f.pct, final: !!f.recommendFinal, at: f.at }));
      return {
        id: String(a._id), round, active: h.stage === round,
        candidate: { name: candName(c), city: s1.city || "", experience: s1.experience || "", degree: s1.degree || "", college: s1.collegeName || "", specialty: c.stage2?.specialty || c.rcmDomainSelection?.primaryDomain || "" },
        examPct: h.exam?.pct ?? h.exam?.score ?? null,
        stage: h.stage,
        status: h.stage === "rejected" ? "rejected" : h.stage === "hold" ? "hold" : (h.stage === "approval" || h.stage === "offered") ? "selected" : "pending",
        reason: (h.stage === "rejected" && (h.rejection?.reason || h.hr?.decisionReason)) || (h.stage === "hold" && (h.hr?.decisionReason || h.hr?.notes)) || (h.technical?.decisionReason && !h.hr?.decisionReason ? h.technical.decisionReason : "") || h.hr?.decisionReason || "",
        finalApproval: h.stage === "offered" ? "offer released" : h.approval?.selected ? "selected by admin - offer pending" : h.stage === "approval" ? "waiting for admin approval" : "",
        offer: h.offer ? { status: h.offer.status, role: h.offer.role, joinDate: h.offer.joinDate } : null,
        hrAssessment: h.hr?.assessment ? { pct: h.hr.assessment.pct, total: h.hr.assessment.total, outOf: h.hr.assessment.outOf, passed: h.hr.assessment.passed } : null,
        schedule: { mode: r.mode || r.interview?.mode || "", scheduledAt: r.scheduledAt || r.interview?.scheduledAt || null, meetingLink: r.meetingLink || r.interview?.meetingLink || "", office: r.office || "", joinOpen: h.stage === round && !r.interviewCompletedAt && !r.completedAt && !r.decision && !myFeedback },
        hrManualQ: (h.hr && h.hr.questions && h.hr.questions.manual) || "",
        myFeedback, allFeedback,
      };
    });
    res.json({ member: { name: req.companyUser.name, responsibility: req.companyUser.responsibility || "", limit: req.companyUser.interviewLimit || 0 }, criteria: (setup && setup.scorecardCriteria) || [], hrCategories: HR_CATEGORIES, hrMarkMax: MARK_MAX, hrPassMark: Number(setup && setup.hrCutoffPct) > 0 ? Number(setup.hrCutoffPct) : DEFAULT_HR_CUTOFF, checklistQuestions: ((setup && setup.checklistQuestions) || []).slice(0, 10), qaQuestions: ((setup && setup.qaQuestions) || []).slice(0, 30).map((x) => ({ q: x.q, a: x.a })), cutoffs: { exam: (setup && setup.examCutoffPct) || 65, technical: (setup && setup.technicalCutoffPct) || 60, hr: (setup && setup.hrCutoffPct) || 60 }, items });
  } catch (err) { logger.error(`My interviews: ${err.message}`); res.status(500).json({ message: "Could not load your interviews." }); }
});

router.post("/panel/:id/feedback", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = req.body.round === "hr" ? "hr" : "technical";
    if (h.stage !== round || !idsOf(h[round]).includes(me)) return res.status(403).json({ message: "This interview is not allocated to you." });
    const recommendation = ["advance", "hold", "reject"].includes(req.body.recommendation) ? req.body.recommendation : null;
    if (!recommendation) return res.status(400).json({ message: "Choose Recommend next round, Hold or Reject." });
    const reason = String(req.body.reason || "").trim().slice(0, 800);
    if (reason.length < 5) return res.status(400).json({ message: "Please give the reason for your recommendation." });
    const notes = String(req.body.notes || "").trim().slice(0, 1500);
    const entries = Object.entries(req.body.scores || {}).map(([k, v]) => [String(k).replace(/\./g, "·").replace(/^\$/, "＄").slice(0, 120), Number(v)]);
    if (round === "technical" && (!entries.length || entries.some(([, v]) => !Number.isFinite(v) || v < 0 || v > 10))) return res.status(400).json({ message: "Score every criterion from 0 to 10." });
    // HR round: the same standardized scorecard the admin's HR form uses (5 mandatory categories + the optional manual question).
    let hrA = null;
    if (round === "hr") {
      const scored = scoreHrAssessment(req.body, h.hr && h.hr.questions && h.hr.questions.manual);
      if (!scored.ok) return res.status(400).json({ message: scored.message });
      hrA = scored.data;
    }
    const pct = hrA ? hrA.pct : entries.length ? Math.round((entries.reduce((s, [, v]) => s + v, 0) / (entries.length * 10)) * 100) : null;
    // Same three scoring styles the admin scorecard has: drag sliders, 10-question yes/no checklist, interview Q&A.
    const mode = round === "technical" && ["sliders", "checklist", "qa"].includes(req.body.mode) ? req.body.mode : "sliders";
    const qa = mode === "qa" && Array.isArray(req.body.qa)
      ? req.body.qa.slice(0, 30).map((x) => ({ q: String((x && x.q) || "").slice(0, 300), a: String((x && x.a) || "").slice(0, 1000), note: String((x && x.note) || "").slice(0, 600), score: Number.isFinite(Number(x && x.score)) ? Math.min(10, Math.max(0, Number(x.score))) : null }))
      : undefined;
    const fb = { memberId: me, memberName: req.companyUser.name, round, mode, scores: Object.fromEntries(entries), ...(qa ? { qa } : {}), ...(hrA ? { hrAssessment: hrA } : {}), pct, notes, recommendation, reason, recommendFinal: recommendation === "advance" && !!req.body.recommendFinal, at: new Date().toISOString() };
    h.panelFeedback = (h.panelFeedback || []).filter((f) => !(f.memberId === me && f.round === round)).concat(fb);
    if (round === "technical") {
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
    H.audit(app, req.companyUser.name, `Panel feedback (${round})`, `${recommendation.toUpperCase()}${fb.recommendFinal ? " + recommended for final selection" : ""} - ${reason.slice(0, 120)}`);
    app.markModified("hiring");
    await app.save();
    res.json({ feedback: fb });
  } catch (err) { logger.error(`Panel feedback: ${err.message}`); res.status(500).json({ message: "Could not save feedback." }); }
});

// ---- panel member: notifications, student documents (HR round), admin instructions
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
router.get("/members/dashboard", requireCompanyAuth, adminOnly, async (req, res) => {
  try {
    const [users, apps, setup] = await Promise.all([
      CompanyUser.find({ companyId: req.companyId, role: "panel_member" }).lean(),
      Application.find({ companyId: req.companyId, "hiring.stage": { $exists: true, $ne: null } }).populate("candidateId", "stage1.fullName stage1.city email"),
      HiringSetup.findOne({ companyId: req.companyId }).select("workflow technicalCutoffPct").lean(),
    ]);
    const inFlow = apps.filter((a) => a.hiring && a.hiring.stage);
    const stages = { exam: 0, technical: 0, hr: 0, approval: 0, offered: 0, hold: 0, rejected: 0 };
    inFlow.forEach((a) => { if (stages[a.hiring.stage] !== undefined) stages[a.hiring.stage] += 1; });
    const awaitingApproval = inFlow.filter((a) => a.hiring.stage === "approval" && !a.hiring.approval?.selected);
    const awaitingOffer = inFlow.filter((a) => a.hiring.stage === "approval" && a.hiring.approval?.selected);
    const selected = inFlow.filter((a) => a.hiring.approval?.selected || a.hiring.stage === "offered");

    const members = users.map((u) => {
      const id = String(u._id);
      let allocated = 0, pendingFeedback = 0, conducted = 0; const rec = { advance: 0, hold: 0, reject: 0 };
      inFlow.forEach((a) => {
        const h = a.hiring;
        if (assignedIds(a).includes(id)) { allocated += 1; if (!(h.panelFeedback || []).some((f) => f.memberId === id && f.round === h.stage)) pendingFeedback += 1; }
        (h.panelFeedback || []).filter((f) => f.memberId === id).forEach((f) => { conducted += 1; if (rec[f.recommendation] !== undefined) rec[f.recommendation] += 1; });
      });
      return { id, name: u.name, responsibility: u.responsibility || "", rounds: u.rounds || [], limit: u.interviewLimit || 0, active: u.active !== false, allocated, interviewsConducted: conducted, pendingFeedback, recommendations: rec };
    });

    const rows = inFlow.map((a) => {
      const h = a.hiring; const t = h.technical || {}; const hr = h.hr || {};
      const outcome = h.stage === "rejected" ? "Rejected" : h.stage === "hold" ? "On hold" : h.stage === "offered" ? "Offer released" : h.approval?.selected ? "Selected - offer pending" : h.stage === "approval" ? "Awaiting final approval" : "In progress";
      const reason = (h.stage === "rejected" && (h.rejection?.reason || hr.decisionReason)) || (h.stage === "hold" && (hr.decisionReason || hr.notes)) || ((h.approval?.selected || h.stage === "offered" || h.stage === "approval") && hr.decisionReason) || "";
      return {
        id: String(a._id), name: candName(a.candidateId), stage: h.stage, outcome, reason,
        rejectedAt: h.stage === "rejected" ? h.rejection?.round || "" : "",
        examPct: h.exam?.score ?? null, technicalPct: t.avgScore ?? null,
        interviewers: [...new Set([...namesOf(t), ...namesOf(hr)])],
        recommendations: (h.panelFeedback || []).map((f) => ({ member: f.memberName, round: f.round, recommendation: f.recommendation, reason: f.reason, pct: f.pct, final: !!f.recommendFinal })),
      };
    });
    const total = inFlow.length;
    res.json({
      workflow: setup?.workflow || { exam: true, technical: true, hr: true },
      totals: {
        candidates: total,
        allocated: inFlow.filter((a) => assignedIds(a).length).length,
        interviewsConducted: members.reduce((s, m) => s + m.interviewsConducted, 0),
        sessionsCompleted: inFlow.filter((a) => a.hiring.technical?.completedAt).length + inFlow.filter((a) => a.hiring.hr?.completedAt).length,
        selected: selected.length, rejected: stages.rejected, onHold: stages.hold,
        awaitingFinalApproval: awaitingApproval.length, awaitingOfferLetters: awaitingOffer.length, offersReleased: stages.offered,
        progressPct: total ? Math.round(((stages.offered + stages.rejected + stages.hold) / total) * 100) : 0,
      },
      stages, members, candidates: rows,
    });
  } catch (err) { logger.error(`Panel dashboard: ${err.message}`); res.status(500).json({ message: "Could not load the dashboard." }); }
});

module.exports = router;
