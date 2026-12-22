/** Candidate-wise recruitment history for the admin: basics, each round (interviewers, dates, marks, result, remarks), offer and audit trail. */
const { candidateCode } = require("./ids");
const { sanitizeReferralSummary } = require("./referrals");
const { timesOf } = require("./interviewTimes");

const idsNames = (r) => (r ? (Array.isArray(r.assignedMemberNames) && r.assignedMemberNames.length ? r.assignedMemberNames : r.assignedMemberName ? [r.assignedMemberName] : []) : []);

/** Where the candidate stands on the offer, in the words the admin filters by. */
function offerStatusOf(h) {
  h = h || {};
  if (h.offer) return { sent: "Offer sent", accepted: "Offer accepted", declined: "Offer declined" }[h.offer.status] || "Offer sent";
  if (h.stage === "approval") return h.approval && h.approval.selected ? "Approved - offer pending release" : "Awaiting admin approval";
  if (h.stage === "hold" && h.approval && h.approval.decision === "hold") return "Offer on hold";
  if (h.stage === "rejected" && h.rejection && h.rejection.round === "approval") return "Offer rejected";
  return "Not at offer stage";
}

const resultWord = (d) => ({ pass: "Selected", hire: "Selected", advance: "Selected", reject: "Rejected", hold: "On hold" }[d] || (d ? String(d) : "Pending"));

/** "72/100 (72%)" style marks: a percentage scaled to the maximum marks the admin set for that round (100 = plain percentage). */
function marksOf(pct, max) {
  if (pct === null || pct === undefined || pct === "" || !Number.isFinite(Number(pct))) return "";
  const m = Number(max) > 0 ? Number(max) : 100;
  return m === 100 ? `${pct}%` : `${Math.round(Number(pct) * m) / 100}/${m} (${pct}%)`;
}

function buildCandidateHistory(app, cand, jobTitle = "", opts = {}) {
  const maxes = (opts && opts.maxes) || {};
  const h = (app && app.hiring) || {};
  const c = cand || {};
  const s1 = c.stage1 || {}, s2 = c.stage2 || {};
  const t = h.technical || {}, hr = h.hr || {}, ex = h.exam || {};
  const rounds = [];
  if (h.exam) rounds.push({ round: "Assessment", interviewers: [], scheduledAt: null, marks: ex.score != null ? `${ex.score}%` : "", result: ex.score != null && ex.cutoffPct ? (Number(ex.score) >= Number(ex.cutoffPct) ? "Passed" : "Failed") : (ex.status || "Pending"), remarks: ex.cutoffPct ? `Cutoff ${ex.cutoffPct}%` : "", at: ex.completedAt || null });
  if (h.technical) rounds.push({
    round: "Technical interview", interviewers: idsNames(t), scheduledAt: t.scheduledAt || (t.interview && t.interview.scheduledAt) || null,
    marks: t.avgScore != null ? marksOf(t.avgScore, maxes.technical) : "", maxMarks: Number(maxes.technical) || 100, result: resultWord(t.decision), remarks: t.decisionReason || t.consensusNotes || "", at: t.completedAt || null,
    panelScores: (t.scores || []).map((x) => ({ member: x.member, pct: x.pct, marks: marksOf(x.pct, maxes.technical), notes: x.notes, at: x.at })),
  });
  if (h.hr && (h.hr.status || h.hr.assessment || h.hr.assignedMemberId || (h.hr.assignedMemberIds || []).length || h.hr.decision)) rounds.push({
    round: "HR interview", interviewers: idsNames(hr), scheduledAt: (hr.interview && hr.interview.scheduledAt) || hr.scheduledAt || null,
    marks: hr.assessment ? (Number(maxes.hr) > 0 && Number(maxes.hr) !== 100 ? marksOf(hr.assessment.pct, maxes.hr) : `${hr.assessment.total}/${hr.assessment.outOf} (${hr.assessment.pct}%)`) : "", maxMarks: Number(maxes.hr) || 100, result: resultWord(hr.decision), remarks: hr.decisionReason || hr.notes || "", at: hr.completedAt || null,
    panelScores: (hr.panelAssessments || []).map((x) => ({ member: x.memberName, pct: x.pct, marks: marksOf(x.pct, maxes.hr), notes: x.notes, recommendation: x.recommendation, at: x.at })),
  });
  // extra interview rounds the admin defined (each keeps its own result, interviewers, marks and remarks)
  const customRows = { ...(h.customDone || {}) };
  if (h.custom && h.custom.roundId && !customRows[h.custom.roundId]) customRows[h.custom.roundId] = h.custom;
  Object.values(customRows).forEach((c) => {
    if (!c) return;
    rounds.push({
      round: c.name || "Extra round", interviewers: idsNames(c), scheduledAt: (c.interview && c.interview.scheduledAt) || null,
      marks: c.score != null ? `${c.score}/100` : (c.avgScore != null ? `${c.avgScore}%` : ""), result: c.decision ? resultWord(c.decision) : "Pending",
      remarks: [c.remarks, c.reason].filter(Boolean).join(" - "), at: c.completedAt || null,
      panelScores: (c.panelScores || []).map((x) => ({ member: x.memberName || x.member, pct: x.pct, notes: x.notes, recommendation: x.recommendation, at: x.at })),
    });
  });
  return {
    candidate: {
      id: String(c._id || ""), code: candidateCode(c._id), name: s1.fullName || String(c.email || "").split("@")[0] || "Candidate", email: c.email || "", mobile: c.mobile || s1.mobile || "",
      city: s1.city || "", experience: s1.experience || "", degree: s1.degree || "", college: s1.collegeName || "", specialty: s2.specialty || "", academy: s2.academyName || "", batch: s2.batch || "",
      verified: !!c.isVerified,
    },
    jobTitle, stage: h.stage || "applied", offerStatus: offerStatusOf(h),
    referral: sanitizeReferralSummary(app?.referral),
    rounds,
    interviewTimes: timesOf(h).map((x) => ({ round: x.round, roundName: x.roundName, member: x.member, startedAt: x.startedAt, endedAt: x.endedAt, endedBy: x.endedBy, minutes: x.minutes, status: x.status })),
    jobHistory: h.jobHistory || [],
    feedback: (h.panelFeedback || []).map((f) => ({ member: f.memberName, round: f.round, recommendation: f.recommendation, reason: f.reason, pct: f.pct, notes: f.notes, belowPassMark: !!f.belowPassMark, final: !!f.recommendFinal, at: f.at })),
    proposal: hr.offerProposal || null,
    approval: h.approval ? { selected: !!h.approval.selected, decision: h.approval.decision || "", reason: h.approval.reason || "", by: h.approval.selectedBy || h.approval.by || "", at: h.approval.at || h.approval.selectedAt || null } : null,
    offer: h.offer ? { status: h.offer.status, role: h.offer.role, ctc: h.offer.ctc, joinDate: h.offer.joinDate, department: h.offer.department || "", workLocation: h.offer.workLocation || "", validTill: h.offer.validTill || null, sentAt: h.offer.sentAt || null, respondedAt: h.offer.respondedAt || null } : null,
    rejection: h.rejection || null,
    audit: (h.audit || []).slice(-100).reverse(),
  };
}

module.exports = { buildCandidateHistory, offerStatusOf };
