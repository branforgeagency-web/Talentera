/** Allocation history: every allocate / co-interviewer / remove / reassign / release event, newest first, read from each application's audit trail. */
const { candidateCode } = require("./ids");

const ACTIONS = ["Allocated to panel member", "Co-interviewer added", "Panel member allocation removed", "Interview reassigned", "Interview released"];

function allocationEvents(apps, { memberName = "", limit = 300 } = {}) {
  const rows = [];
  for (const a of apps || []) {
    const c = (a.candidateId && typeof a.candidateId === "object") ? a.candidateId : {};
    const name = (c.stage1 && String(c.stage1.fullName || "").trim()) || String(c.email || "").split("@")[0] || "Candidate";
    for (const e of ((a.hiring && a.hiring.audit) || [])) {
      if (!ACTIONS.includes(e.action)) continue;
      rows.push({ at: e.at, by: e.by || "", action: e.action, detail: e.detail || "", candidate: name, candidateCode: candidateCode(c._id || a.candidateId), applicationId: String(a._id), jobId: a.jobId || "" });
    }
  }
  const q = String(memberName || "").trim().toLowerCase();
  return rows.filter((r) => !q || r.detail.toLowerCase().includes(q)).sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, limit);
}

module.exports = { allocationEvents, ACTIONS };
