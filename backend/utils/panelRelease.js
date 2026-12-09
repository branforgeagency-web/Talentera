/**
 * When a panel member's login is switched off or removed, interviews still waiting on them (no feedback saved
 * for the current round) must not stay stuck. They are taken off that member so the admin can re-allocate them.
 * Interviews the member already scored are left alone - their scores and recommendation stay on record.
 */
const Application = require("../models/Application");
const H = require("./hiringFlow");

const idsOf = (r) => (r ? (Array.isArray(r.assignedMemberIds) && r.assignedMemberIds.length ? r.assignedMemberIds : r.assignedMemberId ? [r.assignedMemberId] : []) : []).map(String);
const namesOf = (r) => (Array.isArray(r?.assignedMemberNames) && r.assignedMemberNames.length ? r.assignedMemberNames : r?.assignedMemberName ? [r.assignedMemberName] : []);

async function releasePendingInterviews(companyId, member, by = "Company admin", why = "login switched off") {
  const memberId = String(member._id);
  const apps = await Application.find({ companyId, "hiring.stage": { $in: ["technical", "hr"] } });
  let released = 0;
  for (const app of apps) {
    const h = H.ensureHiring(app);
    const round = h.stage;
    const cur = h[round];
    const ids = idsOf(cur);
    if (!ids.includes(memberId)) continue;
    if ((h.panelFeedback || []).some((f) => f.memberId === memberId && f.round === round)) continue; // already scored: keep
    const names = namesOf(cur);
    const keepIdx = ids.map((x, i) => i).filter((i) => ids[i] !== memberId);
    const nextIds = keepIdx.map((i) => ids[i]);
    const nextNames = keepIdx.map((i) => names[i] || "");
    h[round] = { ...cur, assignedMemberId: nextIds[0] || "", assignedMemberName: nextNames[0] || "", assignedMemberIds: nextIds, assignedMemberNames: nextNames };
    H.audit(app, by, "Interview released", `${member.name} (${round}) - ${why}; needs a new interviewer`);
    app.markModified("hiring");
    await app.save();
    released += 1;
  }
  return released;
}

module.exports = { releasePendingInterviews };
