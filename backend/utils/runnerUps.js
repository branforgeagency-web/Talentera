// Next-best candidates for the same opening, for when an offer is declined or expires.
const Application = require("../models/Application");
const H = require("./hiringFlow");
const { calculateVerificationScore } = require("./verificationScore");

const idOf = (v) => (v && v._id ? v._id : v);

/**
 * Candidates for the same job who are still waiting at final approval, or on hold after finishing the HR round,
 * best first (assessment 40%, technical 40%, verified profile 20%, the same score the approval list uses).
 */
async function findRunnerUps(app, { limit = 5 } = {}) {
  if (!app || !app.companyId) return [];
  const q = { companyId: idOf(app.companyId), "hiring.stage": { $in: ["approval", "hold"] }, _id: { $ne: app._id } };
  if (app.jobId) q.jobId = app.jobId;
  const rows = (await Application.find(q).populate("candidateId").limit(200)) || [];
  return (Array.isArray(rows) ? rows : [])
    .filter((a) => a.hiring && (a.hiring.stage === "approval" || (a.hiring.hr && a.hiring.hr.status === "completed")))
    .map((a) => {
      const c = a.candidateId || {};
      let talent = 0;
      try { talent = calculateVerificationScore(c.completedStages || [], c).score || 0; } catch (_) { talent = 0; }
      const h = a.hiring;
      return {
        id: String(a._id), name: (c.stage1 && c.stage1.fullName) || (c.email || "").split("@")[0] || "Candidate", city: (c.stage1 && c.stage1.city) || "",
        stage: h.stage, score: H.compositeScore(a, talent), examPct: h.exam && h.exam.score != null ? h.exam.score : null,
        technicalPct: h.technical && h.technical.avgScore != null ? h.technical.avgScore : null, hrPct: h.hr && h.hr.assessment ? h.hr.assessment.pct : null,
        offerFlow: (h.offerFlow && h.offerFlow.status) || "",
      };
    })
    .sort((x, y) => y.score - x.score)
    .slice(0, limit);
}

const summary = (list, n = 3) => (list || []).slice(0, n).map((r) => `${r.name} (${r.score}%)`).join(", ");

module.exports = { findRunnerUps, summary };
