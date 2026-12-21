// Is any of these interviewers already booked for another interview at (about) this time?
const Application = require("../models/Application");

const SLOT_MS = 45 * 60 * 1000; // an interview is treated as 45 minutes long, so two starting less than that apart clash

const idsOf = (r) => (r ? (Array.isArray(r.assignedMemberIds) && r.assignedMemberIds.length ? r.assignedMemberIds : r.assignedMemberId ? [r.assignedMemberId] : []) : []).map(String);

/** The interview time of the round the candidate is in (ms) and who runs it. */
function bookingOf(app) {
  const h = (app && app.hiring) || {};
  const r = h.stage === "technical" ? h.technical : h.stage === "hr" ? h.hr : h.stage === "custom" ? h.custom : null;
  if (!r) return null;
  const at = new Date(r.scheduledAt || (r.interview && r.interview.scheduledAt) || "").getTime();
  return Number.isFinite(at) ? { at, ids: idsOf(r) } : null;
}

/**
 * @returns {Promise<{memberId, at}|null>} the first interviewer found with another interview within 45 minutes of `atMs`.
 * Never throws: when the check cannot run, the interview is simply allowed.
 */
async function findClash({ companyId, memberIds, atMs, excludeAppId }) {
  try {
    const want = new Set((memberIds || []).map(String).filter(Boolean));
    if (!want.size || !Number.isFinite(atMs)) return null;
    const rows = (await Application.find({ companyId, "hiring.stage": { $in: ["technical", "hr", "custom"] } }).select("hiring.stage hiring.technical hiring.hr hiring.custom")) || [];
    for (const a of Array.isArray(rows) ? rows : []) {
      if (excludeAppId && String(a._id) === String(excludeAppId)) continue;
      const b = bookingOf(a);
      if (!b || Math.abs(b.at - atMs) >= SLOT_MS) continue;
      const hit = b.ids.find((id) => want.has(id));
      if (hit) return { memberId: hit, at: b.at };
    }
  } catch (_) { /* best effort */ }
  return null;
}

module.exports = { findClash, bookingOf, SLOT_MS };
