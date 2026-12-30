// Background verification (BGV) as a real gate on offers.
//   verified  -> the offer can go out
//   deferred  -> the company chose to verify during onboarding: the offer goes out as "subject to BGV"
//   pending / in_progress -> blocked until it is finished, unless HR deliberately sends a conditional offer
//   failed    -> blocked; the candidate has to be rejected or re-checked
// Records with no BGV information (older candidates) are not blocked.
const TERM_PENDING = "This offer is subject to satisfactory completion of background verification.";
const TERM_ONBOARDING = "This offer is subject to background verification, which will be completed during onboarding.";

const LABEL = { verified: "Verified", deferred: "During onboarding", pending: "Pending", in_progress: "In progress", failed: "Failed" };

function bgvGate(app, { conditional = false } = {}) {
  const b = app && app.hiring && app.hiring.hr && app.hiring.hr.bgv;
  if (!b) return { ok: true, conditional: false, status: "none" };
  const status = b.status || "pending";
  if (status === "verified") return { ok: true, conditional: false, status };
  if (status === "failed") return { ok: false, code: "BGV_FAILED", status, message: "Background verification failed for this candidate, so the offer cannot be sent. Reject the candidate, or click Mark verified after a re-check." };
  if (status === "deferred") return { ok: true, conditional: true, status, term: TERM_ONBOARDING };
  if (conditional === true) return { ok: true, conditional: true, status, term: TERM_PENDING };
  return { ok: false, code: "BGV_PENDING", status, message: `Background verification is not finished yet (${(LABEL[status] || status).toLowerCase()}). Click Mark verified when it is done, or send the offer as conditional on background verification.` };
}

module.exports = { bgvGate, TERM_PENDING, TERM_ONBOARDING, LABEL };
